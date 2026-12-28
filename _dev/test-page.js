// node _dev/test-page.js  - works the page like a user and checks what the preview shows. No server is needed.
// Needs Playwright (npm i playwright; NODE_PATH may point to where it is). CHANNEL=msedge uses the installed Edge.
// The preview stands in for CCFOLIA's chat page (mock.v1.js), virtual list included. Whether CCFOLIA itself still looks
// like that has to be seen on a real /chat page.
"use strict";
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const URL = "http://localhost/chat-window-maker/"; // never asked for: the files are handed over from ROOT
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml" };
const SAVE_KEY = "ccf-chatwindow-maker.state";
let failed = 0, passed = 0, browser = null;
const errors = [], reports = [];

async function open(title, { opts, query, state } = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, locale: "ja-JP" }, opts));
  ctx.setDefaultTimeout(4000);
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(title + ": " + e));
  page.on("console", m => { if (m.type() === "error") errors.push(title + ": " + m.text()); });
  page.on("dialog", d => d.accept());
  await page.route("**/*", route => {
    const url = new globalThis.URL(route.request().url());
    if (url.hostname !== "localhost") return route.fulfill({ body: "", contentType: "text/css" }); // Google Fonts
    const name = url.pathname.replace("/chat-window-maker/", "") || "index.html";
    return route.fulfill({ body: fs.readFileSync(path.join(ROOT, name)), contentType: TYPES[path.extname(name)] || "application/octet-stream" });
  });
  await page.addInitScript(() => { window.__clip = null; navigator.clipboard.writeText = async text => { window.__clip = text; }; });
  if (state) await page.addInitScript(([key, value]) => { if (!localStorage.getItem(key)) localStorage.setItem(key, value); }, [SAVE_KEY, JSON.stringify(state)]);
  await page.goto(URL + (query || ""));
  await page.waitForFunction(() => document.querySelector("#preview").contentDocument.querySelector("[data-index]"));

  const lines = [];
  reports.push({ title, lines });
  const ok = (name, cond, extra) => {
    if (cond) passed++; else failed++;
    lines.push((cond ? "✓ " : "✗ ") + name + (!cond && extra !== undefined ? "\n    " + JSON.stringify(extra) : ""));
  };
  const tidy = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  return {
    page, ok, tidy,
    same: (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want }),
    tab: name => page.click(`[data-tab="${name}"]`),
    // what the preview shows, message by message
    shown: async () => {
      await tidy();
      return page.evaluate(() => {
        const doc = document.querySelector("#preview").contentDocument, win = doc.defaultView, seen = e => e && win.getComputedStyle(e).display !== "none";
        const panel = doc.querySelector(".MuiDrawer-paper").getBoundingClientRect();
        return [...doc.querySelectorAll("[data-index]")].filter(seen).map(e => {
          const item = e.querySelector(".MuiListItem-root"), name = e.querySelector(".MuiListItemText-primary"), icon = e.querySelector(".MuiListItemAvatar-root"), body = e.querySelector("p");
          const at = icon && seen(icon) ? icon.getBoundingClientRect() : null, b = body.getBoundingClientRect();
          const nameHidden = !name.textContent || win.getComputedStyle(name).fontSize === "0px" || win.getComputedStyle(name).visibility === "hidden";
          return { i: +e.dataset.index, name: nameHidden ? "" : name.firstChild.nodeValue, icon: !at ? "" : at.x + at.width / 2 > b.x + b.width / 2 ? "right" : "left",
            center: Math.abs(b.x + b.width / 2 - panel.x - panel.width / 2) < 12 && win.getComputedStyle(body).textAlign === "center", text: body.textContent.slice(0, 12), h: Math.round(item.getBoundingClientRect().height) };
        });
      });
    },
    value: (sel, v) => page.$eval(sel, (e, x) => { e.value = x; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, v),
    close: () => ctx.close(),
  };
}

