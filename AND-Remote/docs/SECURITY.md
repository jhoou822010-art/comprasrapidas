# Security

## Threat model
- **Attacker on the same Wi‑Fi** (public network, café, a guest on the network). They can see and alter traffic, and connect to the port.
- **Attacker on the internet.** They should not be able to reach the service at all.
- **A phone that was lost, or that should no longer have access.**

## Controls

| Risk | Control | Where |
|---|---|---|
| Someone else controls the PC | Pairing requires (a) the user to open the pairing window on the PC, (b) the 6-digit code shown on the PC screen and (c) a click on **Allow** | `PairingGate`, `ClientSession`, `PairingForm` |
| Intermediary (MITM) during pairing | ECDH P‑256 with a commitment to the server's nonce. The SAS covers the keys, nonces, ids and certificate `fp`. An attacker has a 10⁻⁶ chance per attempt, and the user sees the mismatch | `ServerPairing`, `Handshake.kt` |
| Intermediary after pairing | TLS with a pinned certificate (SHA‑256 of the DER). A changed certificate means a refused connection | `FingerprintTrustManager.kt` |
| Shared or fixed password | None exists. A 256-bit key per device, derived with HKDF from ECDH. The certificate is generated per installation | `ServerIdentity`, `DeviceStore` |
| Replay | A new server nonce on each connection, a client nonce, a timestamp of ±10 min, and a strictly increasing `s` number on each command | `SessionAuth`, `ClientSession` |
| Brute force on the code | The code lasts 120 s. Only one pairing at a time. 5 failures in 10 min lock pairing for 5 min. The phone gets 3 attempts per session | `PairingGate` |
| Brute force on authentication | 10 failures per minute per IP block that IP for 2 min. Authentication has 10 s to finish | `AuthThrottle` |
| Arbitrary commands | A closed list of messages and keys. No message runs a program, opens a URL or a file, or uses the shell. Strict JSON parsing; unknown fields and types are refused | `Message.TryParse`, `KeyMap`, `InputPlanner` |
| Abuse / DoS from the LAN | 8 KiB per message, 400 msgs/s, 1000 characters per text, 20 s idle timeout, limits on deltas | `ClientSession`, `ProtocolConstants` |
| Exposure to the internet | Connections are accepted only from private, link-local, loopback and ULA addresses. Firewall rules allow only `localsubnet` on the **private** profile. No UPnP, no relay, no cloud | `NetworkPolicy`, `AndRemote.nsi` |
| Lost phone | Removing it on the PC revokes it right away: the active session is dropped and the key is deleted. "Forget" on the phone also revokes it on the PC (`unpair`) | `DevicesForm`, `DeviceStore` |
| Keys at rest | PC: DPAPI (CurrentUser). Phone: Android Keystore (AES‑GCM), `allowBackup=false` | `DpapiProtector`, `SecureBox.kt` |
| Windows protections | It runs `asInvoker` with `uiAccess=false`. It does not inject into UAC, the secure desktop or elevated windows. When Windows blocks input, the phone is told | `app.manifest`, `ClientSession.WarnInputBlocked` |
| Cleartext on Android | `cleartextTrafficPermitted=false` | `network_security_config.xml` |

## Known limits
- The installer and APK are **not digitally signed** with a publisher certificate. SmartScreen and Play Protect may warn.
- Anyone with physical access to the unlocked PC can open the pairing window. That is the intended trust model.
- An attacker on the LAN can see that an AND Remote service exists (mDNS) and can try to connect. Pairing still requires the steps above.
- No external security audit or pentest was done. The checks were automated tests, including attack cases: wrong code, MITM, replay, wrong sequence, changed certificate, revocation, and connection from a public IP.
