#!/bin/bash
# Test only: finds out how this macOS behaves. Changes nothing outside the throwaway test Mac.
exec 2>&1; set -x; sw_vers
cd "$(dirname "$0")"; clang -fobjc-arc -framework Cocoa app.m -o papp && clang -fobjc-arc -framework Cocoa -framework CoreServices -framework UniformTypeIdentifiers -Wno-deprecated-declarations tool.m -o tool
A=/Applications/Probe.app; mkdir -p $A/Contents/MacOS; cp papp $A/Contents/MacOS/Probe
cat > $A/Contents/Info.plist <<'P'
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>app.stow.probe</string><key>CFBundleName</key><string>Probe</string><key>CFBundleExecutable</key><string>Probe</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleDocumentTypes</key><array><dict><key>CFBundleTypeRole</key><string>Viewer</string><key>LSHandlerRank</key><string>Alternate</string><key>LSItemContentTypes</key><array><string>public.folder</string><string>public.volume</string><string>public.zip-archive</string><string>com.apple.disk-image-udif</string></array></dict></array></dict></plist>
P
codesign -f -s - $A; /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f $A
T=~/Downloads/probe; mkdir -p "$T/a folder"; echo hi > "$T/two.txt"; (cd $T && zip -qr z.zip "a folder" two.txt); D=com.apple.LaunchServices/com.apple.launchservices.secure
win() { osascript -e 'tell application "System Events" to repeat with p in (processes whose visible is true or background only is true)' -e 'try' -e 'if (count windows of p) > 0 then log (name of p as text) & ": " & ((name of windows of p) as text) & " / " & ((value of static texts of window 1 of p) as text) & " / buttons " & ((name of buttons of window 1 of p) as text)' -e 'end try' -e 'end repeat'; }
echo "--- zip through NSWorkspace"; (./tool setws public.zip-archive $A &) ; sleep 5; screencapture -x ../seen/ask-$1.png; win; sleep 11; ./tool get public.zip-archive
echo "--- folder through the settings file"; defaults read $D LSHandlers | tail -12; ls -la ~/Library/Preferences/com.apple.LaunchServices/
defaults write $D LSHandlers -array-add '{LSHandlerContentType="public.folder";LSHandlerRoleAll="app.stow.probe";LSHandlerPreferredVersions={LSHandlerRoleAll="-";};}'; echo "write $?"; defaults read $D LSHandlers | tail -12
./tool get public.folder; open "$T/a folder"; sleep 3; echo LOGa; cat /tmp/probe.log
ps -axo pid,user,command | grep -i "[l]sd"; killall lsd; echo "killall $?"; sleep 4; ./tool get public.folder; open "$T/a folder"; sleep 4; echo LOGb after lsd; cat /tmp/probe.log
killall cfprefsd; killall lsd; sleep 4; ./tool get public.folder; open "$T/a folder"; sleep 4; echo LOGc after both; cat /tmp/probe.log
echo "--- is NSFileViewer enough for folders?"; rm -f /tmp/probe.log; defaults write -g NSFileViewer -string app.stow.probe; open -R "$T/a folder"; sleep 3; echo LOGd; cat /tmp/probe.log | cut -c1-200; rm -f /tmp/probe.log
open "$T/a folder"; sleep 3; echo LOGe; cat /tmp/probe.log | cut -c1-200; osascript -e 'tell application "Finder" to get name of windows'; defaults delete -g NSFileViewer
echo "--- Finder's own Bin notes"; echo x > $T/binme.txt; osascript -e "tell application \"Finder\" to delete (POSIX file \"$T/binme.txt\")"; osascript -e 'tell application "Finder" to open trash'; sleep 8; osascript -e 'tell application "Finder" to close windows'; sleep 12; ls -la ~/.Trash; killall Finder; sleep 6; ls -la ~/.Trash; cp ~/.Trash/.DS_Store ../seen/trash-$1.DS_Store
rm -rf $A
