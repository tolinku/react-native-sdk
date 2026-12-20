/**
 * Tolinku Stamp on React Native: the code is found only in our own links, the
 * claim is made with the key and remembered only on a match, and the clipboard
 * is cleared by its change count, never by reading it.
 */
const nativeStamp = {
  isLikelyAvailable: jest.fn(async () => true),
  changeCount: jest.fn(async () => 7),
  clearIfUnchanged: jest.fn(async () => true),
};
const platform = { OS: 'ios' as string };
jest.mock('react-native', () => ({
  Platform: platform,
  NativeModules: { TolinkuStamp: nativeStamp },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  PixelRatio: { get: () => 3 },
}));

import { Stamp, stampCodeIn } from '../src/stamp';
import { TolinkuError } from '../src/client';

const LINK = { deep_link_path: '/recipe/8812', appspace_id: 'as_1' };

function setup(opts: { attempted?: boolean } = {}) {
  const post = jest.fn(async (..._args: unknown[]) => LINK as unknown);
  const state = { attempted: opts.attempted ?? false, remembered: 0 };
  const record = {
    get remembered(): number { return state.remembered; },
    alreadyAttempted: jest.fn(async (): Promise<boolean> => state.attempted),
    rememberAttempt: jest.fn(async (): Promise<void> => { state.remembered += 1; }),
  };
  const stamp = new Stamp({ post } as never, record);
  return { stamp, post, record };
}

beforeEach(() => {
  platform.OS = 'ios';
  jest.clearAllMocks();
});

describe('stampCodeIn', () => {
  it('finds the code in a copied page or banner link', () => {
    expect(stampCodeIn('https://go.pantry.app/recipe/8812?tolk_s=clicktoken123456')).toBe('clicktoken123456');
    expect(stampCodeIn('  https://go.pantry.app/install?a=1&tolk_s=bannercodebannercode22\n')).toBe('bannercodebannercode22');
  });

  it('refuses anything that is not one of our links', () => {
    expect(stampCodeIn('clicktoken123456')).toBeNull();
    expect(stampCodeIn('https://example.com/page')).toBeNull();
    expect(stampCodeIn('https://go.pantry.app/r?tolk_s=short')).toBeNull();
    expect(stampCodeIn('javascript:alert(1)//?tolk_s=clicktoken123456')).toBeNull();
    expect(stampCodeIn('Remember to buy milk')).toBeNull();
    expect(stampCodeIn('https://go.pantry.app/r?tolk_s=%E0%A4%A')).toBeNull();
  });
});

describe('claiming', () => {
  it('posts the code with the key (no Appspace ID needed) and remembers a match', async () => {
    const { stamp, post, record } = setup();
    const link = await stamp.claim('https://go.pantry.app/recipe/8812?tolk_s=clicktoken123456');
    expect(link).toEqual(LINK);
    expect(post).toHaveBeenCalledWith('/v1/api/deferred/claim-by-stamp', { code: 'clicktoken123456', platform: 'ios' });
    expect(record.remembered).toBe(1);
  });

  it('sends a given Appspace ID, and leaves a blank one out', async () => {
    const { stamp, post } = setup();
    await stamp.claimCode('clicktoken123456', 'as_1');
    expect(post).toHaveBeenLastCalledWith('/v1/api/deferred/claim-by-stamp', { code: 'clicktoken123456', platform: 'ios', appspace_id: 'as_1' });
    await stamp.claimCode('clicktoken123456', '  ');
    expect(post).toHaveBeenLastCalledWith('/v1/api/deferred/claim-by-stamp', { code: 'clicktoken123456', platform: 'ios' });
  });

  it('a miss (404) is null and not remembered, so the signal claim can still run', async () => {
    const { stamp, post, record } = setup();
    post.mockRejectedValueOnce(new TolinkuError('No matching deferred link found', 404));
    expect(await stamp.claimCode('clicktoken123456')).toBeNull();
    expect(record.remembered).toBe(0);
  });

  it('other failures throw and are not remembered', async () => {
    const { stamp, post, record } = setup();
    post.mockRejectedValueOnce(new TolinkuError('Forbidden', 403));
    await expect(stamp.claimCode('clicktoken123456')).rejects.toThrow('Forbidden');
    expect(record.remembered).toBe(0);
  });

  it('a paste with no code of ours sends nothing', async () => {
    const { stamp, post } = setup();
    expect(await stamp.claim('Remember to buy milk')).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });
});

describe('the clipboard', () => {
  it('is cleared by its change count taken before the claim, never read', async () => {
    const { stamp } = setup();
    await stamp.claim('https://go.pantry.app/recipe/8812?tolk_s=clicktoken123456');
    expect(nativeStamp.changeCount).toHaveBeenCalledTimes(1);
    expect(nativeStamp.clearIfUnchanged).toHaveBeenCalledWith(7);
  });

  it('is left alone when asked to', async () => {
    const { stamp } = setup();
    await stamp.claim('https://go.pantry.app/recipe/8812?tolk_s=clicktoken123456', { clearClipboard: false });
    expect(nativeStamp.clearIfUnchanged).not.toHaveBeenCalled();
  });
});

describe('isLikelyAvailable', () => {
  it('asks the native side on iOS', async () => {
    const { stamp } = setup();
    expect(await stamp.isLikelyAvailable()).toBe(true);
  });

  it('is false once a deferred claim was made', async () => {
    const { stamp } = setup({ attempted: true });
    expect(await stamp.isLikelyAvailable()).toBe(false);
    expect(nativeStamp.isLikelyAvailable).not.toHaveBeenCalled();
  });

  it('is false on Android, and never throws', async () => {
    platform.OS = 'android';
    const { stamp } = setup();
    expect(await stamp.isLikelyAvailable()).toBe(false);
    platform.OS = 'ios';
    nativeStamp.isLikelyAvailable.mockRejectedValueOnce(new Error('boom'));
    expect(await stamp.isLikelyAvailable()).toBe(false);
  });
});
