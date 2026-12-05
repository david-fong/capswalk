/** @import * as webpack from "webpack" */
import nodeExternals from "webpack-node-externals";

import {
	MODE,
	PROJECT_ROOT,
	__BaseConfig,
	GAME_SERVERS,
	CLIENT_ES_TARGET,
} from "./webpack.base.config.js";

import HtmlPlugin from "html-webpack-plugin";
import CspHtmlPlugin from "csp-html-webpack-plugin";
import MiniCssExtractPlugin from "mini-css-extract-plugin";
import CssMinimizerPlugin from "css-minimizer-webpack-plugin";
import CompressionPlugin from "compression-webpack-plugin";
/** @typedef {Exclude<NonNullable<webpack.Configuration["optimization"]>["splitChunks"], undefined | false>["cacheGroups"]} SplitChunksOpts */

/** @type {() => webpack.RuleSetRule[]} */
const WEB_MODULE_RULES = () => Object.freeze([{
	test: /\.css$/,
	issuer: { not: [/\.m\.css$/] }, // <- solves some output duplication issues
	use: [{
		loader: MiniCssExtractPlugin.loader, options: {}
	}, {
		loader: "css-loader", options: {
			modules: {
				auto: /\.m\.css$/,
				localIdentName: MODE.dev ? "[local]_[hash:base64:3]" : "[hash:base64]",
				// `import style from "./x.m.css"`, then `style["class-name"]`:
				namedExport: false, // one default-exported object of class names,
				exportLocalsConvention: "asIs", // keyed by the names as written.
			},
		},
	}],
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
		entry: {
			"css-common": {
				import: "./src/client/style/common.css",
			},
			"index": {
				import: "./src/client/index.ts",
				dependOn: "css-common",
			},
		},
		externals: [nodeExternals({
			importType: "root",
		})],
	};
	const config = Object.assign(CLIENT_CONFIG, _assign);
	config.resolve.modules.push(PROJECT_ROOT()); // for requiring assets.
	config.module.rules.push(...WEB_MODULE_RULES());
	Object.assign(config.resolve.alias, {});

	// html-webpack-plugin already minifies the page. webpack's own HTML
	// minifier would also rewrite the inline script after
	// csp-html-webpack-plugin has hashed it, so the CSP would block it.
	config.optimization.minimizeOptions = { html: false };
	config.optimization.minimizer = ["...", new CssMinimizerPlugin({
		minimizerOptions: { preset: ["default", { discardComments: {} }] }
	})];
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
	/** @type {HtmlPlugin.Options} */
	const htmlPluginOptions = {
		template: PROJECT_ROOT("src/client/index.ejs"),
		favicon:  PROJECT_ROOT("src/client/favicon.png"),
		inject: false,
		templateParameters: (compilation, assets, assetTags, options) => {
			return {
				compilation, webpackConfig: compilation.options,
				htmlWebpackPlugin: { tags: assetTags, files: assets, options },
				// Custom HTML templates for index.ejs:
				wellKnownGameServers: GAME_SERVERS,
			};
		},
	};
	config.plugins.push(
		new HtmlPlugin(htmlPluginOptions),
		// Pinned to 5.0.0 in package.json: 5.0.1 and later rewrite the page with
		// another HTML parser, which turns `=>` in the inline script into `=&gt;`
		// (breaking the script and its hash) and `<!DOCTYPE html>` into `<!DOCTYPE >`.
		// https://github.com/slackhq/csp-html-webpack-plugin/issues/126 (the project is archived).
		new CspHtmlPlugin({
			"default-src": ["'self'"],
			"script-src":  ["'self'"],
			"style-src":   ["'self'", "https://fonts.googleapis.com"],
			"img-src":     ["'self'", "https://twemoji.maxcdn.com", "https://cdn.jsdelivr.net/npm/twemoji"],
			"child-src": "'none'", "object-src": "'none'", "base-uri": "'none'",
			"connect-src": ["'self'", ...GAME_SERVERS.map((origin) => `wss://${origin}/ws/`)],
			"form-action": "'none'", "font-src": ["'self'", "https://fonts.gstatic.com"] },{
			hashingMethod: "sha256",
			hashEnabled:  { "script-src": true,  "style-src": false },
			nonceEnabled: { "script-src": false, "style-src": false },
		}),
		new MiniCssExtractPlugin({
			filename: "[name].css",
			chunkFilename: "chunk/[name].css",
			attributes: { disable: "true" },
		}),
	);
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
