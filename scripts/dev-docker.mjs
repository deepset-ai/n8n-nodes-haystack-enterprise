#!/usr/bin/env node
// Workaround for `npm run dev` on @n8n/node-cli 1.x: it mounts the whole project into the n8n
// container, and n8n then loads node_modules/**/*.node.js files (for example from @stoplight/prism-cli)
// as nodes and crashes. This runs the same container with node_modules masked by an empty folder.
// Remove it once n8n-node dev no longer crashes on `npm ci`'d projects.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { name } = JSON.parse(readFileSync('package.json', 'utf8'));
const image = process.env.N8N_IMAGE ?? 'docker.n8n.io/n8nio/n8n:latest';
const port = process.env.N8N_PORT ?? '5678';
const target = `/home/node/.n8n/custom/node_modules/${name}`;
const emptyDir = join(tmpdir(), 'n8n-node-dev-empty');
mkdirSync(emptyDir, { recursive: true });

// A full build once (it also copies icons and JSON files), then tsc recompiles on change.
execFileSync('npx', ['n8n-node', 'build'], { stdio: 'inherit' });
const tsc = spawn('npx', ['tsc', '--watch', '--preserveWatchOutput'], { stdio: 'inherit' });

const docker = spawn(
	'docker',
	[
		'run',
		'--rm',
		'--name',
		'n8n-dev',
		'-p',
		`${port}:5678`,
		'-v',
		'n8n-dev-data:/home/node/.n8n',
		'-v',
		`${process.cwd()}:${target}`,
		'-v',
		`${emptyDir}:${target}/node_modules`,
		'-e',
		'N8N_DEV_RELOAD=true',
		'-e',
		'N8N_DIAGNOSTICS_ENABLED=false',
		image,
	],
	{ stdio: 'inherit' },
);

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => docker.kill(signal));
docker.on('exit', (code) => {
	tsc.kill();
	process.exit(code ?? 0);
});
