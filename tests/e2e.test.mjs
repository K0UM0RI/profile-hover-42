// Runs the built self-contained extension service worker directly against a
// fake 42 API, with Chrome stubbed and no network or proxy server.
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = mkdtempSync(join(tmpdir(), 'ph42-'));
const chromeDir = join(dist, 'chrome');
const shareDir = join(dist, 'chrome-share');
const firefoxDir = join(dist, 'firefox');
execFileSync('node', [join(root, 'scripts', 'build.mjs'), '--out', dist, '--no-zip']);

after(() => {
  rmSync(dist, { recursive: true, force: true });
});

const TEST_UID = 'u-test-uid-1234';
const TEST_SECRET = 's-test-secret-5678';
let calls;

const reply = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers });

async function fake42(input, init = {}) {
  const url = new URL(input);
  calls.push(url.pathname);
  if (url.pathname === '/oauth/token') {
    const body = new URLSearchParams(init.body);
    if (body.get('client_secret') === 's-bad-secret') {
      return reply({ error: 'invalid_client' }, 401);
    }
    return reply({ access_token: 'tok-valid', expires_in: 7200 });
  }
  if (url.pathname === '/v2/users/jdoe') {
    return reply({ id: 7, login: 'jdoe', phone: 'private', cursus_users: [], projects_users: [] });
  }
  if (url.pathname === '/v2/users/7/coalitions') {
    return reply([{ name: 'Freax', color: '#b061ff' }]);
  }
  return reply({}, 404);
}

function startExtension({
  firefox = false,
  loadImage,
  fetchImpl = fake42,
  minIntervalMs = 0,
  localStore = {},
  sessionStore = {},
} = {}) {
  const saved = localStore;
  const session = sessionStore;
  let listener;
  const makeArea = (store) => ({
    get: async (keys) => Object.fromEntries([keys].flat().map((k) => [k, store[k]])),
    set: async (values) => Object.assign(store, values),
    remove: async (keys) => [keys].flat().forEach((k) => delete store[k]),
  });
  const chrome = {
    storage: {
      local: makeArea(saved),
      session: makeArea(session),
    },
    runtime: { onMessage: { addListener: (fn) => (listener = fn) } },
  };
  const context = vm.createContext({
    chrome,
    URL,
    URLSearchParams,
    crypto,
    btoa,
    console,
    setTimeout,
    clearTimeout,
    TEST_API_MIN_INTERVAL_MS: minIntervalMs,
    fetch: (url, init) =>
      loadImage && String(url).startsWith('https://cdn.intra.42.fr/')
        ? loadImage(url)
        : fetchImpl(url, init),
  });
  context.self = context;
  const dir = firefox ? firefoxDir : chromeDir;
  const run = (file) => vm.runInContext(readFileSync(join(dir, file), 'utf8'), context);
  if (firefox) {
    JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).background.scripts.forEach(run);
  } else {
    run('background.js');
  }
  const send = (message) => new Promise((resolve) => listener(message, {}, resolve));
  return { send, saved, session, context };
}

beforeEach(() => {
  calls = [];
});

test('asks to configure 42 API credentials before showing profiles', async () => {
  const result = await startExtension().send({ action: 'fetchUserProfile', username: 'jdoe' });
  assert.equal(result.code, 'login_required');
  assert.equal(calls.length, 0);
});

test('saves valid credentials, loads profile & coalition directly from 42 API, then disconnects', async () => {
  const { send, saved } = startExtension();
  const connected = await send({
    action: 'saveCredentials',
    clientId: TEST_UID,
    clientSecret: TEST_SECRET,
  });
  assert.equal(connected.success, true);
  assert.equal(connected.connected, true);

  const first = await send({ action: 'fetchUserProfile', username: 'jdoe' });
  await send({ action: 'fetchUserProfile', username: 'jdoe' });
  assert.equal(first.data.login, 'jdoe');
  assert.equal(first.data.phone, undefined);
  assert.equal(calls.filter((p) => p === '/v2/users/jdoe').length, 1);
  assert.equal((await send({ action: 'fetchCoalition', userId: 7 })).coalition.name, 'Freax');

  await send({ action: 'logout' });
  assert.equal(saved.credentials, undefined);
  assert.equal((await send({ action: 'fetchUserProfile', username: 'jdoe' })).code, 'login_required');
});

