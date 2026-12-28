# Privacy policy: 1337 Discord Profile Hover

This is an unofficial tool. It is not made or endorsed by 1337, 42, or Discord.

## No third-party server

This extension communicates **directly** from your browser to `https://api.intra.42.fr`
and `https://cdn.intra.42.fr`. There is no proxy server, no analytics, and no database.

## What the extension reads

- On `discord.com`, the text of names you hover or click, to extract a 42 login.
  Discord messages and conversations are never collected or sent anywhere.
- When you hover, click, or search a login, that login is sent directly to the
  official 42 API (`https://api.intra.42.fr/v2/users/<login>`).

## Credentials & storage

- You enter your own 42 API application `Client ID` and `Client Secret` in the
  extension popup.
- Both values and the short-lived 42 OAuth access token are stored locally in
  `chrome.storage.local` inside your browser profile and are only ever sent to
  `https://api.intra.42.fr/oauth/token`.
- Clicking **Disconnect** removes your credentials, token, and cached profiles.

## Profile data & photos

- Profile fields (name, login, email, campus, seat, pool, level, grade, skills,
  projects, evaluation points, wallet, blackhole date, coalition, and photo URL)
  are cached in memory for up to 5 minutes to avoid redundant 42 API calls.
- Photos are loaded by your browser directly from `https://cdn.intra.42.fr` using
  your existing intra session if signed in.

## Contact

Open an issue at <https://github.com/K0UM0RI/profile-hover-42/issues>.
