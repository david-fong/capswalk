import { PickOne as _PickOne } from "::utils/PickOne";
import { ColourPickOne } from "./Colours";
import { DomUtils, StorageHooks, BaseScreen } from "../../BaseScreen";
import style from "./style.m.css";
import { EmojiSetPickOne } from "::screen/impl/Settings/Emojis";

/** */
export class SettingsScreen extends BaseScreen<BaseScreen.Id.SETTINGS> {

	protected override _abstractLazyLoad(): void {
		// Loads every colour scheme's CSS in one chunk. A path webpack can't
		// work out at build time makes it bundle all files the pattern matches
		// ("lazy-once": one chunk, loaded by the first call). The chunk loads
		// before the name is looked up, so a name without a file ("default")
		// only rejects afterwards.
		import(
			/* webpackChunkName: "colour-schemes" */
			/* webpackMode: "lazy-once" */
			`../../../colours/schemes/${StorageHooks.Local.colourSchemeId}.css`
		).catch(() => {
			// yeet!
		});
		this.baseElem.classList.add(style["this"]);
		this.baseElem.appendChild(this.nav.prev);
		{
			const colour = new ColourPickOne(this.top.transition);
			this.baseElem.appendChild(colour.baseElem);
		}{
			const emoji = new EmojiSetPickOne();
			this.baseElem.appendChild(emoji.baseElem);
		}
		this.baseElem.appendChild(SettingsScreen._mkMoreAnimationsCheckBox());
	}
}
export namespace SettingsScreen {
	/** */
	export function _mkMoreAnimationsCheckBox(): HTMLElement {
		const base = DomUtils.html("div");
		const htmlFor = Math.random().toString();
		const label = DomUtils.html("label", [], {
			textContent: "Enable more animations (consumes slightly more battery)",
			htmlFor,
		});
		const input = DomUtils.html("input", [], { type: "checkbox", id: htmlFor });
		input.checked = StorageHooks.Local.moreAnimations;
		input.addEventListener("change", () => {
			StorageHooks.Local.moreAnimations = input.checked;
		});
		base.appendChild(label);
		base.appendChild(input);
		return base;
	}
}
Object.freeze(SettingsScreen);
Object.freeze(SettingsScreen.prototype);