test('rejects malformed or invalid 42 API credentials', async () => {
  const { send, saved } = startExtension();
  const badFormat = await send({ action: 'saveCredentials', clientId: 'not-a-uid', clientSecret: TEST_SECRET });
  assert.equal(badFormat.success, false);
  assert.equal(calls.length, 0);

  const badSecret = await send({ action: 'saveCredentials', clientId: TEST_UID, clientSecret: 's-bad-secret' });
  assert.equal(badSecret.success, false);
  assert.equal(badSecret.code, 'login_required');
  assert.equal(saved.credentials, undefined);
});

test('the Firefox build connects and loads a profile directly', async () => {
  const { send } = startExtension({ firefox: true });
  assert.equal((await send({ action: 'saveCredentials', clientId: TEST_UID, clientSecret: TEST_SECRET })).success, true);
  assert.equal((await send({ action: 'fetchUserProfile', username: 'jdoe' })).data.login, 'jdoe');
});

test('reports an unknown student with not_found code', async () => {
  const { send } = startExtension();
  await send({ action: 'saveCredentials', clientId: TEST_UID, clientSecret: TEST_SECRET });
  const result = await send({ action: 'fetchUserProfile', username: 'nobody' });
  assert.match(result.error, /No 42 profile/);
  assert.equal(result.code, 'not_found');
});

test('retries transient 429/503 errors and paces concurrent 42 API calls', async () => {
  let attempts = 0;
  const timestamps = [];
  const customFetch = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname === '/v2/users/flaky') {
      attempts += 1;
      if (attempts === 1) return reply({}, 429, { 'Retry-After': '0' });
      if (attempts === 2) return reply({}, 503);
      return reply({ id: 9, login: 'flaky', cursus_users: [], projects_users: [] });
    }
    if (url.pathname.startsWith('/v2/users/paced')) {
      timestamps.push(Date.now());
      const loginName = url.pathname.split('/').pop();
      return reply({ id: 10, login: loginName, cursus_users: [], projects_users: [] });
    }
    return fake42(input, init);
  };

  const ext = startExtension({ fetchImpl: customFetch, minIntervalMs: 0 });
  await ext.send({ action: 'saveCredentials', clientId: TEST_UID, clientSecret: TEST_SECRET });
  const flaky = await ext.send({ action: 'fetchUserProfile', username: 'flaky' });
  assert.equal(flaky.success, true);
  assert.equal(attempts, 3);

  const paced = startExtension({ fetchImpl: customFetch, minIntervalMs: 45 });
  await paced.send({ action: 'saveCredentials', clientId: TEST_UID, clientSecret: TEST_SECRET });
  const [r1, r2] = await Promise.all([
    paced.send({ action: 'fetchUserProfile', username: 'paceda' }),
    paced.send({ action: 'fetchUserProfile', username: 'pacedb' }),
  ]);
  assert.equal(r1.success, true);
  assert.equal(r2.success, true);
  assert.equal(timestamps.length, 2);
  assert.ok(timestamps[1] - timestamps[0] >= 35, `expected paced gap >= 35ms, got ${timestamps[1] - timestamps[0]}ms`);
});

test('the package holds no hardcoded secrets and no debug logging', () => {
  for (const dir of [chromeDir, shareDir, firefoxDir]) {
    const files = readdirSync(dir, { recursive: true }).filter((f) => /\.(js|json|html)$/.test(f));
    for (const file of files) {
      assert.doesNotMatch(readFileSync(join(dir, file), 'utf8'), /s-s4t2|u-s4t2/, file);
    }
    assert.match(readFileSync(join(dir, 'content.js'), 'utf8'), /^const DEBUG = false;/m);
  }
});

test('only the shared Chrome package carries the fixed key', () => {
  const manifest = (dir) => JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  assert.ok(manifest(shareDir).key);
  assert.equal(manifest(chromeDir).key, undefined);
  assert.equal(manifest(firefoxDir).key, undefined);
});

test('buildProfile prefers 42cursus over piscine and selects primary campus', () => {
  const { context } = startExtension();
  const profile = context.buildProfile({
    id: 42,
    login: 'jdoe',
    displayname: 'Jane Doe',
    campus: [
      { id: 1, name: 'Paris' },
      { id: 16, name: 'Khouribga' },
    ],
    campus_users: [
      { campus_id: 1, is_primary: false },
      { campus_id: 16, is_primary: true },
    ],
    cursus_users: [
      { cursus_id: 9, level: 4.5, cursus: { name: '42 Piscine', slug: 'c-piscine' }, skills: [] },
      { cursus_id: 21, level: 9.25, grade: 'Member', cursus: { name: '42cursus', slug: '42cursus' }, skills: [] },
    ],
    projects_users: [],
  });
  assert.equal(profile.cursus_name, '42cursus');
  assert.equal(profile.level, 9.25);
  assert.equal(profile.campus, 'Khouribga');
});

