/*!
 * css.v1.js - state -> custom CSS for an OBS browser source (no UI)
 *
 * Target page: https://ccfolia.com/rooms/{room}/chat  (the "open in another window" chat)
 * DOM (2026-09-15; the message list as of 1.38.7, seen on the page 2026-12-24):
 *
 *   #root > div(padding 8px) > div.MuiDrawer-root > div.MuiDrawer-paper   (position fixed, flex column)
 *     header.MuiAppBar-root        > .MuiToolbar-root [button, div(grow), h6 "ルームチャット", div(grow), button]
 *                                  + .MuiToolbar-dense (member icons, private tabs only)
 *     ul.MuiList-root[role="log"]  (overflow-y scroll; a spinner span may come first)
 *       div (style: height = sum of item sizes)
 *         div[data-index]          one message (style: position absolute, translate3d); only a window around
 *                                  the visible range is rendered. Until 1.38 a <div> wrapped all of them.
 *           div.MuiListItem-root
 *             div.MuiListItemAvatar-root > div(40px) > .MuiAvatar-root > img     (system: an empty div)
 *             div.MuiListItemText-root
 *               h6.MuiListItemText-primary (style="color: <character color>")  name + span.caption " - 今日 21:04"
 *               p.MuiListItemText-secondary   text + span.MuiTypography-body2.css-<hash> " <dice result>" + span.caption "[編集済]"
 *                                             (inline overflow-x: clip; a glossary term is a bare <span>, underlined, since 1.38)
 *             div                  reply button, edit buttons (the viewer's own messages)
 *           hr.MuiDivider-root
 *     div.MuiPaper-root > form > header > .MuiToolbar-root > .MuiTabs-root  (tabs: button.MuiTab-root, the open one .Mui-selected;
 *                                                                            sortable tabs have role="button", not "tab")
 *                              + character select, textarea, hr, typing / dicebot line
 *
 * Showing "the latest N": every message but the last N is display: none, and the last N are
 * display: contents. The page renders only the messages in its visible range plus 10 on each side, and
 * works that range out from the measured height of div[data-index]. Both ways it measures 0px, so the
 * range always runs on to the newest message, whatever N and the height of the window are, and starts
 * at the middle of the log at the latest. (Until v1.17 the last N kept their height: the range ended
 * where the window was full, and with N > 10 the newest messages were never rendered.)
 * So div[data-index] has no box: gaps, animations and the like belong on its children.
 *
 * Speakers: a message carries no id of its character, but the name has the character's color as an inline
 * style, which Chromium writes as "color: rgb(33, 150, 243);". That is what a speaker's rules match.
 *
 * The list must not scroll, so flex alignment alone decides which side overflows: it gets
 * overflow: clip, not hidden. CCFOLIA scrolls the list to the newest message, and a hidden box
 * keeps that scroll offset, which hid the start of any message taller than the window.
 *
 * Every declaration gets !important, except properties that animations move (an !important
 * declaration wins over the animation). Those are only set on the message box and the line under it,
 * where these long selectors still win over the page's single classes.
 *
 * The selectors use roles and MUI classes, never CCFOLIA's texts, so they work in every language it shows.
 * The comments in the CSS follow the page's language (i18n.v1.js): Japanese text, through t().
 */
