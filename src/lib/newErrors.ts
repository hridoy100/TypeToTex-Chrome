import { api, type Diagnostic } from "./api";
import { app } from "./store.svelte";

/** Typeset the whole document with some files changed in memory: the errors it didn't have before. */
export async function newErrors(main: string, texts: Record<string, string>, changes: Record<string, string | Uint8Array>): Promise<Diagnostic[]> {
  const errors = async (over: Record<string, string | Uint8Array>) => (await api.checkFix(main, app.engine, { ...texts, ...over })).filter((d) => d.severity === "error");
  const after = await errors(changes);
  if (!after.length) return after;
  const had = (await errors({})).map((d) => d.message);
  return after.filter((d) => {
    const i = had.indexOf(d.message);
    if (i >= 0) had.splice(i, 1);
    return i < 0;
  });
}
