import { describe, expect, it } from 'vitest';
import { dispatchStreamUrl } from './AgentDispatchService';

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
