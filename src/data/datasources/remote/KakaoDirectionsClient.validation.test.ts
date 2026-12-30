import { afterEach, describe, expect, it, vi } from 'vitest';
import { KakaoDirectionsClient } from './KakaoDirectionsClient';

const origin = { latitude: 36.111, longitude: 128.111 };
const destination = { latitude: 36.112, longitude: 128.112 };
let serial = 0;
function clientWith(summary: unknown) {
  const client = new KakaoDirectionsClient();
  const fetch = vi.fn().mockResolvedValue({ routes: [{ result_code: 0, summary }] });
  Object.assign(client, { fetchWithRetry: fetch });
  // Successful route caches are shared across clients. Each case uses a new key.
  const target = { ...destination, longitude: destination.longitude + (++serial / 1000) };
  return { client, fetch, target };
}

afterEach(() => vi.restoreAllMocks());

describe('route numeric validation', () => {
  it.each([NaN, Infinity, -Infinity, -1, '100', null, undefined])('rejects invalid route measurements: %s', async (value) => {
    for (const field of ['distance', 'duration']) {
      const { client, target } = clientWith({ distance: 100, duration: 60, [field]: value });
      expect(await client.getRouteInfo(origin, target)).toBeNull();
    }
  });

  it.each([NaN, Infinity, -Infinity, -1, '100', null, undefined])('normalizes invalid optional fares: %s', async (value) => {
    const { client, target } = clientWith({ distance: 100, duration: 60, fare: { taxi: value, toll: value } });
    expect(await client.getRouteInfo(origin, target)).toEqual({ distance: 100, duration: 60, taxiFare: 0, tollFare: 0 });
  });

  it.each([Infinity, -Infinity, null, undefined, '37'])('rejects identical invalid endpoints before zero-route shortcut: %s', async (value) => {
    const { client, fetch } = clientWith({ distance: 100, duration: 60 });
    const invalid = { latitude: value as number, longitude: 127 };
    expect(await client.getRouteInfo(invalid, invalid)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not cache an invalid route and accepts a valid retry', async () => {
    const { client, fetch, target } = clientWith({ distance: 100, duration: -1 });
    expect(await client.getRouteInfo(origin, target)).toBeNull();
    fetch.mockResolvedValueOnce({ routes: [{ result_code: 0, summary: { distance: 200, duration: 90 } }] });
    expect(await client.getRouteInfo(origin, target)).toEqual({ distance: 200, duration: 90, taxiFare: 0, tollFare: 0 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('preserves valid zero routes and nonnegative measurements', async () => {
    const { client, fetch, target } = clientWith({ distance: 0, duration: 0, fare: { taxi: 0, toll: 10 } });
    expect(await client.getRouteInfo(origin, target)).toEqual({ distance: 0, duration: 0, taxiFare: 0, tollFare: 10 });
    expect(await client.getRouteInfo(origin, origin)).toEqual({ distance: 0, duration: 0, taxiFare: 0, tollFare: 0 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