(function () {
  "use strict";

  const t = (text, vars) => (window.I18n ? window.I18n.t(text, vars)
    : vars ? text.replace(/\{(\w+)\}/g, (all, name) => (name in vars ? String(vars[name]) : all)) : text);

  const P = window.ChatPresets, R = P.RESULT_CLASS;

  const SEL = {
    panel: ".MuiDrawer-paper",
    header: ".MuiDrawer-paper > header",
    list: '.MuiDrawer-paper > [role="log"]',
    outer: '.MuiDrawer-paper > [role="log"] > div:last-child',
    entry: '.MuiDrawer-paper > [role="log"] > div:last-child > div[data-index]',
    form: ".MuiDrawer-paper > div.MuiPaper-root",
  };
  const E = SEL.entry;
  const PART = {
    item: " > .MuiListItem-root",
    divider: " > hr",
    actions: " > .MuiListItem-root > div:not(.MuiListItemAvatar-root):not(.MuiListItemText-root)",
    avatarCol: " .MuiListItemAvatar-root",
    avatarBox: " .MuiListItemAvatar-root > div",
    textCol: " .MuiListItemText-root",
    name: " .MuiListItemText-primary",
    time: " .MuiListItemText-primary > .MuiTypography-caption",
    body: " .MuiListItemText-secondary",
    term: " .MuiListItemText-secondary > span:not(.MuiTypography-root)",
    result: " .MuiListItemText-secondary > .MuiTypography-body2",
    edited: " .MuiListItemText-secondary > .MuiTypography-caption",
  };
  const HAS_RESULT = ":has(.MuiListItemText-secondary > .MuiTypography-body2)";
  const IS_SYSTEM = ":has(.MuiListItemAvatar-root > div:empty)";
  const hasResult = kind => `:has(.MuiListItemText-secondary > .${R[kind]})`;
  // A message by one of these speakers. Only the name itself has the color inline; the time inside it is a child.
  const bySpeaker = colors => {
    const list = [...new Set(colors)].map(c => `[style*="rgb(${hexToRgb(c).join(", ")})"]`);
    return `:has(.MuiListItemText-primary${list.length > 1 ? `:is(${list.join(", ")})` : list[0]})`;
  };
  const speakerColors = (st, hidden) => st.speakers.list.filter(s => (s.look === "hide") === hidden).map(s => s.color);
  const onlySpeakers = st => st.speakers.only && speakerColors(st, false).length > 0;
  // The messages the window shows ("dice only" / "no dice" / "no system messages" / speakers), as an `of S` filter; "" for all.
  // Someone else's secret dice has no result span (its text is "Secret dice"), so "no dice" cannot leave it out.
  function listFilter(st) {
    const L = st.list, hidden = speakerColors(st, true);
    return (L.diceOnly ? HAS_RESULT : (L.noDice ? `:not(${HAS_RESULT})` : "") + (L.hideSystem ? `:not(${IS_SYSTEM})` : ""))
      + (onlySpeakers(st) ? bySpeaker(speakerColors(st, false)) : "") + (hidden.length ? `:not(${bySpeaker(hidden)})` : "");
  }
  function filterLabels(st) {
    const L = st.list;
    return [
      L.diceOnly ? "ダイスの結果だけ（OBS 31 以降）"
        : L.noDice && L.hideSystem ? "ダイスの結果とシステムメッセージを除く（OBS 31 以降）"
        : L.noDice ? "ダイスの結果を除く（OBS 31 以降）" : L.hideSystem ? "システムメッセージを除く（OBS 31 以降）" : "",
      onlySpeakers(st) ? "選んだ話し手の発言だけ（OBS 31 以降）" : "",
      speakerColors(st, true).length ? "選んだ話し手の発言を除く（OBS 31 以降）" : "",
    ].filter(Boolean);
  }
  // A message, seen from the window (.MuiDrawer-paper).
  const ENTRY_IN_PANEL = '> [role="log"] > div:last-child > div[data-index]';

  // ---------------------------------------------------------------- values

  const round = (v, k) => Math.round(v * (k || 100)) / (k || 100);
  const px = v => `${round(v, 10)}px`;

  function hexToRgb(hex) {
    let h = String(hex || "#000").replace("#", "");
    if (h.length === 3) h = h.split("").map(c => c + c).join("");
    const v = parseInt(h.slice(0, 6), 16) || 0;
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }

  function rgba(hex, alpha) {
    const a = Math.max(0, Math.min(1, alpha == null ? 1 : alpha));
    return a >= 1 ? String(hex).toLowerCase() : `rgba(${hexToRgb(hex).join(", ")}, ${round(a)})`;
  }

  // Dark text on light colors, white text on dark ones.
  function contrastText(hex) {
    const [r, g, b] = hexToRgb(hex);
    return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#15161a" : "#ffffff";
  }

  function cssString(text) {
    return '"' + String(text).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\A ") + '"';
  }

  const safeComment = text => String(text).replace(/\*\//g, "* /");

  // ---------------------------------------------------------------- fonts

  const font = key => P.FONTS[key] || P.FONTS.notosans;

  function weightOf(key, wanted) {
    const list = font(key).weights;
    if (!list) return wanted;
    return list.reduce((best, w) => (Math.abs(w - wanted) < Math.abs(best - wanted) ? w : best), list[0]);
  }

  // name: the typed family for the "pc" font (a font installed on the PC; no import).
  function family(key, name) {
    const f = font(key);
    if (key !== "pc") return `"${f.family}", ${f.stack}`;
    const typed = pcName(name);
    return typed ? `${cssString(typed)}, ${f.stack}` : f.stack;
  }

  const pcName = name => String(name || "").replace(/[\r\n]+/g, " ").trim();

  // uses: [key, weight, typedName]. A PC font shows up only if OBS's PC has it too.
  function pcFontNote(uses) {
    const names = [...new Set(uses.filter(([key]) => key === "pc").map(([, , name]) => pcName(name)).filter(Boolean))];
    if (!names.length) return [];
    return [t("   ■ PC のフォント（OBS を動かす PC にも入れてください）"), `       ${safeComment(names.join(" / "))}`];
  }

  function fontImports(uses) {
    const map = new Map();
    for (const [key, weight] of uses) {
      const f = font(key);
      if (!f.weights) continue;
      if (!map.has(f.family)) map.set(f.family, new Set());
      map.get(f.family).add(weightOf(key, weight));
    }
    return [...map].map(([name, set]) => {
      const weights = [...set].sort((a, b) => a - b).join(";");
      return `@import url("https://fonts.googleapis.com/css2?family=${name.replace(/ /g, "+")}:wght@${weights}&display=swap");`;
    });
  }

  function textShadow(t) {
    const c = rgba(t.outlineColor, t.outlineAlpha);
    if (t.outline === "shadow") return `0 0 3px ${c}, 0 1px 2px ${c}, 1px 0 2px ${c}, -1px 0 2px ${c}`;
    if (t.outline === "glow") return `0 0 4px ${c}, 0 0 10px ${c}, 0 0 18px ${c}`;
    if (t.outline === "stroke") {
      const steps = t.outlineW <= 1 ? 8 : 16, list = [];
      for (let i = 0; i < steps; i++) {
        const a = Math.PI * 2 * i / steps;
        list.push(`${px(Math.cos(a) * t.outlineW)} ${px(Math.sin(a) * t.outlineW)} 0 ${c}`);
      }
      return list.join(", ");
    }
    return "none";
  }

  // Dark specks as an SVG data URL. alpha 0..1 (same as the status bar maker)
  function grainUrl(alpha, size) {
    const s = size || 140, k = round(alpha * 3);
    return svgUrl(`<svg xmlns='http://www.w3.org/2000/svg' width='${s}' height='${s}'>`
      + "<filter id='g'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/>"
      + `<feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${k} 0 0 0 ${round(-alpha * 1.35)}'/></filter>`
      + "<rect width='100%' height='100%' filter='url(#g)'/></svg>");
  }

  const svgUrl = svg => `url("data:image/svg+xml,${svg.replace(/%/g, "%25").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E")}")`;

  // ---------------------------------------------------------------- writer

  function Writer() {
    this.out = [];
  }
  Writer.prototype.add = function (selectors, decls, soft) {
    const keep = new Set(soft || []);
    const lines = Object.entries(decls)
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => `  ${k}: ${v}${keep.has(k) ? "" : " !important"};`);
    if (!lines.length) return;
    const sel = Array.isArray(selectors) ? selectors.join(",\n") : selectors;
    this.out.push(`${sel} {\n${lines.join("\n")}\n}`);
  };
  Writer.prototype.comment = function (text) {
    this.out.push(`\n/* ---------- ${safeComment(text)} ---------- */`);
  };
  Writer.prototype.raw = function (text) {
    this.out.push(text);
  };

  // ---------------------------------------------------------------- parts

  function panelRules(st, w) {
    const L = st.panel, M = px(L.margin), fit = L.mode === "fit" && !scrolls(st);
    const images = [], sizes = [];
    if (L.texture === "paper") {
      images.push("radial-gradient(ellipse at 50% 35%, rgba(255, 255, 255, 0.22), transparent 60%)",
        "radial-gradient(ellipse at center, transparent 45%, rgba(90, 55, 20, 0.32) 100%)", grainUrl(0.22, 160));
      sizes.push("100% 100%", "100% 100%", "160px 160px");
    }
    if (L.texture === "grain") {
      images.push(grainUrl(0.35, 140));
      sizes.push("140px 140px");
    }
    w.comment(t("窓（ブラウザソースの中に置く箱）"));
    w.add(SEL.panel, {
      position: "fixed", left: M, right: M,
      top: !fit || L.anchor === "top" ? M : "auto", bottom: !fit || L.anchor === "bottom" ? M : "auto",
      width: "auto", height: "auto", "min-height": "0", "max-height": `calc(100% - ${px(L.margin * 2)})`,
      margin: "0", padding: px(L.pad), "box-sizing": "border-box", display: "flex", "flex-direction": "column",
      overflow: "hidden", transform: "none", visibility: "visible", "z-index": "1",
      "background-color": rgba(L.bg, L.bgAlpha), "background-image": images.length ? images.join(", ") : "none",
      "background-size": sizes.length ? sizes.join(", ") : undefined,
      border: L.borderW > 0 ? `${px(L.borderW)} solid ${rgba(L.borderColor, L.borderAlpha)}` : "none",
      "border-radius": px(L.radius),
      "box-shadow": L.shadow > 0 ? `0 4px 18px rgba(0, 0, 0, ${round(L.shadow)})` : "none",
      color: st.text.color,
    });

    const layers = [];
    if (L.texture === "scanlines") layers.push("repeating-linear-gradient(180deg, rgba(0, 0, 0, 0.28) 0 1px, transparent 1px 3px)");
    if (L.corners) {
      const c = rgba(L.cornerColor, L.cornerAlpha), len = "18px", thick = px(Math.max(2, L.borderW + 1));
      const bar = (pos, size) => `linear-gradient(${c}, ${c}) ${pos} / ${size} no-repeat`;
      for (const pos of ["left top", "right top", "left bottom", "right bottom"]) layers.push(bar(pos, `${len} ${thick}`), bar(pos, `${thick} ${len}`));
    }
    if (layers.length) {
      w.add(`${SEL.panel}::after`, {
        content: '""', position: "absolute", inset: "0", "pointer-events": "none", "z-index": "40",
        "border-radius": "inherit", background: layers.join(", "),
      });
    }
  }

  function listRules(st, w) {
    const L = st.list, A = st.panel, newBottom = L.order === "newBottom";
    const scroll = scrolls(st), fit = A.mode === "fit" && !scroll;
    w.comment(t("メッセージの並び（最新の件数だけ残す）"));
    w.add(SEL.list, {
      // The virtualizer renders nothing while the list is 0px tall (and then it never grows), so keep 1px.
      flex: fit ? "0 1 auto" : "1 1 auto", "min-height": "1px", height: "auto", width: "auto",
      // clip, not hidden: a hidden box stays scrolled to the newest message and cuts off the top
      // of a message taller than the window (Chromium 90 and later, so OBS 30 too).
      // The sides stay open for the outline and glow of the text; the window itself cuts them off.
      margin: "0", padding: "0", "overflow-x": "visible", "overflow-y": "clip", display: "flex", "flex-direction": "column",
      // The old side overflows and gets cut off: the top when new messages come at the bottom.
      // A scrolling message starts from its top, whatever the order (there is only one).
      "justify-content": newBottom && !scroll ? "flex-end" : "flex-start",
      // Lets the message measure the window with cqh units (Chromium 105 and later, so OBS 31).
      "container-type": scroll ? "size" : undefined,
      background: "transparent", "scrollbar-width": "none", position: "relative", "z-index": "1",
    });
    w.add(`${SEL.list} > :not(div)`, { display: "none" });
    // An auto margin only takes free space, so it moves short content without changing which side overflows.
    // Newest on top but the window anchored to the bottom: the box fills the list, and column-reverse
    // packs the messages at its bottom (margin-top takes back the first gap, so it cannot be auto).
    const fill = !scroll && !newBottom && A.anchor === "bottom";
    w.add(SEL.outer, {
      height: "auto", width: "100%", position: "relative", flex: fill ? "1 0 auto" : "none", display: "flex",
      "flex-direction": newBottom ? "column" : "column-reverse",
      margin: `${px(-L.gap)} 0 ${!scroll && newBottom && A.anchor === "top" ? "auto" : "0"}`,
    });

    const n = Math.max(1, Math.min(30, Math.round(L.count)));
    w.add(E, { display: "none" });
    w.add(`${E}:nth-last-child(-n+${n})`, { display: "contents" });
    const filter = listFilter(st);
    if (filter) {
      w.comment(filterLabels(st).map(label => t(label)).join(" / "));
      // Older OBS drops these two rules and falls back to the plain "latest N" above.
      w.add(`${E}:not(:nth-last-child(-n+${n} of ${filter}))`, { display: "none" });
      w.add(`${E}:nth-last-child(-n+${n} of ${filter})`, { display: "contents" });
    }
  }

  const isBubble = st => st.card.style === "bubble";
  const accentWidth = st => (st.card.accent !== "none" ? st.card.accentW : 0);
  // The name above the bubble instead of in it. A name on the same line as the text cannot leave it.
  const nameOut = st => isBubble(st) && st.card.nameOut && st.name.show && st.name.style !== "colon";
  // What the box of a message is drawn on.
  const boxPart = st => (!isBubble(st) ? PART.item : nameOut(st) ? PART.body : PART.textCol);

  function boxDecls(C) {
    return {
      background: rgba(C.bg, C.bgAlpha),
      border: C.borderW > 0 ? `${px(C.borderW)} solid ${rgba(C.borderColor, C.borderAlpha)}` : "none",
      "border-radius": px(C.radius),
      "box-shadow": C.shadow > 0 ? `0 2px 10px rgba(0, 0, 0, ${round(C.shadow)})` : "none",
    };
  }

  // A tail at the bottom hangs out of the bubble, and the list cuts off what leaves the message.
  const TAIL_H = 13;
  const tailRoom = st => (isBubble(st) && st.card.tail === "bottom" ? TAIL_H + st.card.borderW * 2 : 0);

  // The bubble: a box with room for the accent line on the side of the icon.
  function bubbleDecls(st, right) {
    const C = st.card, line = px(C.padX + accentWidth(st));
    return Object.assign({ padding: `${px(C.padY)} ${right ? line : px(C.padX)} ${px(C.padY)} ${right ? px(C.padX) : line}` }, boxDecls(C));
  }

  // The tail of a bubble, pointing at the icon or down.
  function tailDecls(st, right, bg) {
    const C = st.card, bw = C.borderW, near = Math.min(14, st.avatar.size / 2 - 7);
    const y = nameOut(st) || near <= 6 ? 8 : near, edge = right ? "right" : "left";
    if (C.tail !== "bottom" && !bw) {
      return { content: '""', position: "absolute", [edge]: "-7px", top: px(y), width: "0", height: "0",
        border: "7px solid transparent", [`border-${edge}`]: "0", [`border-${right ? "left" : "right"}-color`]: bg };
    }
    // At the bottom, or with a border line to carry on: a picture. It starts on the inner edge of the
    // border, so its filling covers the line and the bubble looks open where the tail begins.
    const down = C.tail === "bottom", W = down ? 18 : 14, H = (down ? TAIL_H : 9) + bw, m = bw;
    const at = (x, d) => (down ? [x + m, d] : right ? [d, x + m] : [H + m - d, x + m]).map(v => round(v, 10)).join(" ");
    const line = `${at(0, bw / 2)}L${at(W / 2, H)}L${at(W, bw / 2)}`;
    const size = down ? [W + 2 * m, H + m] : [H + m, W + 2 * m];
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size[0]}' height='${size[1]}'>`
      + `<path fill='${bg}' d='M${at(0, 0)}L${line}L${at(W, 0)}z'/>`
      + (bw ? `<path fill='none' stroke='${rgba(C.borderColor, C.borderAlpha)}' stroke-width='${bw}' stroke-linejoin='round' d='M${line}'/>` : "") + "</svg>";
    return Object.assign({ content: '""', position: "absolute", width: px(size[0]), height: px(size[1]), background: `${svgUrl(svg)} no-repeat` },
      down ? { top: "100%", [edge]: px(Math.max(14, C.radius)) } : { [right ? "left" : "right"]: "100%", top: px(Math.max(y - m, C.radius - m)) });
  }

  function cardRules(st, w) {
    const C = st.card, AV = st.avatar, bubble = isBubble(st), plain = C.style === "plain";
    const ITEM = E + PART.item, TEXT = E + PART.textCol, BOX = E + boxPart(st);
    const box = boxDecls(C), accentW = accentWidth(st);

    // flex: none, or a message would shrink instead of overflowing the window.
    // Its size goes to 0 at the end of "fade out", so what adds to its height gets no !important.
    const SIZE = ["margin", "padding", "border", "border-top"];
    w.comment(t("1件ぶんの箱"));
    w.add(ITEM, Object.assign({
      display: "flex", "align-items": AV.align === "center" && !scrolls(st) ? "center" : "flex-start", gap: AV.show ? px(AV.gap) : "0",
      width: C.style === "card" && C.fit ? "fit-content" : "100%", "max-width": C.style === "card" && C.fit ? "100%" : undefined,
      flex: "none", margin: `${px(st.list.gap)} 0 0`, "box-sizing": "border-box", position: "relative", "min-height": "0", "text-align": "left",
      padding: bubble ? (tailRoom(st) ? `0 0 ${px(tailRoom(st))}` : "0") : `${px(C.padY)} ${px(C.padX)} ${px(C.padY)} ${px(C.padX + (plain ? accentW + (accentW ? 6 : 0) : accentW))}`,
    }, bubble || plain ? { background: "transparent", border: "none", "border-radius": "0", "box-shadow": "none" } : box), SIZE);
    w.add(E + PART.actions, { display: "none" });

    // A bubble as wide as its text, with some room left on the far side when there is an icon to talk from.
    const fit = bubble && C.fit;
    w.add(TEXT, Object.assign({ margin: "0", "min-width": "0", flex: fit && !nameOut(st) ? "0 1 auto" : "1 1 auto", "max-width": fit && AV.show ? "88%" : undefined,
      display: "block", position: bubble ? "relative" : "static" }, bubble && !nameOut(st) ? bubbleDecls(st) : {}));
    if (bubble && C.tail !== "none") w.add(`${BOX}::before`, tailDecls(st, false, rgba(C.bg, C.bgAlpha)));

    w.add(E + PART.divider, C.divider
      ? { display: "block", width: "100%", flex: "none", margin: `${px(Math.max(2, C.padY / 2))} 0 0`, border: "0", "border-top": `1px solid ${rgba(C.dividerColor, C.dividerAlpha)}`, height: "0" }
      : { display: "none" }, SIZE);
    if (C.divider) w.add(`${E}:last-child > hr`, { display: "none" });

    // Result color of the message, for the accent line and the border (OBS 31 and later).
    if (C.accent === "result" || C.resultBorder) {
      w.comment(t("ダイスの成否で箱の色を変える（OBS 31 以降）"));
      for (const kind of ["success", "failure", "neutral"]) w.add(E + hasResult(kind), { "--cw-res": st.result[kind] });
    }
    if (C.resultBorder) {
      w.add(BOX.split(E).join(E + ":is(" + ["success", "failure"].map(hasResult).join(", ") + ")"), {
        "border-color": "var(--cw-res)", "box-shadow": `0 0 12px ${"var(--cw-res)"}`,
      });
    }

    if (C.accent === "char") {
      // The name keeps the character color as `color` (its text is painted with -webkit-text-fill-color),
      // so a pseudo-element of the name can draw a line in that color across the whole box.
      // A scrolling text column has a transform, so it becomes the line's containing block instead of
      // the box: reach back over the box padding and the icon.
      const shifted = scrollPart(st) === "text" && !bubble;
      const padL = C.padX + (plain ? accentW + (accentW ? 6 : 0) : accentW);
      w.add(E + PART.name + "::before", {
        content: '""', position: "absolute", width: px(C.accentW),
        left: shifted ? px(-(padL + AV.size + AV.gap)) : "0", top: shifted ? px(-C.padY) : "0", bottom: shifted ? px(-C.padY) : "0",
        background: "currentColor", "border-radius": `${px(C.radius)} 0 0 ${px(C.radius)}`, "pointer-events": "none",
      });
    } else if (C.accent === "fixed" || C.accent === "result") {
      w.add(BOX + "::after", {
        content: '""', position: "absolute", left: "0", top: "0", bottom: "0", width: px(C.accentW), "pointer-events": "none",
        background: C.accent === "result" ? `var(--cw-res, ${C.accentColor})` : C.accentColor,
        "border-radius": `${px(C.radius)} 0 0 ${px(C.radius)}`,
      });
    }
  }

  function avatarRules(st, w) {
    const AV = st.avatar;
    w.comment(t("アイコン"));
    if (!AV.show) {
      w.add(E + PART.avatarCol, { display: "none" });
      return;
    }
    const radius = { square: "0", rounded: px(Math.round(AV.size * 0.18)), circle: "50%" }[AV.shape] || "0";
    w.add(E + PART.avatarCol, { display: "block", "min-width": "0", width: px(AV.size), margin: "0", flex: "none" });
    w.add(E + PART.avatarBox, {
      width: px(AV.size), height: px(AV.size), "box-sizing": "border-box", overflow: "hidden", "border-radius": radius,
      border: AV.borderW > 0 ? `${px(AV.borderW)} solid ${rgba(AV.borderColor, AV.borderAlpha)}` : "none",
      background: "rgba(0, 0, 0, 0.2)",
    });
    w.add(`${E + PART.avatarBox}:empty`, { background: "transparent", border: "none" });
    w.add(`${E + PART.avatarCol} .MuiAvatar-root`, { width: "100%", height: "100%", "border-radius": "0", background: "transparent" });
    w.add(`${E + PART.avatarCol} img`, { width: "100%", height: "100%", "object-fit": "cover", "object-position": "center top" });
  }

  function nameRules(st, w) {
    const N = st.name, T = st.text, NAME = E + PART.name, colon = N.style === "colon";
    w.comment(t("名前"));
    if (!N.show) {
      // Kept in the layout at zero size: its pseudo-element may still draw the accent line.
      w.add(NAME, { "font-size": "0", "line-height": "0", height: "0", margin: "0", padding: "0", border: "none", overflow: "visible" });
      w.add(E + PART.time, { display: "none" });
      return;
    }
    const fill = N.colorMode === "fixed" ? N.color : null;
    const decls = {
      "font-family": family(N.font, N.fontName), "font-size": px(N.size), "font-weight": weightOf(N.font, N.weight),
      "line-height": "1.35", "letter-spacing": "0.02em", "text-shadow": N.style === "badge" ? "none" : textShadow(T),
      margin: colon ? "0" : `0 0 ${px(N.gap)}`, padding: "0", background: "none", border: "none",
      "-webkit-text-fill-color": fill || "currentColor", "white-space": "nowrap", "text-overflow": "ellipsis",
      // clip with a margin, not hidden: hidden also cuts the outline and glow at the edges of the text.
      overflow: "clip", "overflow-clip-margin": "24px",
    };
    if (N.style === "underline") Object.assign(decls, { display: "block", width: "fit-content", "max-width": "100%", "padding-bottom": "0.12em", "border-bottom": "2px solid currentColor" });
    else if (N.style === "badge") Object.assign(decls, { display: "block", width: "fit-content", "max-width": "100%", padding: "0.12em 0.65em", "border-radius": "0.6em", background: "currentColor", "-webkit-text-fill-color": fill || "#15161a" });
    else if (colon) Object.assign(decls, { display: "inline", overflow: "visible", "white-space": "normal" });
    else decls.display = "block";
    w.add(NAME, decls);
    // The colon after the name follows the page's language (full-width in Japanese).
    if (colon) w.add(NAME + "::after", { content: cssString(t("：")) });

    w.add(E + PART.time, N.time && !colon
      ? { display: "inline", "font-family": "inherit", "font-size": "0.78em", "font-weight": "400", "margin-left": "0.3em",
        color: rgba(N.timeColor, N.timeAlpha), "-webkit-text-fill-color": rgba(N.timeColor, N.timeAlpha), "letter-spacing": "0" }
      : { display: "none" });
  }

  function textRules(st, w) {
    const T = st.text, colon = st.name.show && st.name.style === "colon", BODY = E + PART.body;
    w.comment(t("本文"));
    const decls = {
      "font-family": family(T.font, T.fontName), "font-size": px(T.size), "font-weight": weightOf(T.font, T.weight),
      color: T.color, "-webkit-text-fill-color": T.color, "line-height": String(T.lineHeight), "letter-spacing": `${T.spacing}em`,
      "text-shadow": textShadow(T), margin: "0", padding: "0", "white-space": "pre-wrap", "overflow-wrap": "anywhere", display: colon ? "inline" : "block",
    };
    const clamp = T.clamp > 0 && !colon;
    if (clamp) Object.assign(decls, { display: "-webkit-box", "-webkit-box-orient": "vertical", "-webkit-line-clamp": String(T.clamp) });
    // The page sets overflow-x: clip inline, which cuts the outline and glow at the left and right edges.
    Object.assign(decls, { "overflow-x": "visible", "overflow-y": clamp ? "clip" : "visible" });
    if (nameOut(st)) Object.assign(decls, { position: "relative", "box-sizing": "border-box", width: st.card.fit ? "fit-content" : "auto", "max-width": "100%" }, bubbleDecls(st));
    w.add(BODY, decls);
    if (!T.termLine) w.add(E + PART.term, { "text-decoration": "none" });
    w.add(E + PART.edited, { display: "none" });
    w.add(E + IS_SYSTEM + PART.body, { opacity: "0.75" });
  }

  function resultRules(st, w, keyframe) {
    const RS = st.result, T = st.text, RESULT = E + PART.result;
    w.comment(t("ダイスの結果（成功・失敗・その他）"));
    const decls = {
      "font-family": family(RS.font, RS.fontName), "font-size": px(RS.size), "font-weight": weightOf(RS.font, RS.weight),
      "line-height": "1.35", "letter-spacing": "0.02em", display: RS.newLine ? (RS.style === "text" ? "block" : "table") : "inline",
      "margin-top": RS.newLine ? "0.15em" : "0", "white-space": "pre-wrap",
      // The message sets word-break: break-all inline; keep 失敗 / 成功 in one piece and break at the spaces.
      "word-break": "keep-all", "overflow-wrap": "anywhere",
    };
    if (RS.style !== "text") Object.assign(decls, { padding: "0.05em 0.55em 0.08em 0.3em", "border-radius": "0.35em", "margin-left": RS.newLine ? "0" : "0.2em" });
    if (RS.flash) decls.animation = "cw-flash 1.4s ease-out 1";
    w.add(RESULT, decls, ["animation"]);

    for (const kind of ["success", "failure", "neutral"]) {
      const c = RS[kind];
      const glow = RS.glow && kind !== "neutral" ? `0 0 6px ${rgba(c, 0.85)}, 0 0 14px ${rgba(c, 0.5)}` : "";
      const base = T.outline === "none" ? "" : textShadow(T);
      const d = { color: c, "-webkit-text-fill-color": c, "text-shadow": [glow, base].filter(Boolean).join(", ") || "none" };
      if (RS.style === "badge") Object.assign(d, { border: `1.5px solid ${c}`, background: rgba(c, 0.12) });
      if (RS.style === "fill") {
        const ink = contrastText(c);
        Object.assign(d, { background: c, color: ink, "-webkit-text-fill-color": ink, "text-shadow": "none" });
      }
      w.add(`${E} .MuiListItemText-secondary > .${R[kind]}`, d);
    }
    if (RS.flash) keyframe("cw-flash", "0% { filter: brightness(2.2); } 100% { filter: brightness(1); }");
  }

  // ---------------------------------------------------------------- speakers

  /**
   * The looks of single speakers. "right" mirrors the message (icon, tail and accent line on the right) and shrinks its
   * text column, so everything hugs that edge and still reads from the left. "narration" leaves only the text, centered.
   * The selectors are those of the rules above plus :has(), so they win; an older OBS drops them all.
   */
  function speakerRules(st, w) {
    const C = st.card, N = st.name, bubble = isBubble(st), out = nameOut(st), accentW = accentWidth(st);
    const inline = N.show && N.style === "colon", LOOK = Object.fromEntries(P.SPEAKER_LOOKS);
    for (const s of st.speakers.list) {
      const right = s.look === "right", narration = s.look === "narration";
      if (s.look === "hide" || !(right || narration || s.bare || s.recolor)) continue;
      const S = E + bySpeaker([s.color]), BOX = S + boxPart(st), bg = s.recolor ? rgba(s.bg, s.bgAlpha) : rgba(C.bg, C.bgAlpha);
      const far = C.padX + accentW + (C.style === "plain" && accentW ? 6 : 0);
      w.comment(t("{name}（{color}）: {look}（OBS 31 以降）", { name: s.name.trim() || t("話し手"), color: s.color, look: t(LOOK[s.look]) }));

      if (right) {
        w.add(S + PART.item, Object.assign({ "flex-direction": "row-reverse" }, C.style === "card" && C.fit ? { "align-self": "flex-end" } : {},
          bubble || !accentW ? {} : { "padding-left": px(C.padX), "padding-right": px(far) }));
        w.add(S + PART.textCol, Object.assign({ flex: "0 1 auto" }, bubble && !out ? { padding: bubbleDecls(st, true).padding } : {}));
        if (N.show && !inline) w.add(S + PART.name, { width: "fit-content", "max-width": "100%", "margin-left": "auto" });
        if (!inline) w.add(S + PART.body, Object.assign({ width: "fit-content", "max-width": "100%", "margin-left": "auto" }, out ? { padding: bubbleDecls(st, true).padding } : {}));
      }
      if (accentW && !narration) {
        // In a scrolling text column the line reaches back over the padding and the icon (see cardRules).
        const shifted = C.accent === "char" && scrollPart(st) === "text" && !bubble;
        const at = px(shifted ? -(far + (s.bare ? 0 : st.avatar.size + st.avatar.gap)) : 0), line = C.accent === "char" ? S + PART.name + "::before" : BOX + "::after";
        if (right) w.add(line, { left: "auto", right: at, "border-radius": `0 ${px(C.radius)} ${px(C.radius)} 0` });
        else if (shifted && s.bare) w.add(line, { left: at });
      }
      if (bubble && C.tail !== "none" && !narration && (right || s.recolor)) {
        w.add(BOX + "::before", Object.assign(right ? { left: "auto", right: "auto", border: "none" } : {}, tailDecls(st, right, bg)));
      }

      if (narration || s.bare) {
        w.add(S + PART.avatarCol, { display: "none" });
        // While the text alone scrolls, the sum of its way counts on the height of the name.
        w.add(S + PART.name, scrollPart(st) === "body" ? { visibility: "hidden" }
          : { "font-size": "0", "line-height": "0", height: "0", margin: "0", padding: "0", border: "none", overflow: "visible" });
        w.add([S + PART.name + "::after", S + PART.time], { display: "none" });
      }
      if (narration) {
        w.add([S + PART.name + "::before", BOX + "::before", BOX + "::after"], { display: "none" });
        w.add(S + PART.item, Object.assign({ "justify-content": "center" }, C.style === "card" && C.fit ? { "align-self": "center" } : {}));
        w.add(S + PART.textCol, { "max-width": "100%", "text-align": "center" });
        w.add(S + PART.body, Object.assign({ "text-align": "center" }, out ? { "margin-left": "auto", "margin-right": "auto" } : {}));
        if (st.result.newLine) w.add(S + PART.result, { "margin-left": "auto", "margin-right": "auto" });
        w.add(BOX, { background: s.recolor ? bg : "transparent", border: "none", "box-shadow": "none", "border-radius": px(C.radius) });
      } else if (s.recolor) {
        w.add(BOX, { background: bg, "border-radius": px(C.radius) });
      }
      // The color of a result without success or failure was chosen for the usual box, so it follows the text.
      if (s.recolor) w.add([S + PART.body, ...(st.result.style === "fill" ? [] : [`${S} .MuiListItemText-secondary > .${R.neutral}`])], { color: s.text, "-webkit-text-fill-color": s.text });
    }
  }

  // ---------------------------------------------------------------- title

  function titleBoxDecls(T, pad) {
    switch (T.style) {
      case "bar": return { background: rgba(T.bg, T.bgAlpha), margin: `${px(-pad)} ${px(-pad)} ${px(T.gap)}`, padding: `0.45em ${px(pad)}` };
      case "underline": return { "border-bottom": `2px solid ${T.accent}`, "padding-bottom": "0.3em" };
      default: return {};
    }
  }

  function titleTextDecls(T) {
    const decls = {
      "font-family": family(T.font, T.fontName), "font-size": px(T.size), "font-weight": weightOf(T.font, T.weight), color: T.color,
      "-webkit-text-fill-color": T.color, "line-height": "1.35", "letter-spacing": "0.06em", "text-transform": "none",
      "white-space": "nowrap", overflow: "hidden", "text-overflow": "ellipsis", "min-width": "0", flex: "0 1 auto",
    };
    if (T.style === "tab") Object.assign(decls, { background: T.accent, color: contrastText(T.accent), "-webkit-text-fill-color": contrastText(T.accent), padding: "0.22em 0.9em", "border-radius": "0.4em 0.4em 0 0" });
    return decls;
  }

  // Two flex items around the title text: lines ("lines") or springs that set the alignment.
  function springs(T) {
    const line = T.style === "lines";
    const one = grow => ({ display: "block", content: '""', flex: grow ? "1 1 0" : "0 0 0", height: line && grow ? "1px" : "0",
      background: line ? T.accent : "none", "min-width": grow ? "0.6em" : "0", margin: "0", padding: "0", border: "none" });
    return { before: one(line || T.align !== "left"), after: one(line || T.align !== "right"), gap: line ? "0.6em" : "0" };
  }

  function titleRules(st, w) {
    const T = st.title, pad = st.panel.pad;
    if (T.source === "none") {
      w.add(SEL.form, { display: "none" });
      return;
    }
    const sp = springs(T);
    const hostDecls = Object.assign({ display: "block", position: "static", order: "-1", flex: "none", width: "auto", margin: `0 0 ${px(T.gap)}`,
      background: "none", "box-shadow": "none", color: T.color, "z-index": "2" }, titleBoxDecls(T, pad));

    if (T.source === "text") {
      w.comment(t("見出し"));
      w.add(SEL.form, { display: "none" });
      w.add(SEL.header, hostDecls);
      w.add(`${SEL.header} > .MuiToolbar-root:first-child`, { display: "flex", "align-items": "center", gap: sp.gap, "min-height": "0", padding: "0" });
      w.add(`${SEL.header} > .MuiToolbar-root:first-child .MuiIconButton-root`, { display: "none" });
      // :first-child: a private tab adds a second toolbar (member icons) whose children are divs too.
      w.add(`${SEL.header} > .MuiToolbar-root:first-child > div:nth-of-type(1)`, sp.before);
      w.add(`${SEL.header} > .MuiToolbar-root:first-child > div:nth-of-type(2)`, sp.after);
      w.add(`${SEL.header} h6`, Object.assign(titleTextDecls(T), { "font-size": "0", margin: "0" }));
      w.add(`${SEL.header} h6::before`, { content: cssString(T.text), "font-size": px(T.size) });
      return;
    }

    // Title from the open tab. Scoped to "not hovered" so the tabs look normal while picking one in OBS.
    const scope = st.hover.tabs ? "html:not(:hover) " : "";
    const FORM = scope + SEL.form, HEAD = `${FORM} > form > header`;
    w.comment(t("見出し（開いているタブの名前）"));
    w.add(FORM, Object.assign({}, hostDecls, { "border-radius": "0" }));
    w.add(`${FORM} > form`, { background: "none" });
    w.add(`${FORM} > form > :not(header)`, { display: "none" });
    w.add(HEAD, { display: "block", position: "static", background: "none", "box-shadow": "none", color: "inherit" });
    w.add(`${HEAD} > .MuiToolbar-root`, { display: "block", "min-height": "0", padding: "0" });
    w.add(`${HEAD} .MuiTabs-root`, { display: "flex", "align-items": "center", gap: sp.gap, "min-height": "0", overflow: "visible" });
    w.add(`${HEAD} .MuiTabs-root > div:not(.MuiTabs-scroller), ${HEAD} .MuiTabs-indicator, ${HEAD} .MuiTouchRipple-root, ${HEAD} .MuiBadge-badge`, { display: "none" });
    w.add(`${HEAD} .MuiTabs-root::before`, sp.before);
    w.add(`${HEAD} .MuiTabs-root::after`, sp.after);
    w.add(`${HEAD} .MuiTabs-scroller`, { display: "block", flex: "0 1 auto", "min-width": "0", overflow: "hidden", margin: "0" });
    w.add(`${HEAD} [role="tablist"]`, { display: "block" });
    // Not [role="tab"]: the sortable tabs (everything but メイン) get role="button" from dnd-kit.
    w.add(`${HEAD} .MuiTab-root`, { display: "none" });
    w.add(`${HEAD} .MuiTab-root.Mui-selected`, Object.assign(titleTextDecls(T), {
      display: "block", "min-height": "0", "min-width": "0", "max-width": "none", margin: "0", opacity: "1", "text-align": "left", cursor: "default",
      transform: "none",
    }, T.style === "tab" ? {} : { padding: "0", background: "none" }));
    // MUI's badge is vertical-align: middle, which pushed the tab name ~1.5px below the text before it.
    w.add(`${HEAD} .MuiTab-root .MuiBadge-root, ${HEAD} .MuiTab-root .MuiBox-root`, { display: "inline", position: "static", "vertical-align": "baseline", "line-height": "inherit" });
    w.add(`${HEAD} .MuiTab-root svg`, T.lock
      ? { display: "inline-block", width: "0.9em", height: "0.9em", "font-size": "inherit", "vertical-align": "-0.1em", margin: "0 0.25em 0 0", fill: "currentColor" }
      : { display: "none" });
    if (T.source === "textTab") w.add(`${HEAD} .MuiTab-root.Mui-selected::before`, { content: cssString(T.text) });
  }

  // The header's second toolbar holds the icons of the users in a private tab. With a text title it sits
  // inside the title's header; otherwise only that toolbar of the header is shown, under the tab title.
  function membersRules(st, w) {
    const MB = st.members, T = st.title, textTitle = T.source === "text";
    const ROW = `${SEL.header} > .MuiToolbar-root:not(:first-child)`;
    if (!MB.show) {
      w.add(textTitle ? ROW : SEL.header, { display: "none" });
      return;
    }
    w.comment(t("秘匿タブに参加しているユーザーのアイコン"));
    if (!textTitle) {
      w.add(SEL.header, { display: "block", position: "static", order: "0", flex: "none", width: "auto", margin: "0", padding: "0",
        background: "none", "box-shadow": "none", color: "inherit", "z-index": "2" });
      w.add(`${SEL.header} > .MuiToolbar-root:first-child`, { display: "none" });
    }
    w.add(ROW, {
      display: "flex", "align-items": "center", "justify-content": { left: "flex-start", center: "center", right: "flex-end" }[T.align] || "flex-start",
      gap: "0.5em", "min-height": "0", padding: "0", margin: textTitle ? "6px 0 0" : `0 0 ${px(T.gap)}`, background: "none",
    });
    if (MB.label) {
      w.add(`${ROW}::before`, { content: cssString(MB.label), "font-family": family(T.font, T.fontName), "font-size": px(MB.labelSize),
        "font-weight": weightOf(T.font, T.weight), color: T.color, "letter-spacing": "0.06em", "line-height": "1", "white-space": "nowrap" });
    }
    w.add(`${ROW} .MuiAvatarGroup-root`, { display: "flex", "flex-direction": "row-reverse", margin: "0" });
    // MUI draws later users first and overlaps them; the last child is the left-most one.
    w.add(`${ROW} .MuiAvatar-root`, {
      width: px(MB.size), height: px(MB.size), "font-size": px(Math.max(8, MB.size * 0.45)), "box-sizing": "content-box",
      margin: "0", "margin-left": px(MB.spacing), "border-radius": "50%", background: "#5a5a5a",
      border: MB.ringW > 0 ? `${px(MB.ringW)} solid ${rgba(MB.ringColor, MB.ringAlpha)}` : "none",
    });
    w.add(`${ROW} .MuiAvatar-root:last-child`, { "margin-left": "0" });
  }

  // While the mouse is over the page (only in OBS's "Interact" window) the tabs appear, so a tab can be picked.
  // They are fixed to the top of the source, not placed in the window: a window that fits its content is
  // only a few pixels tall while no message is shown (say, "dice only" in a secret tab with no dice yet),
  // and its overflow: hidden would cut the tabs off.
  function hoverRules(st, w) {
    if (!st.hover.tabs) return;
    w.comment(t("OBS の「対話」でマウスを乗せたときだけ、タブを出す"));
    const FORM = "html:hover " + SEL.form;
    w.add(FORM, { display: "block", position: "fixed", top: "0", left: "0", right: "0", "z-index": "50", margin: "0", padding: "0",
      background: "#212121", "box-shadow": "0 2px 8px rgba(0, 0, 0, 0.6)", "border-radius": "0", order: "-1" });
    w.add(`${FORM} > form > :not(header)`, { display: "none" });
  }

  // ---------------------------------------------------------------- motion

  const ENTER_FRAMES = {
    fade: "from { opacity: 0; }",
    slideUp: "from { opacity: 0; transform: translateY(18px); }",
    slideDown: "from { opacity: 0; transform: translateY(-18px); }",
    slideLeft: "from { opacity: 0; transform: translateX(40px); }",
    slideRight: "from { opacity: 0; transform: translateX(-40px); }",
    pop: "0% { opacity: 0; transform: scale(0.6); } 60% { opacity: 1; transform: scale(1.05); } 100% { transform: scale(1); }",
    blur: "from { opacity: 0; filter: blur(8px); }",
  };

  // Scrolling a long message only works with one message on screen: with more, it would slide over the others.
  const scrolls = st => !!st.motion.scroll && Math.round(st.list.count) === 1;
  // What moves: only the message text (the name stays), the text column (the icon stays), or the
  // whole box. A name on the same line as the text ("Name: text") cannot be split from it, and
  // with the name outside the bubble the text would leave its bubble.
  const scrollPart = st => (!scrolls(st) ? ""
    : st.motion.scrollBody && st.name.show && st.name.style !== "colon" && !nameOut(st) ? "body"
    : st.avatar.show ? "text" : "item");

  function motionRules(st, w, keyframe) {
    const MO = st.motion, list = [], scroll = scrolls(st);
    // "Fade out after N s" counts from the end of the scroll, so a long message is not cut off halfway.
    const exitAt = MO.exitAfter + (scroll ? MO.scrollWait + MO.scrollDur : 0);
    if (MO.enter !== "none" && ENTER_FRAMES[MO.enter]) {
      list.push(`cw-in-${MO.enter} ${round(MO.enterDur)}s ease-out both`);
      keyframe(`cw-in-${MO.enter}`, ENTER_FRAMES[MO.enter]);
    }
    if (scroll) {
      w.comment(t("長い本文をゆっくり流す（{wait}秒待ってから{dur}秒で。OBS 31 以降）", { wait: round(MO.scrollWait, 10), dur: round(MO.scrollDur, 10) }));
      // Moves by (window height - message height), never down: 100cqh is the list, 100% the moving box itself.
      // "both" keeps a transform during the wait too, so the containing block of the accent line never changes.
      // The enter animation uses transform on the message box, so when the whole box scrolls it uses translate.
      // With an icon only the text column moves, so the box padding and border around it are added back.
      const C = st.card, part = scrollPart(st), bubble = C.style === "bubble";
      const timing = `${round(MO.scrollDur, 10)}s linear ${round(MO.scrollWait, 10)}s both`;
      if (part === "body") {
        // Only the text moves, so the box padding and border, and the name above it, are taken off too.
        // The name gets an exact height (one line, line-height 1.35) so that this sum is right.
        const N = st.name;
        const nameH = N.size * 1.35 + (N.style === "underline" ? N.size * 0.12 + 2 : N.style === "badge" ? N.size * 0.24 : 0) + N.gap;
        const border = C.borderW > 0 && (C.style === "card" || bubble) ? 2 * C.borderW : 0, room = tailRoom(st);
        const off = px(2 * C.padY + border + nameH + room);
        // `over` is how far the text sticks out below the window. The text moves up by that much, and
        // the clip moves with it: the top is cut as far as it has gone up (so it disappears just under
        // the name instead of sliding behind it) and the bottom as far as it still sticks out (so it
        // never runs over the box padding). The sides stay open for the outline and shadow.
        const over = `max(0px, calc(100% + ${off} - 100cqh))`;
        keyframe("cw-scroll-body", `from { transform: translateY(0); clip-path: inset(0 -60px ${over} -60px); } `
          + `to { transform: translateY(calc(-1 * ${over})); clip-path: inset(${over} -60px 0 -60px); }`);
        w.add(E + PART.body, { animation: `cw-scroll-body ${timing}` }, ["animation"]);
        w.add(E + PART.name, { height: px(N.size * 1.35), "box-sizing": "content-box", flex: "none" });
        // The box (in a bubble, the bubble) is no taller than the window, so its bottom edge stays in view.
        const BOX = E + (bubble ? PART.textCol : PART.item);
        w.add(BOX, { "max-height": room ? `calc(100cqh - ${px(room)})` : "100cqh", "box-sizing": "border-box", "overflow-x": "visible", "overflow-y": "clip" });
      } else {
        const text = part === "text";
        const around = !text ? 0 : bubble ? tailRoom(st) : 2 * C.padY + (C.style === "card" && C.borderW > 0 ? 2 * C.borderW : 0);
        const to = around ? `calc(100cqh - 100% - ${px(around)})` : "calc(100cqh - 100%)";
        if (text) {
          keyframe("cw-scroll", `from { transform: translateY(0); } to { transform: translateY(min(0px, ${to})); }`);
          w.add(E + PART.textCol, { animation: `cw-scroll ${timing}` }, ["animation"]);
        } else {
          keyframe("cw-scroll", `from { translate: 0 0; } to { translate: 0 min(0px, ${to}); }`);
          list.push(`cw-scroll ${timing}`);
        }
        // The text leaves through the top of its box, not over the box's border (a bubble is the moving box itself).
        if (text && !bubble) w.add(E + PART.item, { "overflow-x": "visible", "overflow-y": "clip" });
      }
    }
    if (MO.exit) {
      list.push(`cw-out ${round(MO.exitDur)}s ease-in ${round(exitAt, 10)}s forwards`);
      // Fades first, then gives its space back to the other messages.
      keyframe("cw-out", "0% { opacity: 1; max-height: 1200px; } 75% { opacity: 0; max-height: 1200px; } "
        + "100% { opacity: 0; max-height: 0; margin-top: 0; padding-top: 0; padding-bottom: 0; border-width: 0; visibility: hidden; }");
    }
    if (MO.exit && MO.exitPanel) panelExitRules(st, w, keyframe, exitAt);
    if (!list.length) return;
    if (MO.exit || MO.enter !== "none") w.comment(MO.exit ? t("出るときの動き / {sec}秒で消える", { sec: round(exitAt, 10) }) : t("出るときの動き"));
    w.add([E + PART.item, ...(st.card.divider ? [E + PART.divider] : [])], { animation: list.join(", ") }, ["animation"]);
  }

  /**
   * The window fades out with the newest message, and comes back when another one arrives.
   * CSS cannot see an animation end, so the window runs its own timer of the same length. To restart
   * it on a new message: data-index is the message's number in the whole log, so the newest shown
   * message flips between even and odd each time one arrives, and each parity uses its own animation
   * name (a new name starts the animation over). Every rule needs :has(), so an older OBS drops them
   * all and keeps the window as before. :where() keeps them weaker than the "Interact" rule.
   * The "dice only" / "no dice" / "no system messages" filters use :has() themselves, which cannot go inside
   * another :has(), so this counts every message: one the window does not show also brings it back.
   */
  function panelExitRules(st, w, keyframe, exitAt) {
    const MO = st.motion;
    const newest = `${ENTRY_IN_PANEL}:nth-last-child(1 of [data-index])`;
    const parity = digits => `:is(${digits.map(d => `[data-index$="${d}"]`).join(", ")})`;
    const timer = name => `${name} ${round(MO.exitDur)}s ease-in ${round(exitAt, 10)}s forwards`;
    keyframe("cw-panel-out-even", "to { opacity: 0; }");
    keyframe("cw-panel-out-odd", "to { opacity: 0; }");
    w.comment(t("メッセージが消えたら窓も消す（新しいメッセージで、また出る。OBS 31 以降）"));
    w.add(`${SEL.panel}:where(:has(${newest}${parity(["0", "2", "4", "6", "8"])}))`, { animation: timer("cw-panel-out-even") }, ["animation"]);
    w.add(`${SEL.panel}:where(:has(${newest}${parity(["1", "3", "5", "7", "9"])}))`, { animation: timer("cw-panel-out-odd") }, ["animation"]);
    w.add(`${SEL.panel}:where(:not(:has(${newest})))`, { opacity: "0" });
    // OBS's "Interact" window: keep it on screen while a tab is being picked.
    w.add(`html:hover ${SEL.panel}`, { animation: "none", opacity: "1" });
  }

  // ---------------------------------------------------------------- guide

  /**
   * On any other page of CCFOLIA the window cannot work, so say in the picture what to change. The room itself is the
   * usual mistake. Each page is told apart by something only it has: never by the lack of something, or a
   * change at CCFOLIA could put the guide on a stream. The real URL stays out of it, for the same reason.
   * (1.38.7: body.noscroll = room, body.transparent = a character, a header right under #root = the rest.)
   */
  function guideRules(st, w, keyframe) {
    if (!st.guide.url) return;
    w.comment(t("URL がちがうときの案内（チャットの画面では出ません）"));
    // :is() skips what an older OBS does not know (:has), so the first two still work there. Not while the
    // mouse is on it: that is OBS "Interact", open to log in on one of these pages.
    w.add("html:not(:hover) > body:is(.noscroll, .transparent, :has(> #root > header.MuiAppBar-root, > #root > div > header.MuiAppBar-root))::after", {
      content: cssString(t("チャットの画面ではないページが開いています。") + "\n" + t("OBS のブラウザソースの URL を、末尾が /chat のものにしてください。") + "\n"
        + t("https://ccfolia.com/rooms/{ルームID}/chat")),
      position: "fixed", left: "10px", right: "10px", top: "10px", "z-index": "2147483647", "box-sizing": "border-box", padding: "10px 14px",
      background: "rgba(24, 20, 16, 0.94)", "border-left": "5px solid #ffb02e", "border-radius": "4px", "pointer-events": "none", "white-space": "pre-line",
      color: "#ffffff", "-webkit-text-fill-color": "#ffffff", font: '700 14px/1.7 "Yu Gothic UI", "Meiryo", sans-serif', "text-align": "left",
      animation: "cw-guide 0.4s ease-out 3s both",
    }, ["animation"]);
    keyframe("cw-guide", "from { opacity: 0; }");
  }

  // ---------------------------------------------------------------- build

  function build(st, opts) {
    opts = opts || {};
    const w = new Writer();
    const keyframes = new Map();
    const keyframe = (name, body) => keyframes.set(name, body);
    const design = P.DESIGNS[st.design];
    const T = st.title;
    const usesTab = T.source === "tab" || T.source === "textTab";
    const needs31 = st.list.diceOnly || st.list.noDice || st.list.hideSystem || st.card.accent === "result" || st.card.resultBorder;
    const speakers = st.speakers.list.length > 0;

    const uses = [[st.text.font, st.text.weight, st.text.fontName], [st.result.font, st.result.weight, st.result.fontName]];
    if (st.name.show) uses.push([st.name.font, st.name.weight, st.name.fontName]);
    if (T.source !== "none" || (st.members.show && st.members.label)) uses.push([T.font, T.weight, T.fontName]);

    w.raw([
      "/* ==========================================================================",
      t("   ココフォリア → OBS  チャットウィンドウ"),
      t("   チャットウィンドウメーカーで作成") + (design ? t("（ひな形: {label}）", { label: safeComment(t(design.label)) }) : ""),
      "   --------------------------------------------------------------------------",
      t("   ■ ブラウザソースのURL"),
      `       ${safeComment(opts.url || t("https://ccfolia.com/rooms/{ルームID}/chat"))}`,
      t("       ※ 末尾が /chat の URL です。ルームの URL だと、ルームの画面（背景や駒）がそのまま映ります。"),
      t("   ■ ブラウザソースの大きさ  幅 {w} / 高さ {h}", { w: st.source.w, h: st.source.h }),
      t("   ■ 秘匿タブなどメイン以外を映すとき"),
      t("       ソースを右クリック →「対話」→ 窓にマウスを乗せるとタブが出るので、映したいタブを選ぶ。"),
      t("       タブの選択は保存されないので、OBS を起動し直したら選び直してください。"),
      ...(needs31 ? [t("   ■ ダイスだけ表示・成否の色分けは OBS 31 以降で動きます。")] : []),
      ...(speakers ? [t("   ■ 話し手ごとの見た目は OBS 31 以降で動きます。キャラの色を変えたら、CSS も作り直してください。")] : []),
      ...(scrolls(st) ? [t("   ■ 長い本文をゆっくり流すのは OBS 31 以降で動きます（古い OBS では先頭が出たまま止まります）。")] : []),
      ...pcFontNote(uses),
      "   ========================================================================== */",
    ].join("\n"));

    const imports = fontImports(uses);
    if (imports.length) w.raw(imports.join("\n"));

    w.comment(t("背景を透過して、余計なものを消す"));
    w.add("html, body", { background: "transparent", margin: "0", padding: "0", overflow: "hidden" });
    w.add("#root > div", { padding: "0", margin: "0" });
    w.add("::-webkit-scrollbar", { display: "none" });
    w.add(".MuiSnackbar-root, .MuiTooltip-popper", { display: "none" });

    panelRules(st, w);
    titleRules(st, w);
    membersRules(st, w);
    if (!usesTab && st.hover.tabs) w.add(`html:not(:hover) ${SEL.form}`, { display: "none" });
    listRules(st, w);
    cardRules(st, w);
    avatarRules(st, w);
    nameRules(st, w);
    textRules(st, w);
    resultRules(st, w, keyframe);
    speakerRules(st, w);
    motionRules(st, w, keyframe);
    hoverRules(st, w);
    guideRules(st, w, keyframe);

    for (const [name, body] of keyframes) w.raw(`@keyframes ${name} { ${body} }`);
    return w.out.join("\n") + "\n";
  }

  window.ChatCss = { build, SEL, PART, rgba, weightOf, family, contrastText };
})();
