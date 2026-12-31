/* global api */
'use strict';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let toastTimer = null;
function toast(msg, kind = '') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.className = 'toast';
  }, 4200);
}

function pageHead(title, sub) {
  return `<div class="page-head"><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>`;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const S = {
  view: 'home',
  info: null,
  flags: {},
  flagsPath: '',
  flagsError: '',
  skies: [],
  skiesError: '',
  skyBusy: '',
  settings: null,
  localNow: { found: false },
  overlayOn: false,
  sp: {
    connected: false,
    clientId: '',
    profile: null,
    now: null,
    results: null,
    playlists: null,
    tab: 'search',
    query: '',
    loading: false,
    busy: false,
    error: '',
  },
};

const ICONS = {
  home: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.8 8 8 3.5 13.2 8v5.1H9.8v-3.2H6.2v3.2H2.8z"/></svg>',
  bolt: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8.9 1.8 4.1 8.7h3l-.9 5.5 4.9-7.1H8z"/></svg>',
  sky: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.4 12.2a2.8 2.8 0 0 1-.3-5.6 3.9 3.9 0 0 1 7.5 1 2.4 2.4 0 0 1-.5 4.6z"/></svg>',
  sliders: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.8 5h5.4M11.8 5h1.4M2.8 11h1.4M7.8 11h5.4"/><circle cx="10" cy="5" r="1.7"/><circle cx="6" cy="11" r="1.7"/></svg>',
  music: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.2 12.2V4l6.4-1.5v8"/><circle cx="4.5" cy="12.4" r="1.7"/><circle cx="10.9" cy="10.8" r="1.7"/></svg>',
  gear: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="2.3"/><path d="M8 2.1v1.7M8 12.2v1.7M2.1 8h1.7M12.2 8h1.7M3.8 3.8l1.2 1.2M11 11l1.2 1.2M12.2 3.8 11 5M5 11l-1.2 1.2"/></svg>',
};

const NAV = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'boost', label: 'FPS Boost', icon: 'bolt' },
  { id: 'skies', label: 'Skies & Weather', icon: 'sky' },
  { id: 'flags', label: 'FastFlags', icon: 'sliders' },
  { id: 'spotify', label: 'Spotify', icon: 'music' },
  { id: 'settings', label: 'Settings', icon: 'gear' },
];

// Single FPS switches. Each one writes a group of Corestrap FastFlags.
// The texture and mesh flags come from the Fishstrap FPS flag set on this PC, plus more.
const BOOSTERS = [
  { id: 'graySky', name: 'Gray sky', desc: 'Replaces the sky with a flat gray sky. The GPU draws less sky detail.', flags: { FFlagDebugSkyGray: 'True' } },
  {
    id: 'blurryMeshes',
    name: 'Blurry meshes',
    desc: 'Drops parts, meshes and solid models to the lowest detail level. Round parts look blocky and soft.',
    flags: {
      DFIntCSGLevelOfDetailSwitchingDistance: '0',
      DFIntCSGLevelOfDetailSwitchingDistanceL12: '0',
      DFIntCSGLevelOfDetailSwitchingDistanceL23: '0',
      DFIntCSGLevelOfDetailSwitchingDistanceL34: '0',
      DFIntCSGLevelOfDetailSwitchingDistanceStatic: '0',
      DFIntCSGv2LodsToGenerate: '0',
      FIntCSGVoxelizerFadeRadius: '0',
      FIntViewportFrameMaxSize: '0',
    },
  },
  {
    id: 'noShadows',
    name: 'No shadows or lighting detail',
    desc: 'Turns off sun shadows and ambient occlusion. Parts use flat, simple lighting.',
    flags: {
      FIntRenderShadowIntensity: '0',
      FFlagDebugSSAOForce: 'False',
      FIntSSAOMipLevels: '0',
      DFFlagDebugRenderForceTechnologyVoxel: 'True',
      FFlagNewLightAttenuation: 'False',
      DFFlagDebugPauseVoxelizer: 'True',
    },
  },
  {
    id: 'noGrass',
    name: 'No grass or terrain detail',
    desc: 'Removes grass, wind motion and high-detail terrain textures.',
    flags: {
      FIntFRMMaxGrassDistance: '0',
      FIntFRMMinGrassDistance: '0',
      FIntTerrainArraySliceSize: '0',
      FFlagGlobalWindActivated: 'False',
    },
  },
  {
    id: 'lowAnim',
    name: 'Low animation detail',
    desc: 'Uses the lowest animation detail for characters and parts.',
    flags: {
      DFIntAnimationLodFacsDistanceMin: '0',
      DFIntAnimationLodFacsDistanceMax: '0',
      DFIntAnimationLodFacsVisibilityDenominator: '0',
    },
  },
  {
    id: 'noPostFx',
    name: 'No post-processing',
    desc: 'Turns off bloom, blur, sun rays, menu blur and other camera effects.',
    flags: { FFlagDisablePostFx: 'True', FIntRobloxGuiBlurIntensity: '0' },
  },
  {
    id: 'noMsaa',
    name: 'No anti-aliasing',
    desc: 'Turns off MSAA smoothing. Edges look rougher and frames draw faster.',
    flags: { FIntDebugForceMSAASamples: '1', DebugForceMSAASamples: '0' },
  },
  { id: 'lowGfx', name: 'Lowest graphics quality', desc: 'Forces graphics quality 1 of 10. Fewer lights, shadows and effects.', flags: { DFIntDebugFRMQualityLevelOverride: '1' } },
  { id: 'fullscreen', name: 'Exclusive fullscreen', desc: 'Makes Alt+Enter use true fullscreen. This can raise the frame rate on some PCs.', flags: { FFlagHandleAltEnterFullscreenManually: 'False' } },
  { id: 'd3d11', name: 'Direct3D 11 renderer', desc: 'Forces the Direct3D 11 renderer. It helps some PCs and slows others, so test it.', flags: { FFlagDebugGraphicsPreferD3D11: 'True' } },
];

const FPS_UNCAP = '2147483647';
const FPS_CAP_KEYS = ['DFIntTaskSchedulerTargetFps', 'FFlagTaskSchedulerLimitTargetFpsTo2402'];

const FPS_CAPS = [
  { label: '60', value: '60', desc: 'The normal Roblox limit.' },
  { label: '120', value: '120', desc: 'Good for 120 Hz screens.' },
  { label: '144', value: '144', desc: 'Good for 144 Hz screens.' },
  { label: '240', value: '240', desc: 'Good for 240 Hz screens.' },
  { label: 'Uncapped', value: FPS_UNCAP, desc: 'No limit. Uses the most GPU power and can cause heat or screen tearing.' },
];

function capFlags(value) {
  if (String(value) === FPS_UNCAP) return { DFIntTaskSchedulerTargetFps: FPS_UNCAP, FFlagTaskSchedulerLimitTargetFpsTo2402: 'False' };
  return { DFIntTaskSchedulerTargetFps: String(value) };
}

function capIsUncappedValue(v) {
  return String(v) === FPS_UNCAP || String(v) === '9999';
}

function capOptionOn(c) {
  if (c.value === FPS_UNCAP) return capIsUncappedValue(S.flags.DFIntTaskSchedulerTargetFps);
  return flagIs('DFIntTaskSchedulerTargetFps', c.value);
}

const TEXTURE_KEYS = [
  'DFFlagTextureQualityOverrideEnabled',
  'DFIntTextureQualityOverride',
  'FIntTextureCompositorLowResFactor',
  'FIntDebugTextureManagerSkipMips',
  'DFIntTextureCompositorActiveJobs',
  'FStringPartTexturePackTablePre2022',
  'FStringTerrainMaterialTable2022',
];

const TEXTURE_LEVELS = [
  { id: 'auto', label: 'Game setting', value: '', desc: 'Each game uses its own texture quality setting.' },
  { id: 'blurry', label: 'Blurry', value: '0', desc: 'Lowest texture resolution, skipped mip levels and empty detail tables. This is the strongest blur.' },
  { id: 'low', label: 'Low', value: '1', desc: 'Low texture resolution override only. A small FPS gain.' },
  { id: 'medium', label: 'Medium', value: '2', desc: 'Balanced texture quality.' },
  { id: 'high', label: 'High', value: '3', desc: 'Full texture quality. The slowest option.' },
];

function texFlags(value) {
  if (String(value) === '0') {
    return {
      DFFlagTextureQualityOverrideEnabled: 'True',
      DFIntTextureQualityOverride: '0',
      FIntTextureCompositorLowResFactor: '1',
      FIntDebugTextureManagerSkipMips: '-1',
      DFIntTextureCompositorActiveJobs: '0',
      FStringPartTexturePackTablePre2022: '',
      FStringTerrainMaterialTable2022: '',
    };
  }
  return { DFFlagTextureQualityOverrideEnabled: 'True', DFIntTextureQualityOverride: String(value) };
}

const PROFILE_MAX_IDS = BOOSTERS.filter((b) => b.id !== 'd3d11').map((b) => b.id);

function profileFlags(ids, tex, cap) {
  const out = { ...capFlags(cap), ...texFlags(tex) };
  for (const b of BOOSTERS) if (ids.includes(b.id)) Object.assign(out, b.flags);
  return out;
}

