/**
 * Types that differ between the browser and Node.js.
 *
 * base compiles without either platform's types, so these are `unknown`
 * there: base code can pass such values along but can't use them. Each
 * platform's project fills in `PlatformTypes` with its real types by module
 * augmentation (see Platform.d.ts in src/{client,server}), so code there sees
 * the real types and is checked against them.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- empty on purpose: each platform fills it in (see above)
export interface PlatformTypes {}
type Get<K extends string> = PlatformTypes extends { readonly [_ in K]: infer T } ? T : unknown;

/** A connection to one player's client. Only the server has these. */
export type Socket = Get<"socket">;
/** What `setTimeout` returns. */
export type TimeoutHandle = Get<"timeoutHandle">;
