using System.Net;
using System.Net.Sockets;
using AndRemote.Core.Discovery;
using Dns = AndRemote.Core.Discovery.Dns;
using AndRemote.Core.Input;
using AndRemote.Core.Protocol;
using AndRemote.Core.Security;
using AndRemote.Core.Server;

namespace AndRemote.Core.Tests;

public class CryptoTests
{
    [Fact]
    public void Hkdf_matches_rfc5869_test_case_1()
    {
        var ikm = Convert.FromHexString("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b");
        var salt = Convert.FromHexString("000102030405060708090a0b0c");
        var info = Convert.FromHexString("f0f1f2f3f4f5f6f7f8f9");
        var okm = CryptoUtil.Hkdf(ikm, salt, info, 42);
        Assert.Equal("3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865", CryptoUtil.Hex(okm));
    }

    [Fact]
    public void Shared_test_vector_with_android()
    {
        // O mesmo vetor está em android/core (CryptoVectorTest.kt): garante que Kotlin e C# calculam igual.
        byte[] fp = [.. Enumerable.Range(0, 32).Select(i => (byte)i)];
        byte[] pk = [.. Enumerable.Range(0, 65).Select(i => (byte)(i * 3))];
        byte[] n = [.. Enumerable.Range(0, 32).Select(i => (byte)(255 - i))];
        var th = ServerPairing.TranscriptHash(fp, "sid-1", "did-1", pk, pk, n, n);
        Assert.Equal(VectorTh, CryptoUtil.Hex(th));
        Assert.Equal(VectorSas, CryptoUtil.ComputeSas(th));
        var key = CryptoUtil.Hkdf(th, n, CryptoUtil.Utf8("ANDR-v1-device-key"));
        Assert.Equal(VectorAuth, CryptoUtil.Hex(SessionAuth.ClientMac(key, fp, "sid-1", "did-1", n, fp, 1_700_000_000_000)));
    }

    private const string VectorTh = "00504ccc0d99dcbb78d8d801ab492d9161db4f5aea8c0970e3612c8189bc90a6";
    private const string VectorSas = "926343";
    private const string VectorAuth = "c5c0ff7771e815471a0bdd84c6113603c256976cd6c34514ba2437d1203e7d46";

    [Fact]
    public void Ecdh_agreement_works_with_raw_public_keys()
    {
        using var a = CryptoUtil.NewEcdh();
        using var b = CryptoUtil.NewEcdh();
        var za = CryptoUtil.DeriveRawSecret(a, CryptoUtil.ExportRawPublicKey(b));
        var zb = CryptoUtil.DeriveRawSecret(b, CryptoUtil.ExportRawPublicKey(a));
        Assert.Equal(za, zb);
        Assert.Equal(32, za.Length);
    }

    [Fact]
    public void Invalid_curve_point_is_rejected()
    {
        var bogus = new byte[65];
        bogus[0] = 4;
        bogus[64] = 1;
        Assert.ThrowsAny<System.Security.Cryptography.CryptographicException>(() => CryptoUtil.ImportRawPublicKey(bogus));
    }
}

public class PlannerTests
{
    private static List<InputStep> Plan(string json, InputPlanner? p = null)
    {
        var steps = new List<InputStep>();
        Assert.True((p ?? new InputPlanner()).TryPlan(Message.TryParse(System.Text.Encoding.UTF8.GetBytes(json))!, steps));
        return steps;
    }

    [Fact]
    public void Newline_and_tab_in_text_become_enter_and_tab()
    {
        var steps = Plan("""{"t":"txt","text":"a\r\nb\tc"}""");
        Assert.Equal(new[] { 'a', 'b', 'c' }, steps.Where(s => s.Kind == StepKind.Unicode && !s.Up).Select(s => s.Char));
        Assert.Equal(new ushort[] { 0x0D, 0x09 }, steps.Where(s => s.Kind == StepKind.Key && !s.Up).Select(s => s.Vk));
    }

    [Fact]
    public void Arrow_keys_are_extended()
    {
        Assert.All(Plan("""{"t":"key","k":"left"}"""), s => Assert.True(s.Extended));
    }

    [Fact]
    public void Drag_down_then_up_and_release_all()
    {
        var p = new InputPlanner();
        Plan("""{"t":"btn","b":"l","a":"down"}""", p);
        Assert.Single(p.HeldButtons);
        var release = new List<InputStep>();
        p.ReleaseAll(release);
        Assert.Equal([InputStep.Mouse(MouseButton.Left, true)], release);
    }

    [Theory]
    [InlineData("""{"t":"key","k":"win","m":["win"]}""")]
    [InlineData("""{"t":"key","k":"c","m":["ctrl","ctrl"]}""")]
    [InlineData("""{"t":"btn","b":"x","a":"click"}""")]
    [InlineData("""{"t":"txt","text":""}""")]
    [InlineData("""{"t":"mv","dx":"1","dy":0}""")]
    public void Invalid_messages_are_rejected(string json)
    {
        Assert.False(new InputPlanner().TryPlan(Message.TryParse(System.Text.Encoding.UTF8.GetBytes(json))!, []));
    }

    [Fact]
    public void Oversized_or_malformed_json_is_not_parsed()
    {
        Assert.Null(Message.TryParse(new byte[ProtocolConstants.MaxMessageBytes + 1]));
        Assert.Null(Message.TryParse("not json"u8));
        Assert.Null(Message.TryParse("""{"x":1}"""u8));
        Assert.Null(Message.TryParse("""[1,2]"""u8));
    }
}

