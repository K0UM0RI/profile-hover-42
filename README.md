# Profile Hover for 42

Hover a 42 / 1337 login on Discord in your browser and see that student's profile
card. Discord nicknames like `Name [login]` work best.

Unofficial. Not made or endorsed by 42.

## Demo

Try the hover card without installing anything or creating an account. Clone the
repository and open `demo/index.html` in a browser, then hover a name. It uses
the real `content.js` and `styles.css` with made-up students and sends nothing
over the network.

```bash
git clone https://github.com/radouane-tamouss/profile-hover-42.git
```

```bash
open profile-hover-42/demo/index.html
```

`open` is for macOS; on Linux use `xdg-open`.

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

`store/server/wrangler.toml` and the `SHARE_KEY` in `store/build.mjs` belong to
the original deployment. Replace the app UID and redirect addresses with yours.

## Tests

```bash
node --test store/test/*.test.mjs
```

See also the [privacy policy](store/PRIVACY.md).

## License

[MIT](LICENSE)
