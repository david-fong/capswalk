const NO_ENUM  = Object.freeze(<const>{ enumerable: false });
const NO_WRITE = Object.freeze(<const>{ writable: false });

export namespace JsUtils {

	/** @requires obj must not contain cycles (circular references). */
	export function deepFreeze<T>(obj: T): TU.DeepRo<T> {
		_deepFreeze(obj);
		return obj as TU.DeepRo<T>;
	}
	function _deepFreeze(obj: any): void {
		for (const key of Object.getOwnPropertyNames(obj)) {
			const val = obj[key];
			if (val !== null && typeof val === "object") {
				_deepFreeze(val);
			}
		}
		Object.freeze(obj);
	}

	/** */
	export function hasProp<T, K extends keyof T>(obj: T, key: K): boolean {
		return Object.prototype.hasOwnProperty.call(obj, key);
	}

	/** */
	export function protoNoEnum<T>(
		ctor: abstract new (...args: any[]) => T,
		...propNames: readonly (keyof T & string)[] | readonly string[]
	): void {
		const hasProps = Object.getOwnPropertyNames(ctor.prototype).freeze();
		propNames.forEach((propName) => {
			if (DEF.DevAssert) {
				if (!hasProps.includes(propName as string)) {
					const msg = `\`${ctor.name}\` prototype has no property named "${propName}"`;
					throw new TypeError(msg); // Mismatched property name.
				}
			}
			Object.defineProperty(ctor.prototype, propName, NO_ENUM);
		});
	}

	export const instNoEnum  = _configProp.bind(null, NO_ENUM) as _ConfigProp;
	export const propNoWrite = _configProp.bind(null, NO_WRITE) as _ConfigProp;

	type _ConfigProp = <T>(inst: T, ...propNames: readonly (keyof T & string)[] | readonly string[]) => void;
	function _configProp<T>(
		descriptor: PropertyDescriptor,
		inst: T, ...propNames: readonly string[]
	): void {
		for (const propName of propNames) {
			if (DEF.DevAssert) {
				const hasProps = Object.getOwnPropertyNames(inst).freeze();
				if (!hasProps.includes(propName as string)) {
					const msg = `\`${Object.getPrototypeOf(inst).constructor.name}\``
					+` instance has no property named "${propName}"`;
					throw new TypeError(msg); // Mismatched property name.
				}
			}
			Object.defineProperty(inst, propName, descriptor);
		}
	}

	export type CamelCaseNameTransforms = Readonly<{
		spaceyLowercase: string;
		spaceyUppercase: string;
		spaceyCapitalized: string;
	}>;
	/**
	 * Nothing ultra fancy. Does not handle Acronyms.
	 */
	export function camelCaseTransforms(camelCaseName: string): CamelCaseNameTransforms {
		const spaceyLowercase = camelCaseName.replace(/[A-Z]/g, (letter) => " " + letter.toLowerCase());
		return Object.freeze({
			spaceyLowercase,
			spaceyUppercase: spaceyLowercase.toUpperCase(),
			spaceyCapitalized: spaceyLowercase.split(' ').map((word) =>
				word.charAt(0).toUpperCase() + word.substring(1)
			).join(' '),
		} satisfies CamelCaseNameTransforms);
	}
}
Object.freeze(JsUtils);