const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const http = require('http');

const LOCALAPPDATA = process.env.LOCALAPPDATA || '';
const USERPROFILE = process.env.USERPROFILE || '';
const APPDATA = process.env.APPDATA || '';
const IS_WINDOWS = process.platform === 'win32';

let win = null;
let config = {};
let spotifyTokens = null;
let localWatcher = null;
let localNow = { found: false };
let spotifyOverlayWin = null;
let spotifyOverlayOn = false;
let splashWin = null;
let isQuitting = false;

// ---------------------------------------------------------------------------
// Config and small helpers
// ---------------------------------------------------------------------------

function userFile(name) {
  return path.join(app.getPath('userData'), name);
}

function appIcon() {
  return path.join(__dirname, 'assets', process.platform === 'linux' ? 'icon.png' : 'icon.ico');
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
}

function loadState() {
  config = Object.assign(
    { rbxcachePath: '', spotifyClientId: '', favorites: [], robloxPath: '' },
    readJson(userFile('config.json'), {})
  );
  spotifyTokens = readJson(userFile('spotify.json'), null);
  config.spotifyOverlay = !!config.spotifyOverlay;
  spotifyOverlayOn = config.spotifyOverlay;
}

function saveConfig() {
  writeJson(userFile('config.json'), config);
}

function execFileP(file, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 30000, windowsHide: true, maxBuffer: 1024 * 1024 * 16, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? (err.code ?? 1) : 0, stdout: String(stdout || ''), stderr: String(stderr || ''), error: err ? String(err.message || err) : '' });
    });
  });
}

// ---------------------------------------------------------------------------
// Roblox discovery
// ---------------------------------------------------------------------------

function robloxVersions() {
  if (!IS_WINDOWS) return [];
  const root = path.join(LOCALAPPDATA, 'Roblox', 'Versions');
  let dirs = [];
  try {
    dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
  const out = [];
  for (const name of dirs) {
    const exe = path.join(root, name, 'RobloxPlayerBeta.exe');
    try {
      if (fs.statSync(exe).isFile()) {
        out.push({ version: name, dir: path.join(root, name), exe, mtime: fs.statSync(exe).mtimeMs });
      }
    } catch {}
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out;
}

function findCorestrap() {
  if (!IS_WINDOWS) return { dir: '', exe: '', fflagPath: '', installed: false };
  const candidates = [
    path.join(LOCALAPPDATA, 'Bloxstrap'),
    path.join(LOCALAPPDATA, 'Corestrap'),
  ];
  for (const dir of candidates) {
    const exe = path.join(dir, 'Corestrap.exe');
    const fflagPath = path.join(dir, 'Modifications', 'ClientSettings', 'ClientAppSettings.json');
    if (fs.existsSync(exe) || fs.existsSync(path.dirname(fflagPath))) {
      return { dir, exe: fs.existsSync(exe) ? exe : '', fflagPath, installed: true };
    }
  }
  return { dir: '', exe: '', fflagPath: '', installed: false };
}

function walkForRbxcache(dir, depth, found) {
  if (depth < 0) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isFile() && /^rbxcache.*\.exe$/i.test(e.name)) found.push(full);
    else if (e.isDirectory() && depth > 0) walkForRbxcache(full, depth - 1, found);
  }
}

function versionScore(file) {
  const m = path.basename(file).match(/rbxcache-(\d+(?:\.\d+)*)/i);
  if (!m) return [0];
  return m[1].split('.').map(Number);
}

function findRbxcache() {
  if (!IS_WINDOWS) return '';
  if (config.rbxcachePath && fs.existsSync(config.rbxcachePath)) return config.rbxcachePath;
  const found = [];
  const roots = [
    path.join(LOCALAPPDATA, 'Programs', 'rbxcache'),
    path.join(LOCALAPPDATA, 'rbxcache'),
    path.join(LOCALAPPDATA, 'Programs'),
    path.join(USERPROFILE, 'Downloads'),
    path.join(USERPROFILE, 'Desktop'),
  ];
  for (const root of roots) walkForRbxcache(root, root.endsWith('Downloads') || root.endsWith('Desktop') ? 2 : 1, found);
  if (!found.length) return '';
  found.sort((a, b) => {
    const va = versionScore(a);
    const vb = versionScore(b);
    for (let i = 0; i < Math.max(va.length, vb.length); i++) {
      const d = (vb[i] || 0) - (va[i] || 0);
      if (d) return d;
    }
    return 0;
  });
  return found[0];
}

