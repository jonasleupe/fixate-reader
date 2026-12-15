/*
 * Options page: which mode the toolbar button runs, and fixation strength.
 * Both live in storage.local, which reader.js and background.js already watch,
 * so open tabs and the toolbar update as soon as something is picked here.
 */
const api = globalThis.browser ?? globalThis.chrome;
const DEFAULTS = { mode: "reader", ratio: 0.5 };
const sample = document.getElementById("sample");

function show(values) {
  for (const [key, value] of Object.entries(values)) {
    const input = document.querySelector(`input[name="${key}"][value="${value}"]`);
    if (input) input.checked = true;
  }
  if (values.ratio !== undefined) {
    if (sample.querySelector("fx-w")) Fixate.setRatio(sample, Number(values.ratio));
    else Fixate.apply(sample, { ratio: Number(values.ratio), sync: true });
  }
}

document.addEventListener("change", (e) => {
  const { name, value } = e.target;
  if (!(name in DEFAULTS)) return;
  const v = name === "ratio" ? Number(value) : value;
  api.storage.local.set({ [name]: v });
  show({ [name]: v });
});

api.storage.local.get(Object.keys(DEFAULTS)).then((stored) => show({ ...DEFAULTS, ...stored }));
api.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const patch = {};
  for (const k of Object.keys(DEFAULTS)) if (changes[k]) patch[k] = changes[k].newValue;
  if (Object.keys(patch).length) show(patch);
});
