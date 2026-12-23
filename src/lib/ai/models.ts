// The language models AI Fix can use, behind one small interface:
//
// - chrome: the model built into Chrome (Gemini Nano, through the Prompt API).
//   Nothing to ship; Chrome downloads it once and shares it between sites.
// - webllm: a small open model run on the GPU with WebGPU (WebLLM). Downloaded
//   once, after the user agrees, and kept in the browser's cache.
// - server: an OpenAI-compatible server on this computer (Ollama, LM Studio,
//   llama.cpp). Needs the user's permission to reach localhost.
//
// All three keep the document on the user's computer.
import type { AiProvider, AiSettings } from "./settings";
import { VISION_MODELS, browserVisionModel, deleteVisionModel, releaseVisionModel, visionModelDownloaded, visionModelSize } from "./vision";

export interface Turn {
  role: "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  system: string;
  user: string;
  /** Earlier messages of the conversation, oldest first. */
  history?: Turn[];
  /** JSON Schema the reply must follow, for models that support it. */
  schema?: object;
  /** Higher gives more varied answers; for a second try. */
  temperature?: number;
  /** Pictures to look at, as PNG or JPEG; only for a model that can see (pickVisionModel). */
  images?: Blob[];
  /** Longest reply, in tokens; for short answers such as suggestions. */
  maxTokens?: number;
  /**
   * The reply copies what's given (a table, a paragraph to correct), so the same words may
   * come again and again, and small print matters more than speed.
   */
  exact?: boolean;
  /** Told the reply so far, by models that can show it. */
  onText?: (soFar: string) => void;
  signal?: AbortSignal;
}

export type Readiness =
  | { state: "ready" }
  /** Usable after a download; `size` describes it for the user. */
  | { state: "download"; size: string }
  /** The browser is fetching the model already. */
  | { state: "downloading" }
  /** Needs the user's OK to reach a server on this computer. */
  | { state: "permission"; origin: string }
  | { state: "unavailable"; reason: string };

export interface Model {
  id: Exclude<AiProvider, "auto">;
  name: string;
  readiness(): Promise<Readiness>;
  /** Download or load the model. `progress` gets 0..1 when known. */
  prepare(progress: (fraction: number | null, text?: string) => void): Promise<void>;
  chat(req: ChatRequest): Promise<string>;
}

/** Models offered for running in the browser, smallest first. (0.5B was tried: it ignores the answer format.) */
export const BROWSER_MODELS = [
  { id: "Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC", name: "Qwen2.5 Coder 1.5B", size: "about 900 MB", note: "Recommended" },
  { id: "Qwen2.5-Coder-3B-Instruct-q4f16_1-MLC", name: "Qwen2.5 Coder 3B", size: "about 1.7 GB", note: "Best fixes; needs a stronger GPU" },
] as const;

