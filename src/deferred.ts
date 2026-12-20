import { Dimensions, PixelRatio, Platform } from 'react-native';
import type { HttpClient } from './client';
import type { DeferredLink, ClaimBySignalsOptions } from './types';
import { debugWarn } from './debug';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getInstallReferrerToken, type ReferrerProvider } from './install-referrer';
import { Stamp } from './stamp';

/**
 * Marks that a deferred claim already ran on this install.
 *
 * Claiming is a first-launch action, but nothing stops an app calling it every
 * launch, which is an easy mistake. Each repeat costs a request and records a
 * miss, so a healthy integration would report a match rate near zero.
 * Remembering the attempt belongs here rather than in every integrator's code.
 */
const CLAIMED_KEY = 'tolinku_deferred_claimed';

export class Deferred {
  /** Exact matching on iPhone through Apple's Paste button. See `Stamp`. */
  readonly stamp: Stamp;

  constructor(private client: HttpClient) {
    this.stamp = new Stamp(client, {
      alreadyAttempted: () => this.alreadyAttempted(),
      rememberAttempt: () => this.rememberAttempt(),
    });
  }

  /**
   * Claim a deferred deep link by referrer token (from Play Store referrer or clipboard).
   *
   * Sent with your API key, so `appspaceId` is optional: the server takes the
   * key's Appspace. Pass it only if you already do; it must match the key's
   * Appspace.
   */
  async claimByToken(token: string, appspaceId?: string): Promise<DeferredLink | null> {
    if (!token || !token.trim()) {
      throw new Error('Tolinku: token is required and must not be blank for claimByToken.');
    }

    try {
      // The key tells the server which Appspace this is, so a failed claim is
      // attributed even without appspace_id. A given id narrows what the token
      // may claim, never widens it.
      const id = blankToUndefined(appspaceId);
      return await this.client.get<DeferredLink>('/v1/api/deferred/claim', {
        token,
        ...(id ? { appspace_id: id } : {}),
      });
    } catch (err) {
      debugWarn(`Deferred claimByToken failed: ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * Recover the link that led to this install, trying both mechanisms.
   *
   * The Play Install Referrer is asked first on Android: it names the exact
   * click, survives for days, and does not care which network the device was
   * on. Device signals are the fallback, and the only option on iOS, where no
   * equivalent exists.
   *
   * Call once on first launch. Safe to call again, but a claim is consumed the
   * first time it succeeds, so a second call returns null.
   *
   * Reading the referrer needs a native Play Services binding, which this
   * package deliberately does not bundle. Pass `referrerProvider`, or install a
   * supported referrer package and it is used automatically. Without either,
   * Android falls back to signal matching.
   *
   * `appspaceId` is optional: the claim is sent with your API key and the
   * server takes the key's Appspace. Code that passes it keeps working, as long
   * as it is the key's Appspace. A blank one is treated as not given.
   */
  async claimDeferredLink(options: {
    appspaceId?: string;
    referrerProvider?: ReferrerProvider;
    /** Claim again even if an attempt was already recorded. For tests. */
    force?: boolean;
  } = {}): Promise<DeferredLink | null> {
    if (!options.force && (await this.alreadyAttempted())) return null;

    const token = await getInstallReferrerToken(options.referrerProvider);
    if (token) {
      // A referrer that cannot be claimed is worth one fallback rather than an
      // error: the install still happened.
      const byToken = await this.claimByToken(token, options.appspaceId).catch(() => null);
      if (byToken) {
        await this.rememberAttempt();
        return byToken;
      }
    }

    const { link, settled } = await this.attemptSignals({ appspaceId: options.appspaceId });
    // Only a real answer is remembered. A dropped request leaves this unwritten
    // so the next launch tries again: losing an install's attribution to one
    // bad connection is worse than one extra request.
    if (settled) await this.rememberAttempt();
    return link;
  }

  private async alreadyAttempted(): Promise<boolean> {
    try {
      return (await AsyncStorage.getItem(CLAIMED_KEY)) !== null;
    } catch {
      // Storage unavailable: attempt the claim rather than skip it.
      return false;
    }
  }

  private async rememberAttempt(): Promise<void> {
    try {
      await AsyncStorage.setItem(CLAIMED_KEY, new Date().toISOString());
    } catch {
      // Not worth failing a claim that already succeeded.
    }
  }

  /**
   * Claim a deferred deep link by device signal matching.
   *
   * Sent with your API key, so `appspaceId` is optional (see
   * {@link ClaimBySignalsOptions.appspaceId}). A blank one is treated as not given.
   */
  async claimBySignals(options: ClaimBySignalsOptions = {}): Promise<DeferredLink | null> {
    return (await this.attemptSignals(options)).link;
  }

  /**
   * The signal claim, with whether the server actually answered.
   *
   * `settled` separates "nothing is waiting for this device", which no amount
   * of asking will change, from "the request never got there". Both surface as
   * null to callers of claimBySignals, but claimDeferredLink has to tell them
   * apart: recording an attempt that never reached the server would spend an
   * install's one chance at attribution on a dropped connection.
   */
  private async attemptSignals(
    options: ClaimBySignalsOptions,
  ): Promise<{ link: DeferredLink | null; settled: boolean }> {
    try {
      const { width, height } = Dimensions.get('screen');
      const resolvedTimezone = override(options.timezone) || Intl.DateTimeFormat().resolvedOptions().timeZone;
      // Matched against the landing page's `navigator.language`, a full BCP-47 tag
      // such as "ko-KR". Defaulting to a bare "en" meant the language signal
      // almost never scored. Intl reports the device locale with its region on
      // any runtime with Intl support (Hermes has it enabled by default).
      const resolvedLanguage =
        override(options.language) ||
        (typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
          ? Intl.DateTimeFormat().resolvedOptions().locale
          : undefined) ||
        'en';

      const appspaceId = blankToUndefined(options.appspaceId);
      const link = await this.client.post<DeferredLink>('/v1/api/deferred/claim-by-signals', {
        ...(appspaceId ? { appspace_id: appspaceId } : {}),
        timezone: resolvedTimezone,
        language: resolvedLanguage,
        screen_width: override(options.screenWidth) || width,
        screen_height: override(options.screenHeight) || height,
        // Separates devices reporting identical dp dimensions.
        device_pixel_ratio: override(options.devicePixelRatio) || PixelRatio.get(),
        os_version: override(options.osVersion) || String(Platform.Version),
      });
      return { link, settled: true };
    } catch (err) {
      // A 404 is the ordinary "nothing waiting for this device" outcome. Anything
      // else is a configuration problem the integrator has to see: in particular a
      // 403 means appspaceId is not the API key's Appspace, and silently returning
      // null there turns a one-line fix into days of debugging.
      const status = (err as { statusCode?: number; status?: number })?.statusCode
        ?? (err as { status?: number })?.status;
      if (status === 404) {
        // Nothing is waiting for this device. The ordinary outcome, not a fault,
        // and a final one: asking again cannot change it.
        debugWarn('Deferred claimBySignals: no match for this device.');
        return { link: null, settled: true };
      }
      if (status === 403) {
        console.warn(
          '[Tolinku] claimBySignals failed with HTTP 403. If you pass appspaceId, check ' +
          'that it is the Appspace ID of your API key (copy it from the dashboard under ' +
          'Settings), not your subdomain or slug, or leave it out: the key is enough. ' +
          (err as Error).message,
        );
        return { link: null, settled: false };
      }
      debugWarn(`Deferred claimBySignals failed: ${(err as Error).message}`);
      return { link: null, settled: false };
    }
  }
}

/** An Appspace ID the caller actually supplied: blank counts as not given. */
function blankToUndefined(value: string | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * An override the caller actually supplied.
 *
 * A blank string and a non-positive number are what an unset configuration value
 * and a failed lookup look like. Taking one literally would replace a good value
 * the device reported with one the matcher cannot use, and a signal that is
 * present and disagrees counts against the match where an absent one is simply
 * skipped. So a blank override is worse than no override, which is the opposite
 * of what the caller intends by passing it.
 */
function override(value: string | undefined): string | undefined;
function override(value: number | undefined): number | undefined;
function override(value: string | number | undefined): string | number | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : undefined;
  }
  return undefined;
}