const parts = {
  // The latest N messages for every design, count and length of the log: the list of CCFOLIA draws only what is near its visible range.
  async latest() {
    const { page, same, close } = await open("the latest N messages are there");
    const bad = await page.evaluate(() => {
      const doc = document.querySelector("#preview").contentDocument, win = doc.defaultView, out = [];
      for (const design of Object.keys(ChatPresets.DESIGNS)) for (const n of [1, 10, 11, 20, 30]) for (const count of [3, 60, 150]) for (const long of [true, false]) {
        const st = ChatModel.defaultState();
        ChatModel.applyDesign(st, design);
        Object.assign(st.list, { count: n, diceOnly: false, noDice: false, hideSystem: false });
        const msg = i => ({ id: i + 1, who: "kp", kind: "chat", text: long && i % 7 === 3 ? "長い描写の文です。".repeat(40) : "短い発言 " + i, time: "" });
        const list = Array.from({ length: count }, (_, i) => msg(i)), css = ChatCss.build(st, {}).replace(/@import[^\n]*\n/g, "");
        win.__ccf = undefined;
        doc.querySelector(".ccf-vouter").replaceChildren();
        ChatMock.update(doc, { css, tab: "main", messages: list });
        ChatMock.update(doc, { css, tab: "main", messages: list.concat(msg(count), msg(count + 1)) });
        const on = [...doc.querySelectorAll("[data-index]")].filter(e => win.getComputedStyle(e).display !== "none").map(e => +e.dataset.index);
        if (on[on.length - 1] !== count + 1 || on.length !== Math.min(n, count + 2)) out.push([design, n, count, long, on.length + " shown, last " + on[on.length - 1]].join(" "));
      }
      return out;
    });
    same("all of them", bad, []);
    await close();
  },

  async speakers() {
    const { page, ok, same, tab, shown, value, tidy, close } = await open("speakers");
    await page.selectOption("#design", "messenger");
    await page.click("#applyDesign");
    await tab("speakers");
    const before = await shown();
    ok("everyone is on the left at first", before.length > 3 && before.every(m => m.icon === "left" && m.name), before);
    await page.click("#addSpeaker");
    let now = await shown();
    const mine = now.filter(m => m.name === "朝霧 ひなた");
    ok("the first speaker goes to the right, the others stay", mine.length > 0 && now.every(m => (m.icon === "right") === (m.name === "朝霧 ひなた")), now);
    await page.click("#addSpeaker");
    now = await shown();
    ok("the second one is narration: no name, no icon, in the center", now.some(m => !m.name) && now.filter(m => !m.name).every(m => !m.icon && m.center), now);
    ok("narration starts without a box", !(await page.isChecked('[data-bind="speakers.list.1.recolor"]')));

    await value('[data-bind="speakers.list.0.name"]', "アリス & <ボブ>");
    now = await shown();
    ok("the preview takes the name as typed", now.some(m => m.name === "アリス & <ボブ>" && m.icon === "right"), now);
    ok("and so does the list of who sends", (await page.$$eval("#customWho option", l => l.map(o => o.textContent))).includes("アリス & <ボブ>"));
    await value('[data-hex="speakers.list.0.color"]', "2196F3");
    same("a code without # is read", [await page.inputValue('[data-bind="speakers.list.0.color"]'), await page.inputValue('[data-hex="speakers.list.0.color"]')], ["#2196f3", "#2196f3"]);
    now = await shown();
    ok("another color, the same person in the preview", now.some(m => m.name === "アリス & <ボブ>" && m.icon === "right"), now);
    await value('[data-hex="speakers.list.0.color"]', "#21");
    same("half a code changes nothing", await page.inputValue('[data-hex="speakers.list.0.color"]'), "#2196f3");
    await tidy();
    ok("the CSS asks for that color", (await page.inputValue("#cssOut")).includes('[style*="rgb(33, 150, 243)"]'));

    await page.selectOption('[data-bind="speakers.list.0.look"]', "hide");
    now = await shown();
    ok("hidden: gone from the window, which still fills up", !now.some(m => m.name === "アリス & <ボブ>") && now.length >= 3, now);
    await page.selectOption('[data-bind="speakers.list.0.look"]', "right");
    await page.check('[data-bind="speakers.only"]');
    now = await shown();
    ok("only the listed ones", now.length > 0 && now.every(m => !m.name || m.name === "アリス & <ボブ>"), now);
    await page.uncheck('[data-bind="speakers.only"]');

    ok("no warning while the colors differ", await page.isHidden("#speakerWarn"));
    await value('[data-hex="speakers.list.1.color"]', "#2196f3");
    ok("a warning when two have the same color", await page.isVisible("#speakerWarn"));
    await page.click("#undo");
    ok("undo takes the color back", await page.isHidden("#speakerWarn"));

    await page.click('[data-speaker-copy="0"]');
    const css = await page.evaluate(() => window.__clip);
    ok("the CSS for one speaker asks for that speaker only", /:nth-last-child\(-n\+\d+ of [^{]*rgb\(33, 150, 243\)/.test(css) && new Set(css.match(/\[style\*="rgb\([^)]*\)"\]/g)).size === 1, css.match(/\[style\*="rgb\([^)]*\)"\]/g));
    await page.click("#addSpeaker");
    await page.click("#addSpeaker");
    await page.click("#addSpeaker");
    const looks = () => page.$$eval('[data-bind$=".look"]', l => l.map(e => e.value));
    same("five cards", await looks(), ["right", "narration", "right", "left", "left"]);
    await page.click('[data-speaker-remove="4"]');
    await page.click('[data-speaker-remove="0"]');
    same("the first and the last are removed, the others keep their looks", await looks(), ["narration", "right", "left"]);
    await page.waitForTimeout(600);
    await page.reload();
    same("kept after a reload", await looks(), ["narration", "right", "left"]);
    for (let i = 0; i < 12; i++) if (await page.isEnabled("#addSpeaker")) await page.click("#addSpeaker");
    same("twelve at most", [await page.$$eval(".speaker", l => l.length), await page.isDisabled("#addSpeaker")], [12, true]);
    await close();
  },

  // A message the window leaves out: the reason and a button under the "send" line, for every filter.
  async hidden() {
    const { page, ok, same, tab, shown, tidy, close } = await open("why a sent message does not show");
    const note = async () => { await tidy(); return await page.isVisible("#hiddenNote") ? page.textContent("#hiddenFix") : ""; };
    const last = async () => (await shown()).pop().text;
    const say = async text => { await page.fill("#customText", text); await page.click("#sendCustom"); };
    same("nothing at first", await note(), "");
    await say("こんにちは");
    same("the first design shows dice only", [await note(), await last()], ["ダイス以外も映す", "1D100<=55 【S"]);
    await page.click("#hiddenFix");
    same("the button shows the message", [await note(), await last(), await page.isChecked('[data-bind="list.diceOnly"]')], ["", "こんにちは", false]);
    await page.click("#undo");
    await tidy();
    ok("undo takes it back", await page.isChecked('[data-bind="list.diceOnly"]'));
    await page.click("#redo");
    await page.click('[data-send="system"]');
    same("system messages", await note(), "システムメッセージも映す");
    await page.click("#hiddenFix");
    same("they show", [await note(), await last()], ["", "[ 朝霧 ひなた ] S"]);
    await page.check('[data-bind="list.noDice"]');
    await page.click('[data-send="success"]');
    same("no dice", await note(), "ダイスの結果も映す");
    await page.uncheck('[data-bind="list.noDice"]');
    same("switching it by hand takes the note away too", await note(), "");

    await tab("speakers");
    await page.click("#addSpeaker");
    await page.check('[data-bind="speakers.only"]');
    await page.selectOption("#customWho", "kp");
    await say("KP の発言");
    same("only the listed speakers", await note(), "ほかの発言も映す");
    await page.click("#hiddenFix");
    same("everyone shows", [await note(), await last()], ["", "KP の発言"]);
    await page.selectOption('[data-bind="speakers.list.0.look"]', "hide");
    await page.selectOption("#customWho", "hinata");
    await say("隠した人");
    same("a hidden speaker", await note(), "この話し手を映す");
    await page.click("#hiddenFix");
    same("shows again", [await note(), await last()], ["", "隠した人"]);

    // The note must say what the CSS does: every mix of filters, speakers and kinds, for a message sent last.
    await tab("window");
    await page.selectOption("#design", "simple");
    await page.click("#applyDesign");
    const bad = [];
    for (const [d, n, s, only, look] of [0, 1].flatMap(d => [0, 1].flatMap(n => [0, 1].flatMap(s => [0, 1].flatMap(o => ["left", "hide"].map(l => [d, n, s, o, l])))))) {
      await page.evaluate(v => {
        const set = (path, on) => { const e = document.querySelector(`[data-bind="${path}"]`); if (e.type === "checkbox") e.checked = on; else e.value = on; e.dispatchEvent(new Event("change", { bubbles: true })); };
        set("list.diceOnly", !!v[0]); set("list.noDice", !!v[1]); set("list.hideSystem", !!v[2]); set("speakers.only", !!v[3]); set("speakers.list.0.look", v[4]);
      }, [d, n, s, only, look]);
      for (const kind of ["chat", "success", "system", "secret"]) {
        await page.click(`[data-send="${kind}"]`);
        await tidy();
        const [noted, seen] = await page.evaluate(() => {
          const doc = document.querySelector("#preview").contentDocument, all = doc.querySelectorAll("[data-index]");
          return [!document.querySelector("#hiddenNote").hidden, doc.defaultView.getComputedStyle(all[all.length - 1]).display !== "none"];
        });
        if (noted === seen) bad.push([d, n, s, only, look, kind, noted, seen].join(" "));
      }
    }
    same("the note and the window agree in all of them", bad, []);
    await close();
  },

  // Every look on every design: the preview must read all rules, and nothing may leave the window sideways.
  async designs() {
    const { page, same, close } = await open("speaker looks on every design");
    const bad = await page.evaluate(() => {
      const doc = document.querySelector("#preview").contentDocument, win = doc.defaultView, out = [];
      for (const design of Object.keys(ChatPresets.DESIGNS)) for (const look of ["right", "left", "narration"]) for (const recolor of [true, false]) for (const bare of [true, false]) {
        const st = ChatModel.defaultState();
        ChatModel.applyDesign(st, design);
        Object.assign(st.list, { count: 3, diceOnly: false, noDice: false });
        st.motion.enter = "none";
        st.speakers.list = [ChatModel.newSpeaker(st, { color: "#dddddd", look, recolor, bare })];
        const css = ChatCss.build(st, {}).replace(/@import[^\n]*\n/g, ""), name = [design, look, recolor, bare].join(" ");
        const sheet = new win.CSSStyleSheet();
        sheet.replaceSync(css);
        const written = (css.match(/^\}/gm) || []).length + (css.match(/^@keyframes .*\}$/gm) || []).length;
        if (sheet.cssRules.length !== written) out.push(name + ": " + written + " rules written, " + sheet.cssRules.length + " read");
        win.__ccf = undefined;
        doc.querySelector(".ccf-vouter").replaceChildren();
        const cast = Object.assign({}, ChatPresets.SPEAKERS, { kp: Object.assign({}, ChatPresets.SPEAKERS.kp, { color: "#dddddd" }) });
        ChatMock.update(doc, { css, cast, tab: "main", messages: [{ id: 1, who: "kp", kind: "chat", text: "短い発言", time: "21:00" }, { id: 2, who: "kp", kind: "chat", text: "窓の幅より長い発言です。".repeat(6), time: "21:01" }, { id: 3, who: "ren", kind: "chat", text: "ほかの人の発言", time: "21:02" }] });
        const list = doc.querySelector('[role="log"]').getBoundingClientRect();
        for (const p of doc.querySelectorAll("[data-index] p")) {
          const r = p.getBoundingClientRect();
          if (r.width < 20 || r.left < list.left - 1 || r.right > list.right + 1) out.push(name + ": the text is at " + Math.round(r.left) + "-" + Math.round(r.right) + " in " + Math.round(list.left) + "-" + Math.round(list.right));
        }
      }
      return out;
    });
    same("all of them", bad, []);
    await close();
  },

  async oldWork() {
    // As v1.17 kept it: no speakers, no guide, none of the newer bubble options.
    const { page, ok, same, tab, shown, tidy, close } = await open("work kept by an older version", { state: { design: "bubble", list: { count: 4 }, card: { style: "bubble", bg: "#ffffff" }, source: { room: "", w: 500, h: 460 } } });
    same("its settings are there", await page.inputValue('[data-bind="source.w"]'), "500");
    ok("the messages show", (await shown()).length === 4);
    await tab("obs");
    ok("the help for a wrong URL is on", await page.isChecked('[data-bind="guide.url"]') && (await page.inputValue("#cssOut")).includes("cw-guide"));
    await page.uncheck('[data-bind="guide.url"]');
    await tidy();
    ok("and can be turned off", !(await page.inputValue("#cssOut")).includes("cw-guide"));
    await close();
  },

  en: () => language("en"),
  ko: () => language("ko"),
};

