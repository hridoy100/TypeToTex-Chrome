// Settings for the language model behind AI Fix. Kept apart from api.ts so the
// browser backend can use the defaults without importing api.ts.

export type AiProvider = "auto" | "chrome" | "webllm" | "server";

export interface AiSettings {
  /** The switch for everything that uses a model. */
  enabled: boolean;
  /** auto: Chrome's built-in model when there is one, else the downloaded model. */
  provider: AiProvider;
  /** Model run in the browser with WebGPU (a WebLLM model id). */
  model: string;
  /** An OpenAI-compatible server on this computer, such as Ollama or LM Studio. */
  serverUrl: string;
  serverModel: string;
  /** Browser model that looks at image figures (a Transformers.js model id). */
  visionModel: string;
  /** visionModel was picked in Settings, rather than being the default of its time. */
  visionPicked?: boolean;
  /** The server's model for image figures; empty to use serverModel. */
  serverVisionModel: string;
  /** List figures without a description for screen-reader users among the problems. */
  figureNotes: boolean;
  /** Show AI suggestions as grey text while typing, with a model that's ready. */
  suggestions: boolean;
}

export const DEFAULT_AI: AiSettings = {
  enabled: true,
  provider: "auto",
  model: "Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC",
  serverUrl: "http://localhost:11434/v1",
  serverModel: "qwen2.5-coder:7b",
  visionModel: "onnx-community/Qwen3.5-4B-ONNX-OPT",
  serverVisionModel: "",
  figureNotes: true,
  suggestions: true,
};

/** Saved settings with what's new since. "Off" used to be one of the models to choose from. */
export function upgradeAi(saved: Partial<Omit<AiSettings, "provider">> & { provider?: string } = {}): AiSettings {
  const ai = { ...DEFAULT_AI, ...saved };
  return (ai.provider === "off" ? { ...ai, provider: DEFAULT_AI.provider, enabled: false } : ai) as AiSettings;
}