function currentSky() {
  const state = readJson(path.join(LOCALAPPDATA, 'rbxcache', 'skies', 'state.json'), null);
  if (!state || !state.effect) return null;
  const effect = String(state.effect).trim();
  if (!effect || effect.toLowerCase() === 'off' || effect.toLowerCase() === 'none') return null;
  return effect;
}

function rbxcacheInstalledConfigs() {
  const settings = readJson(path.join(LOCALAPPDATA, 'rbxcache', 'settings.json'), null);
  if (!settings || !Array.isArray(settings.configs)) return [];
  return settings.configs.map((c) => ({
    name: path.basename(String(c.path || '')).replace(/\.json$/i, ''),
    path: String(c.path || ''),
    enabled: !!c.enabled,
    exists: fs.existsSync(String(c.path || '')),
  }));
}

async function isProcessRunning(imageName) {
  if (!IS_WINDOWS) return false;
  const r = await execFileP('tasklist', ['/FI', `IMAGENAME eq ${imageName}`, '/NH']);
  return r.stdout.toLowerCase().includes(imageName.toLowerCase());
}

async function appInfo() {
  const versions = robloxVersions();
  const latest = versions[0] || null;
  const corestrap = findCorestrap();
  const rbxcache = findRbxcache();
  return {
    roblox: {
      version: latest ? latest.version : '',
      dir: latest ? latest.dir : '',
      exe: latest ? latest.exe : '',
      running: await isProcessRunning('RobloxPlayerBeta.exe'),
    },
    corestrap,
    rbxcache: {
      path: rbxcache,
      found: !!rbxcache,
      currentSky: currentSky(),
      configs: rbxcacheInstalledConfigs(),
    },
    spotify: {
      clientId: config.spotifyClientId || '',
      connected: !!(spotifyTokens && spotifyTokens.refresh_token),
    },
    favorites: config.favorites || [],
    userData: app.getPath('userData'),
  };
}

// ---------------------------------------------------------------------------
// FastFlags (Corestrap Modifications/ClientSettings/ClientAppSettings.json)
// ---------------------------------------------------------------------------

function readFlags() {
  const corestrap = findCorestrap();
  if (!corestrap.installed) return { ok: false, error: 'Corestrap was not found on this computer.', flags: {} };
  const flags = readJson(corestrap.fflagPath, {});
  return { ok: true, path: corestrap.fflagPath, flags: flags && typeof flags === 'object' ? flags : {} };
}

function writeFlags(flags) {
  const corestrap = findCorestrap();
  if (!corestrap.installed) return { ok: false, error: 'Corestrap was not found on this computer.' };
  const clean = {};
  for (const [k, v] of Object.entries(flags || {})) {
    const key = String(k).trim();
    if (!key) continue;
    clean[key] = typeof v === 'string' ? v : String(v);
  }
  writeJson(corestrap.fflagPath, clean);
  return { ok: true, path: corestrap.fflagPath, flags: clean };
}

// ---------------------------------------------------------------------------
// Skies and weather through rbxcache
// ---------------------------------------------------------------------------

function parseSkies(stdout) {
  const lines = stdout.split(/\r?\n/);
  const skies = [];
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) break;
    const on = /\(on\)\s*$/.test(line);
    const clean = line.replace(/\s*\(on\)\s*$/, '').trim();
    const parts = clean.split(/\s{2,}/);
    if (parts.length < 2) continue;
    const name = parts[0].trim().split(/\s+/)[0];
    if (!name || /\s/.test(parts[0].trim())) continue; // install lines have spaces
    skies.push({ name, title: parts[1], description: parts[2] || '', on });
  }
  return skies;
}