public class NetworkPolicyTests
{
    [Theory]
    [InlineData("192.168.0.10", true)]
    [InlineData("10.1.2.3", true)]
    [InlineData("172.20.0.1", true)]
    [InlineData("127.0.0.1", true)]
    [InlineData("169.254.3.3", true)]
    [InlineData("fe80::1", true)]
    [InlineData("fd00::1", true)]
    [InlineData("::ffff:192.168.1.5", true)]
    [InlineData("8.8.8.8", false)]
    [InlineData("172.32.0.1", false)]
    [InlineData("100.64.0.1", false)]
    [InlineData("2001:4860::8888", false)]
    public void Only_local_addresses_are_allowed(string ip, bool expected) =>
        Assert.Equal(expected, NetworkPolicy.IsLocal(IPAddress.Parse(ip)));
}

public class GateTests
{
    private sealed class ManualTime : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = DateTimeOffset.UnixEpoch.AddYears(56);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    [Fact]
    public void Gate_expires_and_allows_one_attempt_at_a_time()
    {
        var t = new ManualTime();
        var g = new PairingGate(t);
        Assert.Equal(PairingGate.TryBeginResult.Closed, g.TryBegin());
        g.Open(TimeSpan.FromMinutes(1));
        Assert.Equal(PairingGate.TryBeginResult.Ok, g.TryBegin());
        Assert.Equal(PairingGate.TryBeginResult.Busy, g.TryBegin());
        g.End(false);
        t.Now += TimeSpan.FromMinutes(2);
        Assert.Equal(PairingGate.TryBeginResult.Closed, g.TryBegin());
    }

    [Fact]
    public void Lock_expires_after_lock_duration()
    {
        var t = new ManualTime();
        var g = new PairingGate(t);
        g.Open(TimeSpan.FromHours(1));
        for (var i = 0; i < PairingGate.MaxFailures; i++) { g.TryBegin(); g.End(false); }
        Assert.True(g.IsLocked);
        t.Now += PairingGate.LockDuration + TimeSpan.FromSeconds(1);
        Assert.False(g.IsLocked);
    }
}

public class MdnsTests
{
    private static MdnsResponder Responder(int listenPort = 0) =>
        new("PC da Sala", "0123456789abcdef0123456789abcdef", new string('a', 64), 47800, listenPort: listenPort);

    [Fact]
    public void Answers_ptr_query_with_srv_txt_and_a_records()
    {
        using var r = Responder();
        var query = Dns.BuildQuery([new DnsQuestion("_andremote._tcp.local", DnsType.Ptr, false)]);
        var resp = Dns.Parse(r.HandlePacket(query, out _)!);
        Assert.True(resp.IsResponse);
        var ptr = Assert.Single(resp.Records, x => x.Type == DnsType.Ptr);
        Assert.Equal("PC da Sala._andremote._tcp.local", Dns.ReadPtr(ptr.Data));
        var srv = Dns.ReadSrv(Assert.Single(resp.Records, x => x.Type == DnsType.Srv).Data);
        Assert.Equal(47800, srv.Port);
        var txt = Dns.ParseTxt(Assert.Single(resp.Records, x => x.Type == DnsType.Txt).Data);
        Assert.Equal("1", txt["v"]);
        Assert.Equal("0123456789abcdef0123456789abcdef", txt["id"]);
        Assert.Equal("PC da Sala", txt["name"]);
        Assert.Equal(64, txt["fp"].Length);
    }

    [Fact]
    public void Ignores_unrelated_queries_and_responses()
    {
        using var r = Responder();
        Assert.Null(r.HandlePacket(Dns.BuildQuery([new DnsQuestion("_printer._tcp.local", DnsType.Ptr, false)]), out _));
        Assert.Null(r.HandlePacket(Dns.BuildResponse([], []), out _));
        Assert.Throws<FormatException>(() => r.HandlePacket([1, 2, 3], out _));
    }

    [Fact]
    public async Task Real_udp_query_gets_a_response()
    {
        // Porta alternativa para não depender da 5353 do sistema; a consulta "legada" recebe resposta unicast.
        var port = 45353;
        using var r = Responder(port);
        r.Start();
        using var udp = new UdpClient(new IPEndPoint(IPAddress.Loopback, 0));
        var query = Dns.BuildQuery([new DnsQuestion("_andremote._tcp.local", DnsType.Ptr, true)]);
        await udp.SendAsync(query, new IPEndPoint(IPAddress.Loopback, port));
        using var cts = new CancellationTokenSource(3000);
        while (true)
        {
            var res = await udp.ReceiveAsync(cts.Token);
            var parsed = Dns.Parse(res.Buffer);
            if (parsed.Records.Any(x => x.Type == DnsType.Srv))
            {
                Assert.Equal(47800, Dns.ReadSrv(parsed.Records.First(x => x.Type == DnsType.Srv).Data).Port);
                return;
            }
        }
    }

    [Fact]
    public void Name_compression_is_decoded()
    {
        // Resposta com ponteiro de compressão (0xC00C) como as geradas por outros respondedores.
        byte[] packet =
        [
            0, 0, 0x84, 0, 0, 0, 0, 1, 0, 0, 0, 0,
            4, (byte)'_', (byte)'a', (byte)'b', (byte)'c', 4, (byte)'_', (byte)'t', (byte)'c', (byte)'p', 5, (byte)'l', (byte)'o', (byte)'c', (byte)'a', (byte)'l', 0,
            0, 12, 0, 1, 0, 0, 0, 120, 0, 5,
            2, (byte)'p', (byte)'c', 0xC0, 12,
        ];
        var p = Dns.Parse(packet);
        Assert.Equal("pc._abc._tcp.local", Dns.ReadPtr(p.Records[0].Data));
    }
}
