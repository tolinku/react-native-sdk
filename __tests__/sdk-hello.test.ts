jest.mock('react-native', () => ({
  AppState: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  PixelRatio: { get: () => 3 },
  Platform: { OS: 'ios', Version: '17.4' },
  NativeModules: {},
}));

const store: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => store[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => { store[k] = v; }),
    removeItem: jest.fn(async (k: string) => { delete store[k]; }),
  },
}));

import { Tolinku } from '../src/Tolinku';
import { HttpClient } from '../src/client';
import { Deferred } from '../src/deferred';
import { sendHello, formatHelloLine, helloStorageKey, isDevBuild } from '../src/hello';
import { setStorageNamespace, resetStorageNamespace } from '../src/storage';
import { SDK_VERSION } from '../src/types';

/**
 * The hello tells a developer, on the first launch, whether the SDK started and
 * whether the key works. It must never cost the app anything: no blocking, no
 * throwing, and in a release build no more than one request per app version.
 */

const realFetch = global.fetch;
let fetchMock: jest.Mock;

function reply(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json', 'X-Tolinku': '1' }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

const READY = { ok: true, appspace: { id: 'as_1', name: 'Pantry' }, key_type: 'publishable', warnings: [] };

function useFetch(impl: (...args: unknown[]) => unknown) {
  fetchMock = jest.fn(impl as never);
  global.fetch = fetchMock as unknown as typeof fetch;
}

function client(): HttpClient {
  return new HttpClient({ apiKey: 'tolk_pub_test', baseUrl: 'https://api.example.com', debug: false, timeout: 5000 });
}

const helloCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/v1/api/sdk/hello'));

let log: jest.SpyInstance;
let warn: jest.SpyInstance;

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  setStorageNamespace('tolk_pub_test');
  useFetch(async () => reply(200, READY));
  log = jest.spyOn(console, 'log').mockImplementation(() => {});
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  if (Tolinku.isConfigured()) await Tolinku.destroy();
  resetStorageNamespace();
  global.fetch = realFetch;
  delete (globalThis as { __DEV__?: unknown }).__DEV__;
  jest.restoreAllMocks();
});

