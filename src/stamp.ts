import { NativeModules, Platform } from 'react-native';
import type { HttpClient } from './client';
import type { DeferredLink } from './types';
import { debugWarn } from './debug';

/**
 * Tolinku Stamp: exact deferred deep linking on iPhone (iOS 16 and later).
 *
 * When someone taps a store button on a Tolinku page with Stamp on, that tap
 * copies a link with a one-time code (`tolk_s`). After the install, the app
 * shows Apple's Paste button (`TolinkuStampButton`); one tap on it claims the
 * install exactly by the code, with no "Allow Paste?" alert, because the person
 * chose to paste. Exact when the person taps through, best guess otherwise: a
 * miss is not remembered, so `claimDeferredLink()` can still match by signals.
 *
 * Nothing here reads the clipboard on its own. `isLikelyAvailable()` only asks
 * iOS whether it holds something like a link, which doesn't notify the person.
 */

/** The query parameter the copied link carries the code in. */
export const STAMP_PARAM = 'tolk_s';

/** A click's referrer token (16 characters) or a smart banner's code (22). */
const STAMP_CODE = /^(?:[A-Za-z0-9_-]{16}|[A-Za-z0-9_-]{22})$/;

/** The native half, present only in iOS builds that include this package's pod. */
interface StampNative {
  isLikelyAvailable(): Promise<boolean>;
  changeCount(): Promise<number>;
  clearIfUnchanged(count: number): Promise<boolean>;
}

function native(): StampNative | null {
  if (Platform.OS !== 'ios') return null;
  const m = (NativeModules as Record<string, unknown> | undefined)?.TolinkuStamp as StampNative | undefined;
  return m && typeof m.isLikelyAvailable === 'function' ? m : null;
}

/**
 * The Stamp code in a pasted value, or null when it isn't one of our links.
 * Only http(s) links of a sane length, with a well-formed code.
 */
export function stampCodeIn(pasted: string): string | null {
  const text = (pasted || '').trim();
  if (!text || text.length > 2048 || !/^https?:\/\//i.test(text)) return null;
  const m = /[?&]tolk_s=([^&#]*)/.exec(text);
  if (!m) return null;
  let code: string;
  try {
    code = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  return STAMP_CODE.test(code) ? code : null;
}

export interface StampClaimOptions {
  /** Optional: the publishable key already says which Appspace this is. */
  appspaceId?: string;
  /** Remove our link from the clipboard once used, if nothing else was copied meanwhile. Default true. */
  clearClipboard?: boolean;
}

/** What `Deferred` lends Stamp: the same claim-once record. */
export interface ClaimRecord {
  alreadyAttempted(): Promise<boolean>;
  rememberAttempt(): Promise<void>;
}

export class Stamp {
  constructor(
    private client: HttpClient,
    private record: ClaimRecord,
  ) {}

  /**
   * Whether to show the Paste button: iOS 16 or later, no deferred claim made
   * yet, and the clipboard holds something like a link. Never reads it.
   * False on Android, on the web, and where the native part isn't built in
   * (Expo Go, for instance).
   */
  async isLikelyAvailable(): Promise<boolean> {
    const n = native();
    if (!n) return false;
    try {
      if (await this.record.alreadyAttempted()) return false;
      return (await n.isLikelyAvailable()) === true;
    } catch {
      return false;
    }
  }

  /**
   * Claim the deferred link a pasted value names. Null when the paste holds no
   * code of ours, or the code was already used or expired (not remembered, so
   * the signal claim can still run). A match is remembered like any claim.
   */
  async claim(pasted: string, options: StampClaimOptions = {}): Promise<DeferredLink | null> {
    const code = stampCodeIn(pasted);
    if (!code) return null;
    const n = native();
    const clear = options.clearClipboard !== false && n !== null;
    let before: number | null = null;
    if (clear) {
      try {
        before = await n!.changeCount();
      } catch {
        before = null;
      }
    }
    const link = await this.claimCode(code, options.appspaceId);
    if (before !== null) {
      // The code is spent either way. Cleared only if the clipboard still holds
      // what was just pasted, judged by its change count, never by reading it.
      try {
        await n!.clearIfUnchanged(before);
      } catch {
        // Leaving it there is harmless: a used code claims nothing.
      }
    }
    return link;
  }

  /** Claim by a Stamp code already taken out of a paste. */
  async claimCode(code: string, appspaceId?: string): Promise<DeferredLink | null> {
    if (!STAMP_CODE.test(code)) return null;
    const id = appspaceId && appspaceId.trim() ? appspaceId.trim() : undefined;
    try {
      const link = await this.client.post<DeferredLink>('/v1/api/deferred/claim-by-stamp', {
        code,
        platform: 'ios',
        ...(id ? { appspace_id: id } : {}),
      });
      await this.record.rememberAttempt();
      return link;
    } catch (err) {
      if ((err as { status?: number })?.status === 404) {
        debugWarn('Stamp: that code was already used, has expired, or is from another Appspace.');
        return null;
      }
      throw err;
    }
  }
}
