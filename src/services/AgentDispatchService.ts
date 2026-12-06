import { DISPATCH_BASE, ONEAL_API_BASE, ONEAL_API_KEY } from '../config/apiConfig';
/**
 * Dispatch a request to a cloud-api Claude agent via the queue API.
 *
 * Flow:
 *   POST {ONEAL_API_BASE}/agent-queue/message      → { id, abruf_token, agent }
 *        (oneal-api-v2 schreibt mit Dienstausweis an die Queue, #3518 Punkt 5;
 *         anonym an die Queue zu schreiben endet mit QUEUE_WRITE_ENFORCE=1)
 *   GET  {DISPATCH_BASE}/{agent}/message/{id}/stream?token=<abruf_token>  (SSE)
 *     → { status: "processing" | "done" | "error", response?, message? }
 *
 * The agent's response is expected to be valid raw JSON. cloud-api honors
 * reply_context.raw_output since commits 18e1cbe/1c236bc/acb1863 (June 2026)
 * and extracts/normalizes the agent's JSON server-side. Any non-JSON reply
 * is treated as an error here — deliberately fail-loud instead of the old
 * silent repair heuristics (envelope unwrap, balanced-brace extraction,
 * digit-merge regex), which could corrupt legitimate content (issue #252).
 */

const DEFAULT_DISPATCH_BASE = DISPATCH_BASE;
const DEFAULT_PROXY_URL = `${ONEAL_API_BASE}/agent-queue/message`;

// 240 s statt 90 s (owner 2026-11-05): OnealProductSearch (Codex, GPT-6.1-Sol)
// brauchte fuer "alle blauen MX-Produkte" knapp 2 Minuten, und eine laufende
// Outfit-Bild-Erzeugung (ca. 2 Min.) in derselben Warteschlange kommt davor.
const DEFAULT_TIMEOUT_MS = 240_000;

export class AgentDispatchError extends Error {}

/** Antwort des Queue-POST: Nachrichten-ID und Abruf-Token (cloud-api #4891). */
export type DispatchedMessage = { id: number; token: string | null };

/**
 * SSE-Adresse fuer das Ergebnis. Ohne Anmeldung liefert cloud-api den Stream
 * seit #4891 nur mit dem abruf_token aus dem POST (?token=), sonst 401.
 */
export function dispatchStreamUrl(baseUrl: string, agent: string, message: DispatchedMessage): string {
  const url = `${baseUrl}/${encodeURIComponent(agent)}/message/${message.id}/stream`;
  return message.token ? `${url}?token=${encodeURIComponent(message.token)}` : url;
}

/** Antwort des Queue-Proxys in oneal-api-v2. */
export type ProxiedMessage = DispatchedMessage & { agent: string };

/**
 * Suchanfrage ueber den Queue-Proxy von oneal-api-v2 abschicken (#3518 Punkt 5).
 * Agent und Absender legt der Proxy fest; der Browser haelt keinen Ausweis.
 */
export async function postViaProxy(
  text: string,
  opts: { proxyUrl?: string; apiKey?: string; fetchFn?: typeof fetch } = {},
): Promise<ProxiedMessage> {
  const doFetch = opts.fetchFn ?? fetch;
  const res = await doFetch(opts.proxyUrl || DEFAULT_PROXY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': opts.apiKey ?? ONEAL_API_KEY },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new AgentDispatchError(`Dispatch POST ${res.status}: ${body || res.statusText}`);
  }
  const { id, abruf_token: token, agent } = (await res.json()) as {
    id?: number;
    abruf_token?: string | null;
    agent?: string;
  };
  if (typeof id !== 'number') {
    throw new AgentDispatchError('Dispatch did not return a numeric message id');
  }
  if (typeof agent !== 'string' || !agent) {
    throw new AgentDispatchError('Dispatch did not name the agent');
  }
  return { id, token: token || null, agent };
}

export class AgentDispatchService {
  /**
   * Send a query to an agent and resolve with the parsed JSON response.
   */
  static async query<T = unknown>(
    agent: string,
    text: string,
    opts: { timeoutMs?: number; baseUrl?: string; proxyUrl?: string } = {},
  ): Promise<T> {
    const baseUrl = opts.baseUrl || DEFAULT_DISPATCH_BASE;
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

    const posted = await postViaProxy(text, { proxyUrl: opts.proxyUrl });
    if (posted.agent !== agent) {
      // Der Proxy schreibt nur an seinen festen Agenten; ein anderer Wunsch ist ein Fehler, kein stiller Wechsel.
      throw new AgentDispatchError(`Dispatch proxy serves ${posted.agent}, not ${agent}`);
    }
    const rawResponse = await this.streamUntilDone(dispatchStreamUrl(baseUrl, agent, posted), timeoutMs);
    return parseAgentJson<T>(rawResponse);
  }

  private static streamUntilDone(url: string, timeoutMs: number): Promise<string> {

    return new Promise((resolve, reject) => {
      const es = new EventSource(url);
      const timeout = setTimeout(() => {
        es.close();
        reject(new AgentDispatchError(`Dispatch timeout after ${timeoutMs}ms`));
      }, timeoutMs);

      es.onmessage = (event) => {
        let payload: { status?: string; response?: string; message?: string; error?: string };
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }
        if (payload.status === 'done') {
          clearTimeout(timeout);
          es.close();
          resolve(payload.response ?? '');
        } else if (payload.status === 'error') {
          clearTimeout(timeout);
          es.close();
          reject(new AgentDispatchError(payload.error || payload.message || 'Agent reported error'));
        }
      };

      es.onerror = () => {
        clearTimeout(timeout);
        es.close();
        reject(new AgentDispatchError('SSE connection failed'));
      };
    });
  }
}

/**
 * Parse the agent's raw JSON reply.
 *
 * Fail-loud: if the backend ever regresses to the `{type:"response",...}`
 * envelope or delivers prose around the JSON, we surface a clear error
 * instead of silently repairing — repairs (digit-merge regex, balanced
 * extraction) proved riskier than the failures they masked (issue #252).
 */
function parseAgentJson<T>(raw: string): T {
  if (!raw || typeof raw !== 'string') {
    throw new AgentDispatchError('Empty agent response');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const preview = raw.length > 200 ? raw.slice(0, 200) + '…' : raw;
    throw new AgentDispatchError(`Agent response is not valid JSON: ${preview}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AgentDispatchError('Agent response is not a JSON object');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.type === 'response' && typeof obj.content === 'string') {
    // cloud-api raw_output regression — the wrapper is back. Do not try to
    // repair (that path corrupted data before); make the regression visible.
    throw new AgentDispatchError(
      'Agent response arrived wrapped in {type:"response"} envelope — cloud-api raw_output regression?',
    );
  }

  return obj as T;
}