const PROFILES = [
  { id: 'max', name: 'Max FPS', tag: 'All in', desc: 'Every booster, uncapped frame rate, blurry textures and blurry meshes.', flags: profileFlags(PROFILE_MAX_IDS, '0', FPS_UNCAP) },
  { id: 'potato', name: 'Potato', tag: 'Low-end PC', desc: 'Gray sky, blurry textures and meshes, no shadows, no grass, no anti-aliasing and an uncapped frame rate.', flags: profileFlags(['graySky', 'blurryMeshes', 'noShadows', 'noGrass', 'noPostFx', 'noMsaa', 'lowGfx'], '0', FPS_UNCAP) },
  { id: 'balanced', name: 'Balanced', tag: 'Everyday', desc: 'Low textures, no post-processing and an uncapped frame rate. Keeps the sky and mesh detail.', flags: profileFlags(['noPostFx'], '1', FPS_UNCAP) },
];

const PROFILE_KEYS = [...new Set([
  ...FPS_CAP_KEYS,
  ...TEXTURE_KEYS,
  ...BOOSTERS.filter((b) => b.id !== 'd3d11').flatMap((b) => Object.keys(b.flags)),
])];

// Presets shown on the FastFlags page. Same switches as the FPS Boost page.
const PRESETS = [
  { id: 'fps', name: 'Unlock FPS (uncapped)', desc: 'Lifts the frame rate limit with the uncap flags that Fishstrap uses.', flags: capFlags(FPS_UNCAP) },
  ...BOOSTERS,
];

function flagIs(key, value) {
  return String(S.flags[key]) === String(value);
}

function flagsAllOn(flags) {
  return Object.keys(flags).every((k) => flagIs(k, flags[k]));
}

function boosterOn(b) {
  return flagsAllOn(b.flags);
}

function textureState() {
  if (!flagIs('DFFlagTextureQualityOverrideEnabled', 'True')) return null;
  return TEXTURE_LEVELS.find((t) => t.value !== '' && flagIs('DFIntTextureQualityOverride', t.value)) || null;
}

function activeProfile() {
  let best = null;
  let bestCount = -1;
  for (const p of PROFILES) {
    if (!flagsAllOn(p.flags)) continue;
    const count = Object.keys(p.flags).length;
    if (count > bestCount) {
      best = p;
      bestCount = count;
    }
  }
  return best;
}

function boostStats() {
  const cap = S.flags.DFIntTaskSchedulerTargetFps;
  const capOn = cap !== undefined && String(cap).trim() !== '';
  const tex = textureState();
  const list = BOOSTERS.map((b) => boosterOn(b));
  const active = list.filter(Boolean).length + (capOn ? 1 : 0) + (tex ? 1 : 0);
  const total = BOOSTERS.length + 2;
  return { list, capOn, cap, tex, active, total, pct: Math.round((active / total) * 100) };
}

const SKY_GROUPS = [
  {
    id: 'weather',
    title: 'Weather',
    desc: 'In-game weather. Snow, Rain and Storm are real game shaders: the game engine draws them in the world. Click one to apply it as your sky.',
    names: ['rain', 'snow', 'storm', 'winternight'],
  },
  {
    id: 'featured',
    title: 'Featured skies',
    desc: 'The best-looking animated skies.',
    names: ['neotokyo', 'aurora', 'viscaurora', 'synthwave', 'bloodmoon', 'shaderpack'],
  },
  {
    id: 'more',
    title: 'More skies',
    desc: 'Work-in-progress skies. Some can lower your FPS.',
    names: [
      'fireworks', 'eclipse', 'volcano', 'balloons', 'autumn', 'rainbow', 'ringedplanet',
      'motivation', 'sakura', 'shootingstars', 'lanterns', 'sunsetocean',
    ],
  },
];

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

async function loadInfo() {
  try {
    S.info = await api.info();
  } catch (e) {
    toast(`Could not read app info: ${e.message}`, 'bad');
    return;
  }
  S.sp.connected = S.info.spotify.connected;
  S.sp.clientId = S.info.spotify.clientId || '';
}

async function loadFlags() {
  const r = await api.getFlags();
  S.flags = r.ok ? { ...r.flags } : {};
  S.flagsPath = r.path || '';
  S.flagsError = r.ok ? '' : r.error || 'Could not read FastFlags.';
}

async function loadSkies() {
  const r = await api.listSkies();
  if (r.ok) {
    S.skies = r.skies || [];
    S.skiesError = '';
    if (S.info) S.info.rbxcache.currentSky = r.current;
  } else {
    S.skies = [];
    S.skiesError = r.error || 'Could not list skies.';
  }
}

async function loadSettings() {
  S.settings = await api.getSettings();
}
async function initialLoad() {
  await loadSettings();
  try {
    S.localNow = (await api.getLocal()) || { found: false };
    S.overlayOn = !!(await api.localOverlayState());
  } catch {}
  await loadInfo();
  if (S.info) S.info.spotify.clientId = S.settings.spotifyClientId || S.info.spotify.clientId;
  S.sp.clientId = S.info.spotify.clientId || '';
  await Promise.all([loadFlags(), loadSkies()]);
  if (S.info && S.info.corestrap.installed) S.info.rbxcache.currentSky = S.info.rbxcache.currentSky;
}

// ---------------------------------------------------------------------------
// Navigation and layout
// ---------------------------------------------------------------------------

function renderNav() {
  $('#nav').innerHTML = NAV.map(
    (n) =>
      `<button class="nav-item ${S.view === n.id ? 'active' : ''}" data-view="${n.id}"><span class="ico">${ICONS[n.icon] || ''}</span>${esc(n.label)}</button>`
  ).join('');
  $$('#nav .nav-item').forEach((b) =>
    b.addEventListener('click', () => {
      S.view = b.dataset.view;
      render();
      if (S.view === 'skies' && S.info && S.info.rbxcache.found) {
        loadSkies().then(render);
      }
      if (S.view === 'spotify' && S.sp.connected) {
        loadPlaylists();
        refreshNow();
      }
    })
  );
}

