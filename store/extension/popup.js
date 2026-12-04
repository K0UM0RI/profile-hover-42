const status = document.getElementById('status');
const button = document.getElementById('action');
let currentLogin = null;

function show(login, error) {
  currentLogin = login || null;
  status.textContent =
    error ||
    (login
      ? `Logged in as ${login}. Hover a name on Discord in your browser.`
      : 'Log in to see 42 profiles on Discord.');
  button.textContent = login ? 'Log out' : 'Log in with 42';
  button.className = login ? 'secondary' : '';
  button.dataset.action = login ? 'logout' : 'login';
  button.disabled = false;
  button.hidden = false;
}

async function send(action) {
  try {
    return await chrome.runtime.sendMessage({ action });
  } catch (error) {
    return { success: false, error: error.message };
  }
}

function askForAccess() {
  status.textContent = 'Allow access to Discord, 42 photos and the profile server.';
  button.textContent = 'Allow access';
  button.className = '';
  button.dataset.action = 'access';
  button.disabled = false;
  button.hidden = false;
}

function neededOrigins() {
  const manifest = chrome.runtime.getManifest();
  return [...manifest.host_permissions, ...manifest.content_scripts[0].matches];
}

async function start() {
  const wanted = neededOrigins();
  if (!(await chrome.permissions.contains({ origins: wanted }))) return askForAccess();
  const result = await send('status');
  show(result?.login || null, result?.success === false ? result.error : null);
}

button.addEventListener('click', async () => {
  const { action } = button.dataset;
  if (action === 'access') {
    // Must be requested directly from the click
    if (await chrome.permissions.request({ origins: neededOrigins() })) await start();
    return;
  }
  button.disabled = true;
  const result = await send(action);
  if (action === 'login') {
    show(result?.success ? result.login : null, result?.success ? null : result?.error);
  } else {
    show(result?.success ? null : currentLogin, result?.success ? null : result?.error);
  }
});

start();
