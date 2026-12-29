// Self-contained service worker for "1337 Discord Profile Hover".
// Talks directly to https://api.intra.42.fr using the student's own 42 API
// credentials stored locally in chrome.storage.local — no external or local
// proxy server required.

const API = 'https://api.intra.42.fr';
const API_TIMEOUT_MS = 10000;
const API_MIN_INTERVAL_MS = 520;
const CACHE_TTL_MS = 5 * 60 * 1000;
const PROFILE_CACHE_MAX = 200;
const AVATAR_CACHE_MAX = 100;
const HOURLY_LIMIT = 1200;
const HOUR_MS = 60 * 60 * 1000;
const LOGIN_PATTERN = /^[a-z][a-z0-9_-]{1,19}$/;

const profiles = new Map();
const coalitions = new Map();
const avatars = new Map();
const pending = new Map();
const pendingAvatars = new Map();

let appToken = null;
let appTokenPending = null;
let apiQueue = Promise.resolve();
let lastApiCallAt = 0;
let cacheHydrated = false;
let cacheHydrationPending = null;

const cacheStorage = () => chrome.storage?.session || chrome.storage?.local;

function pruneMap(store) {
  const now = Date.now();
  for (const [key, entry] of store) {
    if (entry.expiresAt && entry.expiresAt <= now) {
      store.delete(key);
    }
  }
}

function serializeCache(store) {
  pruneMap(store);
  const out = {};
  for (const [key, entry] of store) {
    out[key] = entry;
  }
  return out;
}

async function persistCache() {
  const storage = cacheStorage();
  if (!storage?.set) return;
  await storage.set({
    profileCache: serializeCache(profiles),
    coalitionCache: serializeCache(coalitions),
  });
}

async function hydrateCache() {
  if (cacheHydrated) return;
  const storage = cacheStorage();
  if (!storage?.get) {
    cacheHydrated = true;
    return;
  }
  if (!cacheHydrationPending) {
    cacheHydrationPending = storage
      .get(['profileCache', 'coalitionCache'])
      .then((saved) => {
        const now = Date.now();
        if (saved?.profileCache && typeof saved.profileCache === 'object') {
          for (const [key, entry] of Object.entries(saved.profileCache)) {
            if (profiles.size >= PROFILE_CACHE_MAX) break;
            if (entry && (!entry.expiresAt || entry.expiresAt > now) && !profiles.has(key)) {
              profiles.set(key, entry);
            }
          }
        }
        if (saved?.coalitionCache && typeof saved.coalitionCache === 'object') {
          for (const [rawKey, entry] of Object.entries(saved.coalitionCache)) {
            if (coalitions.size >= PROFILE_CACHE_MAX) break;
            const id = Number(rawKey);
            if (
              Number.isInteger(id) &&
              id > 0 &&
              entry &&
              (!entry.expiresAt || entry.expiresAt > now) &&
              !coalitions.has(id)
            ) {
              coalitions.set(id, entry);
            }
          }
        }
        cacheHydrated = true;
      })
      .catch(() => {
        cacheHydrated = true;
      })
      .finally(() => {
        cacheHydrationPending = null;
      });
  }
  return cacheHydrationPending;
}

async function clearAllCaches() {
  profiles.clear();
  coalitions.clear();
  avatars.clear();
  pending.clear();
  pendingAvatars.clear();
  cacheHydrated = true;
  const storage = cacheStorage();
  if (storage?.remove) {
    await storage.remove(['profileCache', 'coalitionCache']).catch(() => {});
  }
}

class SetupRequired extends Error {
  constructor(message = 'Click the extension icon and enter your 42 API credentials') {
    super(message);
    this.code = 'login_required';
  }
}

