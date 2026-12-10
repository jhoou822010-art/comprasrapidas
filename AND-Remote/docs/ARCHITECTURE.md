# Architecture

```
┌──────────── Android ────────────┐        Wi‑Fi (LAN)         ┌────────── Windows ───────────┐
│ app (Compose)                   │                             │ AndRemote.Desktop (WinForms) │
│  ├ HomeScreen / Pairing / Ctrl  │                             │  ├ TrayContext (tray)        │
│  ├ MainViewModel                │   mDNS _andremote._tcp      │  ├ PairingForm / DevicesForm │
│  ├ Discovery (NsdManager) ◄─────┼──────── UDP 5353 ───────────┼──┤ MdnsResponder             │
│  ├ WifiMonitor                  │                             │  ├ SendInputSink (Win32)     │
│  └ AndroidServerStore (Keystore)│   WSS TCP 47800             │  └ DpapiProtector            │
│ core (pure Kotlin, JVM-testable)│  /andremote/v1 (TLS pinned) │ AndRemote.Core (net10.0)     │
│  ├ RemoteController ◄───────────┼─────────────────────────────┼──► RemoteServer (Kestrel)    │
│  ├ Handshake / Crypto           │                             │  ├ ClientSession (pump)      │
│  ├ WsConnection (OkHttp)        │                             │  ├ ServerPairing/SessionAuth │
│  └ InputMath                    │                             │  ├ PairingGate/AuthThrottle  │
└─────────────────────────────────┘                             │  ├ DeviceStore/ServerIdentity│
                                                                │  └ InputPlanner → IInputSink │
                                                                └──────────────────────────────┘
```

## Design decisions
- **The logic is separate from the UI on both sides.** `AndRemote.Core` and `android/core` have no Windows or Android dependencies. That lets the protocol, crypto and sessions be tested on Linux. The Kotlin client is tested against the **real** C# server (`tests/AndRemote.TestHost`).
- **WebSocket over TLS with Kestrel.** This is a mature server, part of .NET itself, so no external package is needed. On the client, OkHttp handles the WebSocket and pinning. These are the only network dependencies.
- **One receive pump per session.** It reads the socket, validates each message and puts commands in a queue. A single consumer runs them in order. Moves waiting in the queue are summed (coalescing), and stale moves are dropped. When the session ends, buttons are released.
- **InputPlanner.** It turns each protocol command into a list of `InputStep` (keys, Unicode, mouse), using a closed key table. The `SendInputSink` is the only code that touches Win32. This makes the planning testable, and lets a mock sink be used in the session tests.
- **Relative movement.** `GetCursorPos + delta` is converted to absolute `VIRTUALDESK` coordinates. This avoids Windows' "enhance pointer precision" acceleration, so the sensitivity set in the app is what you get.
- **Reconnection.** `RemoteController.maintain()` is one loop used both for pairing and for normal connections:
  - backoff of 1, 2, 4, 8 and 15 s, up to 20 attempts;
  - a heartbeat every 5 s;
  - `WifiMonitor` binds sockets to the active Wi‑Fi network and forces a reconnect when the network changes.
- **Persistence.**
  - PC: `%APPDATA%\AND Remote\devices.json`. Device keys and the certificate are protected with DPAPI (current user). Writes are atomic.
  - Phone: the Android Keystore protects the data with AES‑GCM, using a non-exportable key.

## Message flow (command)
1. A touchpad gesture produces a movement in pixels. It is multiplied by gain and acceleration (`InputMath.pointerGain`) and added to a fractional accumulator.
2. A sender coroutine coalesces moves every 8 ms and sends `mv{s,dx,dy}`.
3. The server checks size, rate limit, sequence and fields, then puts the command in the queue.
4. The consumer coalesces again, drops moves older than 500 ms, and calls `InputPlanner` and then `SendInput`.
5. If `SendInput` injects fewer events than requested (UIPI, lock screen), the phone gets `warn{input_blocked}`.

## Main files
| Area | File |
|---|---|
| Protocol constants | `windows/src/AndRemote.Core/Protocol/ProtocolConstants.cs`, `android/core/.../protocol/Protocol.kt` |
| Cryptography | `Security/CryptoUtil.cs`, `security/Crypto.kt` |
| Pairing and authentication | `Security/ServerPairing.cs`, `client/Handshake.kt` |
| Session | `Server/ClientSession.cs`, `client/RemoteController.kt` |
| Windows input | `Input/InputPlanner.cs`, `Input/KeyMap.cs`, `Desktop/Win32/SendInputSink.cs` |
| Discovery | `Discovery/MdnsResponder.cs`, `app/.../net/Discovery.kt` |
| Installer | `windows/installer/AndRemote.nsi` |
