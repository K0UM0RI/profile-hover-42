// Signs the built Firefox extension via Mozilla Add-ons (AMO) as unlisted (self-distributed).
//
// Required environment variables (from https://addons.mozilla.org/developers/addon/api/key/):
//   AMO_JWT_ISSUER  - JWT issuer (e.g. user:12345678:999)
//   AMO_JWT_SECRET  - JWT secret
//
// Usage:
//   npm run build
//   npm run sign:firefox
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(root, 'dist');
const sourceDir = join(distDir, 'firefox');
const artifactsDir = join(distDir, 'firefox-signed');
const outputXpi = join(distDir, 'profile-hover-42-firefox.xpi');

const issuer = process.env.AMO_JWT_ISSUER?.trim();
const secret = process.env.AMO_JWT_SECRET?.trim();

if (!issuer || !secret) {
  console.error(
    'Missing AMO_JWT_ISSUER or AMO_JWT_SECRET.\n' +
      'Create API credentials at https://addons.mozilla.org/developers/addon/api/key/'
  );
  process.exit(1);
}

if (!existsSync(join(sourceDir, 'manifest.json'))) {
  console.error('dist/firefox/manifest.json not found. Run "npm run build" first.');
  process.exit(1);
}

rmSync(artifactsDir, { recursive: true, force: true });
mkdirSync(artifactsDir, { recursive: true });

const result = spawnSync(
  'npx',
  [
    '--yes',
    'web-ext',
    'sign',
    '--channel=unlisted',
    '--source-dir',
    sourceDir,
    '--artifacts-dir',
    artifactsDir,
    '--api-key',
    issuer,
    '--api-secret',
    secret,
  ],
  { stdio: 'inherit', cwd: root, shell: process.platform === 'win32' }
);

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const xpis = readdirSync(artifactsDir).filter((file) => file.endsWith('.xpi'));
if (xpis.length === 0) {
  console.error('AMO signing finished but no .xpi file was produced in dist/firefox-signed.');
  process.exit(1);
}

copyFileSync(join(artifactsDir, xpis[0]), outputXpi);
rmSync(artifactsDir, { recursive: true, force: true });
console.log(`Signed Firefox XPI: ${outputXpi}`);