class ApiError extends Error {
  constructor(message, { status = 0, code = undefined } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function getCredentials() {
  const { credentials } = await chrome.storage.local.get('credentials');
  if (!credentials?.clientId || !credentials?.clientSecret) return null;
  return credentials;
}

async function disconnect() {
  await clearAllCaches();
  appToken = null;
  appTokenPending = null;
  await chrome.storage.local.remove(['credentials', 'appToken', 'rateLimit']);
}

function normalizeRateLimit(saved) {
  const now = Date.now();
  const nextHour = (Math.floor(now / HOUR_MS) + 1) * HOUR_MS;
  if (!saved || !(saved.resetAt > now)) {
    return {
      hourlyUsed: 0,
      hourlyLimit: saved?.hourlyLimit || HOURLY_LIMIT,
      resetAt: nextHour,
    };
  }
  return {
    hourlyUsed: Math.max(0, Number(saved.hourlyUsed) || 0),
    hourlyLimit: Number(saved.hourlyLimit) || HOURLY_LIMIT,
    resetAt: saved.resetAt,
  };
}

async function recordUsage(response) {
  const current = normalizeRateLimit((await chrome.storage.local.get('rateLimit')).rateLimit);
  const headerLimit = Number(response?.headers?.get?.('X-Hourly-RateLimit-Limit'));
  const headerRemaining = Number(response?.headers?.get?.('X-Hourly-RateLimit-Remaining'));
  const next =
    Number.isFinite(headerLimit) && headerLimit > 0 && Number.isFinite(headerRemaining)
      ? {
          hourlyUsed: Math.max(0, headerLimit - headerRemaining),
          hourlyLimit: headerLimit,
          resetAt: current.resetAt,
        }
      : {
          ...current,
          hourlyUsed: current.hourlyUsed + 1,
        };
  await chrome.storage.local.set({ rateLimit: next });
}

function fetchWithTimeout(url, options = {}, timeoutMs = API_TIMEOUT_MS) {
  const init = { ...options };
  if (!init.signal && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    init.signal = AbortSignal.timeout(timeoutMs);
  }
  return fetch(url, init).catch((error) => {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new ApiError('42 took too long to respond, try again', { status: 504, code: 'timeout' });
    }
    throw new ApiError('Could not reach 42 API', { status: 502, code: 'upstream_unreachable' });
  });
}

function pace42Api() {
  const configured = self?.TEST_API_MIN_INTERVAL_MS;
  const minInterval =
    configured !== undefined && Number.isFinite(Number(configured))
      ? Math.max(0, Number(configured))
      : API_MIN_INTERVAL_MS;
  if (minInterval <= 0) return Promise.resolve();

  const wait = apiQueue.then(async () => {
    const remaining = lastApiCallAt + minInterval - Date.now();
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining));
    }
    lastApiCallAt = Date.now();
  });
  apiQueue = wait.catch(() => {});
  return wait;
}

