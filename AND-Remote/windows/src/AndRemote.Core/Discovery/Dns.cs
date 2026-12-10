using System.Buffers.Binary;
using System.Net;
using System.Text;

namespace AndRemote.Core.Discovery;

public enum DnsType : ushort { A = 1, Ptr = 12, Txt = 16, Aaaa = 28, Srv = 33, Any = 255 }

public sealed record DnsQuestion(string Name, DnsType Type, bool UnicastResponse);

public sealed record DnsRecord(string Name, DnsType Type, uint Ttl, byte[] Data, bool CacheFlush = false);

/// <summary>Codificação/decodificação mínima de mensagens DNS (RFC 1035) para mDNS (RFC 6762) e DNS-SD (RFC 6763).</summary>
public static class Dns
{
    public static byte[] EncodeName(string name)
    {
        var ms = new MemoryStream();
        foreach (var label in name.TrimEnd('.').Split('.'))
        {
            var b = Encoding.UTF8.GetBytes(label);
            if (b.Length is 0 or > 63) throw new ArgumentException($"Rótulo DNS inválido em '{name}'.");
            ms.WriteByte((byte)b.Length);
            ms.Write(b);
        }
        ms.WriteByte(0);
        return ms.ToArray();
    }

    public static byte[] Srv(ushort port, string target)
    {
        var t = EncodeName(target);
        var d = new byte[6 + t.Length];
        BinaryPrimitives.WriteUInt16BigEndian(d.AsSpan(4), port);
        t.CopyTo(d, 6);
        return d;
    }

    public static byte[] Txt(IEnumerable<string> entries)
    {
        var ms = new MemoryStream();
        foreach (var e in entries)
        {
            var b = Encoding.UTF8.GetBytes(e);
            if (b.Length > 255) throw new ArgumentException("Entrada TXT longa demais.");
            ms.WriteByte((byte)b.Length);
            ms.Write(b);
        }
        return ms.ToArray();
    }

    public static Dictionary<string, string> ParseTxt(byte[] data)
    {
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var i = 0;
        while (i < data.Length)
        {
            int len = data[i++];
            if (i + len > data.Length) break;
            var s = Encoding.UTF8.GetString(data, i, len);
            i += len;
            var eq = s.IndexOf('=', StringComparison.Ordinal);
            if (eq > 0) result[s[..eq]] = s[(eq + 1)..];
        }
        return result;
    }

    public static byte[] BuildQuery(IEnumerable<DnsQuestion> questions)
    {
        var qs = questions.ToList();
        var ms = new MemoryStream();
        var header = new byte[12];
        BinaryPrimitives.WriteUInt16BigEndian(header.AsSpan(4), (ushort)qs.Count);
        ms.Write(header);
        foreach (var q in qs)
        {
            ms.Write(EncodeName(q.Name));
            WriteU16(ms, (ushort)q.Type);
            WriteU16(ms, (ushort)(1 | (q.UnicastResponse ? 0x8000 : 0)));
        }
        return ms.ToArray();
    }

    public static byte[] BuildResponse(IReadOnlyList<DnsRecord> answers, IReadOnlyList<DnsRecord> additional, ushort id = 0)
    {
        var ms = new MemoryStream();
        var header = new byte[12];
        BinaryPrimitives.WriteUInt16BigEndian(header, id);
        BinaryPrimitives.WriteUInt16BigEndian(header.AsSpan(2), 0x8400); // resposta autoritativa
        BinaryPrimitives.WriteUInt16BigEndian(header.AsSpan(6), (ushort)answers.Count);
        BinaryPrimitives.WriteUInt16BigEndian(header.AsSpan(10), (ushort)additional.Count);
        ms.Write(header);
        foreach (var r in answers.Concat(additional))
        {
            ms.Write(EncodeName(r.Name));
            WriteU16(ms, (ushort)r.Type);
            WriteU16(ms, (ushort)(1 | (r.CacheFlush ? 0x8000 : 0)));
            var ttl = new byte[4];
            BinaryPrimitives.WriteUInt32BigEndian(ttl, r.Ttl);
            ms.Write(ttl);
            WriteU16(ms, (ushort)r.Data.Length);
            ms.Write(r.Data);
        }
        return ms.ToArray();
    }

    private static void WriteU16(Stream s, ushort v)
    {
        s.WriteByte((byte)(v >> 8));
        s.WriteByte((byte)v);
    }

