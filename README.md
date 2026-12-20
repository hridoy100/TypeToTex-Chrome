<p align="center">
  <a href="https://github.com/hridoy100/TypeToTex-Chrome/releases/latest/download/TypeToTeX-Chrome.zip"><img src="docs/download/chrome.svg" alt="Download TypeToTeX for Chrome (extension)" width="420"></a>
</p>

<p align="center"><sub>Free for non-commercial use · No account · Works offline · <a href="#install">Install steps</a> · <a href="https://github.com/hridoy100/TypeToTex-Chrome/releases/latest">Release notes</a></sub></p>

<p align="center">
  <a href="https://github.com/hridoy100/TypeToTex-Chrome/releases/latest"><img src="https://img.shields.io/github/v/release/hridoy100/TypeToTex-Chrome?style=for-the-badge&color=6D28D9&label=Release" alt="Latest release"></a>
  <a href="https://github.com/hridoy100/TypeToTex-Chrome/releases"><img src="https://img.shields.io/github/downloads/hridoy100/TypeToTex-Chrome/total?style=for-the-badge&color=047857&label=Downloads" alt="Total downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm%20Noncommercial-0369A1?style=for-the-badge" alt="PolyForm Noncommercial license"></a>
</p>

# TypeToTeX for Chrome

**Write LaTeX in a Chrome tab and see the PDF beside it.** TeX runs inside the browser (TeX Live compiled to WebAssembly), so there is nothing else to install, nothing is uploaded, and it works offline.

This is the Chrome-only edition of [TypeToTeX](https://github.com/hridoy100/TypeToTeX): the same editor, with the desktop app's backend rebuilt for the browser.

![TypeToTeX: LaTeX source on the left, the compiled PDF on the right](docs/screenshots/editor.jpg)

## What it does

- **Source and PDF side by side.** Compile with Ctrl+Enter or on every save.
- **Your folders, your files.** Open any folder on your computer as a project; Chrome asks for permission once. The PDF and build files go into a hidden `.typetotex` folder inside it.
- **Jump between source and PDF.** Double-click the PDF to land on the source line; Ctrl+Alt+J shows the current line in the PDF.
- **Readable errors.** Problems are listed under the editor in plain words; click one to go to the line.
- **Compile modes.** Full (every pass and the bibliography), Fast (one pass), Draft (one pass, images as boxes), or Current file only.
- **pdfLaTeX or XeLaTeX,** per project or with a `% !TeX program = xelatex` line.
- **Helpful editor.** Autocomplete for commands, environments, your `\newcommand` macros, `\ref` labels and `\cite` keys; outline; find and replace; command palette (Ctrl+K); 16 colour schemes.
- **Templates** for an article, a thesis and slides.
- Files changed outside the editor show up by themselves; drag files or folders onto the file tree to copy them in.

## Screenshots

| | |
|---|---|
| ![Autocomplete suggesting \ref labels from every file in the project](docs/screenshots/autocomplete.jpg) | ![A misspelled command listed under the editor with its file and line](docs/screenshots/errors.jpg) |
| **Autocomplete** knows the labels, citations and macros in every file of the project. | **Errors** are listed in plain words with the file and line; click one to go there. |
| ![The editor and PDF in dark mode](docs/screenshots/dark.jpg) | ![The start screen with Open a project folder and New from template](docs/screenshots/welcome.jpg) |
| **Dark mode** for the editor and the PDF. | **Start** by opening a folder on your computer or from a template. |

## Install

1. Download [TypeToTeX-Chrome.zip](https://github.com/hridoy100/TypeToTex-Chrome/releases/latest/download/TypeToTeX-Chrome.zip) and unzip it, or build it yourself (below). Every version is listed under [Releases](https://github.com/hridoy100/TypeToTex-Chrome/releases).
2. Open `chrome://extensions`, turn on **Developer mode**, and choose **Load unpacked**.
3. Pick the unzipped folder (the one with `manifest.json`).
4. Click the TypeToTeX button in the toolbar.

It works in Chrome, Edge and Brave version 122 or later. The extension is about 230 MB, most of it TeX Live.

## Build

```bash
npm ci
npm run assets   # downloads the TeX engine (~170 MB) into vendor/, checked against scripts/busytex.sha256
npm run build    # writes dist-extension/ and TypeToTeX-Chrome.zip
```

`npm test` runs the unit tests and `npm run check` the type checker. `npm run dev` serves the editor at http://localhost:5310; in Chrome it uses real folders, and with `?demo` an in-memory sample project.

## Limits

The engine is [BusyTeX](https://github.com/busytex/busytex), TeX Live 2023 built for WebAssembly, plus PGF/TikZ 3.1.10 and the ACM template (`acmart`) with its fonts.

- **LuaLaTeX** isn't available yet: it crashes in this BusyTeX build. Documents that ask for it are built with XeLaTeX, with a note in Problems.
- **No shell escape**, so packages that run other programs (`minted`, `--shell-escape` tricks) don't work.
- **Bibliographies use BibTeX** (bibtex8). For biblatex, use `backend=bibtex`; biber isn't included.
- **Bundled packages** are TeX Live's basic set plus the common LaTeX, font and science collections (amsmath, graphicx, hyperref, geometry, beamer, TikZ, natbib, siunitx, acmart and more). A missing package stops the build with "File not found"; copying its `.sty` file into the project folder fixes that.
- `\usepackage[T1]{fontenc}` needs `\usepackage{lmodern}` too, because the EC fonts aren't bundled. The templates already include it.
- **Heavy classes are slow:** one pass of `acmart` takes about 10 s (pdfLaTeX) or 16 s (XeLaTeX), so a Full build with a bibliography takes 30 s or more. While writing, Fast mode (one pass) is quicker.
- **GitHub sync** from the desktop app isn't in the extension yet.

## Licence

TypeToTeX is free for non-commercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE). The bundled TeX engine and packages keep their own licences; see `busytex/LICENSE.txt` in the built extension.