async function listSkies() {
  const exe = findRbxcache();
  if (!exe) return { ok: false, error: 'rbxcache was not found. Set its path in Settings.', skies: [] };
  const r = await execFileP(exe, ['sky'], { timeout: 30000 });
  if (!r.ok) return { ok: false, error: r.stderr.trim() || r.error || 'rbxcache sky failed.', skies: [] };
  return { ok: true, skies: parseSkies(r.stdout), current: currentSky() };
}

async function applySky(name) {
  const exe = findRbxcache();
  if (!exe) return { ok: false, error: 'rbxcache was not found. Set its path in Settings.' };
  const args = name === 'off' ? ['sky', 'off'] : ['sky', String(name)];
  const r = await execFileP(exe, args, { timeout: 300000 });
  if (!r.ok) {
    return { ok: false, error: (r.stderr || r.stdout || r.error || 'rbxcache sky failed.').trim().slice(0, 800) };
  }
  return { ok: true, output: r.stdout.trim().slice(0, 800), current: currentSky() };
}

// ---------------------------------------------------------------------------
// Spotify (Authorization Code + PKCE, loopback redirect)
// ---------------------------------------------------------------------------

const SPOTIFY_PORT = 4381;
const SPOTIFY_REDIRECT = `http://127.0.0.1:${SPOTIFY_PORT}/callback`;
const SPOTIFY_SCOPES = [
  'user-read-private',
  'user-read-email',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-library-read',
].join(' ');

function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function saveSpotify() {
  if (spotifyTokens) writeJson(userFile('spotify.json'), spotifyTokens);
  else {
    try {
      fs.unlinkSync(userFile('spotify.json'));
    } catch {}
  }
}

async function spotifyLogin() {
  const clientId = (config.spotifyClientId || '').trim();
  if (!clientId) return { ok: false, error: 'Add your Spotify Client ID first.' };

  const verifier = base64url(crypto.randomBytes(64));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  const state = base64url(crypto.randomBytes(16));

  const authUrl = new URL('https://accounts.spotify.com/authorize');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', SPOTIFY_REDIRECT);
  authUrl.searchParams.set('scope', SPOTIFY_SCOPES);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('code_challenge', challenge);

  return new Promise((resolve) => {
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        server.close();
      } catch {}
      resolve(result);
    };

    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, `http://127.0.0.1:${SPOTIFY_PORT}`);
      if (url.pathname !== '/callback') {
        res.writeHead(404);
        res.end();
        return;
      }
      const page = (title, text) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:Segoe UI,sans-serif;background:#12121a;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>${title}</h2><p>${text}</p></div></body>`;
      const err = url.searchParams.get('error');
      if (err) {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(page('Spotify sign-in failed', 'You can close this tab and try again in Knarstrap.'));
        finish({ ok: false, error: err });
        return;
      }
      const code = url.searchParams.get('code');
      if (!code || url.searchParams.get('state') !== state) {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(page('Spotify sign-in failed', 'The sign-in response was not valid.'));
        finish({ ok: false, error: 'Invalid sign-in response.' });
        return;
      }
      try {
        const body = new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: SPOTIFY_REDIRECT,
          client_id: clientId,
          code_verifier: verifier,
        });
        const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body,
        });
        const data = await tokenRes.json();
        if (!tokenRes.ok) throw new Error(data.error_description || data.error || 'Token exchange failed.');
        spotifyTokens = {
          access_token: data.access_token,
          refresh_token: data.refresh_token,
          expires_at: Date.now() + (data.expires_in || 3600) * 1000,
          scope: data.scope || '',
        };
        saveSpotify();
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(page('Spotify connected', 'You can close this tab and go back to Knarstrap.'));
        const profile = await spotifyRequest('GET', '/me');
        finish({ ok: true, profile: profile.ok ? profile.data : null });
      } catch (e) {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(page('Spotify sign-in failed', 'You can close this tab and try again in Knarstrap.'));
        finish({ ok: false, error: String(e.message || e) });
      }
    });

    const timer = setTimeout(() => finish({ ok: false, error: 'Sign-in timed out after 3 minutes.' }), 180000);

    server.on('error', (e) => finish({ ok: false, error: `Could not listen on port ${SPOTIFY_PORT}: ${e.message}` }));
    server.listen(SPOTIFY_PORT, '127.0.0.1', () => {
      shell.openExternal(authUrl.toString());
    });
  });
}

