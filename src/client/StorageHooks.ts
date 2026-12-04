import { DomUtils } from "::utils/DomUtils";
import { Player } from ":defs/TypeDefs";

/**
 * https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API/Using_the_Web_Storage_API
 * https://www.w3schools.com/html/html5_webstorage.asp
 */
export namespace StorageHooks {
	// Let's just take a moment to appreciate that TypeScript
	// actually recognizes references to the example object.
	export const Local = DomUtils._makeSmartStorage("capswalk", localStorage, {
		volumeBgMusic: 1,
		volumeSfx: 1,

		emojiFont: "twemoji" as "system" | "twemoji",
		moreAnimations: false as boolean,
		/**
		 * Only used to highlight the last-used colour scheme when
		 * cold-initializing the colour selection screen.
		 */
		colourSchemeId: "default",
		/**
		 * Stores a css rule string for quick recovery on page load
		 * without even needing any colour scheme CSS files loaded.
		 *
		 * This is also referenced in a script tag in index.html.
		 */
		colourSchemeStyleLiteral: "",

		gamePresetId: "",

		username: "unnamed player",
		avatar: "",
	});

	export function getLastUserInfo(): Player.UserInfo {
		return Object.freeze({
			username: Local.username,
			teamId: 0,
			avatar: Local.avatar ?? Player.Avatar.GET_RANDOM()
		} satisfies Player.UserInfo);
	}

	/** */
	export const Session = DomUtils._makeSmartStorage("capswalk", localStorage, Object.freeze({
	}));

	export namespace IDB {
		/** */
		export const DB_NAME = "capswalk_db";

		/** */
		export namespace UserGamePresetStore {
			export const STORE_NAME = "userGamePresets";
		}
		Object.freeze(UserGamePresetStore);
	}
	Object.freeze(IDB);
}
Object.freeze(StorageHooks);