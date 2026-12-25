![See your PDF as you type. In an online LaTeX project, a sentence is typed and the PDF beside it follows. While a bold command is half typed the PDF waits; when it is finished, the bold words appear. A click on the arrow between the panes marks the same line in the PDF](docs/web-extension-red.svg)

<p align="center">
  <a href="https://github.com/hridoy100/TypeToTex-Web-Extension/releases/latest/download/TypeToTeX-Extension.zip"><img src="docs/download/extension.svg" alt="Download TypeToTeX for Browser (extension)" width="420"></a>
</p>

<p align="center"><sub>Free for non-commercial use · No account · Works offline · <a href="#install">Install steps</a> · <a href="https://github.com/hridoy100/TypeToTex-Web-Extension/releases/latest">Release notes</a></sub></p>

<p align="center">
  <a href="https://github.com/hridoy100/TypeToTex-Web-Extension/releases/latest"><img src="https://img.shields.io/github/v/release/hridoy100/TypeToTex-Web-Extension?style=for-the-badge&color=6D28D9&label=Release" alt="Latest release"></a>
  <a href="https://github.com/hridoy100/TypeToTex-Web-Extension/releases"><img src="https://img.shields.io/github/downloads/hridoy100/TypeToTex-Web-Extension/total?style=for-the-badge&color=047857&label=Downloads" alt="Total downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm%20Noncommercial-0369A1?style=for-the-badge" alt="PolyForm Noncommercial license"></a>
</p>

<p align="center">
  <a href="https://github.com/hridoy100/TypeToTex-Web-Extension"><img src="https://img.shields.io/github/stars/hridoy100/TypeToTex-Web-Extension?style=for-the-badge&logo=github&color=CA8A04&label=Star%20on%20GitHub" alt="Star TypeToTeX on GitHub"></a><br>
  <b>Did TypeToTeX save you a wait?</b> Give it a ⭐ at the top of this page. It's free, takes a second, and helps other LaTeX writers find it.
</p>

# TypeToTeX for Browser

**Write LaTeX in a browser tab and see the PDF beside it.** TeX runs inside the browser (TeX Live compiled to WebAssembly), so there is nothing else to install, nothing is uploaded, and it works offline.

