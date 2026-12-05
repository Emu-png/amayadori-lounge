// vdisplay — creates virtual displays (like Vision Pro's Mac Virtual Display) for as long as it runs.
//   vdisplay 5120x1440            one ultrawide screen
//   vdisplay 1920x1080 1920x1080 1920x1080   three screens: [centre, right, left]
//   vdisplay 3840x1080@2          Retina (HiDPI): looks like 3840x1080, drawn with 7680x2160 pixels (sharper, larger text)
// The first screen becomes the main display (menu bar), the others sit to its right / left,
// and the Mac's own screen(s) move below it. Prints {"ids":[...]} once ready.
// Quits (and the screens disappear, windows go back) when stdin closes or on SIGTERM.
// Uses CoreGraphics' CGVirtualDisplay classes (not public API; the same ones DeskPad and Chromium's tests use).
#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
#include <signal.h>
#include <unistd.h>

@class CGVirtualDisplay;
@interface CGVirtualDisplayDescriptor : NSObject
@property(retain, nonatomic) dispatch_queue_t queue;
@property(retain, nonatomic) NSString *name;
@property(nonatomic) unsigned int maxPixelsHigh;
@property(nonatomic) unsigned int maxPixelsWide;
@property(nonatomic) CGSize sizeInMillimeters;
@property(nonatomic) unsigned int serialNum;
@property(nonatomic) unsigned int productID;
@property(nonatomic) unsigned int vendorID;
@property(copy, nonatomic) void (^terminationHandler)(id, CGVirtualDisplay *);
@end
@interface CGVirtualDisplayMode : NSObject
@property(readonly, nonatomic) double refreshRate;
@property(readonly, nonatomic) unsigned int height;
@property(readonly, nonatomic) unsigned int width;
- (instancetype)initWithWidth:(unsigned int)width height:(unsigned int)height refreshRate:(double)refreshRate;
@end
@interface CGVirtualDisplaySettings : NSObject
@property(retain, nonatomic) NSArray<CGVirtualDisplayMode *> *modes;
@property(nonatomic) unsigned int hiDPI;
@end
@interface CGVirtualDisplay : NSObject
@property(readonly, nonatomic) unsigned int displayID;
- (instancetype)initWithDescriptor:(CGVirtualDisplayDescriptor *)descriptor;
- (BOOL)applySettings:(CGVirtualDisplaySettings *)settings;
@end