async function requestClientToken(clientId, clientSecret) {
  const response = await fetchWithTimeout(`${API}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    if (response.status === 401 || response.status === 403 || data.error === 'invalid_client') {
      throw new SetupRequired('Invalid or expired 42 API credentials — update them in the extension popup');
    }
    throw new ApiError(data.error_description || data.error || `42 auth failed (${response.status})`, {
      status: response.status,
      code: 'auth_failed',
    });
  }
  const ttlSeconds = Number(data.expires_in) || 3600;
  return { value: data.access_token, expiresAt: Date.now() + ttlSeconds * 1000 };
}

async function getAppToken() {
  if (appToken && appToken.expiresAt > Date.now() + 30000) return appToken.value;
  const saved = (await chrome.storage.local.get('appToken')).appToken;
  if (saved && saved.expiresAt > Date.now() + 30000) {
    appToken = saved;
    return appToken.value;
  }
  const creds = await getCredentials();
  if (!creds) throw new SetupRequired();

  if (!appTokenPending) {
    appTokenPending = requestClientToken(creds.clientId, creds.clientSecret)
      .then(async (token) => {
        appToken = token;
        await chrome.storage.local.set({ appToken: token });
        return token.value;
      })
      .finally(() => {
        appTokenPending = null;
      });
  }
  return appTokenPending;
}

async function apiGet(path, { retries = 2, attempt = 0 } = {}) {
  await pace42Api();
  const token = await getAppToken();
  const response = await fetchWithTimeout(`${API}/v2${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.ok) {
    await recordUsage(response);
    return response.json();
  }
  const retryable =
    response.status === 401 ||
    response.status === 429 ||
    response.status === 502 ||
    response.status === 503 ||
    response.status === 504;
  if (retries > 0 && retryable) {
    if (response.status === 401) {
      appToken = null;
      await chrome.storage.local.remove('appToken');
    } else {
      const retryAfter = Number(response.headers?.get?.('Retry-After'));
      const baseDelay = response.status === 429 ? 1100 * (attempt + 1) : 500 * (attempt + 1);
      const delayMs =
        Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 5000) : baseDelay;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return apiGet(path, { retries: retries - 1, attempt: attempt + 1 });
  }
  if (response.status === 404) {
    throw new ApiError('No 42 profile with this login', { status: 404, code: 'not_found' });
  }
  if (response.status === 429) {
    throw new ApiError('42 is busy, try again shortly', { status: 429, code: 'rate_limited' });
  }
  throw new ApiError(`42 answered with ${response.status}`, { status: response.status, code: 'upstream_error' });
}

function pickCursus(cursusUsers = []) {
  return (
    cursusUsers.find((c) => c.cursus_id === 21 || c.cursus?.slug === '42cursus') ||
    cursusUsers.find(
      (c) => /42/i.test(c.cursus?.name || '') && !/piscine/i.test(c.cursus?.name || '')
    ) ||
    cursusUsers.find((c) => /42/i.test(c.cursus?.name || '')) ||
    cursusUsers[cursusUsers.length - 1] ||
    {}
  );
}

function pickCampus(user) {
  const campuses = user.campus || [];
  const primary = (user.campus_users || []).find((cu) => cu.is_primary);
  if (primary) {
    const match = campuses.find((c) => c.id === primary.campus_id);
    if (match?.name) return match.name;
  }
  return campuses[campuses.length - 1]?.name || 'Unknown';
}

function buildProfile(user) {
  const cursus = pickCursus(user.cursus_users);
  const versions = user.image?.versions || {};
  const projects = (user.projects_users || []).filter(
    (p) => !cursus.cursus_id || (p.cursus_ids || []).includes(cursus.cursus_id)
  );
  const toProject = (p) => ({
    name: p.project?.name || 'Project',
    mark: p.final_mark,
    validated: p['validated?'] === true,
  });
  const finished = projects
    .filter((p) => p.status === 'finished')
    .sort((a, b) => String(b.marked_at || '').localeCompare(String(a.marked_at || '')));

  return {
    id: user.id,
    login: user.login,
    display_name: user.displayname || user.login,
    email: user.email,
    possible_image_urls: [versions.medium, versions.large, user.image?.link, versions.small].filter(Boolean),
    level: cursus.level || 0,
    cursus_name: cursus.cursus?.name || '42 Cursus',
    grade: cursus.grade || null,
    blackholed_at: cursus.blackholed_at || null,
    skills: [...(cursus.skills || [])]
      .sort((a, b) => b.level - a.level)
      .slice(0, 3)
      .map((skill) => ({ name: skill.name, level: skill.level })),
    current_projects: projects
      .filter((p) => p.status !== 'finished' && p.status !== 'parent')
      .slice(0, 4)
      .map(toProject),
    recent_projects: finished.slice(0, 4).map(toProject),
    validated_count: finished.filter((p) => p['validated?'] === true).length,
    campus: pickCampus(user),
    wallet: user.wallet || 0,
    correction_point: user.correction_point || 0,
    location: user.location || null,
    pool_month: user.pool_month || null,
    pool_year: user.pool_year || null,
    alumni: Boolean(user['alumni?']),
    staff: Boolean(user['staff?']),
    intra_url: `https://profile.intra.42.fr/users/${encodeURIComponent(user.login)}`,
  };
}

function cacheGet(store, key) {
  const entry = store.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  store.delete(key);
  store.set(key, entry);
  return entry.value;
}

function cacheSet(store, key, value, maxEntries, ttlMs = 0) {
  store.delete(key);
  if (store.size >= maxEntries) store.delete(store.keys().next().value);
  store.set(key, { value, expiresAt: ttlMs ? Date.now() + ttlMs : 0 });
}

// Keeps one in-flight request per key and caches successful results with a TTL
function once(store, key, load, { max = PROFILE_CACHE_MAX, ttlMs = CACHE_TTL_MS, fresh = false } = {}) {
  const hit = cacheGet(store, key);
  if (hit !== undefined) return Promise.resolve(hit);
  const pendingKey = `${store === coalitions ? 'c' : 'p'}${fresh ? ':fresh' : ''}:${key}`;
  if (!pending.has(pendingKey)) {
    const request = load()
      .then(async (value) => {
        cacheSet(store, key, value, max, ttlMs);
        await persistCache().catch(() => {});
        return value;
      })
      .finally(() => pending.delete(pendingKey));
    pending.set(pendingKey, request);
  }
  return pending.get(pendingKey);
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

// The prefetch and the card ask for the same photo at almost the same time
function loadImage(url) {
  if (!pendingAvatars.has(url)) {
    const request = fetchImageAsDataUrl(url).finally(() => pendingAvatars.delete(url));
    pendingAvatars.set(url, request);
  }
  return pendingAvatars.get(url);
}

// The medium photo already fills the card, so the large one is only a fallback
const mediumFirst = (urls) => {
  const isMedium = (url) => /\/medium_[^/]*$/.test(url);
  return [...urls.filter(isMedium), ...urls.filter((url) => !isMedium(url))];
};

async function fetchAvatar(urls) {
  for (const url of mediumFirst(urls)) {
    const cached = cacheGet(avatars, url);
    if (cached) return cached;
    const dataUrl = await loadImage(url);
    if (dataUrl) {
      cacheSet(avatars, url, dataUrl, AVATAR_CACHE_MAX);
      return dataUrl;
    }
  }
  return null;
}

const handlers = {
  async status() {
    const { credentials, rateLimit } = await chrome.storage.local.get(['credentials', 'rateLimit']);
    const connected = Boolean(credentials?.clientId && credentials?.clientSecret);
    return {
      success: true,
      connected,
      clientId: connected ? credentials.clientId : null,
      rateLimit: connected ? normalizeRateLimit(rateLimit) : null,
    };
  },
  async saveCredentials({ clientId, clientSecret }) {
    const id = String(clientId || '').trim();
    const secret = String(clientSecret || '').trim();
    if (!/^u-[a-z0-9-]+$/i.test(id)) {
      throw new ApiError('Client ID (UID) must start with u-', { code: 'invalid_input' });
    }
    if (!/^s-[a-z0-9-]+$/i.test(secret)) {
      throw new ApiError('Client Secret must start with s-', { code: 'invalid_input' });
    }
    const token = await requestClientToken(id, secret);
    await clearAllCaches();
    appToken = token;
    appTokenPending = null;
    await chrome.storage.local.set({
      credentials: { clientId: id, clientSecret: secret },
      appToken: token,
    });
    return { success: true, connected: true, clientId: id };
  },
  async logout() {
    await disconnect();
    return { success: true };
  },
  async clearCache() {
    await clearAllCaches();
    await chrome.storage.local.set({ cacheClearedAt: Date.now() });
    return { success: true };
  },
  async fetchUserProfile({ username, forceRefresh = false }) {
    if (!(await getCredentials())) throw new SetupRequired();
    await hydrateCache();
    const login = String(username || '').trim().toLowerCase();
    if (!LOGIN_PATTERN.test(login)) throw new ApiError('Invalid login', { status: 400 });
    if (forceRefresh) {
      profiles.delete(login);
      persistCache().catch(() => {});
    }
    const data = await once(
      profiles,
      login,
      async () => buildProfile(await apiGet(`/users/${encodeURIComponent(login)}`)),
      { fresh: forceRefresh }
    );
    if (Array.isArray(data?.possible_image_urls) && data.possible_image_urls.length) {
      fetchAvatar(data.possible_image_urls).catch(() => {});
    }
    return { success: true, data };
  },
  async fetchCoalition({ userId, forceRefresh = false }) {
    if (!(await getCredentials())) throw new SetupRequired();
    await hydrateCache();
    const id = Number(userId);
    if (!Number.isInteger(id) || id <= 0) return { success: false, coalition: null };
    if (forceRefresh) {
      coalitions.delete(id);
      persistCache().catch(() => {});
    }
    const { coalition } = await once(
      coalitions,
      id,
      async () => {
        const all = await apiGet(`/users/${id}/coalitions`);
        const last = Array.isArray(all) ? all[all.length - 1] : null;
        return { coalition: last ? { name: last.name, color: last.color } : null };
      },
      { fresh: forceRefresh }
    );
    return { success: Boolean(coalition), coalition };
  },
  async fetchAvatar({ urls }) {
    const dataUrl = await fetchAvatar(Array.isArray(urls) ? urls : []);
    return { success: Boolean(dataUrl), dataUrl };
  },
};

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (!request || typeof request.action !== 'string' || !Object.hasOwn(handlers, request.action)) {
    return false;
  }
  handlers[request.action](request)
    .then(sendResponse)
    .catch((error) => sendResponse({ success: false, error: error.message, code: error.code }));
  return true;
});
