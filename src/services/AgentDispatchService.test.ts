import { describe, expect, it } from 'vitest';
import { AgentDispatchError, dispatchStreamUrl, postViaProxy } from './AgentDispatchService';

describe('dispatchStreamUrl', () => {
  it('haengt das Abruf-Token aus dem POST an (cloud-api #4891)', () => {
    expect(dispatchStreamUrl('https://q.example/api/queue', 'OnealProductSearch', { id: 42, token: 'a b/c' }))
      .toBe('https://q.example/api/queue/OnealProductSearch/message/42/stream?token=a%20b%2Fc');
  });

  it('bleibt ohne Token bei der bisherigen Adresse', () => {
    expect(dispatchStreamUrl('https://q.example/api/queue', 'OnealProductSearch', { id: 7, token: null }))
      .toBe('https://q.example/api/queue/OnealProductSearch/message/7/stream');
  });
});

describe('postViaProxy (#3518 Punkt 5)', () => {
  it('schickt nur den Text an den Proxy und liefert id, Token und Agent', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: 9, abruf_token: 'tok', agent: 'OnealProductSearch' }), { status: 200 });
    }) as unknown as typeof fetch;
    const posted = await postViaProxy('rote Helme', { proxyUrl: 'https://api.example/v1/agent-queue/message', apiKey: 'k', fetchFn });
    expect(posted).toEqual({ id: 9, token: 'tok', agent: 'OnealProductSearch' });
    expect(calls[0].url).toBe('https://api.example/v1/agent-queue/message');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ text: 'rote Helme' });
    expect((calls[0].init.headers as Record<string, string>)['X-API-Key']).toBe('k');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('meldet einen abgelehnten Proxy-Aufruf als Fehler', async () => {
    const fetchFn = (async () => new Response('{"detail":{"code":"queue_unavailable"}}', { status: 502 })) as unknown as typeof fetch;
    await expect(postViaProxy('x', { proxyUrl: 'https://api.example/p', apiKey: 'k', fetchFn }))
      .rejects.toBeInstanceOf(AgentDispatchError);
  });

  it('verlangt den Agenten in der Antwort', async () => {
    const fetchFn = (async () => new Response(JSON.stringify({ id: 1, abruf_token: 't' }), { status: 200 })) as unknown as typeof fetch;
    await expect(postViaProxy('x', { proxyUrl: 'https://api.example/p', apiKey: 'k', fetchFn }))
      .rejects.toThrow('did not name the agent');
  });
});
