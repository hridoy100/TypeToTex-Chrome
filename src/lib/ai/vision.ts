// Vision models run in the browser with Transformers.js (ONNX Runtime on WebGPU), for
// describing image figures. Downloaded once from Hugging Face, after the user agrees, and
// kept in the extension's private file system (models/), from where Settings can delete them.
// (Cache Storage, Transformers.js's own choice, fails to store files of a gigabyte or more.)
//
// The extension's pages may only run scripts they ship, so ONNX Runtime's WebAssembly is
// bundled (not fetched from a CDN) and loaded from its own URL rather than a blob.
import type { ChatRequest, Model } from "./models";

export interface VisionModelInfo {
  id: string;
  name: string;
  size: string;
  note: string;
  /** Precision of each part, chosen for size against quality. */
  dtype: Record<string, string>;
  /** Longest side, in pixels, of the image the model is shown. */
  maxSide: number;
  /** Both sides of the image must be a multiple of this many pixels. */
  multiple?: number;
  /** Its largest file, the last to arrive: when it's stored, the model is downloaded. */
  weights: string;
}

/**
 * Vision models offered for running in the browser. (SmolVLM 500M was tried as a small
 * download: it made up facts about figures, which misleads the readers this is for.)
 */
export const VISION_MODELS: readonly VisionModelInfo[] = [
  {
    id: "onnx-community/Qwen2.5-VL-3B-Instruct-ONNX",
    name: "Qwen2.5-VL 3B",
    size: "about 2.6 GB",
    note: "Recommended: reads labels, axes and charts well. Needs about 4 GB of free GPU memory.",
    dtype: { embed_tokens: "q4f16", vision_encoder: "q4f16", decoder_model_merged: "q4f16" },
    weights: "onnx/decoder_model_merged_q4f16.onnx_data",
    maxSide: 768,
    // Its 14-pixel patches are merged in twos; Transformers.js rounds the size it expects to
    // this but doesn't resize the pixels to match, so the image is sized here.
    multiple: 28,
  },
];

export const DEFAULT_VISION_MODEL = VISION_MODELS[0].id;

/** Where model files are kept in the private file system. */
const MODELS_DIR = "models";
/** Cache Storage bucket earlier versions used; emptied when a model is deleted. */
const OLD_CACHE = "transformers-cache";

