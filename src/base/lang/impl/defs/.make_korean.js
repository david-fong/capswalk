#!/usr/bin/env node
// This is a script to infer the frequency that a character
// has no final jamo, since the datasets I found didn't
// include such information.
// It uses a list of the top 1000 most common words/phrases.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const UNICODE_BASE = 0xAC00;
const NUM_FINALS = 28; // including when there is no final.
const FILENAME = "Korean1000";

const fileStream = fs.createReadStream(path.resolve(import.meta.dirname, FILENAME + ".txt"));
const rl = readline.createInterface({
	input: fileStream,
	crlfDelay: Infinity
});
let withoutFinals = 0;
let total = 0;
for await (const line of rl) {
	for (const char of line) {
		const offset = char.charCodeAt(0) - UNICODE_BASE;
		if (offset < 0) {
			console.log(char);
			continue;
		}
		if (offset % (NUM_FINALS) === 0) {
			withoutFinals++;
		}
		total++;
	}
}
console.log(withoutFinals / total);
