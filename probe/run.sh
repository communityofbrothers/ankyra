#!/bin/bash
# Test only: finds out how this macOS behaves. Changes nothing outside the throwaway test Mac.
exec 2>&1; set -x; sw_vers; csrutil status
cd "$(dirname "$0")"; clang -fobjc-arc -framework Cocoa app.m -o papp && clang -fobjc-arc -framework Cocoa -framework CoreServices -framework UniformTypeIdentifiers -Wno-deprecated-declarations tool.m -o tool
A=/Applications/Probe.app; mkdir -p $A/Contents/MacOS; cp papp $A/Contents/MacOS/Probe
cat > $A/Contents/Info.plist <<'P'
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>app.stow.probe</string><key>CFBundleName</key><string>Probe</string><key>CFBundleExecutable</key><string>Probe</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleDocumentTypes</key><array><dict><key>CFBundleTypeRole</key><string>Viewer</string><key>LSHandlerRank</key><string>Alternate</string><key>LSItemContentTypes</key><array><string>public.folder</string><string>public.volume</string><string>public.zip-archive</string><string>public.tar-archive</string><string>org.gnu.gnu-zip-archive</string><string>com.apple.disk-image-udif</string></array></dict></array></dict></plist>
P
codesign -f -s - $A; /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f $A
T=~/Downloads/probe; mkdir -p "$T/a folder"; echo hi > "$T/it's a file.txt"; echo hi > "$T/two.txt"; (cd $T && zip -qr z.zip "a folder" two.txt)
for t in public.folder public.volume public.zip-archive public.tar-archive org.gnu.gnu-zip-archive org.7-zip.7-zip-archive com.rarlab.rar-archive com.apple.disk-image-udif com.apple.disk-image public.iso-image; do ./tool get $t; done
defaults read -g NSFileViewer
echo "--- set by LSSet"; ./tool set public.folder app.stow.probe; ./tool get public.folder; ./tool set public.zip-archive app.stow.probe; ./tool get public.zip-archive; ./tool set com.apple.disk-image-udif app.stow.probe; ./tool get com.apple.disk-image-udif
open "$T/a folder"; sleep 4; open $T/z.zip; sleep 3; echo "LOG:"; cat /tmp/probe.log; rm -f /tmp/probe.log
echo "--- set by NSWorkspace"; ./tool set public.folder com.apple.finder; ./tool get public.folder; ./tool setws public.folder $A; ./tool get public.folder; ./tool setws public.zip-archive $A
open "$T/a folder"; sleep 3; cat /tmp/probe.log; rm -f /tmp/probe.log
echo "--- NSFileViewer"; defaults write -g NSFileViewer -string app.stow.probe
./tool reveal "$T/it's a file.txt" "$T/two.txt"; sleep 2; echo LOG1; cat /tmp/probe.log; rm -f /tmp/probe.log
./tool select "$T/two.txt"; sleep 2; echo LOG2; cat /tmp/probe.log; rm -f /tmp/probe.log
open -R "$T/two.txt"; sleep 2; echo LOG3; cat /tmp/probe.log; rm -f /tmp/probe.log
pkill Probe; sleep 1; ./tool reveal "$T/two.txt"; sleep 5; echo LOG4 not running; cat /tmp/probe.log; rm -f /tmp/probe.log
pkill Probe; sleep 1; launchctl setenv ODOC_ONLY 1; ./tool reveal "$T/two.txt"; sleep 5; echo "LOG5 no handler for reveal"; cat /tmp/probe.log; rm -f /tmp/probe.log; launchctl unsetenv ODOC_ONLY
defaults delete -g NSFileViewer; ./tool set public.folder com.apple.finder; ./tool set public.zip-archive com.apple.archiveutility; ./tool get public.zip-archive; open -b com.apple.archiveutility $T/z.zip; sleep 4; ls $T
echo "=== Bin"; ls -la ~/.Trash; echo x > $T/binme.txt; ls -i $T/binme.txt; osascript -e "tell application \"Finder\" to delete (POSIX file \"$T/binme.txt\")"; ls -lai ~/.Trash; xxd ~/.Trash/.DS_Store | head -40; cp ~/.Trash/.DS_Store ../seen/trash-$1.DS_Store
sudo sqlite3 "/Library/Application Support/com.apple.TCC/TCC.db" "select service,client,client_type,auth_value from access limit 60; pragma table_info(access);"
echo "=== tar"; tar --version; man ditto | col -b | grep -n -i -A6 password; ls -la /usr/bin/{tar,ditto,xattr,unzip,gzip,bzip2,xz,hdiutil,bsdcat} /usr/sbin/diskutil 2>&1
mkdir -p /tmp/s && cd /tmp/s; python3 - <<'P'
import zipfile,os
z=zipfile.ZipFile('slip.zip','w'); z.writestr('ok.txt','ok'); z.writestr('../../tmp/slipped1.txt','bad'); z.writestr('/tmp/slipped2.txt','bad')
i=zipfile.ZipInfo('lnk'); i.create_system=3; i.external_attr=(0o120777<<16); z.writestr(i,'/tmp'); z.writestr('lnk/slipped3.txt','bad'); z.close()
z=zipfile.ZipFile('cp.zip','w'); 
z.writestr('XXX.txt','hi'); z.close(); b=open('cp.zip','rb').read().replace(b'XXX.txt',b'\x81bc.txt'); open('cp437.zip','wb').write(b)
P
mkdir o1; ditto -x -k slip.zip o1; echo "ditto slip rc $?"; ls -la o1 /tmp/slipped* ; rm -f /tmp/slipped*; mkdir o2; tar -xf slip.zip -C o2; echo "tar slip rc $?"; ls -la o2 /tmp/slipped*; rm -f /tmp/slipped*
mkdir o3; ditto -x -k cp437.zip o3; echo "ditto cp437 rc $?"; ls o3 | xxd; mkdir o4; env -i LC_ALL=en_US.UTF-8 tar --options zip:hdrcharset=CP437 -xf cp437.zip -C o4; echo "tar cp437 rc $?"; ls o4 | xxd
echo secret > s.txt; zip -q -P pass enc.zip s.txt; mkdir o5; ditto -x -k enc.zip o5; echo "ditto enc rc $?"; tar --passphrase pass -xf enc.zip -C o5; echo "tar enc rc $?"; cat o5/s.txt; tar --passphrase wrong -xf enc.zip -C o5; echo "tar wrong rc $?"
mkdir w && echo a > w/é.txt && echo b > w/日本.txt && COPYFILE_DISABLE=1 tar -czf u.tgz w; mkdir o6; env -i /usr/bin/tar -xf u.tgz -C o6; echo "tar no lang rc $?"; ls o6/w; env -i LANG=en_US.UTF-8 /usr/bin/tar -xf u.tgz -C o6; echo "tar lang rc $?"; ls o6/w
echo "=== quarantine"; Q="0083;00000000;Chrome;"; cp -R $A P.app; chmod 444 P.app/Contents/Info.plist; ditto -c -k --keepParent P.app p.zip; xattr -w com.apple.quarantine "$Q" p.zip; mkdir o7; ditto -x -k p.zip o7; xattr -lr o7 | head; find o7 ! -type l -print0 | xargs -0 xattr -w com.apple.quarantine "$Q"; echo "xattr rc $?"; find o7 ! -type l ! -xattrname com.apple.quarantine; echo left-over-above
echo "=== dmg"; mkdir dm; cp -R $A dm/; ln -s /Applications dm/Applications; for i in 1 2 3; do hdiutil create -volname "It's a disk" -srcfolder dm -format UDZO d.dmg && break; sleep 4; done; xattr -w com.apple.quarantine "$Q" d.dmg
hdiutil imageinfo -plist d.dmg | grep -A2 -i license; hdiutil isencrypted d.dmg; hdiutil attach -nobrowse -noautoopen -plist d.dmg; hdiutil attach -nobrowse -noautoopen -plist d.dmg | grep -A1 mount-point; mount | grep -i "a disk"; ls -la "/Volumes/It's a disk"; xattr -lr "/Volumes/It's a disk/Probe.app" | head -4; ditto "/Volumes/It's a disk/Probe.app" /tmp/s/copied.app; xattr -lr copied.app | head -4; hdiutil detach "/Volumes/It's a disk"; echo "detach $?"; osascript -e 'tell application "Finder" to get name of windows'
rm -rf $A /tmp/s
