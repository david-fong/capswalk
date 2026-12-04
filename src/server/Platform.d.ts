import type WebSocket from "ws";

// See src/base/defs/Platform.ts.
declare module ":defs/Platform" {
	interface PlatformTypes {
		readonly socket: WebSocket;
		readonly timeoutHandle: NodeJS.Timeout;
	}
}
