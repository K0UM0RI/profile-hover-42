# Publishing "1337 Discord Profile Hover"

The packages are built from this folder plus `content.js` and `styles.css` in
the repository root.

| Path | What it is |
|---|---|
| `server/` | Cloudflare Worker that holds the 42 secret |
| `extension/` | Service worker, login popup and icons of the store version |
| `build.mjs` | Writes `store/dist/` and `store/profile-hover-42.zip` |
| `test/` | End-to-end tests with a fake 42 API |
| `PRIVACY.md` | Privacy policy to publish |

## 1. Get the extension ID

Build once with any server address, then load `store/dist` at
`chrome://extensions` with "Load unpacked" and copy its ID.

```bash
node store/build.mjs --api https://example.workers.dev --client-id YOUR_APP_UID --no-zip
```

## 2. Set up the 42 app

At <https://profile.intra.42.fr/oauth/applications>:

1. Add `https://EXTENSION_ID.chromiumapp.org/` as a redirect URI, on its own line.
2. Keep the app secret out of the repository. It only goes to the server (step 3).

## 3. Deploy the server

Put the app UID and the redirect URI in `server/wrangler.toml`, then run these
from `store/server`. They need a free Cloudflare account.

```bash
npx wrangler login
```

```bash
npx wrangler secret put CLIENT_SECRET
```

```bash
openssl rand -hex 32 | npx wrangler secret put SESSION_KEY
```

```bash
npx wrangler deploy
```

The last command prints the server address.

## 4. Build and test

```bash
node store/build.mjs --api https://YOUR_SERVER --client-id YOUR_APP_UID
```

Reload the unpacked `store/dist`, click the extension icon, log in, then refresh
Discord.
Check a photo while signed in to intra, and again in a Chrome profile where you
have only logged in through the extension.

## 5. Publish

1. Register at the Chrome Web Store developer dashboard (one-time fee).
2. Publish `PRIVACY.md` at a public address and check its contact line.
3. Upload `store/profile-hover-42.zip` and choose **Unlisted** visibility.
4. The store gives the item its own ID, which differs from the unpacked one. Add
   its redirect URI to the 42 app and to `ALLOWED_REDIRECTS` (comma separated),
   then deploy the server again.

Answers for the store form:

- **Single purpose:** show a 42 student's profile when hovering their name on Discord.
- **identity:** log the student in with 42.
- **storage:** keep the login session.
- **Your server:** fetch profiles.
- **cdn.intra.42.fr:** load profile photos.
- **discord.com:** read hovered names and show the card.
- **Remote code:** none.

## Firefox

The same build command also writes `store/dist-firefox/` and
`store/profile-hover-42-firefox.zip`, and prints the Firefox redirect address.

1. Add that address to the 42 app (own line) and to `ALLOWED_REDIRECTS` (comma
   separated), then deploy the server again.
2. To try it, open `about:debugging#/runtime/this-firefox`, choose **Load
   Temporary Add-on** and pick `store/dist-firefox/manifest.json`. It is removed
   when Firefox restarts.
3. Click the extension, allow access if asked, log in and refresh Discord.
4. To publish, upload the Firefox zip at <https://addons.mozilla.org/developers/>.

Needs Firefox 140 or newer.

## Sharing with Chrome users without the store

The build also writes `store/profile-hover-42-chrome-share.zip`. Its manifest
holds a public key, so its ID and login redirect address are the same on every
computer. The address must be in the 42 app and in `ALLOWED_REDIRECTS`. Send the
zip; `INSTALL.txt` inside explains the steps. Updates are manual.

## Upkeep

42 replaces the app secret regularly (the app page shows the date). After each
change run `npx wrangler secret put CLIENT_SECRET` again. Users stay logged in.

Changing `SESSION_KEY` logs everyone out. There is no way to log out a single user.

## Tests

```bash
node --test store/test/*.test.mjs
```
