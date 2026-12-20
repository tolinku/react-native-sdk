import React, { useCallback, useRef } from 'react';
import { Platform, UIManager, requireNativeComponent } from 'react-native';
import type { NativeSyntheticEvent, StyleProp, ViewStyle } from 'react-native';
import type { DeferredLink } from './types';
import { Tolinku } from './Tolinku';

/** What tapping the button came to: the link, nothing to claim (null), or an error. */
export type StampResult = { link: DeferredLink | null } | { error: Error };

export interface TolinkuStampButtonProps {
  /** Called once per tap with the outcome. On `{ link: null }` or an error, fall back to `claimDeferredLink()`. */
  onResult: (result: StampResult) => void;
  /** Optional: the publishable key already says which Appspace this is. */
  appspaceId?: string;
  /** Size and position. Apple draws the button inside it; about 44 high and 140 wide fits the label. */
  style?: StyleProp<ViewStyle>;
}

const NATIVE_NAME = 'TolinkuStampButton';

type NativeProps = {
  style?: StyleProp<ViewStyle>;
  onPaste?: (e: NativeSyntheticEvent<{ text?: string }>) => void;
};

let nativeComponent: React.ComponentType<NativeProps> | null | undefined;

/** The native view, looked up once, and only where it was built in (an iOS build with this package's pod). */
function nativeButton(): React.ComponentType<NativeProps> | null {
  if (nativeComponent !== undefined) return nativeComponent;
  nativeComponent = null;
  if (Platform.OS !== 'ios') return null;
  try {
    const known =
      typeof UIManager.hasViewManagerConfig === 'function'
        ? UIManager.hasViewManagerConfig(NATIVE_NAME)
        : !!(UIManager as unknown as { getViewManagerConfig?: (n: string) => unknown }).getViewManagerConfig?.(NATIVE_NAME);
    if (known) nativeComponent = requireNativeComponent<NativeProps>(NATIVE_NAME);
  } catch {
    nativeComponent = null;
  }
  return nativeComponent;
}

/**
 * Apple's Paste button, wired to Tolinku Stamp (iOS 16 and later).
 *
 * Show it in onboarding when `Tolinku.deferred.stamp.isLikelyAvailable()` is
 * true, with your own words around it ("Continue where you left off"). Apple
 * draws the button and sets its label. Tapping it never shows the "Allow
 * Paste?" alert, and claims the install exactly by the code the person copied
 * on a Tolinku page. Renders nothing on Android, on iOS 15, and where the native
 * part isn't built in (Expo Go), so it is safe to put anywhere.
 */
export function TolinkuStampButton({ onResult, appspaceId, style }: TolinkuStampButtonProps): React.ReactElement | null {
  const busy = useRef(false);
  const onPaste = useCallback(
    async (e: NativeSyntheticEvent<{ text?: string }>) => {
      if (busy.current) return;
      busy.current = true;
      try {
        const text = e?.nativeEvent?.text;
        if (!text) {
          onResult({ link: null });
          return;
        }
        const link = await Tolinku.deferred.stamp.claim(text, { appspaceId });
        onResult({ link });
      } catch (err) {
        onResult({ error: err instanceof Error ? err : new Error(String(err)) });
      } finally {
        busy.current = false;
      }
    },
    [onResult, appspaceId],
  );

  const Native = nativeButton();
  if (!Native) return null;
  return <Native style={[{ minHeight: 44, minWidth: 140 }, style]} onPaste={onPaste} />;
}
