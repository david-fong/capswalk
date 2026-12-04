#!/usr/bin/env -S node --disable-proto=delete
import fsp from "node:fs/promises";
import webpack from "webpack";
import srcPkg from "../../package.json" with { type: "json" };
import distPkg from "./templates/package.json" with { type: "json" };

import { NODE_MAJOR, checkNodeVersionRefs } from "./node-version.js";
{
	const problems = checkNodeVersionRefs();
	if (problems.length) {
		console.error(["Node.js versions disagree:", ...problems].join("\n  "));
		process.exit(1);
	}
}
// Loaded after the check, which is quick, so a mismatch fails fast.
const { default: configs } = await import("./webpack.config.js");
const { PROJECT_ROOT } = await import("./webpack.base.config.js"); // Already loaded by the line above.

const PRODUCTION_MODE = (process.env.NODE_ENV === "production");
const DO_WATCH = process.argv.includes("--watch");
if (!DO_WATCH) console.info("*note: pass `--watch` for watch mode");
/** @type {(...relative: string[]) => string} */
const DIST = (...relative) => PROJECT_ROOT("dist", ...relative);


if (PRODUCTION_MODE) {
	await import("../../src/client/colours/.update.js");
}


// https://webpack.js.org/api/node/
Object.values(configs).forEach((config) => {
	const compiler = webpack(config);
	if (DO_WATCH) {
		console.info(`running webpack in watch mode (${config.name}) ...`
			+`\nNote: must be restarted if node_modules changes.`);
		compiler.watch(config.watchOptions, (err, stats) => {
			if (err) console.error(err);
			if (stats) console.info(stats.toString(config.stats));
		});
	}
	else {
		compiler.run((err, stats) => {
			console.info(`\n${"=".repeat(32)} ${config.name.toUpperCase()} ${"=".repeat(32)}\n`);
			if (err || stats?.hasErrors()) process.exitCode = 1;
			if (err) {
				console.error(err.stack || err);
				if (err["details"]) { console.error(err["details"]); }
			} else {
				console.info(stats?.toString(config.stats));
				console.info();
			}
			// Close only after the run finishes.
			compiler.close((closeErr) => {
				if (closeErr) console.error(closeErr);
			});
		});
	}
});


if (PRODUCTION_MODE) {
	// Generate dist/package.json:
	const srcPkgKeys = Object.freeze([
		"name", "license", "author",
		"description", "keywords",
		"version", "dependencies", "repository",
	]);
	// Copies, so the imported JSON objects (shared with other modules) stay unchanged.
	const pkg = { ...distPkg };
	(srcPkgKeys).forEach((key) => { pkg[key] = srcPkg[key]; });
	pkg.engines = { node: `${NODE_MAJOR}.x` };
	//pkg["repository"] += "/tree/dist"; // Point to the dist branch.
	// Pin each dependency to the exact version in its range (`^1.2.3` -> `=1.2.3`).
	pkg.dependencies = Object.fromEntries(Object.entries(srcPkg.dependencies)
		.map(([name, at]) => [name, at.replace(/^[\^~]/, "=")]));
	await fsp.mkdir(DIST("client"), { recursive: true });
	const results = await Promise.allSettled([
		fsp.writeFile(DIST("package.json"), JSON.stringify(pkg, undefined, "  ")),
		fsp.copyFile(PROJECT_ROOT("scripts/webpack/templates/stage.sh"), DIST("stage.sh")),
		fsp.copyFile(PROJECT_ROOT(".gitattributes"), DIST(".gitattributes")),
		fsp.copyFile(PROJECT_ROOT(".gitattributes"), DIST("client/.gitattributes")),
		fsp.copyFile(PROJECT_ROOT("LICENSE.md"), DIST("LICENSE.md")),
		fsp.copyFile(PROJECT_ROOT("LICENSE.md"), DIST("client/LICENSE.md")),
		fsp.writeFile(DIST(".gitignore"), "/.ts/\n"),
		fsp.writeFile(DIST(".git"       ), "gitdir: ../.git/worktrees/dist"), // for repair purposes.
		fsp.writeFile(DIST("client/.git"), "gitdir: ../../.git/worktrees/client"), // for repair purposes.
		fsp.writeFile(DIST("client/.nojekyll"), ""),
	]);
	for (const result of results) {
		if (result.status === "rejected") {
			console.error(result.reason);
			process.exitCode = 1;
		}
	}
}
