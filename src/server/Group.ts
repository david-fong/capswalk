import type WebSocket from "ws";
import { JsUtils } from ":defs/JsUtils";
import { JoinerEv, GroupEv } from ":defs/OnlineDefs";
import { SOCKET_ID } from "./SocketId";

import type { Game } from ":game/Game";
import type { Coord } from ":floor/Tile";
import type { Player } from ":game/player/Player";
import { GameManager } from ":game/gameparts/GameManager";
import { ServerGame } from "./ServerGame";

import { Group as _Group } from ":defs/OnlineDefs";

/**
 * Manages communication between the server, and clients who play in
 * the same game together.
 */
export class Group extends _Group {

	public readonly name: _Group.Name;
	public readonly passphrase: _Group.Passphrase;

	#currentGame: ServerGame<any> | undefined;
	public get isCurrentlyPlayingAGame(): boolean {
		return this.#currentGame !== undefined;
	}

	declare private readonly wssBroadcast: (evName: string, ...data: any[]) => void;
	private readonly sockets = new Map<WebSocket, Player.UserInfo>();
	private groupHostSocket: WebSocket;

	readonly #initialTtlTimeout: NodeJS.Timeout;
	readonly #deleteExternalRefs: () => void;
	readonly #wsLeaveCb: (ev: WebSocket.CloseEvent) => void;

	/** The group each socket is in. */
	static readonly #socketGroup = new WeakMap<WebSocket, Group>();
	/** @returns The group `ws` is in, if any. */
	public static socketGroup(ws: WebSocket): Group | undefined {
		return Group.#socketGroup.get(ws);
	}

