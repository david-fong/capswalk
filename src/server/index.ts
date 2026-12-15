import "my-type-utils/ModNodePlatform";

// =========================================
import os from "node:os";
import path from "node:path";
import http from "node:http";
import Koa from "koa";
import koaStatic from "koa-static";
import { WebSocketServer } from "ws";
import type net from "node:net";
import { JoinerEv } from ":defs/OnlineDefs";
import { SET_SOCKET_ID, SOCKET_ID } from "./SocketId";

/** EXPRESS ROOT */
// At runtime, __dirname resolves to ":/dist/server/"
const CLIENT_ROOT = path.resolve(__dirname, "../client");


const app = new Koa()
.use(koaStatic(CLIENT_ROOT, {
	brotli: DEF.PRODUCTION, //🚩 This must match the value in the webpack config.
	format: false,
	setHeaders: (res, path, stats) => {
		res.removeHeader("x-powered-by");
		res.setHeader("X-Content-Type-Options", "nosniff");
	},
	// TODO.build enable this when lang term caching is configured for webpack.
	maxAge: 0,
	immutable: false, // DEF.PRODUCTION
}));


const server = http.createServer({}, app.callback());


export const wss = new WebSocketServer({
	server: server,
});
import { groups, joinerOnMessage } from "./joinerCb";
import { Group } from "./Group";
import { ServerGame } from "./ServerGame";
wss.on("connection", function onWsConnect(ws, req): void {
	//req.socket.remoteAddress // <- how to get the client's IP address.
	// Upon connection, immediately send a list of existing groups:
	const data = JSON.stringify([
		JoinerEv.Exist.NAME,
		(() => {
			// TODO.design current implementation may suffer when there are many many groups.
			const build: TU.NoRo<JoinerEv.Exist.Sse> = {};
			for (const [groupName, group] of groups) {
				build[groupName] = (group.isCurrentlyPlayingAGame)
				? JoinerEv.Exist.Status.IN_GAME
				: JoinerEv.Exist.Status.IN_LOBBY;
			}
			return build;
		})(),
	]);
	SET_SOCKET_ID(ws, `${Date.now().toString()}_${(Math.random() * 100) % 100}`);
	console.info(`socket connect (server): ${SOCKET_ID(ws)}`);
	ws.send(data);

	// Without this, a protocol error (e.g. invalid UTF-8) would be an
	// unhandled "error" event, which ends the process. ws closes the socket.
	ws.on("error", (err) => {
		console.info(`socket error: ${SOCKET_ID(ws)}: ${err.message}`);
	});
	// Each message is parsed once here and routed by its event name. A bad
	// message closes only its sender's socket, instead of ending the process.
	ws.on("message", (data, isBinary) => {
		// Once closing, ignore messages the client had already sent.
		if (ws.readyState !== ws.OPEN) return; //⚡
		// Close codes: https://www.rfc-editor.org/rfc/rfc6455#section-7.4.1
		if (isBinary) { ws.close(1003); return; } // unsupported data
		let msg: unknown;
		try { msg = JSON.parse(String(data)); } catch { msg = undefined; }
		if (!Array.isArray(msg) || typeof msg[0] !== "string") { ws.close(1008); return; } // policy violation
		const [evName, ...args] = msg as [string, ...unknown[]];
		try {
			if (evName.startsWith("joiner/")) {
				joinerOnMessage(ws, evName, args);
			} else if (evName.startsWith("game/")) {
				ServerGame.socketGame(ws)?.onMessage(ws, evName, args);
			} else {
				Group.socketGroup(ws)?.onMessage(ws, evName, args);
			}
		} catch (err) {
			console.error(`error handling \`${evName}\` from ${SOCKET_ID(ws)}:`, err);
			ws.close(1011); // internal error
		}
	});
});


/** HTTP LISTEN */
server.listen(<net.ListenOptions>{
	port: DEF.PRODUCTION ? 443 : 8080, // TODO.impl there must be a smarter way to do this.
	host: "0.0.0.0",
}, function onServerListening(): void {
	const info = <net.AddressInfo>server.address();
	console.info(
		`\n\nServer mounted to: \`${info.address}:${info.port}\` using ${info.family}.\n`
		+"This host can be reached at any of the following addresses:\n"
	);
	chooseIPAddress().sort().forEach((address) => {
		console.info(/* ${SkServer.PROTOCOL} */`${address}:${info.port}`);
		// ^We can exclude the protocol since it will get defaulted by the client side.
	});
	console.info("");
});


/**
 * @returns An array of non-internal IP addresses from any of the
 * local host's network interfaces.
 *
 * https://en.wikipedia.org/wiki/Private_network
 */
// TODO: change to return a map from each of "public" and "private" to a list of addresses
export const chooseIPAddress = (): Array<string> => {
	return (Object.values(os.networkInterfaces()).flat() as os.NetworkInterfaceInfo[])
	.filter((info) => {
		return !(info.internal); /* && info.family === "IPv4" */
	})
	.map((info) => {
		if (info.family === "IPv6") {
			return `[${info.address}]`;
		} else {
			return info.address;
		}
	});
};