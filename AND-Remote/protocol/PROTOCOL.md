# Protocolo AND Remote v1

O protocolo liga o app Android (cliente) ao AND Remote Desktop (servidor Windows). Ele funciona somente na rede local.

Implementações de referência:
- Servidor: `windows/src/AndRemote.Core`.
- Cliente: `android/core` (Kotlin) e `tests/AndRemote.Core.Tests/Support.cs` (`TestClient`, em C#).

O vetor de teste compartilhado em `UnitTests.cs` e `CryptoVectorTest.kt` garante que as duas implementações calculam os mesmos valores.

## 1. Transporte

| Item | Valor |
|---|---|
| Conexão | WebSocket sobre TLS 1.2/1.3 (`wss://<ip>:47800/andremote/v1`) |
| Certificado | ECDSA P-256 autoassinado, gerado em cada instalação. A chave privada fica protegida por DPAPI. |
| Identidade do PC | `fp` = SHA-256 do certificado (DER), em hexadecimal minúsculo |
| Descoberta | mDNS/DNS-SD `_andremote._tcp.local`, com TXT `v=1`, `id=<serverId>`, `name=<nome do PC>`, `fp=<fp>` |
| Mensagens | Somente texto, com um objeto JSON por mensagem. O campo `t` indica o tipo. Tamanho máximo de 8 KiB. |
| Origem aceita | Somente endereços privados, de link local, de loopback ou ULA (IPv6). Os demais são recusados antes do TLS. |

Quando o celular encontra o PC por mDNS, ele recebe o `fp` antecipadamente. Esse valor ainda não é confiável: a confiança vem do pareamento (seção 3). Depois de pareado, o celular só aceita aquele certificado (*pinning*). Se o certificado mudar, a conexão é recusada.

Os campos binários são enviados em Base64 padrão, com preenchimento.

## 2. Primitivas criptográficas

- `Lp(a, b, ...)`: concatena cada parte precedida do seu tamanho, em 4 bytes big-endian.
- `Long(x)`: o número em 8 bytes big-endian.
- ECDH P-256. As chaves públicas são pontos não comprimidos de 65 bytes (`04||X||Y`), e cada ponto é validado na curva.
- `HKDF(ikm, salt, info)`: HKDF-SHA256 com saída de 32 bytes.
- `HMAC(k, m)`: HMAC-SHA256.
- Todas as comparações de MAC são feitas em tempo constante.

## 3. Pareamento (primeiro uso)

O pareamento só acontece quando o usuário clica em **Parear novo celular** no PC. Isso abre uma janela de 3 minutos.

```
Celular (did, pkC, nC)                          PC (sid, fp, pkS, nS)
        <────────── hello {v, sid, name, n, pairing:true}
pair_init {did, dn, pk=pkC} ─────────────────>
        <────────── pair_commit {pk=pkS, c}      c = SHA256(Lp("ANDR-v1-commit", pkS, nS))
pair_nonce {n=nC} ───────────────────────────>
        <────────── pair_reveal {n=nS}           o celular confere c
  ambos: Z  = ECDH(pkC, pkS)
         TH = SHA256(Lp("ANDR-v1-pair", fp, sid, did, pkC, pkS, nC, nS))
         SAS = (uint32_be(HMAC(TH, "ANDR-v1-sas")[0..4]) mod 1 000 000), com 6 dígitos
  O PC mostra o SAS. O usuário digita no celular, que compara localmente (3 tentativas).
  Kc = HKDF(Z, TH, "ANDR-v1-confirm")
pair_confirm {m=HMAC(Kc,"client-confirm")} ──>
                                                 O PC confere m e mostra "Permitir / Recusar"
        <────────── pair_ok {m=HMAC(Kc,"server-confirm")}   (somente depois de Permitir)
  Kdev = HKDF(Z, TH, "ANDR-v1-device-key")   (chave do dispositivo, guardada nos dois lados)
```

Propriedades:

- **Sem senha fixa.** Cada par PC–celular deriva uma chave própria (`Kdev`), feita de ECDH efêmero e nonces aleatórios.
- **Proteção contra intermediário.** O compromisso `c` impede que um atacante escolha `pkS`/`nS` depois de ver `nC`. Assim, um atacante ativo tem 1 chance em 10⁶ de acertar o SAS, e o usuário percebe a divergência. O SAS também cobre `fp`, então o certificado pinado é o mesmo que o usuário confirmou.
- **Autorização explícita.** Mesmo com o código correto, o PC só conclui o pareamento depois que o usuário clica em **Permitir**.
- **Limites.**
  - O código vale 120 s.
  - Só um pareamento acontece por vez (`pairing_busy`).
  - 5 falhas em 10 minutos bloqueiam o pareamento por 5 minutos (`pairing_locked`).
  - O PC guarda no máximo 20 celulares.
- **Cancelamento.** `pair_abort` (celular) ou **Recusar** (PC) fazem o PC enviar `err{code:"pair_rejected"}` e encerrar a conexão.

## 4. Autenticação (toda conexão)

```
        <────────── hello {v, sid, name, n=nS, pairing:false}
auth {did, n=nC, ts, m} ─────────────────────>   m = HMAC(Kdev, Lp("ANDR-v1-auth", fp, sid, did, nS, nC, Long(ts)))
        <────────── auth_ok {m=HMAC(Kdev, Lp("ANDR-v1-auth-ok", nS, nC))}
```

- `nS` é novo a cada conexão. Por isso, repetir um `auth` capturado não serve (proteção contra *replay*). `ts` (ms desde a época Unix) precisa estar a até 10 min do relógio do PC.
- O celular confere o `auth_ok`, o que prova que o PC conhece `Kdev`.
- Se a autenticação não terminar em 10 s, a conexão é encerrada. 10 falhas por minuto vindas de um IP bloqueiam esse IP por 2 minutos (`auth_locked`).
- Um dispositivo removido no PC recebe `unknown_device`, e o app apaga o pareamento local.
- Só uma sessão fica ativa por vez. Uma nova conexão autenticada substitui a anterior, que recebe `err{code:"replaced"}`.

## 5. Comandos (sessão autenticada)

Todo comando leva `s`, um número de sequência estritamente crescente. Um `s` repetido ou menor gera `bad_sequence`, e a sessão é encerrada.

| `t` | Campos | Efeito no Windows |
|---|---|---|
| `mv` | `dx`, `dy` (inteiros, \|v\| ≤ 2000) | Move o ponteiro de forma relativa |
| `btn` | `b`: `l`\|`r`\|`m`; `a`: `click`\|`dbl`\|`down`\|`up` | Botões do mouse |
| `scr` | `v`, `h` (unidades de 1/120 de "clique" da roda; \|v\| ≤ 12000) | Roda vertical e horizontal |
| `txt` | `text` (até 1000 caracteres) | Digita texto Unicode (`KEYEVENTF_UNICODE`). `\n` vira Enter e `\t` vira Tab. Outros caracteres de controle são descartados. |
| `key` | `k` (tecla da lista fechada), `m` (lista opcional de `ctrl`, `alt`, `shift`, `win`) | Tecla ou atalho |
| `media` | `a`: `vol_up`, `vol_down`, `mute`, `next`, `prev`, `stop`, `play_pause` | Teclas de mídia |
| `pres` | `a`: `next` (PgDn), `prev` (PgUp), `start` (F5), `end` (Esc) | Apresentação |
| `ping` | — | O PC responde `pong` |
| `unpair` | — | O PC apaga o dispositivo e responde `revoked` |

Teclas aceitas em `key`: `a`–`z`, `0`–`9`, `f1`–`f12`, `enter`, `esc`, `tab`, `backspace`, `space`, `delete`, `insert`, `home`, `end`, `pgup`, `pgdn`, `left`, `up`, `right`, `down`, `win`, `menu`, `printscreen`, `capslock`.

Não existe comando para executar programas, abrir arquivos ou rodar scripts. Qualquer `t` desconhecido, campo inválido ou valor fora da lista gera `err{code:"bad_message"}` e é ignorado.

Regras de desempenho e segurança aplicadas pelo servidor:

- Até 400 mensagens/s por sessão (`rate_limited`).
- Movimentos consecutivos na fila são somados. Movimentos e rolagens com mais de 500 ms de atraso são descartados, para que o ponteiro não "pule" depois de uma falha no Wi-Fi.
- Ao fim da sessão, botões que ficaram pressionados são soltos.
- Sem mensagens por 20 s, a sessão é encerrada. O app envia `ping` a cada 5 s.
- Se o Windows bloquear a entrada (UAC, tela de bloqueio, janela de administrador), o PC envia `warn{code:"input_blocked"}`. O programa não tenta contornar essas proteções.

## 6. Mensagens do PC

| `t` | Significado |
|---|---|
| `err {code, msg}` | Erro. Códigos: `bad_message`, `pairing_closed`, `pairing_busy`, `pairing_locked`, `pair_rejected`, `pair_timeout`, `pair_failed`, `unknown_device`, `auth_failed`, `auth_locked`, `bad_sequence`, `rate_limited`, `timeout`, `not_allowed`, `replaced` |
| `warn {code}` | Aviso sem encerrar a sessão (`input_blocked`) |
| `revoked` | Este celular foi removido; o app apaga o pareamento |
| `bye {reason, msg}` | `user`: o usuário desconectou pelo PC (o app não reconecta sozinho). `shutdown`: o programa foi fechado (o app tenta reconectar). |
| `pong` | Resposta ao `ping` |
