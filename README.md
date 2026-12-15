<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="images/icon-128-white.png">
    <img src="images/icon-128.png" width="96" height="96" alt="Fixate Reader icon">
  </picture>
</p>

<h1 align="center">Fixate Reader</h1>

<p align="center">
  Bionic-style reading for Chrome, Dia, Arc, Edge, Brave and Safari on Mac.<br>
  Each word starts bold and fades to regular, giving your eyes a place to land.
</p>

![Fixate Reader on a laptop: an article where the start of every word is bold and fades to regular](docs/mockup.jpg)

## What it does

Fixate Reader adds **fixation points** to the text you read on the web. The
first part of every word is set in bold and fades out over a few letters
(700 → 600 → 500 weight), while the rest stays regular. Your eyes jump from
fixation to fixation instead of reading letter by letter, which many people
find makes long text feel lighter and easier to skim.

It has two modes. Pick one in the extension's options (in Chrome-based
browsers you can also right-click the toolbar button):

| Mode | What happens when you click the toolbar button |
|---|---|
| **Keep site style** | The website stays exactly as it looks. Only the bold fade is added to its text. Icons, code, form fields and layout are left alone. |
| **Reader view** | The page is swapped for a clean, distraction-free article (like Safari Reader) with your own text size, font, line width and theme (Auto, Light, Sepia, Dark), plus read-aloud with word highlighting. |

Click the button again (or press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd>)
to turn it off. Right-click any page to use the other mode once.

![Keep site style mode on an article: the site's own layout and fonts, with bold fixation points added](docs/reader-in-place.png)

### Features

- **Two modes**: keep the site's style, or switch to the reader view
- **Fixation strength**: Light, Medium or Strong
- **Reader view**: text size, Inter / Serif / System fonts, three line widths, four themes
- **Read aloud** with word-by-word highlighting; click a word to jump there
- **Keyboard**: <kbd>Esc</kbd> close · <kbd>B</kbd> bionic on/off · <kbd>+</kbd>/<kbd>−</kbd> size · <kbd>P</kbd> read aloud
- **Adaptive toolbar icon** (Chrome-based browsers): black or white, whichever contrasts more with the page or the reader theme, for browsers like Dia that tint their toolbar from the page

## Privacy

Fixate Reader works entirely on your device.

- **No network requests.** The extension never sends page content, URLs or
  settings anywhere. There's no analytics, telemetry or remote code; the only
  `fetch` loads the extension's own stylesheet.
- **On-device voices only.** Read-aloud uses only voices that run locally.
  Browsers also offer online voices (such as Chrome's "Google …" voices) that
  would send the text to a server; Fixate never uses them. If no on-device
  voice exists, the read-aloud button is hidden.
- **Runs on a page only when you ask**, by clicking the button, the shortcut
  or the right-click menu.
- **Settings stay in browser storage**: mode, fixation strength, text size,
  font, width and theme. Nothing else is stored.

### Permissions

| Permission | Why |
|---|---|
| `activeTab`, `scripting` | Run the reader on the current tab when you click the button |
| `storage` | Remember your settings |
| `contextMenus` | The right-click menu items |
| `offscreen` *(Chrome-based only)* | Watch the browser's light/dark theme for the toolbar icon |
| Access to all sites *(Chrome-based only)* | A small script, [`src/page-tone.js`](src/page-tone.js), reads **only the background color** at the top of each page so the toolbar icon can turn black or white. It never reads page text and sends nothing but "dark" or "light" to the extension itself. The Safari build doesn't include it, because Safari tints its toolbar icon on its own. |

## Install

Requires [Node.js](https://nodejs.org) to assemble the extension.

```sh
git clone https://github.com/jonasleupe/fixate-reader.git
cd fixate-reader
node build.mjs
```

### Chrome, Dia, Arc, Edge, Brave

1. Open the browser's extensions page (`chrome://extensions`, or Extensions in the browser's menu).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose `dist/chrome`.

### Safari (macOS 13 or later)

1. Open `Safari/Fixate Reader/Fixate Reader.xcodeproj` in Xcode.
2. Under **Signing & Capabilities**, set your own team for both targets
   (**Fixate Reader** and **Fixate Reader Extension**), and change the bundle
   identifiers to your own.
3. Run the **Fixate Reader** scheme, then turn the extension on in
   **Safari ▸ Settings ▸ Extensions**.

Without a signing team, enable **Develop ▸ Allow Unsigned Extensions** first
(turn on **Settings ▸ Advanced ▸ Show features for web developers** to get the
Develop menu). Safari turns this off again every time it quits.

Safari highlights the toolbar icon in your accent color while the extension
has access to the current page; that's Safari's own permission indicator.

## Project layout

```
src/        extension source: manifest, background, reader, options, page-tone
shared/     Readability, the fixation engine (fixate.js), reader.css, Inter
images/     extension icons (black and white variants)
Safari/     macOS wrapper app (Xcode) that packages dist/safari
build.mjs   assembles dist/chrome, dist/safari and dist/fixate-reader-chrome.zip
docs/       README images
```

`dist/` is generated: run `node build.mjs` again after changing anything in
`src/`, `shared/` or `images/`. The Xcode project lists each file of
`dist/safari` individually, so a new file in `src/` must also be added to the
**Fixate Reader Extension** target.

## Credits

- [Mozilla Readability](https://github.com/mozilla/readability) extracts the article for the reader view (Apache 2.0)
- [Inter](https://rsms.me/inter/) by Rasmus Andersson is the reader's default font (SIL OFL 1.1)

## License

[MIT](LICENSE). Bundled Readability and Inter keep their own licenses.