/** A data: URL for an image, as WebLLM and OpenAI-style servers take them. */
async function dataUrl(image: Blob): Promise<string> {
  const bytes = new Uint8Array(await image.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${image.type || "image/png"};base64,${btoa(binary)}`;
}

// ---- Chrome's built-in model ------------------------------------------

interface LanguageModelSession {
  prompt(input: string | object[], options?: { signal?: AbortSignal; responseConstraint?: object }): Promise<string>;
  promptStreaming?(input: string | object[], options?: { signal?: AbortSignal }): ReadableStream<string>;
  destroy(): void;
}
interface LanguageModelApi {
  availability(options?: object): Promise<"unavailable" | "downloadable" | "downloading" | "available">;
  create(options?: object): Promise<LanguageModelSession>;
}
const languageModel = () => (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel;
const TEXT_IO = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };
const IMAGE_IO = { expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }], expectedOutputs: [{ type: "text", languages: ["en"] }] };

function chromeModelFor(io: typeof TEXT_IO | typeof IMAGE_IO): Model {
  const sees = io === IMAGE_IO;
  return {
    id: "chrome",
    name: "Chrome's built-in model",
    async readiness() {
      const api = languageModel();
      if (!api) return { state: "unavailable", reason: "This browser has no built-in model (it needs Chrome 138 or later on a supported computer)." };
      const a = await api.availability(io).catch(() => "unavailable" as const);
      if (a === "available") return { state: "ready" };
      if (a === "downloading") return { state: "downloading" };
      if (a === "downloadable") return { state: "download", size: "a one-time download by Chrome, shared with every site that uses it" };
      return { state: "unavailable", reason: sees ? "Chrome's built-in model can't look at images on this computer." : "Chrome's built-in model isn't available on this computer." };
    },
    async prepare(progress) {
      const api = languageModel();
      if (!api) throw "Chrome's built-in model isn't available";
      const session = await api.create({
        ...io,
        monitor(m: EventTarget) {
          m.addEventListener("downloadprogress", (e) => progress((e as ProgressEvent).loaded));
        },
      });
      session.destroy();
    },
    async chat({ system, user, history = [], schema, images, onText, signal }) {
      const api = languageModel();
      if (!api) throw "Chrome's built-in model isn't available";
      const session = await api.create({ ...(images?.length ? IMAGE_IO : TEXT_IO), initialPrompts: [{ role: "system", content: system }, ...history], signal });
      try {
        const input = images?.length
          ? [{ role: "user", content: [{ type: "text", value: user }, ...images.map((value) => ({ type: "image", value }))] }]
          : user;
        if (onText && !schema && session.promptStreaming) {
          const reader = session.promptStreaming(input, { signal }).getReader();
          let soFar = "";
          for (let part = await reader.read(); !part.done; part = await reader.read()) onText((soFar += part.value));
          return soFar;
        }
        return await session.prompt(input, { signal, responseConstraint: schema });
      } finally {
        session.destroy();
      }
    },
  };
}

const chromeModel = chromeModelFor(TEXT_IO);
const chromeVisionModel = chromeModelFor(IMAGE_IO);

// ---- A model run with WebGPU ------------------------------------------

type WebLlm = typeof import("@mlc-ai/web-llm");
let webllmModule: Promise<WebLlm> | null = null;
// WebLLM is large; load it only when this model is used.
const loadWebLlm = () => (webllmModule ??= import("@mlc-ai/web-llm"));

let engine: { id: string; engine: Promise<import("@mlc-ai/web-llm").MLCEngine> } | null = null;
let generating = 0;
/** Whether the in-browser model is answering something (one request at a time). */
export const webllmBusy = () => generating > 0;

function webllmModel(model: string): Model {
  const info = BROWSER_MODELS.find((m) => m.id === model);
  const load = (progress: (f: number | null, text?: string) => void) => {
    if (engine?.id !== model) {
      const previous = engine;
      engine = {
        id: model,
        engine: (async () => {
          if (previous) await previous.engine.then((e) => e.unload()).catch(() => {});
          const { CreateMLCEngine } = await loadWebLlm();
          return CreateMLCEngine(model, { initProgressCallback: (r) => progress(r.progress, r.text) });
        })(),
      };
      engine.engine.catch(() => (engine = null));
    }
    return engine.engine;
  };
  return {
    id: "webllm",
    name: info?.name ?? model,
    async readiness() {
      const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
      if (!gpu) return { state: "unavailable", reason: "This browser can't run models on the GPU (WebGPU is off or unsupported)." };
      if (!(await gpu.requestAdapter().catch(() => null))) return { state: "unavailable", reason: "No GPU that WebGPU can use was found." };
      if (engine?.id === model) return { state: "ready" };
      const { hasModelInCache } = await loadWebLlm();
      return (await hasModelInCache(model).catch(() => false)) ? { state: "ready" } : { state: "download", size: info?.size ?? "a large download" };
    },
    async prepare(progress) {
      await load(progress);
    },
    async chat({ system, user, history = [], schema, images, temperature = 0.2, maxTokens = 1024, onText, signal }) {
      const e = await load(() => {});
      const content = images?.length
        ? [{ type: "text" as const, text: user }, ...(await Promise.all(images.map(dataUrl))).map((url) => ({ type: "image_url" as const, image_url: { url } }))]
        : user;
      if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
      const stop = () => e.interruptGenerate();
      signal?.addEventListener("abort", stop);
      generating++;
      try {
        const request = {
          // Vision models take no system message: it goes in front of the request instead.
          messages: images?.length
            ? [{ role: "user", content: Array.isArray(content) ? [{ type: "text" as const, text: `${system}\n\n${user}` }, ...content.slice(1)] : content }]
            : [{ role: "system", content: system }, ...history, { role: "user", content }],
          temperature,
          max_tokens: maxTokens,
          response_format: schema ? { type: "json_object", schema: JSON.stringify(schema) } : undefined,
        } satisfies import("@mlc-ai/web-llm").ChatCompletionRequest;
        if (onText) {
          let soFar = "";
          for await (const part of await e.chat.completions.create({ ...request, stream: true })) onText((soFar += part.choices[0]?.delta?.content ?? ""));
          if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
          return soFar;
        }
        const reply = await e.chat.completions.create(request);
        if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
        return reply.choices[0]?.message?.content ?? "";
      } finally {
        generating--;
        signal?.removeEventListener("abort", stop);
      }
    },
  };
}

/** A model downloaded into this browser, which Settings can delete. */
export interface Downloaded {
  id: string;
  name: string;
  /** What it's used for, in words. */
  use: string;
  /** Its size on disk, in words. */
  size: string;
}

const inWords = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`);

/** The browser models that are downloaded, for fixes and for figures. */
export async function downloadedModels(): Promise<Downloaded[]> {
  const out: Downloaded[] = [];
  const { hasModelInCache } = await loadWebLlm();
  for (const m of BROWSER_MODELS) {
    if (await hasModelInCache(m.id).catch(() => false)) out.push({ id: m.id, name: m.name, use: "AI Fix", size: m.size });
  }
  for (const m of VISION_MODELS) {
    if (!(await visionModelDownloaded(m.id).catch(() => false))) continue;
    const bytes = await visionModelSize(m.id).catch(() => 0);
    out.push({ id: m.id, name: m.name, use: "Pictures and writing", size: bytes ? inWords(bytes) : m.size });
  }
  return out;
}

/** Delete a downloaded model, whichever kind it is. */
export async function deleteDownloaded(id: string) {
  if (VISION_MODELS.some((m) => m.id === id)) await deleteVisionModel(id);
  else await deleteBrowserModel(id);
}

/** Take the models off the GPU, once they've stopped; what's downloaded stays. */
export async function releaseModels() {
  const before = engine;
  engine = null;
  await Promise.all([before?.engine.then((e) => e.unload()).catch(() => {}), releaseVisionModel()]);
}

/** Remove a downloaded browser model from the cache. */
export async function deleteBrowserModel(model: string) {
  if (engine?.id === model) {
    await engine.engine.then((e) => e.unload()).catch(() => {});
    engine = null;
  }
  const { deleteModelAllInfoInCache } = await loadWebLlm();
  await deleteModelAllInfoInCache(model);
}

// ---- A server on this computer ----------------------------------------

interface Permissions {
  contains(p: { origins: string[] }): Promise<boolean>;
  request(p: { origins: string[] }): Promise<boolean>;
}
const permissions = () => (globalThis as { chrome?: { permissions?: Permissions } }).chrome?.permissions;

/** The origin pattern the extension needs to reach a server, or null for a non-local address. */
export function localOrigin(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return null;
    return `${u.protocol}//${u.hostname}/*`;
  } catch {
    return null;
  }
}