function render() {
  renderNav();
  const main = $('#main');
  const views = { home: viewHome, boost: viewBoost, skies: viewSkies, flags: viewFlags, spotify: viewSpotify, settings: viewSettings };
  main.innerHTML = (views[S.view] || viewHome)();
  main.scrollTop = 0;
  main.classList.remove('view-enter');
  void main.offsetWidth;
  main.classList.add('view-enter');
  const wire = { home: wireHome, boost: wireBoost, skies: wireSkies, flags: wireFlags, spotify: wireSpotify, settings: wireSettings };
  (wire[S.view] || (() => {}))();
  renderMini();
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

function viewHome() {
  const info = S.info;
  if (!info) return `<div class="card">Loading…</div>`;
  const rbx = info.roblox;
  const cs = info.corestrap;
  const rb = info.rbxcache;
  const sp = S.sp;
  const favs = info.favorites || [];
  const flagCount = Object.keys(S.flags).length;
  const boost = boostStats();

  const favHtml = favs.length
    ? favs
        .map(
          (f, i) => `
      <div class="fav">
        <div class="spread"><div class="fav-name">${esc(f.name)}</div><div class="fav-id">Place ID ${esc(f.placeId)}</div></div>
        <button class="btn small primary" data-join="${esc(f.placeId)}">Join</button>
        <button class="btn small danger-ghost" data-unfav="${i}">Remove</button>
      </div>`
        )
        .join('')
    : `<div class="muted">No favorites yet. Paste a place ID or game link above and save it here.</div>`;

  return `
  ${pageHead('Home', 'Launch Roblox, join games and save favorites.')}
  <section class="card hero">
    <div class="hero-text">
      <div class="eyebrow">Roblox performance launcher</div>
      <h2 class="hero-title">Ready to play</h2>
      <div class="chips">
        <span class="chip"><span class="dot ${rbx.version ? 'good' : 'bad'}"></span>Roblox ${rbx.version ? esc(rbx.version) : 'not found'}</span>
        <span class="chip"><span class="dot ${rbx.running ? 'good' : ''}"></span>${rbx.running ? 'Roblox is running' : 'Roblox is closed'}</span>
        <span class="chip"><span class="dot ${rb.currentSky ? 'good' : ''}"></span>${esc(rb.currentSky || 'No sky')}</span>
        <span class="chip"><span class="dot ${boost.active ? 'good' : ''}"></span>FPS boost ${boost.pct}%</span>
      </div>
      <div class="row">
        <button class="btn primary" id="btnLaunch">Launch Roblox</button>
        <button class="btn" id="btnRefresh">Refresh status</button>
      </div>
      <p class="muted" style="margin-top:12px">${cs.installed ? 'Knarstrap copies your FastFlags into Roblox before each launch, so the settings apply without a Corestrap window.' : 'FastFlags come from Corestrap\'s flag file. Install Corestrap to use the FPS Boost switches.'} Skies and weather are set on the Skies &amp; Weather page.</p>
    </div>
    <div class="hero-art">K</div>
  </section>

  <section class="card">
    <h2>Join a game</h2>
    <p class="muted">Paste a place ID, a roblox.com/games/... link, or a roblox:// link.</p>
    <div class="row">
      <input id="joinInput" placeholder="Place ID or game link" autocomplete="off">
      <input id="joinCode" class="short" placeholder="Private server code" autocomplete="off">
      <button class="btn primary" id="btnJoin">Join</button>
    </div>
    <div class="row">
      <input id="favName" placeholder="Favorite name (optional)" autocomplete="off">
      <button class="btn" id="btnAddFav">Save favorite</button>
    </div>
    <div class="fav-list">${favHtml}</div>
  </section>

  <section class="grid-stats">
    <div class="card stat">
      <div class="stat-label">FPS boost</div>
      <div class="stat-value">${boost.pct}%</div>
      <div class="stat-sub">${boost.active} of ${boost.total} switches on</div>
      <button class="btn small primary" data-goto="boost">Open FPS Boost</button>
    </div>
    <div class="card stat">
      <div class="stat-label">FastFlags</div>
      <div class="stat-value small">${flagCount} flag${flagCount === 1 ? '' : 's'} set</div>
      <div class="stat-sub">Corestrap ClientAppSettings</div>
      <button class="btn small" data-goto="flags">Edit FastFlags</button>
    </div>
    <div class="card stat">
      <div class="stat-label">Current sky</div>
      <div class="stat-value small">${esc(rb.currentSky || 'Stock sky')}</div>
      <div class="stat-sub">${rb.currentSky ? 'Custom shader applied' : 'Roblox default sky'}</div>
      <button class="btn small" data-goto="skies">Skies &amp; Weather</button>
    </div>
    <div class="card stat">
      <div class="stat-label">Spotify</div>
      <div class="stat-value small" id="homeSpotifyVal">${sp.connected ? esc((sp.now && sp.now.name) || 'Connected') : 'Not connected'}</div>
      <div class="stat-sub">${sp.connected ? 'Account connected' : 'Optional music panel'}</div>
      <button class="btn small" data-goto="spotify">Open Spotify</button>
    </div>
  </section>`;
}

function wireHome() {
  const refresh = async () => {
    await loadInfo();
    render();
  };

  $('#btnRefresh').addEventListener('click', async () => {
    await refresh();
    toast('Status updated.');
  });

  $('#btnLaunch').addEventListener('click', async () => {
    const r = await api.launchRoblox();
    if (!r.ok) return toast(r.error || 'Could not start Roblox.', 'bad');
    toast('Roblox is starting…', 'good');
    setTimeout(refresh, 2500);
  });

  $('#btnJoin').addEventListener('click', async () => {
    const input = $('#joinInput').value;
    const code = $('#joinCode').value.trim();
    if (!input.trim()) return toast('Enter a place ID or game link first.', 'bad');
    const r = await api.joinGame(input, code);
    if (!r.ok) return toast(r.error || 'Could not join the game.', 'bad');
    toast(`Joining game ${r.placeId} through Corestrap…`, 'good');
    setTimeout(refresh, 3000);
  });

  $('#joinInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('#btnJoin').click();
  });

  $('#btnAddFav').addEventListener('click', async () => {
    const input = $('#joinInput').value.trim();
    const m = input.match(/^(roblox:\/\/.*)?(\d+)$/) || input.match(/games\/(\d+)/) || input.match(/placeId=(\d+)/) || input.match(/roblox:\/\/(\d+)/);
    const placeId = input.match(/^\d+$/) ? input : input.match(/games\/(\d+)/) ? input.match(/games\/(\d+)/)[1] : input.match(/placeId=(\d+)/) ? input.match(/placeId=(\d+)/)[1] : input.match(/roblox:\/\/(\d+)/) ? input.match(/roblox:\/\/(\d+)/)[1] : null;
    if (!placeId) return toast('Enter a valid place ID or game link first.', 'bad');
    const name = $('#favName').value.trim() || `Game ${placeId}`;
    const favs = [...(S.info.favorites || []), { name, placeId }];
    await api.saveSettings({ favorites: favs });
    await loadInfo();
    render();
    toast(`Saved "${name}".`, 'good');
  });

  $$('[data-join]').forEach((b) =>
    b.addEventListener('click', async () => {
      const r = await api.joinGame(b.dataset.join);
      if (!r.ok) return toast(r.error || 'Could not join.', 'bad');
      toast(`Joining game ${r.placeId}…`, 'good');
    })
  );

  $$('[data-unfav]').forEach((b) =>
    b.addEventListener('click', async () => {
      const favs = [...(S.info.favorites || [])];
      favs.splice(Number(b.dataset.unfav), 1);
      await api.saveSettings({ favorites: favs });
      await loadInfo();
      render();
    })
  );

  $$('[data-goto]').forEach((b) =>
    b.addEventListener('click', () => {
      S.view = b.dataset.goto;
      render();
      if (S.view === 'skies' && S.info && S.info.rbxcache.found) loadSkies().then(render);
      if (S.view === 'spotify' && S.sp.connected) {
        loadPlaylists();
        refreshNow();
      }
    })
  );
}

// ---------------------------------------------------------------------------
// FPS Boost
// ---------------------------------------------------------------------------

function viewBoost() {
  const st = boostStats();
  const capText = st.capOn ? (capIsUncappedValue(st.cap) ? 'Uncapped' : `${esc(st.cap)} FPS`) : 'Default (60)';
  const texText = st.tex ? st.tex.label : 'Game setting';
  const activeProf = activeProfile();

  const profiles = PROFILES.map((p) => {
    const on = !!activeProf && activeProf.id === p.id;
    return `
      <button class="profile ${on ? 'on' : ''}" data-profile="${p.id}">
        <span class="profile-top">
          <span class="profile-title">${esc(p.name)}</span>
          <span class="profile-tag">${esc(p.tag)}</span>
        </span>
        <span class="profile-desc">${esc(p.desc)}</span>
        <span class="profile-foot">${on ? 'Active — click to turn off' : 'Click to apply'}</span>
      </button>`;
  }).join('');

  const capHit = FPS_CAPS.find((c) => capOptionOn(c));
  const caps = FPS_CAPS.map((c) => {
    const on = capOptionOn(c);
    return `<button class="seg ${on ? 'on' : ''}" data-fps="${c.value}" title="${esc(c.desc)}">${esc(c.label)}</button>`;
  }).join('');
  const capDesc = capHit ? capHit.desc : 'Roblox keeps its own 60 FPS limit.';

  const texAny = TEXTURE_KEYS.some((k) => S.flags[k] !== undefined);
  const texs = TEXTURE_LEVELS.map((t) => {
    const on = t.value === '' ? !texAny : !!(st.tex && st.tex.id === t.id);
    return `<button class="seg ${on ? 'on' : ''}" data-tex="${t.value}" title="${esc(t.desc)}">${esc(t.label)}</button>`;
  }).join('');
  const texDesc = st.tex ? st.tex.desc : 'Each game uses its own texture quality setting.';

  const rows = BOOSTERS.map((b, i) => {
    const on = st.list[i];
    return `
      <button class="setrow ${on ? 'on' : ''}" data-booster="${b.id}">
        <span class="setrow-text"><span class="setrow-title">${esc(b.name)}</span><span class="setrow-desc">${esc(b.desc)}</span></span>
        <span class="toggle ${on ? 'on' : ''}"></span>
      </button>`;
  }).join('');

  return `
  ${pageHead('FPS Boost', 'Fast profiles and switches that raise the frame rate. They save to Corestrap FastFlags and apply the next time Roblox starts.')}
  <section class="card boost-hero">
    <div class="meter" style="--p:${st.pct}">
      <div class="meter-inner"><span class="meter-num">${st.pct}%</span><span class="meter-label">boost</span></div>
    </div>
    <div class="boost-hero-text">
      <h2>${st.active ? `${st.active} of ${st.total} boosts are on` : 'No boosts on yet'}</h2>
      <p class="muted">${st.active ? 'Start Roblox through Knarstrap or Corestrap to apply them. Close Roblox before you change flags.' : 'Turn on a profile below, or pick single boosters. Every switch writes FastFlags. Nothing is injected into Roblox.'}</p>
      <div class="chips" style="margin:0">
        <span class="chip"><span class="dot ${st.capOn ? 'good' : ''}"></span>FPS cap: ${capText}</span>
        <span class="chip"><span class="dot ${st.tex ? 'good' : ''}"></span>Textures: ${esc(texText)}</span>
      </div>
    </div>
  </section>

  <section class="card">
    <h2>Profiles</h2>
    <p class="muted">Click a profile to turn all of its flags on or off at once. A new profile replaces the flags of the other profiles.</p>
    <div class="profile-grid">${profiles}</div>
  </section>

  <section class="card">
    <h2>Frame rate cap</h2>
    <p class="muted">Roblox caps itself at 60 FPS by default. Pick a higher cap or uncap it. Click the active choice again to go back to the default. A higher cap needs more GPU power.</p>
    <div class="segmented">${caps}</div>
    <p class="muted seg-hint">${esc(capDesc)}</p>
  </section>

  <section class="card">
    <h2>Texture quality</h2>
    <p class="muted">Locks the texture resolution in every game. Blurry sets the lowest resolution, skips mip levels and clears the detail tables, like Fishstrap. "Game setting" leaves the choice to each game.</p>
    <div class="segmented">${texs}</div>
    <p class="muted seg-hint">${esc(texDesc)}</p>
  </section>

  <section class="card">
    <h2>Boosters</h2>
    <p class="muted">Each booster sets one group of FastFlags. Turn on what you need. If a game looks broken or runs slower, turn the booster off.</p>
    <div class="setrows">${rows}</div>
  </section>

  <div class="banner">These switches only write Corestrap's <span class="code">ClientAppSettings.json</span>. They do not change Roblox files and they do not inject code. Roblox can remove or change flags at any time.</div>`;
}