test('background worker handles invalid coalition IDs and forceRefresh bypasses cache', async () => {
  const { send } = startExtension();
  await send({ action: 'saveCredentials', clientId: TEST_UID, clientSecret: TEST_SECRET });
  const bad = await send({ action: 'fetchCoalition', userId: 'not-a-number' });
  assert.equal(bad.success, false);
  assert.equal(calls.filter((p) => p.includes('/coalitions')).length, 0);

  await send({ action: 'fetchUserProfile', username: 'jdoe' });
  await send({ action: 'fetchUserProfile', username: 'jdoe', forceRefresh: true });
  assert.equal(calls.filter((p) => p === '/v2/users/jdoe').length, 2);

  const statusAfter = await send({ action: 'status' });
  assert.equal(statusAfter.rateLimit.hourlyUsed, 2);
  assert.equal(statusAfter.rateLimit.hourlyLimit, 1200);

  await send({ action: 'fetchCoalition', userId: 7 });
  await send({ action: 'fetchCoalition', userId: 7, forceRefresh: true });
  assert.equal(calls.filter((p) => p === '/v2/users/7/coalitions').length, 2);
});

test('a photo requested twice at once is downloaded once, medium size first', async () => {
  const downloads = [];
  const { send } = startExtension({
    loadImage: async (url) => {
      downloads.push(url.split('/').pop());
      return new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/jpeg' } });
    },
  });
  const urls = ['large', 'medium'].map((size) => `https://cdn.intra.42.fr/users/x/${size}_jdoe.jpg`);
  const results = await Promise.all([1, 2].map(() => send({ action: 'fetchAvatar', urls })));
  assert.ok(results.every((result) => result.success));
  assert.deepEqual(downloads, ['medium_jdoe.jpg']);
});

test('a refresh does not reuse a lookup that is already running', async () => {
  const { send } = startExtension();
  await send({ action: 'saveCredentials', clientId: TEST_UID, clientSecret: TEST_SECRET });
  await Promise.all([
    send({ action: 'fetchUserProfile', username: 'jdoe' }),
    send({ action: 'fetchUserProfile', username: 'jdoe', forceRefresh: true }),
  ]);
  assert.equal(calls.filter((p) => p === '/v2/users/jdoe').length, 2);
});

test('content.js login extraction ignores uppercase tags and UI headings, and blocks unsafe URLs', () => {
  const noop = () => {};
  const ctx = vm.createContext({
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Node: { ELEMENT_NODE: 1 },
    Element: class {},
    MutationObserver: class { observe() {} },
    document: { readyState: 'loading', addEventListener: noop, querySelector: () => null, querySelectorAll: () => [] },
    window: { innerWidth: 1280, innerHeight: 720 },
    chrome: { runtime: { sendMessage: noop } },
  });
  vm.runInContext(readFileSync(join(root, 'src', 'content.js'), 'utf8'), ctx);

  assert.equal(ctx.extract42Login('Sam [srivers]'), 'srivers');
  assert.equal(ctx.extract42Login('Sam [DBZ]'), null);
  assert.equal(ctx.extract42Login('Settings'), null);
  assert.equal(ctx.extract42Login('John Doe'), null);
  assert.equal(ctx.extract42Login('@jdoe'), 'jdoe');
  assert.equal(ctx.extract42Login('se7tlilServer Tag'), 'se7tlil');
  assert.equal(ctx.extract42Login('jdoe | Jane'), 'jdoe');
  assert.equal(ctx.extract42Login('hey are you coming today'), null);
  assert.equal(ctx.safeHref('javascript:alert(1)'), '#');
  assert.equal(ctx.safeHref('https://profile.intra.42.fr/users/jdoe'), 'https://profile.intra.42.fr/users/jdoe');

  const html = ctx.buildCardMarkup({
    login: 'jdoe',
    display_name: 'Jane Doe',
    level: 5.25,
    cursus_name: '42cursus',
    intra_url: 'https://profile.intra.42.fr/users/jdoe',
    current_projects: [{ name: 'Philosophers' }],
    recent_projects: [{ name: 'minishell', mark: 100, validated: true }],
    skills: [{ name: 'Unix', level: 4.5 }],
  });
  const [compactPart, expandedPart] = html.split('<div class="expanded-details">');
  assert.match(compactPart, /Philosophers/);
  assert.doesNotMatch(compactPart, /minishell|Top skills/);
  assert.match(expandedPart, /minishell/);
  assert.match(expandedPart, /Top skills/);
  assert.match(html, /class="toggle-expand"/);
  assert.match(html, /class="copy-login-button"/);
  assert.match(html, /class="refresh-button"/);

  ctx.window.location = { hostname: 'discord.com', pathname: '/channels/111111111111111111/222222222222222222' };
  assert.equal(ctx.isAllowedServer(), true);

  ctx.setOnly1337Server(true);
  ctx.window.location = { hostname: 'discord.com', pathname: '/channels/788078738905628682/1070659312705343548' };
  assert.equal(ctx.isAllowedServer(), true);
  ctx.window.location = { hostname: 'discord.com', pathname: '/channels/111111111111111111/222222222222222222' };
  assert.equal(ctx.isAllowedServer(), false);
  ctx.window.location = { hostname: 'discord.com', pathname: '/channels/@me/123456' };
  assert.equal(ctx.isAllowedServer(), false);
  ctx.window.location = { hostname: '', pathname: '/demo/index.html' };
  assert.equal(ctx.isAllowedServer(), true);

  ctx.setOnly1337Server(false);
  ctx.window.location = { hostname: 'discord.com', pathname: '/channels/@me/123456' };
  assert.equal(ctx.isAllowedServer(), true);
});

