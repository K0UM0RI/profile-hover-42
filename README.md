# Profile Hover for 42

Hover a 42 / 1337 login on Discord in your browser and see that student's profile
card. Discord nicknames like `Name [login]` work best.

Unofficial. Not made or endorsed by 42.

On Discord the card currently appears only in the 1337 server. The extension's
popup can search any login.

<p align="center">
  <img src="demo/screenshot.png" width="700" alt="The profile card in its first view and expanded, with the face, name and login blurred">
</p>

<p align="center"><sub>First view, and after clicking More. The face, name and login are blurred.</sub></p>

## How it works

- `content.js`, `styles.css`: find the login under the cursor and draw the card.
- `store/extension/`: background script and login popup. No secret is shipped.
- `store/server/`: a Cloudflare Worker that holds the 42 app secret and calls the
  42 API. Only logged-in students can look up profiles.

## Build your own

You need a 42 API app and a free Cloudflare account. Follow
[store/README.md](store/README.md). To build the Chrome and Firefox packages:

```bash
node store/build.mjs --api https://YOUR_SERVER --client-id YOUR_APP_UID
```

`store/server/wrangler.toml`, `SHARE_KEY`, and `FIREFOX_ID` in `store/build.mjs`
belong to the original deployment. Replace the app UID, redirect addresses, and
Firefox add-on ID (or pass `--firefox-id`) with yours.

## Tests

```bash
node --test store/test/*.test.mjs
```

See also the [privacy policy](store/PRIVACY.md).

## License

[MIT](LICENSE)
