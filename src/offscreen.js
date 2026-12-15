/*
 * Reports Chrome's light/dark appearance to the background worker, so the
 * toolbar icon can be black on light toolbars and white on dark ones.
 */
const scheme = matchMedia("(prefers-color-scheme: dark)");
const report = () => chrome.runtime.sendMessage({ type: "fixate-theme", dark: scheme.matches }).catch(() => {});
scheme.addEventListener("change", report);
report();