function wireBoost() {
  const save = async (msg) => {
    if (!(await persistFlags(true))) return;
    render();
    if (msg) toast(msg, 'good');
  };

  $$('[data-profile]').forEach((b) =>
    b.addEventListener('click', async () => {
      const p = PROFILES.find((x) => x.id === b.dataset.profile);
      if (!p) return;
      const active = activeProfile();
      const on = !!active && active.id === p.id;
      if (on) {
        Object.keys(p.flags).forEach((k) => delete S.flags[k]);
      } else {
        PROFILE_KEYS.forEach((k) => delete S.flags[k]);
        Object.assign(S.flags, p.flags);
      }
      await save(on ? `"${p.name}" turned off.` : `"${p.name}" is on. Start Roblox to apply it.`);
    })
  );

  $$('[data-fps]').forEach((b) =>
    b.addEventListener('click', async () => {
      const v = b.dataset.fps;
      const off = v === FPS_UNCAP
        ? String(S.flags.DFIntTaskSchedulerTargetFps) === FPS_UNCAP && flagIs('FFlagTaskSchedulerLimitTargetFpsTo2402', 'False')
        : flagIs('DFIntTaskSchedulerTargetFps', v);
      FPS_CAP_KEYS.forEach((k) => delete S.flags[k]);
      if (off) {
        await save('FPS cap set back to the default (60).');
      } else {
        Object.assign(S.flags, capFlags(v));
        await save(v === FPS_UNCAP ? 'FPS cap removed (uncapped). Start Roblox to apply it.' : `FPS cap set to ${v}. Start Roblox to apply it.`);
      }
    })
  );

  $$('[data-tex]').forEach((b) =>
    b.addEventListener('click', async () => {
      const v = b.dataset.tex;
      const cur = textureState();
      const off = v === '' || (cur && cur.value === v && flagsAllOn(texFlags(v)));
      TEXTURE_KEYS.forEach((k) => delete S.flags[k]);
      if (off) {
        await save('Texture quality is back to each game\'s own setting.');
      } else {
        Object.assign(S.flags, texFlags(v));
        const t = TEXTURE_LEVELS.find((x) => x.value === v);
        await save(`Texture quality locked to ${t ? t.label.toLowerCase() : v}. Start Roblox to apply it.`);
      }
    })
  );

  $$('[data-booster]').forEach((b) =>
    b.addEventListener('click', async () => {
      const bo = BOOSTERS.find((x) => x.id === b.dataset.booster);
      if (!bo) return;
      const on = flagsAllOn(bo.flags);
      if (on) Object.keys(bo.flags).forEach((k) => delete S.flags[k]);
      else Object.assign(S.flags, bo.flags);
      await save(on ? `${bo.name} turned off.` : `${bo.name} is on. Start Roblox to apply it.`);
    })
  );

  $$('[data-goto]').forEach((b) =>
    b.addEventListener('click', () => {
      S.view = b.dataset.goto;
      render();
    })
  );
}

// ---------------------------------------------------------------------------
// Skies & Weather
// ---------------------------------------------------------------------------

function skyCard(sky, groupId) {
  const on = sky.on || (S.info && S.info.rbxcache.currentSky === sky.name);
  const busy = S.skyBusy === sky.name;
  return `
    <button class="sky sky-${groupId} ${on ? 'on' : ''}" data-sky="${esc(sky.name)}" ${S.skyBusy ? 'disabled' : ''}>
      ${on ? '<span class="sky-badge">Applied</span>' : ''}
      ${groupId === 'weather' && !on ? '<span class="sky-badge weather">Weather</span>' : ''}
      <span class="sky-title">${esc(sky.title)}</span>
      <span class="sky-desc">${esc(sky.description || '')}</span>
      <span class="sky-desc" style="margin-top:auto">${busy ? 'Applying… Roblox closes while the shaders build. This can take a few minutes.' : on ? 'Click to re-apply' : 'Click to apply'}</span>
    </button>`;
}

function viewSkies() {
  const info = S.info;
  const current = info && info.rbxcache.currentSky;
  const currentTitle = (S.skies.find((s) => s.name === current) || {}).title || current;

  let sections = '';
  if (!info || !info.rbxcache.found) {
    sections = `
      <div class="banner bad">rbxcache was not found. Install it, or set the path to rbxcache.exe in <a class="link" data-goto="settings">Settings</a>.</div>`;
  } else if (S.skiesError) {
    sections = `
      <div class="banner bad">${esc(S.skiesError)}</div>
      <button class="btn" id="btnRetrySkies">Try again</button>`;
  } else if (!S.skies.length) {
    sections = `<div class="card"><div class="muted">Loading skies…</div></div>`;
  } else {
    const used = new Set();
    for (const g of SKY_GROUPS) {
      const items = g.names.map((n) => S.skies.find((s) => s.name === n)).filter(Boolean);
      items.forEach((s) => used.add(s.name));
      if (!items.length) continue;
      sections += `
        <section class="card">
          <h2>${esc(g.title)}</h2>
          <p class="muted">${esc(g.desc)}</p>
          <div class="sky-grid">${items.map((s) => skyCard(s, g.id)).join('')}</div>
        </section>`;
    }
    const rest = S.skies.filter((s) => !used.has(s.name));
    if (rest.length) {
      sections += `
        <section class="card">
          <h2>Other skies</h2>
          <div class="sky-grid">${rest.map((s) => skyCard(s, 'more')).join('')}</div>
        </section>`;
    }
  }

  const configs = (info && info.rbxcache.configs) || [];
  const configHtml = configs.length
    ? configs
        .map(
          (c) => `
      <div class="pack">
        <div class="spread">
          <div class="pack-name">${esc(c.name)}</div>
          <div class="pack-path">${esc(c.path)}</div>
        </div>
        <span class="badge ${!c.exists ? 'missing' : c.enabled ? 'on' : 'off'}">${!c.exists ? 'File missing' : c.enabled ? 'On' : 'Off'}</span>
      </div>`
        )
        .join('')
    : `<div class="muted" style="margin-top:8px">No cache packs added yet.</div>`;

  return `
  ${pageHead('Skies & Weather', 'Change the sky shader, add in-game weather and manage cache packs.')}
  <section class="card">
    <div class="row between">
      <div style="flex:1;min-width:280px">
        <h2>Sky shader</h2>
        <p class="muted">A sky replaces Roblox's sky shader on this PC for every game. Rain, Snow, Storm and Winter Night are weather shaders: the game engine draws them in the sky, client-side, only on this PC. Some games use their own skybox and hide the sky shader. Applying a sky closes Roblox, and the first build can take a few minutes. Start Roblox again and join a game with a visible sky.</p>
        <div class="chips" style="margin-bottom:0">
          <span class="chip"><span class="dot ${current ? 'good' : ''}"></span>Current: ${esc(currentTitle || 'Stock Roblox sky')}</span>
        </div>
      </div>
      <div class="row" style="justify-content:flex-end">
        <button class="btn" id="btnImportSky">Import .pirxcy sky</button>
        <button class="btn ${current ? 'primary' : ''}" id="btnSkyOff" ${current ? '' : 'disabled'}>Turn off sky</button>
      </div>
    </div>
  </section>
  <div class="banner">Skies change the shader files on your PC. Nothing is injected into Roblox and nothing is drawn on top of your screen. A sky shader can lower FPS, so turn it off for competitive games if the frame rate drops.</div>
  ${sections}
  <section class="card">
    <div class="row between">
      <div style="flex:1;min-width:240px">
        <h2>Custom caches &amp; packs</h2>
        <p class="muted" style="margin:0">Packs swap game textures, sounds and other cached assets. Turn them on or off in the rbxcache manager. Any pack .json file in the packs folder shows up in the manager.</p>
      </div>
      <div class="row">
        <button class="btn" id="btnOpenRbx">Open rbxcache manager</button>
        <button class="btn" id="btnOpenPacks">Open packs folder</button>
      </div>
    </div>
    ${configHtml}
  </section>`;
}

function wireSkies() {
  $$('[data-sky]').forEach((b) =>
    b.addEventListener('click', async () => {
      const name = b.dataset.sky;
      const sky = S.skies.find((s) => s.name === name);
      const label = sky ? sky.title : name;
      const ok = confirm(`Apply "${label}"?\n\nRoblox will close if it is open. Save your game first.`);
      if (!ok) return;
      S.skyBusy = name;
      render();
      const r = await api.applySky(name);
      S.skyBusy = '';
      if (!r.ok) {
        await loadSkies();
        render();
        return toast(`Could not apply sky: ${r.error || 'unknown error'}`, 'bad');
      }
      await loadInfo();
      await loadSkies();
      render();
      toast(`"${label}" is applied. Start Roblox and join a game.`, 'good');
    })
  );

  const off = $('#btnSkyOff');
  if (off)
    off.addEventListener('click', async () => {
      if (!confirm('Turn off the sky and put Roblox\'s own shaders back?\n\nRoblox will close if it is open.')) return;
      S.skyBusy = 'off';
      render();
      const r = await api.turnOffSky();
      S.skyBusy = '';
      if (!r.ok) {
        await loadSkies();
        render();
        return toast(`Could not turn off the sky: ${r.error || 'unknown error'}`, 'bad');
      }
      await loadInfo();
      await loadSkies();
      render();
      toast('Sky turned off. Roblox uses its own shaders again.', 'good');
    });

  const imp = $('#btnImportSky');
  if (imp)
    imp.addEventListener('click', async () => {
      const r = await api.importSky();
      if (r.canceled) return;
      if (!r.ok) return toast(r.error || 'Could not open the sky file.', 'bad');
      toast('rbxcache opened. Add the sky in its Skies page, then apply it here.', 'good');
    });

  const retry = $('#btnRetrySkies');
  if (retry)
    retry.addEventListener('click', async () => {
      await loadSkies();
      render();
    });

  const openRbx = $('#btnOpenRbx');
  if (openRbx)
    openRbx.addEventListener('click', async () => {
      const r = await api.openRbxcache();
      if (!r.ok) toast(r.error || 'Could not open rbxcache.', 'bad');
    });

  const openPacks = $('#btnOpenPacks');
  if (openPacks) openPacks.addEventListener('click', () => api.openRbxcacheFolder('packs'));

  $$('[data-goto]').forEach((b) =>
    b.addEventListener('click', () => {
      S.view = b.dataset.goto;
      render();
    })
  );
}

