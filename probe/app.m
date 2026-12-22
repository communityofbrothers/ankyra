// Test only: a tiny app that writes down every message macOS sends it
#import <Cocoa/Cocoa.h>
@interface D : NSObject <NSApplicationDelegate> @end
static void W(NSString *s) { FILE *f = fopen("/tmp/probe.log", "a"); fprintf(f, "%s\n", s.UTF8String); fclose(f); }
@implementation D
- (void)all:(NSAppleEventDescriptor *)e reply:(NSAppleEventDescriptor *)r { W([NSString stringWithFormat:@"EVENT %@", e]); }
- (void)applicationWillFinishLaunching:(NSNotification *)n { W(@"launch"); if (!getenv("ODOC_ONLY")) [NSAppleEventManager.sharedAppleEventManager setEventHandler:self andSelector:@selector(all:reply:) forEventClass:'misc' andEventID:'mvis']; }
- (void)applicationDidFinishLaunching:(NSNotification *)n { W(@"ready"); }
- (void)application:(NSApplication *)a openURLs:(NSArray<NSURL *> *)u { W([NSString stringWithFormat:@"OPEN %@ via %@", u, NSAppleEventManager.sharedAppleEventManager.currentAppleEvent]); }
@end
int main() { @autoreleasepool { NSApplication *a = NSApplication.sharedApplication; D *d = [D new]; a.delegate = d; [a setActivationPolicy:NSApplicationActivationPolicyRegular]; [a run]; } }
