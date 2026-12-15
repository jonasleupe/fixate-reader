/*
 * Chrome build only. Browsers like Dia tint their toolbar from the page, so
 * the toolbar icon has to contrast with the page, not with the OS theme.
 * Reads the background along the top edge of the page (what the toolbar sits
 * next to) and reports whether a black or white icon has more contrast.
 * Reads colors only; never page text.
 */
(() => {
  if (window.__fixateTone) return;
  window.__fixateTone = true;

  const probe = document.createElement("canvas").getContext("2d");
  const rgba = (css) => {
    const m = css && css.match(/rgba?\(([^)]+)\)/);
    if (m) {
      const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      return { r, g, b, a };
    }
    if (!css) return null;
    // Hex or named color (theme-color meta): let canvas normalize it.
    probe.fillStyle = "#000"; probe.fillStyle = css;
    const hex = probe.fillStyle;
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return rgba(hex);
    return { r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16), a: 1 };
  };

  // First mostly-opaque background behind a point, walking up from the topmost
  // element. Descends into open shadow roots, so overlays built that way (the
  // Fixate reader view, web components) are measured, not the page beneath.
  const backgroundAt = (x, y) => {
    let el = document.elementFromPoint(x, y);
    while (el && el.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    for (; el; el = el.parentElement || (el.parentNode && el.parentNode.host) || null) {
      const c = rgba(getComputedStyle(el).backgroundColor);
      if (c && c.a >= 0.5) return c;
    }
    return null;
  };

  const canvasDefault = () => {
    const scheme = getComputedStyle(document.documentElement).colorScheme || "";
    const dark = scheme.includes("dark") && (!scheme.includes("light") || matchMedia("(prefers-color-scheme: dark)").matches);
    return dark ? { r: 18, g: 18, b: 18 } : { r: 255, g: 255, b: 255 };
  };

  const themeColor = () => {
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
      if (!m.media || matchMedia(m.media).matches) return rgba(m.content);
    }
    return null;
  };

  // WCAG relative luminance.
  const luminance = ({ r, g, b }) => {
    const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };

  let last = null;
  const report = () => {
    if (!document.documentElement || document.visibilityState === "hidden") return;
    const w = innerWidth;
    const samples = [w * 0.1, w * 0.5, w * 0.9].map((x) => backgroundAt(x, 2)).filter(Boolean);
    const colors = samples.length ? samples : [themeColor() || canvasDefault()];
    const L = colors.reduce((s, c) => s + luminance(c), 0) / colors.length;
    // White wins when its contrast ratio beats black's: (1.05)/(L+.05) > (L+.05)/.05  ⇔  L < ~0.179.
    const dark = 1.05 / (L + 0.05) > (L + 0.05) / 0.05;
    if (dark === last) return;
    last = dark;
    chrome.runtime.sendMessage({ type: "fixate-page-tone", dark }).catch(() => {});
  };

  let timer;
  const soon = (ms = 150) => { clearTimeout(timer); timer = setTimeout(report, ms); };

  report();
  addEventListener("load", () => soon());
  addEventListener("pageshow", () => { last = null; soon(); });
  addEventListener("resize", () => soon(300));
  addEventListener("scroll", () => soon(400), { passive: true });
  document.addEventListener("visibilitychange", () => { last = null; soon(); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => soon());
  // reader.js calls this when the reader view opens, closes or changes theme
  // (same isolated world; not visible to the page). Waits out the reader's
  // 0.2 s background transition before sampling.
  window.__fixateToneRecheck = () => soon(260);
  // Pages that restyle themselves (dark-mode toggles, single-page apps).
  new MutationObserver(() => soon(250)).observe(document.documentElement, {
    attributes: true, attributeFilter: ["class", "style", "data-theme"], subtree: false,
  });
  if (document.body) new MutationObserver(() => soon(250)).observe(document.body, { attributes: true, attributeFilter: ["class", "style"] });
  setTimeout(report, 1500);
})();