async function spotifyRefresh() {
  if (!spotifyTokens || !spotifyTokens.refresh_token) return false;
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: spotifyTokens.refresh_token,
    client_id: config.spotifyClientId || '',
  });
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (data.error === 'invalid_grant') {
      spotifyTokens = null;
      saveSpotify();
    }
    return false;
  }
  const data = await res.json();
  spotifyTokens.access_token = data.access_token;
  if (data.refresh_token) spotifyTokens.refresh_token = data.refresh_token;
  spotifyTokens.expires_at = Date.now() + (data.expires_in || 3600) * 1000;
  saveSpotify();
  return true;
}

async function spotifyRequest(method, endpoint, body) {
  if (!spotifyTokens) return { ok: false, status: 401, error: 'Not connected to Spotify.', data: null };
  if (Date.now() > (spotifyTokens.expires_at || 0) - 30000) {
    const refreshed = await spotifyRefresh();
    if (!refreshed && !spotifyTokens) return { ok: false, status: 401, error: 'Spotify session expired. Connect again.', data: null };
  }
  const doFetch = async () => {
    const headers = { Authorization: `Bearer ${spotifyTokens.access_token}` };
    const init = { method, headers };
    if (body !== undefined && body !== null) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    return fetch(`https://api.spotify.com/v1${endpoint}`, init);
  };
  let res;
  try {
    res = await doFetch();
    if (res.status === 401) {
      const refreshed = await spotifyRefresh();
      if (refreshed) res = await doFetch();
    }
  } catch (e) {
    return { ok: false, status: 0, error: `Network error: ${e.message}`, data: null };
  }
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    let msg = (data && data.error && (data.error.message || data.error)) || `Spotify returned ${res.status}.`;
    if (res.status === 403) msg = 'Spotify refused this action. Playback control needs Spotify Premium.';
    if (res.status === 404 && String(msg).includes('No active device')) msg = 'No active Spotify device. Open the Spotify app first.';
    if (res.status === 429) msg = 'Spotify is rate limiting requests. Wait a moment.';
    return { ok: false, status: res.status, error: String(msg), data };
  }
  return { ok: true, status: res.status, error: '', data };
}

// ---------------------------------------------------------------------------
// Launching Roblox
// ---------------------------------------------------------------------------

function parsePlaceId(input) {
  const text = String(input || '').trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) return text;
  const m = text.match(/roblox\.com\/games\/(\d+)/i) || text.match(/placeId=(\d+)/i) || text.match(/roblox:\/\/(\d+)/i);
  return m ? m[1] : null;
}

function closeSplash() {
  if (splashWin && !splashWin.isDestroyed()) splashWin.destroy();
  splashWin = null;
}

