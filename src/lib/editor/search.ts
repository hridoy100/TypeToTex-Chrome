// Find and replace: a bar above the text, in the app's own look.
import {
  SearchQuery, closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, replaceAll, replaceNext,
  search, searchPanelOpen, selectMatches, setSearchQuery,
} from "@codemirror/search";
import type { EditorState } from "@codemirror/state";
import { EditorView, keymap, runScopeHandlers, type Panel, type ViewUpdate } from "@codemirror/view";

interface Match { from: number; to: number }

/** Counting stops here, so a search for a single letter stays quick. */
const MOST = 9999;

/** Every match, in order. None while the pattern is empty or unfinished. */
export function matchesOf(state: EditorState, query: SearchQuery): Match[] {
  const found: Match[] = [];
  if (!query.valid) return found;
  const cursor = query.getCursor(state);
  for (let step = cursor.next(); !step.done && found.length < MOST; step = cursor.next()) {
    if (step.value.from < step.value.to) found.push({ from: step.value.from, to: step.value.to });
  }
  return found;
}

/** What to say about them: which one is selected, how many there are, or why there are none. */
export function matchStatus(query: SearchQuery, matches: Match[], selected: Match): string {
  if (!query.search) return "";
  if (!query.valid) return "Invalid pattern";
  if (!matches.length) return "No results";
  const at = matches.findIndex((m) => m.from === selected.from && m.to === selected.to);
  const count = `${matches.length}${matches.length === MOST ? "+" : ""}`;
  return at < 0 ? `${count} found` : `${at + 1} of ${count}`;
}

