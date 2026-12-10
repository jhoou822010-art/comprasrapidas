using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading.Channels;
using AndRemote.Core.Input;
using AndRemote.Core.Protocol;
using AndRemote.Core.Security;
using Microsoft.Extensions.Logging;

namespace AndRemote.Core.Server;

/// <summary>Uma conexão de um celular: hello → (pareamento) → autenticação → comandos.</summary>
internal sealed partial class ClientSession : IDisposable
{
    private readonly RemoteServer _srv;
    private readonly WebSocket _ws;
    private readonly string _ip;
    private readonly byte[] _nonceS = CryptoUtil.Random(32);
    private readonly CancellationTokenSource _cts = new();
    private readonly SemaphoreSlim _sendLock = new(1, 1);
    private readonly byte[] _receiveBuffer = new byte[ProtocolConstants.MaxMessageBytes];
    private readonly CancellationTokenSource _stopInput = new();
    private readonly Channel<Queued> _inbox = Channel.CreateBounded<Queued>(new BoundedChannelOptions(512)
    {
        SingleReader = true,
        SingleWriter = true,
        FullMode = BoundedChannelFullMode.Wait,
    });
    private Task? _pump;
    private volatile bool _closedNormally;
    private bool _nonceUsed;
    private int _terminated;
    private long _lastWarn;

    public SessionInfo? Info { get; private set; }
    private string? _authenticatedDeviceId; // lido pela bomba de recepção (outra thread)
    private Task? _terminating;

    public ClientSession(RemoteServer server, WebSocket ws, string ip)
    {
        _srv = server;
        _ws = ws;
        _ip = ip;
    }

    [GeneratedRegex("^[A-Za-z0-9-]{8,64}$")]
    private static partial Regex DeviceIdPattern();

    public async Task RunAsync(CancellationToken requestAborted)
    {
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(requestAborted, _cts.Token);
        var ct = linked.Token;
        _pump = Task.Run(() => PumpAsync(ct), CancellationToken.None);

        await SendAsync(Out.Build(MessageTypes.Hello,
            ("v", ProtocolConstants.Version),
            ("sid", _srv.Identity.ServerId),
            ("name", _srv.ComputerName),
            ("n", CryptoUtil.B64(_nonceS)),
            ("pairing", _srv.Gate.IsOpen)), ct).ConfigureAwait(false);

        // Fase 1: pareamento opcional e autenticação obrigatória.
        while (Info is null)
        {
            var msg = await NextAsync(ProtocolConstants.AuthTimeout, ct).ConfigureAwait(false);
            if (msg is null) return;
            switch (msg.Type)
            {
                case MessageTypes.PairInit:
                    if (!await RunPairingAsync(msg, ct).ConfigureAwait(false)) return;
                    break;
                case MessageTypes.Auth:
                    if (!await AuthenticateAsync(msg, ct).ConfigureAwait(false)) return;
                    break;
                default:
                    await FailAsync(ErrorCodes.BadMessage, "Autenticação necessária.", ct).ConfigureAwait(false);
                    return;
            }
        }

        _srv.Logger.LogInformation("Sessão iniciada: {Device} ({Ip})", Info.DeviceName, _ip);
        await RunCommandsAsync(ct).ConfigureAwait(false);
        _srv.Logger.LogInformation("Sessão encerrada: {Device}", Info.DeviceName);
    }

    // ---------------------------------------------------------------- Autenticação

