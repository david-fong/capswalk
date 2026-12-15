import type WebSocket from "ws";
import type { TimeoutHandle } from ":defs/Platform";

import { JsUtils } from ":defs/JsUtils";
import { GroupEv, GameEv } from ":defs/OnlineDefs";
import { SOCKET_ID } from "./SocketId";
import type { Game } from ":game/Game";
import type { Coord } from ":floor/Tile";
import type { StateChange } from ":game/StateChange";
import { Player } from ":game/player/Player";
import { GetRobotImpl } from ":game/player/robot/ImplBarrel";
import { GetGridImpl } from ":floor/ImplBarrel";

import { GameManager } from ":game/gameparts/GameManager";

const enum ReadyCheckResult {
	ALL_READY  = "all-ready",
	GAME_ENDED = "game-ended",
}

/**
 * Handles game-related events from the clients in a game.
 * @final
 */
export class ServerGame<S extends Coord.System = Coord.System> extends GameManager<S> {

	readonly #deleteExternalRefs: () => void;
	/** Until play starts (PAUSE and UNPAUSE are ignored meanwhile): an event awaited from every client, the clients yet to send it, and how to end the wait. */
	#readyCheck: Readonly<{ evName: GameEv, waiting: Set<WebSocket>, resolve: () => void }> | undefined;

	protected readonly sockets: Set<WebSocket>; // for in-game clients
	protected readonly groupHostSocket: WebSocket;
	/** The players each socket operates. Kept here, not in the game descriptor, which clients receive. */
	readonly #playerIdsOf: WeakMap<WebSocket, readonly Player.Id[]>;

	/** The game each socket plays in. Independent of groups: a game outlives its group. */
	static readonly #socketGame = new WeakMap<WebSocket, ServerGame<any>>();
	/** @returns The game `ws` plays in, if any. */
	public static socketGame(ws: WebSocket): ServerGame | undefined {
		return ServerGame.#socketGame.get(ws);
	}

	public override get currentClientPlayer(): never {
		throw new Error("never");
	}

	/** */
	public constructor(args: Readonly<{
		/** The group's members, each operating one human player. */
		sockets: ReadonlyMap<WebSocket, Player.UserInfo>,
		groupHostSocket: WebSocket,
		deleteExternalRefs: () => void,
		/** Its `players` are the robots only. */
		gameDesc: Game.CtorArgs.UnFin<S>,
	}>) {
		const sockets = Array.from(args.sockets.keys()).freeze();
		const robots = args.gameDesc.players;
		const { desc, newIds } = Player.CtorArgs.finalize({ ...args.gameDesc, players: [
			...robots,
			...sockets.map((ws) => {
				const userInfo = args.sockets.get(ws)!;
				return Object.freeze({
					familyId: "Human",
					username: userInfo.username,
					teamId:   userInfo.teamId,
					avatar:   userInfo.avatar,
				} satisfies Player.CtorArgs.UnFin);
			}),
		].freeze() });
		super({
			impl: {
				gridClassLookup: GetGridImpl,
				ClientPlayer: undefined,
				RobotPlayer: GetRobotImpl,
				onGameBecomeOver: () => { /* no-op */ },
			},
			desc,
			clientPlayerIds: [],
		});
		this.sockets = new Set(sockets);
		this.#playerIdsOf = new WeakMap(sockets.map((ws, i) => [ws, [newIds[robots.length + i]!].freeze()]));
		this.groupHostSocket = args.groupHostSocket;
		this.#deleteExternalRefs = args.deleteExternalRefs;
		JsUtils.instNoEnum (this as ServerGame<S>, "clientPlayers");
		JsUtils.propNoWrite(this as ServerGame<S>, "sockets", "groupHostSocket");
		this.#readyCheck = undefined;
		Object.seal(this); //🧊

		this.sockets.forEach((s) => {
			ServerGame.#socketGame.set(s, this);
			s.addEventListener("close", () => { this.#forgetSocket(s); }, { once: true });
		});
		this.#startUp(desc).catch((err: unknown) => {
			console.error("error starting the game:", err);
		});
	}

