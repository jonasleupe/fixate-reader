/*
 * Fixate Reader background: injects the reader on demand, only when the user
 * asks for it. (The Chrome build also runs page-tone.js everywhere, which reads
 * only the page's background color, to pick a toolbar icon that stands out.)
 */
const api = globalThis.browser ?? globalThis.chrome;
const FILES = ["Readability.js", "fixate.js", "reader.js"];

async function run(tabId, cmd) {
  const target = { tabId };
  try {
    const [probe] = await api.scripting.executeScript({ target, func: () => !!window.__fixateReader });
    if (!probe || !probe.result) await api.scripting.executeScript({ target, files: FILES });
    await api.scripting.executeScript({
      target,
      func: (c) => window.__fixateReader[c](),
      args: [cmd],
    });
  } catch (e) {
    // Browser-internal pages (chrome://, the Web Store, Safari settings) refuse scripts.
    console.warn("Fixate: cannot run on this page", e);
    try {
      await api.action.setBadgeText({ tabId, text: "×" });
      setTimeout(() => api.action.setBadgeText({ tabId, text: "" }), 1500);
    } catch (_) {}
  }
}

/*
 * Two modes, chosen in the options page or by right-clicking the toolbar icon:
 *   reader  — swap the page for the Fixate reader view
 *   inplace — keep the site exactly as it is and only add the bold fade
 * The toolbar button and Alt+Shift+R toggle whichever mode is chosen.
 */
const MODES = {
  reader: { cmd: "toggle", title: "Fixate Reader: reader view (Alt+Shift+R)" },
  inplace: { cmd: "toggleInPlace", title: "Fixate Reader: bold fade on this page (Alt+Shift+R)" },
};
const getMode = async () => {
  const { mode } = await api.storage.local.get("mode");
  return MODES[mode] ? mode : "reader";
};

async function showMode(mode) {
  try { api.action.setTitle({ title: MODES[mode].title }); } catch (_) {}
  for (const m of Object.keys(MODES)) {
    try { api.contextMenus.update(`mode-${m}`, { checked: m === mode }); } catch (_) {}
  }
}

api.action.onClicked.addListener(async (tab) => {
  if (tab && tab.id != null) run(tab.id, MODES[await getMode()].cmd);
});

// Promise style: Safari's `browser` API skips callbacks; Chrome MV3 returns promises too.
async function createMenus() {
  try {
    await api.contextMenus.removeAll();
    const mode = await getMode();
    // Page right-click: either mode on demand, whatever the toolbar does.
    api.contextMenus.create({ id: "reader", title: "Open in Fixate Reader", contexts: ["page", "selection"] });
    api.contextMenus.create({ id: "inplace", title: "Toggle bold fade on this page", contexts: ["page", "selection"] });
    // Toolbar icon right-click: what the button does.
    api.contextMenus.create({ id: "mode-reader", type: "radio", title: "Click opens: Reader view", contexts: ["action"], checked: mode === "reader" });
    api.contextMenus.create({ id: "mode-inplace", type: "radio", title: "Click opens: Keep site style", contexts: ["action"], checked: mode === "inplace" });
    showMode(mode);
  } catch (e) {
    console.warn("Fixate: could not create menus", e);
  }
}
api.runtime.onInstalled.addListener(createMenus);
api.runtime.onStartup.addListener(async () => showMode(await getMode()));

api.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.mode) showMode(MODES[changes.mode.newValue] ? changes.mode.newValue : "reader");
});

/*
 * Toolbar icon contrast (Chrome build; Safari tints its monochrome icon itself
 * and has neither the offscreen API nor page-tone.js).
 *
 * Browsers like Dia tint their toolbar from the page, so each tab's icon
 * follows its page: page-tone.js reports whether black or white contrasts
 * more with the page's top edge, and that tab gets that icon.
 * Where no script can run (new tab, settings, the Web Store) the tab falls
 * back to the browser theme, which an offscreen page watches because the
 * worker cannot read the color scheme.
 */
const toolbarIcon = (dark) =>
  Object.fromEntries([16, 32, 48].map((s) => [s, `images/toolbar-icon-${s}${dark ? "-white" : ""}.png`]));

const session = api.storage && api.storage.session;
const themeIsDark = async () => !!(session && (await session.get("themeDark")).themeDark);

if (api.offscreen) {
  // Navigating to a page no script can run on would keep the previous page's
  // icon: fall back to the theme icon. (Web pages report their own tone, so
  // resetting those too would only make the icon flicker on every load.)
  api.tabs.onUpdated.addListener(async (tabId, info, tab) => {
    if (info.status !== "loading" || /^(https?|file):/.test(tab.url || "")) return;
    api.action.setIcon({ tabId, path: toolbarIcon(await themeIsDark()) }).catch(() => {});
  });
  // Tabs already open when the extension is installed or reloaded have no page-tone.js yet.
  api.runtime.onInstalled.addListener(async () => {
    for (const tab of await api.tabs.query({})) {
      api.scripting.executeScript({ target: { tabId: tab.id }, files: ["page-tone.js"] }).catch(() => {});
    }
  });
}

async function watchTheme() {
  if (!api.offscreen) return;
  try {
    await api.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["MATCH_MEDIA"],
      justification: "Match the toolbar icon to the light or dark theme.",
    });
  } catch (_) {
    // Already open: only one offscreen document may exist at a time.
  }
}

api.runtime.onMessage.addListener((msg, sender) => {
  if (!msg) return;
  if (msg.type === "fixate-theme") {
    // Default for every tab; tabs whose page reported a tone keep their own.
    if (session) session.set({ themeDark: msg.dark });
    api.action.setIcon({ path: toolbarIcon(msg.dark) });
  }
  if (msg.type === "fixate-page-tone" && sender.tab && sender.tab.id != null) {
    api.action.setIcon({ tabId: sender.tab.id, path: toolbarIcon(msg.dark) }).catch(() => {});
  }
});
api.runtime.onStartup.addListener(watchTheme);
watchTheme();

api.contextMenus.onClicked.addListener((info, tab) => {
  const id = String(info.menuItemId);
  if (id.startsWith("mode-")) {
    api.storage.local.set({ mode: id.slice(5) });
    return;
  }
  if (!tab || tab.id == null) return;
  if (info.menuItemId === "reader") run(tab.id, "open");
  if (info.menuItemId === "inplace") run(tab.id, "toggleInPlace");
});
