#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

// curl this from https://norvig.com/ngrams/count_2l.txt
const FILENAME = "ngram3";
const NUM_ENTRIES = 400;

const fileStream = fs.createReadStream(path.resolve(import.meta.dirname, FILENAME + ".txt"));
const rl = readline.createInterface({
	input: fileStream,
	crlfDelay: Infinity
});
let sum = 0;
let num = 0;
const dict = {};
for await (const line of rl) {
	let [gram,count] = line.split(/\s/);
	count = Number.parseFloat(count);
	sum += count;
	dict[gram] = count;
	if (++num === NUM_ENTRIES) break;
}
for (const gram in dict) {
	dict[gram] = +(dict[gram] * 1000 / sum).toFixed(3);
}
fs.writeFileSync(path.resolve(import.meta.dirname, FILENAME + ".json"),
	// "import { JsUtils } from \"../../../defs/JsUtils\";"
	// + "\nexport default JsUtils.deepFreeze("
	// + JSON.stringify(dict, null, "")
	// + ");",
	JSON.stringify(dict, null, "")
);
