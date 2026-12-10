using System.Net.Security;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using AndRemote.Core.Input;
using AndRemote.Core.Security;
using AndRemote.Core.Server;

namespace AndRemote.Core.Tests;

/// <summary>Protetor de teste: embaralha os bytes para provar que a chave não vai em texto puro para o disco.</summary>
public sealed class TestProtector : ISecretProtector
{
    private static readonly byte[] Marker = "TP1:"u8.ToArray();
    public byte[] Protect(byte[] data) => [.. Marker, .. data.Select(b => (byte)(b ^ 0x5A)).Reverse()];
    public byte[] Unprotect(byte[] data)
    {
        if (!data.AsSpan(0, 4).SequenceEqual(Marker)) throw new CryptographicException("marcador");
        return [.. data.Skip(4).Reverse().Select(b => (byte)(b ^ 0x5A))];
    }
}

public sealed class RecordingSink : IInputSink
{
    private readonly List<InputStep> _steps = [];
    private readonly SemaphoreSlim _signal = new(0);
    public int AcceptLimit { get; set; } = int.MaxValue;
    /// <summary>Atraso por chamada, para simular o Windows ocupado e manter comandos parados na fila.</summary>
    public int DelayMs { get; set; }

    public int Send(ReadOnlySpan<InputStep> steps)
    {
        lock (_steps) _steps.AddRange(steps.ToArray());
        _signal.Release();
        if (DelayMs > 0) Thread.Sleep(DelayMs);
        return Math.Min(steps.Length, AcceptLimit);
    }

    public List<InputStep> Snapshot()
    {
        lock (_steps) return [.. _steps];
    }

    public void Clear()
    {
        lock (_steps) _steps.Clear();
    }

    public async Task<List<InputStep>> WaitForAsync(Func<List<InputStep>, bool> predicate, int timeoutMs = 5000)
    {
        var deadline = Environment.TickCount64 + timeoutMs;
        while (true)
        {
            var snap = Snapshot();
            if (predicate(snap)) return snap;
            var left = deadline - Environment.TickCount64;
            if (left <= 0) throw new TimeoutException("Eventos esperados não chegaram: " + string.Join(", ", snap));
            await _signal.WaitAsync(TimeSpan.FromMilliseconds(Math.Min(left, 100)));
        }
    }
}

public sealed class TestApprover : IPairingApprover
{
    public Func<PairingRequest, CancellationToken, Task<bool>> Behavior { get; set; } = (_, _) => Task.FromResult(true);
    public List<PairingRequest> Requests { get; } = [];
    public bool WasCancelled { get; private set; }

    public async Task<bool> ApproveAsync(PairingRequest request, CancellationToken cancellationToken)
    {
        lock (Requests) Requests.Add(request);
        try
        {
            return await Behavior(request, cancellationToken);
        }
        catch (OperationCanceledException)
        {
            WasCancelled = true;
            throw;
        }
    }
}

/// <summary>Servidor real (Kestrel + TLS) em porta dinâmica com armazenamento em pasta temporária.</summary>
public sealed class ServerFixture : IAsyncDisposable
{
    public string Dir { get; } = Directory.CreateTempSubdirectory("andremote-test-").FullName;
    public TestProtector Protector { get; } = new();
    public ServerIdentity Identity { get; }
    public DeviceStore Devices { get; }
    public PairingGate Gate { get; } = new();
    public TestApprover Approver { get; } = new();
    public RecordingSink Sink { get; } = new();
    public RemoteServer Server { get; }

    private ServerFixture()
    {
        Identity = ServerIdentity.LoadOrCreate(Path.Combine(Dir, "identity.json"), Protector);
        Devices = new DeviceStore(Path.Combine(Dir, "devices.json"), Protector);
        Server = new RemoteServer(new ServerOptions { Port = 0, ComputerName = "PC-Teste" }, Identity, Devices, Gate, Approver, Sink);
    }

    public static async Task<ServerFixture> StartAsync()
    {
        var f = new ServerFixture();
        await f.Server.StartAsync();
        return f;
    }

