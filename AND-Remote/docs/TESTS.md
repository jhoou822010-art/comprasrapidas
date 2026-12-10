# Test report

Results from GitHub Actions run `48470926347` (workflow **AND Remote**, branch `claude/friendly-lamport-3a3phh`). All of them also ran locally on Linux, except the Windows tests.

| Suite | Where it runs | Result |
|---|---|---|
| `AndRemote.Core.Tests` (xUnit): protocol, crypto, pairing, authentication, sessions, limits, mDNS, planner, network policy | Ubuntu (CI) and Linux (local, 15 runs in a row) | **67/67** |
| `android/core` (JUnit): crypto vectors shared with C#, RFC 5869, ECDH, MITM | Ubuntu (CI) and local | **7/7** |
| Real Kotlin ↔ C# integration (`IntegrationWithWindowsServerTest`): the phone's Kotlin client against the real server over WSS/TLS | Ubuntu (CI) and local (5 runs in a row) | **10/10** |
| `AndRemote.Desktop.Tests`: real **SendInput** on Windows into a test window | `windows-latest` (CI) | **6/6** |
| Android app compile (`assembleRelease`, R8) | Ubuntu (CI) | OK, APK of 1.3 MB |
| Android lint (`lintRelease`, blocking on errors) | Ubuntu (CI) | **0 errors**, 6 warnings, all "newer library version available" |
| `AndRemote.Desktop` compile + self-contained win-x64 publish | Ubuntu (CI) and local | OK |
| NSIS installer | Ubuntu (CI) and local | OK, 55 MB |

## What the integration tests cover
- **Kotlin ↔ C#:**
  - pairing with a wrong code and then the right one;
  - every command type (mouse, buttons, scroll, Unicode text with emoji, keys with modifiers, media, slides) arriving at the server;
  - pairing refused on the PC, and with the window closed;
  - disconnect from the PC, then a manual reconnect, with no stale commands;
  - **automatic reconnect** after the server is killed and restarted, and after the app is closed;
  - revocation on the PC; "Forget" on the phone;
  - **pinning** rejecting a different certificate;
  - pairing an already-paired PC.
- **Windows (real SendInput):**
  - `INPUT` structure size;
  - absolute mapping onto the exact pixel and exact relative movement;
  - left, right and double click, plus the vertical wheel, reaching a window;
  - accented text and emoji, Backspace, Ctrl+A/C/V/Z, Ctrl+End and Enter typed into a TextBox;
  - **end to end:** real server, WSS client, pairing, authentication, typing and clicking on Windows.
- **Security (C#):**
  - wrong SAS, MITM (keys swapped), commitment;
  - replay of `auth`, a timestamp out of range, a repeated sequence number;
  - pairing lockout after 5 failures, and IP lockout after 10 authentication failures;
  - connections from public IPs refused;
  - oversized messages, rate limiting, unknown messages;
  - one session at a time;
  - `unpair` not lost when a new connection replaces the session (regression test).

## Bugs found by the tests and fixed
1. `auth_ok` was sent before the session became active, so a revocation right after could be missed.
2. The last message could be lost because of a RST after close. The session now uses a single receive pump and waits for the close handshake.
3. Server shutdown stopped the app's reconnection. Added `bye{reason:"shutdown"}`.
4. `pair()` did not keep the session alive the way `connect()` does. They now share a single loop.
5. Refusal on the PC while the user was typing the code went unnoticed. A connection watcher now catches it.
6. `unpair` was processed in the command queue and was lost if a new connection replaced the session. It is now applied as soon as it arrives.
7. The final message from `Terminate` (`revoked`/`bye`/`replaced`) could be lost if the socket closed first. `FinishAsync` now waits for it.
8. Lint `RestrictedApi`: `dispatchKeyEvent` was replaced by `onKeyDown`/`onKeyUp` for the volume keys.

## What has **not** been tested
- **A real Android phone.** The APK compiles and passes lint, but it has not been installed on any device or emulator. The CI environment has no emulator, and the Android SDK cannot be downloaded in the development container. The phone's logic (`android/core`) is tested, but these parts are not:
  - the Compose interface (gestures, screens);
  - `NsdManager` (mDNS on Android);
  - the Keystore;
  - `WifiMonitor`.
- **A real PC on a Wi‑Fi network.** SendInput was tested on a Windows CI runner with a desktop session. The following were not run on a real machine:
  - the tray app (WinForms);
  - the pairing window;
  - mDNS on a real network;
  - firewall rules;
  - the installer and uninstaller.
- **A physical phone ↔ PC test, which is the final acceptance criterion.** Until it is done, the project should not be considered 100% complete. A checklist for that test is in `docs/ACCEPTANCE.md`.