async function language(lang) {
  const { page, same, tab, close } = await open(lang, { opts: { viewport: { width: 375, height: 780 } }, query: "?lang=" + lang });
  await tab("speakers");
  await page.click("#addSpeaker");
  await page.click("#addSpeaker");
  await tab("window");
  for (const design of await page.$$eval("#design option", l => l.map(o => o.value))) {
    await page.selectOption("#design", design);
    await page.click("#applyDesign");
  }
  const wide = [];
  for (const name of await page.$$eval("[data-tab]", l => l.map(b => b.dataset.tab))) {
    await tab(name);
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    if (w !== 375) wide.push(name + " " + w);
  }
  same("nothing left untranslated, nothing wider than a phone", [await page.evaluate(() => [...I18n.missing]), wide], [[], []]);
  await close();
}

(async () => {
  browser = await chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  const results = await Promise.allSettled(Object.values(parts).map(run => run()));
  for (const r of reports) console.log(`== ${r.title}\n${r.lines.join("\n")}`);
  Object.keys(parts).forEach((name, i) => { if (results[i].status === "rejected") { failed++; console.log(`✗ ${name} stopped: ${results[i].reason.stack.split("\n").slice(0, 12).join("\n")}`); } });
  if (errors.length) { failed++; console.log("✗ errors in the console\n    " + errors.join("\n    ")); }
  await browser.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
