<p align="center">
  <a href="https://tolinku.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://tolinku.com/wp-content/themes/tolinku/assets/images/logo/tolinku-white.svg">
      <img src="https://tolinku.com/wp-content/themes/tolinku/assets/images/logo/tolinku-black.svg" alt="Tolinku" height="44">
    </picture>
  </a>
</p>

# @tolinku/react-native-sdk

[![npm version](https://img.shields.io/npm/v/@tolinku/react-native-sdk.svg)](https://www.npmjs.com/package/@tolinku/react-native-sdk)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

The official [Tolinku](https://tolinku.com) SDK for **React Native**. Add deep linking, analytics, referral tracking, deferred deep links, and in-app messages to your React Native app. Works with both React Native CLI and Expo projects.

## What is Tolinku?

[Tolinku](https://tolinku.com) is a deep linking platform for mobile and web apps. It handles Universal Links (iOS), App Links (Android), deferred deep linking, referral programs, analytics, and smart banners. Tolinku provides a complete toolkit for user acquisition, attribution, and engagement across platforms.

Get your API key at [tolinku.com](https://tolinku.com) and check out the [documentation](https://tolinku.com/docs) to get started.

## Installation

```bash
npm install @tolinku/react-native-sdk @react-native-async-storage/async-storage
```

Or with yarn:

```bash
yarn add @tolinku/react-native-sdk @react-native-async-storage/async-storage
```

`@react-native-async-storage/async-storage` is a required peer dependency used for message impression tracking and dismissal state.

### Expo

This SDK is compatible with [Expo](https://expo.dev). Everything but Tolinku Stamp's Paste button is JavaScript; that button needs a development or production build, and simply doesn't render in Expo Go.

```bash
npx expo install @tolinku/react-native-sdk @react-native-async-storage/async-storage
```

Most features (analytics, referrals, in-app messages) work in Expo Go. However, deep linking (Universal Links and App Links) requires a [development build](https://docs.expo.dev/develop/development-builds/introduction/) or production build, since Expo Go cannot register custom domain associations. Use `npx expo run:ios` or `eas build --profile development` to create a dev build for testing deep links.

### React Native CLI

For bare React Native projects, install the packages above and run pod install for iOS:

```bash
cd ios && pod install
```

## Quick Start

```typescript
import { Tolinku } from '@tolinku/react-native-sdk';

// Initialize the SDK (typically at app startup). The key is all it needs,
// deferred deep links included: no Appspace ID.
Tolinku.init({ apiKey: 'tolk_pub_your_api_key' });

// Identify a user
Tolinku.setUserId('user_123');

// Track a custom event
await Tolinku.track('purchase', { plan: 'growth' });
```

In debug builds (`__DEV__`) the SDK logs one line saying whether the key works,
for example `Tolinku ready: Appspace "Pantry" (publishable key)`, or what is
wrong with it. To get it, the SDK checks in with Tolinku once after `init`: on
every launch in a debug build, and once per app version in a release build,
where it logs nothing. It never blocks startup and is never billed. Turn it off
with `sendHello: false`.

## Set it up with your AI tool

Tolinku has an MCP server, so Claude, ChatGPT, Cursor or VS Code can add this SDK to your app for you, with your Appspace's values filled in, and then check the setup end to end.

1. Add `https://app.tolinku.com/mcp` to your AI tool and sign in to Tolinku. In Claude Code:

   ```bash
   claude mcp add --transport http tolinku https://app.tolinku.com/mcp
   ```

2. Ask it to "add the Tolinku SDK to this project", or use the `add_sdk` prompt (`/mcp__tolinku__add_sdk` in Claude Code) with `platform: react-native`.

It can also debug a link that opens the browser instead of the app, create routes, and read your analytics. Changes are previewed before anything is saved. See [Connect your AI tool](https://tolinku.com/docs/ai-tools/connect/) for every client.

## Features

### Analytics

Track custom events with automatic batching. Events are queued and sent in batches of 10, or every 5 seconds.

```typescript
await Tolinku.track('signup_completed', { source: 'landing_page' });

// Flush queued events immediately
await Tolinku.flush();
```

### Referrals

Create and manage referral programs with leaderboards and reward tracking.

```typescript
// Create a referral
const { referral_code, referral_url } = await Tolinku.referrals.create({
  userId: 'user_123',
  userName: 'Alice',
});

// Look up a referral
const info = await Tolinku.referrals.get(referral_code);

// Complete a referral
await Tolinku.referrals.complete({
  code: referral_code,
  referredUserId: 'user_456',
  referredUserName: 'Bob',
});

// Update milestone
await Tolinku.referrals.milestone({
  code: referral_code,
  milestone: 'first_purchase',
});

// Claim reward
await Tolinku.referrals.claimReward(referral_code);

// Fetch leaderboard
const { leaderboard } = await Tolinku.referrals.leaderboard(10);
```

### Ecommerce

Track purchases, cart activity, and product events with built-in revenue analytics. Available on paid plans.

```typescript
Tolinku.setUserId('user_123');

// Track a product view
await Tolinku.ecommerce.viewItem({
  items: [{ item_id: 'sku_1', item_name: 'T-Shirt', price: 24.99 }]
});

// Track a purchase
await Tolinku.ecommerce.purchase({
  transaction_id: 'order_456',
  revenue: 49.99,
  currency: 'USD',
  items: [{ item_id: 'sku_1', item_name: 'T-Shirt', price: 24.99, quantity: 2 }]
});

// Flush ecommerce events
await Tolinku.ecommerce.flush();
```

The SDK supports 13 event types covering the full shopping journey. Cart IDs are managed automatically via `AsyncStorage` and cleared after purchase. Events auto-flush when the app enters the background.

### Resolving a Link

Short links open your app but arrive as an opaque code, `/s7k2p9q/4821`.
Nothing in that URL says which route it is, and nothing on the device can work
it out, so an app parsing the path itself does nothing and the link appears to
fail with no error and no screen.

`resolve` asks Tolinku, which answers with the route, the token and the
canonical path. A readable URL comes back unchanged, so you can resolve
everything rather than guessing which kind you have. It never throws: a link it
cannot resolve is one to fall back to your own handling for.

```js
import { Tolinku } from '@tolinku/react-native-sdk';

const link = await Tolinku.links.resolve(url);
if (link) {
  // link.deep_link_path -> "/order/4821/receipt"
  // link.token          -> "4821"
  // link.route.prefix   -> "order/{token}/receipt"
  route(link.deep_link_path);
}
```

### Deferred Deep Links

Recover deep link context for users who installed your app after clicking a link. Deferred deep linking lets you route users to specific content even when the app was not installed at the time of the click.

```typescript
// Claim by referrer token (from Play Store referrer or clipboard)
const link = await Tolinku.deferred.claimByToken('abc123');
if (link) {
  console.log(link.deep_link_path); // e.g. "/merchant/xyz"
}

// Claim by device signal matching. Timezone, language, screen size, pixel ratio and
// OS version are detected for you.
const link = await Tolinku.deferred.claimBySignals();
```

On Android the Play Install Referrer is the deterministic mechanism: a Tolinku
link attaches a token to the store URL, Play keeps it through the install, and
this SDK reads it back on first launch. It names the exact click, survives for
days, and does not depend on the network the device was on. Device signals are
the fallback, and the only option on iOS, where no equivalent exists.

Prefer `claimDeferredLink()` over choosing a mechanism yourself:

```ts
// Referrer first, device signals as the fallback.
const link = await Tolinku.deferred.claimDeferredLink();
if (link) routeTo(link.deep_link_path);
```

Call it once on first launch. Calling again is safe, but a claim is consumed the
first time it succeeds, so a second call returns nothing.

The Android side is bundled with this package, so there is nothing else to
install. Autolinking is per-platform, so an iOS-only app never builds it. In
Expo Go the native module is absent and Android falls back to signal matching;
a development build gets the referrer.

No Appspace ID is needed: claims are sent with your API key, and Tolinku takes
the key's Appspace. Code that still passes `appspaceId` keeps working, as long
as it is the Appspace ID of that key (not your subdomain or slug; it looks like
`64f0a1b2c3d4e5f60718`). An ID from a different Appspace is refused.

#### Tolinku Stamp: exact matching on iPhone (iOS 16 and later)

Signal matching is a best guess. With Stamp switched on for your Appspace
(Standard and up, and the trial), a tap on a store button on a Tolinku page also
copies a link with a one-time code. After the install, show Apple's Paste
button: one tap claims the install exactly, and iOS shows no "Allow Paste?" alert
because the person chose to paste. Exact when the person taps through, best
guess otherwise.

```tsx
import { Tolinku, TolinkuStampButton } from '@tolinku/react-native-sdk';

function Welcome() {
  const [showPaste, setShowPaste] = useState(false);

  const fallBack = async () => {
    const link = await Tolinku.deferred.claimDeferredLink();
    if (link) navigateTo(link.deep_link_path);
  };

  useEffect(() => {
    Tolinku.deferred.stamp.isLikelyAvailable().then((yes) => {
      setShowPaste(yes);
      if (!yes) fallBack();
    });
  }, []);

  if (!showPaste) return null;
  return (
    <View>
      <Text>Continue where you left off</Text>
      <TolinkuStampButton
        onResult={(r) => ('link' in r && r.link ? navigateTo(r.link.deep_link_path) : fallBack())}
      />
      <Button title="Skip" onPress={fallBack} />
    </View>
  );
}
```

`isLikelyAvailable()` only asks iOS whether the clipboard holds something like a
link, which doesn't notify the person; nothing reads the clipboard until they tap
Paste, and the SDK then removes its own link. A match is remembered like any
deferred claim; a miss isn't, so `claimDeferredLink()` can still match by
signals. The button is native: it needs `pod install` (bare React Native) or a
development or production build (Expo), and renders nothing on Android and in
Expo Go. Apps with their own paste handling can call
`Tolinku.deferred.stamp.claim(pastedText)`.


### In-App Messages (React Native Component)

Display server-configured in-app messages using the `<TolinkuMessages>` component. Drop it anywhere in your React Native component tree to automatically fetch and render messages as a modal overlay. Messages are created and managed from the Tolinku dashboard without shipping app updates.

```tsx
import { TolinkuMessages } from '@tolinku/react-native-sdk';

function App() {
  return (
    <>
      <MainContent />
      <TolinkuMessages
        trigger="milestone"
        triggerValue="first_purchase"
        onButtonPress={(action, messageId) => {
          console.log(`Action: ${action}, Message: ${messageId}`);
        }}
        onDismiss={(messageId) => {
          console.log(`Dismissed: ${messageId}`);
        }}
      />
    </>
  );
}
```

The component automatically filters dismissed and suppressed messages, and shows the highest-priority match. It respects `dismiss_days`, `max_impressions`, and `min_interval_hours` settings from the server.

**Props:**

| Prop | Type | Description |
|------|------|-------------|
| `trigger` | `string?` | Filter messages by trigger type |
| `triggerValue` | `string?` | Match a specific trigger value |
| `onButtonPress` | `(action, messageId) => void` | Called when a message button is pressed, including a deep link into your own app such as `myapp://order/4821`. Schemes that can run code (`javascript:`, `data:`, `file:` and the like) are blocked before this runs |
| `onDismiss` | `(messageId) => void` | Called when a message is dismissed |

## Configuration Options

```typescript
Tolinku.init({
  apiKey: 'tolk_pub_your_api_key',      // Required. Your Tolinku publishable API key.
  baseUrl: 'https://api.tolinku.com',  // Optional. API base URL.
  debug: false,                         // Optional. Enable debug logging.
  timeout: 30000,                       // Optional. Request timeout in ms.
  sendHello: true,                      // Optional. Check in once after init; set false to turn it off.
});

// Set user identity at any time
Tolinku.setUserId('user_123');

// Shut down the SDK
await Tolinku.destroy();
```

## API Reference

### `Tolinku`

| Method | Description |
|--------|-------------|
| `init(config)` | Initialize the SDK (static) |
| `isConfigured()` | Check if the SDK is initialized (static) |
| `setUserId(userId)` | Set or clear the current user ID (static) |
| `getUserId()` | Get the current user ID (static) |
| `track(eventType, properties?)` | Track a custom event (static) |
| `flush()` | Flush queued analytics events (static) |
| `destroy()` | Shut down the SDK and release resources (static) |

### `Tolinku.referrals`

| Method | Description |
|--------|-------------|
| `create(options)` | Create a new referral |
| `get(code)` | Get referral details by code |
| `complete(options)` | Mark a referral as converted |
| `milestone(options)` | Update a referral milestone |
| `claimReward(code)` | Claim a referral reward |
| `leaderboard(limit?)` | Fetch the referral leaderboard |

### `Tolinku.ecommerce`

| Method | Description |
|--------|-------------|
| `viewItem(params)` | Track a product view |
| `addToCart(params)` | Track item added to cart |
| `removeFromCart(params)` | Track item removed from cart |
| `addToWishlist(params)` | Track item added to wishlist |
| `viewCart()` | Track cart view |
| `addPaymentInfo()` | Track payment info entered |
| `beginCheckout(params?)` | Track checkout started |
| `purchase(params)` | Track a purchase |
| `refund(params)` | Track a refund |
| `search(params)` | Track a product search |
| `share(params)` | Track a product share |
| `rate(params)` | Track a product rating |
| `spendCredits(params)` | Track loyalty credits spent |
| `flush()` | Send all queued ecommerce events |

### `Tolinku.deferred`

| Method | Description |
|--------|-------------|
| `claimDeferredLink(options?)` | Claim the link that led to this install: Play referrer first, device signals as the fallback |
| `claimByToken(token, appspaceId?)` | Claim a deferred link by token |
| `claimBySignals(options?)` | Claim a deferred link by device signals |
| `stamp.isLikelyAvailable()` | Whether to show the Stamp Paste button (iOS 16+), without reading the clipboard |
| `stamp.claim(pasted, options?)` | Claim the install by a pasted Stamp link |

### `<TolinkuMessages>`

| Prop | Description |
|------|-------------|
| `trigger` | Filter messages by trigger type |
| `triggerValue` | Match a specific trigger value |
| `onButtonPress` | Callback for button presses, including your own app's deep link scheme |
| `onDismiss` | Callback for message dismissal |

## Privacy

This package ships no `PrivacyInfo.xcprivacy`, and that is the correct answer
rather than a gap. It has no native iOS code: `android/` holds a small Java
module for the Play Install Referrer, and everything on iOS runs in JavaScript
over `fetch`. A privacy manifest is read out of a bundle, an iOS package has no
bundle unless it compiles something, and Apple requires a manifest of an SDK
that calls a required-reason API. This package calls none.

What could apply reaches you through a dependency that declares it itself.
`@react-native-async-storage/async-storage`, which we use for in-app message
dismissal state, impressions and last-shown timestamps, ships a manifest
declaring `NSPrivacyAccessedAPICategoryFileTimestamp` with reason `C617.1`,
checked against 3.1.1. Our peer range allows versions older than the manifest
requirement, so if you are pinned below 1.21 check your own copy rather than
taking this on trust. We add nothing to it either way.

If you are auditing us, the equivalent for our other packages is
`Sources/TolinkuSDK/PrivacyInfo.xcprivacy` in
[ios-sdk](https://github.com/tolinku/ios-sdk) and
`ios/tolinku/Sources/tolinku/PrivacyInfo.xcprivacy` in
[flutter-sdk](https://github.com/tolinku/flutter-sdk). Both declare
`NSPrivacyTracking` false.

### Tracking

The SDK never reads the advertising identifier, never calls App Tracking
Transparency, and never joins a person's activity to data from another
company's apps or sites. Deferred matching compares coarse device signals
inside Tolinku and discards them. You do not need an ATT prompt on our account.

### What the SDK sends, and which of your calls cause it

Apple's privacy label and Google's Data Safety form both ask you to describe
your dependencies. This is the table to fill them from. It covers the whole
surface, which is almost certainly more than your integration uses. The only
request the SDK makes by itself is the check-in after `init` (the SDK's name
and version and your API key, plus the IP address and User-Agent every request
carries; nothing else about the person or the device), which `sendHello: false`
turns off. Without expo-application or react-native-device-info installed, a
release build checks in once per install and SDK update rather than once per
app update. `Tolinku.links.resolve` makes no analytics call,
and `trackLinkOpen` is something you invoke.

| Apple's category | Triggered by | What is sent |
|---|---|---|
| Other Data Types | `<TolinkuStampButton>`, `Tolinku.deferred.stamp.claim` | Only after the person taps Paste: the one-time code from a Tolinku link they copied. Used once to find their click, then discarded. Not linked to an identity. |
| Other Data Types | `Tolinku.deferred.claimBySignals` | IANA timezone, BCP-47 language with region, screen size, pixel ratio, OS version. Compared against the signals recorded at click time, then discarded. Not linked to an identity. |
| Product Interaction | `trackLinkOpen`, `track`, and the ecommerce interaction events (`viewItem`, `addToCart`, `removeFromCart`, `viewCart`, `addToWishlist`, `share`, `rate`) | The event name and whatever properties you attach |
| Search History | `Tolinku.ecommerce.search` | The `search_term` you pass |
| Purchase History | `purchase`, `refund`, `beginCheckout` | Transaction id, revenue, currency, line items |
| User ID | `Tolinku.setUserId`, and the referral calls | Your own identifier for the person. The SDK never derives one |
| Name | The optional `userName` on the referral calls | A display name for a referral leaderboard. Omit it and nothing in this category is sent |

Everything above except Other Data Types is linked to identity once you call
`Tolinku.setUserId`, because the SDK then attaches `user_id` to every event. If
you never call it, those flows carry no identifier from us.

On Android, the Play Install Referrer is read through
`com.android.installreferrer`, which needs no permission. Our
`AndroidManifest.xml` declares none.

If you integrate only link resolution, none of the six apply to you.

## Documentation

Full documentation is available at [tolinku.com/docs](https://tolinku.com/docs).

## Community

- [GitHub](https://github.com/tolinku)
- [X (Twitter)](https://x.com/trytolinku)
- [Facebook](https://facebook.com/trytolinku)
- [Instagram](https://www.instagram.com/trytolinku/)

## License

MIT