    public int Port => Server.Port;

    public async ValueTask DisposeAsync()
    {
        await Server.DisposeAsync();
        Identity.Dispose();
        try { Directory.Delete(Dir, true); } catch (IOException) { }
    }
}

/// <summary>
/// Cliente de referência em C#, escrito a partir de protocol/PROTOCOL.md (o app Android implementa o mesmo em Kotlin).
/// </summary>
public sealed class TestClient : IAsyncDisposable
{
    private readonly ClientWebSocket _ws = new();
    private long _seq;
    public byte[]? ServerFingerprint { get; private set; }
    public JsonElement Hello { get; private set; }
    public byte[] HelloNonce => Convert.FromBase64String(Hello.GetProperty("n").GetString()!);
    public string ServerId => Hello.GetProperty("sid").GetString()!;

    public static async Task<TestClient> ConnectAsync(int port, byte[]? pinnedFingerprint = null)
    {
        var c = new TestClient();
        c._ws.Options.RemoteCertificateValidationCallback = (_, cert, _, _) =>
        {
            var fp = SHA256.HashData(cert!.GetRawCertData());
            c.ServerFingerprint = fp;
            return pinnedFingerprint is null || fp.AsSpan().SequenceEqual(pinnedFingerprint);
        };
        using var t = new CancellationTokenSource(5000);
        await c._ws.ConnectAsync(new Uri($"wss://127.0.0.1:{port}/andremote/v1"), t.Token);
        c.Hello = await c.ReceiveAsync();
        Assert.Equal("hello", c.Hello.GetProperty("t").GetString());
        return c;
    }

    public WebSocketState State => _ws.State;

    public async Task SendRawAsync(string json)
    {
        await _ws.SendAsync(Encoding.UTF8.GetBytes(json), WebSocketMessageType.Text, true, CancellationToken.None);
    }

    public Task SendAsync(Dictionary<string, object?> fields) => SendRawAsync(JsonSerializer.Serialize(fields));

    /// <summary>Envia um comando de sessão com número de sequência crescente.</summary>
    public Task CmdAsync(string type, Dictionary<string, object?>? fields = null)
    {
        var d = new Dictionary<string, object?>(fields ?? []) { ["t"] = type, ["s"] = ++_seq };
        return SendAsync(d);
    }

    public async Task<JsonElement> ReceiveAsync(int timeoutMs = 5000)
    {
        var buf = new byte[16 * 1024];
        var total = 0;
        using var t = new CancellationTokenSource(timeoutMs);
        while (true)
        {
            var r = await _ws.ReceiveAsync(buf.AsMemory(total), t.Token);
            if (r.MessageType == WebSocketMessageType.Close) throw new WebSocketException("fechado");
            total += r.Count;
            if (r.EndOfMessage) break;
        }
        return JsonDocument.Parse(buf.AsMemory(0, total)).RootElement.Clone();
    }

    /// <summary>Espera o servidor fechar a conexão; devolve a última mensagem recebida antes disso.</summary>
    public async Task<JsonElement?> ReceiveUntilClosedAsync(int timeoutMs = 5000)
    {
        JsonElement? last = null;
        try
        {
            while (true) last = await ReceiveAsync(timeoutMs);
        }
        catch (WebSocketException) { }
        catch (OperationCanceledException) { throw new TimeoutException("Servidor não fechou a conexão."); }
        return last;
    }

    public sealed record PairResult(byte[] DeviceKey, string Code);