function showSplash(subtitle) {
  closeSplash();
  splashWin = new BrowserWindow({
    width: 430,
    height: 330,
    icon: appIcon(),
    frame: false,
    transparent: true,
    show: false,
    resizable: false,
    minimizable: true,
    maximizable: false,
    skipTaskbar: false,
    alwaysOnTop: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  splashWin.setMenu(null);
  splashWin.loadFile(path.join(__dirname, 'splash', 'splash.html'), { query: { sub: subtitle || 'Starting the Roblox app' } });
  splashWin.once('ready-to-show', () => {
    if (splashWin && !splashWin.isDestroyed()) splashWin.show();
  });
  splashWin.on('closed', () => {
    splashWin = null;
  });
  return splashWin;
}

async function launchWithSplash(subtitle, action) {
  showSplash(subtitle);
  const startedAt = Date.now();
  const result = await action();
  if (!result.ok) {
    closeSplash();
    return result;
  }
  (async () => {
    // Keep the splash visible long enough to read, then close it once Roblox is running.
    while (splashWin && !splashWin.isDestroyed()) {
      const elapsed = Date.now() - startedAt;
      if (elapsed > 18000) break;
      if (elapsed > 3200 && (await isProcessRunning('RobloxPlayerBeta.exe'))) {
        await new Promise((r) => setTimeout(r, 900));
        break;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    closeSplash();
  })();
  return result;
}

// Copy Corestrap's FastFlags into the newest Roblox version folder, so Roblox reads
// them when Knarstrap starts RobloxPlayerBeta.exe directly. Corestrap does not need to open.
function applyFlagsToRoblox() {
  const corestrap = findCorestrap();
  if (!corestrap.installed) return { ok: false, skipped: 'Corestrap was not found.' };
  const flags = readJson(corestrap.fflagPath, null);
  if (!flags || typeof flags !== 'object') return { ok: false, skipped: 'No FastFlags file.' };
  const versions = robloxVersions();
  if (!versions.length) return { ok: false, skipped: 'Roblox Player was not found.' };
  const settingsDir = path.join(versions[0].dir, 'ClientSettings');
  const target = path.join(settingsDir, 'ClientAppSettings.json');
  try {
    fs.mkdirSync(settingsDir, { recursive: true });
    if (fs.existsSync(target)) {
      try {
        fs.chmodSync(target, 0o666);
      } catch {}
    }
    const clean = {};
    for (const [k, v] of Object.entries(flags)) {
      const key = String(k).trim();
      if (key) clean[key] = typeof v === 'string' ? v : String(v);
    }
    fs.writeFileSync(target, JSON.stringify(clean, null, 2), 'utf8');
    try {
      fs.chmodSync(target, 0o444);
    } catch {}
    return { ok: true, path: target, count: Object.keys(clean).length };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

async function launchRoblox() {
  if (process.env.KNAR_TEST === '1') return { ok: true, version: 'test' };
  if (!IS_WINDOWS) {
    return { ok: false, error: 'Automatic Roblox launch and FastFlags are only in the Windows build. Start Roblox Player directly on this system.' };
  }
  const versions = robloxVersions();
  if (!versions.length) return { ok: false, error: 'Roblox Player was not found in %LOCALAPPDATA%\\Roblox\\Versions.' };
  // Write the FastFlags into the Roblox version folder, then start Roblox itself.
  applyFlagsToRoblox();
  try {
    const child = spawn(versions[0].exe, [], { detached: true, stdio: 'ignore', cwd: versions[0].dir });
    child.unref();
    return { ok: true, version: versions[0].version };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

async function joinGame(input, linkCode) {
  const placeId = parsePlaceId(input);
  if (!placeId) return { ok: false, error: 'Enter a numeric place ID or a roblox.com/games/... link.' };
  const url = new URL(`roblox://placeId=${placeId}`);
  if (linkCode) url.searchParams.set('linkCode', String(linkCode).trim());
  // Put the current flags in place in case Roblox is not running yet.
  applyFlagsToRoblox();
  try {
    await shell.openExternal(url.toString());
    return { ok: true, placeId };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

// ---------------------------------------------------------------------------
// Spotify on this PC (no API key): Windows media controls and mini overlay
// ---------------------------------------------------------------------------

function broadcastLocal(state) {
  localNow = state;
  try {
    if (win && !win.isDestroyed()) win.webContents.send('splocal:state', state);
  } catch {}
  try {
    if (spotifyOverlayWin && !spotifyOverlayWin.isDestroyed()) spotifyOverlayWin.webContents.send('slocal:state', state);
  } catch {}
}

function startLocalWatcher() {
  if (!IS_WINDOWS || localWatcher) return;
  const proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'spotify-local.ps1')], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  localWatcher = proc;
  let buf = '';
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString();
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line.startsWith('{')) continue;
      try {
        broadcastLocal(JSON.parse(line));
      } catch {}
    }
  });
  proc.on('exit', () => {
    if (localWatcher === proc) localWatcher = null;
  });
  proc.on('error', () => {
    if (localWatcher === proc) localWatcher = null;
  });
}

function stopLocalWatcher() {
  if (localWatcher) {
    const proc = localWatcher;
    localWatcher = null;
    try {
      proc.kill();
    } catch {}
  }
}

function sendLocalCommand(cmd) {
  if (!IS_WINDOWS) return { ok: false, error: 'Spotify on-PC controls are only available on Windows.' };
  if (!['toggle', 'next', 'prev'].includes(cmd)) return { ok: false, error: 'Unknown command.' };
  try {
    const proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'spotify-local-command.ps1'), cmd], {
      windowsHide: true,
      stdio: 'ignore',
    });
    proc.on('error', () => {});
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

function createSpotifyOverlay() {
  if (spotifyOverlayWin && !spotifyOverlayWin.isDestroyed()) return spotifyOverlayWin;
  const { screen } = require('electron');
  const area = screen.getPrimaryDisplay().workArea;
  spotifyOverlayWin = new BrowserWindow({
    width: 340,
    height: 78,
    x: area.x + area.width - 364,
    y: area.y + area.height - 104,
    transparent: true,
    frame: false,
    show: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'spotify-overlay', 'overlay-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  spotifyOverlayWin.setAlwaysOnTop(true, 'screen-saver');
  spotifyOverlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  spotifyOverlayWin.webContents.on('did-finish-load', () => {
    if (spotifyOverlayWin && !spotifyOverlayWin.isDestroyed()) spotifyOverlayWin.webContents.send('slocal:state', localNow);
  });
  spotifyOverlayWin.loadFile(path.join(__dirname, 'spotify-overlay', 'overlay.html'));
  spotifyOverlayWin.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      setSpotifyOverlay(false);
    }
  });
  return spotifyOverlayWin;
}

function setSpotifyOverlay(on) {
  if (!IS_WINDOWS) return false;
  spotifyOverlayOn = !!on;
  config.spotifyOverlay = spotifyOverlayOn;
  saveConfig();
  if (spotifyOverlayOn) {
    const w = createSpotifyOverlay();
    w.showInactive();
    w.webContents.send('slocal:state', localNow);
  } else if (spotifyOverlayWin && !spotifyOverlayWin.isDestroyed()) {
    spotifyOverlayWin.hide();
  }
  try {
    if (win && !win.isDestroyed()) win.webContents.send('splocal:overlay', spotifyOverlayOn);
  } catch {}
  return spotifyOverlayOn;
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function registerIpc() {
  ipcMain.handle('app:info', () => appInfo());

  ipcMain.handle('roblox:launch', () => launchWithSplash('Starting the Roblox app', () => launchRoblox()));
  ipcMain.handle('roblox:join', (_e, input, linkCode) => {
    const id = parsePlaceId(input);
    return launchWithSplash(id ? `Joining game ${id}` : 'Starting the Roblox app', () => joinGame(input, linkCode));
  });

  ipcMain.handle('flags:get', () => {
    const r = readFlags();
    return { ok: r.ok, error: r.error || '', path: r.path || '', flags: r.flags || {} };
  });
  ipcMain.handle('flags:save', (_e, flags) => writeFlags(flags));

  ipcMain.handle('sky:list', () => listSkies());
  ipcMain.handle('sky:apply', (_e, name) => applySky(name));
  ipcMain.handle('sky:off', () => applySky('off'));
  ipcMain.handle('sky:import', async () => {
    const exe = findRbxcache();
    if (!exe) return { ok: false, error: 'rbxcache was not found. Set its path in Settings.' };
    const picked = await dialog.showOpenDialog(win, {
      title: 'Import a custom sky (.pirxcy)',
      filters: [{ name: 'Pirxcy sky', extensions: ['pirxcy'] }],
      properties: ['openFile'],
    });
    if (picked.canceled || !picked.filePaths.length) return { ok: false, canceled: true };
    try {
      const child = spawn(exe, ['open', picked.filePaths[0]], { detached: true, stdio: 'ignore' });
      child.unref();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  });
  ipcMain.handle('rbxcache:open', async (_e, arg) => {
    const exe = findRbxcache();
    if (!exe) return { ok: false, error: 'rbxcache was not found. Set its path in Settings.' };
    try {
      const args = arg === 'packs' ? ['gui', '--tab', 'packs'] : [];
      const child = spawn(exe, args, { detached: true, stdio: 'ignore' });
      child.unref();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  });
  ipcMain.handle('rbxcache:openFolder', async (_e, which) => {
    const folder = which === 'packs' ? path.join(LOCALAPPDATA, 'rbxcache', 'packs') : path.join(LOCALAPPDATA, 'rbxcache');
    fs.mkdirSync(folder, { recursive: true });
    await shell.openPath(folder);
    return { ok: true };
  });
  ipcMain.handle('rbxcache:pick', async () => {
    const picked = await dialog.showOpenDialog(win, {
      title: 'Find rbxcache.exe',
      filters: [{ name: 'Executable', extensions: ['exe'] }],
      properties: ['openFile'],
    });
    if (picked.canceled || !picked.filePaths.length) return { ok: false, canceled: true };
    config.rbxcachePath = picked.filePaths[0];
    saveConfig();
    return { ok: true, path: config.rbxcachePath };
  });

  ipcMain.handle('settings:get', () => ({
    rbxcachePath: config.rbxcachePath || '',
    detectedRbxcachePath: findRbxcache(),
    spotifyClientId: config.spotifyClientId || '',
    spotifyRedirect: SPOTIFY_REDIRECT,
    favorites: config.favorites || [],
    userData: app.getPath('userData'),
  }));
  ipcMain.handle('settings:save', (_e, patch) => {
    if (patch && typeof patch === 'object') {
      if (typeof patch.rbxcachePath === 'string') config.rbxcachePath = patch.rbxcachePath.trim();
      if (typeof patch.spotifyClientId === 'string') config.spotifyClientId = patch.spotifyClientId.trim();
      if (Array.isArray(patch.favorites)) {
        config.favorites = patch.favorites
          .filter((f) => f && parsePlaceId(f.placeId))
          .map((f) => ({ name: String(f.name || '').slice(0, 60) || `Game ${parsePlaceId(f.placeId)}`, placeId: parsePlaceId(f.placeId) }));
      }
    }
    saveConfig();
    return { ok: true };
  });

  ipcMain.handle('splocal:get', () => localNow);
  ipcMain.handle('splocal:command', (_e, cmd) => sendLocalCommand(cmd));
  ipcMain.handle('splocal:overlay', (_e, on) => setSpotifyOverlay(on));
  ipcMain.handle('splocal:overlayState', () => spotifyOverlayOn);
  ipcMain.on('splocal:command-req', (_e, cmd) => sendLocalCommand(cmd));
  ipcMain.on('splocal:overlay-hide', () => setSpotifyOverlay(false));

  ipcMain.handle('spotify:login', () => spotifyLogin());
  ipcMain.handle('spotify:logout', () => {
    spotifyTokens = null;
    saveSpotify();
    return { ok: true };
  });
  ipcMain.handle('spotify:status', () => ({ connected: !!(spotifyTokens && spotifyTokens.refresh_token), clientId: config.spotifyClientId || '' }));
  ipcMain.handle('spotify:request', (_e, method, endpoint, body) => spotifyRequest(method, endpoint, body));
  ipcMain.handle('spotify:open', async (_e, uri) => {
    try {
      await shell.openExternal(uri || 'spotify:');
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  });
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 940,
    minHeight: 620,
    backgroundColor: '#0e0e16',
    title: 'Knarstrap',
    icon: appIcon(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => {
    if (spotifyOverlayWin && !spotifyOverlayWin.isDestroyed()) spotifyOverlayWin.destroy();
  });
}

app.whenReady().then(() => {
  loadState();
  registerIpc();
  createWindow();
  startLocalWatcher();
  if (spotifyOverlayOn) setSpotifyOverlay(true);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  stopLocalWatcher();
  closeSplash();
});

app.on('window-all-closed', () => {
  app.quit();
});