// ---------------------------------------------------------------------------
// FastFlags
// ---------------------------------------------------------------------------

function renderFlagsRows() {
  const keys = Object.keys(S.flags);
  if (!keys.length) return `<div class="muted">No flags yet. Add one below or turn on a preset above.</div>`;
  return keys
    .sort()
    .map(
      (k) => `
    <div class="flag-row">
      <input class="flag-key" value="${esc(k)}" disabled>
      <input class="flag-val" data-key="${esc(k)}" value="${esc(S.flags[k])}" spellencheck="false" autocomplete="off">
      <button class="btn tiny danger-ghost" data-del="${esc(k)}" title="Remove flag">✕</button>
    </div>`
    )
    .join('');
}

function viewFlags() {
  const presets = PRESETS.map((p) => {
    const active = Object.keys(p.flags).every((k) => String(S.flags[k]) === String(p.flags[k]));
    return `
      <button class="setrow ${active ? 'on' : ''}" data-preset="${p.id}">
        <span class="setrow-text"><span class="setrow-title">${esc(p.name)}</span><span class="setrow-desc">${esc(p.desc)}</span></span>
        <span class="toggle ${active ? 'on' : ''}"></span>
      </button>`;
  }).join('');

  return `
  ${pageHead('FastFlags', 'Engine flags saved to Corestrap. They apply the next time Roblox starts.')}
  ${
    S.flagsError
      ? `<div class="banner bad">${esc(S.flagsError)} <a class="link" data-goto="settings">Open Settings</a></div>`
      : ''
  }
  <section class="card">
    <div class="row between">
      <div style="flex:1;min-width:260px">
        <h2>Presets</h2>
        <p class="muted" style="margin:0">Click a preset to turn it on or off. Flags go to Corestrap's <span class="code">ClientAppSettings.json</span>. Change them while Roblox is closed.</p>
      </div>
      <button class="btn primary" id="btnSaveFlags">Save FastFlags</button>
    </div>
    <div class="setrows">${presets}</div>
  </section>

  <section class="card">
    <h2>All flags</h2>
    <p class="muted">${S.flagsPath ? `File: ${esc(S.flagsPath)}` : 'Corestrap flag file not found.'}</p>
    <div class="flag-rows" id="flagRows">${renderFlagsRows()}</div>
    <div class="row">
      <input id="newFlagKey" placeholder="Flag name, e.g. DFIntTaskSchedulerTargetFps" autocomplete="off" spellcheck="false">
      <input id="newFlagVal" class="short" placeholder="Value, e.g. 240" autocomplete="off" spellcheck="false">
      <button class="btn" id="btnAddFlag">Add flag</button>
    </div>
    <div class="row" style="margin-top:14px">
      <button class="btn danger-ghost" id="btnClearFlags">Clear all flags</button>
      <span class="muted" id="flagDirty"></span>
    </div>
    <p class="muted" style="margin-top:14px">Only use flags you trust. Roblox can change or remove flags at any time, and some flags can break the game or make it slower.</p>
  </section>`;
}

async function persistFlags(quiet = false) {
  const r = await api.saveFlags(S.flags);
  if (!r.ok) {
    toast(r.error || 'Could not save FastFlags.', 'bad');
    return false;
  }
  if (!quiet) toast('FastFlags saved. They apply the next time Roblox starts.', 'good');
  return true;
}

function wireFlags() {
  $$('[data-preset]').forEach((b) =>
    b.addEventListener('click', async () => {
      const p = PRESETS.find((x) => x.id === b.dataset.preset);
      if (!p) return;
      const active = Object.keys(p.flags).every((k) => String(S.flags[k]) === String(p.flags[k]));
      if (active) Object.keys(p.flags).forEach((k) => delete S.flags[k]);
      else Object.assign(S.flags, p.flags);
      if (await persistFlags()) render();
    })
  );

  const rows = $('#flagRows');
  rows.addEventListener('input', (e) => {
    const key = e.target.dataset.key;
    if (key !== undefined) {
      S.flags[key] = e.target.value;
      $('#flagDirty').textContent = 'Unsaved changes';
    }
  });
  rows.addEventListener('click', async (e) => {
    const del = e.target.dataset.del;
    if (del !== undefined) {
      delete S.flags[del];
      if (await persistFlags(true)) render();
    }
  });

  $('#btnSaveFlags').addEventListener('click', async () => {
    if (await persistFlags()) render();
  });

  $('#btnAddFlag').addEventListener('click', async () => {
    const k = $('#newFlagKey').value.trim();
    const v = $('#newFlagVal').value;
    if (!k) return toast('Enter a flag name.', 'bad');
    S.flags[k] = v;
    if (await persistFlags()) render();
  });

  $('#btnClearFlags').addEventListener('click', async () => {
    if (!confirm('Remove every FastFlag from Corestrap\'s ClientAppSettings.json?')) return;
    S.flags = {};
    if (await persistFlags()) render();
  });

  $$('[data-goto]').forEach((b) =>
    b.addEventListener('click', () => {
      S.view = b.dataset.goto;
      render();
    })
  );
}

// ---------------------------------------------------------------------------
// Spotify
// ---------------------------------------------------------------------------

function spArt(url, cls) {
  if (url) return `<img class="${cls}" src="${esc(url)}" alt="" referrerpolicy="no-referrer">`;
  return `<div class="${cls} art-ph">♫</div>`;
}

function localCardHtml() {
  const n = S.localNow || {};
  const playing = !!n.playing;
  return `
  <section class="card local-card" id="spLocalCard">
    <div class="row between">
      <div style="flex:1;min-width:260px">
        <h2>Spotify on this PC (no API key)</h2>
        <p class="muted" style="margin:0">Controls the Spotify app on this PC through Windows media controls. It works with a free Spotify account. No API key and no Premium are needed.</p>
      </div>
      <div class="row">
        <button class="btn small" id="btnLocalOpen">Open Spotify app</button>
        <button class="btn small ${S.overlayOn ? 'primary' : ''}" id="btnLocalOverlay">${S.overlayOn ? 'Mini overlay: On' : 'Mini overlay: Off'}</button>
      </div>
    </div>
    <div class="local-now">
      <div class="art-ph now-art">♫</div>
      <div class="now-meta">
        <div class="now-title">${n.found ? esc(n.title || 'Unknown song') : 'Nothing playing'}</div>
        <div class="now-artist">${n.found ? esc(n.artist || n.album || '') : 'Open the Spotify app and play a song. The buttons and the mini overlay then control it.'}</div>
      </div>
      <div class="now-controls">
        <button class="ctrl" data-local-cmd="prev" title="Previous">⏮</button>
        <button class="ctrl main" data-local-cmd="toggle" title="Play or pause">${n.found && playing ? '⏸' : '▶'}</button>
        <button class="ctrl" data-local-cmd="next" title="Next">⏭</button>
      </div>
    </div>
  </section>`;
}

function updateLocalCard() {
  const el = $('#spLocalCard');
  if (!el) return;
  el.outerHTML = localCardHtml();
  wireLocalCard();
}

function updateOverlayButton() {
  const b = $('#btnLocalOverlay');
  if (!b) return;
  b.textContent = S.overlayOn ? 'Mini overlay: On' : 'Mini overlay: Off';
  b.classList.toggle('primary', S.overlayOn);
}

function wireLocalCard() {
  const open = $('#btnLocalOpen');
  if (open) open.addEventListener('click', () => api.spotifyOpen('spotify:'));
  const ov = $('#btnLocalOverlay');
  if (ov)
    ov.addEventListener('click', async () => {
      const on = await api.setLocalOverlay(!S.overlayOn);
      S.overlayOn = !!on;
      updateOverlayButton();
      toast(S.overlayOn ? 'Spotify mini overlay is on. Drag it anywhere.' : 'Spotify mini overlay is off.', 'good');
    });
  $$('[data-local-cmd]').forEach((b) =>
    b.addEventListener('click', async () => {
      await api.localCommand(b.dataset.localCmd);
    })
  );
}

