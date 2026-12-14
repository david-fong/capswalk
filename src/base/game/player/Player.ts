import { JsUtils } from ":defs/JsUtils";
import { Game } from ":game/Game";

import type { Coord }       from ":floor/Tile";
import type { RobotPlayer } from "./robot/RobotPlayer";
import type { GameMirror }  from ":game/gameparts/GameMirror";

import { RequestBuffer } from "./RequestBuffer";
import { Player as _Player } from ":defs/TypeDefs";
import { Team } from "./Team";

/** */
export class Player extends _Player implements _Player.UserInfo {

	public readonly playerId: Player.Id;
	public readonly familyId: Player.Family;
	public readonly teamId:   Team.Id;
	public readonly username: Player.Username;
	public readonly avatar:   Player.Avatar;

	protected readonly game: GameMirror<any>;
	public readonly reqBuffer: RequestBuffer;
	#coord: Coord = 0;
	#boosts = 0.0;

	public prevCoord: Coord = undefined!;

	public get team(): Team        { return this.game.teams[this.teamId]!; }
	public get coord(): Coord      { return this.#coord; }
	public get isDowned(): boolean { return this.boosts < 0.0; } // TODO.design decouple from boost.

	public isTeamedWith(other: Player): boolean {
		return this.team.members.includes(other);
	}

	/** */
	public constructor(game: GameMirror<any>, desc: Player.CtorArgs) {
		super();

		this.playerId = desc.playerId;
		this.familyId = desc.familyId;
		this.teamId   = desc.teamId;
		this.username = desc.username;
		this.avatar   = desc.avatar;

		this.game = game;
		this.reqBuffer = new RequestBuffer();

		JsUtils.instNoEnum (this as Player, "game");
		JsUtils.propNoWrite(this as Player, "game",
			"playerId", "familyId", "teamId",
			"username", "avatar", "reqBuffer",
		);
		if (new.target === Player) {
			Object.seal(this); //🧊
		}
	}

	/** @virtual */
	public _onTeamsBootstrapped(): void { /* no-op */ }

	/** Must be called _after_ the grid has been reset. */
	public reset(coord: Coord): void {
		this.#coord = coord;
		this.prevCoord = coord;
		this.game.grid.moveEntity(this.playerId, coord, coord);
		this.#boosts = 0.0;
		this.reqBuffer.reset(coord);
	}

	/** @virtual The default implementation does nothing. */
	public onGamePlaying(): void { /* no-op */ }

	/** @virtual The default implementation does nothing. */
	public onGamePaused(): void { /* no-op */ }

	/** @virtual The default implementation does nothing. */
	public onGameOver(): void { /* no-op */ }

	/** @final */
	protected makeMovementRequest(dest: Coord, type: Player.MoveType): void {
		if (DEF.DevAssert) {
			if (this.game.status !== Game.Status.PLAYING) {
				// This is not a necessary precondition, but we're doing it anyway.
				throw new Error("never");
			}
		}
		if (this.reqBuffer.isFull) return; //⚡

		this.game.requestStateChange(this.reqBuffer.signRequest({
			author: this.playerId,
			lastRejectId: this.reqBuffer.lastRejectId,
			moveType: type,
			moveDest: dest,
		}));
	}

	/**
	 * Notify this Player.
	 *
	 * Causes this Player to update its internal state.
	 * @virtual
	 */
	public _setCoord(dest: Coord): void {
		this.prevCoord = this.coord;
		this.#coord = dest;
	}

	public get boosts(): number { return this.#boosts; }
	public set boosts(newHealth: number) {
		const oldIsDowned = this.isDowned;
		this.#boosts = newHealth;

		if (oldIsDowned || !this.isDowned) return;
		const team  = this.team;
		const teams = this.game.teams;
		if (team.elimOrder !== Team.ElimOrder.STANDING) {
			return;
		}
		// Right before this downing event, the team has not been
		// soft-eliminated yet, but it might be now. Check it:
		if (team.members.every((player) => player.isDowned)) {
			// All players are downed! The team is now eliminated:
			const numNonStandingTeams
				= 1 + teams.filter((team) => {
				return team.elimOrder !== Team.ElimOrder.STANDING;
			}).length;

			team.elimOrder = 1 + teams.filter((team) => {
				return team.elimOrder !== Team.ElimOrder.STANDING;
			}).length;
			// Now that a team is newly-eliminated, check if the
			// game should end:
			if (numNonStandingTeams === teams.length) {
				this.game.statusBecomeOver();
			}
		}
	}
}
export namespace Player {

	export type Family = _Player.Family;
	export type RobotFamily = TU.Xcld<_Player.Family, "Human">;

	export type Id = _Player.Id;

	export type Username = _Player.Username;
	export type Avatar   = _Player.Avatar;
	export type UserInfo = _Player.UserInfo;

	/** @enum */
	export const MoveType = Object.freeze(<const>{
		NORMAL: "NORMAL",
		BOOST:  "BOOST",
	});
	export type MoveType = TU.EnumValues<typeof MoveType>;

	/** */
	export type Changes = {
		readonly coord?: Coord,
		readonly boosts: number,
	};

	/**
	 * Player Constructor Arguments
	 */
	export type CtorArgs = _CtorArgs[Player.Family];
	export type _CtorArgs = {
		[F in Player.Family]: _PreIdAssignmentDict[F] & Readonly<{
			playerId: Player.Id;
		}>;
	};

	type _PreIdAssignmentDict = {
		[F in Player.Family]: UserInfo & ({
			readonly familyId: F;
		}) & (
			F extends typeof Player.Family.Human
				? unknown
				: { readonly familyArgs: RobotPlayer.FamilySpecificPart[Exclude<F, "Human">]; }
		);
	};

	export namespace CtorArgs {

		export type UnFin = _PreIdAssignmentDict[Player.Family];

		/**
		 * Gives each player an ID, ordering players by team, and squashes
		 * teamId fields to be suitable for array indices.
		 *
		 * @returns
		 * A finalized copy of the game descriptor, and the ID given to each
		 * entry of `gameDesc.players`, by index.
		 */
		export function finalize<S extends Coord.System>(
			gameDesc: Game.CtorArgs.UnFin<S>,
		): Readonly<{ desc: Game.CtorArgs<S>, newIds: readonly Player.Id[] }>
		{
			// Map team ID's to consecutive numbers
			// (to play nice with array representations):
			const teamIdCleaner: readonly Team.Id[]
				= Array.from(new Set(gameDesc.players.map((p) => p.teamId)))
				.seal().sort((a, b) => a - b) // This is not a representation requirement.
				.freeze().reduce((prev, originalId, squashedId) => {
					prev[originalId] = squashedId;
					return prev;
				}, [] as Team.Id[]);

			const unFin = gameDesc.players;
			const newIds: Player.Id[] = [];
			const players = unFin.map((_, index) => index)
				.seal().sort((a,b) => teamIdCleaner[unFin[a]!.teamId]! - teamIdCleaner[unFin[b]!.teamId]!)
				.freeze().map<CtorArgs>((unFinIndex, playerId) => {
					newIds[unFinIndex] = playerId;
					const p = unFin[unFinIndex]!;
					return { ...p,
						playerId,
						teamId: teamIdCleaner[p.teamId]!,
						avatar: p.avatar ?? Player.Avatar.GET_RANDOM(),
					};
				})
				.freeze();
			return Object.freeze({ desc: { ...gameDesc, players }, newIds: newIds.freeze() });
		}
	}
	Object.freeze(CtorArgs);
}
JsUtils.protoNoEnum(Player,
	"onGamePlaying", "onGamePaused", "onGameOver",
	"_onTeamsBootstrapped",
);
Object.freeze(Player);
Object.freeze(Player.prototype);