# 1337 Discord Profile Hover

Hover or click any 1337 / 42 login on Discord in your browser to see that student's profile card, or search any login directly from the extension popup.

**Zero server required:** everything runs directly inside your browser extension using your own 42 API application credentials — no external proxy server, no local Node.js server, and no terminal setup needed.

> Unofficial. Not made or endorsed by 1337, 42, or Discord.

## Preview

<p align="center">
  <img src="demo/screenshot.png" width="700" alt="Compact and expanded 42 profile card with photo and all student data blurred">
</p>

<p align="center"><sub>Compact profile card (left) and expanded <strong>More</strong> view (right). Photo and all student/42 data are blurred for privacy.</sub></p>

<p align="center">
  <img src="demo/popup-screenshot.png" width="700" alt="Extension popup showing 42 API credential setup and connected search/settings view">
</p>

<p align="center"><sub>Extension popup: one-time 42 API setup (left) and connected search, hourly quota, hover controls, and cache actions (right).</sub></p>

## Download

| Browser | Package | Notes |
|---|---|---|
| Chrome, Edge, Brave | [**profile-hover-42-chrome-share.zip**](https://github.com/K0UM0RI/profile-hover-42/releases/latest/download/profile-hover-42-chrome-share.zip) | Unpacked install via Developer mode (keeps a stable extension ID across updates) |
| Firefox 140+ (temporary) | [**profile-hover-42-firefox.zip**](https://github.com/K0UM0RI/profile-hover-42/releases/latest/download/profile-hover-42-firefox.zip) | Unsigned zip for `about:debugging` temporary install |
| Firefox 140+ (permanent) | [**profile-hover-42-firefox.xpi**](https://github.com/K0UM0RI/profile-hover-42/releases/latest/download/profile-hover-42-firefox.xpi) | Signed unlisted add-on (attached automatically on releases built with AMO signing secrets) |

## Setup Guide

### Step 1: Install the extension

#### Chrome, Edge, or Brave
1. Download [**profile-hover-42-chrome-share.zip**](https://github.com/K0UM0RI/profile-hover-42/releases/latest/download/profile-hover-42-chrome-share.zip) and unzip it into a folder you will keep.
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`) and enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select the unzipped folder.
4. Pin **1337 Discord Profile Hover** to your toolbar for quick access.

#### Firefox (140+)
- **Temporary install (`.zip`):**
  1. Download [**profile-hover-42-firefox.zip**](https://github.com/K0UM0RI/profile-hover-42/releases/latest/download/profile-hover-42-firefox.zip).
  2. Open `about:debugging#/runtime/this-firefox`.
  3. Click **Load Temporary Add-on…** and select the downloaded `.zip` *(note: Firefox removes temporary add-ons when you restart the browser)*.
- **Permanent install (signed `.xpi`, when available on a release):**
  1. Download [**profile-hover-42-firefox.xpi**](https://github.com/K0UM0RI/profile-hover-42/releases/latest/download/profile-hover-42-firefox.xpi).
  2. Open `about:addons`, click the gear icon -> **Install Add-on From File…**, and select the `.xpi` (or drag and drop it onto Firefox).

### Step 2: Connect your 42 Intra API app (one-time)

1. Click the extension icon in your browser toolbar *(on Firefox, click **Allow access** first if prompted for Discord / 42 API permissions)*.
2. Click the **42 Intra API** link in the popup (or open `https://profile.intra.42.fr/oauth/applications/new`).
3. Give the app any name (for example, `Discord Profile Hover`), set **Redirect URI** to `http://localhost`, and submit.
4. Copy the generated **UID** (`u-...`) and **Secret** (`s-...`) into the extension popup. Draft inputs stay saved if you click away to copy the second key, and you can use **Show / Hide** to verify the secret.
5. Click **Connect to 42 API**.

### Step 3: Use it on Discord

1. Open or refresh `https://discord.com` in your browser.
2. Hover or click any 42 login in chat messages, reply mentions, `@mentions`, or the member list (e.g., `Name [login]`, `login`, or `@login`).
3. Click **More** on a card to view evaluation points, wallet, validated projects, pool, recent projects, skills, and email — or click the extension icon anytime to search a login directly from the popup.

> **Secret rotation:** 42 rotates application secrets periodically. When that happens, open the popup, click **Update API key**, and paste the new secret.
>
> **Updating the extension (Chrome/Edge/Brave):** Download the latest zip, replace the files in your unpacked folder, and click **Reload** in `chrome://extensions`.

## Features

- **Live Discord support:** Detects 42 logins across chat authors, reply mentions, inline `@mentions`, and the right-hand member list on `discord.com`.
- **Compact & expanded cards:** Shows photo, display name, login with one-click copy, coalition badge, campus, active seat, level & progress bar, active projects, evaluation points, wallet, validated projects, pool, recent projects, skills, and email.
- **Popup search & settings:** Search any 42 login from the toolbar popup, monitor your hourly 42 API quota (`1200 req/hr`), toggle **Show card on hover**, pick a **Hover delay** (`0ms` / `120ms` / `300ms` / `500ms`), restrict cards to the **1337 Discord server**, or **Clear cache**.
- **Built for reliability:** Persistent session cache across MV3 service worker restarts, 42 API rate pacing (~2 req/s), 10s fetch timeouts, automatic retries on `429`/`5xx`, and deduplicated avatar downloads.
- **Privacy-first:** Your 42 credentials stay in local browser storage (`chrome.storage.local`) and are only sent to `https://api.intra.42.fr`. See [PRIVACY.md](PRIVACY.md).

## Build, Test, and Sign from Source

Requires Node.js 18+ (zero npm dependencies):

```bash
# Run end-to-end tests (stubbed Chrome + fake 42 API, zero network)
npm test

# Build unpacked folders and .zip packages into dist/
npm run build

# Build unpacked folders only
npm run build:unpacked
```

### Automated Firefox signing (Mozilla AMO unlisted)

To produce a signed `dist/profile-hover-42-firefox.xpi` locally or automatically via [.github/workflows/release.yml](.github/workflows/release.yml):

1. Generate API credentials at https://addons.mozilla.org/developers/addon/api/key/.
2. Add `AMO_JWT_ISSUER` and `AMO_JWT_SECRET` in your repo's **Settings -> Secrets and variables -> Actions**. Every `v*` tag release will then automatically sign and attach `profile-hover-42-firefox.xpi`.
3. To sign locally:

```bash
AMO_JWT_ISSUER="user:..." AMO_JWT_SECRET="..." npm run sign:firefox
```

## License

[MIT](LICENSE)