    private async Task<bool> AuthenticateAsync(Message msg, CancellationToken ct)
    {
        if (_srv.Throttle.IsBlocked(_ip))
        {
            await FailAsync(ErrorCodes.AuthLocked, "Muitas tentativas. Aguarde alguns minutos.", ct).ConfigureAwait(false);
            return false;
        }
        var did = msg.Str("did", 64);
        var nonceC = CryptoUtil.FromB64(msg.Str("n"), 32);
        var ts = msg.Long("ts");
        var mac = CryptoUtil.FromB64(msg.Str("m"), 32);
        if (did is null || nonceC is null || ts is null || mac is null || _nonceUsed)
        {
            _srv.Throttle.RecordFailure(_ip);
            await FailAsync(ErrorCodes.BadMessage, "Autenticação inválida.", ct).ConfigureAwait(false);
            return false;
        }
        _nonceUsed = true; // o desafio do servidor vale para uma única tentativa

        var device = _srv.Devices.Find(did);
        if (device is null)
        {
            _srv.Throttle.RecordFailure(_ip);
            await FailAsync(ErrorCodes.UnknownDevice, "Dispositivo não pareado com este computador.", ct).ConfigureAwait(false);
            return false;
        }
        var expected = SessionAuth.ClientMac(device.Key, _srv.Identity.Fingerprint, _srv.Identity.ServerId, did, _nonceS, nonceC, ts.Value);
        var skew = (_srv.Time.GetUtcNow() - DateTimeOffset.FromUnixTimeMilliseconds(ts.Value)).Duration();
        if (!CryptoUtil.FixedTimeEquals(expected, mac) || skew > ProtocolConstants.AuthClockSkew)
        {
            _srv.Throttle.RecordFailure(_ip);
            _srv.Logger.LogWarning("Falha de autenticação de {Ip}", _ip);
            await FailAsync(ErrorCodes.AuthFailed, "Falha na autenticação.", ct).ConfigureAwait(false);
            return false;
        }
        _srv.Throttle.RecordSuccess(_ip);
        _srv.Devices.Touch(did);
        // A sessão passa a ser a ativa antes de confirmar ao celular (revogação/substituição a enxergam de imediato).
        Info = new SessionInfo(did, device.Name, _ip, _srv.Time.GetUtcNow());
        Volatile.Write(ref _authenticatedDeviceId, did);
        _srv.Activate(this);
        await SendAsync(Out.Build(MessageTypes.AuthOk, ("m", CryptoUtil.B64(SessionAuth.ServerMac(device.Key, _nonceS, nonceC)))), ct).ConfigureAwait(false);
        return true;
    }

    // ---------------------------------------------------------------- Pareamento

