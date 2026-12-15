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

/**
 * Handles game-related events from the clients in a game.
 * @final
 */
export class ServerGame<S extends Coord.System = Coord.System> extends GameManager<S> {

	readonly #deleteExternalRefs: () => void;
	/** An event the server is waiting for every client to send, and what to do then. */
	#barrier: Readonly<{ evName: GameEv, waiting: Set<WebSocket>, then: () => void }> | undefined;

	protected readonly sockets: Set<WebSocket>;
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
		this.#barrier = undefined;
		Object.seal(this); //🧊

		this.sockets.forEach((s) => {
			ServerGame.#socketGame.set(s, this);
			s.addEventListener("close", () => {
				if (this.sockets.size === 1) {
					this._terminate();
				}
			}, { once: true });
		});
		this.#greetGameSockets(desc);
	}

	/** Handles a message from one of this game's clients. */
	public onMessage(ws: WebSocket, evName: string, args: readonly unknown[]): void {
		switch (evName) {
			case GameEv.IN_GAME: this.requestStateChange(args[0] as StateChange.Req, ws); break;
			case GameEv.PAUSE:   this.statusBecomePaused(); break;
			case GameEv.UNPAUSE: this.statusBecomePlaying(); break;
			case GameEv.RETURN_TO_LOBBY:
				if (ws === this.groupHostSocket) {
					this.statusBecomeOver();
					const data = JSON.stringify([GameEv.RETURN_TO_LOBBY]);
					this.sockets.forEach((s) => { if (s !== ws && s.readyState === s.OPEN) { s.send(data); }});
					this._terminate();
				} else {
					const data = JSON.stringify([GameEv.RETURN_TO_LOBBY, SOCKET_ID(ws)]);
					this.sockets.forEach((s) => { if (s !== ws && s.readyState === s.OPEN) s.send(data); });
				}
				break;
			default: break;
		}
		const barrier = this.#barrier;
		if (barrier?.evName === evName && barrier.waiting.delete(ws) && barrier.waiting.size === 0) {
			this.#barrier = undefined;
			try { barrier.then(); } catch (err) {
				// Not the fault of whichever client happened to answer last.
				console.error(`error after every client sent \`${evName}\`:`, err);
			}
		}
	}

	/** Waits for every client in this game to send `evName`, then calls `then`. */
	#awaitFromAll(evName: GameEv, then: () => void): void {
		// TODO.impl timeouts to handle edge-cases of users leaving.
		this.#barrier = Object.freeze({ evName, waiting: new Set(this.sockets), then });
	}

	/** Helper for the constructor */
	#greetGameSockets(gameDesc: Game.CtorArgs<S>): void {
		// Pass on Game constructor arguments to each client:
		this.#awaitFromAll(GameEv.RESET, () => {
			void this.reset(); //👂 "reset time!"
		});
		this.sockets.forEach((s) => {
			const data = JSON.stringify([GroupEv.CREATE_GAME, gameDesc, this.#playerIdsOf.get(s)!]);
			if (s.readyState === s.OPEN) { s.send(data); } //📢 "get ready for reset"
		});
	}

	public override async reset(): Promise<Game.ResetSer> {
		// Be ready for clients to indicate readiness to unpause.
		// (Clients send this upon receiving resetSer.)
		this.#awaitFromAll(GameEv.UNPAUSE, () => {
			this.statusBecomePlaying(); //👂 "play time!"
		});

		const resetSer = await super.reset();
		const data = JSON.stringify([GameEv.RESET, resetSer]);
		this.sockets.forEach((s) => { if (s.readyState === s.OPEN) { s.send(data); }}); //📢 "get ready for playing!"
		return resetSer;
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
		this.#barrier = undefined;
		this.sockets.forEach((s) => {
			if (ServerGame.#socketGame.get(s) === this) ServerGame.#socketGame.delete(s);
		});
		this.#deleteExternalRefs();
	}
}
JsUtils.protoNoEnum(ServerGame,
	"setCurrentClientPlayer", "_terminate",
);
Object.freeze(ServerGame);
Object.freeze(ServerGame.prototype);