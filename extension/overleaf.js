// TypeToTeX on Overleaf: a "TypeToTeX" button next to Recompile compiles the
// project in this browser, with no time limit, and shows the PDF on top of
// Overleaf's PDF pane. The project is fetched the way Overleaf's own
// "Download as source (.zip)" menu item does, with the person's own session;
// nothing is sent anywhere else. Close puts Overleaf's own PDF back.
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
  button.title = "Compile this project in your browser with TypeToTeX: no time limit, nothing uploaded";
  const baseStyle =
    "display:inline-flex;align-items:center;gap:6px;height:28px;white-space:nowrap;flex:none;padding:0 10px;margin-left:8px;border-radius:14px;" +
    "border:1px solid #b91c1c;background:#fff;color:#7f1d1d;font:600 13px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;cursor:pointer;";
  const floatStyle = "position:fixed;right:16px;bottom:16px;z-index:2147483646;margin:0;box-shadow:0 2px 8px rgb(0 0 0/.25);";
  const alertStyle = "background:#b91c1c;color:#fff;";
  let floating = false;
  let alerted = false;
  function styleButton() {
    button.style.cssText = baseStyle + (floating ? floatStyle : "") + (alerted ? alertStyle : "");
    button.querySelector("span").textContent = alerted ? "Timed out? Try TypeToTeX" : "TypeToTeX";
  }
  styleButton();
  button.addEventListener("click", open);

  /** Overleaf's Recompile button, found by its label (its classes change between releases). */
  function recompileButton() {
    for (const b of document.querySelectorAll("button")) {
      if (b !== button && /^\s*Recompile\s*$/.test(b.textContent || "") && b.offsetParent) return b;
    }
    return null;
  }

  function placeButton() {
    const recompile = recompileButton();
    if (recompile) {
      const group = recompile.closest('[role="group"], .btn-group, .compile-button-group') || recompile;
      if (button.previousElementSibling !== group || floating) {
        floating = false;
        styleButton();
        group.after(button);
      }
    } else if (!button.isConnected) {
      // No Recompile button found: float the button in the corner instead.
      floating = true;
      styleButton();
      document.body.append(button);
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
    if (!scheduled) scheduled = window.setTimeout(() => ((scheduled = 0), placeButton()), 300);
  }).observe(document.documentElement, { childList: true, subtree: true });
  placeButton();

  // ---- The panel -----------------------------------------------------------

  const panel = document.createElement("div");
  panel.style.cssText = "position:fixed;z-index:2147483645;display:none;background:#f4f4f5;box-shadow:-2px 0 12px rgb(0 0 0/.25);";
  const frame = document.createElement("iframe");
  frame.title = "TypeToTeX PDF";
  frame.style.cssText = "border:0;width:100%;height:100%;display:block;";
  panel.append(frame);
  let frameReady = false;
  let queued = null;

  /**
   * The area under Overleaf's Recompile toolbar: where its PDF, or its logs after
   * a timeout, are shown. Found from the toolbar, so it works for either view.
   */
  function underToolbar() {
    const anchor = button.isConnected && !floating ? button : recompileButton();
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
    return { left: p.left, top: t.bottom, width: p.width, height: p.bottom - t.bottom };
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

  function placePanel() {
    if (panel.style.display === "none") return;
    const r = underToolbar() || pdfPane();
    if (r) Object.assign(panel.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    else {
      // The PDF pane is hidden (editor-only layout): dock on the right.
      const top = 40;
      Object.assign(panel.style, { left: "55vw", top: `${top}px`, width: "45vw", height: `calc(100vh - ${top}px)` });
    }
  }
  setInterval(placePanel, 400);
  window.addEventListener("resize", placePanel);

  function send(msg, transfer = []) {
    frame.contentWindow.postMessage({ source: "typetotex-overleaf", ...msg }, extensionOrigin, transfer);
  }

  window.addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow || e.origin !== extensionOrigin) return;
    const msg = e.data;
    if (msg?.source !== "typetotex-viewer") return;
    if (msg.type === "ready") {
      frameReady = true;
      if (queued) send(...queued), (queued = null);
    }
    if (msg.type === "need-zip") void download();
    if (msg.type === "close") close();
    if (msg.type === "status") button.style.opacity = msg.state === "compiling" ? "0.7" : "";
  });

  /** How long the closed panel keeps the TeX engine loaded, for a quick reopen. */
  const UNLOAD_AFTER_MS = 2 * 60 * 1000;
  let unloadTimer = 0;

  function open() {
    alerted = false;
    styleButton();
    clearTimeout(unloadTimer);
    if (!panel.isConnected) {
      frameReady = false;
      document.body.append(panel);
      frame.src = chrome.runtime.getURL("overleaf.html");
    }
    panel.style.display = "block";
    placePanel();
    void download();
  }

  // Nothing is written to disk: the project and PDF only live in the panel's
  // memory. Close frees them at once; the engine (about 1 GB of memory) stays
  // loaded for a quick reopen, and is unloaded with the panel after a while.
  function close() {
    panel.style.display = "none";
    queued = null;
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

  async function download() {
    let msg;
    try {
      const res = await fetch(`/project/${projectId}/download/zip`, { credentials: "include" });
      const type = res.headers.get("content-type") || "";
      if (!res.ok || type.includes("text/html")) throw new Error(`Overleaf didn't send the project (${res.status}). Reload the page and try again.`);
      const data = await res.arrayBuffer();
      msg = [{ type: "zip", projectId, name: document.title.replace(/\s*-\s*Overleaf.*$/i, ""), data }, [data]];
    } catch (e) {
      msg = [{ type: "zip-error", message: e instanceof Error ? e.message : String(e) }];
    }
    // Closed while downloading: drop it rather than keep it around.
    if (panel.style.display === "none" || !panel.isConnected) return;
    if (frameReady) send(...msg);
    else queued = msg;
  }
})();
