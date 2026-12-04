// See src/base/defs/Platform.ts.
declare module ":defs/Platform" {
	interface PlatformTypes {
		readonly socket: never; // Only the server has player sockets.
		readonly timeoutHandle: number;
	}
}
export {};
