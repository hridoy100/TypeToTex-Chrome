// Getting a model ready in the Overleaf panel: what the person has to agree to first, loading,
// and what went wrong, shown in the place given. The app's ModelGate.svelte does the same there.
import { allowServer, type Model } from "../lib/ai/models";
import { upgradeAi, type AiSettings } from "../lib/ai/settings";
import { keptVisionModel } from "../lib/ai/vision";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const chrome = (globalThis as any).chrome;

/** The AI settings chosen in TypeToTeX, which the panel shares. */
export async function aiSettings(): Promise<AiSettings> {
  const saved = (await chrome?.storage?.local?.get("settings"))?.settings;
  const ai = upgradeAi(saved?.ai);
  return { ...ai, visionModel: keptVisionModel(ai) };
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

export function button(text: string, onclick: () => void, className = ""): HTMLButtonElement {
  const b = el("button", className, text);
  b.type = "button";
  b.onclick = onclick;
  return b;
}

/** Buttons in a row. */
export function actions(...buttons: HTMLElement[]) {
  const row = el("div", "actions");
  row.append(...buttons);
  return row;
}

/** Something going on, with a Stop button. Returns a way to change the words and progress. */
export function busy(host: HTMLElement, text: string, stop: () => void) {
  const line = el("div", "busy");
  const words = el("span", "", text);
  words.setAttribute("role", "status");
  line.append(el("span", "spinner"), words, button("Stop", stop));
  const bar = el("div", "progress");
  const done = el("div");
  bar.append(done);
  bar.hidden = true;
  host.replaceChildren(line, bar);
  return (next: string, fraction: number | null = null) => {
    if (words.textContent !== next) words.textContent = next;
    bar.hidden = fraction === null;
    if (fraction !== null) done.style.width = `${Math.round(fraction * 100)}%`;
  };
}

/** Something that didn't work, in words. */
export function problem(host: HTMLElement, text: string, ...buttons: HTMLElement[]) {
  const p = el("p", "bad", text);
  p.setAttribute("role", "alert");
  host.replaceChildren(p, ...(buttons.length ? [actions(...buttons)] : []));
}

export const openSettings = () => button("Open TypeToTeX's settings", () => window.open(chrome.runtime.getURL("index.html"), "_blank"));

export const whyFailed = (e: unknown) => {
  const text = e instanceof Error ? e.message : String(e);
  return /out of memory|device lost|GPUDevice/i.test(text) ? "The GPU ran out of memory for this model. Close other tabs that use it, or choose a smaller model in TypeToTeX's settings." : text;
};

interface Wanted {
  pick: (s: AiSettings) => Promise<Model | null>;
  /** What uses the model, starting the sentence about the download. */
  purpose: string;
  /** The person agreed to a download. */
  download: boolean;
  signal: AbortSignal;
  /** Start over; `download` when that's what was agreed to. */
  again: (download: boolean) => void;
  stop: () => void;
  extra?: () => HTMLElement[];
}

/** The model once it can be used, or null when `host` now says what's needed first. */
export async function readyModel(host: HTMLElement, want: Wanted): Promise<Model | null> {
  const { signal } = want;
  const extra = () => want.extra?.() ?? [];
  const settings = await aiSettings();
  const model = await want.pick(settings);
  if (signal.aborted) return null;
  const retry = button("Try again", () => want.again(false));
  if (!model) return void problem(host, "The AI features are turned off in TypeToTeX's settings.", openSettings(), retry, ...extra()), null;
  const r = await model.readiness();
  if (signal.aborted) return null;
  if (r.state === "unavailable") return void problem(host, r.reason, openSettings(), retry, ...extra()), null;
  if (r.state === "permission") {
    const allow = button("Allow and go on", () => void allowServer(settings.serverUrl).then((ok) => ok && want.again(false)), "primary");
    host.replaceChildren(el("p", "", `Chrome will ask you to let TypeToTeX reach the model server on this computer, ${r.origin.replace("/*", "")}.`), actions(allow, ...extra()));
    return null;
  }
  if (r.state === "download" && !want.download) {
    const text = `${want.purpose} uses ${model.name}, a model that runs on your computer. It needs a one-time download (${r.size}). Your document isn't sent anywhere.`;
    host.replaceChildren(el("p", "", text), actions(button("Download and go on", () => want.again(true), "primary"), openSettings(), ...extra()));
    return null;
  }
  const say = busy(host, `Loading ${model.name}…`, want.stop);
  await model.prepare((fraction) => {
    if (!signal.aborted) say(`Loading ${model.name}…${fraction === null ? "" : ` ${Math.round(fraction * 100)}%`}`, fraction);
  });
  return signal.aborted ? null : model;
}