This is the browser-extension edition of [TypeToTeX](https://github.com/hridoy100/TypeToTeX): the same editor, with the desktop app's backend rebuilt for the browser.

## Live preview: see your PDF as you type

Open your project in a supported online LaTeX editor, click the **TypeToTeX** button next to **Recompile**, and keep typing. The PDF follows, with nothing more to press.

- **Fast.** In our tests, new words showed up in a short paper 0.2 to 0.8 seconds after the last key. Long papers and XeLaTeX take longer.
- **Calm about errors.** A half-typed `\textbf{` doesn't break anything: the PDF leaves out the unfinished change and still shows your other edits. An error is listed only once you stop typing.
- **Always in the right place.** The PDF moves to where you're typing, and the two arrows between the panes jump from code to PDF and back.
- **Up to date.** New citations and section headings appear without a full compile.
- **On your own computer.** There's no compile time limit, and your text isn't uploaded to be compiled.

[More about online projects](#in-online-latex-editors-compile-in-your-browser)

## See it in action

Both videos start muted, so turn the sound on. They were made before live preview.

**Compile timed out? Finish it on your own computer** (1 min 5 s). When an online LaTeX editor stops before the PDF is ready, click **Compile with TypeToTeX**: your computer compiles the project, without the time limit, and the PDF opens beside the source. [How it works](#in-online-latex-editors-compile-in-your-browser)

<!-- https://github.com/user-attachments/assets/c5433503-3f43-4215-b500-3b6fa59b5695 -->
https://github.com/user-attachments/assets/1e1ec8a8-c2e5-478c-bfc8-8e118fc85f76

**Ask the chart** (2 min 19 s, with captions). A blind researcher checks a co-author's claim about a chart before their paper goes out. Then: figure descriptions, autocomplete, AI Fix, tables from pictures, and tidier writing.

https://github.com/user-attachments/assets/a4347747-8be5-4370-81bf-1353e1db237f

<sub>The app is real; the AI's answers in this second video are examples, and real ones can be wrong. The people are examples too, and their voices are computer-made.</sub>

## What it does

- **Source and PDF side by side.** Compile with Ctrl+Enter or on every save, with pdfLaTeX or XeLaTeX.
- **Your folders, your files.** Open any folder on your computer as a project. Build files go into a hidden `.typetotex` folder inside it.
- **Jump between source and PDF.** Double-click the PDF to land on the source line; Ctrl+Alt+J shows the current line in the PDF.
- **Readable errors.** Problems are listed under the editor in plain words; click one to go to the line.
- **Helpful editor.** Autocomplete for commands, `\ref` labels, `\cite` keys and your own macros and words; outline; find and replace; command palette (Ctrl+K); 16 colour schemes.
- **Tables and figures.** Restyle, sort and fit tables with **Improve table**, resize figures, or move a part to its own file. TeX checks each change before you apply it.
- **Compile modes.** Full, Fast (one pass), Draft (images as boxes) or Current file only.
- **Optional AI on your own computer.** Fix errors, improve writing, and ask about your paper and its figures. See [AI features](#ai-features).
- **Templates** for an article, a thesis and slides.

## In online LaTeX editors: compile in your browser

![Compile timed out? Finish it here. An online LaTeX editor stops compiling before the PDF is ready; a click on Compile with TypeToTeX runs TeX on your own computer, without the time limit, and the PDF appears beside the source. Then TypeToTeX's own editor: Tab finishes a word and a sentence, and a question about a chart gets an example answer with a warning to check it](docs/typetotex.gif)

Projects in a supported online LaTeX editor get a **TypeToTeX** button next to **Recompile**. Click it, and TypeToTeX compiles the project on your own computer and shows the PDF in place of the editor's. **There is no compile time limit**, so it can finish large projects that time out online. You keep editing online, with your collaborators, as usual.

- **[Live preview](#live-preview-see-your-pdf-as-you-type)** follows your typing in `.tex` files. After changing a `.bib` file or a package, press ⌘S. Untick **Live** in the panel to turn it off.
- Press ⌘S (Ctrl+S on Windows and Linux) for a full compile while TypeToTeX's PDF is shown.
- The two arrows between the panes jump from the cursor to its place in the PDF, and back. Double-click the PDF to jump to the source, and click an error to go to its line.
- The project is fetched with your own sign-in and compiled on your computer. Nothing is sent anywhere else.
- The main file and engine are picked for you; change either in the panel, and it's remembered.

TypeToTeX is an independent project, not made by or affiliated with any online LaTeX editor. Using it with an online editor is subject to that editor's terms.

While its PDF is shown, the TypeToTeX button is blue. There's help with the text too:

- **Improve writing.** Select some text, or put the cursor in a paragraph, and click the pencil beside the button or in the small menu next to the selection (Alt+Shift+G). The suggestions open below the PDF. Choose which changes to keep; Undo in the editor takes them back.
- **AI Fix.** Click it next to an error in TypeToTeX's list. Apply makes the change in the editor and compiles again.

## Screenshots

| | |
|---|---|
| ![Autocomplete suggesting \ref labels from every file in the project](docs/screenshots/autocomplete.jpg) | ![A misspelled command listed under the editor with its file and line](docs/screenshots/errors.jpg) |
| **Autocomplete** knows the labels, citations and macros in every file of the project. | **Errors** are listed in plain words with the file and line; click one to go there. |
| ![The editor and PDF in dark mode](docs/screenshots/dark.jpg) | ![The start screen with Open a project folder and New from template](docs/screenshots/welcome.jpg) |
| **Dark mode** for the editor and the PDF. | **Start** by opening a folder on your computer or from a template. |

## Install

> [!NOTE]
> There's **no app or TeX to install**: TeX comes with the extension. You load the extension from a folder, which needs your browser's **Developer mode**.

<p align="center"><img src="docs/extension-install.png" alt="Four steps: unzip TypeToTeX-Extension.zip; at chrome://extensions turn on Developer mode; click Load unpacked and pick the unzipped folder; click the TypeToTeX toolbar button. If the button isn't there, click the puzzle piece in the toolbar, then the pin next to TypeToTeX" width="900"></p>

1. Download [TypeToTeX-Extension.zip](https://github.com/hridoy100/TypeToTex-Web-Extension/releases/latest/download/TypeToTeX-Extension.zip) and unzip it, or [build it yourself](#build-from-source). Keep the folder where it is: the browser runs the extension from there. Every version is listed under [Releases](https://github.com/hridoy100/TypeToTex-Web-Extension/releases).
2. Open your browser's extensions page (`chrome://extensions`, `edge://extensions` or `brave://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder (the one with `manifest.json`).
4. Click the TypeToTeX button in the toolbar. If you don't see it in Chrome, click the puzzle piece, then the pin next to TypeToTeX.

It works in Chrome, Edge, Brave and other Chromium-based browsers, version 122 or later. Firefox and Safari aren't supported yet. The download is about 150 MB and takes about 270 MB unzipped, most of it TeX Live. AI models aren't part of it: each is downloaded (0.9 to 3 GB) only after you agree.

## AI features

Every model runs on your computer, so your document stays there. Nothing is downloaded until you agree, and one switch in **Settings › AI** turns it all off.

- **AI Fix.** Click it next to an error to get a proposed change. TeX tries the change first, and you decide whether to apply it. Common mistakes, such as a missing package, are fixed by built-in rules with no model.
- **Chat** (Ctrl+Shift+E). Ask about your project and get answers with links to the places they come from.
- **Ask about a figure.** Made with blind and low-vision readers in mind: ask what the axes are or which line ends highest.
- **Figure descriptions.** Figures without a description for screen readers are pointed out, and **Describe** drafts one for you to check.
- **Improve writing** (Ctrl+Shift+G). Fix grammar, make text clearer or shorten it. Citations, references and math aren't touched.
- **Sentence suggestions.** Pause after a space and grey text suggests how the sentence could go on; Tab accepts it.
- **Tables and formulas from pictures.** Paste a screenshot and get LaTeX to correct before you insert it.

> [!IMPORTANT]
> Models make mistakes. On 117 questions about 20 published figures, the recommended model got 67 of the 78 with an answer right, and made up an answer to 2 of the 39 without one. **Check an answer before you rely on it**, even when it comes without a warning.

Choose the models in **Settings › AI**:

| Option | Used for | Download |
|---|---|---|
| Chrome's built-in model | Text | By Chrome, on supported computers |
| Qwen2.5 Coder 1.5B or 3B, in the browser | Text | 0.9 or 1.7 GB |
| Qwen3.5 4B, in the browser | Pictures (recommended) | 3.0 GB |
| Qwen2.5-VL 3B, in the browser | Pictures (non-commercial licence, wrong more often) | 2.6 GB |
| Ollama, LM Studio or another local server | Text and pictures | In your server |

Models in the browser need WebGPU. For Ollama, allow the extension with `OLLAMA_ORIGINS=chrome-extension://*`.

## Limits

The engine is [BusyTeX](https://github.com/busytex/busytex): TeX Live 2023 built for WebAssembly.

- **LuaLaTeX** isn't available yet; documents that ask for it are built with XeLaTeX.
- **No shell escape**, so packages that run other programs, such as `minted`, don't work.
- **Bibliographies use BibTeX.** For biblatex, use `backend=bibtex`; biber isn't included.
- **Common packages are bundled**, including TikZ, beamer, siunitx and `acmart`. If one is missing, copy its `.sty` file into the project folder.
- `\usepackage[T1]{fontenc}` needs `\usepackage{lmodern}` too.
- **GitHub sync** from the desktop app isn't in the extension yet.

## Build from source

```bash
npm ci
npm run assets   # downloads the TeX engine (~170 MB) into vendor/
npm run build    # writes dist-extension/ and TypeToTeX-Extension.zip
```

`npm run dev` serves the editor at http://localhost:5310, `npm test` runs the tests and `npm run check` the type checker.

## Licence

TypeToTeX is free for non-commercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE). The bundled TeX engine and packages keep their own licences; see `busytex/LICENSE.txt` in the built extension. Recording credits and licenses are in `sounds/CREDITS.txt` and `sounds/typing/*/SOURCE.txt`.
