/** @import * as webpack from "webpack" */
import nodeExternals from "webpack-node-externals";

import {
	MODE,
	PROJECT_ROOT,
	__BaseConfig,
	GAME_SERVERS,
	CLIENT_ES_TARGET,
} from "./webpack.base.config.js";

import CompressionPlugin from "compression-webpack-plugin";
/** @typedef {Exclude<NonNullable<webpack.Configuration["optimization"]>["splitChunks"], undefined | false>["cacheGroups"]} SplitChunksOpts */

/** @type {() => webpack.RuleSetRule[]} */
const WEB_MODULE_RULES = () => Object.freeze([{
	// CSS modules, with webpack's built-in CSS support. Other .css files are global.
	// `import style from "./x.m.css"`, then `style["class-name"]`:
	test: /\.m\.css$/,
	type: "css/module",
	parser: {
		namedExports: false, // one default-exported object of class names,
		parseErrors: true,
		// Rename only classes, ids, and @keyframes names (as css-loader did).
		// Custom properties must keep their names: the colour schemes and the
		// script in index.html set them by name. The others are off so a name
		// used from another file or from code can't silently stop matching.
		dashedIdents: false, grid: false, customIdents: false, container: false, function: false,
	},
	generator: {
		exportsConvention: "as-is", // keyed by the names as written.
		localIdentName: MODE.dev ? "[local]_[hash:base64url:3]" : "[hash:base64url]",
	},
},{
	test: /\.(png|svg|jpe?g|gif)$/,
	type: "asset",
}]);
/**
 */
export const CLIENT_CONFIG = __BaseConfig("client");
{
	/** @type {webpack.Configuration} */
	const _assign = {
		target: ["web", CLIENT_ES_TARGET],
		// Webpack builds the page and its CSS itself. CSS is on by default, but
		// only while no rule claims .css files, and the CSS modules rule does.
		experiments: { css: true },
		entry: {
			// The page lists the stylesheet and script it loads.
			"index": "./src/client/index.html",
		},
		externals: [nodeExternals({
			importType: "root",
		})],
	};
	const config = Object.assign(CLIENT_CONFIG, _assign);
	config.resolve.modules.push(PROJECT_ROOT()); // for requiring assets.
	config.module.rules.push(...WEB_MODULE_RULES());
	Object.assign(config.resolve.alias, {});

	// With a library, webpack also emits the page as an unused JS module.
	// index.ts sets its console global itself.
	delete config.output.library;
	config.optimization.minimizeOptions = {
		// Keep license comments (`<!--! … -->`, `/*! … */`) in place, not in
		// separate *.LICENSE.txt files: they're how we credit Twemoji and others.
		html: { collapseWhitespace: "smart", extractComments: false, comments: /^!/ },
		css: { extractComments: false },
	};
	// Code loads css-common.css and chunk/game-css.css by name.
	config.output.cssFilename = "[name].css";
	config.output.cssChunkFilename = "chunk/[name].css";
	{
		/** @type {SplitChunksOpts} */
		const opts = {
			"game-css": {
				test: /src[/\\]client[/\\]game[/\\].*\.css$/,
				name: "game-css", chunks: "all", priority: 10,
				reuseExistingChunk: true, enforce: true,
			},
		};
		Object.assign(config.optimization.splitChunks.cacheGroups, opts);
	}
	Object.assign(config.module.parser ??= {}, {
		"css/auto": { parseErrors: true }, // .css files other than CSS modules
		html: {
			parseErrors: true,
			// Fills in index.html's placeholder before webpack reads the page.
			// (This runs for every HTML page.)
			template: (source, { resource, emitError }) => {
				if (!resource.endsWith("index.html")) return source;
				const placeholder = "{{gameServerOptions}}";
				if (!source.includes(placeholder)) {
					emitError(new Error(`${placeholder} not found`));
				}
				return source.replace(placeholder, GAME_SERVERS
					.map((host) => `<option value="https://${host}"></option>`).join(""));
			},
		},
	});
	config.output.html = {
		// Adds a CSP <meta> to the page, with a sha256 hash of each inline
		// <script> and <style>, taken after minifying.
		csp: { policy: {
			"default-src": ["'self'"],
			"script-src":  ["'self'"],
			"style-src":   ["'self'", "https://fonts.googleapis.com"],
			"img-src":     ["'self'", "https://twemoji.maxcdn.com", "https://cdn.jsdelivr.net/npm/twemoji"],
			"child-src": "'none'", "object-src": "'none'", "base-uri": "'none'",
			"connect-src": ["'self'", ...GAME_SERVERS.map((origin) => `wss://${origin}/ws/`)],
			"form-action": "'none'", "font-src": ["'self'", "https://fonts.gstatic.com"],
		} },
	};
	if (MODE.prod) { config.plugins.push(
		new CompressionPlugin({
			filename: "[path][base].br[query]",
			algorithm: "brotliCompress",
			test: /\.(js|css|html|svg)$/,
			compressionOptions: { params: {} /* https://brotli.org/encode.html */ },
			threshold: 10240,
			minRatio: 0.8,
		}),
	); }
}
