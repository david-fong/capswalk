function _onclickNoButtonRepeat(ev: Event): void {
	if ((ev as KeyboardEvent).repeat) { ev.preventDefault(); }
}

/** Helpers for working with the browser's DOM. */
export namespace DomUtils {

	export const SCROLL_INTO_CENTER = Object.freeze(<const>{
		behavior: "smooth",
		block:    "center",
		inline:   "center",
	} satisfies ScrollIntoViewOptions);

	/** A non-user-facing markup utility. */
	export function prependComment(node: HTMLElement, commentStr: string): void {
		node.parentNode!.insertBefore(document.createComment(" " + commentStr + " "), node);
	}

	/**
	 * The CSS file names this is called with are set in the build config
	 * (scripts/webpack/webpack.client.config.js) and in index.html.
	 */
	export function adoptStyleSheet(root: Document | ShadowRoot, href: string): void {
		// if ("adoptedStyleSheets" in root) {
		// 	const sheet = Array.from(document.styleSheets).find((sheet) => sheet.href?.endsWith(href));
		// 	if (sheet !== undefined) {
		// 		// TODO.build remove this any-casting when adoptedStyleSheets
		// 		// stops being experimental and makes it into the DOM spec.
		// 		(root as any).adoptedStyleSheets = [sheet];
		// 		return;
		// 	}
		// }
		// The client's browser does not support adoptedStyleSheets :(
		root.appendChild(DomUtils.html("link", [], {
			rel: "stylesheet",
			href: href,
		}));
	}

	/**
	 * @param localPrefix
	 * Prefixes the storage keys on non-production builds. This is
	 * to prevent key collisions on null origins such as `file://`.
	 */
	export function _makeSmartStorage<
		T extends { [key : string]: string | number | boolean },
	>(
		localPrefix: string,
		storage: Storage,
		example: T,
	): T {
		const smart: T = {} as T;
		(Object.keys(example)).forEach((key) => {
			const storageKey = (DEF.PRODUCTION ? "" : localPrefix + ".") + key;
			const defaultValue = example[key];
			// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/defineProperty
			Object.defineProperty(smart, key, {
				enumerable: true,
				get: () => {
					const val = storage.getItem(storageKey);
					return (val === null) ? defaultValue : JSON.parse(val);
				},
				set: (val: boolean): void => {
					storage.setItem(storageKey, JSON.stringify(val));
				},
			});
		});
		// Sealing the object causes an error. Not sure why.
		return smart;
	}

	/**
	 * A combiner for common operations surrounding `document.createElement`
	 * with some custom HTML attribute defaults.
	 *
	 * - Calls `Object.seal` immediately on the created HTMLElement.
	 * - If making a button, defaults the `type` to `button` instead of `submit`
	 *   and prevents the click callback from being spammed by holding down space
	 *   or enter.
	 * - If making an anchor, defaults the rel to `noopener`.
	 */
	export function html<K extends keyof HTMLElementTagNameMap>(
		tagName: K,
		classNames?: string[],
		domProps?: Readonly<Partial<HTMLElementTagNameMap[K]>>,
	): HTMLElementTagNameMap[K] {
		const el = document.createElement(tagName);
		try { Object.seal(el); } catch { /* no-op */ }
		if (classNames?.length) {
			el.classList.add(...classNames);
		}

		if (tagName === "button") {
			(el as HTMLButtonElement).type = "button"; // instead of "submit".
			el.addEventListener("keydown", _onclickNoButtonRepeat, { capture: true });
		} else if (tagName === "a") {
			(el as HTMLAnchorElement).draggable = false;
			(el as HTMLAnchorElement).rel = "noopener";
			// ^ Should already be the default on modern browsers when
			// `target === "_blank"`, but it doesn't hurt to set it
			// anyway. We're going stricter too.
		}

		if (domProps !== undefined) {
			Object.assign(el, domProps);
		}
		return el;
	}

	/** */
	export function svg<K extends keyof SVGElementTagNameMap>(
		tagName: K,
		classNames?: string[],
		domProps?: Readonly<Partial<SVGElementTagNameMap[K]>>,
	): SVGElementTagNameMap[K] {
		const el = document.createElementNS("http://www.w3.org/2000/svg", tagName);
		Object.seal(el);
		if (classNames?.length) {
			el.classList.add(...classNames);
		}
		if (domProps !== undefined) {
			Object.assign(el, domProps);
		}
		return el;
	}
}
Object.freeze(DomUtils);
