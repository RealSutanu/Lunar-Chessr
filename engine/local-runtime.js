/* Chessr Offline Local Runtime v2 — Revived By Sutanu (https://discord.gg/qHZUMnAuP3)
 * Single authoritative source for:
 *  1. Centralized Engine Configuration Registry (8 local profiles across SF19 + Torch WASM)
 *  2. Engine-specific Elo Calibration & 3-Arrow Strength Consistency
 *  3. Centralized Persistent Settings (chrome.storage.local + cross-tab sync + hydration guard)
 *  4. 3,865 Public-Domain (CC0) Lichess ECO Openings Database
 *  5. Local Move Explainer + First-Load Revival Welcome Popup
 */
(function () {
  'use strict';
  if (globalThis.__chessrLocal && globalThis.__chessrLocal.version === 2) return;

  const rt = (globalThis.browser && globalThis.browser.runtime && globalThis.browser.runtime.id)
    ? globalThis.browser
    : globalThis.chrome;

  const DISCORD_URL = 'https://discord.gg/qHZUMnAuP3';
  const DEFAULT_ENGINE_ID = 'stockfish';
  const STORAGE_KEY = 'chessr_engine_settings_v2';
  const WELCOME_KEY = 'chessr_revival_welcome_seen';

  // ---- 1. Centralized Engine Configuration Registry ----
  // Benchmark ratings are CCRL references for the FULL native desktop/GPU engines —
  // NOT exact guarantees for single-threaded browser WASM playing strength.
  const ENGINE_META = {
    stockfish: {
      id: 'stockfish',
      label: 'Stockfish 19',
      shortLabel: 'SF19',
      desc: 'Stockfish 19 Lite NNUE (WASM). Native UCI_Elo 1320–3190 + Skill Level 0–20 + calibrated 3-arrow selection. CCRL 40/15 full: ~3650.',
      backend: 'stockfish',
      minElo: 400,
      maxElo: 3500,
      defaultElo: 1800,
      nativeEloMin: 1320,
      nativeEloMax: 3190,
      unconstrainedElo: 3200,
      step: 50,
      eloRange: '400 – 3500',
      strengthMode: 'sf19-native-plus-skill-pool',
      benchmarkNote: 'Full Stockfish 19: ~3650 CCRL 40/15, ~3800+ CCRL Blitz (8 CPU). Browser build is Lite single-thread WASM.',
      caps: { hasPersonality: false, hasUciElo: true, hasDynamism: false, hasKingSafety: false, hasVariety: false, maxSuggestions: 5, hasPvLine: true }
    },
    'sf-blitz': {
      id: 'sf-blitz',
      label: 'SF19 Blitz',
      shortLabel: 'SF19 Fast',
      desc: 'Fast-search Stockfish 19 Lite NNUE (WASM) with lower latency budget and calibrated 3-arrow strength control.',
      backend: 'stockfish',
      minElo: 400,
      maxElo: 3500,
      defaultElo: 1800,
      nativeEloMin: 1320,
      nativeEloMax: 3190,
      unconstrainedElo: 3200,
      step: 50,
      eloRange: '400 – 3500',
      strengthMode: 'sf19-blitz-plus-skill-pool',
      benchmarkNote: 'Same Stockfish 19 Lite WASM binary with faster time cap (350ms max unconstrained).',
      caps: { hasPersonality: false, hasUciElo: true, hasDynamism: false, hasKingSafety: false, hasVariety: false, maxSuggestions: 5, hasPvLine: true }
    },
    komodo: {
      id: 'komodo',
      label: 'Komodo',
      shortLabel: 'Komodo',
      desc: 'Komodo-style balanced profile (Torch WASM compat; standalone Dragon 3.3 is proprietary). Calibrated node/depth + 3-arrow layer. CCRL Dragon 3.3: ~3511–3530.',
      backend: 'torch',
      minElo: 400,
      maxElo: 3500,
      defaultElo: 1800,
      nativeEloMin: null,
      nativeEloMax: null,
      unconstrainedElo: 3350,
      step: 50,
      eloRange: '400 – 3500',
      strengthMode: 'komodo-compat-calibrated',
      benchmarkNote: 'Bundled WASM reports Komodo is no longer supported internally; uses calibrated Torch WASM profile with distinct contempt & budget curve.',
      caps: { hasPersonality: true, hasUciElo: true, hasDynamism: true, hasKingSafety: true, hasVariety: true, maxSuggestions: 5, hasPvLine: true }
    },
    torch: {
      id: 'torch',
      label: 'Torch NNUE',
      shortLabel: 'Torch',
      desc: 'Bundled Torch embedded NNUE (WASM). Uses SoftNodes, NodeFudging, Contempt & calibrated 3-arrow selection. CCRL 40/15 full: ~3639–3640.',
      backend: 'torch',
      minElo: 400,
      maxElo: 3500,
      defaultElo: 1800,
      nativeEloMin: null,
      nativeEloMax: null,
      unconstrainedElo: 3400,
      step: 50,
      eloRange: '400 – 3500',
      strengthMode: 'torch-softnodes-calibrated',
      benchmarkNote: 'Full Torch v4: ~3639–3640 CCRL 40/15 (4 CPU). Bundled Explanation Engine 1.112.43 WASM does not expose UCI_Elo.',
      caps: { hasPersonality: true, hasUciElo: true, hasDynamism: true, hasKingSafety: true, hasVariety: true, maxSuggestions: 5, hasPvLine: true }
    },
    'torch-hce': {
      id: 'torch-hce',
      label: 'Classical HCE',
      shortLabel: 'HCE',
      desc: 'Bundled non-neural handcrafted classical evaluation (UseHCE=true) with its own calibrated Elo budget & 3-arrow ranking.',
      backend: 'torch',
      minElo: 400,
      maxElo: 3200,
      defaultElo: 1600,
      nativeEloMin: null,
      nativeEloMax: null,
      unconstrainedElo: 3050,
      step: 50,
      eloRange: '400 – 3200',
      strengthMode: 'torch-hce-calibrated',
      benchmarkNote: 'Non-neural classical eval inside Explanation Engine WASM; weaker than NNUE.',
      caps: { hasPersonality: true, hasUciElo: true, hasDynamism: false, hasKingSafety: false, hasVariety: false, maxSuggestions: 5, hasPvLine: true }
    },
    maia3: {
      id: 'maia3',
      label: 'Maia 3',
      shortLabel: 'Maia 3',
      desc: 'Human-calibrated move selection (600–2600 Elo) via wide MultiPV softmax & shallow human-like horizon (no Stockfish UCI_Elo).',
      backend: 'stockfish',
      minElo: 600,
      maxElo: 2600,
      defaultElo: 1500,
      nativeEloMin: null,
      nativeEloMax: null,
      unconstrainedElo: 2600,
      step: 50,
      eloRange: '600 – 2600',
      strengthMode: 'maia-softmax-horizon',
      benchmarkNote: 'Native Maia 3 transformer ONNX weights are not bundled; uses dedicated Elo-conditioned softmax sampling (600–2600) without UCI_Elo.',
      caps: { hasPersonality: false, hasUciElo: false, hasDynamism: false, hasKingSafety: false, hasVariety: false, maxSuggestions: 5, hasPvLine: true }
    },
    rodent: {
      id: 'rodent',
      label: 'Rodent IV',
      shortLabel: 'Rodent',
      desc: '39 GM & style personalities mapped to Contempt, HCE/NNUE, NodeFudging & imprecision (800–2800). CCRL full: ~2900–3000.',
      backend: 'torch',
      minElo: 800,
      maxElo: 2800,
      defaultElo: 1500,
      nativeEloMin: null,
      nativeEloMax: null,
      unconstrainedElo: 2800,
      step: 50,
      eloRange: '800 – 2800',
      strengthMode: 'rodent-personality-calibrated',
      benchmarkNote: 'Standalone Rodent IV WASM is not bundled; maps all 39 personalities to bundled engine with calibrated 800–2800 handicap.',
      caps: { hasPersonality: true, hasUciElo: true, hasDynamism: false, hasKingSafety: false, hasVariety: true, maxSuggestions: 5, hasPvLine: true }
    },
    lc0: {
      id: 'lc0',
      label: 'Leela (Profiles)',
      shortLabel: 'Leela',
      desc: 'Neural style presets (Default, Aggressive, Positional, Tactical, Endgame) on bundled Torch WASM. CCRL GPU full: ~3400–3700+.',
      backend: 'torch',
      minElo: 1200,
      maxElo: 3500,
      defaultElo: 2800,
      nativeEloMin: null,
      nativeEloMax: null,
      unconstrainedElo: 3400,
      step: 50,
      eloRange: null,
      strengthMode: 'lc0-preset-profile',
      benchmarkNote: 'Native Lc0 GPU MCTS weights are not bundled; runs style presets on bundled Torch WASM.',
      caps: { hasPersonality: true, hasUciElo: false, hasDynamism: false, hasKingSafety: false, hasVariety: false, maxSuggestions: 5, hasPvLine: true }
    }
  };

  const DEFAULT_CAPS = ENGINE_META.stockfish.caps;

  const LC0_PERSONALITIES = [
    { id: 'default', label: 'Default', style: 'Balanced neural', contempt: 0, hce: false, ready: true },
    { id: 'aggressive', label: 'Aggressive', style: 'Attacking', contempt: 60, hce: false, ready: true },
    { id: 'positional', label: 'Positional', style: 'Quiet squeeze', contempt: -40, hce: false, ready: true },
    { id: 'tactical', label: 'Tactical', style: 'Sharp lines', contempt: 45, hce: false, ready: true },
    { id: 'endgame', label: 'Endgame', style: 'Solid technique', contempt: -65, hce: false, ready: true }
  ];

  const RODENT_PROFILES = {
    alekhine: { contempt: 55, hce: false, fuzz: 15 },
    anand: { contempt: 20, hce: false, fuzz: 5 },
    anderssen: { contempt: 90, hce: true, fuzz: 30 },
    botvinnik: { contempt: -15, hce: false, fuzz: 8 },
    fischer: { contempt: 40, hce: false, fuzz: 0 },
    karpov: { contempt: -45, hce: false, fuzz: 5 },
    kasparov: { contempt: 65, hce: false, fuzz: 0 },
    kortchnoi: { contempt: 35, hce: false, fuzz: 10 },
    larsen: { contempt: 70, hce: true, fuzz: 25 },
    lasker: { contempt: 25, hce: true, fuzz: 12 },
    marshall: { contempt: 85, hce: true, fuzz: 35 },
    morphy: { contempt: 95, hce: true, fuzz: 25 },
    nimzowitsch: { contempt: -30, hce: true, fuzz: 20 },
    petrosian: { contempt: -80, hce: false, fuzz: 8 },
    reti: { contempt: -20, hce: true, fuzz: 18 },
    rubinstein: { contempt: -35, hce: true, fuzz: 10 },
    spassky: { contempt: 15, hce: false, fuzz: 8 },
    steinitz: { contempt: -25, hce: true, fuzz: 18 },
    tal: { contempt: 100, hce: false, fuzz: 25 },
    tarrasch: { contempt: 0, hce: true, fuzz: 12 },
    topalov: { contempt: 75, hce: false, fuzz: 10 },
    default: { contempt: 0, hce: false, fuzz: 0 },
    defender: { contempt: -90, hce: false, fuzz: 10 },
    dynamic: { contempt: 45, hce: false, fuzz: 15 },
    partisan: { contempt: 30, hce: true, fuzz: 20 },
    pawnsacker: { contempt: 80, hce: true, fuzz: 30 },
    simple: { contempt: -55, hce: true, fuzz: 15 },
    spitfire: { contempt: 110, hce: false, fuzz: 30 },
    strangler: { contempt: -60, hce: false, fuzz: 8 },
    swapper: { contempt: -75, hce: true, fuzz: 12 },
    amanda: { contempt: 10, hce: true, fuzz: 45 },
    ampere: { contempt: 25, hce: true, fuzz: 30 },
    bosboom: { contempt: 60, hce: true, fuzz: 40 },
    cloe: { contempt: -10, hce: true, fuzz: 50 },
    deborah: { contempt: 5, hce: true, fuzz: 45 },
    grumpy: { contempt: -50, hce: true, fuzz: 25 },
    pedrita: { contempt: 35, hce: true, fuzz: 40 },
    preston: { contempt: -20, hce: true, fuzz: 35 }
  };

  function isValidEngineId(id) {
    return typeof id === 'string' && Object.prototype.hasOwnProperty.call(ENGINE_META, id);
  }

  function getEngineSpec(id) {
    return isValidEngineId(id) ? ENGINE_META[id] : ENGINE_META[DEFAULT_ENGINE_ID];
  }

  function clampElo(id, elo) {
    const spec = getEngineSpec(id);
    const n = Number(elo);
    if (!Number.isFinite(n)) return spec.defaultElo;
    return Math.max(spec.minElo, Math.min(spec.maxElo, Math.round(n / 50) * 50));
  }

  function getEloBounds(id) {
    const spec = getEngineSpec(id);
    return { min: spec.minElo, max: spec.maxElo, step: spec.step || 50, defaultElo: spec.defaultElo };
  }

  function getDefaultEloByEngine() {
    const out = {};
    for (const id of Object.keys(ENGINE_META)) out[id] = ENGINE_META[id].defaultElo;
    return out;
  }

  function getCatalog() {
    return {
      kind: 'public',
      label: 'Local WASM',
      engines: Object.keys(ENGINE_META).map((id) => {
        const entry = {
          id,
          label: ENGINE_META[id].label,
          capabilities: Object.assign({}, ENGINE_META[id].caps || DEFAULT_CAPS)
        };
        if (id === 'lc0') entry.personalities = LC0_PERSONALITIES;
        return entry;
      }),
      disabled: []
    };
  }

  function getCapabilities(id) {
    return Object.assign({}, getEngineSpec(id).caps || DEFAULT_CAPS);
  }

  function getShortLabel(id) {
    return getEngineSpec(id).shortLabel || id || 'WASM';
  }

  // ---- 2. Centralized Persistent Settings (chrome.storage.local + cross-tab sync) ----
  const DEFAULT_SETTINGS = {
    engineId: DEFAULT_ENGINE_ID,
    eloByEngine: getDefaultEloByEngine(),
    maiaVariant: 'blitz',
    maiaTargetEloAuto: false,
    maiaTargetEloManual: ENGINE_META.maia3.defaultElo,
    maiaOppoEloAuto: true,
    maiaOppoEloManual: ENGINE_META.maia3.defaultElo,
    maiaUseBook: false,
    targetEloAuto: false,
    targetEloManual: ENGINE_META[DEFAULT_ENGINE_ID].defaultElo,
    autoEloBoost: 80,
    autoEloBase: 'opponent',
    personality: 'Default',
    dynamism: 100,
    dynamismAuto: true,
    kingSafety: 100,
    kingSafetyAuto: true,
    variety: 0,
    limitStrength: true,
    searchMode: 'nodes',
    searchNodes: 1000000,
    searchDepth: 20,
    searchMovetime: 2000,
    rodentPersonality: 'default',
    imprecision: 0,
    lc0Personality: 'default',
    updatedAt: 0
  };

  function sanitizeSettings(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const engineId = isValidEngineId(src.engineId) ? src.engineId : DEFAULT_ENGINE_ID;
    const eloByEngine = getDefaultEloByEngine();
    if (src.eloByEngine && typeof src.eloByEngine === 'object') {
      for (const id of Object.keys(ENGINE_META)) {
        if (src.eloByEngine[id] != null) eloByEngine[id] = clampElo(id, src.eloByEngine[id]);
      }
    } else if (src.targetEloManual != null) {
      eloByEngine[engineId] = clampElo(engineId, src.targetEloManual);
    }
    const maiaTargetEloManual = clampElo('maia3', src.maiaTargetEloManual != null ? src.maiaTargetEloManual : eloByEngine.maia3);
    eloByEngine.maia3 = maiaTargetEloManual;
    const maiaOppoEloManual = clampElo('maia3', src.maiaOppoEloManual != null ? src.maiaOppoEloManual : ENGINE_META.maia3.defaultElo);
    const targetEloManual = engineId === 'maia3'
      ? maiaTargetEloManual
      : clampElo(engineId, src.targetEloManual != null ? src.targetEloManual : eloByEngine[engineId]);
    eloByEngine[engineId] = targetEloManual;

    const validSearchModes = { nodes: 1, depth: 1, movetime: 1 };
    const searchMode = validSearchModes[src.searchMode] ? src.searchMode : 'nodes';
    const rodentKey = typeof src.rodentPersonality === 'string' && Object.prototype.hasOwnProperty.call(RODENT_PROFILES, src.rodentPersonality)
      ? src.rodentPersonality : 'default';
    const lc0Key = typeof src.lc0Personality === 'string' && LC0_PERSONALITIES.some((p) => p.id === src.lc0Personality)
      ? src.lc0Personality : 'default';

    return {
      engineId,
      eloByEngine,
      maiaVariant: src.maiaVariant === 'rapid' ? 'rapid' : 'blitz',
      maiaTargetEloAuto: typeof src.maiaTargetEloAuto === 'boolean' ? src.maiaTargetEloAuto : false,
      maiaTargetEloManual,
      maiaOppoEloAuto: typeof src.maiaOppoEloAuto === 'boolean' ? src.maiaOppoEloAuto : true,
      maiaOppoEloManual,
      maiaUseBook: !!src.maiaUseBook,
      targetEloAuto: typeof src.targetEloAuto === 'boolean' ? src.targetEloAuto : false,
      targetEloManual,
      autoEloBoost: Number.isFinite(Number(src.autoEloBoost)) ? Math.max(0, Math.min(500, Math.round(Number(src.autoEloBoost)))) : 80,
      autoEloBase: src.autoEloBase === 'player' ? 'player' : 'opponent',
      personality: typeof src.personality === 'string' && src.personality ? src.personality : 'Default',
      dynamism: Number.isFinite(Number(src.dynamism)) ? Math.max(0, Math.min(200, Math.round(Number(src.dynamism)))) : 100,
      dynamismAuto: typeof src.dynamismAuto === 'boolean' ? src.dynamismAuto : true,
      kingSafety: Number.isFinite(Number(src.kingSafety)) ? Math.max(0, Math.min(200, Math.round(Number(src.kingSafety)))) : 100,
      kingSafetyAuto: typeof src.kingSafetyAuto === 'boolean' ? src.kingSafetyAuto : true,
      variety: Number.isFinite(Number(src.variety)) ? Math.max(0, Math.min(10, Math.round(Number(src.variety)))) : 0,
      limitStrength: typeof src.limitStrength === 'boolean' ? src.limitStrength : true,
      searchMode,
      searchNodes: Number.isFinite(Number(src.searchNodes)) ? Math.max(100000, Math.min(5000000, Math.round(Number(src.searchNodes)))) : 1000000,
      searchDepth: Number.isFinite(Number(src.searchDepth)) ? Math.max(1, Math.min(30, Math.round(Number(src.searchDepth)))) : 20,
      searchMovetime: Number.isFinite(Number(src.searchMovetime)) ? Math.max(500, Math.min(5000, Math.round(Number(src.searchMovetime)))) : 2000,
      rodentPersonality: rodentKey,
      imprecision: Number.isFinite(Number(src.imprecision)) ? Math.max(0, Math.min(100, Math.round(Number(src.imprecision)))) : 0,
      lc0Personality: lc0Key,
      updatedAt: Number.isFinite(Number(src.updatedAt)) ? Number(src.updatedAt) : 0
    };
  }

  let _cachedSettings = null;
  let _loadPromise = null;
  let _lastSavedTs = 0;

  async function storageGet(key) {
    if (rt && rt.storage && rt.storage.local && typeof rt.storage.local.get === 'function') {
      try {
        const res = await rt.storage.local.get(key);
        return res ? res[key] : undefined;
      } catch {}
    }
    try {
      const s = globalThis.localStorage && globalThis.localStorage.getItem(key);
      return s ? JSON.parse(s) : undefined;
    } catch {}
    return undefined;
  }

  async function storageSet(key, value) {
    if (rt && rt.storage && rt.storage.local && typeof rt.storage.local.set === 'function') {
      try {
        await rt.storage.local.set({ [key]: value });
        return;
      } catch {}
    }
    try {
      if (globalThis.localStorage) globalThis.localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }

  function loadSettings() {
    if (_loadPromise) return _loadPromise;
    _loadPromise = (async () => {
      const raw = await storageGet(STORAGE_KEY);
      const sanitized = sanitizeSettings(raw);
      _cachedSettings = sanitized;
      _lastSavedTs = sanitized.updatedAt || 0;
      return sanitized;
    })();
    return _loadPromise;
  }

  function pickPersistable(state) {
    const out = {};
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      if (k === 'updatedAt') continue;
      if (state && Object.prototype.hasOwnProperty.call(state, k) && state[k] !== undefined) {
        out[k] = state[k];
      } else if (_cachedSettings && _cachedSettings[k] !== undefined) {
        out[k] = _cachedSettings[k];
      } else {
        out[k] = DEFAULT_SETTINGS[k];
      }
    }
    return out;
  }

  let _persistQueue = Promise.resolve();
  function saveSettings(partialOrState) {
    const base = _cachedSettings ? Object.assign({}, _cachedSettings) : Object.assign({}, DEFAULT_SETTINGS);
    const merged = Object.assign({}, base, pickPersistable(partialOrState));
    // Keep per-engine Elo map strictly synced with current engineId
    const nextEloMap = Object.assign({}, getDefaultEloByEngine(), base.eloByEngine || {}, (partialOrState && partialOrState.eloByEngine) || {});
    if (merged.engineId === 'maia3') {
      nextEloMap.maia3 = clampElo('maia3', merged.maiaTargetEloManual);
      merged.maiaTargetEloManual = nextEloMap.maia3;
    } else if (isValidEngineId(merged.engineId)) {
      nextEloMap[merged.engineId] = clampElo(merged.engineId, merged.targetEloManual);
      merged.targetEloManual = nextEloMap[merged.engineId];
    }
    merged.eloByEngine = nextEloMap;
    const sanitized = sanitizeSettings(merged);
    const now = Date.now();
    sanitized.updatedAt = now > _lastSavedTs ? now : _lastSavedTs + 1;
    _lastSavedTs = sanitized.updatedAt;
    _cachedSettings = sanitized;
    _persistQueue = _persistQueue.then(() => storageSet(STORAGE_KEY, sanitized)).catch(() => {});
    return sanitized;
  }

  // Bind a Zustand engine store to chrome.storage.local with strict hydration ordering
  function bindEngineStore(store, onHydrated) {
    let hydrating = true;
    let applyingRemote = false;

    const extractState = (s) => pickPersistable(s);

    const applyToStore = (settings) => {
      applyingRemote = true;
      try {
        store.setState({
          engineId: settings.engineId,
          maiaVariant: settings.maiaVariant,
          maiaTargetEloAuto: settings.maiaTargetEloAuto,
          maiaTargetEloManual: settings.maiaTargetEloManual,
          maiaOppoEloAuto: settings.maiaOppoEloAuto,
          maiaOppoEloManual: settings.maiaOppoEloManual,
          maiaUseBook: settings.maiaUseBook,
          targetEloAuto: settings.targetEloAuto,
          targetEloManual: settings.targetEloManual,
          autoEloBoost: settings.autoEloBoost,
          autoEloBase: settings.autoEloBase,
          personality: settings.personality,
          dynamism: settings.dynamism,
          dynamismAuto: settings.dynamismAuto,
          kingSafety: settings.kingSafety,
          kingSafetyAuto: settings.kingSafetyAuto,
          variety: settings.variety,
          limitStrength: settings.limitStrength,
          searchMode: settings.searchMode,
          searchNodes: settings.searchNodes,
          searchDepth: settings.searchDepth,
          searchMovetime: settings.searchMovetime,
          rodentPersonality: settings.rodentPersonality,
          imprecision: settings.imprecision,
          lc0Personality: settings.lc0Personality,
          capabilities: getCapabilities(settings.engineId)
        });
      } finally {
        applyingRemote = false;
      }
    };

    const ready = loadSettings().then((settings) => {
      applyToStore(settings);
      hydrating = false;
      if (typeof onHydrated === 'function') {
        try { onHydrated(settings); } catch {}
      }
      return settings;
    }).catch(() => {
      hydrating = false;
      const fallback = sanitizeSettings(DEFAULT_SETTINGS);
      applyToStore(fallback);
      if (typeof onHydrated === 'function') {
        try { onHydrated(fallback); } catch {}
      }
      return fallback;
    });

    // Save immediately on every user-initiated state change (with per-engine Elo restore on switch!)
    const PERSIST_KEYS = Object.keys(DEFAULT_SETTINGS).filter((k) => k !== 'updatedAt' && k !== 'eloByEngine');
    store.subscribe((next, prev) => {
      if (hydrating || applyingRemote) return;
      let changed = false;
      for (const k of PERSIST_KEYS) {
        if (next[k] !== prev[k]) { changed = true; break; }
      }
      if (!changed) return;

      const patch = extractState(next);
      // Switching engines: preserve previous engine's manual Elo & restore new engine's saved Elo!
      if (next.engineId !== prev.engineId && isValidEngineId(next.engineId)) {
        const curMap = Object.assign({}, getDefaultEloByEngine(), (_cachedSettings && _cachedSettings.eloByEngine) || {});
        if (isValidEngineId(prev.engineId)) {
          curMap[prev.engineId] = prev.engineId === 'maia3'
            ? clampElo('maia3', prev.maiaTargetEloManual)
            : clampElo(prev.engineId, prev.targetEloManual);
        }
        const restoredElo = clampElo(next.engineId, curMap[next.engineId]);
        patch.eloByEngine = curMap;
        if (next.engineId === 'maia3') {
          patch.maiaTargetEloManual = restoredElo;
          applyingRemote = true;
          try { store.setState({ maiaTargetEloManual: restoredElo, capabilities: getCapabilities('maia3') }); } finally { applyingRemote = false; }
        } else {
          patch.targetEloManual = restoredElo;
          applyingRemote = true;
          try { store.setState({ targetEloManual: restoredElo, capabilities: getCapabilities(next.engineId) }); } finally { applyingRemote = false; }
        }
      }
      saveSettings(patch);
    });

    // Cross-tab / popup sync via chrome.storage.onChanged
    if (rt && rt.storage && rt.storage.onChanged && typeof rt.storage.onChanged.addListener === 'function') {
      rt.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes || !changes[STORAGE_KEY]) return;
        const nv = changes[STORAGE_KEY].newValue;
        if (!nv || typeof nv !== 'object') return;
        const incomingTs = Number(nv.updatedAt) || 0;
        if (incomingTs <= _lastSavedTs) return;
        _lastSavedTs = incomingTs;
        const sanitized = sanitizeSettings(nv);
        _cachedSettings = sanitized;
        if (!hydrating) applyToStore(sanitized);
      });
    }

    return ready;
  }

  // ---- 3. Engine-Specific Strength Calibration & 3-Arrow Consistency ----
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function interpTable(elo, table) {
    if (elo <= table[0][0]) return table[0][1];
    const last = table[table.length - 1];
    if (elo >= last[0]) return last[1];
    for (let i = 0; i < table.length - 1; i++) {
      const [x0, y0] = table[i];
      const [x1, y1] = table[i + 1];
      if (elo >= x0 && elo <= x1) {
        const t = (elo - x0) / (x1 - x0);
        return y0 + (y1 - y0) * t;
      }
    }
    return last[1];
  }

  // Calibrated per-engine search ceilings (depth, nodes, movetime ms)
  // Designed so lower Elo GENUINELY weakens tactical vision across ALL 3 arrows.
  const BUDGET_CURVES = {
    stockfish: {
      depth: [[400, 1], [800, 2], [1100, 3], [1320, 4], [1500, 5], [1800, 6], [2200, 8], [2600, 10], [3000, 12], [3190, 13], [3500, 16]],
      nodes: [[400, 250], [800, 800], [1100, 2000], [1320, 4000], [1500, 8000], [1800, 18000], [2200, 50000], [2600, 130000], [3000, 280000], [3190, 360000], [3500, 500000]]
    },
    'sf-blitz': {
      depth: [[400, 1], [800, 2], [1100, 3], [1320, 4], [1500, 5], [1800, 6], [2200, 7], [2600, 9], [3000, 11], [3500, 13]],
      nodes: [[400, 200], [800, 600], [1100, 1500], [1320, 3000], [1500, 6000], [1800, 14000], [2200, 35000], [2600, 85000], [3000, 160000], [3500, 240000]]
    },
    komodo: {
      depth: [[400, 1], [800, 2], [1200, 3], [1500, 5], [1800, 7], [2200, 8], [2600, 10], [3000, 12], [3500, 15]],
      nodes: [[400, 250], [800, 900], [1200, 2800], [1500, 9000], [1800, 22000], [2200, 60000], [2600, 150000], [3000, 300000], [3500, 450000]]
    },
    torch: {
      depth: [[400, 1], [800, 2], [1200, 3], [1500, 5], [1800, 6], [2200, 8], [2600, 10], [3000, 12], [3500, 16]],
      nodes: [[400, 220], [800, 800], [1200, 2500], [1500, 8500], [1800, 20000], [2200, 55000], [2600, 140000], [3000, 290000], [3500, 480000]]
    },
    'torch-hce': {
      depth: [[400, 1], [800, 2], [1200, 4], [1500, 5], [1800, 7], [2200, 9], [2600, 11], [3200, 14]],
      nodes: [[400, 300], [800, 1200], [1200, 4000], [1500, 11000], [1800, 28000], [2200, 75000], [2600, 180000], [3200, 380000]]
    },
    maia3: {
      depth: [[600, 2], [1000, 3], [1400, 4], [1800, 5], [2200, 7], [2600, 9]],
      nodes: [[600, 500], [1000, 1600], [1400, 4500], [1800, 12000], [2200, 32000], [2600, 80000]]
    },
    rodent: {
      depth: [[800, 2], [1200, 4], [1500, 5], [1800, 7], [2200, 9], [2600, 11], [2800, 13]],
      nodes: [[800, 900], [1200, 3200], [1500, 9500], [1800, 25000], [2200, 70000], [2600, 180000], [2800, 300000]]
    },
    lc0: {
      depth: [[1200, 4], [1800, 7], [2400, 9], [3000, 12], [3500, 14]],
      nodes: [[1200, 3500], [1800, 20000], [2400, 80000], [3000, 240000], [3500, 400000]]
    }
  };

  function getStrengthPlan(engineId, opts) {
    const spec = getEngineSpec(engineId);
    const rawElo = opts.targetElo != null
      ? opts.targetElo
      : (opts.eloSelf != null ? opts.eloSelf : (opts.eloTarget != null ? opts.eloTarget : spec.defaultElo));
    const effectiveElo = clampElo(engineId, rawElo);
    const isLc0Preset = engineId === 'lc0';
    const isMaia = engineId === 'maia3';
    const limitStrength = isMaia ? true : (isLc0Preset ? false : (opts.limitStrength !== false && effectiveElo < spec.unconstrainedElo));
    const curve = BUDGET_CURVES[engineId] || BUDGET_CURVES.stockfish;
    const calDepth = Math.max(1, Math.round(interpTable(effectiveElo, curve.depth)));
    const calNodes = Math.max(200, Math.round(interpTable(effectiveElo, curve.nodes)));

    // Compute exact search command — honoring user's search mode, CAPPED by calibrated budget when limitStrength is active
    const s = opts.search || {};
    let goCmd;
    if (engineId === 'sf-blitz' && !limitStrength) {
      goCmd = 'go movetime 350';
    } else if (limitStrength) {
      if (s.mode === 'depth' && s.depth > 0) {
        goCmd = 'go depth ' + Math.max(1, Math.min(calDepth, Math.round(s.depth)));
      } else if (s.mode === 'nodes' && s.nodes > 0) {
        goCmd = 'go nodes ' + Math.max(200, Math.min(calNodes, Math.round(s.nodes)));
      } else if (s.mode === 'movetime' && s.movetime > 0) {
        const capMs = Math.max(100, Math.min(2000, Math.round(calNodes / 120)));
        goCmd = 'go movetime ' + Math.min(capMs, Math.round(s.movetime));
      } else {
        goCmd = 'go nodes ' + calNodes;
      }
    } else {
      if (s.mode === 'depth' && s.depth > 0) goCmd = 'go depth ' + Math.max(1, Math.min(16, Math.round(s.depth)));
      else if (s.mode === 'nodes' && s.nodes > 0) goCmd = 'go nodes ' + Math.max(1000, Math.min(500000, Math.round(s.nodes)));
      else if (s.mode === 'movetime' && s.movetime > 0) goCmd = 'go movetime ' + Math.max(100, Math.min(5000, Math.round(s.movetime)));
      else goCmd = 'go movetime 900';
    }

    // Skill / noise parameters for multi-PV strength-calibrated selection across ALL 3 arrows
    const sfSkillLevel = limitStrength
      ? Math.max(0, Math.min(19, Math.round(((effectiveElo - 400) / (3190 - 400)) * 19)))
      : 20;

    return {
      spec,
      effectiveElo,
      limitStrength,
      calDepth,
      calNodes,
      goCmd,
      sfSkillLevel
    };
  }

  function scoreValue(c) {
    return (c.mateScore !== null && c.mateScore !== undefined)
      ? (c.mateScore > 0 ? 10000 - Math.min(999, Math.abs(c.mateScore)) : -10000 + Math.min(999, Math.abs(c.mateScore)))
      : (Number(c.evaluation) || 0);
  }

  function cpToWinRate(cp, mate) {
    if (mate !== null && mate !== undefined) return mate > 0 ? 100 : 0;
    const clamped = Math.max(-2000, Math.min(2000, Number(cp) || 0));
    return Math.max(0, Math.min(100, Math.round(50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1))));
  }

  // Selects and ranks ALL requestedMpv (e.g. 3) arrows consistently at the selected engine's Elo!
  // Prevents full-strength MultiPV 1/2/3 leak from Stockfish UCI_Elo or uncapped Torch.
  function selectStrengthCalibratedArrows(candidates, requestedMpv, engineId, plan, opts, nativeBestMove) {
    if (!candidates || candidates.length === 0) return [];
    // Deduplicate strictly by UCI move string
    const seen = new Set();
    const pool = [];
    for (const c of candidates) {
      if (!c || !c.move || c.move.length < 4 || seen.has(c.move)) continue;
      seen.add(c.move);
      pool.push(c);
    }
    pool.sort((a, b) => scoreValue(b) - scoreValue(a));

    if (!plan.limitStrength || pool.length <= 1) {
      return pool.slice(0, requestedMpv).map((c, i) => Object.assign({}, c, { multipv: i + 1 }));
    }

    const seedStr = [
      opts.fen || '',
      engineId,
      plan.effectiveElo,
      opts.personality || '',
      opts.imprecision || 0,
      opts.network || '',
      opts.variant || ''
    ].join('|');
    const rng = makeRng(hashSeed(seedStr));
    const topScore = scoreValue(pool[0]);
    const worstScore = scoreValue(pool[pool.length - 1]);

    let ranked;
    if (engineId === 'stockfish' || engineId === 'sf-blitz') {
      // Stockfish's own Heinz van Saanen Skill::pick_best formula extended to ALL N arrows
      const delta = Math.min(Math.max(0, topScore - worstScore), 100);
      const weakness = Math.max(2, 120 - 2 * plan.sfSkillLevel);
      const maxPushWindow = Math.max(40, (3200 - plan.effectiveElo) * 0.22);
      ranked = pool.map((c) => {
        const sc = scoreValue(c);
        const rawGap = Math.max(0, topScore - sc);
        const bonus = Math.floor((weakness * Math.min(rawGap, maxPushWindow) + delta * Math.floor(rng() * weakness)) / 128);
        let effScore = sc + bonus;
        // Honor Stockfish's native bestmove choice at rank 1 when UCI_Elo/Skill Level picked it
        if (nativeBestMove && c.move === nativeBestMove && rawGap <= Math.max(120, maxPushWindow * 1.5)) {
          effScore = topScore + 1000;
        }
        return { c, effScore, sc };
      });
      ranked.sort((a, b) => b.effScore - a.effScore || b.sc - a.sc);
    } else if (engineId === 'maia3') {
      // Dedicated Maia-style humanization: Elo-conditioned Boltzmann/softmax weighting across pool
      // Respects opponent Elo slight risk adjustment + blitz/rapid horizon factor
      const oppElo = clampElo('maia3', opts.eloOppo != null ? opts.eloOppo : plan.effectiveElo);
      const variantMult = opts.variant === 'rapid' ? 0.85 : 1.05;
      const gapAdj = Math.max(-15, Math.min(15, (plan.effectiveElo - oppElo) * -0.02));
      const temp = Math.max(14, ((2650 - plan.effectiveElo) * 0.16 + gapAdj) * variantMult);
      // Gumbel-max trick samples N distinct items without replacement from exact softmax distribution
      ranked = pool.map((c) => {
        const sc = scoreValue(c);
        const u = Math.max(1e-6, Math.min(1 - 1e-6, rng()));
        const gumbel = -Math.log(-Math.log(u));
        return { c, effScore: (sc - topScore) / temp + gumbel, sc };
      });
      ranked.sort((a, b) => b.effScore - a.effScore || b.sc - a.sc);
    } else {
      // Torch / Komodo / Classical HCE / Rodent IV calibrated score-noise selection across ALL arrows
      const maxElo = plan.spec.unconstrainedElo || 3350;
      const impBonus = engineId === 'rodent' ? (Number(opts.imprecision) || 0) * 1.8 : 0;
      const spread = Math.max(0, (maxElo - plan.effectiveElo) * (engineId === 'torch-hce' ? 0.085 : 0.075) + impBonus);
      ranked = pool.map((c) => {
        const sc = scoreValue(c);
        // Box-Muller approximate normal noise scaled to engine-specific Elo spread
        const n = (rng() + rng() + rng() - 1.5) * 1.15;
        return { c, effScore: sc + n * spread, sc };
      });
      ranked.sort((a, b) => b.effScore - a.effScore || b.sc - a.sc);
    }

    return ranked.slice(0, requestedMpv).map((item, idx) => Object.assign({}, item.c, { multipv: idx + 1 }));
  }

  // ---- 4. Extension Asset Loading ----
  function getAssetUrl(path) {
    if (rt && rt.runtime && typeof rt.runtime.getURL === 'function') return rt.runtime.getURL(path);
    try { return new URL(path, globalThis.location.href).href; } catch {}
    return path;
  }

  async function readExtensionText(path) {
    if (rt && rt.runtime && typeof rt.runtime.sendMessage === 'function') {
      try {
        const res = await new Promise((resolve, reject) => {
          let settled = false;
          const timer = setTimeout(() => { if (!settled) { settled = true; reject(new Error('timeout')); } }, 8000);
          try {
            const p = rt.runtime.sendMessage({ type: 'fetchExtensionFile', path });
            if (p && typeof p.then === 'function') {
              p.then((r) => { if (!settled) { settled = true; clearTimeout(timer); resolve(r); } })
               .catch((e) => { if (!settled) { settled = true; clearTimeout(timer); reject(e); } });
            } else { if (!settled) { settled = true; clearTimeout(timer); resolve(null); } }
          } catch (e) { if (!settled) { settled = true; clearTimeout(timer); reject(e); } }
        });
        if (res && res.text) return res.text;
      } catch {}
    }
    const resp = await fetch(getAssetUrl(path));
    if (!resp.ok) throw new Error('Failed to load ' + path + ': ' + resp.status);
    return await resp.text();
  }

  // ---- 5. Openings Database (3,865 verified Lichess CC0 ECO openings) ----
  let _openingsPromise = null;
  let _openingsList = null;
  let _prefixIndex = null;
  const DEFAULT_ECOS = ['C50', 'B20', 'C60', 'A48', 'C00', 'B10', 'D06', 'C25', 'C45', 'C30', 'B01', 'C42', 'A40', 'A10', 'E60', 'E20', 'D10', 'D80', 'A04', 'B07'];

  async function loadOpenings() {
    if (_openingsList) return _openingsList;
    if (_openingsPromise) return _openingsPromise;
    _openingsPromise = (async () => {
      try {
        const txt = await readExtensionText('/openings/eco.json');
        const raw = JSON.parse(txt);
        const list = raw.map((item) => ({ eco: item.e, name: item.n, pgn: item.p, uci: item.u }));
        const idx = new Map();
        for (const o of list) {
          const moves = o.uci.split(' ');
          for (let i = 0; i < moves.length; i++) {
            const key = i === 0 ? '' : moves.slice(0, i).join(' ');
            let bucket = idx.get(key);
            if (!bucket) { bucket = new Map(); idx.set(key, bucket); }
            const nextMove = moves[i];
            const prev = bucket.get(nextMove);
            if (prev) prev.count += 1;
            else bucket.set(nextMove, { uci: nextMove, name: o.name, eco: o.eco, count: 1 });
          }
        }
        _openingsList = list;
        _prefixIndex = idx;
        return list;
      } catch {
        _openingsPromise = null;
        return [];
      }
    })();
    return _openingsPromise;
  }

  async function getDefaultOpenings(ecoFilter) {
    const list = await loadOpenings();
    const want = Array.isArray(ecoFilter) && ecoFilter.length > 0 ? ecoFilter : DEFAULT_ECOS;
    const seen = new Set();
    const out = [];
    for (const eco of want) {
      const hit = list.find((o) => o.eco === eco && !seen.has(o.eco));
      if (hit) { seen.add(hit.eco); out.push(hit); }
    }
    return out.length > 0 ? out : list.slice(0, 20);
  }

  async function searchOpenings(query, limit) {
    const list = await loadOpenings();
    const max = Math.max(1, Number(limit) || 40);
    const q = String(query || '').trim().toLowerCase();
    if (!q) return list.slice(0, max);
    const startsEco = [];
    const startsName = [];
    const contains = [];
    for (const o of list) {
      const el = o.eco.toLowerCase();
      const nl = o.name.toLowerCase();
      const pl = o.pgn.toLowerCase();
      if (el === q || el.startsWith(q)) startsEco.push(o);
      else if (nl.startsWith(q)) startsName.push(o);
      else if (nl.includes(q) || pl.includes(q)) contains.push(o);
      if (startsEco.length + startsName.length >= max) break;
    }
    return startsEco.concat(startsName, contains).slice(0, max);
  }

  async function lookupGameMoves(moves) {
    await loadOpenings();
    if (!_prefixIndex || !Array.isArray(moves)) return { inBook: false, nextMoves: [] };
    const bucket = _prefixIndex.get(moves.join(' '));
    if (!bucket || bucket.size === 0) return { inBook: false, nextMoves: [] };
    const nextMoves = Array.from(bucket.values()).sort((a, b) => b.count - a.count).slice(0, 6);
    return { inBook: nextMoves.length > 0, nextMoves };
  }

  // ---- 6. Local Move Explainer ----
  function explainMoveLocal(payload) {
    const p = payload || {};
    const san = p.san || p.move || 'This move';
    const cls = String(p.classification || '').toLowerCase();
    const best = p.bestMoveSan || p.bestMove || '';
    const cpLoss = typeof p.cpLoss === 'number' ? Math.round(p.cpLoss) : null;
    const evalCp = typeof p.evaluation === 'number' ? Math.round(p.evaluation) : null;
    const evalText = evalCp === null ? '' : (evalCp >= 0 ? '+' : '') + (evalCp / 100).toFixed(2);
    const parts = [];
    if (cls === 'brilliant') parts.push(san + ' is a brilliant tactical resource that creates decisive pressure.');
    else if (cls === 'great') parts.push(san + ' is a strong, accurate move that maintains or grabs the initiative.');
    else if (cls === 'best') parts.push(san + ' is the top engine choice in this position.');
    else if (cls === 'book') parts.push(san + ' follows established opening theory.');
    else if (cls === 'excellent') parts.push(san + ' is an excellent continuation close to the optimal line.');
    else if (cls === 'good') parts.push(san + ' is a solid, playable move.');
    else if (cls === 'inaccuracy') parts.push(san + ' is a slight inaccuracy' + (cpLoss ? ' (~' + (cpLoss / 100).toFixed(2) + ' pawns lost).' : '.'));
    else if (cls === 'mistake') parts.push(san + ' is a mistake giving counterplay' + (cpLoss ? ' (~' + (cpLoss / 100).toFixed(2) + ' pawns lost).' : '.'));
    else if (cls === 'blunder') parts.push(san + ' is a serious blunder' + (cpLoss ? ' (~' + (cpLoss / 100).toFixed(2) + ' pawns lost).' : '.'));
    else if (cls === 'miss') parts.push(san + ' misses a stronger tactical opportunity.');
    else parts.push(san + ' was evaluated locally in WebAssembly.');
    if (best && best !== san && (cls === 'inaccuracy' || cls === 'mistake' || cls === 'blunder' || cls === 'miss')) {
      parts.push('Better was ' + best + '.');
    }
    if (evalText) parts.push('Position evaluation: ' + evalText + '.');
    return { explanation: parts.join(' '), dailyUsage: 0, dailyLimit: 9999, isPremium: true };
  }

  // ---- 7. Local WASM Engine Runner ----
  const _workerSourceCache = {};
  async function fetchWorkerScript(backend) {
    if (_workerSourceCache[backend]) return _workerSourceCache[backend];
    const jsPath = backend === 'stockfish'
      ? '/engine/stockfish-19-lite-single.js'
      : '/engine/explanation-engine.js';
    const src = await readExtensionText(jsPath);
    _workerSourceCache[backend] = src;
    return src;
  }

  async function createLocalEngine(engineId, formatFn) {
    const spec = getEngineSpec(engineId);
    let backend = spec.backend;
    const eng = {
      id: spec.id,
      backend,
      _ready: false,
      _worker: null,
      _blobUrl: null,
      _active: null,
      _seq: 0,
      _lastPlan: null,
      get ready() { return this._ready && !!this._worker; },
      getCapabilities() { return getCapabilities(this.id); },
      getLastStrengthPlan() { return this._lastPlan; },
      _send(cmd) { try { if (this._worker) this._worker.postMessage(cmd); } catch {} },
      _waitFor(token, ms) {
        return new Promise((resolve, reject) => {
          if (!this._worker) return reject(new Error('no worker'));
          let done = false;
          const timer = setTimeout(() => {
            if (!done) {
              done = true;
              try { this._worker && this._worker.removeEventListener('message', onMsg); } catch {}
              reject(new Error('wait ' + token + ' timeout'));
            }
          }, ms);
          const onMsg = (ev) => {
            if (done) return;
            const line = typeof ev.data === 'string' ? ev.data : '';
            if (line.includes(token)) {
              done = true;
              clearTimeout(timer);
              try { this._worker && this._worker.removeEventListener('message', onMsg); } catch {}
              resolve(line);
            }
          };
          this._worker.addEventListener('message', onMsg);
        });
      },
      async _bootBackend(b) {
        this.backend = b;
        const jsSrc = await fetchWorkerScript(b);
        const wasmPath = b === 'stockfish'
          ? '/engine/stockfish-19-lite-single.wasm'
          : '/engine/explanation-engine.wasm';
        const blobUrl = URL.createObjectURL(new Blob([jsSrc], { type: 'application/javascript' }));
        const worker = new Worker(blobUrl + '#' + encodeURIComponent(getAssetUrl(wasmPath)));
        this._blobUrl = blobUrl;
        this._worker = worker;
        this._send('uci');
        await this._waitFor('uciok', 30000);
        this._send('setoption name Hash value 32');
        if (b === 'stockfish') {
          this._send('setoption name UCI_ShowWDL value true');
        } else {
          this._send('setoption name SilenceUCI value false');
        }
        this._send('isready');
        await this._waitFor('readyok', 30000);
        this._ready = true;
      },
      async init() {
        try {
          await this._bootBackend(backend);
        } catch (err) {
          this.destroy();
          const alt = backend === 'stockfish' ? 'torch' : 'stockfish';
          await this._bootBackend(alt);
        }
      },
      async search(opts) {
        if (!this.ready) throw new Error('Local engine not ready');
        await this.cancel();
        const mySeq = ++this._seq;
        const fen = opts.fen;
        const requestedMpv = Math.max(1, Math.min(5, Number(opts.multiPv) || 3));
        const plan = getStrengthPlan(this.id, opts);
        this._lastPlan = plan;

        // When strength-limited, fetch a wider candidate pool so ALL 3 arrows
        // come from calibrated strength selection instead of leaking top-3 GM lines!
        const poolMpv = plan.limitStrength
          ? Math.max(requestedMpv, Math.min(12, Math.max(6, requestedMpv * 3)))
          : requestedMpv;

        // Apply engine-specific UCI options (NO Stockfish UCI_Elo applied to Maia 3 or Torch!)
        const appliedOptions = [];
        if (this.backend === 'stockfish') {
          if (this.id === 'maia3') {
            // Maia 3 uses its own softmax humanization + shallow horizon, NOT Stockfish UCI_Elo!
            this._send('setoption name UCI_LimitStrength value false');
            this._send('setoption name Skill Level value 20');
            appliedOptions.push('mode=maia-softmax-no-uci-elo');
          } else if (plan.limitStrength && plan.effectiveElo >= 1320 && plan.effectiveElo <= 3190) {
            this._send('setoption name UCI_LimitStrength value true');
            this._send('setoption name UCI_Elo value ' + Math.round(plan.effectiveElo));
            appliedOptions.push('UCI_LimitStrength=true', 'UCI_Elo=' + Math.round(plan.effectiveElo));
          } else if (plan.limitStrength && plan.effectiveElo < 1320) {
            this._send('setoption name UCI_LimitStrength value false');
            this._send('setoption name Skill Level value ' + plan.sfSkillLevel);
            appliedOptions.push('UCI_LimitStrength=false', 'SkillLevel=' + plan.sfSkillLevel);
          } else {
            this._send('setoption name UCI_LimitStrength value false');
            this._send('setoption name Skill Level value 20');
            appliedOptions.push('UCI_LimitStrength=false', 'SkillLevel=20');
          }
        } else {
          // Explanation Engine (Torch NNUE / Classical HCE / Komodo compat / Rodent / Lc0 presets)
          let contempt = 0;
          let useHce = this.id === 'torch-hce';
          let fuzz = 0;
          if (this.id === 'rodent') {
            const pKey = String(opts.personality || 'default').toLowerCase();
            const prof = RODENT_PROFILES[pKey] || RODENT_PROFILES.default;
            contempt = prof.contempt;
            useHce = prof.hce;
            const eloWeakness = plan.limitStrength ? Math.max(0, (2800 - plan.effectiveElo) * 0.25) : 0;
            fuzz = Math.min(2000, prof.fuzz * 4 + (Number(opts.imprecision) || 0) * 10 + eloWeakness);
          } else if (this.id === 'lc0') {
            const np = String(opts.network || opts.personality || 'default').toLowerCase();
            const found = LC0_PERSONALITIES.find((p) => p.id === np) || LC0_PERSONALITIES[0];
            contempt = found.contempt;
            useHce = found.hce;
          } else if (this.id === 'komodo') {
            // Distinct Komodo-style profile: mild positive contempt by default
            const pers = String(opts.personality || '').toLowerCase();
            contempt = pers === 'aggressive' ? 50 : (pers === 'defensive' ? -45 : (pers === 'positional' ? -20 : 20));
            if (opts.dynamism != null) contempt = Math.max(-128, Math.min(128, Math.round((Number(opts.dynamism) - 100) * 0.7)));
            fuzz = plan.limitStrength ? Math.max(0, Math.round((3350 - plan.effectiveElo) * 0.35)) : 0;
          } else {
            // torch / torch-hce
            const pers = String(opts.personality || '').toLowerCase();
            contempt = pers === 'aggressive' ? 55 : (pers === 'defensive' ? -55 : (pers === 'positional' ? -30 : 0));
            if (opts.dynamism != null) contempt = Math.max(-128, Math.min(128, Math.round((Number(opts.dynamism) - 100) * 0.8)));
            fuzz = plan.limitStrength ? Math.max(0, Math.round((plan.spec.unconstrainedElo - plan.effectiveElo) * 0.4)) : 0;
          }
          this._send('setoption name UseHCE value ' + (useHce ? 'true' : 'false'));
          this._send('setoption name UseSoftNodes value ' + (plan.limitStrength ? 'true' : 'false'));
          this._send('setoption name Contempt value ' + Math.max(-128, Math.min(128, Math.round(contempt))));
          this._send('setoption name NodeFudging value ' + Math.max(0, Math.min(10000, Math.round(fuzz))));
          appliedOptions.push('UseHCE=' + useHce, 'UseSoftNodes=' + plan.limitStrength, 'Contempt=' + Math.round(contempt), 'NodeFudging=' + Math.round(fuzz));
        }
        appliedOptions.push('MultiPV=' + poolMpv, 'go=' + plan.goCmd);
        this._send('setoption name MultiPV value ' + poolMpv);

        return new Promise((resolve) => {
          const linesMap = new Map();
          let done = false;

          const finish = (bestMove) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            try { this._worker && this._worker.removeEventListener('message', onMsg); } catch {}
            if (this._active && this._active.seq === mySeq) this._active = null;

            const keys = Array.from(linesMap.keys()).sort((a, b) => a - b);
            let candidates = [];
            for (const k of keys) {
              const e = linesMap.get(k);
              if (!e || !e.move) continue;
              const wr = e.wdl ? Math.round((e.wdl[0] + e.wdl[1] * 0.5) / 10) : cpToWinRate(e.cp, e.mate);
              const dr = e.wdl ? Math.round(e.wdl[1] / 10) : 0;
              const lr = Math.max(0, 100 - wr);
              candidates.push({
                multipv: k,
                move: e.move,
                evaluation: e.cp,
                depth: e.depth,
                winRate: wr,
                drawRate: dr,
                lossRate: lr,
                mateScore: e.mate,
                pv: e.pv
              });
            }
            if (candidates.length === 0 && bestMove && bestMove !== '(none)' && bestMove.length >= 4) {
              candidates.push({
                multipv: 1,
                move: bestMove,
                evaluation: 0,
                depth: 1,
                winRate: 50,
                drawRate: 0,
                lossRate: 50,
                mateScore: null,
                pv: [bestMove]
              });
            }

            let selected = selectStrengthCalibratedArrows(candidates, requestedMpv, this.id, plan, opts, bestMove);
            let formatted = typeof formatFn === 'function' ? formatFn(selected, fen) : selected;
            // Strictly guarantee legal moves only (chess.js formatFn returns labels/moves)
            if (Array.isArray(formatted)) {
              formatted = formatted.filter((m) => m && typeof m.move === 'string' && m.move.length >= 4).map((m, i) => {
                return Object.assign({}, m, { multipv: i + 1, _meta: { engineId: this.id, backend: this.backend, elo: plan.effectiveElo, limitStrength: plan.limitStrength, appliedOptions } });
              });
            }
            resolve(formatted);
          };

          const onMsg = (ev) => {
            if (done) return;
            const line = typeof ev.data === 'string' ? ev.data.trim() : '';
            if (line.startsWith('info ') && line.includes(' pv ')) {
              const mm = line.match(/\bmultipv\s+(\d+)/);
              const k = mm ? parseInt(mm[1], 10) : 1;
              const dm = line.match(/\bdepth\s+(\d+)/);
              const d = dm ? parseInt(dm[1], 10) : 0;
              const cm = line.match(/\bscore\s+cp\s+(-?\d+)/);
              const mt = line.match(/\bscore\s+mate\s+(-?\d+)/);
              const wm = line.match(/\bwdl\s+(\d+)\s+(\d+)\s+(\d+)/);
              const pi = line.indexOf(' pv ');
              const pvs = pi >= 0 ? line.slice(pi + 4).trim().split(/\s+/) : [];
              if (pvs.length > 0 && pvs[0].length >= 4) {
                const prev = linesMap.get(k) || {};
                linesMap.set(k, {
                  move: pvs[0],
                  pv: pvs,
                  depth: d || prev.depth || 0,
                  cp: cm ? parseInt(cm[1], 10) : (mt ? 0 : (prev.cp != null ? prev.cp : 0)),
                  mate: mt ? parseInt(mt[1], 10) : (cm ? null : (prev.mate != null ? prev.mate : null)),
                  wdl: wm ? [parseInt(wm[1], 10), parseInt(wm[2], 10), parseInt(wm[3], 10)] : prev.wdl
                });
              }
            } else if (line.startsWith('bestmove ')) {
              const bm = line.split(/\s+/)[1] || '';
              finish(bm);
            }
          };

          const timer = setTimeout(() => {
            this._send('stop');
            setTimeout(() => finish(''), 250);
          }, 12000);

          this._active = {
            seq: mySeq,
            abort: () => {
              if (done) return;
              done = true;
              clearTimeout(timer);
              try { this._worker && this._worker.removeEventListener('message', onMsg); } catch {}
              this._send('stop');
              resolve([]);
            }
          };

          this._worker.addEventListener('message', onMsg);
          this._send('position fen ' + fen);
          this._send(plan.goCmd);
        });
      },
      async cancel() {
        if (this._active) {
          const act = this._active;
          this._active = null;
          try { act.abort(); } catch {}
        }
      },
      destroy() {
        this._ready = false;
        this.cancel();
        try { if (this._worker) this._worker.terminate(); } catch {}
        this._worker = null;
        if (this._blobUrl) {
          try { URL.revokeObjectURL(this._blobUrl); } catch {}
          this._blobUrl = null;
        }
      }
    };
    await eng.init();
    return eng;
  }

  // ---- 8. First-load Revival Welcome Popup ----
  function showWelcomePopup() {
    try {
      if (document.getElementById('chessr-revival-welcome')) return;
      const overlay = document.createElement('div');
      overlay.id = 'chessr-revival-welcome';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,0.68);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;';
      const card = document.createElement('div');
      card.style.cssText = 'width:340px;max-width:92vw;background:#0f1117;border:1px solid rgba(59,130,246,0.38);border-radius:14px;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,0.65);color:#e4e4e7;text-align:center;';
      card.innerHTML =
        '<div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#60a5fa;margin-bottom:6px;">Revived By Sutanu</div>' +
        '<div style="font-size:18px;font-weight:700;color:#fff;margin-bottom:8px;">Chessr Revival (Offline)</div>' +
        '<p style="font-size:12.5px;line-height:1.5;color:#a1a1aa;margin:0 0 16px;">This is a revival of the discontinued Chessr extension — rebuilt to work 100% offline with local Stockfish 19 &amp; Torch WASM, 3,865 ECO openings, persistent engine settings, and no login required.</p>' +
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
        '<a href="' + DISCORD_URL + '" target="_blank" rel="noopener noreferrer" style="display:block;padding:10px 14px;border-radius:9px;background:#5865F2;color:#fff;font-size:13px;font-weight:600;text-decoration:none;">Join Discord Community</a>' +
        '<button id="chessr-revival-welcome-ok" style="padding:9px 14px;border-radius:9px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.12);color:#e4e4e7;font-size:13px;font-weight:600;cursor:pointer;">Continue to Chessr</button>' +
        '</div>';
      overlay.appendChild(card);
      const mount = () => {
        if (!document.body) { setTimeout(mount, 150); return; }
        document.body.appendChild(overlay);
      };
      mount();
      const close = () => {
        overlay.remove();
        storageSet(WELCOME_KEY, true);
      };
      card.querySelector('#chessr-revival-welcome-ok').addEventListener('click', close);
      overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    } catch {}
  }

  try {
    if (typeof document !== 'undefined') {
      storageGet(WELCOME_KEY).then((seen) => {
        if (!seen) showWelcomePopup();
      }).catch(() => {});
    }
  } catch {}

  globalThis.__chessrLocal = {
    version: 2,
    DISCORD_URL,
    DEFAULT_ENGINE_ID,
    STORAGE_KEY,
    ENGINE_META,
    LC0_PERSONALITIES,
    RODENT_PROFILES,
    isValidEngineId,
    getEngineSpec,
    clampElo,
    getEloBounds,
    getDefaultEloByEngine,
    getCatalog,
    getCapabilities,
    getShortLabel,
    getStrengthPlan,
    loadSettings,
    saveSettings,
    bindEngineStore,
    createLocalEngine,
    loadOpenings,
    getDefaultOpenings,
    searchOpenings,
    lookupGameMoves,
    explainMoveLocal
  };
})();