    private async Task<bool> RunPairingAsync(Message init, CancellationToken ct)
    {
        var did = init.Str("did", 64);
        var name = SanitizeName(init.Str("dn", 128));
        var pkC = CryptoUtil.FromB64(init.Str("pk"), 65);
        if (did is null || !DeviceIdPattern().IsMatch(did) || name is null || pkC is null)
        {
            await FailAsync(ErrorCodes.BadMessage, "Pedido de pareamento inválido.", ct).ConfigureAwait(false);
            return false;
        }

        switch (_srv.Gate.TryBegin())
        {
            case PairingGate.TryBeginResult.Closed:
                await FailAsync(ErrorCodes.PairingClosed, "No computador, abra \"Parear novo dispositivo\" no ícone do AND Remote.", ct).ConfigureAwait(false);
                return false;
            case PairingGate.TryBeginResult.Busy:
                await FailAsync(ErrorCodes.PairingBusy, "Outro pareamento está em andamento.", ct).ConfigureAwait(false);
                return false;
            case PairingGate.TryBeginResult.Locked:
                await FailAsync(ErrorCodes.PairingLocked, "Pareamento bloqueado temporariamente após várias falhas.", ct).ConfigureAwait(false);
                return false;
        }

        var success = false;
        ServerPairing? pairing = null;
        try
        {
            try
            {
                pairing = new ServerPairing(_srv.Identity.Fingerprint, _srv.Identity.ServerId, did, name, pkC);
            }
            catch (CryptographicException)
            {
                await FailAsync(ErrorCodes.BadMessage, "Chave inválida.", ct).ConfigureAwait(false);
                return false;
            }
            await SendAsync(Out.Build(MessageTypes.PairCommit,
                ("pk", CryptoUtil.B64(pairing.ServerPublicKey)),
                ("c", CryptoUtil.B64(pairing.Commitment))), ct).ConfigureAwait(false);

            var nonceMsg = await NextAsync(TimeSpan.FromSeconds(30), ct).ConfigureAwait(false);
            var nonceC = nonceMsg?.Type == MessageTypes.PairNonce ? CryptoUtil.FromB64(nonceMsg.Str("n"), 32) : null;
            if (nonceC is null)
            {
                await FailAsync(ErrorCodes.PairFailed, "Pareamento interrompido.", ct).ConfigureAwait(false);
                return false;
            }
            var nonceS = pairing.AcceptClientNonce(nonceC);
            await SendAsync(Out.Build(MessageTypes.PairReveal, ("n", CryptoUtil.B64(nonceS))), ct).ConfigureAwait(false);

            var expires = _srv.Time.GetUtcNow() + ProtocolConstants.PairingCodeLifetime;
            using var approvalCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            approvalCts.CancelAfter(ProtocolConstants.PairingCodeLifetime);
            _srv.Logger.LogInformation("Pedido de pareamento de {Name} ({Ip})", name, _ip);

            var approvalTask = SafeApprove(new PairingRequest(did, name, _ip, pairing.Code!, expires), approvalCts.Token);
            var confirmTask = NextAsync(ProtocolConstants.PairingCodeLifetime, approvalCts.Token);

            var first = await Task.WhenAny(approvalTask, confirmTask).ConfigureAwait(false);
            if (first == approvalTask && !approvalTask.Result)
            {
                await FailAsync(ErrorCodes.PairRejected, "Pareamento recusado no computador.", ct).ConfigureAwait(false);
                return false;
            }

            var confirm = await confirmTask.ConfigureAwait(false);
            if (confirm is null && !ct.IsCancellationRequested && _srv.Time.GetUtcNow() >= expires)
            {
                await FailAsync(ErrorCodes.PairTimeout, "Tempo do pareamento esgotado.", ct).ConfigureAwait(false);
                return false;
            }
            var mac = confirm?.Type == MessageTypes.PairConfirm ? CryptoUtil.FromB64(confirm.Str("m"), 32) : null;
            if (mac is null || !pairing.VerifyClientConfirm(mac))
            {
                await approvalCts.CancelAsync().ConfigureAwait(false); // fecha a janela de autorização
                await FailAsync(ErrorCodes.PairFailed, "Código não confirmado.", ct).ConfigureAwait(false);
                return false;
            }

            if (!await approvalTask.ConfigureAwait(false))
            {
                var code = _srv.Time.GetUtcNow() >= expires ? ErrorCodes.PairTimeout : ErrorCodes.PairRejected;
                await FailAsync(code, "Pareamento não autorizado no computador.", ct).ConfigureAwait(false);
                return false;
            }

            try
            {
                _srv.Devices.Add(new PairedDevice(did, name, pairing.DeviceKey(), _srv.Time.GetUtcNow(), null));
            }
            catch (InvalidOperationException ex)
            {
                await FailAsync(ErrorCodes.PairFailed, ex.Message, ct).ConfigureAwait(false);
                return false;
            }
            await SendAsync(Out.Build(MessageTypes.PairOk, ("m", CryptoUtil.B64(pairing.ServerConfirm()))), ct).ConfigureAwait(false);
            _srv.Logger.LogInformation("Dispositivo pareado: {Name}", name);
            success = true;
            return true;
        }
        finally
        {
            pairing?.Dispose();
            _srv.Gate.End(success);
        }
    }

    private async Task<bool> SafeApprove(PairingRequest request, CancellationToken ct)
    {
        try
        {
            return await _srv.Approver.ApproveAsync(request, ct).ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            return false;
        }
    }

    private static string? SanitizeName(string? name)
    {
        if (name is null) return null;
        var clean = new string([.. name.Where(c => !char.IsControl(c))]).Trim();
        if (clean.Length > 64) clean = clean[..64];
        return clean.Length == 0 ? null : clean;
    }