test('profile and coalition caches persist across service worker restarts', async () => {
  const localStore = {};
  const sessionStore = {};
  const worker1 = startExtension({ localStore, sessionStore });
  await worker1.send({ action: 'saveCredentials', clientId: TEST_UID, clientSecret: TEST_SECRET });
  assert.equal((await worker1.send({ action: 'fetchUserProfile', username: 'jdoe' })).success, true);
  assert.equal((await worker1.send({ action: 'fetchCoalition', userId: 7 })).success, true);
  assert.equal(calls.filter((p) => p === '/v2/users/jdoe').length, 1);
  assert.equal(calls.filter((p) => p === '/v2/users/7/coalitions').length, 1);

  const worker2 = startExtension({ localStore, sessionStore });
  const profileRes = await worker2.send({ action: 'fetchUserProfile', username: 'jdoe' });
  const coalitionRes = await worker2.send({ action: 'fetchCoalition', userId: 7 });
  assert.equal(profileRes.success, true);
  assert.equal(profileRes.data.login, 'jdoe');
  assert.equal(coalitionRes.success, true);
  assert.equal(coalitionRes.coalition.name, 'Freax');
  assert.equal(calls.filter((p) => p === '/v2/users/jdoe').length, 1);
  assert.equal(calls.filter((p) => p === '/v2/users/7/coalitions').length, 1);
});

test('clearCache wipes persisted caches and notifies tabs', async () => {
  const localStore = {};
  const sessionStore = {};
  const { send } = startExtension({ localStore, sessionStore });
  await send({ action: 'saveCredentials', clientId: TEST_UID, clientSecret: TEST_SECRET });
  assert.equal((await send({ action: 'fetchUserProfile', username: 'jdoe' })).success, true);
  assert.ok(sessionStore.profileCache?.jdoe);

  const res = await send({ action: 'clearCache' });
  assert.equal(res.success, true);
  assert.equal(sessionStore.profileCache, undefined);
  assert.equal(sessionStore.coalitionCache, undefined);
  assert.equal(typeof localStore.cacheClearedAt, 'number');

  assert.equal((await send({ action: 'fetchUserProfile', username: 'jdoe' })).success, true);
  assert.equal(calls.filter((p) => p === '/v2/users/jdoe').length, 2);
});

