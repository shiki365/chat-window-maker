/*!
 * model.v1.js - project state: defaults, design templates, loading, CCFOLIA URLs
 *
 * A design ("look") replaces panel, title, list, card, avatar, name, text, result and motion.
 * The browser source size, the room, the speakers, the preview settings and the options for OBS
 * belong to the user and survive a design change.
 */
(function () {
  "use strict";

  const P = window.ChatPresets;
  // The sample texts of a design (title, "to" label) come in the page's language (i18n.v1.js).
  const t = text => (window.I18n ? window.I18n.t(text) : text);
  const clone = value => JSON.parse(JSON.stringify(value));
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const LOOK_KEYS = ["panel", "title", "members", "list", "card", "avatar", "name", "text", "result", "motion"];
  // CCFOLIA renders the newer half of the loaded messages and 10 more (see css.v1.js), so once a log has
  // 40 messages the latest 30 are always in the DOM. (A shorter log may leave out up to 4 of its oldest.)
  const MAX_COUNT = 30;
  const MAX_SPEAKERS = 12;
  // A speaker is told apart by the color of the name, the only thing of a character a CSS can match.
  // name: a note for the user. bare: no icon and no name. recolor: use bg / bgAlpha / text.
  const SPEAKER = { name: "", color: "#888888", look: "right", bare: false, recolor: false, bg: "#a8e08a", bgAlpha: 1, text: "#1d2a18" };

  function deepMerge(base, patch) {
    const out = clone(base);
    for (const key of Object.keys(patch || {})) {
      out[key] = isObj(out[key]) && isObj(patch[key]) ? deepMerge(out[key], patch[key]) : clone(patch[key]);
    }
    return out;
  }

  function designLook(key) {
    const d = P.DESIGNS[key] || {};
    const look = {};
    for (const k of LOOK_KEYS) look[k] = deepMerge(P.BASE_LOOK[k], d[k]);
    look.title.text = t(look.title.text);
    look.members.label = t(look.members.label);
    return look;
  }

  function applyDesign(state, key) {
    if (!P.DESIGNS[key]) return;
    Object.assign(state, designLook(key));
    state.design = key;
  }

  function defaultState() {
    const state = {
      version: 1,
      design: "dicebox",
      hover: { tabs: true },
      guide: { url: true },
      speakers: { only: false, list: [] },
      source: { room: "", w: 480, h: 460 },
      preview: { bg: "scene", tab: "main" },
      fileBase: "chatwindow",
    };
    applyDesign(state, "dicebox");
    return state;
  }

  // ---------------------------------------------------------------- loading

  // Fill in keys missing from older or hand-edited project files.
  function mergeDefaults(base, loaded) {
    if (base === null) return loaded === undefined ? null : loaded;
    if (Array.isArray(base) || typeof base !== "object") {
      return loaded === undefined || typeof loaded !== typeof base ? base : loaded;
    }
    if (!isObj(loaded)) return base;
    const out = {};
    for (const key of Object.keys(base)) out[key] = mergeDefaults(base[key], loaded[key]);
    for (const key of Object.keys(loaded)) if (!(key in out)) out[key] = loaded[key];
    return out;
  }

  const clamp = (v, lo, hi, fallback) => Math.min(hi, Math.max(lo, Math.round(Number(v)) || fallback));
  const HEX = /^#[0-9a-f]{6}$/i;

  function cleanSpeaker(input) {
    const s = mergeDefaults(clone(SPEAKER), input);
    for (const key of ["color", "bg", "text"]) if (!HEX.test(s[key])) s[key] = SPEAKER[key];
    if (!P.SPEAKER_LOOKS.some(([key]) => key === s.look)) s.look = SPEAKER.look;
    s.bgAlpha = Math.min(1, Math.max(0, s.bgAlpha));
    return s;
  }

  // Colored bubbles are what a new speaker is for; a box of another kind, or none, keeps its color at first.
  function newSpeaker(state, patch) {
    return cleanSpeaker(Object.assign({ recolor: state.card.style === "bubble" && (patch || {}).look !== "narration" }, patch));
  }

  // The same window for one speaker alone.
  function onlySpeaker(state, index) {
    const out = clone(state);
    out.speakers = { only: true, list: [out.speakers.list[index]] };
    return out;
  }

  function normalize(input) {
    const loaded = isObj(input) ? input : {};
    const state = mergeDefaults(defaultState(), loaded);
    state.list.count = clamp(state.list.count, 1, MAX_COUNT, 5);
    state.source.w = clamp(state.source.w, 120, 3840, 480);
    state.source.h = clamp(state.source.h, 80, 2160, 460);
    if (!P.SAMPLE_TABS[state.preview.tab]) state.preview.tab = "main";
    if (!P.DESIGNS[state.design]) state.design = "";
    const list = Array.isArray(state.speakers.list) ? state.speakers.list : [];
    state.speakers.list = list.filter(isObj).slice(0, MAX_SPEAKERS).map(cleanSpeaker);
    return state;
  }

  // ---------------------------------------------------------------- CCFOLIA URLs

  const ID = /^[A-Za-z0-9_-]{4,}$/;

  function parseRoom(text) {
    const s = String(text || "").trim();
    const m = s.match(/rooms\/([A-Za-z0-9_-]+)/);
    return m ? m[1] : ID.test(s) ? s : "";
  }

  function chatUrl(roomText) {
    const room = parseRoom(roomText);
    return room ? `https://ccfolia.com/rooms/${room}/chat` : "";
  }

  window.ChatModel = { MAX_COUNT, MAX_SPEAKERS, LOOK_KEYS, defaultState, applyDesign, designLook, normalize, newSpeaker, onlySpeaker, clone, parseRoom, chatUrl };
})();
