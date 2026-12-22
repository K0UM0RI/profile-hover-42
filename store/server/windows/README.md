# Running the Local Server on Windows (No WSL Required)

This runs `store/server/worker.js` natively on Windows using Node.js (v18+), with zero npm dependencies.

## 1. Prerequisites
- Install **Node.js** (v18 or newer) on Windows (`node -v` in Command Prompt / PowerShell).
- Create a 42 OAuth app at `https://profile.intra.42.fr/oauth/applications/new` with Redirect URI:
  ```
  https://odjjcjcdkclompgcnnidkmngnnlgplib.chromiumapp.org/
  ```

## 2. Add your keys
Copy `store/server/.dev.vars.example` to `store/server/.dev.vars` (gitignored) and fill in:
- `CLIENT_ID` (your 42 OAuth UID, starts with `u-`)
- `CLIENT_SECRET` (your 42 OAuth Secret, starts with `s-`)
- `SESSION_KEY` (any random 32+ character string)

## 3. Build the extension for localhost
From the repo root (in Windows PowerShell or Command Prompt):
```powershell
node store/build.mjs --api http://localhost:8787 --client-id YOUR_CLIENT_ID --no-zip
```
Load `store/dist-share` as an unpacked extension in `chrome://extensions`.

## 4. Auto-start on Windows

Choose either (or both):

- **Start automatically when you open Chrome**:
  - Use `store\server\windows\start-chrome-with-server.vbs` to launch Chrome (create a Desktop/Taskbar shortcut pointing to `wscript.exe "<path>\store\server\windows\start-chrome-with-server.vbs"`).
  - It starts `local-server.mjs` silently in the background (if not already running) and opens Chrome.
- **Start automatically at Windows login**:
  - Double-click `store\server\windows\install-startup.bat` to add a hidden startup shortcut to your Windows Startup folder.
