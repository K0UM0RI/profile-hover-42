// Store version of the service worker. It holds no secret: login and profile
// lookups go through the server in config.js.
// Chrome runs this as a service worker. Firefox lists config.js in the manifest.
if (typeof importScripts === 'function') importScripts('config.js');

const { API_BASE, CLIENT_ID } = self.CONFIG;
const profiles = new Map();
const avatars = new Map();

class LoginRequired extends Error {
  constructor() {
    super('Click the extension icon and log in with 42');
    this.code = 'login_required';
  }
}

const getSession = async () => (await chrome.storage.local.get('session')).session || null;

async function logOut() {
  profiles.clear();
  avatars.clear();
  await chrome.storage.local.remove(['session', 'login']);
}

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Server error ${response.status}`);
  return data;
}

async function logIn() {
  const redirectUri = chrome.identity.getRedirectURL();
  const state = crypto.randomUUID();
  const authUrl = new URL('https://api.intra.42.fr/oauth/authorize');
  authUrl.search = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'public',
    state,
  });

  const result = await chrome.identity.launchWebAuthFlow({ url: authUrl.href, interactive: true });
  const params = new URL(result).searchParams;
  if (params.get('state') !== state || !params.get('code')) {
    throw new Error('Login was not completed');
  }

  const { session, login } = await readJson(
    await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: params.get('code'), redirectUri }),
    })
  );
  await chrome.storage.local.set({ session, login });
  return login;
}

async function serverGet(path) {
  const session = await getSession();
  if (!session) throw new LoginRequired();
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${session}` },
  });
  if (response.status === 401) {
    await logOut();
    throw new LoginRequired();
  }
  return readJson(response);
}

// Keeps one request per key, and forgets it if it fails
function once(store, key, load) {
  if (!store.has(key)) {
    const request = load();
    store.set(key, request);
    request.catch(() => store.delete(key));
  }
  return store.get(key);
}

// The 42 image server refuses anonymous requests, so this uses the student's
// intra cookies. Discord blocks the CDN, so the page receives a data URL.
async function fetchImageAsDataUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('https://cdn.intra.42.fr/')) return null;
  try {
    const response = await fetch(url, { credentials: 'include' });
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !type.startsWith('image/')) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return `data:${type};base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

async function fetchAvatar(urls) {
  for (const url of urls) {
    if (avatars.has(url)) return avatars.get(url);
    const dataUrl = await fetchImageAsDataUrl(url);
    if (dataUrl) {
      avatars.set(url, dataUrl);
      return dataUrl;
    }
  }
  return null;
}

const handlers = {
  async status() {
    const { session, login } = await chrome.storage.local.get(['session', 'login']);
    return { success: true, login: session ? login : null };
  },
  async login() {
    return { success: true, login: await logIn() };
  },
  async logout() {
    await logOut();
    return { success: true };
  },
  async fetchUserProfile({ username }) {
    // Checked first, so cached profiles are not shown after logging out
    if (!(await getSession())) throw new LoginRequired();
    const login = String(username || '');
    const data = await once(profiles, login, () => serverGet(`/profiles/${encodeURIComponent(login)}`));
    return { success: true, data };
  },
  async fetchCoalition({ userId }) {
    const { coalition } = await serverGet(`/coalitions/${Number(userId)}`);
    return { success: Boolean(coalition), coalition };
  },
  async fetchAvatar({ urls }) {
    const dataUrl = await fetchAvatar(Array.isArray(urls) ? urls : []);
    return { success: Boolean(dataUrl), dataUrl };
  },
};

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (!Object.hasOwn(handlers, request.action)) return false;
  handlers[request.action](request)
    .then(sendResponse)
    .catch((error) => sendResponse({ success: false, error: error.message, code: error.code }));
  return true;
});