/** Ask for access to the local server. Call it from a click: Chrome shows a prompt. */
export async function allowServer(url: string): Promise<boolean> {
  const origin = localOrigin(url);
  const p = permissions();
  if (!origin) return false;
  if (!p) return true; // a plain tab during development: CORS decides
  return p.request({ origins: [origin] });
}

/** The text of a streamed reply: lines of `data: {…}`, which may be cut anywhere. */
export async function readEvents(body: ReadableStream<Uint8Array>, onText: (soFar: string) => void): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let soFar = "";
  let rest = "";
  const take = (line: string) => {
    const data = /^data:\s*(\{.*)$/.exec(line.trim())?.[1];
    if (!data) return;
    const part = JSON.parse(data) as { error?: { message?: string }; choices?: Array<{ delta?: { content?: string } }> };
    if (part.error) throw part.error.message ?? "The model server stopped with an error.";
    const text = part.choices?.[0]?.delta?.content;
    if (text) onText((soFar += text));
  };
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    const lines = (rest + decoder.decode(part.value, { stream: true })).split("\n");
    rest = lines.pop()!;
    lines.forEach(take);
  }
  take(rest);
  return soFar;
}

function serverModel(url: string, model: string): Model {
  const base = url.replace(/\/+$/, "");
  return {
    id: "server",
    name: `${model} on this computer`,
    async readiness() {
      const origin = localOrigin(base);
      if (!origin) return { state: "unavailable", reason: "Only a server on this computer (localhost) can be used, so the document stays here." };
      const p = permissions();
      if (p && !(await p.contains({ origins: [origin] }).catch(() => false))) return { state: "permission", origin };
      try {
        const r = await fetch(`${base}/models`, { signal: AbortSignal.timeout(3000) });
        if (r.status === 403) return { state: "unavailable", reason: "The server refused the extension. For Ollama, allow it with OLLAMA_ORIGINS=chrome-extension://*" };
        return r.ok ? { state: "ready" } : { state: "unavailable", reason: `The server answered ${r.status}.` };
      } catch {
        return { state: "unavailable", reason: `Nothing answered at ${base}. Is the server running?` };
      }
    },
    async prepare() {},
    async chat({ system, user, history = [], schema, images, temperature = 0.2, maxTokens, onText, signal }) {
      const content = images?.length
        ? [{ type: "text", text: user }, ...(await Promise.all(images.map(dataUrl))).map((url) => ({ type: "image_url", image_url: { url } }))]
        : user;
      const send = (format: object | null) =>
        fetch(`${base}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal,
          body: JSON.stringify({
            model,
            temperature,
            stream: !!onText && !schema,
            ...(maxTokens ? { max_tokens: maxTokens } : {}),
            messages: [{ role: "system", content: system }, ...history, { role: "user", content }],
            ...(format ? { response_format: format } : {}),
          }),
        });
      // Servers differ in which response formats they take; the prompt asks for JSON anyway.
      let r = await send(schema ? { type: "json_schema", json_schema: { name: "reply", strict: true, schema } } : null);
      if (r.status === 400 && schema) r = await send(null);
      if (!r.ok) {
        const body = await r.text();
        if (images?.length && /image|vision|multimodal/i.test(body)) {
          throw `${model} can't look at images. For pictures, load a vision model in your server (such as Qwen2.5-VL or Gemma 3) and enter its name under \"Vision model name\" in Settings.`;
        }
        throw `The model server answered ${r.status}: ${body.slice(0, 200)}`;
      }
      if (onText && r.body && r.headers.get("content-type")?.includes("text/event-stream")) return readEvents(r.body, onText);
      const body = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return body.choices?.[0]?.message?.content ?? "";
    },
  };
}

