// Builds the Chrome and Firefox extension packages (zero external/local server).
//
//   node scripts/build.mjs [--no-zip] [--out path]
//
// All extension source files live in src/.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const outDir = option('out') || join(root, 'dist');
const firefoxOut = option('firefox-out') || join(outDir, 'firefox');
const FIREFOX_ID = option('firefox-id') || 'profile-hover-42@extension';
// Public key that keeps the shared Chrome package ID stable across reloads
// (odjjcjcdkclompgcnnidkmngnnlgplib). The Web Store rejects it, so only that package has it.
const SHARE_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA794RZkVt2kEmPPpdZhmltbss80QDWSNTyollaZo/g0nnupEJ+sVeXkj8Xmw8LYr8sN9BEn1Yg6dUsga9h4NU5OP6XLA75K7uKAeXLFjyf9pzehbwE/9wd0spBUDx3D3oWL/TDeJGBP0AjGFnf1jlStB1e06irp5a/xJmsduXfwIvhqwzpuS2sPuxKWF9F0Gy5TuYMGH2IBwOuMrfhcF2etj1CvWAdJn4PBChMgUkbZHVFegYQxxua3GBMM8+zzegjE7vhfeTKvo+wDRa+ZrHH4DKOoIxKLLEy6PJM2lFnHKTUM1Ucbb7NvMzJQvm0wtjRXycG5Kp+VWNRAzk6iLaAwIDAQAB';

const content = readFileSync(join(src, 'content.js'), 'utf8');
const debugSwitch = /^const DEBUG = true;/m;
if (!debugSwitch.test(content)) fail('content.js: DEBUG switch not found');

const icons = Object.fromEntries([16, 32, 48, 128].map((size) => [size, `icons/icon${size}.png`]));
const discord = ['https://discord.com/*', 'https://*.discord.com/*'];
const manifest = {
  manifest_version: 3,
  name: '1337 Discord Profile Hover',
  version: pkg.version,
  description: 'Unofficial. Hover a 42 login on Discord to see that student’s profile.',
  permissions: ['storage'],
  host_permissions: ['https://api.intra.42.fr/*', 'https://cdn.intra.42.fr/*'],
  action: { default_title: '1337 Discord Profile Hover', default_popup: 'popup.html', default_icon: icons },
  content_scripts: [{ matches: discord, js: ['content.js'], css: ['styles.css'], run_at: 'document_idle' }],
  icons,
};

// The two browsers differ only in how the background script is declared
const targets = [
  {
    dir: join(outDir, 'chrome'),
    zip: 'profile-hover-42.zip',
    manifest: { background: { service_worker: 'background.js' } },
  },
  {
    dir: join(outDir, 'chrome-share'),
    zip: 'profile-hover-42-chrome-share.zip',
    manifest: { key: SHARE_KEY, background: { service_worker: 'background.js' } },
    extras: ['INSTALL.txt'],
  },
  {
    dir: firefoxOut,
    zip: 'profile-hover-42-firefox.zip',
    manifest: {
      background: { scripts: ['background.js'] },
      browser_specific_settings: {
        gecko: {
          id: FIREFOX_ID,
          strict_min_version: '140.0',
          data_collection_permissions: {
            required: ['authenticationInfo', 'personallyIdentifyingInfo', 'websiteContent'],
          },
        },
      },
    },
  },
];

for (const target of targets) {
  const { dir } = target;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  for (const file of ['background.js', 'popup.html', 'popup.css', 'popup.js', 'styles.css']) {
    cpSync(join(src, file), join(dir, file));
  }
  cpSync(join(src, 'icons'), join(dir, 'icons'), { recursive: true });
  for (const file of target.extras || []) cpSync(join(src, file), join(dir, file));
  writeFileSync(join(dir, 'content.js'), content.replace(debugSwitch, 'const DEBUG = false;'));
  writeFileSync(
    join(dir, 'manifest.json'),
    `${JSON.stringify({ ...manifest, ...target.manifest }, null, 2)}\n`
  );

  if (!args.includes('--no-zip')) {
    const zip = join(outDir, target.zip);
    rmSync(zip, { force: true });
    try {
      execFileSync('zip', ['-qr', zip, '.', '-x', '*.DS_Store'], { cwd: dir });
    } catch (error) {
      if (error.code === 'ENOENT' && process.platform === 'win32') {
        execFileSync(
          'powershell',
          [
            '-NoProfile',
            '-Command',
            `Compress-Archive -Path '${join(dir, '*').replace(/'/g, "''")}' -DestinationPath '${zip.replace(/'/g, "''")}' -Force`,
          ],
          { cwd: dir }
        );
      } else if (error.code === 'ENOENT') {
        fail('The "zip" command is not installed. Install zip or pass --no-zip.');
      } else {
        throw error;
      }
    }
    console.log(`Package: ${zip}`);
  }
  console.log(`Unpacked build: ${dir}`);
}
