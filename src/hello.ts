import { NativeModules } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { HttpClient } from './client';
import { SDK_VERSION } from './types';
import { namespacedKey } from './storage';

/** One attempt, and no longer than this. The hello is never worth a wait. */
export const HELLO_TIMEOUT_MS = 10000;

const HELLO_PATH = '/v1/api/sdk/hello';

/** The app version the last successful hello was sent for, namespaced by key. */
export const helloStorageKey = (): string => namespacedKey('hello_app_version');

/** What the server answers to a hello, on success or failure. */
interface HelloReply {
  ok?: boolean;
  appspace?: { id?: string; name?: string };
  key_type?: string;
  warnings?: unknown;
  error?: unknown;
}

/**
 * Whether this is a development build.
 *
 * React Native's bundler defines `__DEV__` as a global: true in a debug build,
 * false in a release one. Read off globalThis so that a runtime where it was
 * never defined (a test, a non-RN bundle) counts as release, which is the
 * quiet choice.
 */
declare const __DEV__: boolean | undefined;

export function isDevBuild(): boolean {
  // The identifier first (bundlers that substitute it at build time), then the global.
  if (typeof __DEV__ !== 'undefined') return __DEV__ === true;
  return (globalThis as { __DEV__?: unknown }).__DEV__ === true;
}

/**
 * The host app's version, when something installed can tell us.
 *
 * React Native core does not expose it, and this package does not add a native
 * module for it on iOS. expo-application and react-native-device-info are read
 * when present, without importing either, so an app with neither still bundles.
 * Null when neither is installed: the caller falls back to the SDK version, so
 * the hello is still sent once per install and once per SDK update.
 */
export function detectAppVersion(): string | null {
  try {
    const expoApp = (globalThis as { expo?: { modules?: Record<string, any> } }).expo?.modules?.ExpoApplication;
    const version = expoApp?.nativeApplicationVersion;
    if (typeof version === 'string' && version) {
      const build = expoApp?.nativeBuildVersion;
      return typeof build === 'string' && build ? `${version} (${build})` : version;
    }
  } catch {
    // Not available; try the next source.
  }

  try {
    const deviceInfo = (NativeModules as Record<string, any> | undefined)?.RNDeviceInfo;
    const constants = typeof deviceInfo?.getConstants === 'function' ? deviceInfo.getConstants() : deviceInfo;
    const version = constants?.appVersion;
    if (typeof version === 'string' && version) {
      const build = constants?.buildNumber;
      return typeof build === 'string' && build ? `${version} (${build})` : version;
    }
  } catch {
    // Not available.
  }

  return null;
}

/**
 * The one line a debug build logs from a hello, or null when there is nothing
 * worth saying (a reply that is neither a success nor carries an error).
 */
export function formatHelloLine(
  outcome: { status: number; body: unknown } | { networkError: true },
  host: string,
): string | null {
  if ('networkError' in outcome) {
    return `Tolinku: couldn't reach ${host}. Check the baseUrl in configure.`;
  }

  const body = (outcome.body && typeof outcome.body === 'object' ? outcome.body : {}) as HelloReply;
  // Only Tolinku's own answer has a boolean ok. Anything else (an HTML page from a wrong
  // baseUrl, a captive portal, a proxy) is said plainly, never read as "ready".
  if (typeof body.ok !== 'boolean') {
    return `Tolinku: ${host} answered HTTP ${outcome.status}, not as the Tolinku API. Check the baseUrl in configure.`;
  }
  if (outcome.status >= 200 && outcome.status < 300 && body.ok === true) {
    const name = body.appspace?.name ?? '';
    const keyType = body.key_type ?? 'publishable';
    let line = `Tolinku ready: Appspace "${name}" (${keyType} key)`;
    const warnings = Array.isArray(body.warnings)
      ? body.warnings.filter((w): w is string => typeof w === 'string' && w.length > 0)
      : [];
    if (warnings.length > 0) line += ` Warning: ${warnings.join(' ')}`;
    return line;
  }

  if (typeof body.error === 'string' && body.error) {
    return `Tolinku: ${body.error}`;
  }
  return null;
}

/**
 * Tell Tolinku this SDK started, and in a debug build say whether the key works.
 *
 * A release build sends it once per app version (so once per install and once
 * per update), remembering the version only after the server accepted it. A
 * debug build sends it on every configure so the status line shows each launch.
 *
 * Fire and forget: one attempt, a short time limit, and it never throws.
 * Nothing is logged in a release build.
 */
export async function sendHello(
  client: HttpClient,
  options: { dev?: boolean; appVersion?: string | null } = {},
): Promise<void> {
  try {
    const dev = options.dev ?? isDevBuild();
    const appVersion =
      (options.appVersion !== undefined ? options.appVersion : detectAppVersion()) ?? `sdk ${SDK_VERSION}`;
    const key = helloStorageKey();

    if (!dev) {
      let last: string | null = null;
      try {
        last = await AsyncStorage.getItem(key);
      } catch {
        // Storage unavailable: send rather than skip. The server dedupes.
      }
      if (last === appVersion) return;
    }

    let reply: { status: number; body: unknown };
    try {
      reply = await client.postOnce(HELLO_PATH, { sdk: 'react-native', version: SDK_VERSION }, HELLO_TIMEOUT_MS);
    } catch {
      // destroy() during the hello is not a network problem worth reporting.
      if (dev && !client.isDestroyed) log(formatHelloLine({ networkError: true }, client.apiHostname));
      return;
    }

    const accepted = reply.status >= 200 && reply.status < 300 && isAccepted(reply.body);
    if (accepted && !dev) {
      try {
        await AsyncStorage.setItem(key, appVersion);
      } catch {
        // Not remembered: it will be sent again next launch, which is harmless.
      }
    }

    if (dev) log(formatHelloLine(reply, client.apiHostname));
  } catch {
    // Never let the hello reach the app.
  }
}

/** Tolinku's own success answer: what a release build may remember. */
function isAccepted(body: unknown): boolean {
  return !!body && typeof body === 'object' && (body as { ok?: unknown }).ok === true;
}

function log(line: string | null): void {
  if (!line) return;
  if (line.startsWith('Tolinku ready:')) {
    console.log(line);
  } else {
    // A warning, so React Native's LogBox puts a wrong key in front of the developer.
    console.warn(line);
  }
}
