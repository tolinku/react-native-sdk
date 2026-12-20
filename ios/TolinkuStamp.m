// Tolinku Stamp, the native half (iOS). The claim itself is made in JavaScript
// (src/stamp.ts); this only does what JavaScript can't:
//
//  - TolinkuStamp, a module: whether the clipboard holds something like a link,
//    asked without reading it (which never notifies the person), and clearing
//    our link afterwards by the clipboard's change count, again without reading.
//  - TolinkuStampButton, a view: Apple's Paste button (UIPasteControl, iOS 16).
//    A tap on it is the person's own paste, so iOS shows no "Allow Paste?" alert;
//    the pasted text goes to JavaScript as onPaste.
//
// Objective-C on purpose: it needs no Swift bridging setup in the host app, and
// it works through React Native's interop layer on both architectures.

#import <React/RCTBridgeModule.h>
#import <React/RCTViewManager.h>
#import <React/RCTComponent.h>
#import <UIKit/UIKit.h>

#pragma mark - Module

@interface TolinkuStamp : NSObject <RCTBridgeModule>
@end

@implementation TolinkuStamp

RCT_EXPORT_MODULE(TolinkuStamp)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

RCT_EXPORT_METHOD(isLikelyAvailable:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (@available(iOS 16.0, *)) {
    UIPasteboard *board = [UIPasteboard generalPasteboard];
    // hasStrings and hasURLs are documented as not notifying the person.
    if (!board.hasStrings && !board.hasURLs) {
      resolve(@NO);
      return;
    }
    NSSet<UIPasteboardDetectionPattern> *patterns =
        [NSSet setWithObject:UIPasteboardDetectionPatternProbableWebURL];
    [board detectPatternsForPatterns:patterns
                   completionHandler:^(NSSet<UIPasteboardDetectionPattern> *found, NSError *error) {
      resolve(@(error == nil && [found containsObject:UIPasteboardDetectionPatternProbableWebURL]));
    }];
  } else {
    resolve(@NO);
  }
}

RCT_EXPORT_METHOD(changeCount:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  resolve(@([UIPasteboard generalPasteboard].changeCount));
}

RCT_EXPORT_METHOD(clearIfUnchanged:(nonnull NSNumber *)count
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  UIPasteboard *board = [UIPasteboard generalPasteboard];
  // Unchanged means it still holds the link just pasted. Writing never shows an alert.
  if (board.changeCount == count.integerValue) {
    board.items = @[];
    resolve(@YES);
  } else {
    resolve(@NO);
  }
}

@end

#pragma mark - View

@interface TolinkuStampButtonView : UIView
@property (nonatomic, copy) RCTDirectEventBlock onPaste;
@end

@implementation TolinkuStampButtonView

- (instancetype)initWithFrame:(CGRect)frame
{
  if ((self = [super initWithFrame:frame])) {
    if (@available(iOS 16.0, *)) {
      self.pasteConfiguration = [[UIPasteConfiguration alloc]
          initWithAcceptableTypeIdentifiers:@[ @"public.plain-text", @"public.url" ]];
      UIPasteControlConfiguration *config = [[UIPasteControlConfiguration alloc] init];
      config.displayMode = UIPasteControlDisplayModeIconAndLabel;
      config.cornerStyle = UIButtonConfigurationCornerStyleCapsule;
      UIPasteControl *control = [[UIPasteControl alloc] initWithConfiguration:config];
      control.target = self;
      control.frame = self.bounds;
      control.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
      [self addSubview:control];
    }
    self.accessibilityIdentifier = @"tolinku-stamp-button";
  }
  return self;
}

- (BOOL)canPasteItemProviders:(NSArray<NSItemProvider *> *)itemProviders
{
  for (NSItemProvider *provider in itemProviders) {
    if ([provider canLoadObjectOfClass:[NSString class]] || [provider canLoadObjectOfClass:[NSURL class]]) {
      return YES;
    }
  }
  return NO;
}

- (void)pasteItemProviders:(NSArray<NSItemProvider *> *)itemProviders
{
  [self loadFirstStringFrom:itemProviders index:0];
}

/// The first provider that gives text, or a link as text; nil text when none does.
- (void)loadFirstStringFrom:(NSArray<NSItemProvider *> *)providers index:(NSUInteger)index
{
  if (index >= providers.count) {
    [self send:nil];
    return;
  }
  NSItemProvider *provider = providers[index];
  __weak TolinkuStampButtonView *weakSelf = self;
  void (^next)(void) = ^{
    [weakSelf loadFirstStringFrom:providers index:index + 1];
  };
  if ([provider canLoadObjectOfClass:[NSString class]]) {
    [provider loadObjectOfClass:[NSString class]
              completionHandler:^(id<NSItemProviderReading> object, NSError *error) {
      NSString *text = [(NSObject *)object isKindOfClass:[NSString class]] ? (NSString *)object : nil;
      dispatch_async(dispatch_get_main_queue(), ^{
        if (text.length > 0) [weakSelf send:text]; else next();
      });
    }];
  } else if ([provider canLoadObjectOfClass:[NSURL class]]) {
    [provider loadObjectOfClass:[NSURL class]
              completionHandler:^(id<NSItemProviderReading> object, NSError *error) {
      NSString *text = [(NSObject *)object isKindOfClass:[NSURL class]] ? ((NSURL *)object).absoluteString : nil;
      dispatch_async(dispatch_get_main_queue(), ^{
        if (text.length > 0) [weakSelf send:text]; else next();
      });
    }];
  } else {
    next();
  }
}

- (void)send:(NSString *)text
{
  if (self.onPaste) {
    self.onPaste(text ? @{ @"text": text } : @{});
  }
}

@end

@interface TolinkuStampButtonManager : RCTViewManager
@end

@implementation TolinkuStampButtonManager

RCT_EXPORT_MODULE(TolinkuStampButton)

RCT_EXPORT_VIEW_PROPERTY(onPaste, RCTDirectEventBlock)

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (UIView *)view
{
  return [[TolinkuStampButtonView alloc] initWithFrame:CGRectZero];
}

@end
