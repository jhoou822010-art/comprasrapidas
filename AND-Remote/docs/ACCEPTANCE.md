# Acceptance checklist (real phone + PC)

Run this on a Windows 10/11 PC and an Android 10+ phone on the same Wi‑Fi. Mark each item.

## Installation
- [ ] The installer runs, asks for UAC, and creates the Start menu shortcut.
- [ ] The "AND Remote (TCP)" and "AND Remote (mDNS)" rules appear in the firewall, under the Private profile.
- [ ] The tray icon appears, and the pairing window opens on first run.
- [ ] The APK installs on the phone.

## Pairing and connection
- [ ] The PC appears in "PCs on the network". If not, the manual IP works.
- [ ] A wrong code shows an error and leaves the remaining attempts.
- [ ] The right code, then **Allow** on the PC, connects. The tray shows the phone's name.
- [ ] **Deny** on the PC shows an error on the phone.
- [ ] Closing and reopening the app reconnects with no code.
- [ ] Turning the phone's Wi‑Fi off and on reconnects by itself.
- [ ] Closing AND Remote on the PC and opening it again lets the phone reconnect.
- [ ] "Disconnect now" on the PC disconnects, and the phone does not reconnect on its own.
- [ ] Removing the phone in "Paired devices" makes the app ask to pair again.

## Controls
- [ ] The mouse moves smoothly. Sensitivity and acceleration change the feel.
- [ ] Tap = click, two taps = double click, two fingers = right click, long press = drag.
- [ ] Two-finger scroll and the side strip both scroll.
- [ ] Typing in Notepad: accents (ação, ç), emoji, and Backspace.
- [ ] Modifiers and shortcuts (Ctrl+C/V, Alt+Tab, Win+D), arrows, F1–F12.
- [ ] Media: play/pause, volume, and mute in a player.
- [ ] Slides in PowerPoint or a PDF viewer: start, next, previous, end; the phone's volume buttons.
- [ ] Over the UAC prompt or an administrator window, the phone shows the "input blocked" notice.

## Uninstall
- [ ] Uninstalling removes the program, shortcuts, firewall rules and autostart. Asking to delete the data removes `%APPDATA%\AND Remote`.
