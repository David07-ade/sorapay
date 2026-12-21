// Public blockchain servers are sometimes too busy to answer. That isn't a failure, so wait and ask again.

/** Worth asking again: the server was busy or unreachable, as opposed to having said no. */
export function isBusy(e: unknown): boolean {
  const { code, message, response } = (e ?? {}) as { code?: unknown; message?: unknown; response?: { status?: number } };
  const status = response?.status ?? 0;
  if (code === -32004 || status === 429 || status >= 500) return true;
  return /queue full|retry later|too many requests|time(d )?out|fetch failed|network error|socket hang up|ECONN|ENOTFOUND|EAI_AGAIN|status code (429|5\d\d)/i.test(`${String(code ?? "")} ${String(message ?? "")}`);
}

/** Run `ask`, trying again up to `tries` times while the server is only busy. Waits longer each time. */
export async function patiently<T>(ask: () => Promise<T>, tries = 6, wait = 400): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await ask();
    } catch (e) {
      if (!isBusy(e)) throw e;
      if (n >= tries) throw new Error("Stellar's test network is very busy right now. Try again in a moment.");
      await new Promise((r) => setTimeout(r, wait * 2 ** (n - 1) * (0.7 + Math.random() * 0.6)));
    }
  }
}

/** Make the named methods of a server object patient, including where it calls them itself. */
export function patient<T extends object>(server: T, methods: Array<keyof T>): T {
  for (const name of methods) {
    const original = (server[name] as (...args: unknown[]) => Promise<unknown>).bind(server);
    (server as Record<keyof T, unknown>)[name] = (...args: unknown[]) => patiently(() => original(...args));
  }
  return server;
}