    // ---------------------------------------------------------------- Comandos

    private async Task RunCommandsAsync(CancellationToken ct)
    {
        var planner = new InputPlanner();
        var steps = new List<InputStep>(64);
        long lastSeq = 0;
        var windowStart = _srv.Time.GetTimestamp();
        var windowCount = 0;
        try
        {
            while (true)
            {
                Queued item;
                try
                {
                    var next = await NextItemAsync(ProtocolConstants.IdleTimeout, ct).ConfigureAwait(false);
                    if (next is null) break;
                    item = next.Value;
                }
                catch (OperationCanceledException) { break; }

                // Conexão já encerrada de forma anormal ou forçada: o que restar na fila não é executado.
                if (_stopInput.IsCancellationRequested) break;
                if (_inbox.Reader.Completion.IsCompleted && !_closedNormally) break;

                var msg = item.Message;
                if (!CheckSequence(msg, ref lastSeq))
                {
                    await FailAsync(ErrorCodes.BadSequence, "Mensagem repetida ou fora de ordem.", ct).ConfigureAwait(false);
                    break;
                }
                if (_srv.Time.GetElapsedTime(windowStart) >= TimeSpan.FromSeconds(1))
                {
                    windowStart = _srv.Time.GetTimestamp();
                    windowCount = 0;
                }
                if (++windowCount > ProtocolConstants.MaxMessagesPerSecond)
                {
                    await FailAsync(ErrorCodes.RateLimited, "Mensagens demais.", ct).ConfigureAwait(false);
                    break;
                }

                switch (msg.Type)
                {
                    case MessageTypes.Ping:
                        await SendAsync(Out.Build(MessageTypes.Pong, ("s", lastSeq)), ct).ConfigureAwait(false);
                        continue;
                    case MessageTypes.Unpair:
                        // O próprio celular pediu para ser esquecido: confirma com "revoked" e encerra.
                        Interlocked.Exchange(ref _terminated, 1);
                        await _stopInput.CancelAsync().ConfigureAwait(false);
                        _srv.Devices.Remove(Info!.DeviceId);
                        await SendAsync(Out.Build(MessageTypes.Revoked), ct).ConfigureAwait(false);
                        return;
                }

                // Movimento/rolagem parado na fila (rede travou) é descartado em vez de "pular" o cursor depois.
                if (msg.Type is MessageTypes.Move or MessageTypes.Scroll && _srv.Time.GetElapsedTime(item.Received) > StaleAfter)
                    continue;

                steps.Clear();
                var ok = planner.TryPlan(msg, steps);
                if (ok && msg.Type == MessageTypes.Move)
                {
                    // Agrupa movimentos consecutivos que já chegaram em um único evento.
                    while (ok && _inbox.Reader.TryPeek(out var peek) && peek.Message.Type == MessageTypes.Move && !_stopInput.IsCancellationRequested)
                    {
                        if (!CheckSequence(peek.Message, ref lastSeq)) break; // tratado na próxima volta
                        _inbox.Reader.TryRead(out _);
                        windowCount++;
                        ok = planner.TryPlan(peek.Message, steps);
                    }
                    if (ok && steps.Count > 1)
                    {
                        long sx = 0, sy = 0;
                        foreach (var st in steps) { sx += st.X; sy += st.Y; }
                        steps.Clear();
                        steps.Add(InputStep.Move((int)Math.Clamp(sx, -20000, 20000), (int)Math.Clamp(sy, -20000, 20000)));
                    }
                }
                if (!ok)
                {
                    await FailAsync(ErrorCodes.BadMessage, $"Comando inválido: {msg.Type}", ct).ConfigureAwait(false);
                    break;
                }
                if (steps.Count == 0 || _stopInput.IsCancellationRequested) continue;
                var sent = _srv.Sink.Send(steps.ToArray());
                if (sent < steps.Count) WarnInputBlocked();
            }
        }
        finally
        {
            var release = new List<InputStep>();
            planner.ReleaseAll(release);
            if (release.Count > 0) _srv.Sink.Send(release.ToArray());
        }
    }