test('popup connects with 42 credentials and searches profiles', async () => {
  const element = () => ({
    dataset: {}, value: '', type: 'password', textContent: '', hidden: false, checked: false, className: '', disabled: false,
    attrs: {},
    listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn; },
    setAttribute(name, val) { this.attrs[name] = val; },
    replaceChildren() {}, focus() {},
  });
  const elements = {
    status: element(),
    setup: element(),
    'client-id': element(),
    'client-secret': element(),
    'toggle-secret': element(),
    'save-creds': element(),
    'cancel-setup': element(),
    search: element(),
    query: element(),
    'search-status': element(),
    result: element(),
    'rate-limit': element(),
    'settings-group': element(),
    'hover-enabled': element(),
    'hover-delay': element(),
    'server-setting': element(),
    'only-1337': element(),
    'connected-actions': element(),
    'clear-cache': element(),
    'edit-creds': element(),
    action: element(),
    'access-btn': element(),
  };
  const saved = { only1337Server: true };
  let storageListener;
  let connected = false;
  const sent = [];
  const shown = [];
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    MutationObserver: class { observe() { throw new Error('page observer must stay off in the popup'); } },
    document: { readyState: 'complete', body: {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: (id) => elements[id] },
    window: { location: { protocol: 'chrome-extension:', hostname: 'abc' } },
    chrome: {
      permissions: { contains: async () => true },
      storage: {
        local: {
          get: async (keys) => Object.fromEntries([keys].flat().map((k) => [k, saved[k]])),
          set: async (values) => Object.assign(saved, values),
          remove: async (keys) => [keys].flat().forEach((k) => delete saved[k]),
        },
        onChanged: {
          addListener: (fn) => (storageListener = fn),
        },
      },
      runtime: {
        getManifest: () => ({ host_permissions: [], content_scripts: [{ matches: [] }] }),
        sendMessage: async (message) => {
          sent.push(message);
          if (message.action === 'status') {
            return {
              success: true,
              connected,
              clientId: connected ? TEST_UID : null,
              rateLimit: connected
                ? { hourlyUsed: 3, hourlyLimit: 1200, resetAt: Date.now() + 3600000 }
                : null,
            };
          }
          if (message.action === 'saveCredentials') {
            connected = true;
            return { success: true, connected: true, clientId: message.clientId };
          }
          return { success: true, data: { login: message.username } };
        },
      },
    },
  });
  for (const file of ['content.js', 'popup.js']) vm.runInContext(readFileSync(join(chromeDir, file), 'utf8'), ctx);
  ctx.showCard = (data, anchor, options) => shown.push([data.login, options.container]);

  await new Promise((resolve) => setTimeout(resolve, 0));
  // Initially disconnected: setup form is shown, search is hidden
  assert.equal(elements.setup.hidden, false);
  assert.equal(elements.search.hidden, true);

  // Secret visibility toggle switches input type between password and text
  elements['toggle-secret'].listeners.click();
  assert.equal(elements['client-secret'].type, 'text');
  assert.equal(elements['toggle-secret'].textContent, 'Hide');
  elements['toggle-secret'].listeners.click();
  assert.equal(elements['client-secret'].type, 'password');
  assert.equal(elements['toggle-secret'].textContent, 'Show');

  // Typing into Client ID saves a draft so closing the popup to copy the secret doesn't lose it
  elements['client-id'].value = TEST_UID;
  await elements['client-id'].listeners.input();
  assert.equal(saved.setupDraft.clientId, TEST_UID);

  // Submit 42 API credentials from popup (and draft is cleared on success)
  elements['client-secret'].value = TEST_SECRET;
  await elements.setup.listeners.submit({ preventDefault() {} });
  assert.equal(saved.setupDraft, undefined);
  assert.equal(elements.setup.hidden, true);
  assert.equal(elements.search.hidden, false);
  assert.equal(elements['settings-group'].hidden, false);
  assert.equal(elements['rate-limit'].textContent, '42 API: 3/1200 req/hr · 2 req/s paced');

  // Hover settings persist to chrome.storage.local
  elements['hover-enabled'].checked = false;
  elements['hover-enabled'].listeners.change();
  assert.equal(saved.hoverEnabled, false);
  assert.equal(elements['hover-delay'].disabled, true);
  elements['hover-enabled'].checked = true;
  elements['hover-enabled'].listeners.change();
  assert.equal(saved.hoverEnabled, true);
  assert.equal(elements['hover-delay'].disabled, false);
  elements['hover-delay'].value = '300';
  elements['hover-delay'].listeners.change();
  assert.equal(saved.hoverDelayMs, 300);

  // Clear cache button sends clearCache message
  await elements['clear-cache'].listeners.click();
  assert.deepEqual({ ...sent.at(-1) }, { action: 'clearCache' });
  assert.equal(elements['search-status'].textContent, 'Cache cleared');

  storageListener(
    { rateLimit: { newValue: { hourlyUsed: 1000, hourlyLimit: 1200, resetAt: Date.now() + 3600000 } } },
    'local'
  );
  assert.equal(elements['rate-limit'].className, 'rate-limit warn');

  assert.equal(ctx.readLogin('Jane [jdoe]'), 'jdoe');
  assert.equal(ctx.readLogin(' @JDoe '), 'jdoe');
  assert.equal(ctx.readLogin('../auth'), null);

  await ctx.findProfile('jdoe');
  assert.deepEqual({ ...sent.at(-1) }, { action: 'fetchUserProfile', username: 'jdoe' });
  assert.deepEqual(shown, [['jdoe', elements.result]]);
});