/** A model file's place on disk, from its Hugging Face URL: models/<model>/<file>. */
function placeOf(url: string): { model: string; file: string } | null {
  const m = /^https:\/\/huggingface\.co\/(.+?)\/resolve\/[^/]+\/(.+)$/.exec(url);
  return m ? { model: m[1].replace(/\//g, "__"), file: m[2].replace(/\//g, "__") } : null;
}

async function modelDir(model: string, create: boolean): Promise<FileSystemDirectoryHandle | null> {
  try {
    const root = await navigator.storage.getDirectory();
    const models = await root.getDirectoryHandle(MODELS_DIR, { create });
    return await models.getDirectoryHandle(model, { create });
  } catch {
    return null;
  }
}

/** The Cache API's match and put, over files in the private file system. */
const fileCache = {
  async match(key: string | Request): Promise<Response | undefined> {
    const place = placeOf(typeof key === "string" ? key : key.url);
    const dir = place && (await modelDir(place.model, false));
    if (!place || !dir) return undefined;
    try {
      const file = await (await dir.getFileHandle(place.file)).getFile();
      return new Response(file, { headers: { "content-length": String(file.size) } });
    } catch {
      return undefined;
    }
  },
  async put(key: string | Request, response: Response): Promise<void> {
    const place = placeOf(typeof key === "string" ? key : key.url);
    const dir = place && (await modelDir(place.model, true));
    if (!place || !dir || !response.body) return;
    // Written to a temporary file that only becomes the real one when complete.
    const writable = await (await dir.getFileHandle(place.file, { create: true })).createWritable();
    try {
      await response.body.pipeTo(writable);
    } catch (e) {
      await writable.abort().catch(() => {});
      throw e;
    }
  },
};

type Transformers = typeof import("@huggingface/transformers");
let module: Promise<Transformers> | null = null;

/** Transformers.js, set up for an extension page; loaded only when a vision model is used. */
function transformers(): Promise<Transformers> {
  return (module ??= (async () => {
    const [t, { default: wasm }, { default: mjs }] = await Promise.all([
      import("@huggingface/transformers"),
      import("onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url"),
      import("onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url"),
    ]);
    t.env.allowLocalModels = false;
    t.env.useBrowserCache = false;
    t.env.useCustomCache = true;
    t.env.customCache = fileCache as never;
    // Its blob: loader would need a looser script policy than extension pages allow.
    t.env.useWasmCache = false;
    const onnx = t.env.backends.onnx as { wasm?: { wasmPaths?: unknown } };
    if (onnx.wasm) onnx.wasm.wasmPaths = { wasm: new URL(wasm, location.href).href, mjs: new URL(mjs, location.href).href };
    return t;
  })());
}

interface Loaded {
  id: string;
  processor: import("@huggingface/transformers").Processor;
  model: import("@huggingface/transformers").PreTrainedModel;
}
let loaded: { id: string; ready: Promise<Loaded> } | null = null;

async function unload() {
  const previous = loaded;
  loaded = null;
  if (previous) await previous.ready.then((l) => l.model.dispose()).catch(() => {});
}

function load(info: VisionModelInfo, progress: (fraction: number | null, text?: string) => void): Promise<Loaded> {
  if (loaded?.id !== info.id) {
    const before = unload();
    loaded = {
      id: info.id,
      ready: (async () => {
        await before;
        const t = await transformers();
        const onProgress = (p: { status: string; progress?: number; loaded?: number; total?: number }) => {
          if (p.status !== "progress_total" || !p.total) return;
          progress((p.loaded ?? 0) / p.total, `${Math.round((p.loaded ?? 0) / 1e6)} of ${Math.round(p.total / 1e6)} MB`);
        };
        const [processor, model] = await Promise.all([
          t.AutoProcessor.from_pretrained(info.id),
          t.AutoModelForImageTextToText.from_pretrained(info.id, {
            dtype: info.dtype as never,
            device: "webgpu",
            progress_callback: onProgress as never,
          }),
        ]);
        return { id: info.id, processor, model };
      })(),
    };
    loaded.ready.catch(() => (loaded = null));
  }
  return loaded.ready;
}

/** The model's stored files. */
async function storedFiles(id: string): Promise<File[]> {
  const dir = await modelDir(id.replace(/\//g, "__"), false);
  if (!dir) return [];
  const out: File[] = [];
  for await (const handle of (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
    if (handle.kind === "file") out.push(await (handle as FileSystemFileHandle).getFile());
  }
  return out;
}

/** Whether the model is downloaded: its largest file, which arrives last, is stored. */
export async function visionModelDownloaded(id: string): Promise<boolean> {
  const info = VISION_MODELS.find((m) => m.id === id);
  const weights = info?.weights.replace(/\//g, "__");
  return (await storedFiles(id)).some((f) => f.name === weights && f.size > 0);
}

/** Bytes of the model on disk. */
export async function visionModelSize(id: string): Promise<number> {
  return (await storedFiles(id)).reduce((sum, f) => sum + f.size, 0);
}

/** Remove a downloaded vision model from disk (and from the GPU, if loaded). */
export async function deleteVisionModel(id: string) {
  if (loaded?.id === id) await unload();
  try {
    const root = await navigator.storage.getDirectory();
    const models = await root.getDirectoryHandle(MODELS_DIR);
    await models.removeEntry(id.replace(/\//g, "__"), { recursive: true });
  } catch {
    // Not there: nothing to delete.
  }
  // Files an earlier version kept in Cache Storage.
  if (typeof caches !== "undefined") await caches.delete(OLD_CACHE).catch(() => false);
}

/** An image shrunk so its longer side is at most `side` pixels, and each a multiple of `multiple`. */
async function shrink(image: Blob, side: number, multiple = 1): Promise<Blob> {
  const bitmap = await createImageBitmap(image);
  try {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const fit = (n: number) => Math.max(multiple, Math.round((n * scale) / multiple) * multiple);
    const width = fit(bitmap.width);
    const height = fit(bitmap.height);
    if (width === bitmap.width && height === bitmap.height) return image;
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.convertToBlob({ type: "image/png" });
  } finally {
    bitmap.close();
  }
}

export function browserVisionModel(id: string): Model {
  const info = VISION_MODELS.find((m) => m.id === id) ?? VISION_MODELS[0];
  return {
    id: "webllm",
    name: info.name,
    async readiness() {
      const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
      if (!gpu) return { state: "unavailable", reason: "This browser can't run models on the GPU (WebGPU is off or unsupported)." };
      if (!(await gpu.requestAdapter().catch(() => null))) return { state: "unavailable", reason: "No GPU that WebGPU can use was found." };
      if (loaded?.id === info.id) return { state: "ready" };
      return (await visionModelDownloaded(info.id).catch(() => false)) ? { state: "ready" } : { state: "download", size: info.size };
    },
    async prepare(progress) {
      await load(info, progress);
    },
    async chat({ system, user, images, temperature = 0.2, signal }: ChatRequest) {
      const t = await transformers();
      const { processor, model } = await load(info, () => {});
      if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
      const pictures = await Promise.all((images ?? []).map(async (b) => (await t.RawImage.fromBlob(await shrink(b, info.maxSide, info.multiple))).rgb()));
      // A system message isn't taken reliably: it goes in front of the request.
      const messages = [{ role: "user", content: [...pictures.map(() => ({ type: "image" })), { type: "text", text: system ? `${system}\n\n${user}` : user }] }];
      const prompt = processor.apply_chat_template(messages as never, { add_generation_prompt: true }) as string;
      const inputs = await processor(prompt, pictures.length ? pictures : null);
      // Generation can't be interrupted part-way; a stop is honoured when it returns.
      const output = (await model.generate({
        ...inputs,
        max_new_tokens: 220,
        do_sample: temperature > 0.25,
        temperature: Math.max(temperature, 0.01),
        repetition_penalty: 1.15,
        // Small models fall into saying the same thing again and again.
        no_repeat_ngram_size: 4,
      } as never)) as import("@huggingface/transformers").Tensor;
      if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
      const prompted = (inputs.input_ids as import("@huggingface/transformers").Tensor).dims.at(-1)!;
      const fresh = output.slice(null, [prompted, output.dims.at(-1)!]);
      return processor.batch_decode(fresh as never, { skip_special_tokens: true })[0] ?? "";
    },
  };
}
