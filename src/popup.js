const status = document.getElementById('status');
const setupForm = document.getElementById('setup');
const clientIdInput = document.getElementById('client-id');
const clientSecretInput = document.getElementById('client-secret');
const toggleSecretBtn = document.getElementById('toggle-secret');
const saveCredsBtn = document.getElementById('save-creds');
const cancelSetupBtn = document.getElementById('cancel-setup');
const search = document.getElementById('search');
const query = document.getElementById('query');
const searchStatus = document.getElementById('search-status');
const result = document.getElementById('result');
const rateLimitEl = document.getElementById('rate-limit');
const settingsGroup = document.getElementById('settings-group');
const hoverEnabledInput = document.getElementById('hover-enabled');
const hoverDelaySelect = document.getElementById('hover-delay');
const serverSetting = document.getElementById('server-setting');
const only1337 = document.getElementById('only-1337');
const connectedActions = document.getElementById('connected-actions');
const clearCacheBtn = document.getElementById('clear-cache');
const editCredsBtn = document.getElementById('edit-creds');
const disconnectBtn = document.getElementById('action');
const accessBtn = document.getElementById('access-btn');

let isConnected = false;
let savedClientId = '';

function renderRateLimit(stats) {
  if (!rateLimitEl) return;
  if (!isConnected) {
    rateLimitEl.hidden = true;
    rateLimitEl.textContent = '';
    rateLimitEl.className = 'rate-limit';
    return;
  }
  const now = Date.now();
  const expired = !stats || !(stats.resetAt > now);
  const hourlyLimit = Number(stats?.hourlyLimit) || 1200;
  const hourlyUsed = expired ? 0 : Math.max(0, Number(stats?.hourlyUsed) || 0);
  rateLimitEl.textContent = `42 API: ${hourlyUsed}/${hourlyLimit} req/hr · 2 req/s paced`;
  const highUsage = hourlyUsed / hourlyLimit >= 0.8;
  rateLimitEl.className = highUsage ? 'rate-limit warn' : 'rate-limit';
  rateLimitEl.hidden = false;
}

async function saveDraft() {
  if (!chrome.storage?.local?.set) return;
  await chrome.storage.local.set({
    setupDraft: {
      clientId: clientIdInput?.value || '',
      clientSecret: clientSecretInput?.value || '',
    },
  });
}

async function clearDraft() {
  if (!chrome.storage?.local?.remove) return;
  await chrome.storage.local.remove('setupDraft');
}

async function restoreDraft() {
  if (!chrome.storage?.local?.get) return;
  const { setupDraft } = await chrome.storage.local.get('setupDraft');
  if (!setupDraft) return;
  if (clientIdInput && setupDraft.clientId) clientIdInput.value = setupDraft.clientId;
  if (clientSecretInput && setupDraft.clientSecret) clientSecretInput.value = setupDraft.clientSecret;
}

function setSecretVisible(visible) {
  if (clientSecretInput) clientSecretInput.type = visible ? 'text' : 'password';
  if (toggleSecretBtn) {
    toggleSecretBtn.textContent = visible ? 'Hide' : 'Show';
    toggleSecretBtn.setAttribute?.('aria-label', visible ? 'Hide secret' : 'Show secret');
  }
}

function showSetup({ error = null, allowCancel = false, clearSecret = false } = {}) {
  status.textContent = error || 'Enter your 42 API credentials to connect directly.';
  status.className = error ? 'error' : '';
  if (accessBtn) accessBtn.hidden = true;
  if (setupForm) setupForm.hidden = false;
  if (cancelSetupBtn) cancelSetupBtn.hidden = !allowCancel;
  if (clientIdInput && savedClientId && !clientIdInput.value) {
    clientIdInput.value = savedClientId;
  }
  if (clearSecret && clientSecretInput) clientSecretInput.value = '';
  setSecretVisible(false);
  if (saveCredsBtn) saveCredsBtn.disabled = false;
  search.hidden = true;
  if (connectedActions) connectedActions.hidden = true;
  if (settingsGroup) settingsGroup.hidden = true;
  if (serverSetting) serverSetting.hidden = true;
  if (rateLimitEl) rateLimitEl.hidden = true;
  result.replaceChildren();
  say('');
  (clientIdInput?.value ? clientSecretInput : clientIdInput)?.focus?.();
}

function showConnected(clientId, rateLimit, error = null) {
  isConnected = true;
  savedClientId = clientId || savedClientId;
  status.textContent =
    error || 'Connected to 42 API. Hover a name on Discord in your browser.';
  status.className = error ? 'error' : '';
  if (accessBtn) accessBtn.hidden = true;
  if (setupForm) setupForm.hidden = true;
  setSecretVisible(false);
  search.hidden = false;
  if (connectedActions) connectedActions.hidden = false;
  if (disconnectBtn) disconnectBtn.disabled = false;
  if (clearCacheBtn) clearCacheBtn.disabled = false;
  if (settingsGroup) settingsGroup.hidden = false;
  if (serverSetting) serverSetting.hidden = false;
  renderRateLimit(rateLimit);
  query.focus();
}

function say(message) {
  searchStatus.textContent = message;
  searchStatus.hidden = !message;
}

// Accepts "jdoe", "@jdoe" or a whole nickname such as "Jane [jdoe]"
function readLogin(text) {
  const value = text.trim().toLowerCase();
  const login = value.match(/\[\s*([a-z0-9_-]+)\s*\]/)?.[1] || value.replace(/^@/, '');
  return /^[a-z][a-z0-9_-]{1,19}$/.test(login) ? login : null;
}

let latestSearch = 0;

