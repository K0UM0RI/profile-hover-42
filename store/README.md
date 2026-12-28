# Packaging "1337 Discord Profile Hover"

The browser packages are built from this folder plus `content.js` and
`styles.css` in the repository root.

| Path | What it is |
|---|---|
| `extension/` | Self-contained service worker, in-popup 42 API setup UI, and icons |
| `build.mjs` | Builds Chrome, Chrome Share, and Firefox unpacked folders + `.zip` files |
| `test/` | End-to-end tests with a fake 42 API (zero network) |
| `PRIVACY.md` | Privacy policy for direct 42 API usage |

## Build packages

From the repository root (Node.js v18+, zero npm dependencies):

```bash
node store/build.mjs
```

Pass `--no-zip` if you only want the unpacked directories:

```bash
node store/build.mjs --no-zip
```

Outputs:
- `store/dist/` & `store/profile-hover-42.zip` — Chrome Web Store build (no fixed `key`).
- `store/dist-share/` & `store/profile-hover-42-chrome-share.zip` — Unpacked Chrome/Edge/Brave share build (includes `INSTALL.txt` and fixed `key` so the extension ID stays stable across updates).
- `store/dist-firefox/` & `store/profile-hover-42-firefox.zip` — Firefox 140+ build.

## Tests

```bash
node --test store/test/*.test.mjs
```
