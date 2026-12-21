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

export interface ChatRequest {
  system: string;
  user: string;
  /** JSON Schema the reply must follow, for models that support it. */
  schema?: object;
  /** Higher gives more varied answers; for a second try. */
  temperature?: number;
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
  id: Exclude<AiProvider, "auto" | "off">;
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

// ---- Chrome's built-in model ------------------------------------------

interface LanguageModelSession {
  prompt(input: string, options?: { signal?: AbortSignal; responseConstraint?: object }): Promise<string>;
  destroy(): void;
}
interface LanguageModelApi {
  availability(options?: object): Promise<"unavailable" | "downloadable" | "downloading" | "available">;
  create(options?: object): Promise<LanguageModelSession>;
}
const languageModel = () => (globalThis as { LanguageModel?: LanguageModelApi }).LanguageModel;
const TEXT_IO = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };

const chromeModel: Model = {
  id: "chrome",
  name: "Chrome's built-in model",
  async readiness() {
    const api = languageModel();
    if (!api) return { state: "unavailable", reason: "This browser has no built-in model (it needs Chrome 138 or later on a supported computer)." };
    const a = await api.availability(TEXT_IO).catch(() => "unavailable" as const);
    if (a === "available") return { state: "ready" };
    if (a === "downloading") return { state: "downloading" };
    if (a === "downloadable") return { state: "download", size: "a one-time download by Chrome, shared with every site that uses it" };
    return { state: "unavailable", reason: "Chrome's built-in model isn't available on this computer." };
  },
  async prepare(progress) {
    const api = languageModel();
    if (!api) throw "Chrome's built-in model isn't available";
    const session = await api.create({
      ...TEXT_IO,
      monitor(m: EventTarget) {
        m.addEventListener("downloadprogress", (e) => progress((e as ProgressEvent).loaded));
      },
    });
    session.destroy();
  },
  async chat({ system, user, schema, signal }) {
    const api = languageModel();
    if (!api) throw "Chrome's built-in model isn't available";
    const session = await api.create({ ...TEXT_IO, initialPrompts: [{ role: "system", content: system }], signal });
    try {
      return await session.prompt(user, { signal, responseConstraint: schema });
    } finally {
      session.destroy();
    }
  },
};

// ---- A model run with WebGPU ------------------------------------------

type WebLlm = typeof import("@mlc-ai/web-llm");
let webllmModule: Promise<WebLlm> | null = null;
// WebLLM is large; load it only when this model is used.
const loadWebLlm = () => (webllmModule ??= import("@mlc-ai/web-llm"));

let engine: { id: string; engine: Promise<import("@mlc-ai/web-llm").MLCEngine> } | null = null;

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
    async chat({ system, user, schema, temperature = 0.2, signal }) {
      const e = await load(() => {});
      if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
      const stop = () => e.interruptGenerate();
      signal?.addEventListener("abort", stop);
      try {
        const reply = await e.chat.completions.create({
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          temperature,
          max_tokens: 1024,
          response_format: schema ? { type: "json_object", schema: JSON.stringify(schema) } : undefined,
        });
        if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
        return reply.choices[0]?.message?.content ?? "";
      } finally {
        signal?.removeEventListener("abort", stop);
      }
    },
  };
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
    async chat({ system, user, schema, temperature = 0.2, signal }) {
      const send = (format: object | null) =>
        fetch(`${base}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal,
          body: JSON.stringify({
            model,
            temperature,
            stream: false,
            messages: [{ role: "system", content: system }, { role: "user", content: user }],
            ...(format ? { response_format: format } : {}),
          }),
        });
      // Servers differ in which response formats they take; the prompt asks for JSON anyway.
      let r = await send(schema ? { type: "json_schema", json_schema: { name: "reply", strict: true, schema } } : null);
      if (r.status === 400 && schema) r = await send(null);
      if (!r.ok) throw `The model server answered ${r.status}: ${(await r.text()).slice(0, 200)}`;
      const body = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return body.choices?.[0]?.message?.content ?? "";
    },
  };
}

// ---- Choosing one -----------------------------------------------------

export function modelFor(s: AiSettings, provider: AiProvider = s.provider): Model | null {
  switch (provider) {
    case "off": return null;
    case "chrome": return chromeModel;
    case "webllm": return webllmModel(s.model);
    case "server": return serverModel(s.serverUrl, s.serverModel);
    case "auto": return null;
  }
}

/** The model to use: for "auto", Chrome's own when it has one, else the browser model. */
export async function pickModel(s: AiSettings): Promise<Model | null> {
  if (s.provider !== "auto") return modelFor(s);
  const builtIn = await chromeModel.readiness();
  return builtIn.state === "unavailable" ? webllmModel(s.model) : chromeModel;
}