async function findProfile(text) {
  const request = ++latestSearch;
  result.replaceChildren();
  const login = readLogin(text);
  if (!login) return say('Type a 42 login, such as jdoe.');
  say('Searching…');
  let response;
  try {
    response = await chrome.runtime.sendMessage({ action: 'fetchUserProfile', username: login });
  } catch (error) {
    response = { success: false, error: error.message };
  }
  if (request !== latestSearch) return;
  if (response?.code === 'login_required') {
    isConnected = false;
    return showSetup({ error: response.error });
  }
  if (!response?.success) return say(response?.error || 'No response');
  say('');
  showCard(response.data, search, { container: result });
}

search.addEventListener('submit', (event) => {
  event.preventDefault();
  findProfile(query.value);
});

async function send(message) {
  const payload = typeof message === 'string' ? { action: message } : message;
  try {
    return await chrome.runtime.sendMessage(payload);
  } catch (error) {
    return { success: false, error: error.message };
  }
}

if (clientIdInput) clientIdInput.addEventListener('input', () => saveDraft());
if (clientSecretInput) clientSecretInput.addEventListener('input', () => saveDraft());
if (toggleSecretBtn) {
  toggleSecretBtn.addEventListener('click', () => {
    setSecretVisible(clientSecretInput?.type === 'password');
  });
}

if (setupForm) {
  setupForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saveCredsBtn) saveCredsBtn.disabled = true;
    status.textContent = 'Verifying credentials with 42 API…';
    status.className = '';
    const response = await send({
      action: 'saveCredentials',
      clientId: clientIdInput?.value || '',
      clientSecret: clientSecretInput?.value || '',
    });
    if (response?.success) {
      await clearDraft();
      if (clientSecretInput) clientSecretInput.value = '';
      const current = await send('status');
      showConnected(response.clientId || current?.clientId, current?.rateLimit || null);
    } else {
      showSetup({ error: response?.error || 'Could not verify credentials', allowCancel: isConnected });
    }
  });
}

if (cancelSetupBtn) {
  cancelSetupBtn.addEventListener('click', async () => {
    await clearDraft();
    const current = await send('status');
    if (current?.connected) {
      showConnected(current.clientId, current.rateLimit);
    } else {
      showSetup({ clearSecret: true });
    }
  });
}

if (clearCacheBtn) {
  clearCacheBtn.addEventListener('click', async () => {
    clearCacheBtn.disabled = true;
    const response = await send('clearCache');
    clearCacheBtn.disabled = false;
    result.replaceChildren();
    say(response?.success ? 'Cache cleared' : response?.error || 'Could not clear cache');
  });
}

if (editCredsBtn) {
  editCredsBtn.addEventListener('click', async () => {
    await restoreDraft();
    showSetup({ allowCancel: true });
  });
}

if (disconnectBtn) {
  disconnectBtn.addEventListener('click', async () => {
    disconnectBtn.disabled = true;
    const response = await send('logout');
    if (response?.success) {
      await clearDraft();
      isConnected = false;
      savedClientId = '';
      if (clientIdInput) clientIdInput.value = '';
      showSetup({ clearSecret: true });
    } else {
      disconnectBtn.disabled = false;
      status.textContent = response?.error || 'Could not disconnect';
      status.className = 'error';
    }
  });
}

function askForAccess() {
  status.textContent = 'Allow access to Discord and 42 Intra.';
  status.className = '';
  if (setupForm) setupForm.hidden = true;
  search.hidden = true;
  if (connectedActions) connectedActions.hidden = true;
  if (settingsGroup) settingsGroup.hidden = true;
  if (serverSetting) serverSetting.hidden = true;
  if (rateLimitEl) rateLimitEl.hidden = true;
  if (accessBtn) {
    accessBtn.disabled = false;
    accessBtn.hidden = false;
  }
}

if (accessBtn) {
  accessBtn.addEventListener('click', async () => {
    if (await chrome.permissions.request({ origins: neededOrigins() })) await start();
  });
}

async function loadSettings() {
  if (!chrome.storage?.local?.get) return;
  const saved = await chrome.storage.local.get(['only1337Server', 'hoverEnabled', 'hoverDelayMs']);
  if (only1337) only1337.checked = Boolean(saved?.only1337Server);
  if (hoverEnabledInput) {
    hoverEnabledInput.checked = saved?.hoverEnabled !== false;
  }
  if (hoverDelaySelect) {
    hoverDelaySelect.value = String(saved?.hoverDelayMs ?? 120);
    hoverDelaySelect.disabled = hoverEnabledInput ? !hoverEnabledInput.checked : false;
  }
}

if (hoverEnabledInput) {
  hoverEnabledInput.addEventListener('change', () => {
    if (hoverDelaySelect) hoverDelaySelect.disabled = !hoverEnabledInput.checked;
    chrome.storage?.local?.set?.({ hoverEnabled: hoverEnabledInput.checked });
  });
}

if (hoverDelaySelect) {
  hoverDelaySelect.addEventListener('change', () => {
    chrome.storage?.local?.set?.({ hoverDelayMs: Number(hoverDelaySelect.value) });
  });
}

if (only1337) {
  only1337.addEventListener('change', () => {
    chrome.storage?.local?.set?.({ only1337Server: only1337.checked });
  });
}

if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.rateLimit) {
      renderRateLimit(changes.rateLimit.newValue);
    }
  });
}

function neededOrigins() {
  const manifest = chrome.runtime.getManifest();
  return [...manifest.host_permissions, ...manifest.content_scripts[0].matches];
}

async function start() {
  const wanted = neededOrigins();
  if (!(await chrome.permissions.contains({ origins: wanted }))) return askForAccess();
  await loadSettings();
  const res = await send('status');
  if (res?.connected) {
    showConnected(res.clientId, res.rateLimit);
  } else {
    isConnected = false;
    await restoreDraft();
    showSetup({ error: res?.success === false ? res.error : null });
  }
}

start();
