import "server-only";

/**
 * The one door to the clinic's Evolution API (v2.3.7, instance `Integrallys`).
 * Used by the pairing card in /settings and the chat in /conversas.
 *
 * Env (server only): EVOLUTION_BASE_URL (public https URL), EVOLUTION_API_KEY
 * (the GLOBAL AUTHENTICATION_API_KEY, which survives a re-pair), EVOLUTION_INSTANCE.
 * The key never leaves the server.
 */

function config() {
  const base = process.env.EVOLUTION_BASE_URL?.replace(/\/+$/, "");
  const key = process.env.EVOLUTION_API_KEY;
  const instance = process.env.EVOLUTION_INSTANCE;
  if (!base || !key || !instance) return null;
  return { base, key, instance: encodeURIComponent(instance) };
}

/** `path` may carry `{instance}`, replaced with the configured instance name. */
export async function evolutionCall<T = unknown>(
  path: string,
  opts: { method?: "GET" | "POST" | "DELETE"; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const c = config();
  if (!c) throw new Error("Evolution não configurada (EVOLUTION_BASE_URL / EVOLUTION_API_KEY / EVOLUTION_INSTANCE).");
  const hasBody = opts.body !== undefined;
  const res = await fetch(`${c.base}${path.replace("{instance}", c.instance)}`, {
    method: opts.method ?? (hasBody ? "POST" : "GET"),
    headers: hasBody ? { apikey: c.key, "Content-Type": "application/json" } : { apikey: c.key },
    body: hasBody ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
  });
  if (!res.ok) throw new Error(`Evolution respondeu ${res.status}`);
  return (await res.json()) as T;
}
