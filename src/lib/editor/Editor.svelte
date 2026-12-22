<script lang="ts">
  import { textChanges } from "./diff";
  import { onMount } from "svelte";
  import { EditorState, EditorSelection, Compartment, StateEffect, StateField, type Extension } from "@codemirror/state";
  import { EditorView, Decoration, keymap, lineNumbers, highlightActiveLineGutter, drawSelection } from "@codemirror/view";
  import { activeLine } from "./activeLine";
  import { tableButtons } from "./tableButtons";
  import { blockButtons } from "./blockButtons";
  import { mover, resizer } from "../blocks/blocks.svelte";
  import { tables } from "../tables/tables.svelte";
  import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
  import { bracketMatching, indentOnInput } from "@codemirror/language";
  import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
  import { latexCompletions, openOnBrace } from "./completion";
  import { carrySearch, findAndReplace } from "./search";
  import { tidyPaste } from "./paste";
  import { ghostText } from "./ghost";
  import { suggestText } from "../ai/suggest";
  import { multipleCursors } from "./multicursor";
  import { searchKeymap, highlightSelectionMatches, getSearchQuery, searchPanelOpen, setSearchQuery } from "@codemirror/search";
  import { insertionSound } from "./soundCues";
  import { latex } from "./latex";
  import { paperTheme, paperHighlight } from "./theme";
  import { wrapSelection } from "./formatting";
  import { app } from "../store.svelte";
  import { viewKind } from "../paths";
  import { themeVariables } from "./themes";

  // A brief highlight on the line a jump landed on (from the PDF or the problems list).
  const flashLine = StateEffect.define<number | null>();
  const flashMark = Decoration.line({ class: "cm-flash-line" });
  const flashField = StateField.define({
    create: () => Decoration.none,
    update(deco, tr) {
      deco = deco.map(tr.changes);
      for (const e of tr.effects) {
        if (e.is(flashLine)) deco = e.value === null ? Decoration.none : Decoration.set([flashMark.range(e.value)]);
      }
      return deco;
    },
    provide: (f) => EditorView.decorations.from(f),
  });

  let host: HTMLDivElement;
  let view: EditorView | undefined;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  // One EditorState per file keeps undo history and cursor when switching tabs.
  const states = new Map<string, EditorState>();
  const wrapping = new Compartment();
  const fontSize = new Compartment();
  let shown: string | null = null;
  const themeStyle = $derived(
    Object.entries(themeVariables(app.settings.editorTheme)).map(([k, val]) => `${k}:${val}`).join(";"),
  );

  function extensions(path: string): Extension[] {
    return [
      lineNumbers(),
      highlightActiveLineGutter(),
      drawSelection(),
      activeLine, // after drawSelection: its layer goes underneath the selection
      multipleCursors,
      history(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      highlightSelectionMatches(),
      findAndReplace,
      flashField,
      path.endsWith(".tex") ? tableButtons((line) => tables.open(path, line)) : [],
      path.endsWith(".tex") ? blockButtons({ resize: () => resizer.open(path), move: () => mover.open(path) }) : [],
      autocompletion({
        override: [
          latexCompletions({
            labels: () => app.index.labels,
            citations: () => app.index.citations,
            macros: () => app.index.macros,
            environments: () => app.index.environments,
            files: () => app.filePaths(),
            packages: () => app.index.packages,
            sources: () => Object.entries(app.buffers).filter(([p]) => p !== path && p.endsWith(".tex")).map(([, b]) => b.text),
          }),
        ],
        icons: false,
      }),
      openOnBrace,
      path.endsWith(".tex") ? tidyPaste({ enabled: () => app.settings.tidyPaste, onTidy: () => app.notify("Joined broken lines in the pasted text. Undo puts them back.") }) : [],
      ghostText({
        enabled: () => app.settings.ai.suggestions && app.settings.ai.provider !== "off",
        suggest: (ctx, signal) => suggestText(ctx, signal, $state.snapshot(app.settings.ai)),
      }),
      latex,
      paperTheme,
      paperHighlight,
      wrapping.of(app.settings.wordWrap ? EditorView.lineWrapping : []),
      fontSize.of(EditorView.theme({ ".cm-scroller": { fontSize: `${app.settings.editorFontSize}px` } })),
      keymap.of([
        { key: "Mod-s", run: () => (app.saveAndMaybeCompile(path), true), preventDefault: true },
        { key: "Mod-Enter", run: () => (app.compile(), true), preventDefault: true },
        { key: "Mod-Shift-Enter", run: () => (app.compile("draft"), true), preventDefault: true },
        { key: "Mod-Alt-j", run: () => (app.syncToPdf(path), true), preventDefault: true },
        ...completionKeymap,
        { key: "Mod-b", run: wrapSelection("\\textbf{", "}") },
        { key: "Mod-i", run: wrapSelection("\\textit{", "}") },
        { key: "Mod-m", run: wrapSelection("$", "$") },
        ...closeBracketsKeymap,
        ...searchKeymap,
        ...historyKeymap,
        indentWithTab,
        ...defaultKeymap,
      ]),
      // Observe keys even when the keymap handles them, including Enter and Backspace.
      EditorView.domEventObservers({
        keydown: (e) => { if (!e.repeat) app.typed(e); },
        copy: () => app.sound("copy"),
      }),
      EditorView.updateListener.of((u) => {
        if (u.transactions.some(t => t.isUserEvent("select.search"))) {
          clearTimeout(searchTimer);
          app.sound("match");
        } else if (u.transactions.some(t => t.effects.some(e => e.is(setSearchQuery)))) {
          // Wait for a pause in typing. Find Next above already announces a match.
          clearTimeout(searchTimer);
          if (app.settings.soundEvents.match || app.settings.soundEvents.empty) {
            searchTimer = setTimeout(() => {
              if (!view || !searchPanelOpen(view.state)) return;
              const query = getSearchQuery(view.state);
              if (query.valid) app.sound(query.getCursor(view.state).next().done ? "empty" : "match");
            }, 300);
          }
        }
        if (u.docChanged) {
          app.edit(path, u.state.doc.toString());
          for (const tr of u.transactions) {
            const events = app.settings.soundEvents;
            const cue = events.citation || events.equation ? insertionSound(tr) : null;
            if (cue && events[cue]) app.sound(cue);
            else if (tr.isUserEvent("input.paste")) app.sound("paste");
            else if (tr.isUserEvent("input.complete")) app.sound("complete");
            else if (tr.isUserEvent("undo")) app.sound("undo");
            else if (tr.isUserEvent("redo")) app.sound("redo");
          }
        }
        if (u.selectionSet || u.docChanged) noteCursor(u.state);
      }),
    ];
  }

  function noteCursor(state: EditorState) {
    const { from, to, head } = state.selection.main;
    app.cursorLine = state.doc.lineAt(head).number;
    app.selection = { from, to };
  }

  function show(path: string | null) {
    if (!view) return;
    clearTimeout(searchTimer);
    const left = shown ? view.state : null;
    if (left) states.set(shown!, left);
    shown = path;
    if (!path) return;
    let state = states.get(path);
    const text = app.buffers[path]?.text ?? "";
    if (!state || state.doc.toString() !== text) {
      state = EditorState.create({ doc: text, extensions: extensions(path) });
    }
    view.setState(state);
    if (left) carrySearch(view, left);
    noteCursor(state);
    view.focus();
  }

  onMount(() => {
    view = new EditorView({ parent: host });
    show(app.active && !viewKind(app.active) ? app.active : null);
    return () => { clearTimeout(searchTimer); view?.destroy(); };
  });

  $effect(() => {
    // Images and PDFs have no text buffer; they show in the viewer over the editor.
    const path = app.active && !viewKind(app.active) ? app.active : null;
    if (path !== shown) show(path);
  });

  // Forget cached states for files that were closed.
  $effect(() => {
    for (const p of [...states.keys()]) if (!app.openPaths.includes(p)) states.delete(p);
  });

  // Jump to a line when asked (from the problems list, and later from SyncTeX).
  $effect(() => {
    const r = app.reveal;
    if (!r || !view || r.path !== shown) return;
    const line = view.state.doc.line(Math.min(Math.max(1, r.line), view.state.doc.lines));
    view.dispatch({
      selection: EditorSelection.cursor(line.from),
      effects: [EditorView.scrollIntoView(line.from, { y: "center" }), flashLine.of(line.from)],
    });
    view.focus();
    const v = view;
    const seq = r.seq;
    setTimeout(() => { if (app.reveal?.seq === seq && v === view) v.dispatch({ effects: flashLine.of(null) }); }, 1600);
  });

  // An open file changed on disk: replace the text but keep undo history.
  $effect(() => {
    const r = app.diskReload;
    if (!r || !view) return;
    const text = app.buffers[r.path]?.text ?? "";
    if (r.path === shown) {
      // Replace only the lines that differ, so the cursor and scroll position stay where they were.
      const changes = textChanges(view.state.doc.toString(), text);
      if (changes.length) view.dispatch({ changes });
    } else {
      states.delete(r.path);
    }
  });

  $effect(() => {
    const wrap = app.settings.wordWrap;
    const size = app.settings.editorFontSize;
    view?.dispatch({
      effects: [
        wrapping.reconfigure(wrap ? EditorView.lineWrapping : []),
        fontSize.reconfigure(EditorView.theme({ ".cm-scroller": { fontSize: `${size}px` } })),
      ],
    });
  });
</script>

<div class="editor" bind:this={host} class:hidden={!app.active} style={themeStyle}></div>

<style>
  .editor { height: 100%; overflow: hidden; }
  .hidden { display: none; }
  .editor :global(.cm-line.cm-flash-line) {
    background: color-mix(in srgb, var(--accent) 22%, transparent);
    animation: line-fade 1.6s ease-out forwards;
  }
  @keyframes line-fade {
    0%, 60% { background: color-mix(in srgb, var(--accent) 22%, transparent); }
    100% { background: transparent; }
  }
</style>
