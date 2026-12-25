// TypeToTeX on Overleaf: a "TypeToTeX" button next to Recompile compiles the
// project in this browser and shows the PDF on top of
// Overleaf's PDF pane. The project is fetched the way Overleaf's own
// "Download as source (.zip)" menu item does, with the person's own session;
// nothing is sent anywhere else. Close puts Overleaf's own PDF back.
// The button beside it opens Improve writing for the text selected in the editor.
(() => {
  const match = /^\/project\/([0-9a-f]{24})\b/.exec(location.pathname);
  if (!match || window.top !== window) return;
  const projectId = match[1];
  const extensionOrigin = new URL(chrome.runtime.getURL("")).origin;

  // ---- The button ----------------------------------------------------------

  const logo = `<svg viewBox="0 0 256 256" width="16" height="16" aria-hidden="true" style="flex:none"><rect width="256" height="256" rx="56" fill="#450A0A"/><g stroke-linecap="round"><path d="M84 156H172" stroke="#F87171" stroke-width="20"/><path d="M128 120V192" stroke="#450A0A" stroke-width="44" stroke-linecap="butt"/><path d="M128 96V204" stroke="#FFF7ED" stroke-width="28"/><path d="M60 86H196" stroke="#450A0A" stroke-width="44"/><path d="M60 86H196" stroke="#FCA5A5" stroke-width="28"/></g></svg>`;
  const button = document.createElement("button");
  button.type = "button";
  button.innerHTML = `${logo}<span>TypeToTeX</span>`;
  button.title = "Compile this project in your browser with TypeToTeX. Nothing is uploaded.";
  // Improve writing, for the text selected in Overleaf's editor.
  const writeButton = document.createElement("button");
  writeButton.type = "button";
  const pencil = (size) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 20h6"/></svg>`;
  writeButton.innerHTML = pencil(16);
  writeButton.title = "Improve writing (Alt+Shift+G): the selected text, or the paragraph at the cursor. The model runs on your computer.";
  writeButton.setAttribute("aria-label", "Improve writing");
  const holder = document.createElement("span");
  holder.append(button, writeButton);

  const baseStyle =
    "display:inline-flex;align-items:center;justify-content:center;gap:6px;height:28px;white-space:nowrap;flex:none;border-radius:14px;" +
    "border:1px solid #b91c1c;font:600 13px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;cursor:pointer;";
  const plainStyle = "background:#fff;color:#7f1d1d;";
  // Overleaf timed out: worth using now.
  const alertStyle = "background:#b91c1c;color:#fff;";
  // In use. Blue, since Overleaf's Recompile beside it is green.
  const inUseStyle = "background:#1d4ed8;border-color:#1d4ed8;color:#fff;";
  const holderStyle = "display:inline-flex;align-items:center;gap:6px;flex:none;margin-left:8px;";
  const floatStyle = "position:fixed;right:16px;bottom:16px;z-index:2147483646;margin:0;";
  let floating = false;
  let alerted = false;
  /** TypeToTeX's PDF is the one shown, or being made. */
  let inUse = false;
  let compiling = false;
  let writingOpen = false;
  let aiEnabled = true;
  function styleButton() {
    holder.style.cssText = holderStyle + (floating ? floatStyle : "");
    button.style.cssText = baseStyle + "padding:0 10px;" + (alerted ? alertStyle : inUse ? inUseStyle : plainStyle) + (compiling ? "opacity:0.7;" : "");
    button.setAttribute("aria-pressed", String(inUse));
    button.querySelector("span").textContent = alerted ? "Compile with TypeToTeX" : "TypeToTeX";
    button.title = inUse
      ? "You're looking at TypeToTeX's PDF. Click or press ⌘/Ctrl+S to compile again; ✕ goes back to Overleaf's."
      : "Compile this project in your browser with TypeToTeX. Nothing is uploaded.";
    writeButton.style.cssText = baseStyle + "width:28px;padding:0;" + (writingOpen ? inUseStyle : plainStyle) + (aiEnabled ? "" : "display:none;");
    writeButton.setAttribute("aria-pressed", String(writingOpen));
  }
  styleButton();
  button.addEventListener("click", open);
  writeButton.addEventListener("click", () => void improve());
  document.addEventListener("keydown", (e) => {
    if (!aiEnabled || e.code !== "KeyG" || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    void improve();
  }, true);

  // Overleaf's compile shortcuts (⌘/Ctrl + S or Enter) compile with TypeToTeX while its PDF
  // is the one shown. On the window, so this comes before Overleaf's own handler.
  window.addEventListener("keydown", (e) => {
    if (!inUse || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || !/^(s|enter)$/i.test(e.key) || orphaned()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) deliver([{ type: "recompile" }]);
  }, true);

  // The same pencil in the small menu Overleaf shows beside selected text: the newer
  // one with comment and AI buttons, or the older "Add comment" one. It's made afresh
  // for each selection, and takes its look from Overleaf's own classes.
  const menuButton = document.createElement("button");
  menuButton.type = "button";
  menuButton.innerHTML = pencil(20);
  menuButton.title = "Improve writing with TypeToTeX (Alt+Shift+G)";
  menuButton.setAttribute("aria-label", "Improve writing with TypeToTeX");
  menuButton.addEventListener("mousedown", (e) => e.preventDefault()); // keeps the text selected
  menuButton.addEventListener("click", () => void improve());
  const menuDivider = document.createElement("div");
  function placeInMenu() {
    const menu = aiEnabled && document.querySelector(".editor-floating-menu, .review-tooltip-menu");
    if (!menu) {
      menuButton.remove();
      menuDivider.remove();
      return;
    }
    if (menuButton.parentElement === menu) return;
    const kind = menu.classList.contains("editor-floating-menu") ? "editor-floating-menu" : "review-tooltip-menu";
    menuButton.className = `${kind}-button`;
    menuDivider.className = `${kind}-divider`;
    menu.append(menuDivider, menuButton);
  }

  // One switch in TypeToTeX's settings turns the AI features off.
  const readSwitch = (settings) => {
    aiEnabled = settings?.ai?.enabled !== false && settings?.ai?.provider !== "off";
    styleButton();
    placeInMenu();
  };
  chrome.storage.local.get("settings").then((r) => readSwitch(r.settings)).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => area === "local" && changes.settings && readSwitch(changes.settings.newValue));

  /** Overleaf's Recompile button, found by its label (its classes change between releases). */
  function recompileButton() {
    for (const b of document.querySelectorAll("button")) {
      if (!holder.contains(b) && /^\s*Recompile\s*$/.test(b.textContent || "") && b.offsetParent) return b;
    }
    return null;
  }

  function placeButton() {
    const recompile = recompileButton();
    if (recompile) {
      const group = recompile.closest('[role="group"], .btn-group, .compile-button-group') || recompile;
      if (holder.previousElementSibling !== group || floating) {
        floating = false;
        styleButton();
        group.after(holder);
      }
    } else if (!holder.isConnected) {
      // No Recompile button found: float the button in the corner instead.
      floating = true;
      styleButton();
      document.body.append(holder);
    }
  }

  /** Overleaf timed out: point at the button. */
  function noticeTimeout() {
    if (panel.style.display !== "none" || alerted) return;
    alerted = true;
    styleButton();
  }

  let scheduled = 0;
  new MutationObserver((records) => {
    for (const r of records) {
      // Not inside the editor, where the document itself could say "timed out".
      if (r.target.closest?.(".cm-editor") || panel.contains(r.target)) continue;
      for (const n of r.addedNodes) {
        const text = n.nodeType === 1 || n.nodeType === 3 ? n.textContent || "" : "";
        if (text.length < 4000 && /timed out|timeout|took too long|didn.t finish|more compile time/i.test(text)) noticeTimeout();
      }
    }
    placeInMenu();
    if (!scheduled) scheduled = window.setTimeout(() => ((scheduled = 0), placeButton()), 300);
  }).observe(document.documentElement, { childList: true, subtree: true });
  placeButton();

  // ---- The panel -----------------------------------------------------------

  const panel = document.createElement("div");
  panel.style.cssText = "position:fixed;z-index:2147483645;display:none;background:#f4f4f5;";
  const frame = document.createElement("iframe");
  frame.title = "TypeToTeX PDF";
  frame.style.cssText = "border:0;width:100%;height:100%;display:block;";
  panel.append(frame);
  let frameReady = false;
  /** Messages for the panel, until its page has loaded. */
  const queued = [];

  /**
   * The area under Overleaf's Recompile toolbar: where its PDF, or its logs after
   * a timeout, are shown. Found from the toolbar, so it works for either view.
   */
  function underToolbar() {
    const anchor = holder.isConnected && !floating ? holder : recompileButton();
    if (!anchor) return null;
    let toolbar = anchor.parentElement;
    while (toolbar && toolbar.getBoundingClientRect().width < 240) toolbar = toolbar.parentElement;
    if (!toolbar || toolbar.getBoundingClientRect().height > 80) return null;
    let pane = toolbar.parentElement;
    while (pane && pane.getBoundingClientRect().height < 300) pane = pane.parentElement;
    if (!pane || pane === document.body || pane === document.documentElement) return null;
    const t = toolbar.getBoundingClientRect();
    const p = pane.getBoundingClientRect();
    if (p.bottom - t.bottom < 200 || p.width < 240) return null;
    // The panel also takes the toolbar row, except the corner with Overleaf's
    // buttons up to ours (the "notch"), so they stay visible and clickable.
    const notch = anchor === holder ? Math.min(holder.getBoundingClientRect().right - p.left + 8, p.width - 200) : 0;
    if (notch <= 0) return { left: p.left, top: t.bottom, width: p.width, height: p.bottom - t.bottom };
    return { left: p.left, top: t.top, width: p.width, height: p.bottom - t.top, notch, row: t.height, colors: colorsOf(toolbar) };
  }

  /** The toolbar's background and text colours, so our controls in its row match it. */
  function colorsOf(el) {
    let bg = "";
    for (let e = el; e && !bg; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if (c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c)) bg = c;
    }
    return { bg: bg || "#ffffff", fg: getComputedStyle(el).color };
  }

  /** Overleaf's PDF pane, if one is showing. */
  function pdfPane() {
    const selectors = ['[class*="pdf-viewer"]', '[class*="pdfjs-viewer"]', '[class*="pdf-preview"]', '#panel-pdf', ".pdf"];
    let best = null;
    let bestArea = 0;
    for (const el of document.querySelectorAll(selectors.join(","))) {
      if (panel.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 240 || r.height < 200) continue;
      const area = r.width * r.height;
      if (area > bestArea) (best = r), (bestArea = area);
    }
    return best;
  }

  /** Never cover Overleaf's pane divider (and its hide/show button): start right of it. */
  function keepClearOfDivider(r) {
    for (const el of document.querySelectorAll('[data-panel-resize-handle-id], [role="separator"], [class*="resize-handle"], [class*="resizer"]')) {
      if (panel.contains(el)) continue;
      const d = el.getBoundingClientRect();
      if (d.width === 0 || d.width > 40 || d.height < 100) continue;
      if (d.bottom < r.top || d.top > r.top + r.height) continue;
      if (d.right > r.left && d.left < r.left + 40) {
        const shift = d.right - r.left;
        r.left += shift;
        r.width -= shift;
        if (r.notch) r.notch = Math.max(0, r.notch - shift);
      }
    }
  }

  /** Edges on whole screen pixels: between two, everything in the panel is blurred. */
  function snapToPixels(r) {
    const dpr = window.devicePixelRatio || 1;
    const snap = (v) => Math.round(v * dpr) / dpr;
    const [right, bottom] = [snap(r.left + r.width), snap(r.top + r.height)];
    r.left = snap(r.left);
    r.top = snap(r.top);
    r.width = right - r.left;
    r.height = bottom - r.top;
    if (r.notch) r.notch = snap(r.notch);
    if (r.row) r.row = snap(r.row);
  }

  let lastLayout = "";
  let inPane = false;
  function placePanel() {
    if (panel.style.display === "none") return;
    const under = underToolbar();
    if (under) inPane = true;
    // Once the panel has sat in Overleaf's PDF pane, it follows that pane: when
    // the pane is hidden ("Click to hide the PDF") or dragged too narrow, the
    // panel hides too, rather than covering the editor and the divider.
    if (!under && inPane) {
      panel.style.visibility = "hidden";
      return;
    }
    panel.style.visibility = "";
    const r = under || pdfPane();
    if (r) keepClearOfDivider(r);
    // Opened only to improve some text: over the bottom of Overleaf's PDF, the rest stays in view.
    const sheet = writingOpen && !inUse;
    if (r && sheet) {
      const height = Math.min(r.height, Math.max(280, r.height * 0.45));
      Object.assign(r, { top: r.top + r.height - height, height, notch: 0, row: 0, colors: null });
    }
    if (r) snapToPixels(r);
    if (r) Object.assign(panel.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    else {
      // The PDF pane is hidden (editor-only layout): dock on the right.
      const top = sheet ? Math.round(innerHeight * 0.5) : 40;
      Object.assign(panel.style, { left: "55vw", top: `${top}px`, width: "45vw", height: `calc(100vh - ${top}px)` });
    }
    // Cut the notch out of the panel: clipped parts don't take clicks either.
    const notch = r?.notch ?? 0;
    const row = r?.row ?? 0;
    panel.style.clipPath = notch ? `polygon(${notch}px 0, 100% 0, 100% 100%, 0 100%, 0 ${row}px, ${notch}px ${row}px)` : "";
    panel.style.background = notch ? "transparent" : "#f4f4f5";
    const layout = JSON.stringify({ notch, row, colors: r?.colors ?? null, sheet });
    if (frameReady && layout !== lastLayout) {
      lastLayout = layout;
      send({ type: "layout", ...JSON.parse(layout) });
    }
  }
  // ---- The jump arrows -------------------------------------------------------

  // Overleaf's two arrows on the pane divider jump between the code and its own PDF, and are
  // there only once it has one. While TypeToTeX's PDF is shown, these take their place.
  const jump = document.createElement("div");
  jump.style.cssText = "position:fixed;z-index:2147483646;display:none;flex-direction:column;width:26px;box-sizing:border-box;border-radius:13px;";
  for (const [title, path, onclick] of [
    ["Go to code location in PDF", "M4 12h15M14 7l5 5-5 5", () => void showInPdf()],
    ["Go to PDF location in code", "M20 12H5M10 7l-5 5 5 5", () => deliver([{ type: "show-in-code" }])],
  ]) {
    const b = document.createElement("button");
    b.type = "button";
    b.title = title;
    b.setAttribute("aria-label", title);
    b.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
    b.style.cssText = "display:flex;align-items:center;justify-content:center;width:24px;height:24px;margin:1px;padding:0;border:0;border-radius:12px;background:transparent;color:inherit;cursor:pointer;";
    b.onmouseenter = () => (b.style.background = "rgb(255 255 255/.22)");
    b.onmouseleave = () => (b.style.background = "transparent");
    b.addEventListener("mousedown", (e) => e.preventDefault()); // the cursor stays in the editor
    b.addEventListener("click", onclick);
    jump.append(b);
  }
  // Blue, like the button while TypeToTeX is in use.
  jump.style.background = "#1d4ed8";
  jump.style.color = "#fff";
  const hideOwn = document.createElement("style");
  hideOwn.textContent = ".synctex-controls { visibility: hidden !important; }";

  function placeJump() {
    const shown = inUse && inPane && panel.style.display !== "none" && panel.style.visibility !== "hidden";
    jump.style.display = shown ? "flex" : "none";
    if (!shown) {
      jump.remove();
      hideOwn.remove();
      return;
    }
    if (!jump.isConnected) document.body.append(jump);
    if (!hideOwn.isConnected) document.head.append(hideOwn);
    // Where Overleaf has its own, or on the pane's left edge.
    const own = document.querySelector(".synctex-controls:not([hidden])")?.getBoundingClientRect();
    const pane = panel.getBoundingClientRect();
    const there = own && Math.abs(own.left - pane.left) < 60;
    jump.style.left = `${there ? own.left : pane.left - 17}px`;
    jump.style.top = `${there ? own.top : pane.top + 90}px`;
  }

  async function showInPdf() {
    const read = await inEditor("read");
    if (!read.problem) deliver([{ type: "show-in-pdf", file: selectedPath(), text: read.text, line: read.line }]);
  }

  // ---- Live preview ----------------------------------------------------------

  let live = false; // switched on in the panel
  let watched = false;
  /** Have the editor's text sent on while TypeToTeX's PDF is on screen. */
  function watchEditor() {
    const on = live && inUse && inPane && panel.style.display !== "none" && panel.style.visibility !== "hidden";
    if (on === watched) return;
    watched = on;
    if (!on && frameReady) send({ type: "unwatched" });
    window.postMessage({ source: "typetotex-watch", on }, location.origin);
  }

  let openPath = null;
  let openedAt = 0;
  let lateText = 0;
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "typetotex-typed" || !watched) return;
    clearTimeout(lateText);
    const path = selectedPath();
    if (path !== openPath) {
      openPath = path;
      openedAt = Date.now();
    }
    // Just after another file is chosen, the editor may still show the last one: look again later.
    const wait = openedAt + 700 - Date.now();
    if (wait <= 0) return deliver([{ type: "typed", file: path, text: e.data.text, line: e.data.line }]);
    lateText = setTimeout(async () => {
      const read = await inEditor("read");
      if (watched && !read.problem && selectedPath() === path) deliver([{ type: "typed", file: path, text: read.text, line: read.line }]);
    }, wait);
  });

  function placeAll() {
    placePanel();
    placeJump();
    watchEditor();
  }
  setInterval(placeAll, 400);
  // Overleaf's own buttons (hide or show the PDF, layout menus) move the pane at once.
  document.addEventListener("click", (e) => {
    if (panel.contains(e.target)) return;
    for (const ms of [0, 60, 250]) setTimeout(placeAll, ms);
  }, true);
  window.addEventListener("resize", placeAll);

  // ---- From the PDF to the editor ------------------------------------------

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const treeItems = (scope) => [...(scope || document).querySelectorAll('[role="treeitem"]')];
  const nameOf = (el) => (el.getAttribute("aria-label") || el.querySelector(".item-name-button, .entity-name, span")?.textContent || "").trim();
  /** The project path of the file selected in the file list, or null. */
  function selectedPath() {
    const parts = [];
    for (let el = document.querySelector('[role="treeitem"][aria-selected="true"]'); el; el = el.parentElement?.closest('[role="treeitem"]')) parts.unshift(nameOf(el));
    return parts.length ? parts.join("/") : null;
  }
  /** The file tree entry for a name, among the children of a folder entry (or at the top). */
  function entry(name, folder) {
    const scope = folder ? folder.querySelector('[role="group"]') || folder.parentElement : document;
    return treeItems(scope).find((el) => nameOf(el) === name) || null;
  }

  /** What to click on a file tree entry: a folder's expand toggle, or a file's name. */
  function clickTarget(item, folder) {
    const row = item.querySelector(":scope > .entity, :scope > div") || item;
    const buttons = [...row.querySelectorAll("button")];
    if (folder) return buttons.find((b) => /expand|collapse|toggle/i.test(`${b.className} ${b.getAttribute("aria-label") || ""}`)) || buttons[0] || row;
    return row.querySelector(".item-name-button") || buttons.find((b) => !b.closest('[class*="menu"]')) || row;
  }

  /** Ask the script in the page's own world, which can reach the editor. */
  let nextEdit = 0;
  function inEditor(type, data = {}) {
    const id = ++nextEdit;
    return new Promise((resolve) => {
      const done = (result) => {
        clearTimeout(timer);
        window.removeEventListener("message", heard);
        resolve(result);
      };
      const heard = (e) => e.source === window && e.data?.source === "typetotex-editor" && e.data.id === id && done(e.data);
      const timer = setTimeout(() => done({ problem: "Overleaf's editor didn't answer. Reload the page and try again." }), 10000);
      window.addEventListener("message", heard);
      window.postMessage({ source: "typetotex-edit", id, type, ...data }, location.origin);
    });
  }

  /** Open a project file in Overleaf's editor. False when it isn't in the file list, or doesn't open. */
  async function openFile(path) {
    const parts = path.split("/");
    let folder = null;
    for (let i = 0; i < parts.length; i++) {
      let item = null;
      for (let t = 0; t < 10 && !item; t++) (item = entry(parts[i], folder)) || (await sleep(100));
      if (!item) return false;
      if (i < parts.length - 1) {
        if (item.getAttribute("aria-expanded") === "false") {
          clickTarget(item, true).click();
          for (let t = 0; t < 10 && item.getAttribute("aria-expanded") === "false"; t++) await sleep(50);
          if (item.getAttribute("aria-expanded") === "false") item.click();
        }
        folder = item;
      } else if (item.getAttribute("aria-selected") !== "true") {
        await inEditor("leaving");
        clickTarget(item, false).click();
        for (let t = 0; t < 30 && item.getAttribute("aria-selected") !== "true"; t++) await sleep(100);
        if (item.getAttribute("aria-selected") !== "true") return false;
        await sleep(300); // the editor swaps documents
      }
    }
    return true;
  }

  /** One at a time: a file asked for while another is still opening could end up under the wrong name. */
  let opening = Promise.resolve();
  const inTurn = (work) => (opening = opening.then(work, work));

  /** Open a project file, then select a line in it. */
  async function goTo(path, line, text) {
    if (!(await openFile(path))) return send({ type: "goto-failed", file: path, line });
    window.postMessage({ source: "typetotex-goto", line, text }, location.origin);
  }

  /** Make the changes chosen in the panel: in the file that's open, or in each file named. */
  async function applyChanges({ id, changes, files }) {
    let problem = "";
    if (files) {
      const done = [];
      for (const f of files) {
        problem = (await openFile(f.path)) ? (await inEditor("apply", { changes: f.changes, text: f.text })).problem : `${f.path} couldn't be opened from Overleaf's file list.`;
        if (problem) {
          if (done.length) problem += ` The change to ${done.join(" and ")} was already made: undo it there if you don't want it.`;
          break;
        }
        done.push(f.path);
      }
    } else problem = (await inEditor("apply", { changes })).problem;
    send({ type: "applied", id, problem: problem || "" });
  }

  /** Improve writing: hand the editor's text and selection to the panel. */
  async function improve() {
    if (orphaned()) return askReload();
    const read = await inEditor("read");
    writingOpen = true;
    showPanel("#writing");
    deliver([read.problem ? { type: "write-failed", message: read.problem } : { type: "write", text: read.text, from: read.from, to: read.to }]);
  }

  // Overleaf's pane divider: while the mouse is held on the page, the panel lets
  // it through, so a drag that passes over the panel isn't swallowed by it.
  let dragging = false;
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (panel.style.display === "none" || panel.contains(e.target)) return;
      dragging = true;
      frame.style.pointerEvents = "none";
    },
    true,
  );
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    frame.style.pointerEvents = "";
    placeAll();
  };
  window.addEventListener("pointerup", endDrag, true);
  window.addEventListener("pointercancel", endDrag, true);
  window.addEventListener("blur", endDrag);
  document.addEventListener("pointermove", () => dragging && requestAnimationFrame(placeAll), true);

  function send(msg, transfer = []) {
    if (!frame.contentWindow) return;
    frame.contentWindow.postMessage({ source: "typetotex-overleaf", ...msg }, extensionOrigin, transfer);
  }

  window.addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow || e.origin !== extensionOrigin) return;
    const msg = e.data;
    if (msg?.source !== "typetotex-viewer") return;
    if (msg.type === "ready") {
      frameReady = true;
      lastLayout = "";
      placePanel();
      for (const msg of queued.splice(0)) send(...msg);
    }
    if (msg.type === "need-zip") {
      inUse = true;
      styleButton();
      void download();
    }
    if (msg.type === "apply") void inTurn(() => applyChanges(msg));
    if (msg.type === "writing-closed") {
      writingOpen = false;
      styleButton();
      placeAll();
    }
    if (msg.type === "goto" && typeof msg.file === "string" && Number.isInteger(msg.line)) void inTurn(() => goTo(msg.file, msg.line, msg.text));
    if (msg.type === "close") close();
    if (msg.type === "live") {
      live = msg.on === true;
      watchEditor();
    }
    if (msg.type === "status") {
      compiling = msg.state === "compiling";
      styleButton();
    }
  });

  /** How long the closed panel keeps the TeX engine loaded, for a quick reopen. */
  const UNLOAD_AFTER_MS = 2 * 60 * 1000;
  let unloadTimer = 0;

  /**
   * After TypeToTeX is updated or reloaded, Chrome removes its frames from pages
   * that were already open, and this script can no longer reach the extension.
   * The page has to be reloaded to get the new version.
   */
  const orphaned = () => {
    try {
      return !chrome.runtime?.id;
    } catch {
      return true;
    }
  };

  function askReload() {
    panel.style.display = "none"; // an empty panel would only block Overleaf's PDF
    button.querySelector("span").textContent = "TypeToTeX was updated: reload the page";
    button.title = "Reload this page to use the new version of TypeToTeX";
    button.onclick = () => location.reload();
  }

  /** Show the panel, loading its page if it isn't there. */
  function showPanel(hash = "") {
    alerted = false;
    styleButton();
    clearTimeout(unloadTimer);
    if (!frame.isConnected || !panel.isConnected) {
      // A panel left over from before, or one whose frame Chrome took away: start it afresh.
      if (!frame.isConnected) panel.append(frame);
      frameReady = false;
      queued.length = 0;
      // Chrome's built-in model is off in frames of other sites unless the page allows it.
      frame.allow = "language-model";
      document.body.append(panel);
      frame.src = chrome.runtime.getURL("overleaf.html") + hash;
    }
    panel.style.display = "block";
    placeAll();
  }

  /** Send a message now, or once the panel's page has loaded. */
  function deliver(msg) {
    if (frameReady) send(...msg);
    else queued.push(msg);
  }

  function open() {
    if (orphaned()) return askReload();
    inUse = true;
    showPanel();
    deliver([{ type: "compiling" }]);
    void download();
  }

  // Nothing is written to disk: the project and PDF only live in the panel's
  // memory. Close frees them at once; the engine (about 1 GB of memory) stays
  // loaded for a quick reopen, and is unloaded with the panel after a while.
  function close() {
    panel.style.display = "none";
    queued.length = 0;
    inUse = compiling = writingOpen = false;
    styleButton();
    placeJump();
    watchEditor();
    if (frameReady) send({ type: "release" });
    clearTimeout(unloadTimer);
    unloadTimer = window.setTimeout(unload, UNLOAD_AFTER_MS);
  }

  function unload() {
    if (panel.style.display !== "none") return;
    frameReady = false;
    frame.src = "about:blank";
    panel.remove();
  }

  // Overleaf sends what's typed up to two seconds later, and says when it's saved.
  let changedAt = 0;
  let savedAt = 0;
  window.addEventListener("doc:changed", () => (changedAt = Date.now()));
  window.addEventListener("doc:saved", () => (savedAt = Date.now()));

  /**
   * Have Overleaf save what was just typed, as it does when its window loses the focus.
   * Returns the open file's text when it changed lately, to check that the project has it.
   */
  async function saveTyped() {
    if (Date.now() - changedAt > 10000) return null;
    const { text } = await inEditor("read");
    const asked = Date.now();
    if (savedAt <= changedAt) {
      window.dispatchEvent(new Event("blur"));
      while (savedAt < asked && Date.now() - asked < 1500) await sleep(30);
    }
    return text ?? null;
  }

  async function download() {
    let msg;
    try {
      const typed = await saveTyped();
      const res = await fetch(`/project/${projectId}/download/zip`, { credentials: "include" });
      const type = res.headers.get("content-type") || "";
      if (!res.ok || type.includes("text/html")) throw new Error(`Overleaf didn't send the project (${res.status}). Reload the page and try again.`);
      const data = await res.arrayBuffer();
      msg = [{ type: "zip", projectId, name: document.title.replace(/\s*-\s*Overleaf.*$/i, ""), typed, data }, [data]];
    } catch (e) {
      msg = [{ type: "zip-error", message: e instanceof Error ? e.message : String(e) }];
    }
    // Closed while downloading: drop it rather than keep it around.
    if (panel.style.display === "none" || !panel.isConnected) return;
    deliver(msg);
  }
})();