    private static bool CheckSequence(Message msg, ref long lastSeq)
    {
        var seq = msg.Long("s");
        if (seq is null || seq <= lastSeq) return false;
        lastSeq = seq.Value;
        return true;
    }

    private readonly record struct Queued(Message Message, long Received);

    private static readonly TimeSpan StaleAfter = TimeSpan.FromMilliseconds(500);

    private void WarnInputBlocked()
    {
        var now = Environment.TickCount64;
        if (now - Interlocked.Read(ref _lastWarn) < 5000) return;
        Interlocked.Exchange(ref _lastWarn, now);
        _srv.Logger.LogWarning("O Windows bloqueou a entrada (janela elevada ou tela segura).");
        _ = SendAsync(Out.Build("warn", ("code", "input_blocked"),
            ("msg", "O Windows bloqueou o comando (janela de administrador ou tela protegida).")), _cts.Token);
    }

    // ---------------------------------------------------------------- Transporte

    /// <summary>Única leitora do socket: decodifica as mensagens e as coloca na fila de entrada.</summary>
    private async Task PumpAsync(CancellationToken ct)
    {
        try
        {
            while (!ct.IsCancellationRequested)
            {
                var total = 0;
                while (true)
                {
                    if (total >= _receiveBuffer.Length)
                    {
                        await FailAsync(ErrorCodes.BadMessage, "Mensagem grande demais.", ct).ConfigureAwait(false);
                        return;
                    }
                    var r = await _ws.ReceiveAsync(_receiveBuffer.AsMemory(total), ct).ConfigureAwait(false);
                    if (r.MessageType == WebSocketMessageType.Close)
                    {
                        _closedNormally = true;
                        await CloseAsync(WebSocketCloseStatus.NormalClosure, CancellationToken.None).ConfigureAwait(false);
                        return;
                    }
                    if (r.MessageType != WebSocketMessageType.Text)
                    {
                        await FailAsync(ErrorCodes.BadMessage, "Somente mensagens de texto.", ct).ConfigureAwait(false);
                        return;
                    }
                    total += r.Count;
                    if (r.EndOfMessage) break;
                }
                var msg = Message.TryParse(_receiveBuffer.AsSpan(0, total));
                if (msg is null)
                {
                    await FailAsync(ErrorCodes.BadMessage, "Mensagem inválida.", ct).ConfigureAwait(false);
                    return;
                }
                // "unpair" vale na hora em que chega: se outra conexão substituir esta sessão antes de a fila ser
                // processada, o pedido do celular para ser esquecido não pode se perder junto com a fila.
                if (msg.Type == MessageTypes.Unpair && Volatile.Read(ref _authenticatedDeviceId) is { } did)
                    _srv.Devices.Remove(did);
                if (!_inbox.Writer.TryWrite(new Queued(msg, _srv.Time.GetTimestamp())))
                {
                    await FailAsync(ErrorCodes.RateLimited, "Fila de comandos cheia.", ct).ConfigureAwait(false);
                    return;
                }
            }
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or ObjectDisposedException or IOException)
        {
        }
        finally
        {
            _inbox.Writer.TryComplete();
        }
    }

    /// <summary>Próximo item da fila; null se a conexão terminou. Envia "timeout" e fecha se nada chegar a tempo.</summary>
    private async Task<Queued?> NextItemAsync(TimeSpan timeout, CancellationToken ct)
    {
        if (_inbox.Reader.TryRead(out var ready)) return ready;
        using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeoutCts.CancelAfter(timeout);
        try
        {
            while (await _inbox.Reader.WaitToReadAsync(timeoutCts.Token).ConfigureAwait(false))
                if (_inbox.Reader.TryRead(out var item)) return item;
            return null;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            await FailAsync(ErrorCodes.Timeout, "Tempo esgotado.", CancellationToken.None).ConfigureAwait(false);
            return null;
        }
    }