// ---- Choosing one -----------------------------------------------------

export function modelFor(s: AiSettings, provider: AiProvider = s.provider): Model | null {
  switch (provider) {
    case "chrome": return chromeModel;
    case "webllm": return webllmModel(s.model);
    case "server": return serverModel(s.serverUrl, s.serverModel);
    case "auto": return null;
  }
}

/**
 * A model that can look at images, for describing figures: Chrome's own if it can, else the
 * chosen browser vision model. With a server, its vision model if one is named, else its
 * model, which may or may not see images.
 */
export async function pickVisionModel(s: AiSettings): Promise<Model | null> {
  if (!s.enabled) return null;
  if (s.provider === "server") return serverModel(s.serverUrl, s.serverVisionModel || s.serverModel);
  if (s.provider === "chrome") return chromeVisionModel;
  const own = browserVisionModel(s.visionModel);
  if (s.provider === "webllm") return own;
  // Whichever is ready, before one that would have to be downloaded.
  const chrome = (await chromeVisionModel.readiness()).state;
  if (chrome === "ready") return chromeVisionModel;
  return chrome === "unavailable" || (await isReady(own)) ? own : chromeVisionModel;
}

const isReady = async (m: Model) => (await m.readiness().catch(() => null))?.state === "ready";

/**
 * The model to use: for "auto", Chrome's own or the browser model, whichever is ready; if
 * neither is, Chrome's own when it can be had.
 */
export async function pickModel(s: AiSettings): Promise<Model | null> {
  if (!s.enabled) return null;
  if (s.provider !== "auto") return modelFor(s);
  const builtIn = await chromeModel.readiness();
  if (builtIn.state === "ready") return chromeModel;
  const browser = webllmModel(s.model);
  return builtIn.state === "unavailable" || (await isReady(browser)) ? browser : chromeModel;
}

/**
 * A model for writing (suggestions, grammar): the usual one, or the vision model when that's
 * the one that's downloaded. It writes text too, so nothing more has to be fetched.
 */
export async function pickWriter(s: AiSettings): Promise<Model | null> {
  const usual = await pickModel(s);
  if (!usual || (s.provider !== "auto" && s.provider !== "webllm") || (await isReady(usual))) return usual;
  const vision = browserVisionModel(s.visionModel);
  return (await isReady(vision)) ? vision : usual;
}

/**
 * A model for answering questions about the project. The vision model is the larger of the
 * browser ones and made for talking rather than code, so it goes first when it's there.
 */
export async function pickAnswerer(s: AiSettings): Promise<Model | null> {
  if (!s.enabled) return null;
  if (s.provider === "auto" && (await chromeModel.readiness()).state === "ready") return chromeModel;
  if (s.provider === "auto" || s.provider === "webllm") {
    const vision = browserVisionModel(s.visionModel);
    if (await isReady(vision)) return vision;
  }
  return pickWriter(s);
}