static void fail(const char *msg) { printf("{\"error\":\"%s\"}\n", msg); fflush(stdout); exit(2); }
static void onTerm(int sig) { (void)sig; _exit(0); }

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    signal(SIGTERM, onTerm); signal(SIGINT, onTerm); signal(SIGHUP, onTerm);
    if (!NSClassFromString(@"CGVirtualDisplay")) fail("unsupported");
    NSMutableArray *keep = [NSMutableArray array];
    NSMutableArray<NSNumber *> *ids = [NSMutableArray array];
    NSMutableArray<NSArray *> *want = [NSMutableArray array]; // [id, w, h, scale]
    for (int i = 1; i < argc; i++) {
      unsigned int w = 0, h = 0, k = 1;
      int got = sscanf(argv[i], "%ux%u@%u", &w, &h, &k);
      if (got < 2 || (k != 1 && k != 2) || w < 640 || h < 480 || w * k > 8192 || h * k > 4320) continue;
      CGVirtualDisplayDescriptor *d = [[CGVirtualDisplayDescriptor alloc] init];
      d.queue = dispatch_get_main_queue();
      d.name = [NSString stringWithFormat:@"Amayadori %d", i];
      d.maxPixelsWide = w * k; d.maxPixelsHigh = h * k;
      d.sizeInMillimeters = CGSizeMake(w * 0.25, h * 0.25); // about 100 dpi per point: macOS keeps the UI at its normal size
      d.vendorID = 0x414d; d.productID = 0x5900 + i; d.serialNum = 0x1000 + i;
      d.terminationHandler = ^(id a, CGVirtualDisplay *b) { (void)a; (void)b; };
      CGVirtualDisplay *v = [[CGVirtualDisplay alloc] initWithDescriptor:d];
      if (!v) fail("create");
      CGVirtualDisplaySettings *s = [[CGVirtualDisplaySettings alloc] init];
      s.hiDPI = k == 2 ? 1 : 0;
      s.modes = k == 2 ? @[ [[CGVirtualDisplayMode alloc] initWithWidth:w * 2 height:h * 2 refreshRate:60], [[CGVirtualDisplayMode alloc] initWithWidth:w height:h refreshRate:60] ]
                       : @[ [[CGVirtualDisplayMode alloc] initWithWidth:w height:h refreshRate:60] ];
      if (![v applySettings:s]) fail("settings");
      [keep addObject:v]; [ids addObject:@(v.displayID)]; [want addObject:@[ @(v.displayID), @(w), @(h), @(k) ]];
    }
    if (!ids.count) fail("no sizes");
    // wait until every new screen is online
    for (int t = 0; t < 60; t++) {
      BOOL all = YES;
      for (NSNumber *n in ids) if (CGDisplayBounds(n.unsignedIntValue).size.width < 1) all = NO;
      if (all) break;
      CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.1, false);
    }
    // Retina screens: pick the mode that looks like w x h and is drawn with 2w x 2h pixels
    BOOL changed = NO;
    CGDisplayConfigRef mcfg;
    if (CGBeginDisplayConfiguration(&mcfg) == kCGErrorSuccess) {
      for (NSArray *a in want) {
        if ([a[3] unsignedIntValue] != 2) continue;
        CGDirectDisplayID did = [a[0] unsignedIntValue]; size_t w = [a[1] unsignedIntValue], h = [a[2] unsignedIntValue];
        NSDictionary *opt = @{ (__bridge NSString *)kCGDisplayShowDuplicateLowResolutionModes : @YES };
        CFArrayRef modes = CGDisplayCopyAllDisplayModes(did, (__bridge CFDictionaryRef)opt);
        for (CFIndex m = 0; modes && m < CFArrayGetCount(modes); m++) {
          CGDisplayModeRef md = (CGDisplayModeRef)CFArrayGetValueAtIndex(modes, m);
          if (CGDisplayModeGetWidth(md) == w && CGDisplayModeGetHeight(md) == h && CGDisplayModeGetPixelWidth(md) == w * 2) {
            CGConfigureDisplayWithDisplayMode(mcfg, did, md, NULL); changed = YES; break;
          }
        }
        if (modes) CFRelease(modes);
      }
      CGCompleteDisplayConfiguration(mcfg, kCGConfigureForSession);
    }
    if (changed) for (int t = 0; t < 30; t++) { // wait until the new sizes are in effect
      BOOL ok = YES;
      for (NSArray *a in want) if ([a[3] unsignedIntValue] == 2 && CGDisplayBounds([a[0] unsignedIntValue]).size.width != [a[1] unsignedIntValue]) ok = NO;
      if (ok) break;
      CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.1, false);
    }
    // arrange: first at (0,0) = main display, second to the right, third to the left, real screens below
    CGDirectDisplayID c = ids[0].unsignedIntValue;
    CGSize s0 = CGDisplayBounds(c).size;
    CGDisplayConfigRef cfg;
    if (CGBeginDisplayConfiguration(&cfg) == kCGErrorSuccess) {
      CGConfigureDisplayOrigin(cfg, c, 0, 0);
      if (ids.count > 1) { CGSize s1 = CGDisplayBounds(ids[1].unsignedIntValue).size; CGConfigureDisplayOrigin(cfg, ids[1].unsignedIntValue, (int32_t)s0.width, (int32_t)((s0.height - s1.height) / 2)); }
      if (ids.count > 2) { CGSize s2 = CGDisplayBounds(ids[2].unsignedIntValue).size; CGConfigureDisplayOrigin(cfg, ids[2].unsignedIntValue, -(int32_t)s2.width, (int32_t)((s0.height - s2.height) / 2)); }
      CGDirectDisplayID all[16]; uint32_t n = 0; CGGetOnlineDisplayList(16, all, &n);
      double x = 0;
      for (uint32_t k = 0; k < n; k++) {
        if ([ids containsObject:@(all[k])]) continue;
        if (CGDisplayIsInMirrorSet(all[k]) && CGDisplayMirrorsDisplay(all[k]) != kCGNullDirectDisplay) continue;
        CGSize b = CGDisplayBounds(all[k]).size;
        if (x == 0) x = (s0.width - b.width) / 2;
        CGConfigureDisplayOrigin(cfg, all[k], (int32_t)x, (int32_t)s0.height);
        x += b.width;
      }
      CGCompleteDisplayConfiguration(cfg, kCGConfigureForSession);
    }
    NSMutableArray *out = [NSMutableArray array], *pt = [NSMutableArray array];
    for (NSNumber *n in ids) {
      [out addObject:n.stringValue];
      CGDisplayModeRef md = CGDisplayCopyDisplayMode(n.unsignedIntValue);
      [pt addObject:[NSString stringWithFormat:@"[%zu,%zu,%zu,%zu]", md ? CGDisplayModeGetWidth(md) : 0, md ? CGDisplayModeGetHeight(md) : 0, md ? CGDisplayModeGetPixelWidth(md) : 0, md ? CGDisplayModeGetPixelHeight(md) : 0]];
      if (md) CGDisplayModeRelease(md);
    }
    printf("{\"ids\":[%s],\"modes\":[%s]}\n", [[out componentsJoinedByString:@","] UTF8String], [[pt componentsJoinedByString:@","] UTF8String]); // modes: [points w, h, pixels w, h]
    fflush(stdout);
    // the app closes our stdin when it stops sharing (or dies): then quit and the screens go away
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_DEFAULT, 0), ^{
      char buf[64];
      while (read(STDIN_FILENO, buf, sizeof buf) > 0) {}
      _exit(0);
    });
    dispatch_main();
  }
  return 0;
}
