'use strict';

/**
 * Shared defaults, presets, and config sanitizer for agy-rhine-theme.
 * Works in both Node.js (main-hook / scripts) and browser (renderer / preview).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.__AGY_RHINE_DEFAULTS__ = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const ACCENTS = Object.freeze({
    rhine:   { name: '莱茵橙', light: '#e46f24', dark: '#f0893e' },
    life:    { name: '生命绿', light: '#5f9420', dark: '#7fb23a' },
    ocean:   { name: '深海蓝', light: '#2f6bd8', dark: '#5a8ef0' },
    crimson: { name: '绯红',   light: '#d63a4f', dark: '#e8606f' },
  });

  const DEFAULTS = Object.freeze({
    // Startup splash
    splashEnabled: true,
    splashStyle: 'access',        // 'access' (交互授权六幕) | 'rhine' (莱茵终端4.5s)
    splashWhen: 'launch',         // 'launch' | 'daily' | 'always'
    splashTheme: 'auto',          // 'auto' | 'light' | 'dark'
    allowSkip: true,
    requireInteraction: true,
    speed: 1,

    // Liquid glass (access style)
    glass: true,
    glassOpacity: 0.78,
    glassBlur: 22,
    glassSaturate: 155,
    glassBackdropBlur: 24,

    // Audio & voice (access style)
    sound: true,
    soundVolume: 0.55,
    sfxSource: 'audio',           // 'audio' | 'synth'
    voice: true,
    voiceSource: 'asset',         // 'asset' | 'tts'
    finaleVoice: 'welcome',       // 'welcome' (真声 Welcome) | 'silent' (静音仅和声钟) | 'tts' (TTS 念 Welcome to Antigravity)
    voiceLang: 'en',              // 'en' | 'zh' | 'both'
    voiceRate: 0.88,
    voicePitch: 0.85,
    voiceVolume: 0.9,
    voiceCue: true,
    voiceLead: 220,

    // Identity & branding (access style)
    identity: 'RHINE LAB',
    identityId: '0001',
    accessLevel: '3',
    brand1: 'ANTIGRAVITY',
    brand2: 'SYNTHESIZE INTELLIGENCE',
    brand3a: 'RHINE',
    brand3b: 'OS',
    orgZh: '反重力终端',
    orgEn: 'ANTIGRAVITY',
    orgSub: 'RHINE LAB EDITION',
    welcomeBox: 'ANTIGRAVITY',
    footer: 'POWERED BY GEMINI',

    // Rhine terminal splash style
    rhineTitle: 'ANTIGRAVITY',
    rhineSubtitle: 'RHINE LAB STYLE · AGENTIC INTELLIGENCE DIVISION',
    rhineCode: 'RL-AGY/0.1',
    rhineExit: 'random',          // 'random' | 'doors' | 'decode' | 'glitch' | 'iris'
    rhineDuration: 4500,

    // Interface theme (minimal, token-first)
    uiTheme: true,
    accent: 'rhine',              // 'rhine' | 'life' | 'ocean' | 'crimson' | 'custom'
    accentColor: '#e46f24',
    base: 'warm',                 // 'warm' | 'neutral' | 'official'
    uiDetails: true,              // top accent hairline, subtle dot-grid backdrop, chamfered feel
    chatBackground: 'grid',       // 'grid' | 'diagonal' | 'horizon' | 'plain' | 'random' | 'off'

    // Resume / tray-restore effects
    resumeEffect: 'rhine',        // 'rhine' (莱茵终端开屏) | 'random' | 'scan' | 'iris' | 'glitch' | 'off'
    resumeTrigger: 'hidden',      // 'hidden' | 'away' | 'always'

    // Corner quick-panel badge (Alt+Shift+R always works even if hidden)
    showBadge: true,

    // Glitch colors (access style)
    glitchA: '#ff3b30',
    glitchB: '#2971b8',
  });

  const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

  function clampNum(v, lo, hi, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
  }

  function pickEnum(v, allowed, fallback) {
    return allowed.includes(v) ? v : fallback;
  }

  function cleanStr(v, maxLen, fallback) {
    if (typeof v !== 'string') return fallback;
    const s = v.trim();
    return s ? s.slice(0, maxLen) : fallback;
  }

  function normalizeConfig(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = Object.assign({}, DEFAULTS);

    out.splashEnabled = src.splashEnabled !== undefined ? Boolean(src.splashEnabled) : DEFAULTS.splashEnabled;
    out.splashStyle = pickEnum(src.splashStyle, ['access', 'rhine'], DEFAULTS.splashStyle);
    out.splashWhen = pickEnum(src.splashWhen, ['launch', 'daily', 'always'], DEFAULTS.splashWhen);
    out.splashTheme = pickEnum(src.splashTheme, ['auto', 'light', 'dark'], DEFAULTS.splashTheme);
    out.allowSkip = src.allowSkip !== undefined ? Boolean(src.allowSkip) : DEFAULTS.allowSkip;
    out.requireInteraction = src.requireInteraction !== undefined ? Boolean(src.requireInteraction) : DEFAULTS.requireInteraction;
    out.speed = clampNum(src.speed, 0.35, 3, DEFAULTS.speed);

    out.glass = src.glass !== undefined ? Boolean(src.glass) : DEFAULTS.glass;
    out.glassOpacity = clampNum(src.glassOpacity, 0.15, 0.95, DEFAULTS.glassOpacity);
    out.glassBlur = clampNum(src.glassBlur, 0, 60, DEFAULTS.glassBlur);
    out.glassSaturate = clampNum(src.glassSaturate, 100, 200, DEFAULTS.glassSaturate);
    out.glassBackdropBlur = clampNum(src.glassBackdropBlur, 0, 60, DEFAULTS.glassBackdropBlur);

    out.sound = src.sound !== undefined ? Boolean(src.sound) : DEFAULTS.sound;
    out.soundVolume = clampNum(src.soundVolume, 0, 1, DEFAULTS.soundVolume);
    out.sfxSource = pickEnum(src.sfxSource, ['audio', 'synth'], DEFAULTS.sfxSource);
    out.voice = src.voice !== undefined ? Boolean(src.voice) : DEFAULTS.voice;
    out.voiceSource = pickEnum(src.voiceSource, ['asset', 'tts'], DEFAULTS.voiceSource);
    out.finaleVoice = pickEnum(src.finaleVoice, ['welcome', 'silent', 'tts'], DEFAULTS.finaleVoice);
    out.voiceLang = pickEnum(src.voiceLang, ['en', 'zh', 'both'], DEFAULTS.voiceLang);
    out.voiceRate = clampNum(src.voiceRate, 0.5, 2, DEFAULTS.voiceRate);
    out.voicePitch = clampNum(src.voicePitch, 0, 2, DEFAULTS.voicePitch);
    out.voiceVolume = clampNum(src.voiceVolume, 0, 1, DEFAULTS.voiceVolume);
    out.voiceCue = src.voiceCue !== undefined ? Boolean(src.voiceCue) : DEFAULTS.voiceCue;
    out.voiceLead = clampNum(src.voiceLead, 0, 1200, DEFAULTS.voiceLead);

    out.identity = cleanStr(src.identity, 48, DEFAULTS.identity);
    out.identityId = cleanStr(src.identityId, 16, DEFAULTS.identityId);
    out.accessLevel = cleanStr(src.accessLevel, 16, DEFAULTS.accessLevel);
    out.brand1 = cleanStr(src.brand1, 40, DEFAULTS.brand1);
    out.brand2 = cleanStr(src.brand2, 60, DEFAULTS.brand2);
    out.brand3a = cleanStr(src.brand3a, 24, DEFAULTS.brand3a);
    out.brand3b = cleanStr(src.brand3b, 16, DEFAULTS.brand3b);
    out.orgZh = cleanStr(src.orgZh, 24, DEFAULTS.orgZh);
    out.orgEn = cleanStr(src.orgEn, 32, DEFAULTS.orgEn);
    out.orgSub = cleanStr(src.orgSub, 48, DEFAULTS.orgSub);
    out.welcomeBox = cleanStr(src.welcomeBox, 40, DEFAULTS.welcomeBox);
    out.footer = cleanStr(src.footer, 48, DEFAULTS.footer);

    out.rhineTitle = cleanStr(src.rhineTitle, 48, DEFAULTS.rhineTitle);
    out.rhineSubtitle = cleanStr(src.rhineSubtitle, 80, DEFAULTS.rhineSubtitle);
    out.rhineCode = cleanStr(src.rhineCode, 32, DEFAULTS.rhineCode);
    out.rhineExit = pickEnum(src.rhineExit, ['random', 'doors', 'decode', 'glitch', 'iris'], DEFAULTS.rhineExit);
    out.rhineDuration = clampNum(src.rhineDuration, 1500, 15000, DEFAULTS.rhineDuration);

    out.uiTheme = src.uiTheme !== undefined ? Boolean(src.uiTheme) : DEFAULTS.uiTheme;
    out.accent = pickEnum(src.accent, ['rhine', 'life', 'ocean', 'crimson', 'custom'], DEFAULTS.accent);
    out.accentColor = typeof src.accentColor === 'string' && HEX_RE.test(src.accentColor.trim())
      ? src.accentColor.trim()
      : DEFAULTS.accentColor;
    out.base = pickEnum(src.base, ['warm', 'neutral', 'official'], DEFAULTS.base);
    out.uiDetails = src.uiDetails !== undefined ? Boolean(src.uiDetails) : DEFAULTS.uiDetails;
    out.chatBackground = pickEnum(src.chatBackground, ['grid', 'diagonal', 'horizon', 'plain', 'random', 'off'], DEFAULTS.chatBackground);

    out.resumeEffect = pickEnum(src.resumeEffect, ['rhine', 'random', 'scan', 'iris', 'glitch', 'off'], DEFAULTS.resumeEffect);
    out.resumeTrigger = pickEnum(src.resumeTrigger, ['hidden', 'away', 'always'], DEFAULTS.resumeTrigger);
    out.showBadge = src.showBadge !== undefined ? Boolean(src.showBadge) : DEFAULTS.showBadge;

    out.glitchA = typeof src.glitchA === 'string' && HEX_RE.test(src.glitchA.trim()) ? src.glitchA.trim() : DEFAULTS.glitchA;
    out.glitchB = typeof src.glitchB === 'string' && HEX_RE.test(src.glitchB.trim()) ? src.glitchB.trim() : DEFAULTS.glitchB;

    return out;
  }

  function resolveAccentColors(cfg) {
    if (cfg.accent === 'custom' && HEX_RE.test(cfg.accentColor || '')) {
      return { light: cfg.accentColor, dark: cfg.accentColor };
    }
    const preset = ACCENTS[cfg.accent] || ACCENTS.rhine;
    return { light: preset.light, dark: preset.dark };
  }

  return { ACCENTS, DEFAULTS, normalizeConfig, resolveAccentColors };
});