    /// <summary>Mensagem DNS decodificada. Lança <see cref="FormatException"/> se estiver malformada.</summary>
    public sealed class Parsed
    {
        public ushort Id { get; init; }
        public bool IsResponse { get; init; }
        public List<DnsQuestion> Questions { get; } = [];
        public List<DnsRecord> Records { get; } = [];
    }

    public static Parsed Parse(byte[] p)
    {
        if (p.Length < 12) throw new FormatException("Pacote curto.");
        var flags = BinaryPrimitives.ReadUInt16BigEndian(p.AsSpan(2));
        var result = new Parsed { Id = BinaryPrimitives.ReadUInt16BigEndian(p), IsResponse = (flags & 0x8000) != 0 };
        int qd = BinaryPrimitives.ReadUInt16BigEndian(p.AsSpan(4));
        var rr = BinaryPrimitives.ReadUInt16BigEndian(p.AsSpan(6)) + BinaryPrimitives.ReadUInt16BigEndian(p.AsSpan(8)) + BinaryPrimitives.ReadUInt16BigEndian(p.AsSpan(10));
        if (qd > 64 || rr > 256) throw new FormatException("Contagens inválidas.");
        var o = 12;
        for (var i = 0; i < qd; i++)
        {
            var name = ReadName(p, ref o);
            Need(p, o, 4);
            var type = (DnsType)BinaryPrimitives.ReadUInt16BigEndian(p.AsSpan(o));
            var cls = BinaryPrimitives.ReadUInt16BigEndian(p.AsSpan(o + 2));
            o += 4;
            result.Questions.Add(new DnsQuestion(name, type, (cls & 0x8000) != 0));
        }
        for (var i = 0; i < rr; i++)
        {
            var name = ReadName(p, ref o);
            Need(p, o, 10);
            var type = (DnsType)BinaryPrimitives.ReadUInt16BigEndian(p.AsSpan(o));
            var cls = BinaryPrimitives.ReadUInt16BigEndian(p.AsSpan(o + 2));
            var ttl = BinaryPrimitives.ReadUInt32BigEndian(p.AsSpan(o + 4));
            int len = BinaryPrimitives.ReadUInt16BigEndian(p.AsSpan(o + 8));
            o += 10;
            Need(p, o, len);
            byte[] data;
            if (type is DnsType.Ptr)
            {
                var t = o;
                data = Encoding.UTF8.GetBytes(ReadName(p, ref t));
            }
            else if (type is DnsType.Srv)
            {
                var t = o + 6;
                var target = ReadName(p, ref t);
                data = [.. p.AsSpan(o, 6).ToArray(), .. Encoding.UTF8.GetBytes(target)];
            }
            else
            {
                data = p.AsSpan(o, len).ToArray();
            }
            o += len;
            result.Records.Add(new DnsRecord(name, type, ttl, data, (cls & 0x8000) != 0));
        }
        return result;
    }

    private static void Need(byte[] p, int o, int n)
    {
        if (o + n > p.Length) throw new FormatException("Pacote truncado.");
    }

    private static string ReadName(byte[] p, ref int o)
    {
        var sb = new StringBuilder();
        var jumped = false;
        var pos = o;
        var hops = 0;
        while (true)
        {
            Need(p, pos, 1);
            int len = p[pos];
            if (len == 0) { pos++; break; }
            if ((len & 0xC0) == 0xC0)
            {
                Need(p, pos, 2);
                if (++hops > 16) throw new FormatException("Compressão em laço.");
                var ptr = ((len & 0x3F) << 8) | p[pos + 1];
                if (!jumped) o = pos + 2;
                jumped = true;
                pos = ptr;
                continue;
            }
            if (len > 63) throw new FormatException("Rótulo inválido.");
            Need(p, pos + 1, len);
            if (sb.Length > 0) sb.Append('.');
            sb.Append(Encoding.UTF8.GetString(p, pos + 1, len));
            pos += 1 + len;
            if (sb.Length > 255) throw new FormatException("Nome longo demais.");
        }
        if (!jumped) o = pos;
        return sb.ToString();
    }

    /// <summary>Decodifica os dados de um registro SRV lido por <see cref="Parse"/>.</summary>
    public static (ushort Port, string Target) ReadSrv(byte[] data) =>
        (BinaryPrimitives.ReadUInt16BigEndian(data.AsSpan(4)), Encoding.UTF8.GetString(data, 6, data.Length - 6));

    public static string ReadPtr(byte[] data) => Encoding.UTF8.GetString(data);

    public static IPAddress ReadA(byte[] data) => new(data);
}
