#!/bin/bash
# Test only: presses Allow on macOS's own questions, as a person would
while true; do osascript <<'A' 2>&1 | grep -v '^$' | sed 's/^/ALLOW: /'
tell application "System Events"
  set out to ""
  repeat with n in {"UserNotificationCenter", "universalAccessAuthWarn", "CoreServicesUIAgent", "SecurityAgent"}
    if exists process n then
      repeat with w in windows of process n
        set t to ""
        try
          set t to (value of static texts of w) as text
        end try
        set bs to name of buttons of w
        set out to out & n & " asks: " & t & " / "
        repeat with b in bs
          try
            if (b as text) starts with "Use “" then
              click button (b as text) of w
              set out to out & "pressed " & b & "; "
            end if
          end try
        end repeat
        repeat with b in {"Allow", "OK", "Open"}
          try
            if bs contains (b as text) then
              click button (b as text) of w
              set out to out & "pressed " & b & "; "
              exit repeat
            end if
          end try
        end repeat
      end repeat
    end if
  end repeat
  return out
end tell
A
sleep 1; done
