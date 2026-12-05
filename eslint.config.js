// @ts-check
// https://eslint.org/docs/latest/use/configure/configuration-files
import { builtinModules } from "node:module";
import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

/**
 * Browser globals that are easy to use by accident, such as `name` or `close`.
 * Use them through `window` instead.
 * https://github.com/microsoft/TypeScript/issues/14306#issuecomment-753379360
 */
const RESTRICTED_BROWSER_GLOBALS = [
	"postMessage", "blur", "focus", "close", "frames", "self",
	"parent", "opener", "top", "length", "closed", "location", "origin",
	"name", "locationbar", "menubar", "personalbar", "scrollbars",
	"statusbar", "toolbar", "status", "frameElement", "navigator",
	"customElements", "external", "screen", "innerWidth", "innerHeight",
	"scrollX", "pageXOffset", "scrollY", "pageYOffset", "screenX", "screenY",
	"outerWidth", "outerHeight", "devicePixelRatio", "clientInformation",
	"screenLeft", "screenTop", "onanimationend", "onanimationiteration",
	"onanimationstart", "ontransitionend",
	"onwebkitanimationend", "onwebkitanimationiteration",
	"onwebkitanimationstart", "onwebkittransitionend", "isSecureContext",
	"onabort", "onblur", "oncancel", "oncanplay", "oncanplaythrough",
	"onchange", "onclick", "onclose", "oncontextmenu", "oncuechange",
	"ondblclick", "ondrag", "ondragend", "ondragenter", "ondragleave",
	"ondragover", "ondragstart", "ondrop", "ondurationchange", "onemptied",
	"onended", "onerror", "onfocus", "oninput", "oninvalid", "onkeydown",
	"onkeypress", "onkeyup", "onload", "onloadeddata", "onloadedmetadata",
	"onloadstart", "onmousedown", "onmouseenter", "onmouseleave",
	"onmousemove", "onmouseout", "onmouseover", "onmouseup",
	"onpause", "onplay", "onplaying", "onprogress",
	"onratechange", "onreset", "onresize", "onscroll", "onseeked",
	"onseeking", "onselect", "onstalled", "onsubmit", "onsuspend",
	"ontimeupdate", "ontoggle", "onvolumechange", "onwaiting", "onwheel",
	"onauxclick", "ongotpointercapture", "onlostpointercapture",
	"onpointerdown", "onpointermove", "onpointerup", "onpointercancel",
	"onpointerover", "onpointerout", "onpointerenter", "onpointerleave",
	"onafterprint", "onbeforeprint", "onbeforeunload", "onhashchange",
	"onlanguagechange", "onmessage", "onmessageerror", "onoffline",
	"ononline", "onpagehide", "onpageshow", "onpopstate",
	"onrejectionhandled", "onstorage", "onunhandledrejection", "onunload",
	"performance", "stop", "open", "print", "captureEvents",
	"releaseEvents", "getComputedStyle", "matchMedia", "moveTo", "moveBy",
	"resizeTo", "resizeBy", "getSelection", "createImageBitmap",
	"scroll", "scrollTo", "scrollBy", "crypto", "ondevicemotion",
	"ondeviceorientation", "ondeviceorientationabsolute", "indexedDB",
	"visualViewport", "speechSynthesis",
	"addEventListener", "removeEventListener", "dispatchEvent",
	"event", "confirm", "prompt", "toString", "orientation",
];

export default defineConfig(
	{
		ignores: ["dist/", "assets/"],
	},
	js.configs.recommended,
	tseslint.configs.recommended,
	{
		// Everything: JavaScript checks and formatting.
		plugins: { "@stylistic": stylistic },
		rules: {
			"no-eval": "error",
			"eqeqeq": ["error", "smart"],
			"consistent-return": "error",
			"getter-return": "error",
			"array-callback-return": "error",
			"no-invalid-regexp": ["error", { allowConstructorFlags: ["u", "y"] }],
			"no-invalid-this": "error",
			"no-unreachable": "error",
			"no-useless-catch": "error",
			"no-throw-literal": "error",
			"yoda": ["error", "never", { exceptRange: true }],
			"no-restricted-imports": ["error", {
				// Import Node.js built-ins as `node:fs`, not `fs`.
				paths: builtinModules
					.filter((name) => !name.startsWith("node:") && !name.startsWith("_"))
					.map((name) => ({ name, message: `Use "node:${name}".` })),
			}],

			"@stylistic/no-mixed-spaces-and-tabs": ["error", "smart-tabs"],
			"@stylistic/no-trailing-spaces": ["error", { ignoreComments: true }],
			"@stylistic/semi": ["error", "always"],
			"@stylistic/no-extra-semi": "error",
			"@stylistic/semi-style": ["error", "last"],
			"@stylistic/semi-spacing": ["error", { before: false, after: true }],
			"@stylistic/space-before-function-paren": ["error", {
				anonymous: "never",
				named: "never",
				asyncArrow: "always",
			}],
			"@stylistic/comma-dangle": ["error", "only-multiline"],
		},
	},
	{
		files: ["src/**/*.ts"],
		languageOptions: {
			parserOptions: {
				tsconfigRootDir: import.meta.dirname,
				// Reference root configs only, or ESLint gets confused and loops forever.
				project: [
					"./src/base/defs/tsconfig.json",
					"./src/base/lang/tsconfig.json",
					"./src/base/lang/impl/tsconfig.json",
					"./src/base/floor/tsconfig.json",
					"./src/base/game/tsconfig.json",
					"./src/client/tsconfig.json",
					"./src/server/tsconfig.json",
					"./src/test/lang/tsconfig.json",
				],
			},
		},
		rules: {
			"@typescript-eslint/no-non-null-assertion": "off",
			"@typescript-eslint/no-unused-vars": "off",
			"@typescript-eslint/no-namespace": "off",
			"@typescript-eslint/no-explicit-any": "off",
			"@typescript-eslint/no-misused-new": "error",
			"@typescript-eslint/no-inferrable-types": "error",
			"@typescript-eslint/no-empty-function": "error",
			"@typescript-eslint/prefer-readonly": "warn",
			"@typescript-eslint/adjacent-overload-signatures": "error",
			"@typescript-eslint/explicit-function-return-type": ["error", { allowExpressions: true }],
			"@typescript-eslint/naming-convention": ["error", {
				selector: "variableLike",
				format: ["camelCase", "PascalCase", "UPPER_CASE"],
				leadingUnderscore: "allow",
			}, {
				selector: "memberLike",
				format: ["camelCase", "PascalCase", "UPPER_CASE"],
				leadingUnderscore: "allow",
			}, {
				selector: "typeLike",
				format: ["PascalCase"],
				leadingUnderscore: "allow",
			}, {
				selector: "enumMember",
				format: ["UPPER_CASE"],
			}],
		},
	},
	{
		files: ["src/client/**/*.ts"],
		rules: {
			"no-restricted-globals": ["error", ...RESTRICTED_BROWSER_GLOBALS],
		},
	},
	{
		// Node.js scripts: this file, the bundler's, and the data scripts in src.
		files: ["**/*.{js,mjs,cjs}"],
		languageOptions: {
			globals: { console: "readonly", process: "readonly" },
		},
	},
);
