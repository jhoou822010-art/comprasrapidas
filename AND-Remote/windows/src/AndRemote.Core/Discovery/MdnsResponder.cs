using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using AndRemote.Core.Protocol;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace AndRemote.Core.Discovery;

/// <summary>
/// Anuncia o serviço "_andremote._tcp.local" via mDNS/DNS-SD para que o celular encontre o computador sozinho
/// (Android NsdManager). Só responde na rede local (multicast 224.0.0.251:5353, TTL de enlace).
/// O TXT publica apenas dados públicos: versão, ID do servidor, nome e impressão digital do certificado.
/// </summary>
public sealed class MdnsResponder : IDisposable
{
    public const int MdnsPort = 5353;
    private static readonly IPAddress Group = IPAddress.Parse("224.0.0.251");
    private const string ServicesMeta = "_services._dns-sd._udp.local";

    private readonly string _serviceType = ProtocolConstants.ServiceType + ".local";
    private readonly string _instance;
    private readonly string _host;
    private readonly int _port;
    private readonly string[] _txt;
    private readonly int _listenPort;
    private readonly ILogger _logger;
    private readonly CancellationTokenSource _cts = new();
    private UdpClient? _udp;
    private Task? _loop;

    public string InstanceName => _instance;

    public MdnsResponder(string computerName, string serverId, string fingerprintHex, int port, ILogger? logger = null, int listenPort = MdnsPort)
    {
        var label = SanitizeLabel(computerName);
        _instance = $"{label}.{_serviceType}";
        _host = $"andremote-{serverId[..8]}.local";
        _port = port;
        _listenPort = listenPort;
        _logger = logger ?? NullLogger.Instance;
        _txt = [$"v={ProtocolConstants.Version}", $"id={serverId}", $"name={Truncate(computerName, 60)}", $"fp={fingerprintHex}"];
    }

    private static string SanitizeLabel(string s)
    {
        var clean = new string([.. s.Where(c => c != '.' && !char.IsControl(c))]).Trim();
        if (clean.Length == 0) clean = "AND Remote";
        while (Encoding.UTF8.GetByteCount(clean) > 63) clean = clean[..^1];
        return clean;
    }

    private static string Truncate(string s, int n) => s.Length <= n ? s : s[..n];

