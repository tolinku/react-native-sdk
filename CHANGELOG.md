# Changelog

## 0.9.0

### Added

- Tolinku Stamp, exact deferred deep linking on iPhone (iOS 16 and later).
  When someone taps a store button on a Tolinku page with Stamp on, the tap
  copies a link with a one-time code. After the install, show
  `<TolinkuStampButton onResult={...} />`: it is Apple's Paste button, so
  tapping it shows no "Allow Paste?" alert, and it claims the install exactly
  by the code. `Tolinku.deferred.stamp.isLikelyAvailable()` says whether to
  show it, without reading the clipboard, and `Tolinku.deferred.stamp.claim()`
  does the claim for apps with their own paste handling. A match is remembered
  like any deferred claim; a miss is not, so `claimDeferredLink()` can still
  fall back to device signals. The button is the package's first iOS native
  code (`ios/`, linked by `pod install` or an Expo development build); it
  renders nothing on Android and in Expo Go. Needs the Stamp switch on in the
  Appspace's settings (Standard and up, and the trial).
- The SDK checks in with Tolinku once `init` (or `configure`) succeeds, and in
  a debug build (`__DEV__`) logs one line saying whether the key works:
  `Tolinku ready: Appspace "Pantry" (publishable key)`, the server's reason
  when the key is wrong, or that the host could not be reached. A release build
  sends it once per app version and logs nothing. One attempt with a 10 second
  limit; it never blocks startup, never throws, and is never billed. Turn it
  off with `sendHello: false`.

  The app version is read from expo-application or react-native-device-info
  when either is installed. Without them the check-in goes once per install and
  once per SDK update.

### Changed

- `appspaceId` is optional on `claimDeferredLink`, `claimBySignals` and
  `claimByToken`. Deferred claims now send your API key, and the server takes
  the key's Appspace, so a missing or mistyped Appspace ID no longer fails
  claims silently. Code that passes it keeps working when it is the key's
  Appspace; an ID from another Appspace is refused with a 403. A blank
  `appspaceId` is treated as not given, where it used to throw.

## 0.8.3

### Fixed

- `<TolinkuMessages triggerValue="...">` sends the name to the server as
  `trigger_value`, and keeps messages of the trigger that name no event or
  milestone, the same as the server does. It used to filter only on the device
  and drop those messages, so a message set to show on any event never showed
  when a name was given.
- The close mark is visible on any message. It was dark text at 60% on a faint
  disc, which vanished on a dark message; it is now a white X on a dark disc.
  It looks the same size, and answers taps across 44 by 44.
