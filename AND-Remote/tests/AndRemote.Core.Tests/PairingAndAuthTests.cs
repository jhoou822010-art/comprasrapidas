using System.Text;
using AndRemote.Core.Security;

namespace AndRemote.Core.Tests;

/// <summary>Pareamento e autenticação ponta a ponta sobre WSS real (Kestrel + TLS em 127.0.0.1).</summary>
public class PairingAndAuthTests
{
    private const string Did = "a1b2c3d4-0000-4000-8000-000000000001";

    [Fact]
    public async Task Pairing_succeeds_with_code_and_explicit_approval_then_auth_works()
    {
        await using var f = await ServerFixture.StartAsync();
        f.Gate.Open();
        await using var c = await TestClient.ConnectAsync(f.Port);
        Assert.True(c.Hello.GetProperty("pairing").GetBoolean());
        Assert.Equal(f.Identity.Fingerprint, c.ServerFingerprint);

        var result = await c.PairAsync(Did, "Pixel de Teste");

        var req = Assert.Single(f.Approver.Requests);
        Assert.Equal(result.Code, req.Code);          // o PC mostrou o mesmo código que o celular calculou
        Assert.Matches("^[0-9]{6}$", req.Code);
        Assert.Equal("Pixel de Teste", req.DeviceName);
        var stored = f.Devices.Find(Did);
        Assert.NotNull(stored);
        Assert.Equal(result.DeviceKey, stored.Key);   // as duas pontas derivaram a mesma chave
        Assert.False(f.Gate.IsOpen);                  // sucesso fecha a janela de pareamento

        // Mesma conexão: autentica com o desafio do hello.
        var auth = await c.AuthAsync(Did, result.DeviceKey);
        Assert.Equal("auth_ok", auth.GetProperty("t").GetString());
        Assert.Equal(Did, f.Server.ActiveSession?.DeviceId);
    }

    [Fact]
    public async Task Device_key_is_not_written_in_plain_text()
    {
        await using var f = await ServerFixture.StartAsync();
        f.Gate.Open();
        await using var c = await TestClient.ConnectAsync(f.Port);
        var r = await c.PairAsync(Did, "Celular");
        var file = await File.ReadAllTextAsync(Path.Combine(f.Dir, "devices.json"));
        Assert.DoesNotContain(Convert.ToBase64String(r.DeviceKey), file, StringComparison.Ordinal);
        // E é recarregada corretamente do disco.
        var reloaded = new DeviceStore(Path.Combine(f.Dir, "devices.json"), f.Protector);
        Assert.Equal(r.DeviceKey, reloaded.Find(Did)!.Key);
    }

    [Fact]
    public async Task Pairing_refused_when_pairing_window_is_closed()
    {
        await using var f = await ServerFixture.StartAsync();
        await using var c = await TestClient.ConnectAsync(f.Port);
        Assert.False(c.Hello.GetProperty("pairing").GetBoolean());
        var ex = await Assert.ThrowsAsync<PairingFailed>(() => c.PairAsync(Did, "X"));
        Assert.Equal("pairing_closed", ex.Code);
        Assert.Empty(f.Approver.Requests);
        Assert.Empty(f.Devices.All);
    }

    [Fact]
    public async Task Pairing_rejected_on_computer_is_not_stored()
    {
        await using var f = await ServerFixture.StartAsync();
        f.Gate.Open();
        f.Approver.Behavior = (_, _) => Task.FromResult(false);
        await using var c = await TestClient.ConnectAsync(f.Port);
        var ex = await Assert.ThrowsAsync<PairingFailed>(() => c.PairAsync(Did, "X"));
        Assert.Equal("pair_rejected", ex.Code);
        Assert.Empty(f.Devices.All);
    }

    [Fact]
    public async Task Wrong_code_typed_on_phone_aborts_and_closes_approval_dialog()
    {
        await using var f = await ServerFixture.StartAsync();
        f.Gate.Open();
        f.Approver.Behavior = async (_, ct) => { await Task.Delay(Timeout.Infinite, ct); return true; };
        await using var c = await TestClient.ConnectAsync(f.Port);
        await Assert.ThrowsAsync<PairingFailed>(() => c.PairAsync(Did, "X", sas => sas == "000000" ? "111111" : "000000"));
        await c.ReceiveUntilClosedAsync();
        Assert.Empty(f.Devices.All);
        await WaitUntil(() => f.Approver.WasCancelled);
    }

    [Fact]
    public async Task Pairing_locks_after_repeated_failures()
    {
        await using var f = await ServerFixture.StartAsync();
        f.Gate.Open();
        f.Approver.Behavior = (_, _) => Task.FromResult(false);
        for (var i = 0; i < PairingGate.MaxFailures; i++)
        {
            await using var c = await TestClient.ConnectAsync(f.Port);
            await Assert.ThrowsAsync<PairingFailed>(() => c.PairAsync(Did, "X"));
            await c.ReceiveUntilClosedAsync();
        }
        Assert.True(f.Gate.IsLocked);
        f.Gate.Open(); // mesmo reabrindo, continua bloqueado
        await using var last = await TestClient.ConnectAsync(f.Port);
        var ex = await Assert.ThrowsAsync<PairingFailed>(() => last.PairAsync(Did, "X"));
        Assert.Equal("pairing_locked", ex.Code);
    }

    [Fact]
    public async Task Auth_with_unknown_device_is_refused()
    {
        await using var f = await ServerFixture.StartAsync();
        await using var c = await TestClient.ConnectAsync(f.Port);
        var r = await c.AuthAsync(Did, new byte[32]);
        Assert.Equal("unknown_device", r.GetProperty("code").GetString());
        Assert.Null(f.Server.ActiveSession);
    }