    public void Start()
    {
        var udp = new UdpClient(AddressFamily.InterNetwork);
        udp.Client.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
        udp.Client.Bind(new IPEndPoint(IPAddress.Any, _listenPort));
        udp.MulticastLoopback = true;
        udp.Client.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.MulticastTimeToLive, 255);
        var joined = 0;
        foreach (var addr in LocalIPv4Addresses())
        {
            try
            {
                udp.JoinMulticastGroup(Group, addr);
                joined++;
            }
            catch (SocketException) { }
        }
        if (joined == 0) udp.JoinMulticastGroup(Group);
        _udp = udp;
        _loop = Task.Run(() => LoopAsync(_cts.Token));
        _ = AnnounceAsync(_cts.Token);
    }

    /// <summary>Endereços IPv4 locais em interfaces ativas que não sejam loopback.</summary>
    public static List<IPAddress> LocalIPv4Addresses()
    {
        var list = new List<IPAddress>();
        foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            foreach (var ua in ni.GetIPProperties().UnicastAddresses)
                if (ua.Address.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(ua.Address))
                    list.Add(ua.Address);
        }
        return list;
    }

    private async Task AnnounceAsync(CancellationToken ct)
    {
        try
        {
            for (var i = 0; i < 3 && !ct.IsCancellationRequested; i++)
            {
                await SendAsync(BuildFullResponse(goodbye: false), new IPEndPoint(Group, MdnsPort)).ConfigureAwait(false);
                await Task.Delay(TimeSpan.FromSeconds(1 << i), ct).ConfigureAwait(false);
            }
        }
        catch (OperationCanceledException) { }
    }

    private async Task LoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            UdpReceiveResult r;
            try
            {
                r = await _udp!.ReceiveAsync(ct).ConfigureAwait(false);
            }
            catch (OperationCanceledException) { return; }
            catch (ObjectDisposedException) { return; }
            catch (SocketException) { continue; }

            try
            {
                var response = HandlePacket(r.Buffer, out var unicast);
                if (response is null) continue;
                // Consultas "legadas" (porta de origem diferente de 5353) e com bit QU recebem resposta direta.
                var target = unicast || r.RemoteEndPoint.Port != MdnsPort ? r.RemoteEndPoint : new IPEndPoint(Group, MdnsPort);
                await SendAsync(response, target).ConfigureAwait(false);
            }
            catch (FormatException) { }
            catch (SocketException ex)
            {
                _logger.LogDebug(ex, "Falha ao responder mDNS");
            }
        }
    }

    /// <summary>Responde a uma consulta; retorna null se nada nela nos diz respeito.</summary>
    internal byte[]? HandlePacket(byte[] packet, out bool unicast)
    {
        unicast = false;
        var msg = Dns.Parse(packet);
        if (msg.IsResponse) return null;
        var answers = new List<DnsRecord>();
        var additional = new List<DnsRecord>();
        foreach (var q in msg.Questions)
        {
            var name = q.Name.TrimEnd('.');
            var any = q.Type == DnsType.Any;
            if (Eq(name, ServicesMeta) && (q.Type == DnsType.Ptr || any))
                answers.Add(new DnsRecord(ServicesMeta, DnsType.Ptr, 4500, Dns.EncodeName(_serviceType)));
            else if (Eq(name, _serviceType) && (q.Type == DnsType.Ptr || any))
            {
                answers.Add(PtrRecord(4500));
                additional.AddRange(InstanceRecords(120));
            }
            else if (Eq(name, _instance) && (q.Type is DnsType.Srv or DnsType.Txt || any))
            {
                answers.AddRange(InstanceRecords(120).Where(r => r.Type != DnsType.A && (any || r.Type == q.Type)));
                additional.AddRange(HostRecords(120));
            }
            else if (Eq(name, _host) && (q.Type == DnsType.A || any))
                answers.AddRange(HostRecords(120));
            else continue;
            unicast |= q.UnicastResponse;
        }
        if (answers.Count == 0) return null;
        additional.RemoveAll(a => answers.Any(b => b.Type == a.Type && Eq(b.Name, a.Name)));
        var id = packet.Length >= 2 ? (ushort)(packet[0] << 8 | packet[1]) : (ushort)0;
        return Dns.BuildResponse(answers, additional.DistinctBy(a => (a.Type, a.Name, Convert.ToBase64String(a.Data))).ToList(), id);
    }

    private static bool Eq(string a, string b) => string.Equals(a.TrimEnd('.'), b, StringComparison.OrdinalIgnoreCase);

    private DnsRecord PtrRecord(uint ttl) => new(_serviceType, DnsType.Ptr, ttl, Dns.EncodeName(_instance));

    private IEnumerable<DnsRecord> InstanceRecords(uint ttl)
    {
        yield return new DnsRecord(_instance, DnsType.Srv, ttl, Dns.Srv((ushort)_port, _host), CacheFlush: true);
        yield return new DnsRecord(_instance, DnsType.Txt, ttl, Dns.Txt(_txt), CacheFlush: true);
        foreach (var a in HostRecords(ttl)) yield return a;
    }

    private IEnumerable<DnsRecord> HostRecords(uint ttl) =>
        LocalIPv4Addresses().Select(a => new DnsRecord(_host, DnsType.A, ttl, a.GetAddressBytes(), CacheFlush: true));

    private byte[] BuildFullResponse(bool goodbye)
    {
        var ttl = goodbye ? 0u : 120u;
        return Dns.BuildResponse([PtrRecord(goodbye ? 0u : 4500u)], [.. InstanceRecords(ttl)]);
    }

    private async Task SendAsync(byte[] data, IPEndPoint target)
    {
        var udp = _udp;
        if (udp is null) return;
        await udp.SendAsync(data, target).ConfigureAwait(false);
    }

    public void Dispose()
    {
        try
        {
            if (_udp is not null) _udp.Send(BuildFullResponse(goodbye: true), new IPEndPoint(Group, MdnsPort));
        }
        catch (SocketException) { }
        catch (ObjectDisposedException) { }
        _cts.Cancel();
        _udp?.Dispose();
        try { _loop?.Wait(TimeSpan.FromSeconds(1)); } catch (AggregateException) { }
        _cts.Dispose();
    }
}