	/** Handles a message from one of this game's clients. */
	public onMessage(ws: WebSocket, evName: string, args: readonly unknown[]): void {
		switch (evName) {
			case GameEv.IN_GAME: this.requestStateChange(args[0] as StateChange.Req, ws); break;
			case GameEv.PAUSE:   if (!this.#readyCheck) this.statusBecomePaused(); break;
			case GameEv.UNPAUSE: if (!this.#readyCheck) this.statusBecomePlaying(); break;
			case GameEv.RETURN_TO_LOBBY:
				if (ws === this.groupHostSocket) {
					this.statusBecomeOver();
					const data = JSON.stringify([GameEv.RETURN_TO_LOBBY]);
					this.sockets.forEach((s) => { if (s !== ws && s.readyState === s.OPEN) { s.send(data); }});
					this._terminate();
				} else {
					const data = JSON.stringify([GameEv.RETURN_TO_LOBBY, SOCKET_ID(ws)]);
					this.sockets.forEach((s) => { if (s !== ws && s.readyState === s.OPEN) s.send(data); });
					this.#forgetSocket(ws);
				}
				break;
			default: break;
		}
		if (this.#readyCheck?.evName === evName && this.#readyCheck.waiting.delete(ws)) {
			this.#tryEndReadyCheck();
		}
	}

	/** Waits for each client in this game to send `evName` or leave. */
	#startReadyCheck(evName: GameEv): Promise<ReadyCheckResult> {
		// TODO.design a timeout for clients that stay connected but never answer.
		const { promise, resolve } = Promise.withResolvers<void>();
		this.#readyCheck = Object.freeze({ evName, waiting: new Set(this.sockets), resolve });
		// Decided after any later messages in the same burst, which may end the game.
		// (`_terminate` clears `sockets`.)
		return promise.then(() => this.sockets.size === 0 ? ReadyCheckResult.GAME_ENDED : ReadyCheckResult.ALL_READY);
	}

	#tryEndReadyCheck(): void {
		if (this.#readyCheck?.waiting.size === 0) this.#readyCheck.resolve();
	}

	/** For a client that left: stops sending to it, routing its messages here, and waiting for it. */
	#forgetSocket(ws: WebSocket): void {
		if (!this.sockets.delete(ws)) return;
		if (ServerGame.#socketGame.get(ws) === this) ServerGame.#socketGame.delete(ws);
		if (this.sockets.size === 0) {
			this._terminate();
		} else if (this.#readyCheck?.waiting.delete(ws)) {
			this.#tryEndReadyCheck();
		}
	}

	/** Runs the start-up handshake with every client, then starts play. */
	async #startUp(gameDesc: Game.CtorArgs<S>): Promise<void> {
		// Each ready check starts before the message its clients answer.
		const built = this.#startReadyCheck(GameEv.RESET);
		this.sockets.forEach((s) => {
			const data = JSON.stringify([GroupEv.CREATE_GAME, gameDesc, this.#playerIdsOf.get(s)!]);
			if (s.readyState === s.OPEN) { s.send(data); } //📢 "get ready for reset"
		});
		if (await built === ReadyCheckResult.GAME_ENDED) return; //👂 "reset time!"

		const ready = this.#startReadyCheck(GameEv.UNPAUSE);
		const data = JSON.stringify([GameEv.RESET, await this.reset()]);
		this.sockets.forEach((s) => { if (s.readyState === s.OPEN) { s.send(data); }}); //📢 "get ready for playing!"
		if (await ready === ReadyCheckResult.GAME_ENDED) return; //👂 "play time!"

		this.#readyCheck = undefined;
		this.statusBecomePlaying();
	}

	public override setCurrentClientPlayer(index: number): void {
		// no-op
	}


	public override setTimeout(callback: () => void, millis: number): TimeoutHandle {
		return setTimeout(callback, millis).unref();
	}

	public override cancelTimeout(handle: TimeoutHandle): void {
		clearTimeout(handle);
	}

	public override statusBecomePlaying(): void {
		super.statusBecomePlaying();
		const data = JSON.stringify([GameEv.UNPAUSE]);
		this.sockets.forEach((s) => { if (s.readyState === s.OPEN) { s.send(data); }});
	}

	public override statusBecomePaused(): void {
		super.statusBecomePaused();
		const data = JSON.stringify([GameEv.PAUSE]);
		this.sockets.forEach((s) => { if (s.readyState === s.OPEN) { s.send(data); }});
	}

	public override commitStateChange(desc: StateChange.Res, authorSock?: WebSocket): void {
		super.commitStateChange(desc, authorSock);

		if (desc.rejectId) {
			// The request was rejected- Notify the requester.
			const data = JSON.stringify([GameEv.IN_GAME, desc]);
			authorSock?.send(data);
		} else {
			const data = JSON.stringify([GameEv.IN_GAME, desc]);
			this.sockets.forEach((s) => { if (s.readyState === s.OPEN) { s.send(data); }});
		}
	}

	protected _terminate(): void {
		this.#readyCheck?.resolve();
		this.#readyCheck = undefined;
		this.sockets.forEach((s) => {
			if (ServerGame.#socketGame.get(s) === this) ServerGame.#socketGame.delete(s);
		});
		// So that clients closing later don't call this again.
		this.sockets.clear();
		this.#deleteExternalRefs();
	}
}
JsUtils.protoNoEnum(ServerGame,
	"setCurrentClientPlayer", "_terminate",
);
Object.freeze(ServerGame);
Object.freeze(ServerGame.prototype);