const icon = (path: string) =>
  `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;

function button(className: string, label: string, content: string, run: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = className;
  b.innerHTML = content;
  b.title = label;
  b.setAttribute("aria-label", label);
  b.addEventListener("click", run);
  return b;
}

function field(label: string): HTMLInputElement {
  const input = document.createElement("input");
  input.placeholder = label;
  input.spellcheck = false;
  input.autocomplete = "off";
  input.setAttribute("aria-label", label);
  return input;
}

function box(className: string, ...children: HTMLElement[]): HTMLElement {
  const div = document.createElement("div");
  div.className = className;
  div.append(...children);
  return div;
}

/** Whether the replace row is out, for every file until the app closes. */
let replacing = true;

class FindBar implements Panel {
  dom: HTMLElement;
  top = true;
  private query: SearchQuery;
  private matches: Match[];
  /** Where typing searches from: the cursor's place, or the match last gone to. */
  private origin: number;
  private committing = false;
  private find = field("Find");
  private replacement = field("Replace with");
  private status = document.createElement("span");
  private expand: HTMLButtonElement;
  private options: Array<{ key: "caseSensitive" | "wholeWord" | "regexp"; button: HTMLButtonElement }>;
  private needMatch: HTMLButtonElement[];

  constructor(private readonly view: EditorView) {
    this.query = getSearchQuery(view.state);
    this.matches = matchesOf(view.state, this.query);
    this.origin = view.state.selection.main.from;

    const option = (key: "caseSensitive" | "wholeWord" | "regexp", label: string, text: string) => ({
      key,
      button: button("find-option", label, text, () => {
        this.commit({ [key]: !this.query[key] });
        this.find.focus();
      }),
    });
    this.options = [
      option("caseSensitive", "Match upper and lower case", "Aa"),
      option("wholeWord", "Whole words only", "<u>ab</u>"),
      option("regexp", "Regular expression", ".*"),
    ];
    const previous = button("find-icon", "Previous match (Shift+Enter)", icon("M4 10l4-4 4 4"), () => findPrevious(view));
    const next = button("find-icon", "Next match (Enter)", icon("M4 6l4 4 4-4"), () => findNext(view));
    const select = button("find-icon", "Select every match, to edit them together", icon("M2.5 3.5h6 M2.5 8h6 M2.5 12.5h6 M12 2v3 M12 6.5v3 M12 11v3"), () => {
      if (selectMatches(view)) view.focus();
    });
    const one = button("find-button", "Replace this match and go to the next (Enter)", "Replace", () => replaceNext(view));
    const all = button("find-button", "Replace every match in this file", "Replace all", () => this.replaceEvery());
    this.needMatch = [previous, next, select, one, all];
    this.expand = button("find-icon find-expand", "", icon("M6 4l4 4-4 4"), () => {
      replacing = !replacing;
      this.render();
      (replacing ? this.replacement : this.find).focus();
    });
    const close = button("find-icon", "Close (Esc)", icon("M4 4l8 8 M12 4l-8 8"), () => closeSearchPanel(view));

    this.find.setAttribute("main-field", "true");
    this.find.addEventListener("input", () => this.commit({ search: this.find.value }));
    this.replacement.addEventListener("input", () => this.commit({ replace: this.replacement.value }));
    this.status.className = "find-status";
    this.status.setAttribute("role", "status");

    this.dom = box(
      "find-bar",
      this.expand,
      box(
        "find-rows",
        box("find-row", box("find-field", this.find, ...this.options.map((o) => o.button)), box("find-actions", this.status, previous, next, select)),
        box("find-row find-replace", box("find-field", this.replacement), box("find-actions", one, all)),
      ),
      close,
    );
    this.dom.setAttribute("role", "search");
    this.dom.addEventListener("keydown", (e) => this.key(e));
    this.fill();
    this.render();
  }

  mount() {
    this.find.focus();
    this.find.select();
  }

  update(u: ViewUpdate) {
    const query = getSearchQuery(u.state);
    const changed = !query.eq(this.query);
    if (changed) {
      this.query = query;
      this.fill();
    }
    if (changed || u.docChanged) this.matches = matchesOf(u.state, query);
    if (u.docChanged) this.origin = u.changes.mapPos(this.origin);
    if (u.selectionSet && !this.committing) this.origin = u.state.selection.main.from;
    if (changed || u.docChanged || u.selectionSet || this.committing) this.render();
  }

  /** Search for something else, going to the first match from where the search began. */
  private commit(change: Partial<Record<"search" | "replace", string> & Record<"caseSensitive" | "wholeWord" | "regexp", boolean>>) {
    const { search, replace, caseSensitive, wholeWord, regexp } = { ...this.current(), ...change };
    this.query = new SearchQuery({ search, replace, caseSensitive, wholeWord, regexp, literal: true });
    const effects = [setSearchQuery.of(this.query)];
    this.committing = true;
    if ("replace" in change) this.view.dispatch({ effects });
    else {
      this.matches = matchesOf(this.view.state, this.query);
      const match = this.matches.find((m) => m.from >= this.origin) ?? this.matches[0];
      if (match) {
        this.view.dispatch({
          effects: [...effects, EditorView.scrollIntoView(match.from, { y: "nearest", yMargin: 60 })],
          selection: { anchor: match.from, head: match.to },
        });
      } else this.view.dispatch({ effects });
    }
    this.committing = false;
  }

  private current() {
    const { search, replace, caseSensitive, wholeWord, regexp } = this.query;
    return { search, replace, caseSensitive, wholeWord, regexp };
  }

  private replaceEvery() {
    const count = this.matches.length;
    if (replaceAll(this.view)) this.status.textContent = `${count}${count === MOST ? "+" : ""} replaced`;
    this.status.classList.remove("none");
    this.find.setAttribute("aria-invalid", "false");
  }

  private key(e: KeyboardEvent) {
    // Enter also finishes a character in Chinese, Japanese and Korean input.
    if (e.isComposing) return;
    if (runScopeHandlers(this.view, e, "search-panel")) e.preventDefault();
    else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.target === this.find) (e.shiftKey ? findPrevious : findNext)(this.view);
      else if (e.target === this.replacement) replaceNext(this.view);
      else return;
      e.preventDefault();
    }
  }

  private fill() {
    if (this.find.value !== this.query.search) this.find.value = this.query.search;
    if (this.replacement.value !== this.query.replace) this.replacement.value = this.query.replace;
  }

  private render() {
    this.status.textContent = matchStatus(this.query, this.matches, this.view.state.selection.main);
    const none = !!this.query.search && !this.matches.length;
    this.status.classList.toggle("none", none);
    this.find.setAttribute("aria-invalid", String(none));
    for (const o of this.options) o.button.setAttribute("aria-pressed", String(this.query[o.key]));
    // Not `disabled`: that would drop the focus, and Esc with it, after the last replacement.
    for (const b of this.needMatch) b.setAttribute("aria-disabled", String(!this.matches.length));
    this.dom.classList.toggle("replacing", replacing);
    this.expand.setAttribute("aria-expanded", String(replacing));
    this.expand.title = replacing ? "Hide replace" : "Show replace";
    this.expand.setAttribute("aria-label", this.expand.title);
  }

  showReplace() {
    replacing = true;
    this.render();
    this.replacement.focus();
    this.replacement.select();
  }
}

const bars = new WeakMap<EditorView, FindBar>();

/** Open the bar on the selected words, or on the last search when several lines are selected. */
function open(view: EditorView): boolean {
  const before = getSearchQuery(view.state);
  openSearchPanel(view);
  if (getSearchQuery(view.state).search.includes("\n")) {
    const { replace, caseSensitive, wholeWord, regexp } = before;
    const search = before.search.includes("\n") ? "" : before.search;
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search, replace, caseSensitive, wholeWord, regexp, literal: true })) });
  }
  return true;
}

function openReplace(view: EditorView): boolean {
  open(view);
  bars.get(view)?.showReplace();
  return true;
}

/** Keep the bar and what it searches for when another file's text is shown. */
export function carrySearch(view: EditorView, from: EditorState) {
  if (!searchPanelOpen(from)) closeSearchPanel(view);
  else {
    if (!searchPanelOpen(view.state)) openSearchPanel(view);
    view.dispatch({ effects: setSearchQuery.of(getSearchQuery(from)) });
  }
}

/** Goes before searchKeymap, whose Mod-f it replaces. */
export const findAndReplace = [
  // Literal: otherwise \newcommand would look for a line break and "ewcommand", and \textbf for a tab.
  search({
    top: true,
    literal: true,
    createPanel: (view) => {
      const bar = new FindBar(view);
      bars.set(view, bar);
      return bar;
    },
  }),
  keymap.of([
    { key: "Mod-f", run: open, scope: "editor search-panel", preventDefault: true },
    { key: "Ctrl-h", mac: "Mod-Alt-f", run: openReplace, scope: "editor search-panel", preventDefault: true },
  ]),
  EditorView.theme({
    ".cm-panels.cm-panels-top": { borderBottom: "1px solid var(--rule)", zIndex: 5 },
    ".find-bar": { display: "flex", alignItems: "flex-start", gap: "4px", padding: "8px", font: "13px var(--font-ui)", color: "var(--ink)" },
    ".find-rows": { flex: "1", minWidth: "0", display: "grid", gap: "6px" },
    ".find-row": { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px" },
    ".find-bar:not(.replacing) .find-replace": { display: "none" },
    ".find-field": {
      flex: "1 1 150px", maxWidth: "440px", minWidth: "0", height: "28px", boxSizing: "border-box", display: "flex", alignItems: "center", gap: "2px",
      padding: "0 3px 0 0", background: "var(--paper-raised)", border: "1px solid var(--rule)", borderRadius: "6px",
    },
    // No options inside, so it can be narrower before its buttons move to a line of their own.
    ".find-replace .find-field": { flexBasis: "110px" },
    ".find-field:focus-within": { borderColor: "var(--accent)" },
    ".find-field:has([aria-invalid=true])": { borderColor: "var(--danger)" },
    ".find-field input": {
      flex: "1", minWidth: "0", height: "100%", padding: "0 8px", border: "none", outline: "none", background: "none",
      color: "inherit", font: "12.5px var(--font-mono)",
    },
    ".find-field input::placeholder": { color: "var(--ink-faint)", fontFamily: "var(--font-ui)" },
    // One width in both rows, so the two fields line up.
    ".find-actions": { flex: "0 0 168px", display: "flex", alignItems: "center", gap: "2px" },
    ".find-status": { flex: "1", padding: "0 2px", color: "var(--ink-soft)", fontSize: "12px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
    ".find-status.none": { color: "var(--danger)" },
    ".find-bar button": {
      display: "inline-flex", alignItems: "center", justifyContent: "center", height: "28px", padding: "0", border: "none", borderRadius: "6px",
      background: "none", color: "var(--ink-soft)", font: "inherit", cursor: "pointer", whiteSpace: "nowrap",
    },
    ".find-bar button:hover": { background: "var(--paper-sunk)", color: "var(--ink)" },
    ".find-bar button:focus-visible": { outline: "2px solid var(--accent)", outlineOffset: "-1px" },
    ".find-bar button[aria-disabled=true]": { opacity: "0.45", cursor: "default", background: "none", color: "var(--ink-soft)" },
    ".find-bar button.find-icon": { width: "26px", flex: "none" },
    ".find-bar button.find-button": { flex: "1 1 auto", padding: "0 6px" },
    ".find-replace .find-actions": { gap: "6px" },
    ".find-bar .find-replace button.find-button": { border: "1px solid var(--rule)", background: "var(--paper-raised)" },
    ".find-bar button.find-option": { height: "22px", minWidth: "24px", padding: "0 4px", borderRadius: "4px", font: "11.5px var(--font-mono)" },
    ".find-bar button.find-option[aria-pressed=true]": { background: "var(--accent-soft)", color: "var(--accent)" },
    ".find-expand svg": { transition: "transform 120ms" },
    ".replacing .find-expand svg": { transform: "rotate(90deg)" },
    ".cm-searchMatch": { backgroundColor: "color-mix(in srgb, #facc15 35%, transparent)", borderRadius: "2px" },
    ".cm-searchMatch-selected": { backgroundColor: "color-mix(in srgb, #f97316 28%, transparent)", outline: "1px solid #f97316" },
    // The current match is also the selection; its other occurrences are marked already.
    ".cm-searchMatch .cm-selectionMatch, .cm-selectionMatch:has(.cm-searchMatch)": { backgroundColor: "transparent", outline: "none" },
  }),
];