function viewSpotify() {
  const sp = S.sp;
  const local = localCardHtml();

  if (!sp.clientId) {
    return `
    ${pageHead('Spotify', 'Control the Spotify app on this PC while you play.')}
    ${local}
    <section class="card">
      <h2>Optional: Spotify account (search and playlists)</h2>
      <p class="muted">You do not need this to control Spotify on this PC. Add it only if you want to search songs and playlists inside Knarstrap. The developer app is free. Playing a song from Knarstrap needs Spotify Premium, but search and "Open in app" work with a free account.</p>
      <ol class="steps">
        <li>Open the <a class="link" id="spDash">Spotify developer dashboard</a> and log in.</li>
        <li>Click <b>Create app</b>. Give it any name, for example Knarstrap.</li>
        <li>In the app, click <b>Edit settings</b>. Add this Redirect URI exactly: <span class="code">${esc('http://127.0.0.1:4381/callback')}</span> and save.</li>
        <li>Copy the <b>Client ID</b> and paste it here.</li>
      </ol>
      <div class="row">
        <input id="spClientId" placeholder="Spotify Client ID" autocomplete="off" spellcheck="false">
        <button class="btn primary" id="btnSpSaveId">Save and connect</button>
      </div>
    </section>`;
  }

  if (!sp.connected) {
    return `
    ${pageHead('Spotify', 'Control the Spotify app on this PC while you play.')}
    ${local}
    <section class="card">
      <h2>Connect to Spotify</h2>
      <p class="muted">Client ID saved. Click Connect. Your browser opens the Spotify sign-in page, then returns to Knarstrap.</p>
      ${sp.error ? `<div class="banner bad">${esc(sp.error)}</div>` : ''}
      <div class="row">
        <button class="btn primary" id="btnSpConnect" ${sp.busy ? 'disabled' : ''}>${sp.busy ? 'Waiting for Spotify sign-in…' : 'Connect Spotify'}</button>
        <button class="btn" id="btnSpChangeId">Change Client ID</button>
      </div>
      <p class="muted" style="margin-top:12px">Redirect URI: <span class="code">${esc('http://127.0.0.1:4381/callback')}</span></p>
    </section>`;
  }

  return `
  ${pageHead('Spotify', 'Control the Spotify app on this PC while you play.')}
  ${local}
  <section class="card sp-head">
    <div class="avatar">${sp.profile && sp.profile.images && sp.profile.images[0] ? `<img class="avatar" src="${esc(sp.profile.images[0].url)}" alt="">` : (sp.profile && sp.profile.display_name ? esc(sp.profile.display_name[0].toUpperCase()) : '♫')}</div>
    <div class="spread">
      <div style="font-weight:700">${esc((sp.profile && (sp.profile.display_name || sp.profile.id)) || 'Spotify')}</div>
      <div class="muted">Spotify is connected</div>
    </div>
    <button class="btn small" id="btnSpOpenApp">Open Spotify app</button>
    <button class="btn small" id="btnSpRefresh">Refresh</button>
    <button class="btn small danger-ghost" id="btnSpDisconnect">Disconnect</button>
  </section>

  <section class="card now-card" id="spNowCard"></section>

  <section class="card">
    <div class="tabs">
      <button class="tab ${sp.tab === 'search' ? 'active' : ''}" data-sp-tab="search">Search</button>
      <button class="tab ${sp.tab === 'library' ? 'active' : ''}" data-sp-tab="library">My playlists</button>
    </div>
    ${
      sp.tab === 'search'
        ? `<div class="row">
            <input id="spSearch" placeholder="Search songs or playlists" value="${esc(sp.query)}" autocomplete="off">
            <button class="btn primary" id="btnSpSearch" ${sp.loading ? 'disabled' : ''}>${sp.loading ? 'Searching…' : 'Search'}</button>
          </div>`
        : ''
    }
    ${sp.error ? `<div class="banner bad" style="margin-top:12px">${esc(sp.error)}</div>` : ''}
    <div id="spResults">${viewSpResults()}</div>
  </section>`;
}

function viewSpResults() {
  const sp = S.sp;
  if (sp.tab === 'library') {
    if (!sp.playlists) return `<div class="muted" style="margin-top:12px">Loading playlists…</div>`;
    if (!sp.playlists.length) return `<div class="muted" style="margin-top:12px">No playlists found on this account.</div>`;
    return sp.playlists.map((p) => playlistRow(p)).join('');
  }
  if (!sp.results) return `<div class="muted" style="margin-top:12px">Search for a song or a playlist. Click Play to play it on the Spotify app on this PC.</div>`;
  const tracks = sp.results.tracks || [];
  const playlists = sp.results.playlists || [];
  if (!tracks.length && !playlists.length) return `<div class="muted" style="margin-top:12px">Nothing found.</div>`;
  let html = '';
  if (tracks.length) {
    html += `<h2 style="margin-top:14px">Songs</h2>` + tracks.map((t) => trackRow(t)).join('');
  }
  if (playlists.length) {
    html += `<h2 style="margin-top:18px">Playlists</h2>` + playlists.map((p) => playlistRow(p)).join('');
  }
  return html;
}

function trackRow(t) {
  const art = t.album && t.album.images && t.album.images[0] ? t.album.images[0].url : '';
  const artists = (t.artists || []).map((a) => a.name).join(', ');
  return `
    <div class="track">
      ${spArt(art, 'art')}
      <div class="track-meta">
        <div class="track-name">${esc(t.name)}</div>
        <div class="track-sub">${esc(artists)} · ${esc((t.album && t.album.name) || '')}</div>
      </div>
      <button class="btn small primary" data-play-track="${esc(t.uri)}">Play</button>
      <button class="btn small" data-open-uri="${esc(t.uri)}">Open in app</button>
    </div>`;
}

function playlistRow(p) {
  if (!p) return '';
  const art = p.images && p.images[0] ? p.images[0].url : '';
  const owner = (p.owner && (p.owner.display_name || p.owner.id)) || '';
  const count = p.tracks && p.tracks.total != null ? `${p.tracks.total} songs` : '';
  return `
    <div class="track">
      ${spArt(art, 'art')}
      <div class="track-meta">
        <div class="track-name">${esc(p.name)}</div>
        <div class="track-sub">${esc([owner, count].filter(Boolean).join(' · '))}</div>
      </div>
      <button class="btn small primary" data-play-context="${esc(p.uri)}">Play</button>
      <button class="btn small" data-open-uri="${esc(p.uri)}">Open in app</button>
    </div>`;
}

function nowCardHtml() {
  const sp = S.sp;
  const n = sp.now;
  if (!n) {
    return `
      <div class="art-ph now-art">♫</div>
      <div class="now-meta">
        <div class="now-title">Nothing playing</div>
        <div class="now-artist">Pick a song or playlist below. Open the Spotify app on this PC first.</div>
      </div>`;
  }
  return `
    ${spArt(n.art, 'now-art')}
    <div class="now-meta">
      <div class="now-title">${esc(n.name)}</div>
      <div class="now-artist">${esc(n.artists)}</div>
    </div>
    <div class="now-controls">
      <button class="ctrl" data-sp-prev title="Previous">⏮</button>
      <button class="ctrl main" data-sp-toggle title="Play or pause">${n.is_playing ? '⏸' : '▶'}</button>
      <button class="ctrl" data-sp-next title="Next">⏭</button>
    </div>
    <button class="btn small" data-open-uri="${esc(n.uri)}">Open in app</button>`;
}

function updateNowCard() {
  const el = $('#spNowCard');
  if (!el) return;
  el.innerHTML = nowCardHtml();
  wireNowControls(el);
}

function wireNowControls(root) {
  const prev = $('[data-sp-prev]', root);
  const next = $('[data-sp-next]', root);
  const toggle = $('[data-sp-toggle]', root);
  if (prev)
    prev.addEventListener('click', async () => {
      const r = await api.spotifyRequest('POST', '/me/player/previous');
      if (!r.ok) toast(r.error, 'bad');
      setTimeout(refreshNow, 700);
    });
  if (next)
    next.addEventListener('click', async () => {
      const r = await api.spotifyRequest('POST', '/me/player/next');
      if (!r.ok) toast(r.error, 'bad');
      setTimeout(refreshNow, 700);
    });
  if (toggle)
    toggle.addEventListener('click', async () => {
      const playing = !!(S.sp.now && S.sp.now.is_playing);
      let r;
      if (playing) {
        r = await api.spotifyRequest('PUT', '/me/player/pause');
      } else {
        const deviceId = await getDeviceId();
        if (!deviceId) return toast('Open the Spotify app on this PC first.', 'bad');
        r = await api.spotifyRequest('PUT', '/me/player/play', { device_ids: [deviceId] });
      }
      if (!r.ok) return toast(r.error, 'bad');
      S.sp.now = S.sp.now ? { ...S.sp.now, is_playing: !playing } : S.sp.now;
      updateNowCard();
      renderMini();
      setTimeout(refreshNow, 800);
    });
  $$('[data-open-uri]', root).forEach((b) =>
    b.addEventListener('click', () => api.spotifyOpen(b.dataset.openUri))
  );
}

async function loadProfile() {
  const r = await api.spotifyRequest('GET', '/me');
  if (r.ok) S.sp.profile = r.data;
  else if (r.status === 401) return setDisconnected();
}

async function loadPlaylists() {
  if (!S.sp.connected) return;
  const r = await api.spotifyRequest('GET', '/me/playlists?limit=30');
  if (r.ok) S.sp.playlists = (r.data && r.data.items) || [];
  else S.sp.playlists = [];
  if (S.view === 'spotify' && S.sp.tab === 'library') renderSpotifyResults();
}

async function refreshNow() {
  if (!S.sp.connected) return;
  let r;
  try {
    r = await api.spotifyRequest('GET', '/me/player/currently-playing?additional_types=track');
  } catch {
    return;
  }
  if (!r.ok) {
    if (r.status === 401) setDisconnected();
    return;
  }
  const d = r.data;
  if (d && d.item) {
    const item = d.item;
    S.sp.now = {
      name: item.name || 'Unknown song',
      artists: (item.artists || []).map((a) => a.name).join(', '),
      art: (item.album && item.album.images && item.album.images[0] && item.album.images[0].url) || '',
      is_playing: !!d.is_playing,
      uri: item.uri || '',
    };
  } else {
    S.sp.now = null;
  }
  updateNowCard();
  renderMini();
  if (S.view === 'home') {
    const card = $('#homeSpotifyVal');
    if (card) card.textContent = (S.sp.now && S.sp.now.name) || 'Connected';
  }
}

