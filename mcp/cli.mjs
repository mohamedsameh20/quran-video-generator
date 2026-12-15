#!/usr/bin/env node
// Every MCP tool from the shell, for harnesses without MCP (or for scripts):
//   node mcp/cli.mjs                          list the tools
//   node mcp/cli.mjs help <tool>              a tool's description and JSON arguments
//   node mcp/cli.mjs <tool> '<json args>'     run it; prints JSON, saves images as files
// Example: node mcp/cli.mjs create_reel '{"surah":94,"from":5,"to":8}'
// Images (contact sheets, stills) are written to .cli-images/ and their paths are printed, so an
// agent that can open files can look at them.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_DIR } from '../server/pipeline.mjs';
import { TOOLS } from './server.mjs';

const [name, raw] = process.argv.slice(2);

if (!name || name === 'list' || name === '--help' || name === '-h') {
	console.log('Tools (node mcp/cli.mjs help <tool> for arguments):\n');
	for (const t of TOOLS) console.log(`  ${t.name.padEnd(20)} ${t.description.split(/(?<=[^.g]\.)\s(?=[A-Z])/)[0]}`);
	process.exit(0);
}

if (name === 'help') {
	const tool = TOOLS.find((t) => t.name === raw);
	if (!tool) fail(`Unknown tool: ${raw}`);
	console.log(JSON.stringify({ name: tool.name, description: tool.description, arguments: tool.inputSchema }, null, 2));
	process.exit(0);
}

const tool = TOOLS.find((t) => t.name === name);
if (!tool) fail(`Unknown tool: ${name}. Run "node mcp/cli.mjs" for the list.`);
let args = {};
try {
	args = raw ? JSON.parse(raw) : {};
} catch {
	fail(`Arguments must be JSON, e.g. '{"surah":94,"from":5,"to":8}'`);
}

try {
	const result = /** @type {Record<string, any>} */ ((await tool.run(args)) ?? {});
	const { images = [], ...rest } = result;
	if (images.length) {
		const dir = join(APP_DIR, '.cli-images');
		mkdirSync(dir, { recursive: true });
		rest.image_files = images.map((/** @type {string} */ data, i) => {
			const path = join(dir, `${name}-${Date.now()}-${i + 1}.jpg`);
			writeFileSync(path, Buffer.from(data, 'base64'));
			return path;
		});
	}
	console.log(JSON.stringify(rest, null, 2));
	process.exit(0);
} catch (error) {
	fail(String(/** @type {Error} */ (error).message ?? error));
}

/** @param {string} message @returns {never} */
function fail(message) {
	console.error(JSON.stringify({ error: message }));
	process.exit(1);
}
