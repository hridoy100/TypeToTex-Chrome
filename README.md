![Compile timed out? Finish it here. An online LaTeX editor stops compiling before the PDF is ready; a click on Compile with TypeToTeX runs TeX on your own computer, without the time limit, and the PDF appears beside the source. Then TypeToTeX's own editor: Tab finishes a word and a sentence, and a question about a chart gets an example answer with a warning to check it](docs/typetotex.gif)

<p align="center">
  <a href="https://github.com/hridoy100/TypeToTex-Web-Extension/releases/latest/download/TypeToTeX-Extension.zip"><img src="docs/download/extension.svg" alt="Download TypeToTeX for Browser (extension)" width="420"></a>
</p>

<p align="center"><sub>Free for non-commercial use · No account · Works offline · <a href="#install">Install steps</a> · <a href="https://github.com/hridoy100/TypeToTex-Web-Extension/releases/latest">Release notes</a></sub></p>

<p align="center">
  <a href="https://github.com/hridoy100/TypeToTex-Web-Extension/releases/latest"><img src="https://img.shields.io/github/v/release/hridoy100/TypeToTex-Web-Extension?style=for-the-badge&color=6D28D9&label=Release" alt="Latest release"></a>
  <a href="https://github.com/hridoy100/TypeToTex-Web-Extension/releases"><img src="https://img.shields.io/github/downloads/hridoy100/TypeToTex-Web-Extension/total?style=for-the-badge&color=047857&label=Downloads" alt="Total downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm%20Noncommercial-0369A1?style=for-the-badge" alt="PolyForm Noncommercial license"></a>
</p>

# TypeToTeX for Browser

**Write LaTeX in a browser tab and see the PDF beside it.** TeX runs inside the browser (TeX Live compiled to WebAssembly), so there is nothing else to install, nothing is uploaded, and it works offline.

This is the browser-extension edition of [TypeToTeX](https://github.com/hridoy100/TypeToTeX): the same editor, with the desktop app's backend rebuilt for the browser.

## See it in action

Both videos start muted, so turn the sound on.

**Compile timed out? Finish it on your own computer** (1 min 5 s). When an online LaTeX editor stops before the PDF is ready, click **Compile with TypeToTeX**: your computer compiles the project, without the time limit, and the PDF opens beside the source. [How it works](#in-online-latex-editors-compile-in-your-browser)

https://github.com/user-attachments/assets/c5433503-3f43-4215-b500-3b6fa59b5695

**Ask the chart** (2 min 19 s, with captions). A blind researcher checks a co-author's claim about a chart before their paper goes out. Then: figure descriptions, autocomplete, AI Fix, tables from pictures, and tidier writing.

https://github.com/user-attachments/assets/a4347747-8be5-4370-81bf-1353e1db237f

<sub>The app is real; the AI's answers in this second video are examples, and real ones can be wrong. The people are examples too, and their voices are computer-made. [Read the script](docs/ai-demo-script.md), or see [how often the answers were right](#ask-about-a-figure).</sub>

## What it does

- **Source and PDF side by side.** Compile with Ctrl+Enter or on every save.
- **Your folders, your files.** Open any folder on your computer as a project; the browser asks for permission once. The PDF and build files go into a hidden `.typetotex` folder inside it.
- **Jump between source and PDF.** Double-click the PDF to land on the source line; Ctrl+Alt+J shows the current line in the PDF.
- **Readable errors.** Problems are listed under the editor in plain words; click one to go to the line.
- **AI Fix for compile errors.** Click **AI Fix** next to an error. A small language model running on your computer proposes a change, and TeX checks it with a quick build before you see it. You review the change and apply it; Undo takes it back. See [AI Fix](#ai-fix).
- **Ask a chart a question.** A chat with a model on your computer answers questions about your project and its figures, made with blind and low-vision readers in mind. It can be wrong, so it warns you when a second look disagrees. See [Ask about a figure](#ask-about-a-figure).
- **AI is optional.** One switch, **Settings › AI › AI features**, hides everything that uses a model and frees the memory it takes. The rest works without any model, and errors with a sure answer, such as a missing package, keep a **Quick Fix** button.
- **Compile modes.** Full (every pass and the bibliography), Fast (one pass), Draft (one pass, images as boxes), or Current file only.
- **pdfLaTeX or XeLaTeX,** per project or with a `% !TeX program = xelatex` line.
- **Autocomplete that knows your paper.** Start a word, and a list offers the rest, with your own paper's words first. With an AI model on your computer, grey text suggests how the sentence could go on. Tab takes either. See [Autocomplete](#autocomplete).
- **Helpful editor.** Autocomplete for commands, environments, your `\newcommand` macros, `\ref` labels and `\cite` keys; outline; find and replace (Ctrl+F) with a match count, whole words and regular expressions; command palette (Ctrl+K); 16 colour schemes (Settings › Themes).
- **Figures, tables and parts of your text.** Resize what the cursor is in, or move it to its own file and `\input` it. See [Resize and move to a file](#resize-and-move-to-a-file) and [Improve table](#improve-table).
- **Tidy pasting.** Text copied from a chat, a terminal or a PDF often has a line break wherever its window ended. Pasting joins those lines, and leaves blank lines, `\\`, lists, commands, comments, tables, code and one-sentence-per-line text alone. One Undo gives the text back as it was pasted; turn it off in Settings › General.
- **Templates** for an article, a thesis and slides.
- **Sounds, if you want them** (Settings › Sounds). Preview 16 keyboards, choose compile tones and enable individual cues for editing, search, LaTeX, PDF export and word milestones. The original 100-word chime stays selected unless you choose Sparkle. All sounds start off and share one volume slider.
- Files changed outside the editor show up by themselves; drag files or folders onto the file tree to copy them in.

## In online LaTeX editors: compile in your browser

With TypeToTeX installed, projects in a supported online LaTeX editor get a **TypeToTeX** button next to **Recompile**. Click it, and TypeToTeX compiles the project on your own computer, in your browser, and shows the PDF on top of the editor's PDF pane. **TypeToTeX has no compile time limit**, so it can finish large projects that time out online: when that happens, the button reads **Compile with TypeToTeX**. ([Watch it](#see-it-in-action).) You keep editing online, with your collaborators, as usual.

The panel is built to feel like part of the editor:

- **Its controls sit in the editor's toolbar row**, beside the editor's own buttons: the main file, the engine, **Recompile**, download, zoom and close (✕ brings the editor's own PDF back). In a narrow pane they take a second row.
- **Familiar zoom**: fit to width or to the page, 50% to 400%, the − and + buttons, Ctrl/⌘ + scroll or a trackpad pinch (zooming at the pointer), and Ctrl/⌘ +, − and 0. Your choice is remembered.
- **Double-click the PDF to jump to the source**: the editor opens the file the text came from, even one brought in with `\input`, and highlights the line. Text in the PDF is selectable, so you can copy from it too.
- **Errors and warnings in a drawer at the bottom**, with the build time and the counts, red when there are errors. Click one to go to its line in the editor; click the drawer's bar to minimize it.
- **It follows the editor's layout**: drag the pane divider and the panel moves with it; hide the PDF and it hides too, and comes back when you show the PDF again, without rebuilding.
- **Recompile** fetches the latest version of the project and builds it again, reusing what it can from the last build.
- The project is fetched the way the editor's own *Download as source (.zip)* does, with your own sign-in, and compiled on your computer. Nothing is sent anywhere else. Closing the panel frees its memory: the PDF and the project at once, the engine after two minutes.
- TypeToTeX picks the main file (`main.tex` first) and the engine (XeLaTeX when the document loads `fontspec`); change either in the panel, and it's remembered for the project.
- It works with the same packages as the editor (see Limits): a project that needs biber, `minted` or a package that isn't bundled won't build here yet.

TypeToTeX is an independent project, not made by or affiliated with any online LaTeX editor. Using it with an online editor is subject to that editor's terms.

## Screenshots

| | |
|---|---|
| ![Autocomplete suggesting \ref labels from every file in the project](docs/screenshots/autocomplete.jpg) | ![A misspelled command listed under the editor with its file and line](docs/screenshots/errors.jpg) |
| **Autocomplete** knows the labels, citations and macros in every file of the project. | **Errors** are listed in plain words with the file and line; click one to go there. |
| ![The editor and PDF in dark mode](docs/screenshots/dark.jpg) | ![The start screen with Open a project folder and New from template](docs/screenshots/welcome.jpg) |
| **Dark mode** for the editor and the PDF. | **Start** by opening a folder on your computer or from a template. |

## Speed

Measured on a 19-page `acmart` survey with TikZ figures and a bibliography (pdfLaTeX, Chrome on an Apple M2 Mac). Version 1.0.2 made TeX look files up in each tree's file index instead of walking its folders: compiling a bare `acmart` document took about 2.5 million file-system lookups, and a whole pass of the survey now takes about 14,000.

| | 1.0.1 | 1.0.2 | Faster by |
|---|---:|---:|---:|
| Full build (3 passes and BibTeX) | 42.7 s | 5.7 s | 7.5× |
| One pass (Fast mode) | 14.2 s | 1.9 s | 7.5× |
| Loading the preamble only | 10.9 s | 0.75 s | 15× |
| `\documentclass{acmart}` alone | 7.5 s | 0.45 s | 17× |
| `\usepackage{tikz}` alone | 3.6 s | 0.2 s | 17× |

The PDF comes out the same size, to the byte, before and after. XeLaTeX is two to three times slower than pdfLaTeX. The first build after opening the tab also loads the engine, which takes about 1.5 s.

## Compared with other LaTeX browser extensions

| | TypeToTeX for Browser | [LaTeX Editor](https://chromewebstore.google.com/detail/latex-editor/jjbmkdcafifjgaakgpbnhgpjngegpmap) | [GLaTeX](https://senior.ceng.metu.edu.tr/2020/glatex/) |
|---|---|---|---|
| What it is | A LaTeX editor in a browser tab | A LaTeX editor in a Chrome tab | A Google Docs add-on with a companion Chrome extension |
| Engine | TeX Live 2023 (pdfLaTeX, XeLaTeX), WebAssembly | LaTeX.js, which handles basic LaTeX commands only | Not named |
| Output | PDF | HTML preview; PDF through the browser's print dialog | PDF in a sidebar |
| Where it compiles | In the tab, nothing uploaded | Not stated | On a server, or on your computer through a Python helper you install |
| Works offline | Yes | Not stated | With the local helper |
| Multiple files | Any folder on your computer | Opens a `.tex` file | Files in one Google Drive folder |
| BibTeX, TikZ, `acmart`, beamer | Yes | Not stated (basic commands only) | Not stated |
| Jump between source and PDF | Yes (SyncTeX) | Not stated | Yes ("TeX-PDF matching") |
| Published compile times | Yes (above) | None | None |

The other two columns go only by what each extension's own page says; "not stated" means the page doesn't say. Neither publishes compile times, so this compares features, not speed. Web apps that run TeX in WebAssembly (SwiftLaTeX-based editors, for example) aren't browser extensions and aren't listed.

## Install

> [!NOTE]
> There's **no app or TeX to install**: TeX comes with the extension. You load the extension from a folder, which needs your browser's **Developer mode**.

<p align="center"><img src="docs/extension-install.png" alt="Four steps: unzip TypeToTeX-Extension.zip; at chrome://extensions turn on Developer mode; click Load unpacked and pick the unzipped folder; click the TypeToTeX toolbar button. If the button isn't there, click the puzzle piece in the toolbar, then the pin next to TypeToTeX" width="900"></p>

1. Download [TypeToTeX-Extension.zip](https://github.com/hridoy100/TypeToTex-Web-Extension/releases/latest/download/TypeToTeX-Extension.zip) and unzip it, or build it yourself (below). Keep the folder where it is: the browser runs the extension from there. Every version is listed under [Releases](https://github.com/hridoy100/TypeToTex-Web-Extension/releases).
2. Open your browser's extensions page (`chrome://extensions`, `edge://extensions` or `brave://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder (the one with `manifest.json`).
4. Click the TypeToTeX button in the toolbar. If you don't see it in Chrome, click the puzzle piece, then the pin next to TypeToTeX.

It works in Chrome, Edge, Brave and other Chromium-based browsers, version 122 or later. Firefox and Safari aren't supported yet. The download is about 150 MB and takes about 270 MB unzipped, most of it TeX Live. AI models aren't part of it: each is downloaded (0.9 to 3 GB) only after you agree.

## Build

```bash
npm ci
npm run assets   # downloads the TeX engine (~170 MB) into vendor/, checked against scripts/busytex.sha256
npm run build    # writes dist-extension/ and TypeToTeX-Extension.zip
```

`npm test` runs the unit tests and `npm run check` the type checker. `npm run dev` serves the editor at http://localhost:5310; in a Chromium-based browser it uses real folders, and with `?demo` an in-memory sample project.

`npm run eval` builds the app with two extra pages and serves them at http://localhost:5311 under the extension's content security policy (needs `npm run assets` first):

- `/ai-eval.html` runs AI Fix on the broken documents in `src/eval/cases.ts` with the real TeX engine and shows what was fixed. Pick the model in the address: `?provider=webllm&model=Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC`, `?provider=server&url=http://localhost:1234/v1&name=qwen2.5-coder-7b-instruct` (the server must allow cross-origin requests, as `lms server start --cors` does) or `?provider=chrome`; add `&run` to start at once.
- `/app-test.html` is the whole app with a project folder kept in the browser's private storage, for browsers with no folder picker. `?reset` starts again from a sample document with errors.

- `/vision-eval.html` measures how well a vision model copies tables and formulas, corrects grammar and continues sentences. Every picture is typeset from a known answer, so tables are scored cell by cell and formulas by comparing the typeset copy with the picture. `?check` tests the scoring itself, and `?model=Qwen2.5` uses Qwen2.5-VL 3B instead of Qwen3.5 4B, once it's downloaded. `&cases=words,matrix` asks only those cases. To measure the model the extension has downloaded, run `npm run build:measure`, reload the extension and open `vision-eval.html` at its address.
- `/ask-eval.html` measures answers about projects and figures: whether they're right, link to the right place, and admit when there's no answer. `&steps=1` has the model copy a chart into a table first. `&only=hard` asks 67 questions about ten harder charts, drawn as papers draw them, and `&only=papers` asks 117 questions about 20 figures from published papers (their pictures aren't in the repository; `src/eval/paper-figures/CREDITS.md` says where to get them). `&first=1` also asks the model whether the figure has the answer at all, and counts what refusing or warning on a "no" would do. `&model=Qwen2.5` uses Qwen2.5-VL 3B instead of Qwen3.5 4B. A model that isn't there is downloaded only when you click the button. It takes the same settings in the address, and `npm run build:measure` adds it to the extension too.

## AI Fix

AI Fix suggests a change for a compile error, and checks it before showing it to you:

1. **Common errors are fixed by built-in rules:** a missing package (`\includegraphics` without graphicx, `align` without amsmath, and about 130 other commands and environments) gets a `\usepackage` line, and so do lists that need fonts the browser's TeX lacks (`lmodern`).
2. **Other errors go to a language model**, with the line to fix, the lines around it and a plain-words note on what that TeX error usually means.
3. **TeX checks the change.** The project is typeset once in memory with the change applied, and the change is labelled *Checked* only if the error is gone. If the model's first answer doesn't work, it's shown what went wrong and gets one more try. Nothing is written to your files until you click **Apply**.

Errors TeX reports without a line, such as "File ended while scanning use of \textbf" for a missing `}`, are traced back to where the unclosed argument starts, so the problems list can jump there and AI Fix can work on them.

Some mistakes TeX notices far from where they are. Without its `\end{figure}`, a figure runs on, and TeX complains only at the next figure, section or `\end{document}`. A missing `}` in `\includegraphics{...}` is reported at the end of the paragraph. TypeToTeX traces these back:

- **Environments:** it follows the `\begin`/`\end` pairs and lists first the one that's never closed (or closed without being opened), at its own line. TeX's later errors point back to it.
- **Where the missing line goes:** decided from what the environment can hold. A figure holds lines such as `\centering`, `\caption` and `\label`; it ends before a blank line, comment, section or paragraph of text that follows. A list ends after its last `\item`. TeX's check confirms the choice, and if it fails, the model is shown the whole environment and asked where it ends.
- **Text outside the document:** when a file has no `\documentclass`, AI Fix adds the lines that make it a document, or offers to compile the project's complete document instead. It also adds a missing `\begin{document}`, and moves text out of the preamble.
- **Files:** for an image or `\input` file TeX can't find, AI Fix looks in the project for it: the same name in another folder (`fig/` rather than the top), another image extension, or a name a typo apart. It prefers folders the document already uses. If nothing fits, it says so rather than guessing a path.
- **Misspellings:** a misspelled `\begin` or `\end` (`\beign{center}`) is left to the usual fix, which corrects the spelling.

Choose the model in **Settings → AI**. Your document stays on your computer with every option:

| Option | What it uses | Notes |
|---|---|---|
| **Automatic** (default) | Chrome's built-in model if this computer has one, else a model in the browser | |
| **Chrome's built-in model** | Gemini Nano, through Chrome's Prompt API | Needs Chrome 138 or later and a supported computer. Chrome downloads it once. |
| **A model in the browser** | Qwen2.5 Coder 1.5B (about 900 MB) or 3B (about 1.7 GB), run on the GPU with [WebLLM](https://github.com/mlc-ai/web-llm) | Downloaded once, after you agree, and kept in the extension's storage. Needs WebGPU. |
| **A model server on this computer** | Ollama, LM Studio or another OpenAI-compatible server on `localhost` | Chrome asks once for permission to reach it. For Ollama, allow the extension with `OLLAMA_ORIGINS=chrome-extension://*`. |

### How well it works

Measured with `npm run eval` (see [Build](#build)) on 35 small documents, each with one common mistake: math outside `$…$`, an unescaped `&`, `#`, `%` or `_`, misspelled commands and environments, unbalanced braces, mismatched environments, figures, lists and other environments missing their `\end` or `\begin`, extra table columns, `\left` without `\right`, double subscripts, missing units and missing packages. A case counts as fixed when TeX's check confirms the error is gone with nothing new broken.

| Model | Fixed | Time per fix |
|---|---|---|
| Qwen2.5 Coder 1.5B in the browser (default) | 23–24 of the first 29 (5 by the built-in rules); the 6 environment cases are fixed by the rules | about 2 s; the first use downloads about 900 MB, and later visits load it in a few seconds |
| Qwen2.5 Coder 7B through LM Studio | 34 of 35 (12 by the built-in rules) | about 2.6 s on average (rule fixes take a fraction of a second) |

The 1.5B model still misses some cases that need more than a one-line change: a whole new list around a stray `\item`, or a table row with an extra cell. When it can't find a change that compiles, AI Fix says so instead of offering a broken one. Without the rules (`&rules=off`), the 7B model fixes 6 of the 7 environment cases by itself, given the whole environment. Qwen2.5 Coder 3B and Chrome's built-in model haven't been measured yet.

### Autocomplete

**Words.** From the second letter, a list offers words: your project's own first (and those in your bibliography's titles), the ones that usually follow what you just wrote before others, then common academic words. When the word is complete, similar words are listed too: *show* gives *demonstrate*, *illustrate*. Tab takes the first, ↓ picks another; Enter just starts a new line. Ctrl+Space between words lists what often comes next. After a space, grey text finishes phrases that leave little doubt (*in contrast* → *to*), including ones you keep writing. None of this needs a model.

**Sentences.** With an AI model, grey text shows how the sentence might go on when you pause after a space at the end of a line. It appears as it's written, and stops before any number, label or citation your text doesn't have. Tab accepts it, Ctrl+→ takes one word, Esc dismisses it, and Alt+\ asks at once. The button in the editor's corner says whether it's on; **Suggest whole sentences** there means no model is ready yet, and leads to **Settings → AI**, where you can get one. A model you've already downloaded is used before one that still has to be, and the model for pictures is used when it's the only one.

### Improve writing

Select some text and click **Improve writing**, or press Ctrl+Shift+G for the paragraph at the cursor. It can fix grammar, make the text clearer, or shorten it. Every change is marked in the text, and a click leaves it out. The model never sees citations, references, math or comments, and an answer that loses one of them, or changes a command or a number, is refused, and the dialog says why. Sure mistakes, such as a sentence starting with a small letter or a word typed twice, are corrected even then; the first word of a selection gets a capital only if a sentence starts there. Line breaks stay where they are.

### Chat

Open **Chat** from the bar on the left (Ctrl+Shift+E), or select text and click **Ask AI**. **About** says what goes with your question:

- **Whatever fits the question** (the usual choice): your selection if there is one, the lines around the cursor when you ask about "here" or about LaTeX, a figure when you ask about one, and otherwise the whole project.
- **The whole project:** every `.tex` and `.bib` file is searched for the places that fit, and the model answers from those alone. Small numbers in the answer link to the places it comes from. If none of them has the answer, it says so.
- **Around the cursor**, **a figure**, or **Nothing of mine**.

For tables, the app itself works out highest, lowest, order, differences and averages, since small models get these wrong. A number in an answer that isn't in those places is pointed out. If no model is ready, you still get the list of places.

LaTeX in an answer can replace the selection you asked about or go in at the cursor; TeX tries it first, and if it causes a new error you decide whether to use it anyway. Only the last few messages are remembered, and the chat is gone when you close the project.

**How right it is:** measured on 64 questions about three small projects made for testing, 8 of them with no answer in the project:

| Model | Right answers | Made up an answer when there was none |
|---|---|---|
| Qwen2.5-VL 3B in the browser | 46 of 56 | 1 of 8 |
| `qwen2.5-coder-7b-instruct` in LM Studio | 54 of 56 | 0 of 8 |

The 3B model's usual mistake is to say the project doesn't say when it does. Wrong answers mostly come without a warning: the check finds numbers from nowhere, not true facts used wrongly. The Qwen2.5 Coder models for the browser haven't been measured. Qwen3.5 4B hasn't been measured on these questions either. Check anything that matters.

### Ask about a figure

Made with blind and low-vision readers in mind. Choose a figure under **About**, or run **Ask about a figure** in the command palette (Ctrl+K), which picks the one at the cursor. Then ask: *What are the axes? Which line ends highest? Is there a dip?*

- **What the model is given:** the picture, the words and numbers printed in it, its caption, what your text says about it, and the TikZ code if it's drawn with that. A picture needs a model that can see (below).
- **Numbers read off the picture** are pointed out, since they may be wrong. In a PDF figure the app tells them from printed ones; in a PNG or JPG it can't read the print, and says so.
- **Which model answered** is shown under each answer. Under Automatic, pictures go to the one chosen as **Model for pictures** (Qwen3.5 4B unless you pick another). Chrome's built-in model hasn't been measured on figures, so it looks at them only where the browser can't run that one, or when you choose it under **Model**.
- **A second look:** after answering from a picture, the model is asked separately whether the figure has the answer at all. If it says no, the answer gets a warning. This takes about as long as the answer did; **Stop** skips it and keeps the answer.
- **With a screen reader:** you hear the whole answer once it's finished, with its source and any warning. Each question and answer has a heading to jump to, and everything works from the keyboard.

How right the answers are, on 117 questions about 20 figures from published papers, 39 of which the figure doesn't answer:

| Model | Right | Made up an answer, or didn't admit there was none | Right when there was no warning |
|---|---|---|---|
| **Qwen3.5 4B** (recommended) | 67 of 78 | 2 of 39 | 63 of 73 |
| Qwen2.5-VL 3B | 53 of 78 | 24 of 39 | 40 of 55 |

Either takes about 27 seconds for each question on an Apple M2 laptop, with the second look. The second look warned about every made-up answer of both, but with Qwen3.5 4B it caught only 1 of the 11 other mistakes. No warning doesn't mean an answer is right: **don't rely on an answer about a picture without checking it.**

### From a picture

Paste a screenshot into a `.tex` file, drop a picture there, or choose *Table or formula from a picture* in the command palette. Then say what's in it:

- **Table** or **Formula:** the model for pictures copies it, TeX typesets the copy under your picture, and you can correct any cell or the formula before you insert it. Compare the numbers: TeX can tell that a copy compiles, not that it was read correctly.
- **Insert the picture itself:** saves it in the project's figures folder and adds a `figure`.

### Images as PDF

**Convert images to PDF** in the command palette, or **Convert to PDF…** in an image's menu in the file list, gives PNG and JPG images a PDF beside them and points every `\includegraphics` at it, after a check with TeX. Nothing is lost: a JPG goes into the PDF byte for byte, a PNG keeps every pixel and its transparency, and the page is exactly the image, at the size TeX gives it. The originals stay. The pixels are the same, so it doesn't get sharper. **Save images as PDF too**, in Settings, does this for each image you upload or paste; it's off at first.

### Figure descriptions

Readers who use a screen reader hear a figure's description, if it has one, in place of the picture. After each compile, the Problems list points out figures that have none. Their **Describe** button drafts one with the same model on your computer:

- **What the model is given:** the caption, the sentences that refer to the figure (`\ref{fig:…}`), and either the figure's image or the TikZ code that draws it (in the figure or in a file it `\input`s). PDF, PNG, JPEG and SVG images are drawn at up to 1024 pixels; EPS can't be shown. For a PDF figure, the words printed in it (labels, legends, axis values) are read out of the PDF too.
- **Where it goes:** with the ACM class, as `\Description{…}` after the caption, which the class asks for. Elsewhere, as `alt={…}` in the `\includegraphics` options, which LaTeX's tagged-PDF support reads (the built-in TeX accepts it but doesn't tag PDFs yet). A drawing-only figure outside ACM has nowhere to put one, so it isn't pointed out.
- **Checked, not trusted:** the draft is compiled before it's shown, and it's put in only when you click **Apply**. Read it over: you know what the figure shows.
- **Which model:** TikZ figures work with any model. So do PDF figures with words in them, such as plots from matplotlib or diagrams from draw.io: when no model that can see is ready, the usual model writes from the figure's words and caption, and the panel says so, with a **Look at the image instead** button. Other images need a model that can see:

  | For image figures | Download | Notes |
  |---|---|---|
  | Chrome's built-in model | none | If Chrome lets it take images on your computer. Not measured on figures. Used when you choose it under **Model**, or under Automatic where the browser can't run the others. |
  | **Qwen3.5 4B** in the browser (default) | about 3.0 GB | The most often right about figures. Needs WebGPU; tried on a Mac with 16 GB of memory. Run with [Transformers.js](https://github.com/huggingface/transformers.js). |
  | Qwen2.5-VL 3B in the browser | about 2.6 GB | Makes up answers about figures much more often. Its licence doesn't allow commercial use. Used only if you pick it. |
  | A vision model in LM Studio or Ollama | in your server | Such as `qwen2.5-vl-3b-instruct`, `gemma-3-4b-it` or `moondream`. Enter it under **Vision model name** in Settings; AI Fix keeps using your other model. |

  Choose under **Model for pictures** in Settings → AI. A browser model downloads only when you first describe an image, after you agree.

Turn the notes off with **Point out figures without a description** in Settings → AI.

### Deleting downloaded models

**Settings → AI → Downloaded models** lists each model downloaded into the extension, what it's for and how much space it takes, with a **Delete** button. A deleted model is downloaded again, after you agree, the next time it's needed. Chrome's built-in model belongs to Chrome, which manages it itself.

## Improve table

Every table in the editor has a small **Improve table** button beside its `\begin{tabular}` (also in the command palette: *Improve the table at the cursor*). It works by fixed rules, not a language model, so it needs no download and works with AI turned off.

- **Lines:** horizontal lines at the top, under the header and at the bottom (the `booktabs` style), under every row, or none; vertical lines between columns, around the table too, or none.
- **Titles and cells:** center the titles or everything, or line numbers up: to the right, or at the decimal point (with `siunitx`) when they have different numbers of decimals.
- **Spacing:** compact or roomy.
- **Fit the page:** when the table sticks out of the text, it tries wrapping long text, less space between columns, slightly smaller text and, in two-column papers, spanning both columns. TeX typesets each one, and the first that fits is used.
- **Number the rows** in a new first column, if they aren't numbered yet.
- **Sort** by any column (each group between rules on its own), or **swap rows and columns**.
- **Move, join or split:** pick cells in a small grid, move their row or column, join them across columns and rows, or split them again. Joining repeated text writes it once.

Joined rows are written with `\multirow` when the document loads that package, and otherwise with plain LaTeX that needs none (the built-in TeX doesn't include `multirow`).

You see the table before and after as TeX typesets it. A change is only offered when every word is still there and the whole document compiles without new errors; Undo takes it back.

It handles `tabular`, `tabular*` and `tabularx`, not `longtable`. Tables with a comment in the middle of a row, or `\verb`, are left alone. Tables with joined rows can't be sorted until they're split.

## Resize and move to a file

With the cursor in a figure, table or drawing, two buttons appear beside its `\begin`; they also appear over a selection of several lines, and in the command palette.

- **Resize** sets the width as a share of the column. An image gets a `width=`; anything else goes in a `\resizebox`, opened before it and closed after it, inside the figure so its caption keeps its size. Resizing again changes the width, and **Own size** takes the box off.
- **Move to file** puts the part in a new `.tex` file, named after its label and in the kind of folder your project uses, and leaves `\input{…}` in its place. Or it adds the part to a file you have. A selection is widened to whole environments, so nothing is cut in half.

Both compile the document with the change before you can apply it. Undo in the editor takes back the change there; a new file stays.

Typing `\resizebox`, `\scalebox` or `\rotatebox` before a table, drawing or image puts the command around it. `\begin{minipage}` gives two side by side, with an image, caption and label each inside a figure.

## Limits

The engine is [BusyTeX](https://github.com/busytex/busytex), TeX Live 2023 built for WebAssembly, plus PGF/TikZ 3.1.10 and the ACM template (`acmart`) with its fonts.

- **LuaLaTeX** isn't available yet: it crashes in this BusyTeX build. Documents that ask for it are built with XeLaTeX, with a note in Problems.
- **No shell escape**, so packages that run other programs (`minted`, `--shell-escape` tricks) don't work.
- **Bibliographies use BibTeX** (bibtex8). For biblatex, use `backend=bibtex`; biber isn't included.
- **Bundled packages** are TeX Live's basic set plus the common LaTeX, font and science collections (amsmath, graphicx, hyperref, geometry, beamer, TikZ, natbib, siunitx, acmart and more). A missing package stops the build with "File not found"; copying its `.sty` file into the project folder fixes that.
- `\usepackage[T1]{fontenc}` needs `\usepackage{lmodern}` too, because the EC fonts aren't bundled. The templates already include it.
- **Speed:** a 19-page `acmart` paper with TikZ figures takes about 2 s per pdfLaTeX pass, so a Full build with a bibliography (three passes) takes about 6 s. XeLaTeX is two to three times slower. While writing, Fast mode (one pass) is quickest.
- **GitHub sync** from the desktop app isn't in the extension yet.

## Licence

TypeToTeX is free for non-commercial use under the [PolyForm Noncommercial License 1.0.0](LICENSE). The bundled TeX engine and packages keep their own licences; see `busytex/LICENSE.txt` in the built extension. Recording credits and licenses are in `sounds/CREDITS.txt` and `sounds/typing/*/SOURCE.txt`.