async function getDeviceId() {
  for (let i = 0; i < 2; i++) {
    const r = await api.spotifyRequest('GET', '/me/player/devices');
    const devs = r.ok && r.data && Array.isArray(r.data.devices) ? r.data.devices : [];
    const pick = devs.find((x) => !x.restricted) || devs[0];
    if (pick) return pick.id;
    if (i === 0) {
      await api.spotifyOpen('spotify:');
      await sleep(3000);
    }
  }
  return null;
}

async function playTrack(uri, contextUri) {
  const deviceId = await getDeviceId();
  if (!deviceId) return toast('Open the Spotify app on this PC first, then try again.', 'bad');
  const body = contextUri ? { context_uri: contextUri, offset: { uri }, device_ids: [deviceId] } : { uris: [uri], device_ids: [deviceId] };
  const r = await api.spotifyRequest('PUT', '/me/player/play', body);
  if (!r.ok) return toast(r.error || 'Spotify could not play this.', 'bad');
  toast('Playing on Spotify.', 'good');
  setTimeout(refreshNow, 900);
}

async function playContext(contextUri) {
  const deviceId = await getDeviceId();
  if (!deviceId) return toast('Open the Spotify app on this PC first, then try again.', 'bad');
  const r = await api.spotifyRequest('PUT', '/me/player/play', { context_uri: contextUri, device_ids: [deviceId] });
  if (!r.ok) return toast(r.error || 'Spotify could not play this.', 'bad');
  toast('Playing playlist on Spotify.', 'good');
  setTimeout(refreshNow, 900);
}

async function doSearch() {
  const q = ($('#spSearch') ? $('#spSearch').value : S.sp.query).trim();
  S.sp.query = q;
  if (!q) return toast('Type a song or artist first.', 'bad');
  S.sp.loading = true;
  S.sp.error = '';
  S.sp.tab = 'search';
  renderSpotifyResults();
  const r = await api.spotifyRequest('GET', `/search?q=${encodeURIComponent(q)}&type=track,playlist&limit=8`);
  S.sp.loading = false;
  if (!r.ok) {
    S.sp.error = r.error || 'Search failed.';
    S.sp.results = null;
  } else {
    S.sp.results = {
      tracks: (r.data.tracks && r.data.tracks.items) || [],
      playlists: ((r.data.playlists && r.data.playlists.items) || []).filter(Boolean),
    };
  }
  if (S.view === 'spotify') renderSpotifyResults();
}

function renderSpotifyResults() {
  const box = $('#spResults');
  if (!box) return;
  box.innerHTML = viewSpResults();
  wireSpRows(box);
  const btn = $('#btnSpSearch');
  if (btn) {
    btn.disabled = S.sp.loading;
    btn.textContent = S.sp.loading ? 'Searching…' : 'Search';
  }
}

function wireSpRows(root) {
  $$('[data-play-track]', root).forEach((b) =>
    b.addEventListener('click', async () => {
      const uri = b.dataset.playTrack;
      const track = S.sp.results && S.sp.results.tracks ? S.sp.results.tracks.find((t) => t.uri === uri) : null;
      const ctx = track && track.album && track.album.uri ? null : null;
      await playTrack(uri, null);
    })
  );
  $$('[data-play-context]', root).forEach((b) =>
    b.addEventListener('click', () => playContext(b.dataset.playContext))
  );
  $$('[data-open-uri]', root).forEach((b) =>
    b.addEventListener('click', () => api.spotifyOpen(b.dataset.openUri))
  );
}

function setDisconnected() {
  S.sp.connected = false;
  S.sp.now = null;
  if (S.info) S.info.spotify.connected = false;
  renderMini();
  if (S.view === 'spotify') render();
}

function wireSpotify() {
  const dash = $('#spDash');
  if (dash) dash.addEventListener('click', () => api.spotifyOpen('https://developer.spotify.com/dashboard'));

  const saveId = $('#btnSpSaveId');
  if (saveId)
    saveId.addEventListener('click', async () => {
      const id = $('#spClientId').value.trim();
      if (!id) return toast('Paste your Spotify Client ID first.', 'bad');
      await api.saveSettings({ spotifyClientId: id });
      await loadSettings();
      S.sp.clientId = id;
      S.sp.connected = false;
      render();
      toast('Client ID saved. Click Connect Spotify.', 'good');
    });

  const changeId = $('#btnSpChangeId');
  if (changeId)
    changeId.addEventListener('click', () => {
      S.sp.clientId = '';
      S.sp.error = '';
      render();
    });

  const connect = $('#btnSpConnect');
  if (connect)
    connect.addEventListener('click', async () => {
      S.sp.busy = true;
      S.sp.error = '';
      render();
      const r = await api.spotifyLogin();
      S.sp.busy = false;
      if (!r.ok) {
        S.sp.error = r.error || 'Sign-in failed.';
        return render();
      }
      S.sp.connected = true;
      S.sp.profile = r.profile || null;
      await api.saveSettings({});
      await loadInfo();
      S.sp.connected = true;
      render();
      toast('Spotify connected.', 'good');
      refreshNow();
      loadPlaylists();
    });

  const openApp = $('#btnSpOpenApp');
  if (openApp) openApp.addEventListener('click', () => api.spotifyOpen('spotify:'));

  const refresh = $('#btnSpRefresh');
  if (refresh)
    refresh.addEventListener('click', async () => {
      await loadProfile();
      await loadPlaylists();
      await refreshNow();
      render();
      toast('Spotify refreshed.');
    });

  const disc = $('#btnSpDisconnect');
  if (disc)
    disc.addEventListener('click', async () => {
      await api.spotifyLogout();
      S.sp.profile = null;
      S.sp.now = null;
      S.sp.results = null;
      S.sp.playlists = null;
      setDisconnected();
      toast('Spotify disconnected.');
    });

  $$('[data-sp-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      S.sp.tab = b.dataset.spTab;
      render();
      if (S.sp.tab === 'library' && !S.sp.playlists) loadPlaylists().then(renderSpotifyResults);
    })
  );

  const searchInput = $('#spSearch');
  if (searchInput) {
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doSearch();
    });
    searchInput.focus();
    searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
  }
  const searchBtn = $('#btnSpSearch');
  if (searchBtn) searchBtn.addEventListener('click', () => doSearch());

  const nowCard = $('#spNowCard');
  if (nowCard) {
    nowCard.innerHTML = nowCardHtml();
    wireNowControls(nowCard);
  }
  wireSpRows($('#spResults') || document.createElement('div'));
  wireLocalCard();
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function viewSettings() {
  const info = S.info;
  const st = S.settings || {};
  const corestrap = (info && info.corestrap) || {};
  const rbx = (info && info.roblox) || {};
  return `
  ${pageHead('Settings', 'Paths, Spotify setup and how the app works.')}
  <section class="card">
    <h2>Paths</h2>
    <div class="pack">
      <div class="spread">
        <div class="pack-name">rbxcache.exe</div>
        <div class="pack-path">${esc(st.detectedRbxcachePath || configRbxcache() || 'Not found')}</div>
      </div>
      <span class="badge ${st.detectedRbxcachePath || configRbxcache() ? 'on' : 'missing'}">${st.detectedRbxcachePath || configRbxcache() ? 'Found' : 'Missing'}</span>
      <button class="btn small" id="btnPickRbx">Browse</button>
    </div>
    <div class="pack">
      <div class="spread">
        <div class="pack-name">Corestrap flag file</div>
        <div class="pack-path">${esc(corestrap.fflagPath || 'Corestrap not found')}</div>
      </div>
      <span class="badge ${corestrap.installed ? 'on' : 'missing'}">${corestrap.installed ? 'Found' : 'Missing'}</span>
    </div>
    <div class="pack">
      <div class="spread">
        <div class="pack-name">Roblox Player</div>
        <div class="pack-path">${esc(rbx.dir || 'Not found')}</div>
      </div>
      <span class="badge ${rbx.version ? 'on' : 'missing'}">${rbx.version ? esc(rbx.version) : 'Missing'}</span>
    </div>
  </section>

  <section class="card">
    <h2>Spotify</h2>
    <p class="muted">Redirect URI for your Spotify developer app (add it exactly):</p>
    <div class="row" style="margin-bottom:12px">
      <span class="code">${esc(st.spotifyRedirect || 'http://127.0.0.1:4381/callback')}</span>
      <button class="btn small" id="btnCopyRedirect">Copy</button>
    </div>
    <div class="row">
      <input id="setSpClientId" placeholder="Spotify Client ID" value="${esc(st.spotifyClientId || '')}" autocomplete="off" spellcheck="false">
      <button class="btn primary" id="btnSaveClientId">Save</button>
    </div>
  </section>

  <section class="card">
    <h2>How it fits together</h2>
    <p class="muted" style="margin-bottom:8px"><b>Launching and FastFlags:</b> Knarstrap writes FastFlags into Corestrap's <span class="code">ClientAppSettings.json</span>. Before each launch it copies them into the newest Roblox version's <span class="code">ClientSettings</span> folder and then starts Roblox Player directly, so the flags apply without a Corestrap window.</p>
    <p class="muted" style="margin-bottom:8px"><b>Skies, weather and cache packs:</b> rbxcache rewrites Roblox's shader pack and edits cached assets on disk. Knarstrap runs its commands for you.</p>
    <p class="muted" style="margin-bottom:0"><b>Spotify:</b> Knarstrap connects to your Spotify account with your own Client ID and controls the Spotify app on this PC.</p>
  </section>`;
}

