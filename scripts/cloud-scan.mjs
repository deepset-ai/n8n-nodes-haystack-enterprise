#!/usr/bin/env node
// Runs the n8n Cloud scanner against the local package. The scanner reads the file list from
// `npm pack --dry-run`, so it checks the same built files that `npm publish` would ship.
import { execFileSync } from 'node:child_process';

console.log('Building...');
execFileSync('npx', ['n8n-node', 'build'], { stdio: 'inherit' });

console.log('Scanning...');
// Exits non-zero (and prints the findings) when the package fails a check.
execFileSync('npx', ['scan-community-package', '.'], { stdio: 'inherit' });
