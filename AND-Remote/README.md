# AND Remote

AND Remote turns your Android phone into a **mouse, keyboard, media remote and presentation remote** for a Windows PC. Everything travels over your local Wi‑Fi, encrypted. It uses no internet, no cloud and no account.

| Part | Technology | Folder |
|---|---|---|
| Android app | Kotlin, Jetpack Compose, Material 3; Android 10+ | `android/` (`core` = protocol, `app` = interface) |
| AND Remote Desktop | C# .NET 10, WinForms (tray icon), Kestrel, SendInput; Windows 10/11 x64 | `windows/` |
| Protocol | WSS + JSON, pairing by ECDH plus a 6-digit code | `protocol/PROTOCOL.md` |
| Tests | xUnit (C#), JUnit (Kotlin), real Kotlin↔C# integration | `tests/`, `android/core/src/test` |
| Documentation | Architecture, security, test report | `docs/` |

## Features

**Phone**
- PC discovery on the network (mDNS), or entering the IP by hand.
- Secure pairing; the list of paired PCs.
- Automatic reconnection, including after a Wi‑Fi change.
- **Mouse:** a touchpad with adjustable sensitivity and acceleration.
  - 1 tap = click; 2 taps = double click; tap with 2 fingers = right click.
  - Drag with 2 fingers = scroll; long press = drag.
  - A scroll strip and buttons for left, double, middle and right.
- **Keyboard:** real-time typing with accents and emoji, plus Backspace.
  - Ctrl/Alt/Shift/Win modifiers, arrows, Esc, Tab, Del, Home/End, PgUp/PgDn, F1–F12.
  - Shortcuts: copy, paste, cut, undo, select all, Alt+Tab, Win+D and more.
- **Media:** play/pause, next/previous, stop, volume +/−, mute.
- **Slides:** next/previous, start (F5), end (Esc). The phone's volume buttons can change slides.
- **Settings:** light/dark/system theme, vibration, sensitivity, keep the screen on, and forget a PC.

**PC (AND Remote Desktop)**
- Tray icon showing status and the active device.
- A pairing window with a temporary code and Permitir/Recusar (Allow/Deny) buttons.
- Device list with removal (revocation).
- "Disconnect now", optional autostart with Windows, and a log.
- Installer that adds firewall rules limited to the local network and private profile, plus a clean uninstall.

## Install

### 1. On the PC
1. Download the installer `AND-Remote-Desktop-Setup.exe`:
   - **Actions** tab → workflow **AND Remote** → artifact `AND-Remote-Desktop-Setup`;
   - or the `and-remote-latest` release, when the build runs on `main`.
2. Run it and accept the UAC prompt. Administrator rights are only needed to install in Program Files and create the firewall rules.
3. Choose whether to start with Windows. This is off by default.
4. AND Remote shows up in the tray, next to the clock. If Windows asks about network access, allow only **private networks**.

> Your Wi‑Fi network must be set as **Private** in Windows (Settings → Network → Wi‑Fi → Network profile). On public networks the firewall blocks the connection, and that is on purpose.

> The program is not digitally signed, so Windows SmartScreen may show a warning. Click "More info → Run anyway".

### 2. On the phone
1. Download `AND-Remote.apk` (artifact `AND-Remote-APK`) and install it. You will need to allow installing from that source.
2. The phone must be on the **same Wi‑Fi** as the PC.

## First pairing
1. On the PC: right-click the tray icon → **Parear novo dispositivo…**. A window opens. On first run it opens by itself.
2. In the app, the PC appears under "Encontrados na rede". Tap **Parear**. If it doesn't appear, use **Conectar por IP** with the address shown in the PC's menu.
3. Type the **6-digit code** shown on the PC screen.
4. On the PC, check the phone's name and click **Permitir**.
5. Done. Next time the app connects by itself, with no new code.

To remove a phone, open **Dispositivos pareados… → Remover** on the PC. Its access is cut off right away. To forget the PC on the phone, open **Ajustes → Esquecer** next to the PC; this also removes the phone on the PC.

## Update
Install the new version over the old one. Pairings and settings are kept; they live in `%APPDATA%\AND Remote`. On the phone, install the new APK over the old one. It is signed with the same key, see "Build".

## Uninstall
- **PC:** Settings → Apps → *AND Remote Desktop* → Uninstall. This removes the program, shortcuts, firewall rules and autostart, and asks whether to also delete the data: pairings, certificate and log.
- **Phone:** uninstall the app as usual. Its keys live in the Android Keystore and are deleted with it.

## Build

### Windows / server (Linux or Windows, .NET 10 SDK)
```bash
cd windows
dotnet test ../tests/AndRemote.Core.Tests                    # 67 protocol/security/session tests
dotnet publish src/AndRemote.Desktop -c Release -r win-x64 -o ../dist/windows
cd installer && makensis AndRemote.nsi                     # creates ../dist/AND-Remote-Desktop-Setup-1.0.0.exe
```
The `tests/AndRemote.Desktop.Tests` tests run only on Windows. They inject real input with SendInput into a test window.

### Android (JDK 17+, Android SDK 36)
```bash
cd android
./gradlew -PcoreOnly=true :core:test   # includes real integration with the C# server (needs .NET 10 and the TestHost built)
./gradlew :app:assembleRelease          # APK in app/build/outputs/apk/release/
```
To sign with your own key, set `ANDREMOTE_KEYSTORE` (a .jks file with alias `andremote`) and `ANDREMOTE_KEY_PASS`. In CI, the optional `ANDREMOTE_KEY_BASE64` secret does the same. Without them, the release APK is signed with the debug key, which is fine for personal use. Keep the same key across versions so updates install over each other.

### CI
`.github/workflows/and-remote.yml` builds and tests everything:
- server and Kotlin↔C# integration on Linux;
- SendInput on a real Windows runner;
- the APK, with lint;
- the NSIS installer.

## Security, in short
- TLS with a per-install certificate, pinned on the phone after pairing.
- Pairing with ECDH and a commitment; the code is confirmed visually, and **PC authorization is required**.
- A unique key per phone; HMAC authentication with a nonce on every connection (*anti-replay*).
- Limits on pairing and login attempts; revocation per device.
- A closed command list. **There is no way to run programs or commands from the phone.**
- Connections only from local network addresses, and firewall rules limited to the local subnet. No port is opened to the internet.
- UAC, the lock screen and administrator windows are not bypassed. The app shows a notice when Windows blocks input.

Details: `docs/SECURITY.md`. Architecture: `docs/ARCHITECTURE.md`. Tests: `docs/TESTS.md`. Real-device acceptance checklist: `docs/ACCEPTANCE.md`.

## Troubleshooting
| Symptom | What to do |
|---|---|
| The PC doesn't appear in the list | Same Wi‑Fi? Network set as **Private**? Some routers block multicast (mDNS): use **Conectar por IP**. Guest networks usually isolate devices. |
| "Could not connect" | Check that AND Remote is running on the PC (tray icon), and that the firewall allows "AND Remote" on private networks. |
| "Pairing locked" | Too many wrong codes. Wait 5 minutes. |
| "Certificate changed" | The PC was reinstalled with its data deleted. Forget the PC in the app and pair again. |
| Mouse doesn't move over some windows | Windows blocks input into windows running as administrator and the UAC screen. This is a system protection. |
| Log | Tray menu → **Abrir registro (log)** (`%LOCALAPPDATA%\AND Remote\logs`). |
