# 1337 Discord Profile Hover

Hover a 1337 / 42 login on Discord in your browser and see that student's profile
card. You can also search any login directly from the extension's popup.

**Zero server required:** everything runs directly inside your browser extension
using your own 42 API application credentials — no external proxy server, no
local Node.js server, and no terminal setup needed.

Unofficial. Not made or endorsed by 1337, 42, or Discord.

## Download

| Browser | File |
|---|---|
| Chrome, Edge, Brave | [**Download for Chrome**](https://github.com/K0UM0RI/profile-hover-42/releases/latest/download/profile-hover-42-chrome-share.zip) |
| Firefox 140 or newer | [**Download for Firefox**](https://github.com/K0UM0RI/profile-hover-42/releases/latest/download/profile-hover-42-firefox.zip) |

<p align="center">
  <img src="demo/screenshot.png" width="700" alt="The profile card in its first view and expanded, with the photo and all student details blurred">
</p>

<p align="center"><sub>First view, and after clicking More. The photo and all student details are blurred.</sub></p>

## Install in Chrome, Edge, or Brave

1. Download [**profile-hover-42-chrome-share.zip**](https://github.com/K0UM0RI/profile-hover-42/releases/latest/download/profile-hover-42-chrome-share.zip) and unzip it into a folder you will keep.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select that folder.
4. Click the extension icon in your browser toolbar:
   - Click the **42 Intra API** link to create a free 42 API app at `https://profile.intra.42.fr/oauth/applications/new` (any Redirect URI like `http://localhost` works).
   - Paste your **Client ID (UID)** (`u-...`) and **Client Secret** (`s-...`) — typed fields stay saved even if you click off the popup to copy the second key.
   - Click **Connect to 42 API**.
5. Refresh Discord in your browser and hover any 42 login (such as `Name [login]` or `login`).

> **Secret rotation:** 42 rotates app secrets periodically. When that happens, open the extension popup, click **Update API key**, and paste the new secret.
>
> **Updating the extension:** Download the latest zip, replace the files in your folder, and click **Reload** in `chrome://extensions`.

## Install in Firefox

1. Download [**profile-hover-42-firefox.zip**](https://github.com/K0UM0RI/profile-hover-42/releases/latest/download/profile-hover-42-firefox.zip).
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and choose the downloaded zip.
4. Click the extension icon, allow permissions if prompted, and enter your 42 API **Client ID** and **Client Secret**.
5. Refresh Discord.

## Features

- Profile card with photo, level, coalition, campus, seat, and projects in progress.
- **More** shows evaluation points, wallet, recent projects, skills, and email.
- Copy login, refresh card, or open the student's profile on intra.
- Search any 42 login directly from the popup.
- Optional **Show card on hover** toggle, configurable **Hover delay** (`0–500ms`), and **Only show cards on the 1337 Discord server** toggle.
- Persistent session cache across service worker restarts (plus a **Clear cache** button in the popup) to save 42 API quota.
- Built-in 42 API rate pacing (~2 req/s), 10s timeouts, automatic retries on `429`/`5xx`, and avatar download deduplication.
- Show/hide toggle for the Client Secret field during setup.
- Credentials are stored locally in your browser (`chrome.storage.local`) and sent only to `https://api.intra.42.fr`. See [PRIVACY.md](PRIVACY.md).

## Build from source

Requires Node.js v18+ (zero npm dependencies):

```bash
npm run build
```

This creates unpacked builds (`dist/chrome`, `dist/chrome-share`, `dist/firefox`) and `.zip` packages (`dist/profile-hover-42.zip`, `dist/profile-hover-42-chrome-share.zip`, `dist/profile-hover-42-firefox.zip`). Run `npm run build:unpacked` (or pass `--no-zip` to `node scripts/build.mjs`) to skip zipping.

## Tests

```bash
npm test
```

## License

[MIT](LICENSE)
