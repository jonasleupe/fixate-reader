#!/usr/bin/env node
/*
 * Assembles the Fixate Reader web extension for each browser:
 *   dist/chrome  — load unpacked in chrome://extensions (also Edge, Brave, Arc)
 *   dist/safari  — the folder the Safari Xcode project (Safari/) packages
 *   dist/fixate-reader-chrome.zip — for the Chrome Web Store
 *
 * Readability, the Fixate core (fixate.js), reader.css and Inter live in
 * shared/; the icons in images/.
 *
 * Usage: node build.mjs [chrome|safari ...]
 */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");

const SHARED = ["Readability.js", "Readability-LICENSE.md", "fixate.js", "reader.css", "Inter.ttf", "Inter-OFL.txt"];
const IMAGES = join(here, "images");

const TARGETS = {
  // Chrome swaps a black or white toolbar icon per tab to contrast with the
  // page (page-tone.js, for browsers like Dia that tint their toolbar from the
  // page), falling back to the browser theme (offscreen.js).
  chrome: (m) => {
    m.permissions.push("offscreen");
    m.host_permissions = ["<all_urls>"];
    m.content_scripts = [{ matches: ["<all_urls>"], js: ["page-tone.js"], run_at: "document_idle" }];
    return m;
  },
  // Safari draws monochrome toolbar icons that adapt to light and dark.
  safari: (m) => {
    m.action.default_icon = {
      16: "images/toolbar-icon-16.png",
      19: "images/toolbar-icon-19.png",
      32: "images/toolbar-icon-32.png",
      38: "images/toolbar-icon-38.png",
      48: "images/toolbar-icon-48.png",
      72: "images/toolbar-icon-72.png",
    };
    return m;
  },
};

async function build(target) {
  const out = join(dist, target);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  const skip = target === "chrome" ? ["manifest.json"] : ["manifest.json", "offscreen.html", "offscreen.js", "page-tone.js"];
  await cp(join(here, "src"), out, { recursive: true, filter: (p) => !skip.some((s) => p.endsWith(s)) });
  for (const f of SHARED) await cp(join(here, "shared", f), join(out, f));
  await cp(IMAGES, join(out, "images"), { recursive: true });
  const manifest = TARGETS[target](JSON.parse(await readFile(join(here, "src/manifest.json"), "utf8")));
  await writeFile(join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  if (target === "chrome") {
    const zip = join(dist, "fixate-reader-chrome.zip");
    await rm(zip, { force: true });
    execFileSync("zip", ["-qr", "-X", zip, ".", "-x", ".DS_Store"], { cwd: out });
  }
  console.log(`built ${target} → ${out}`);
}

const requested = process.argv.slice(2);
const targets = requested.length ? requested : Object.keys(TARGETS);
for (const t of targets) {
  if (!TARGETS[t]) {
    console.error(`unknown target "${t}" (expected: ${Object.keys(TARGETS).join(", ")})`);
    process.exit(1);
  }
  await build(t);
}
