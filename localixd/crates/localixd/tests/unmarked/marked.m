// An app whose files macOS marks as downloaded, as a browser's are (LSFileQuarantineEnabled):
// it makes one file itself, runs the program its environment names with its arguments, and ends with it.
#import <AppKit/AppKit.h>

static int run(NSString *program, NSArray<NSString *> *arguments) {
    NSTask *task = [NSTask new];
    task.executableURL = [NSURL fileURLWithPath:program];
    task.arguments = arguments;
    if (![task launchAndReturnError:nil]) return 1;
    [task waitUntilExit];
    return task.terminationStatus;
}

int main(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp finishLaunching];
        NSDictionary<NSString *, NSString *> *env = NSProcessInfo.processInfo.environment;
        run(@"/usr/bin/touch", @[ env[@"MARKED_FILE"] ]);
        return run(env[@"MARKED_PROGRAM"], [env[@"MARKED_ARGS"] componentsSeparatedByString:@" "]);
    }
}