	/** */
	public constructor(args: Readonly<{
		wssBroadcast: (evName: string, ...data: any[]) => void,
		name: _Group.Name,
		passphrase: _Group.Passphrase,
		deleteExternalRefs: () => void,
	}>) {
		super();
		Object.defineProperty(this, "wssBroadcast", { value: args.wssBroadcast });
		this.name = args.name;
		this.passphrase = args.passphrase;
		JsUtils.propNoWrite(this as Group, "name", "passphrase");
		this.#currentGame = undefined;

		this.#deleteExternalRefs = args.deleteExternalRefs;
		this.#initialTtlTimeout = setTimeout(() => {
			if (this.sockets.size === 0) {
				this.terminate();
			}
		}, (Group.DEFAULT_TTL * 1000)).unref();

		this.#wsLeaveCb = (ev: WebSocket.CloseEvent): void => {
			if (ev.target === this.groupHostSocket || this.sockets.size === 1) {
				// If the host disconnects, end the session.
				this.terminate(); // TODO.design
				return;
			}
			this.sockets.delete(ev.target);
			Group.#socketGroup.delete(ev.target);
			const data = JSON.stringify([GroupEv.UserInfo.NAME, {
				[SOCKET_ID(ev.target)]: null,
			} satisfies GroupEv.UserInfo.Res]);
			this.sockets.forEach((u,s) => { if (s.readyState === s.OPEN) { s.send(data); }});
		};
	}

	/** Let someone into this group */
	public admitSocket(ws: WebSocket, userInfo: Player.UserInfo): void {
		if (this.sockets.has(ws)) {
			return; //⚡
		}
		console.info(`socket connect (group):  ${SOCKET_ID(ws)}`);
		if (this.#currentGame) {
			// no-op
		}
		{
			type Res = GroupEv.UserInfo.Res;
			const EVENT_NAME = GroupEv.UserInfo.NAME;
			{
				// Notify all other clients in this group of the new player:
				// NOTE: broadcast modifier not used since socket is not yet in this.sockets.
				const data = JSON.stringify([EVENT_NAME, {[SOCKET_ID(ws)]: userInfo} satisfies Res]);
				this.sockets.forEach((u,s) => { if (s.readyState === s.OPEN) { s.send(data); }});
			}
			// Notify the new player of all other players:
			const res: Res = {};
			this.sockets.forEach((u,s) => {
				res[SOCKET_ID(s)] = u;
			});
			ws.send(JSON.stringify([EVENT_NAME, res]));
		}

		/** The first socket becomes the session host. */
		if (this.sockets.size === 0) {
			clearTimeout(this.#initialTtlTimeout);
			// @ts-expect-error : RO=
			this.#initialTtlTimeout = undefined!;
			this.groupHostSocket = ws;
			this.wssBroadcast(JoinerEv.Exist.NAME, {
				[this.name]: JoinerEv.Exist.Status.IN_LOBBY,
			});
		}
		ws.addEventListener("close", this.#wsLeaveCb);
		this.sockets.set(ws, userInfo);
		Group.#socketGroup.set(ws, this);
	}

	/** Kick someone from this group. */
	public kickSocket(ws: WebSocket): boolean {
		if (this.sockets.delete(ws)) {
			ws.removeEventListener("close", this.#wsLeaveCb);
			Group.#socketGroup.delete(ws);
			return true;
		}
		return false;
	}

	/** Handles a message from one of this group's members. */
	public onMessage(ws: WebSocket, evName: string, args: readonly unknown[]): void {
		switch (evName) {
			case GroupEv.UserInfo.NAME: this.#wsOnUserInfoChange(ws, args[0] as GroupEv.UserInfo.Req); break;
			case GroupEv.CREATE_GAME: if (ws === this.groupHostSocket) this.#wsOnHostCreateGame(args[0] as Game.CtorArgs.UnFin); break;
			default: break;
		}
	}

	/** */
	#wsOnUserInfoChange(ws: WebSocket, req: GroupEv.UserInfo.Req): void {
		if (typeof req.username !== "string"
		 || typeof req.teamId   !== "number"
		 || typeof req.avatar   !== "string") {
			// User arguments did not match expected format.
			console.info(`bad format: username: \`${req.username}\``
			+ `, teamId: \`${req.teamId}\`, avatar: \`${req.avatar}\`.`);
			return;
		}
		this.sockets.set(ws, req);
		const data = JSON.stringify([GroupEv.UserInfo.NAME, {
			[SOCKET_ID(ws)]: req,
		} satisfies GroupEv.UserInfo.Res]);
		this.sockets.forEach((u,s) => { if (s.readyState === s.OPEN) { s.send(data); }});
	}

	/** */
	#wsOnHostCreateGame<S extends Coord.System>(
		ctorArgs: Game.CtorArgs.UnFin<S>
	): void {
		const failureReasons = this._createGameInstance(ctorArgs);
		if (failureReasons.length) {
			// TODO.impl handle failure reasons.
			console.info(failureReasons);
		} else {
			// Broadcast to the joiner namespace of this group's change in state:
			this.wssBroadcast(JoinerEv.Exist.NAME, {
				[this.name]: JoinerEv.Exist.Status.IN_GAME,
			});
			console.info(`group ${this.name} new game`);
		}
	}
	/**
	 * @param ctorArgs
	 * The `players` field only contains descriptors for artificial
	 * players. ServerGame adds those for this group's members.
	 *
	 * @returns
	 * An array of any failure reasons. Empty if none.
	 */
	private _createGameInstance<S extends Coord.System>(
		ctorArgs: Game.CtorArgs.UnFin<S>,
	): readonly string[] {
		const failureReasons = [];
		if (this.isCurrentlyPlayingAGame) {
			failureReasons.push("a game is already in session for this group");
			return failureReasons;
		}
		failureReasons.push(...GameManager.CHECK_VALID_CTOR_ARGS(ctorArgs));
		if (failureReasons.length) {
			return failureReasons;
		}
		// Everything needed to create a game exists. Let's do it!
		this.#currentGame = new ServerGame({
			sockets: this.sockets,
			groupHostSocket: this.groupHostSocket,
			deleteExternalRefs: () => { this.#currentGame = undefined; },
			gameDesc: ctorArgs,
		});
		return [];
	}

	/**
	 * - Removes its listeners from its members' sockets, and forgets their group.
	 * - Deletes its own reference to its game (if it exists). The game itself carries on.
	 * - Deletes the only external reference so this can be garbage collected.
	 * - Tells every client the group no longer exists.
	 */
	protected terminate(): void {
		for (const ws of this.sockets.keys()) {
			ws.removeEventListener("close", this.#wsLeaveCb);
			Group.#socketGroup.delete(ws);
		}
		if (this.#currentGame !== undefined) {
			// TODO.design need to terminate game?
			this.#currentGame = undefined;
		}
		this.#deleteExternalRefs();

		this.wssBroadcast(JoinerEv.Exist.NAME, {
			[this.name]: JoinerEv.Exist.Status.DELETE,
		});
		console.info(`terminated group: \`${this.name}\``);
	}
}
Object.freeze(Group);
Object.freeze(Group.prototype);