    private async Task<Message?> NextAsync(TimeSpan timeout, CancellationToken ct)
    {
        try
        {
            return (await NextItemAsync(timeout, ct).ConfigureAwait(false))?.Message;
        }
        catch (OperationCanceledException)
        {
            return null;
        }
    }

    private async Task SendAsync(byte[] payload, CancellationToken ct)
    {
        await _sendLock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (_ws.State == WebSocketState.Open)
                await _ws.SendAsync(payload, WebSocketMessageType.Text, true, ct).ConfigureAwait(false);
        }
        finally
        {
            _sendLock.Release();
        }
    }

    private async Task FailAsync(string code, string message, CancellationToken ct)
    {
        await _stopInput.CancelAsync().ConfigureAwait(false);
        try
        {
            using var t = CancellationTokenSource.CreateLinkedTokenSource(ct);
            t.CancelAfter(TimeSpan.FromSeconds(2));
            await SendAsync(Out.Error(code, message), t.Token).ConfigureAwait(false);
            await CloseAsync(WebSocketCloseStatus.PolicyViolation, t.Token).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or ObjectDisposedException)
        {
        }
    }

    private async Task CloseAsync(WebSocketCloseStatus status, CancellationToken ct)
    {
        await _sendLock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (_ws.State is WebSocketState.Open or WebSocketState.CloseReceived)
                await _ws.CloseOutputAsync(status, null, ct).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or ObjectDisposedException)
        {
        }
        finally
        {
            _sendLock.Release();
        }
    }

    /// <summary>
    /// Encerra a sessão a partir de outra thread (revogação, desconexão pelo usuário, substituição): para de executar
    /// comandos na hora, envia a mensagem final e conclui o fechamento do WebSocket.
    /// </summary>
    public void Terminate(byte[] finalMessage)
    {
        if (Interlocked.Exchange(ref _terminated, 1) == 1) return;
        try { _stopInput.Cancel(); } catch (ObjectDisposedException) { return; }
        _terminating = Task.Run(async () =>
        {
            try
            {
                using var t = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                await SendAsync(finalMessage, t.Token).ConfigureAwait(false);
                await CloseAsync(WebSocketCloseStatus.NormalClosure, t.Token).ConfigureAwait(false);
                // Aguarda o celular confirmar o fechamento; se não confirmar, derruba a conexão.
                if (_pump is not null) await _pump.WaitAsync(TimeSpan.FromSeconds(2)).ConfigureAwait(false);
            }
            catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or ObjectDisposedException or TimeoutException)
            {
            }
            finally
            {
                try { await _cts.CancelAsync().ConfigureAwait(false); } catch (ObjectDisposedException) { }
            }
        });
    }

    /// <summary>Chamado ao fim: espera o handshake de fechamento (até 1 s) para que a última mensagem chegue ao celular.</summary>
    public async Task FinishAsync()
    {
        // Se Terminate está enviando a mensagem final (revoked/bye/replaced), ela precisa sair antes do fechamento.
        if (Volatile.Read(ref _terminating) is { } terminating)
        {
            try { await terminating.WaitAsync(TimeSpan.FromSeconds(3)).ConfigureAwait(false); }
            catch (TimeoutException) { }
        }
        await CloseAsync(WebSocketCloseStatus.NormalClosure, CancellationToken.None).ConfigureAwait(false);
        if (_pump is null) return;
        try { await _pump.WaitAsync(TimeSpan.FromSeconds(1)).ConfigureAwait(false); }
        catch (TimeoutException) { }
    }

    public void Dispose()
    {
        Interlocked.Exchange(ref _terminated, 1);
        _cts.Cancel();
        _stopInput.Cancel();
        _cts.Dispose();
        _stopInput.Dispose();
        _sendLock.Dispose();
    }
}
