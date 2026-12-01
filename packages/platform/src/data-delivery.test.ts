/** The Azure destination's requests, against a stand-in for the identity endpoint and the storage service. */
import { describe, expect, it } from 'vitest';
import { dataDestination } from './data-delivery';

const URL_ = 'https://lakeexample.blob.core.windows.net/travel';
const ENV = {
  IDENTITY_ENDPOINT: 'http://localhost:42356/msi/token',
  IDENTITY_HEADER: 'host-secret',
};

function standIn(storage: () => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const http = (async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.startsWith(ENV.IDENTITY_ENDPOINT))
      return Response.json({
        access_token: 'token-1',
        expires_on: String(Math.floor(Date.now() / 1000) + 3600),
      });
    return storage();
  }) as typeof fetch;
  return { calls, http };
}

describe('the data platform destination', () => {
  it('writes block blobs signed with the managed identity, asking for a token once', async () => {
    const s = standIn(() => new Response(null, { status: 201 }));
    const d = dataDestination(`${URL_}/`, { azureClientId: 'client-1', env: ENV, fetch: s.http });
    expect(d.label).toBe(URL_);
    await d.put(
      'astra/v1/policies/load_date=2026-12-01/load-00000001.ndjson',
      Buffer.from('{}\n'),
      'application/x-ndjson',
    );
    await d.put('astra/v1/_manifests/load-00000001.json', Buffer.from('{}'), 'application/json');
    const [token, first, second] = s.calls;
    expect(s.calls).toHaveLength(3);
    const asked = new URL(token!.url);
    expect(asked.searchParams.get('resource')).toBe('https://storage.azure.com/');
    expect(asked.searchParams.get('client_id')).toBe('client-1');
    expect(token!.init.headers).toMatchObject({ 'x-identity-header': 'host-secret' });
    expect(first!.url).toBe(`${URL_}/astra/v1/policies/load_date=2026-12-01/load-00000001.ndjson`);
    expect(first!.init).toMatchObject({
      method: 'PUT',
      headers: { authorization: 'Bearer token-1', 'x-ms-blob-type': 'BlockBlob' },
    });
    expect(second!.url).toBe(`${URL_}/astra/v1/_manifests/load-00000001.json`);
  });

  it('says why the storage refused a file', async () => {
    const s = standIn(
      () =>
        new Response(null, {
          status: 403,
          headers: { 'x-ms-error-code': 'AuthorizationPermissionMismatch' },
        }),
    );
    const d = dataDestination(URL_, { env: ENV, fetch: s.http });
    await expect(d.put('astra/v1/a.json', Buffer.from('{}'), 'application/json')).rejects.toThrow(
      'HTTP 403, AuthorizationPermissionMismatch',
    );
  });

  it('refuses an address carrying a key, another host, no container, and a path that climbs out', async () => {
    for (const bad of [
      `${URL_}?sv=2024&sig=abc`,
      'https://example.com/travel',
      'http://lakeexample.blob.core.windows.net/travel',
      'https://lakeexample.blob.core.windows.net/',
    ])
      expect(() => dataDestination(bad), bad).toThrow();
    const d = dataDestination(URL_, { env: ENV, fetch: standIn(() => new Response()).http });
    await expect(d.put('astra/../x', Buffer.from(''), 'text/plain')).rejects.toThrow(
      'Invalid delivery path',
    );
  });

  it('says so when the host has no managed identity', async () => {
    const d = dataDestination(URL_, { env: {}, fetch: standIn(() => new Response()).http });
    await expect(d.put('astra/v1/a.json', Buffer.from('{}'), 'application/json')).rejects.toThrow(
      'No managed identity',
    );
  });
});
