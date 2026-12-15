/*
 * Fixate Reader for Chrome and Safari: a full-page reader overlay (like
 * Safari's Reader) built from Mozilla Readability, with bionic fixation
 * points, an Aa settings panel and read-aloud. Injected on demand by
 * background.js, which then calls window.__fixateReader.<command>().
 */
(() => {
  "use strict";
  if (window.__fixateReader) return;

  const api = typeof browser !== "undefined" ? browser : chrome;

  const DEFAULTS = { fontSize: 20, theme: "auto", bionic: true, ratio: 0.5, font: "inter", width: "medium" };
  const settings = { ...DEFAULTS };
  const FONTS = {
    inter: '"Fixate Inter", "Inter", -apple-system, system-ui, sans-serif',
    serif: 'ui-serif, "New York", "Iowan Old Style", Charter, Georgia, serif',
    system: '-apple-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", sans-serif',
  };
  const WIDTHS = { narrow: "30em", medium: "36em", wide: "46em" };
  const SIZE_MIN = 14;
  const SIZE_MAX = 36;

  let reader = null;

  // Tells page-tone.js (Chrome build) to re-measure, so the toolbar icon
  // contrasts with the reader's background rather than the page under it.
  // Both scripts share the extension's isolated world, so this is a direct
  // call the page itself can't observe (a DOM event would be visible to it).
  const toneChanged = () => { if (typeof window.__fixateToneRecheck === "function") window.__fixateToneRecheck(); };
  let inPlace = false;
  let observer = null;

  // ---------- settings ----------

  const ready = (async () => {
    try {
      const stored = await api.storage.local.get(Object.keys(DEFAULTS));
      for (const k of Object.keys(DEFAULTS)) if (stored[k] !== undefined) settings[k] = stored[k];
    } catch (_) {}
  })();

  function save(patch) {
    applySettings(patch);
    try { api.storage.local.set(patch); } catch (_) {}
  }

  function applySettings(patch) {
    const ratioBefore = settings.ratio;
    Object.assign(settings, patch);
    if (settings.ratio !== ratioBefore) {
      if (inPlace) Fixate.setRatio(document.body, settings.ratio);
      if (reader) Fixate.setRatio(reader.main, settings.ratio);
    }
    if (reader) reader.applyLook();
  }

  // Keep every open tab in step with changes made in another one.
  api.storage.onChanged.addListener((changes, area) => {
    if (area && area !== "local") return;
    const patch = {};
    for (const [k, v] of Object.entries(changes)) if (k in DEFAULTS && v.newValue !== undefined) patch[k] = v.newValue;
    if (Object.keys(patch).length) applySettings(patch);
  });

  // ---------- bionic in place on the live page ----------

  function enableInPlace() {
    if (inPlace) return;
    inPlace = true;
    Fixate.apply(document.body, { ratio: settings.ratio, preserve: true }).then(observe);
  }

  function disableInPlace() {
    inPlace = false;
    if (observer) observer.disconnect();
    observer = null;
    Fixate.remove(document.body);
  }

  // Infinite scroll and client-rendered pages add text later.
  function observe() {
    if (!inPlace || observer) return;
    let pending = new Set();
    let timer = null;
    observer = new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          const el = n.nodeType === 1 ? n : n.parentElement;
          if (!el || el.closest("fx-w, fx-t") || el.closest("#fixate-reader-host")) continue;
          pending.add(el);
        }
      }
      if (pending.size && !timer) {
        timer = setTimeout(() => {
          const batch = pending;
          pending = new Set();
          timer = null;
          if (!observer) return;
          observer.disconnect();
          for (const el of batch) if (el.isConnected) Fixate.apply(el, { ratio: settings.ratio, sync: true, preserve: true });
          observer.observe(document.body, { childList: true, subtree: true });
        }, 300);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // ---------- reader overlay ----------

  async function readerCSS() {
    let css = "";
    try { css = await (await fetch(api.runtime.getURL("reader.css"))).text(); } catch (_) {}
    // reader.css styles a whole document; re-scope it to the shadow root.
    return css
      .replace(/:root\[([^\]]+)\]/g, ":host([$1])")
      .replace(/:root/g, ":host")
      .replace(/(^|\n)html\s*\{/g, "$1.fx-html {")
      .replace(/(^|\n)body\s*\{/g, "$1.fx-body {");
  }

  const OVERLAY_CSS = `
    :host { all: initial; position: fixed; inset: 0; z-index: 2147483647; display: block; }
    .fx-html { position: absolute; inset: 0; overflow-y: auto; overscroll-behavior: contain; outline: none; }
    .fx-body { min-height: 100%; }
    .fx-body main { padding: 76px 32px 160px; transition: max-width .2s ease; }
    .fx-body h1.fx-title { font-size: 1.55em; line-height: 1.18; letter-spacing: -0.02em; font-weight: 700; margin: 6px 0 12px; }
    .fx-site a { color: inherit; text-decoration: none; }
    .fx-site a:hover { text-decoration: underline; }
    #content a:hover { text-decoration: underline; }

    .fx-progress {
      position: absolute; top: 0; left: 0; height: 3px; width: 100%; transform-origin: 0 50%;
      transform: scaleX(0); background: var(--link); opacity: .55; pointer-events: none;
    }

    .fx-tools {
      position: absolute; top: 16px; right: 28px; display: flex; gap: 2px; align-items: center;
      padding: 4px; border-radius: 999px;
      background: color-mix(in srgb, var(--bg) 80%, transparent);
      -webkit-backdrop-filter: blur(20px) saturate(1.6); backdrop-filter: blur(20px) saturate(1.6);
      box-shadow: 0 4px 18px rgba(0,0,0,.12), inset 0 0 0 0.5px var(--rule);
      font: 600 14px "Fixate Inter", -apple-system, system-ui, sans-serif; color: var(--text);
      opacity: .6; transition: opacity .2s ease;
    }
    .fx-tools:hover, .fx-tools:focus-within, :host(.fx-reading) .fx-tools, :host(.fx-panel-open) .fx-tools { opacity: 1; }
    .fx-tools button {
      all: unset; box-sizing: border-box; cursor: pointer; min-width: 36px; height: 36px; padding: 0 10px;
      border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
      color: var(--text); font: inherit;
    }
    .fx-tools [hidden] { display: none; }
    .fx-tools button:hover, .fx-tools button[aria-expanded="true"] { background: var(--quote); }
    .fx-tools button:focus-visible { outline: 2px solid var(--link); outline-offset: -2px; }
    .fx-tools button.fx-dim { opacity: .4; }
    .fx-tools svg { width: 18px; height: 18px; fill: currentColor; }
    .fx-aa { font-size: 15px; letter-spacing: -0.02em; }
    .fx-aa small { font-size: 11px; }
    .fx-sep { width: 1px; height: 20px; background: var(--rule); margin: 0 2px; }
    .fx-hint { font-weight: 400; font-size: 12px; color: var(--muted); padding: 0 6px; display: none; }
    :host(.fx-reading) .fx-hint { display: inline; }

    .fx-panel {
      position: absolute; top: 64px; right: 28px; width: 292px; padding: 14px; border-radius: 16px;
      background: var(--bg); color: var(--text); display: grid; gap: 12px;
      box-shadow: 0 14px 44px rgba(0,0,0,.2), inset 0 0 0 0.5px var(--rule);
      font: 500 13px "Fixate Inter", -apple-system, system-ui, sans-serif;
    }
    .fx-panel[hidden] { display: none; }
    .fx-panel button { all: unset; box-sizing: border-box; cursor: pointer; text-align: center; font: inherit; }
    .fx-panel button:focus-visible { outline: 2px solid var(--link); outline-offset: -2px; }
    .fx-label { color: var(--muted); font-size: 12px; margin: 0 0 -6px 2px; }
    .fx-size { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; background: var(--quote); border-radius: 10px; }
    .fx-size button { padding: 6px 0; border-radius: 10px; line-height: 28px; }
    .fx-size button:hover { background: var(--quote); }
    .fx-size .fx-a-s { font-size: 13px; }
    .fx-size .fx-a-l { font-size: 21px; }
    .fx-size-val { color: var(--muted); font-variant-numeric: tabular-nums; min-width: 5ch; text-align: center; }
    .fx-themes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    .fx-themes button {
      height: 40px; border-radius: 10px; font-size: 12px; font-weight: 600;
      box-shadow: inset 0 0 0 1px rgba(127,127,127,.28);
    }
    .fx-themes [data-v="light"] { background: #ffffff; color: #252528; }
    .fx-themes [data-v="sepia"] { background: #fbf6ec; color: #3a2e22; }
    .fx-themes [data-v="dark"] { background: #2c2c2e; color: #e8e8ea; }
    .fx-themes [data-v="auto"] { background: linear-gradient(135deg, #ffffff 50%, #2c2c2e 50%); color: #fff; }
    .fx-themes [data-v="auto"] span { mix-blend-mode: difference; }
    .fx-themes button.fx-sel { box-shadow: inset 0 0 0 2px var(--link); }
    .fx-seg { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; background: var(--quote); border-radius: 10px; padding: 2px; }
    .fx-seg button { padding: 7px 0; border-radius: 8px; color: var(--muted); }
    .fx-seg button:hover { color: var(--text); }
    .fx-seg button.fx-sel { background: var(--bg); color: var(--text); box-shadow: 0 1px 3px rgba(0,0,0,.14); }
    .fx-seg [data-v="inter"] { font-family: "Fixate Inter", -apple-system, sans-serif; }
    .fx-seg [data-v="serif"] { font-family: ui-serif, "New York", Georgia, serif; font-size: 14px; }
    .fx-seg [data-v="system"] { font-family: -apple-system, system-ui, "Segoe UI", sans-serif; }
    .fx-keys { color: var(--muted); font-size: 11px; line-height: 1.5; font-weight: 400; margin: 2px 2px 0; }
    .fx-keys kbd { font: inherit; font-weight: 600; color: var(--text); }

    .fx-empty { padding: 34vh 24px 0; text-align: center; color: var(--muted); font: 17px/1.5 "Fixate Inter", -apple-system, system-ui, sans-serif; }
    .fx-empty button { all: unset; cursor: pointer; margin-top: 14px; padding: 8px 16px; border-radius: 999px; background: var(--quote); color: var(--text); font-weight: 600; }

    @media (max-width: 640px) {
      .fx-body main { padding: 68px 20px 140px; }
      .fx-tools, .fx-panel { right: 12px; }
    }
    @media print {
      .fx-tools, .fx-panel, .fx-progress { display: none; }
    }
  `;

  const ICONS = {
    close: '<svg viewBox="0 0 24 24"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>',
  };

  const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function ensureInter() {
    if (document.getElementById("fixate-inter-face")) return;
    const st = document.createElement("style");
    st.id = "fixate-inter-face";
    st.textContent = `@font-face{font-family:"Fixate Inter";src:url("${api.runtime.getURL("Inter.ttf")}") format("truetype");font-weight:100 900;font-style:normal;font-display:swap}`;
    (document.head || document.documentElement).appendChild(st);
  }

  function extract() {
    try {
      const clone = document.cloneNode(true);
      // Keep our own markup (and in-place bionic wrappers) out of the article.
      clone.querySelectorAll("#fixate-reader-host, #fixate-inter-face, #fixate-core-style").forEach((n) => n.remove());
      clone.querySelectorAll("fx-w").forEach((w) => w.replaceWith(clone.createTextNode(w.textContent)));
      if (clone.body) clone.body.normalize();
      return new Readability(clone, { charThreshold: 250 }).parse();
    } catch (_) {
      return null;
    }
  }

  function panelHTML() {
    const seg = (key, items) =>
      `<div class="fx-seg" role="radiogroup" data-k="${key}">${items
        .map(([v, label]) => `<button role="radio" data-v="${v}">${label}</button>`)
        .join("")}</div>`;
    return `
      <div class="fx-size">
        <button data-a="smaller" class="fx-a-s" aria-label="Smaller text">A</button>
        <span class="fx-size-val"></span>
        <button data-a="larger" class="fx-a-l" aria-label="Larger text">A</button>
      </div>
      <div class="fx-themes" role="radiogroup" data-k="theme" aria-label="Theme">
        <button role="radio" data-v="auto"><span>Auto</span></button>
        <button role="radio" data-v="light">Light</button>
        <button role="radio" data-v="sepia">Sepia</button>
        <button role="radio" data-v="dark">Dark</button>
      </div>
      <div class="fx-label">Font</div>
      ${seg("font", [["inter", "Inter"], ["serif", "Serif"], ["system", "System"]])}
      <div class="fx-label">Line width</div>
      ${seg("width", [["narrow", "Narrow"], ["medium", "Medium"], ["wide", "Wide"]])}
      <div class="fx-label">Fixation strength</div>
      ${seg("ratio", [["0.35", "Light"], ["0.5", "Medium"], ["0.65", "Strong"]])}
      <div class="fx-keys"><kbd>Esc</kbd> close · <kbd>B</kbd> bionic · <kbd>+</kbd>/<kbd>−</kbd> size · <kbd>P</kbd> read aloud</div>`;
  }

  let opening = null;
  function openReader() {
    if (reader) return Promise.resolve();
    if (!opening) opening = buildReader().finally(() => { opening = null; });
    return opening;
  }

  async function buildReader() {
    await ready;
    ensureInter();

    const host = document.createElement("div");
    host.id = "fixate-reader-host";
    host.setAttribute("data-fixate-skip", "");
    const shadow = host.attachShadow({ mode: "open" });
    const css = await readerCSS();
    shadow.innerHTML = `
      <style>${css}</style><style>${OVERLAY_CSS}</style>
      <div class="fx-html" tabindex="-1"><div class="fx-body"></div></div>
      <div class="fx-progress"></div>
      <div class="fx-tools" role="toolbar" aria-label="Reader">
        <span class="fx-hint">Click a word to jump</span>
        <button data-a="play" aria-label="Read aloud" title="Read aloud (P)">${ICONS.play}</button>
        <button data-a="stop" aria-label="Stop reading" title="Stop" hidden>${ICONS.stop}</button>
        <button data-a="bionic" aria-label="Bionic reading" title="Bionic reading (B)" aria-pressed="true">Bi</button>
        <button data-a="panel" class="fx-aa" aria-label="Appearance" title="Appearance" aria-expanded="false"><small>A</small>A</button>
        <span class="fx-sep"></span>
        <button data-a="close" aria-label="Close reader" title="Close reader (Esc)">${ICONS.close}</button>
      </div>
      <div class="fx-panel" role="dialog" aria-label="Appearance" hidden>${panelHTML()}</div>`;

    const scroller = shadow.querySelector(".fx-html");
    const body = shadow.querySelector(".fx-body");
    const panel = shadow.querySelector(".fx-panel");
    const progress = shadow.querySelector(".fx-progress");
    const tools = shadow.querySelector(".fx-tools");

    const article = extract();
    let main = null;
    if (!article || !article.content) {
      body.innerHTML = `<div class="fx-empty">No readable article found on this page.<br><button data-a="close">Back to page</button></div>`;
      tools.querySelectorAll('[data-a="play"], [data-a="bionic"]').forEach((b) => (b.hidden = true));
    } else {
      const minutes = Math.max(1, Math.round((article.length || 0) / 5 / 230));
      const site = article.siteName || location.hostname.replace(/^www\./, "");
      body.innerHTML = `<main>
        <header class="fx-header">
          <div class="fx-site" data-fixate-skip><a href="${esc(location.href)}">${esc(site)}</a></div>
          ${article.title ? `<h1 class="fx-title">${esc(article.title)}</h1>` : ""}
          <div class="fx-meta" data-fixate-skip>${article.byline ? `<span>${esc(article.byline)}</span>` : ""}<span>${minutes} min read</span></div>
        </header>
        <article id="content">${article.content}</article>
      </main>`;
      main = body.querySelector("main");
      const lang = article.lang || document.documentElement.lang;
      if (lang) main.lang = lang;
      // Article links leave the reader for a new tab, so the reader stays put.
      main.querySelectorAll("#content a[href]").forEach((a) => {
        if (a.getAttribute("href").startsWith("#")) return;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      });
    }

    const prev = {
      htmlOverflow: document.documentElement.style.overflow,
      bodyOverflow: document.body ? document.body.style.overflow : "",
      focus: document.activeElement,
    };
    document.documentElement.appendChild(host);
    document.documentElement.style.overflow = "hidden";
    if (document.body) document.body.style.overflow = "hidden";

    const speech = main ? createSpeech(main, host, tools) : null;

    function onScroll() {
      const max = scroller.scrollHeight - scroller.clientHeight;
      progress.style.transform = `scaleX(${max > 0 ? Math.min(1, scroller.scrollTop / max) : 0})`;
    }
    scroller.addEventListener("scroll", onScroll, { passive: true });

    function setPanel(open) {
      panel.hidden = !open;
      host.classList.toggle("fx-panel-open", open);
      tools.querySelector('[data-a="panel"]').setAttribute("aria-expanded", String(open));
      if (!open) scroller.focus({ preventScroll: true });
    }

    function setSize(n) {
      save({ fontSize: Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(n))) });
    }

    function onKey(e) {
      // While the reader is up, the page underneath shouldn't react to keys.
      e.stopPropagation();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const inField = e.composedPath().some((n) => n && n.tagName && /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName));
      if (e.key === "Escape") {
        e.preventDefault();
        if (!panel.hidden) setPanel(false);
        else if (speech && speech.active()) speech.stop();
        else close();
        return;
      }
      if (inField) return;
      const k = e.key.toLowerCase();
      if (k === "b" && main) save({ bionic: !settings.bionic });
      else if (k === "p" && speech) speech.toggle();
      else if (e.key === "+" || e.key === "=") setSize(settings.fontSize + 1);
      else if (e.key === "-" || e.key === "_") setSize(settings.fontSize - 1);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", stopKeys, true);
    window.addEventListener("keypress", stopKeys, true);

    function close() {
      if (!reader) return;
      if (speech) speech.stop();
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", stopKeys, true);
      window.removeEventListener("keypress", stopKeys, true);
      host.remove();
      document.documentElement.style.overflow = prev.htmlOverflow;
      if (document.body) document.body.style.overflow = prev.bodyOverflow;
      if (prev.focus && prev.focus.focus) try { prev.focus.focus({ preventScroll: true }); } catch (_) {}
      reader = null;
      toneChanged();
    }

    reader = {
      host,
      main: main || body,
      close,
      applyLook() {
        host.setAttribute("data-theme", settings.theme);
        body.style.fontSize = settings.fontSize + "px";
        body.style.fontFamily = FONTS[settings.font] || FONTS.inter;
        if (main) main.style.maxWidth = WIDTHS[settings.width] || WIDTHS.medium;
        Fixate.setEnabled(body, settings.bionic);
        toneChanged();
        const bi = tools.querySelector('[data-a="bionic"]');
        bi.classList.toggle("fx-dim", !settings.bionic);
        bi.setAttribute("aria-pressed", String(!!settings.bionic));
        shadow.querySelector(".fx-size-val").textContent = settings.fontSize + " px";
        panel.querySelectorAll("[data-k]").forEach((group) => {
          const cur = String(settings[group.getAttribute("data-k")]);
          group.querySelectorAll("button").forEach((b) => {
            const sel = b.getAttribute("data-v") === cur;
            b.classList.toggle("fx-sel", sel);
            b.setAttribute("aria-checked", String(sel));
          });
        });
      },
    };
    reader.applyLook();
    if (main) Fixate.apply(main, { ratio: settings.ratio, styleTarget: shadow, sync: true });

    shadow.addEventListener("click", (e) => {
      const b = e.target.closest && e.target.closest("button");
      if (!panel.hidden && !e.composedPath().includes(panel) && !(b && b.getAttribute("data-a") === "panel")) setPanel(false);
      if (!b) return;
      const a = b.getAttribute("data-a");
      const group = b.parentElement && b.parentElement.getAttribute("data-k");
      if (group) {
        const v = b.getAttribute("data-v");
        save({ [group]: group === "ratio" ? Number(v) : v });
        return;
      }
      if (a === "close") close();
      else if (a === "panel") setPanel(panel.hidden);
      else if (a === "bionic") save({ bionic: !settings.bionic });
      else if (a === "play" && speech) speech.toggle();
      else if (a === "stop" && speech) speech.stop();
      else if (a === "smaller") setSize(settings.fontSize - 1);
      else if (a === "larger") setSize(settings.fontSize + 1);
    });

    scroller.focus({ preventScroll: true });
  }

  function stopKeys(e) {
    e.stopPropagation();
  }

  /** Web Speech read-aloud with per-word highlighting via boundary events. */
  function createSpeech(main, host, tools) {
    const synth = window.speechSynthesis;
    if (!synth) {
      tools.querySelector('[data-a="play"]').hidden = true;
      return null;
    }
    let blocks = null;
    let block = 0;
    let token = 0;
    let playing = false;
    let active = false;
    const playBtn = tools.querySelector('[data-a="play"]');
    const stopBtn = tools.querySelector('[data-a="stop"]');
    const lang = main.lang || document.documentElement.lang || navigator.language;

    // Privacy: only on-device voices. Browsers also offer network voices
    // (Chrome's "Google …" voices) that send the text to a server to be spoken;
    // without an explicit voice, Chrome may pick one of those for the language.
    let voice = null;
    function pickVoice() {
      const local = synth.getVoices().filter((v) => v.localService);
      const base = (lang || "").toLowerCase().split("-")[0];
      voice =
        local.find((v) => v.lang.toLowerCase() === (lang || "").toLowerCase()) ||
        local.find((v) => v.lang.toLowerCase().split(/[-_]/)[0] === base) ||
        local.find((v) => v.default) ||
        local[0] ||
        null;
      // Voices load late; once they have, hide read-aloud if none is on-device.
      if (synth.getVoices().length) playBtn.hidden = !voice;
    }
    pickVoice();
    synth.addEventListener("voiceschanged", pickVoice);

    function render() {
      playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;
      playBtn.setAttribute("aria-label", playing ? "Pause" : "Read aloud");
      stopBtn.hidden = !active;
      host.classList.toggle("fx-reading", active);
      main.classList.toggle("fx-seek", active);
    }

    function speakFrom(b, k) {
      const my = ++token;
      synth.cancel();
      if (b >= blocks.length) return stop();
      block = b;
      const blk = blocks[b];
      const base = blk.starts[k] || 0;
      if (!voice) pickVoice();
      if (!voice) return stop(); // No on-device voice: never fall back to a network one.
      const u = new SpeechSynthesisUtterance(blk.text.slice(base));
      u.voice = voice;
      u.lang = voice.lang;
      u.onboundary = (e) => {
        if (my !== token || e.name === "sentence") return;
        const off = e.charIndex + base;
        let i = 0;
        while (i + 1 < blk.starts.length && blk.starts[i + 1] <= off) i++;
        Fixate.highlight(main, blk.first + i, true);
      };
      u.onend = () => { if (my === token && playing) speakFrom(b + 1, 0); };
      Fixate.highlight(main, blk.first + k, true);
      synth.speak(u);
      playing = true;
      active = true;
      render();
    }

    function playFromWord(index) {
      blocks = blocks || Fixate.speechBlocks(main);
      if (!blocks.length) return;
      let b = blocks.findIndex((x) => index >= x.first && index < x.first + x.starts.length);
      if (b < 0) b = 0;
      speakFrom(b, Math.max(0, index - blocks[b].first));
    }

    function toggle() {
      if (playing) { synth.pause(); playing = false; render(); return; }
      if (active && synth.paused) { synth.resume(); playing = true; render(); return; }
      blocks = blocks || Fixate.speechBlocks(main);
      if (blocks.length) speakFrom(active ? block : 0, 0);
    }

    function stop() {
      token++;
      synth.cancel();
      playing = false;
      active = false;
      Fixate.highlight(main, -1);
      render();
    }

    main.addEventListener("click", (e) => {
      if (!active) return;
      const w = e.target.closest && e.target.closest("fx-w");
      if (!w) return;
      e.preventDefault();
      e.stopPropagation();
      playFromWord(Number(w.getAttribute("data-i")));
    }, true);

    return { toggle, stop, active: () => active };
  }

  // ---------- commands (called by background.js) ----------

  window.__fixateReader = {
    open: () => openReader(),
    close: () => { if (reader) reader.close(); },
    toggle: () => (reader ? reader.close() : openReader()),
    toggleInPlace: async () => {
      await ready;
      if (inPlace) disableInPlace();
      else enableInPlace();
    },
  };
})();
