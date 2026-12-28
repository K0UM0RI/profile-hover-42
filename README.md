# 1337 Discord Profile Hover

Hover a 1337 / 42 login on Discord in your browser and see that student's profile
card. You can also search any login directly from the extension's popup.

**Zero server required:** the extension talks directly to the 42 Intra API using
your own 42 API application credentials stored locally in your browser.

Unofficial. Not made or endorsed by 1337, 42 or Discord.

<p align="center">
  <img src="demo/screenshot.png" width="700" alt="The profile card in its first view and expanded, with the photo and all student details blurred">
</p>

<p align="center"><sub>First view, and after clicking More. The photo and all student details are blurred.</sub></p>

## Setup (Chrome, Edge, Brave)

1. Build the extension (requires Node.js):
   ```bash
   node store/build.mjs --no-zip
   ```
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and select `store/dist-share`.
3. Click the extension icon in your browser toolbar:
   - Click the **42 Intra API** link to create a free 42 API app (any Redirect URI like `http://localhost` works).
   - Paste your **Client ID (UID)** (`u-...`) and **Client Secret** (`s-...`), then click **Connect to 42 API**.
4. Reload Discord in your browser and hover any 42 login (e.g., `Name [login]` or `login`).

When 42 rotates your app secret, just open the extension popup, click **Update API key**, and paste the new secret.

## Setup (Firefox)

1. Run `node store/build.mjs --no-zip`.
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and pick `store/dist-firefox/manifest.json`.
3. Click the extension icon, allow permissions if asked, and enter your 42 API UID & Secret.
4. Reload Discord.

## Features

- Profile card with photo, level, coalition, campus, seat, and projects in progress.
- **More** shows evaluation points, wallet, recent projects, skills, and email.
- Copy login, refresh card, or open the student's profile on intra.
- Search any login from the popup.
- Optional **Only show cards on the 1337 Discord server** filter.
- Built-in 42 API rate pacing (~2 req/s), timeouts, and automatic retries for transient `429`/`5xx` errors.

## How it works

- `content.js`, `styles.css`: detects 42 logins on Discord and renders the profile card.
- `store/extension/background.js`: talks directly to `https://api.intra.42.fr` and `https://cdn.intra.42.fr` using credentials saved locally in `chrome.storage.local`.
- `store/extension/popup.*`: in-extension UI for connecting/updating your 42 API keys, searching logins, and toggling settings.

## Tests

```bash
node --test store/test/*.test.mjs
```

## License

[MIT](LICENSE)