    /// <summary>Executa o pareamento. <paramref name="typeCode"/> simula o usuário digitando o código visto no PC.</summary>
    public async Task<PairResult> PairAsync(string deviceId, string name, Func<string, string>? typeCode = null)
    {
        using var ecdh = CryptoUtil.NewEcdh();
        var pkC = CryptoUtil.ExportRawPublicKey(ecdh);
        await SendAsync(new() { ["t"] = "pair_init", ["did"] = deviceId, ["dn"] = name, ["pk"] = Convert.ToBase64String(pkC) });
        var commit = await ReceiveAsync();
        if (commit.GetProperty("t").GetString() != "pair_commit") throw new PairingFailed(commit);
        var pkS = Convert.FromBase64String(commit.GetProperty("pk").GetString()!);
        var c = Convert.FromBase64String(commit.GetProperty("c").GetString()!);
        var nC = CryptoUtil.Random(32);
        await SendAsync(new() { ["t"] = "pair_nonce", ["n"] = Convert.ToBase64String(nC) });
        var reveal = await ReceiveAsync();
        if (reveal.GetProperty("t").GetString() != "pair_reveal") throw new PairingFailed(reveal);
        var nS = Convert.FromBase64String(reveal.GetProperty("n").GetString()!);
        Assert.Equal(c, CryptoUtil.Sha256(CryptoUtil.Lp(CryptoUtil.Utf8("ANDR-v1-commit"), pkS, nS)));

        var th = ServerPairing.TranscriptHash(ServerFingerprint!, ServerId, deviceId, pkC, pkS, nC, nS);
        var sas = CryptoUtil.ComputeSas(th);
        var typed = typeCode?.Invoke(sas) ?? sas;
        var z = CryptoUtil.DeriveRawSecret(ecdh, pkS);
        var kConf = CryptoUtil.Hkdf(z, th, CryptoUtil.Utf8("ANDR-v1-confirm"));
        if (typed != sas)
        {
            await SendAsync(new() { ["t"] = "pair_abort", ["r"] = "code_mismatch" });
            throw new PairingFailed(null);
        }
        await SendAsync(new() { ["t"] = "pair_confirm", ["m"] = Convert.ToBase64String(CryptoUtil.HmacSha256(kConf, CryptoUtil.Utf8("client-confirm"))) });
        var ok = await ReceiveAsync(15000);
        if (ok.GetProperty("t").GetString() != "pair_ok") throw new PairingFailed(ok);
        Assert.Equal(CryptoUtil.HmacSha256(kConf, CryptoUtil.Utf8("server-confirm")), Convert.FromBase64String(ok.GetProperty("m").GetString()!));
        return new PairResult(CryptoUtil.Hkdf(z, th, CryptoUtil.Utf8("ANDR-v1-device-key")), sas);
    }

    public Dictionary<string, object?> BuildAuth(string deviceId, byte[] key, long? ts = null)
    {
        var nC = CryptoUtil.Random(32);
        var t = ts ?? DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var mac = SessionAuth.ClientMac(key, ServerFingerprint!, ServerId, deviceId, HelloNonce, nC, t);
        return new() { ["t"] = "auth", ["did"] = deviceId, ["n"] = Convert.ToBase64String(nC), ["ts"] = t, ["m"] = Convert.ToBase64String(mac) };
    }

    public async Task<JsonElement> AuthAsync(string deviceId, byte[] key)
    {
        var auth = BuildAuth(deviceId, key);
        await SendAsync(auth);
        var r = await ReceiveAsync();
        if (r.GetProperty("t").GetString() == "auth_ok")
        {
            var expected = SessionAuth.ServerMac(key, HelloNonce, Convert.FromBase64String((string)auth["n"]!));
            Assert.Equal(expected, Convert.FromBase64String(r.GetProperty("m").GetString()!));
        }
        return r;
    }

    public async ValueTask DisposeAsync()
    {
        try
        {
            if (_ws.State == WebSocketState.Open)
            {
                using var t = new CancellationTokenSource(1000);
                await _ws.CloseAsync(WebSocketCloseStatus.NormalClosure, null, t.Token);
            }
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException) { }
        _ws.Dispose();
    }
}

public sealed class PairingFailed(JsonElement? message) : Exception("Pareamento falhou: " + message)
{
    public JsonElement? Response { get; } = message;
    public string? Code => Response?.TryGetProperty("code", out var c) == true ? c.GetString() : null;
}