    [Fact]
    public async Task Auth_with_wrong_key_is_refused()
    {
        await using var f = await PairedFixture();
        await using var c = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint);
        var r = await c.AuthAsync(Did, Encoding.UTF8.GetBytes("chave-errada-chave-errada-chave!"));
        Assert.Equal("auth_failed", r.GetProperty("code").GetString());
    }

    [Fact]
    public async Task Replayed_auth_message_from_previous_connection_is_refused()
    {
        await using var f = await PairedFixture();
        var key = f.Devices.Find(Did)!.Key;
        Dictionary<string, object?> captured;
        await using (var c1 = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint))
        {
            captured = c1.BuildAuth(Did, key);
            await c1.SendAsync(captured);
            Assert.Equal("auth_ok", (await c1.ReceiveAsync()).GetProperty("t").GetString());
        }
        // Um atacante que gravou a mensagem tenta reutilizá-la: o desafio (nonce) do servidor mudou.
        await using var c2 = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint);
        await c2.SendAsync(captured);
        Assert.Equal("auth_failed", (await c2.ReceiveAsync()).GetProperty("code").GetString());
    }

    [Fact]
    public async Task Auth_with_stale_timestamp_is_refused()
    {
        await using var f = await PairedFixture();
        await using var c = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint);
        await c.SendAsync(c.BuildAuth(Did, f.Devices.Find(Did)!.Key, DateTimeOffset.UtcNow.AddHours(-2).ToUnixTimeMilliseconds()));
        Assert.Equal("auth_failed", (await c.ReceiveAsync()).GetProperty("code").GetString());
    }

    [Fact]
    public async Task Auth_is_throttled_per_ip_after_many_failures()
    {
        await using var f = await PairedFixture();
        for (var i = 0; i < AuthThrottle.MaxFailuresPerWindow; i++)
        {
            await using var c = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint);
            await c.AuthAsync(Did, new byte[32]);
        }
        await using var last = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint);
        var r = await last.AuthAsync(Did, f.Devices.Find(Did)!.Key); // até a chave certa é bloqueada por um tempo
        Assert.Equal("auth_locked", r.GetProperty("code").GetString());
    }

    [Fact]
    public async Task Commands_before_auth_are_refused()
    {
        await using var f = await ServerFixture.StartAsync();
        await using var c = await TestClient.ConnectAsync(f.Port);
        await c.CmdAsync("mv", new() { ["dx"] = 10, ["dy"] = 10 });
        var last = await c.ReceiveUntilClosedAsync();
        Assert.Equal("bad_message", last!.Value.GetProperty("code").GetString());
        Assert.Empty(f.Sink.Snapshot());
    }

    [Fact]
    public async Task Pinned_client_rejects_a_different_server_certificate()
    {
        await using var f = await ServerFixture.StartAsync();
        var otherFingerprint = new byte[32];
        await Assert.ThrowsAnyAsync<Exception>(() => TestClient.ConnectAsync(f.Port, otherFingerprint));
    }

    [Fact]
    public void Man_in_the_middle_produces_a_different_code()
    {
        // O celular vê o certificado do intermediário; o PC calcula com o seu. Mesmo com os demais valores iguais,
        // os códigos de 6 dígitos diferem, e o usuário percebe ao digitar.
        var pk = new byte[65]; var n = new byte[32];
        var fpReal = CryptoUtil.Sha256("real"u8.ToArray());
        var fpMitm = CryptoUtil.Sha256("mitm"u8.ToArray());
        var real = CryptoUtil.ComputeSas(ServerPairing.TranscriptHash(fpReal, "sid", Did, pk, pk, n, n));
        var mitm = CryptoUtil.ComputeSas(ServerPairing.TranscriptHash(fpMitm, "sid", Did, pk, pk, n, n));
        Assert.NotEqual(real, mitm);
    }

    [Fact]
    public async Task Identity_persists_and_is_unique_per_installation()
    {
        var dir1 = Directory.CreateTempSubdirectory().FullName;
        var dir2 = Directory.CreateTempSubdirectory().FullName;
        var p = new TestProtector();
        using var a = ServerIdentity.LoadOrCreate(Path.Combine(dir1, "id.json"), p);
        using var a2 = ServerIdentity.LoadOrCreate(Path.Combine(dir1, "id.json"), p);
        using var b = ServerIdentity.LoadOrCreate(Path.Combine(dir2, "id.json"), p);
        Assert.Equal(a.ServerId, a2.ServerId);
        Assert.Equal(a.Fingerprint, a2.Fingerprint);
        Assert.NotEqual(a.ServerId, b.ServerId);
        Assert.NotEqual(a.Fingerprint, b.Fingerprint);
        Assert.True(a.Certificate.HasPrivateKey);
        await Task.CompletedTask;
    }

    internal static async Task<ServerFixture> PairedFixture()
    {
        var f = await ServerFixture.StartAsync();
        f.Gate.Open();
        await using var c = await TestClient.ConnectAsync(f.Port);
        await c.PairAsync(Did, "Celular");
        return f;
    }

    internal static async Task WaitUntil(Func<bool> cond, int timeoutMs = 5000)
    {
        var end = Environment.TickCount64 + timeoutMs;
        while (!cond())
        {
            if (Environment.TickCount64 > end) throw new TimeoutException();
            await Task.Delay(20);
        }
    }

    public const string DeviceId = Did;
}
