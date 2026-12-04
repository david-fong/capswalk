"use strict";
// The project's Node.js version comes from one place: `devEngines.runtime` in
// the root package.json. The build derives the server's webpack and esbuild
// targets and dist/package.json's `engines` from it. `checkNodeVersionRefs`
// checks the copies that tools need written out by hand.
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
/** @type {(rel: string) => any} */
const readJson = (rel) => JSON.parse(fs.readFileSync(path.resolve(ROOT, rel), "utf8"));

/**
 * The major version in a version or range that names exactly one major, such
 * as `^26.14.0`, `~26.1`, `26.x` or `v26`. NaN for anything else, such as
 * `>=26` or `^24 || ^26`, since the build can't tell which major runs.
 * @type {(range: unknown) => number}
 */
const majorOf = (range) => {
	const match = /^[v^~]?(\d+)(?:\.(?:\d+|x)){0,2}$/.exec(String(range).trim());
	return match ? Number(match[1]) : NaN;
};

const ROOT_PKG = readJson("package.json");
const RUNTIME_RANGE = ROOT_PKG.devEngines?.runtime?.version;
const NODE_MAJOR = majorOf(RUNTIME_RANGE);
if (Number.isNaN(NODE_MAJOR)) {
	throw new Error(`The root package.json's devEngines.runtime.version must name one Node.js major version, like ^26.14.0 (found ${RUNTIME_RANGE}).`);
}
/** The Node.js major version the project runs on and builds its server for. */
exports.NODE_MAJOR = NODE_MAJOR;

/**
 * Lists each hand-written Node.js version that disagrees with the root
 * package.json's `devEngines.runtime`. Empty when all agree.
 * @type {() => string[]}
 */
exports.checkNodeVersionRefs = () => {
	const problems = [];
	const nvmrcPath = path.resolve(ROOT, ".nvmrc");
	const nvmrc = fs.existsSync(nvmrcPath) ? fs.readFileSync(nvmrcPath, "utf8").trim() : undefined;
	if (majorOf(nvmrc) !== NODE_MAJOR) {
		problems.push(nvmrc === undefined ? ".nvmrc is missing" : `.nvmrc names Node.js ${nvmrc}`);
	}
	const bundlerRange = readJson("scripts/webpack/package.json").devEngines?.runtime?.version;
	if (bundlerRange !== RUNTIME_RANGE) {
		problems.push(`scripts/webpack/package.json's devEngines.runtime.version is ${bundlerRange}`);
	}
	const typesRange = ROOT_PKG.devDependencies?.["@types/node"];
	if (majorOf(typesRange) !== NODE_MAJOR) {
		problems.push(`the root package.json's @types/node is ${typesRange}`);
	}
	return problems.map((problem) => `${problem}, but the root package.json's devEngines.runtime.version is ${RUNTIME_RANGE}.`);
};
