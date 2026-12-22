#import <Cocoa/Cocoa.h>
#import <CoreServices/CoreServices.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
int main(int c, char **v) { @autoreleasepool {
  NSString *cmd = @(v[1]);
  if ([cmd isEqual:@"get"]) { NSString *h = (__bridge_transfer NSString *)LSCopyDefaultRoleHandlerForContentType((__bridge CFStringRef)@(v[2]), kLSRolesAll); printf("%s -> %s\n", v[2], h.UTF8String ?: "none"); }
  if ([cmd isEqual:@"set"]) { OSStatus s = LSSetDefaultRoleHandlerForContentType((__bridge CFStringRef)@(v[2]), kLSRolesAll, (__bridge CFStringRef)@(v[3])); printf("LSSet %s %s = %d\n", v[2], v[3], (int)s); }
  if ([cmd isEqual:@"setws"]) { dispatch_semaphore_t w = dispatch_semaphore_create(0); [NSWorkspace.sharedWorkspace setDefaultApplicationAtURL:[NSURL fileURLWithPath:@(v[3])] toOpenContentType:[UTType typeWithIdentifier:@(v[2])] completionHandler:^(NSError *e) { printf("setws %s: %s\n", v[2], e ? e.description.UTF8String : "ok"); dispatch_semaphore_signal(w); }]; if (dispatch_semaphore_wait(w, dispatch_time(DISPATCH_TIME_NOW, 15e9))) printf("setws timed out (asking the person?)\n"); }
  if ([cmd isEqual:@"reveal"]) { NSMutableArray *u = [NSMutableArray new]; for (int i = 2; i < c; i++) [u addObject:[NSURL fileURLWithPath:@(v[i])]]; [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:u]; [NSThread sleepForTimeInterval:2]; }
  if ([cmd isEqual:@"select"]) { printf("select %d\n", [NSWorkspace.sharedWorkspace selectFile:@(v[2]) inFileViewerRootedAtPath:@""]); [NSThread sleepForTimeInterval:2]; }
} return 0; }
