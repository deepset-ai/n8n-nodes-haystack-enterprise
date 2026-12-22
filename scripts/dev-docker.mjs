#!/usr/bin/env node
// Workaround for `npm run dev` on @n8n/node-cli 1.x: it mounts the whole project into the n8n
// container, and n8n then loads node_modules/**/*.node.js files (for example from @stoplight/prism-cli)
// as nodes and crashes. This runs the same container with node_modules masked by an empty folder.
// Remove it once n8n-node dev no longer crashes on `npm ci`'d projects.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { name } = JSON.parse(readFileSync('package.json', 'utf8'));
const engine = process.env.CONTAINER_ENGINE ?? 'docker';
const image = process.env.N8N_IMAGE ?? 'docker.n8n.io/n8nio/n8n:latest';
const port = process.env.N8N_PORT ?? '5678';
const baseUrl = `http://localhost:${port}`;
const target = `/home/node/.n8n/custom/node_modules/${name}`;
// SELinux relabelling, as n8n-node dev does for Podman.
const mountSuffix = engine === 'podman' ? ':z' : '';
// One data volume per image: n8n can't downgrade a database a newer version already migrated.
const dataVolume = `n8n-dev-data-${image.replace(/[^a-zA-Z0-9_.-]/g, '-')}`;
const emptyDir = join(tmpdir(), 'n8n-node-dev-empty');
mkdirSync(emptyDir, { recursive: true });

// n8n keeps loaded node classes in memory: it only picks up a rebuild after this call.
async function reload() {
	try {
		const response = await fetch(`${baseUrl}/rest/dev/reload`, { method: 'POST' });
		console.log(
			response.ok
				? '[dev:docker] n8n reloaded'
				: `[dev:docker] reload: n8n answered ${response.status}`,
		);
	} catch {
		console.log(`[dev:docker] reload: n8n not reachable at ${baseUrl}`);
	}
}

async function reloadWhenReady() {
	for (let i = 0; i < 150; i++) {
		try {
			if ((await fetch(`${baseUrl}/healthz`)).ok) return reload();
		} catch {}
		await new Promise((resolve) => setTimeout(resolve, 2000));
	}
}

// A full build once (it also copies icons and JSON files), then tsc recompiles on change.
execFileSync('npx', ['n8n-node', 'build'], { stdio: 'inherit' });
// Run tsc through node, not npx, so killing it ends the compiler and not just a wrapper.
const tscBin = createRequire(import.meta.url).resolve('typescript/bin/tsc');
const tsc = spawn(process.execPath, [tscBin, '--watch', '--preserveWatchOutput'], {
	stdio: ['inherit', 'pipe', 'inherit'],
});
tsc.stdout.on('data', (chunk) => {
	process.stdout.write(chunk);
	if (chunk.toString().includes('Found 0 errors')) void reload();
});

const container = spawn(
	engine,
	[
		'run',
		'--rm',
		'--name',
		'n8n-dev',
		'-p',
		`${port}:5678`,
		'-v',
		`${dataVolume}:/home/node/.n8n`,
		'-v',
		`${process.cwd()}:${target}${mountSuffix}`,
		'-v',
		`${emptyDir}:${target}/node_modules${mountSuffix}`,
		'-e',
		'N8N_DEV_RELOAD=true',
		'-e',
		'N8N_DIAGNOSTICS_ENABLED=false',
		image,
	],
	{ stdio: 'inherit' },
);
void reloadWhenReady();

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => container.kill(signal));
container.on('exit', (code) => {
	tsc.kill();
	process.exit(code ?? 0);
});
