import type WebSocket from "ws";

/** */
export function SOCKET_ID(socket: WebSocket): string | never {
	// What has it got it its socketses?
	// STRING!? or NOTHING!
	if (_socketIds.has(socket)) {
		return _socketIds.get(socket)!;
	} else {
		throw new Error("never");
	}
}
export function SET_SOCKET_ID(socket: WebSocket, id: string): void {
	_socketIds.set(socket, id);
}
const _socketIds = new WeakMap<WebSocket, string>();