describe('the request', () => {
  it('posts the SDK name and version with the API key and User-Agent', async () => {
    await sendHello(client(), { dev: false, appVersion: '1.0.0' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example.com/v1/api/sdk/hello');
    expect(init.method).toBe('POST');
    expect(init.headers['X-API-Key']).toBe('tolk_pub_test');
    expect(init.headers['User-Agent']).toBe(`TolinkuReactNativeSDK/${SDK_VERSION}`);
    expect(JSON.parse(init.body)).toEqual({ sdk: 'react-native', version: SDK_VERSION });
  });

  it('is made once, without retrying, even on a 503', async () => {
    useFetch(async () => reply(503, { ok: false, error: 'Tolinku could not check the key right now.' }));
    await sendHello(client(), { dev: false, appVersion: '1.0.0' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('release builds', () => {
  it('send once per app version', async () => {
    await sendHello(client(), { dev: false, appVersion: '1.0.0' });
    await sendHello(client(), { dev: false, appVersion: '1.0.0' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store[helloStorageKey()]).toBe('1.0.0');

    await sendHello(client(), { dev: false, appVersion: '1.1.0' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store[helloStorageKey()]).toBe('1.1.0');
  });

  it('remember the version only after a 2xx', async () => {
    useFetch(async () => reply(401, { ok: false, error: 'This key was revoked.' }));
    await sendHello(client(), { dev: false, appVersion: '1.0.0' });
    expect(store[helloStorageKey()]).toBeUndefined();

    useFetch(async () => { throw new TypeError('Network request failed'); });
    await sendHello(client(), { dev: false, appVersion: '1.0.0' });
    expect(store[helloStorageKey()]).toBeUndefined();

    // A 200 that isn't Tolinku's answer (a captive portal) is not remembered either.
    useFetch(async () => reply(200, '<html>Sign in to Wi-Fi</html>'));
    await sendHello(client(), { dev: false, appVersion: '1.0.0' });
    expect(store[helloStorageKey()]).toBeUndefined();

    useFetch(async () => reply(200, READY));
    await sendHello(client(), { dev: false, appVersion: '1.0.0' });
    expect(store[helloStorageKey()]).toBe('1.0.0');
  });

  it('fall back to the SDK version when the app version cannot be read', async () => {
    await sendHello(client(), { dev: false, appVersion: null });
    await sendHello(client(), { dev: false, appVersion: null });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store[helloStorageKey()]).toBe(`sdk ${SDK_VERSION}`);
  });

  it('log nothing, success or failure', async () => {
    await sendHello(client(), { dev: false, appVersion: '1.0.0' });
    useFetch(async () => reply(401, { ok: false, error: 'This key was revoked.' }));
    await sendHello(client(), { dev: false, appVersion: '2.0.0' });
    useFetch(async () => { throw new TypeError('Network request failed'); });
    await sendHello(client(), { dev: false, appVersion: '3.0.0' });

    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('debug builds', () => {
  it('send on every configure', async () => {
    await sendHello(client(), { dev: true, appVersion: '1.0.0' });
    await sendHello(client(), { dev: true, appVersion: '1.0.0' });
    await sendHello(client(), { dev: true, appVersion: '1.0.0' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('log the ready line on success', async () => {
    await sendHello(client(), { dev: true, appVersion: '1.0.0' });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('Tolinku ready: Appspace "Pantry" (publishable key)');
  });

  it('log the server error on a 401', async () => {
    useFetch(async () => reply(401, { ok: false, error: 'This key was revoked in the dashboard.' }));
    await sendHello(client(), { dev: true, appVersion: '1.0.0' });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('Tolinku: This key was revoked in the dashboard.');
  });

  it('name the host when the server cannot be reached', async () => {
    useFetch(async () => { throw new TypeError('Network request failed'); });
    await sendHello(client(), { dev: true, appVersion: '1.0.0' });
    expect(warn).toHaveBeenCalledWith("Tolinku: couldn't reach api.example.com. Check the baseUrl in configure.");
  });

  it('are detected from __DEV__', () => {
    expect(isDevBuild()).toBe(false);
    (globalThis as { __DEV__?: unknown }).__DEV__ = true;
    expect(isDevBuild()).toBe(true);
    (globalThis as { __DEV__?: unknown }).__DEV__ = false;
    expect(isDevBuild()).toBe(false);
  });
});

describe('the status line', () => {
  it('appends warnings joined by a space', () => {
    const line = formatHelloLine(
      { status: 200, body: { ...READY, key_type: 'secret', warnings: ['This is a secret key.', 'Use the publishable one.'] } },
      'api.tolinku.com',
    );
    expect(line).toBe(
      'Tolinku ready: Appspace "Pantry" (secret key) Warning: This is a secret key. Use the publishable one.',
    );
  });

  it('formats a 503 error', () => {
    expect(formatHelloLine({ status: 503, body: { ok: false, error: 'Try again shortly.' } }, 'h'))
      .toBe('Tolinku: Try again shortly.');
  });

  it('formats a network failure', () => {
    expect(formatHelloLine({ networkError: true }, 'links.example.com'))
      .toBe("Tolinku: couldn't reach links.example.com. Check the baseUrl in configure.");
  });

  it('says plainly when the host did not answer as Tolinku (a wrong baseUrl)', () => {
    expect(formatHelloLine({ status: 404, body: undefined }, 'h')).toBe(
      'Tolinku: h answered HTTP 404, not as the Tolinku API. Check the baseUrl in configure.',
    );
  });

  it('never reads a 2xx without Tolinku\'s ok as ready (captive portal, proxy)', () => {
    expect(formatHelloLine({ status: 200, body: {} }, 'h')).toContain('not as the Tolinku API');
  });
});

describe('never throws', () => {
  it('when fetch rejects', async () => {
    useFetch(async () => { throw new Error('boom'); });
    await expect(sendHello(client(), { dev: true, appVersion: '1' })).resolves.toBeUndefined();
  });

  it('when the reply is not JSON', async () => {
    useFetch(async () => ({ ok: false, status: 500, headers: new Headers(), text: async () => '<html>' }));
    await expect(sendHello(client(), { dev: true, appVersion: '1' })).resolves.toBeUndefined();
  });

  it('when storage fails', async () => {
    const AsyncStorage = jest.requireMock('@react-native-async-storage/async-storage').default;
    AsyncStorage.getItem.mockRejectedValueOnce(new Error('disk'));
    AsyncStorage.setItem.mockRejectedValueOnce(new Error('disk'));
    await expect(sendHello(client(), { dev: false, appVersion: '1' })).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('when the client is destroyed mid-request, and logs nothing then', async () => {
    const c = client();
    useFetch((_url: unknown, init: unknown) => new Promise((_resolve, reject) => {
      (init as RequestInit).signal!.addEventListener('abort', () =>
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    }));
    const pending = sendHello(c, { dev: true, appVersion: '1' });
    c.abort();
    await expect(pending).resolves.toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('from configure', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('is sent after configure without blocking it', async () => {
    let release!: () => void;
    useFetch(() => new Promise((resolve) => { release = () => resolve(reply(200, READY)); }));

    Tolinku.configure({ apiKey: 'tolk_pub_test', baseUrl: 'https://api.example.com' });
    expect(Tolinku.isConfigured()).toBe(true);

    await flush();
    expect(helloCalls()).toHaveLength(1);
    release();
  });

  it('is not sent with sendHello: false', async () => {
    (globalThis as { __DEV__?: unknown }).__DEV__ = true;
    Tolinku.configure({ apiKey: 'tolk_pub_test', baseUrl: 'https://api.example.com', sendHello: false });
    await flush();
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('logs the line in a debug build', async () => {
    (globalThis as { __DEV__?: unknown }).__DEV__ = true;
    Tolinku.configure({ apiKey: 'tolk_pub_test', baseUrl: 'https://api.example.com' });
    for (let i = 0; i < 5; i++) await flush();
    expect(log).toHaveBeenCalledWith('Tolinku ready: Appspace "Pantry" (publishable key)');
  });
});

describe('deferred claims carry the key', () => {
  it('claimBySignals sends X-API-Key and no appspace_id when none is given', async () => {
    useFetch(async () => reply(200, { deep_link_path: '/p/1' }));
    await new Deferred(client()).claimBySignals();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example.com/v1/api/deferred/claim-by-signals');
    expect(init.headers['X-API-Key']).toBe('tolk_pub_test');
    expect(JSON.parse(init.body)).not.toHaveProperty('appspace_id');
  });

  it('claimByToken sends X-API-Key and no appspace_id when none is given', async () => {
    useFetch(async () => reply(200, { deep_link_path: '/p/1' }));
    await new Deferred(client()).claimByToken('tok123');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example.com/v1/api/deferred/claim?token=tok123');
    expect(init.headers['X-API-Key']).toBe('tolk_pub_test');
  });

  it('claimDeferredLink works with no options at all', async () => {
    useFetch(async () => reply(200, { deep_link_path: '/p/1' }));
    const link = await new Deferred(client()).claimDeferredLink();

    expect(link).toEqual({ deep_link_path: '/p/1' });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers['X-API-Key']).toBe('tolk_pub_test');
    expect(JSON.parse(init.body)).not.toHaveProperty('appspace_id');
  });

  it('a given appspaceId is still sent, as before', async () => {
    useFetch(async () => reply(200, { deep_link_path: '/p/1' }));
    await new Deferred(client()).claimBySignals({ appspaceId: 'as_1' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).appspace_id).toBe('as_1');
  });
});