- Resolving an email link no longer stops at an email platform's own JSON
  error. A reply counts as Tolinku's only when it carries the `X-Tolinku: 1`
  header (or, from a server that doesn't send it yet, when it comes from
  Tolinku's own domain), so a platform that answers with `{ "error": ... }`
  still gets its link unwrapped by the API. The comments now say what the
  server does: it unwraps an email link once and the email platform counts the
  click; Tolinku records no click of its own.

## 0.8.2

### Changed

- Links.resolve unwraps links from emails (SendGrid, Amazon SES, Braze,
  Klaviyo, Iterable, Salesforce Marketing Cloud, Customer.io). It asks the
  link's own host once, with a short time limit, and asks the Tolinku API only
  when that host isn't Tolinku.

## 0.8.1

### Added

- `DeferredLink.url`, the absolute URL for a claimed link.

- `autoTrackLinkOpens` on `init`, which reports incoming links without you
  wiring `trackLinkOpen` by hand.

  It covers both ways a link arrives, the cold start and the listener, which is
  the pair that is easy to get half right: instrumenting only the listener works
  in every test done by hand with the app already open, and misses the more
  common case.

  Off by default, and it stays that way. A reported open is billed as a click,
  so turning it on is a decision your app makes rather than one an upgrade makes
  for you. It does not cover the open after a deferred install, because only
  your app knows it just claimed a link.

### Fixed

- A deferred open was dropped when an ordinary open for the same link had just
  been reported.

  The dedupe that keeps one tap from being counted twice was keyed on the URL
  alone. Somebody who taps a link, has no app, installs, then taps the link
  again delivers the ordinary open first and the deferred one from the claim a
  moment later, so the report that completes the install funnel was swallowed by
  the one before it, in exactly the case the funnel's last stage exists to show.
  The flag is part of the key now: the two are different events on the server
  and only the app can tell them apart.

- The deferred open documented in 0.8.0 could never actually be reported.

  0.8.0 added the flag, and the only documented way to use it passed
  `deepLinkPath`, a path. Every SDK drops anything without an http or https
  scheme before it reaches the network, and the call never throws, so it failed
  in silence on every platform. The server could not have accepted a path
  either: the host is how it finds your Appspace and the only thing proving the
  link is yours, and your device has no way to know it.

  A claim now answers with `url` as well as `deep_link_path`, built from your
  Appspace's own host. Report that. The scheme check is unchanged, because it is
  the ownership check and not a validation nicety.

  Older servers do not send the field, so it is optional.

## 0.8.0

### Added

- `trackLinkOpen` now takes an optional flag saying whether the open followed a
  deferred install.

  Until now every reported open looked the same to the server, so it could only
  record one thing: an open by somebody who already had the app, where the
  operating system handed the link straight over and no browser was involved.
  That population can never convert to an install, which is why it is kept out
  of the install funnel.

  The other end of the same journey had no way to be reported at all. An app
  that has just claimed a deferred link and then taken the person to what the
  link pointed at is the final stage of the install funnel, the one that shows
  deep linking worked end to end rather than only that an install was
  attributed. The dashboard has always counted that stage and nothing could
  ever produce it.

  Only your app knows which of the two it is, so your app says. Call it with
  the flag set after you have routed somebody using a link you claimed on first
  run, and leave it alone everywhere else.

- Nothing changes if you do nothing. The flag defaults to off, the request body
  is unchanged when it is off, and the server still records an ordinary app
  open for anything that does not say otherwise.

## 0.7.1

### Added

- A Privacy section in the README, covering what the SDK sends and why this
  package ships no `PrivacyInfo.xcprivacy`.

  An audit of the five SDKs found the native iOS package shipping no privacy
  manifest while the Flutter plugin shipped one, and both have been fixed in
  their own 0.7.1. This package is the one where the honest answer is that it
  does not need a manifest, and that answer was nowhere written down, so
  anybody checking had to work out from the file tree that there is no native
  iOS code here to declare.

  Nothing in the package changed. The README now says what Apple requires of a
  JavaScript-only package, which is nothing, which of our dependencies declare
  the required-reason APIs on their own behalf, and maps each of the six
  categories Apple's privacy label asks about to the call that causes it, so
  you can fill in your own label without reading our source.

## 0.7.0

### Fixed

- A request that timed out was not recognised as a timeout.

  The retry logic tested `err instanceof DOMException` to spot an abort. React
  Native has no DOM, and whether `DOMException` exists as a global depends on
  the engine and on which `AbortController` implementation is in play. The
  check compiled only because React Native's older type definitions pulled DOM
  globals in behind our backs, and on any engine without that global a timed
  out request fell through to the generic network branch instead of raising the
  timeout error this SDK documents.

  The abort is now identified by the error's `name`, which every
  implementation agrees on, including the browser's.

- `crypto` is read from `globalThis` rather than named as a bare global, so
  generating a cart ID type checks on React Native 0.88, whose definitions no
  longer declare it. The runtime guard was already there; only the way it is
  written changed.

### Changed

- The bundled Android module is now written for Android Gradle plugin 9 as well
  as 8. `compileSdkVersion`, `minSdkVersion`, `targetSdkVersion` and
  `lintOptions` were all removed in AGP 9; the property forms used instead have
  existed since AGP 7.0, which is below the AGP 7.4 that this package's React
  Native 0.72 floor ships with. Host apps on either AGP build it unchanged.

  Where the host app does not set them, the compile and target SDK fallbacks
  are now 36 rather than 34, which is what Google Play has required since
  31 August 2026. Java source and target compatibility move from 8 to 11.

  `ReactPackage.createNativeModules` is deprecated from React Native 0.88 in
  favour of `BaseReactPackage`, which arrived in 0.74. Adopting it would drop
  support for 0.72 and 0.73 to silence a warning, so it is left as it is and
  the reason is recorded in the source.

- Dev tooling: jest 29 to 30, TypeScript 5.4 to 6.0, tsup 8 to 9, and the test
  matrix now runs React 19 and React Native 0.88. The declared peer range is
  unchanged, so nothing is dropped. Two transitive dev dependencies are pinned
  past published advisories that jest has not yet picked up itself.

## 0.6.1

### Fixed

In-app messages now render what the builder shows. Everything below was
something an author could do in the dashboard, see in the preview, publish, and
have end users receive as nothing at all or as something else.

- **Sections rendered empty.** Puck stores a section's children under
  `zones["<id>:content"]`, and this SDK read `props.children`, which Puck never
  writes. Every section was an empty box and everything inside it was lost.
- **A deep link in a call to action did nothing.** Button URLs were checked
  against an http/https allowlist, so `myapp://order/4821`, the most natural
  CTA in an in-app message on a deep linking platform, was refused before the
  host app's own handler was called. The check is now the denylist the platform
  itself uses, so any scheme but the ones that can run code will open.
- **An authored zero was thrown away.** `borderRadius: 0`, `padding: 0` and the
  rest were replaced by the default, and every stock template ships
  `borderRadius: 0` on its images, so their corners were rounded anyway.
- **Image sizes were read wrongly.** The width and height fields are free text
  whose own labels offer "auto", "200" and "200px". Height was not applied at
  all here, and a width of "auto" became the invalid "autopx".
- **Button styles were ignored.** Outline and soft buttons rendered as solid
  blocks. Since the text colour is labelled "filled only", authors leave it
  white, so those arrived as white on light: an invisible call to action. Emoji
  was dropped, a button that was not full width stretched anyway, and an action
  of "close" navigated instead of dismissing.
- **Markdown links were shown as brackets and a raw URL**, though the field
  label promises them and the preview drew them.
- **The message surface was ignored.** Background colour, gradient, image,
  padding, width and vertical alignment were all authored and none applied, so
  a message designed on a gradient arrived as a plain white card.
- **AppIcon, StoreButtons and DeepLinkButton rendered nothing.** They describe
  the app rather than the message, and the API now sends that context with the
  messages, so all three draw.
- **A message with only a title and body showed an empty card.** Both are now
  rendered when there is no designed content.
- Spacing matches the other renderers, so a message is the height it was
  designed to be.
- **On React Native itself: every URL check said no.** This package read
  `new URL(x).protocol`. React Native installs its own URL over the global one,
  and for most of the versions supported here its getters are stubs that throw
  (`protocol`, `hostname`, `host` and `origin` are all "is not implemented" in
  0.73 and gained real bodies only much later). Every call sat inside a try, so
  the throw read as "unparseable" and the answer was always no.

  On a device that meant no image in any message, every button inert, every
  markdown link shown as brackets and a raw URL, and the app icon permanently a
  placeholder. It also reached beyond messages: `Links.resolve` read `origin`
  outside its try, so short link resolution threw despite being documented never
  to throw, and `trackLinkOpen` did the same in a call the docs show being made
  without awaiting it. Both have been failing this way since 0.6.0 for anyone on
  an older React Native.

  Schemes are parsed here now rather than asked of the platform, and the tests
  run against the URL React Native actually ships, since running them on Node's
  is what let this pass unnoticed.
- A section whose zone names itself recursed until the app was killed, with no
  error and nothing on screen. Nesting is capped, a malformed component is
  skipped rather than allowed to throw mid render, and a colour React Native
  cannot parse falls back instead of taking the element with it.

### Added

- `MessageAppContext`, the app a message belongs to, as returned alongside
  `/v1/api/messages`.
- `MessageContent.zones`, which was missing from the type entirely.


### Fixed

- An image in an in-app message vanished when its height was set in the
  dashboard.

  The builder's width and height are free text, and the field itself offers
  "auto", "200" and "200px" as examples. React Native takes a number or a
  percentage and nothing else: it lays out a view given anything else at zero,
  which for an image means it renders and cannot be seen, with the text and
  buttons around it looking perfectly fine. Width was already read this way;
  height was cast straight to a number, so typing a height into the field, the
  one thing the field is for, lost the image.

  Both are now read the same way and always resolve to something React Native
  can lay out. A height of "auto" falls back to 200, because an image that has
  not been measured cannot be sized from nothing, and the fallback at least
  renders.

## 0.6.0

### Added

- `Tolinku.links.resolve(url)` turns a link the operating system handed the app
  into the route and token it means.

  An app receives the URL that was tapped, exactly as written. That is fine
  while the URL is readable: `/order/4821` says "order" and the app can route
  it. A short link is the same route written as a code, `/s7k2p9q/4821`, and
  nothing in it says "order", nor can the code be worked out on the device. An
  app parsing the path itself sees a first segment it has never heard of and
  does nothing, so the link opens the app and then appears to fail: no error, no
  screen, no clue. Short links are what the dashboard offers for sharing and
  what a QR code carries, so this is not a rare path.

  ```js
  const link = await Tolinku.links.resolve(url);
  if (link) route(link.deep_link_path); // "/order/4821/receipt"
  ```

  A readable URL comes back unchanged, so an app can resolve everything rather
  than guessing which kind it has. The question goes to the link's own host,
  which is how the platform knows the Appspace, so a link on someone else's
  domain answers nothing. Never throws: this runs during a cold start, and an
  exception there is the difference between a link that did not route and an app
  that did not start.

  Needs a platform new enough to answer for a whole path on `/v1/api/path`.

### Fixed

- Referral links shared in short form could open the app without the referral
  code reaching it. Resolve incoming links with `Tolinku.links.resolve` and the code arrives
  with the rest of the link.

## 0.5.0

### Added

- `trackLinkOpen(url)` reports a link that opened the app without the browser
  being involved. A Universal Link or App Link hands the app the URL directly,
  so Tolinku is never contacted and the tap is not counted. The taps that go
  missing are the ones from people who already have the app, so a campaign aimed
  at existing customers reads as a failure exactly when it worked.

  Call it wherever the app receives a link. Both arrivals need it: a link that
  launches the app cold arrives somewhere different from one tapped while it is
  already running, and instrumenting only the second misses the more common
  case. Wiring both is safe, since the same link inside a few seconds is
  reported once.

  Only http and https links are sent. A custom scheme means Tolinku's own
  hand-off page opened the app, and that tap was already counted when the page
  was served.

  These count and bill as clicks. An Appspace set to attribute app opens only
  when reported, or never, is answered on the first call and nothing further is
  sent for the rest of the launch.

## 0.4.1

### Fixed

- An in-app message button now has its URL checked before `onButtonPress` is
  called, not only before the SDK opens the URL itself. The URL comes from
  message content, and a handler is ordinary app code that will reasonably pass
  it to `Linking.openURL` without looking, so the check belonged before both
  paths. The Android and Flutter SDKs validate in the same place. Only `http`
  and `https` are passed on; anything else is blocked and logged in debug mode.

  If you relied on receiving a custom scheme such as `myapp://` through
  `onButtonPress`, it no longer arrives. Say so and we will add a way to allow
  your own scheme rather than leaving every scheme open.

- `isSafeUrl`, `validateBaseUrl` and `validateEventType` now have tests. They had
  none, despite guarding every image, background and button URL in a message.

## 0.4.0

### Added

- `Tolinku.configure()` initialises the SDK. The name the Android, iOS and
  Flutter SDKs use. `Tolinku.init()` does the same thing and still works; it is
  what this package shipped and breaking it would serve nobody. It is meant for
  deprecation later, once moving off it is a one-line change rather than a
  surprise.

  Teardown needed nothing here: this SDK already called it `destroy()`, which is
  now the name on all five.

### Added

- `claimDeferredLink()` recovers the link that led to an install, asking the Play
  Install Referrer first and falling back to device signal matching. Call it once
  on first launch instead of choosing between `claimByToken` and `claimBySignals`
  yourself.
- The Play Install Referrer is read by this package directly, so nothing extra
  needs installing. Android links already carried a referrer token to the store
  and nothing read it back, which left every install matched only by device
  signals: probabilistic, and expiring two hours after the click.

  Autolinking is per-platform, so an iOS-only app never builds it, and
  `NativeModules` is read lazily so its absence in Expo Go degrades to signal
  matching rather than crashing.

- `claimDeferredLink()` runs once per install and remembers it, so calling it on
  every launch costs nothing after the first. A dropped request is not counted as
  an answer, so a first launch without a connection retries rather than spending
  the install's one chance at attribution.

- Token claims now name their Appspace. It narrows what a token may claim, never
  widens it, and it is what lets a failed claim be counted: the default host
  resolves to no Appspace, so a miss previously belonged to nobody and the
  reported referrer match rate would have read 100% regardless.

### Fixed

- `Tolinku.VERSION` and the `User-Agent` reported 0.1.0 through two releases.
  A test now fails if the constant drifts from the published version.

## 0.3.0

### Fixed

- **Deferred deep link signal matching.** The signals sent for `claimBySignals` did not
  match the values recorded by the landing page, so some of them could never contribute
  to a match. See the per-SDK notes below.
- `claimBySignals` no longer reports a configuration error as a plain "no match". A `403`
  (wrong `appspaceId`) is now surfaced with an explanation instead of being swallowed.

  Note `appspaceId` is your Appspace ID, copied from the dashboard under Settings. It is
  not your subdomain or slug. Sending the slug was the cause of the report behind this
  release, and now produces an explicit error rather than a silent null.
- The language signal defaulted to a bare `en` rather than the device locale, so it
  rarely matched. Now derives the full locale tag from `Intl` when not supplied.
- Matching now also compares device pixel ratio and OS version, and reports them
  automatically where the platform exposes them.