function configRbxcache() {
  return (S.settings && S.settings.rbxcachePath) || '';
}

function wireSettings() {
  $('#btnPickRbx').addEventListener('click', async () => {
    const r = await api.pickRbxcache();
    if (r.canceled) return;
    await loadSettings();
    await loadSkies();
    render();
    toast('rbxcache path saved.', 'good');
  });

  $('#btnCopyRedirect').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('http://127.0.0.1:4381/callback');
      toast('Redirect URI copied.', 'good');
    } catch {
      toast('Could not copy. Select the text and copy it manually.', 'bad');
    }
  });

  $('#btnSaveClientId').addEventListener('click', async () => {
    const id = $('#setSpClientId').value.trim();
    await api.saveSettings({ spotifyClientId: id });
    await loadSettings();
    await loadInfo();
    S.sp.clientId = id;
    if (!id) S.sp.connected = S.sp.connected && false;
    render();
    toast(id ? 'Spotify Client ID saved.' : 'Spotify Client ID cleared.', 'good');
  });
}

// ---------------------------------------------------------------------------
// Mini player (sidebar)
// ---------------------------------------------------------------------------

function renderMini() {
  const el = $('#miniPlayer');
  if (!el) return;
  const sp = S.sp;
  const ln = S.localNow || {};
  if (sp.connected && sp.now) {
    const n = sp.now;
    el.innerHTML = `
      <div class="mini">
        ${spArt(n.art, '')}
        <div class="mini-meta">
          <div class="mini-title">${esc(n.name)}</div>
          <div class="mini-artist">${esc(n.artists)}</div>
        </div>
        ${n.is_playing ? '<span class="eq"><i></i><i></i><i></i></span>' : ''}
        <button class="mini-btn" id="miniToggle" title="Play or pause">${n.is_playing ? '⏸' : '▶'}</button>
      </div>`;
    const btn = $('#miniToggle');
    if (btn)
      btn.addEventListener('click', async () => {
        const playing = !!(S.sp.now && S.sp.now.is_playing);
        let r;
        if (playing) r = await api.spotifyRequest('PUT', '/me/player/pause');
        else {
          const deviceId = await getDeviceId();
          if (!deviceId) return toast('Open the Spotify app on this PC first.', 'bad');
          r = await api.spotifyRequest('PUT', '/me/player/play', { device_ids: [deviceId] });
        }
        if (!r.ok) return toast(r.error, 'bad');
        S.sp.now = { ...S.sp.now, is_playing: !playing };
        renderMini();
        updateNowCard();
        setTimeout(refreshNow, 800);
      });
    return;
  }
  if (ln.found) {
    el.innerHTML = `
      <div class="mini">
        <div class="art-ph">♫</div>
        <div class="mini-meta">
          <div class="mini-title">${esc(ln.title || 'Spotify')}</div>
          <div class="mini-artist">${esc(ln.artist || ln.album || '')}</div>
        </div>
        ${ln.playing ? '<span class="eq"><i></i><i></i><i></i></span>' : ''}
        <button class="mini-btn" data-mini-local="toggle" title="Play or pause">${ln.playing ? '⏸' : '▶'}</button>
      </div>`;
    $$('[data-mini-local]', el).forEach((b) =>
      b.addEventListener('click', () => api.localCommand(b.dataset.miniLocal))
    );
    return;
  }
  el.innerHTML = `<div class="muted" style="font-size:12px;padding:4px 6px">Spotify: nothing playing</div>`;
}

// ---------------------------------------------------------------------------
// Animated blue black hole background
// ---------------------------------------------------------------------------

function initBackground() {
  const canvas = document.getElementById('bg');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let W = 0;
  let H = 0;
  let cx = 0;
  let cy = 0;
  let R = 0;
  let stars = [];
  let parts = [];
  let t = 0;
  let last = 0;
  let rafId = 0;

  function makeParticle() {
    const orbit = 0.95 + Math.pow(Math.random(), 0.7) * 1.35;
    return {
      a: Math.random() * Math.PI * 2,
      orbit,
      yScale: 0.24 + Math.random() * 0.07,
      speed: (0.55 / orbit) * (0.7 + Math.random() * 0.6),
      size: 0.7 + Math.random() * 1.9,
      alpha: 0.25 + Math.random() * 0.55,
      light: Math.random(),
    };
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx = W * 0.72;
    cy = H * 0.4;
    R = Math.min(W, H) * 0.27;
    stars = [];
    const starCount = Math.round((W * H) / 16000);
    for (let i = 0; i < starCount; i++) {
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 0.5 + Math.random() * 1.2,
        ph: Math.random() * Math.PI * 2,
        sp: 0.4 + Math.random() * 1.1,
      });
    }
    parts = [];
    for (let i = 0; i < 150; i++) parts.push(makeParticle());
  }

  function drawDisk(front) {
    ctx.lineCap = 'round';
    for (const p of parts) {
      const s = Math.sin(p.a);
      const isFront = s > 0;
      if (isFront !== front) continue;
      const rx = R * p.orbit;
      const ry = rx * p.yScale;
      const tail = 0.1 + 0.06 / p.orbit;
      const x1 = cx + Math.cos(p.a) * rx;
      const y1 = cy + s * ry;
      const x2 = cx + Math.cos(p.a - tail) * rx;
      const y2 = cy + Math.sin(p.a - tail) * ry;
      const depth = isFront ? 0.6 + 0.4 * s : 0.28;
      ctx.strokeStyle = `rgba(${140 + Math.round(p.light * 95)}, ${185 + Math.round(p.light * 55)}, 255, ${(p.alpha * depth).toFixed(3)})`;
      ctx.lineWidth = p.size * (0.6 + depth * 0.7);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }

  function frame(now) {
    if (!last) last = now;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;

    ctx.clearRect(0, 0, W, H);

    // Soft blue glow around the hole
    const glow = ctx.createRadialGradient(cx, cy, R * 0.15, cx, cy, R * 2.7);
    glow.addColorStop(0, 'rgba(70, 125, 235, 0.30)');
    glow.addColorStop(0.35, 'rgba(40, 85, 190, 0.16)');
    glow.addColorStop(1, 'rgba(10, 20, 50, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - R * 3, cy - R * 3, R * 6, R * 6);

    // Twinkling stars
    for (const st of stars) {
      const tw = 0.3 + 0.45 * (0.5 + 0.5 * Math.sin(t * st.sp + st.ph));
      ctx.fillStyle = `rgba(170, 200, 255, ${tw.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Back half of the disk
    drawDisk(false);

    // Black hole core and photon ring
    const coreR = R * 0.56;
    ctx.fillStyle = '#02050c';
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.shadowColor = 'rgba(90, 150, 255, 0.6)';
    ctx.shadowBlur = 22;
    ctx.strokeStyle = 'rgba(150, 195, 255, 0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR + 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Lensed light ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.3);
    ctx.strokeStyle = 'rgba(120, 170, 255, 0.32)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, coreR * 1.35, coreR * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Front half of the disk
    drawDisk(true);

    for (const p of parts) {
      p.a += p.speed * dt;
      if (p.a > Math.PI * 2) p.a -= Math.PI * 2;
    }

    rafId = requestAnimationFrame(frame);
  }

  // Stop drawing while the window is hidden or minimized so it uses no CPU.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!rafId) {
      last = 0;
      rafId = requestAnimationFrame(frame);
    }
  });

  window.addEventListener('resize', resize);
  resize();
  if (!document.hidden) rafId = requestAnimationFrame(frame);
  else document.addEventListener('visibilitychange', function onShown() {
    if (!document.hidden) {
      document.removeEventListener('visibilitychange', onShown);
      last = 0;
      rafId = requestAnimationFrame(frame);
    }
  });
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

async function boot() {
  initBackground();
  if (api.onLocalState) {
    api.onLocalState((st) => {
      S.localNow = st || { found: false };
      updateLocalCard();
      renderMini();
    });
    api.onOverlayState((on) => {
      S.overlayOn = !!on;
      updateOverlayButton();
    });
  }
  await initialLoad();
  render();

  // Spotify status polling
  setInterval(() => {
    if (S.sp.connected) refreshNow();
  }, 4000);
  // Roblox running state polling
  setInterval(async () => {
    if (S.view !== 'home') return;
    const wasRunning = S.info && S.info.roblox.running;
    await loadInfo();
    if (S.info && S.info.roblox.running !== wasRunning) {
      const main = $('#main');
      if (main && !main.querySelector('input:focus')) {
        // Only update the status chip text to avoid losing input focus.
        const chips = main.querySelectorAll('.hero .chip');
        if (chips[1]) {
          chips[1].innerHTML = `<span class="dot ${S.info.roblox.running ? 'good' : ''}"></span>${S.info.roblox.running ? 'Roblox is running' : 'Roblox is closed'}`;
        }
      }
    }
  }, 5000);
}

boot().catch((e) => {
  toast(`Startup error: ${e.message}`, 'bad');
});
