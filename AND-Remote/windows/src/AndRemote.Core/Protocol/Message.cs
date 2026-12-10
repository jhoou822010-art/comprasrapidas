using System.Buffers;
using System.Text.Json;

namespace AndRemote.Core.Protocol;

/// <summary>Leitura estrita de uma mensagem JSON do protocolo. Campos com tipo errado são tratados como ausentes.</summary>
public sealed class Message
{
    private readonly JsonElement _root;

    private Message(JsonElement root, string type)
    {
        _root = root;
        Type = type;
    }

    public string Type { get; }

    public static Message? TryParse(ReadOnlySpan<byte> utf8)
    {
        if (utf8.Length == 0 || utf8.Length > ProtocolConstants.MaxMessageBytes) return null;
        try
        {
            using var doc = JsonDocument.Parse(utf8.ToArray(), new JsonDocumentOptions { MaxDepth = 4 });
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return null;
            if (!doc.RootElement.TryGetProperty("t", out var t) || t.ValueKind != JsonValueKind.String) return null;
            return new Message(doc.RootElement.Clone(), t.GetString()!);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public string? Str(string name, int maxLength = 256) =>
        _root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String && v.GetString()!.Length <= maxLength
            ? v.GetString()
            : null;

    public long? Long(string name) =>
        _root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt64(out var l) ? l : null;

    public int? Int(string name) =>
        _root.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var i) ? i : null;

    public IReadOnlyList<string>? StrArray(string name, int maxItems = 8)
    {
        if (!_root.TryGetProperty(name, out var v)) return [];
        if (v.ValueKind != JsonValueKind.Array || v.GetArrayLength() > maxItems) return null;
        var list = new List<string>();
        foreach (var e in v.EnumerateArray())
        {
            if (e.ValueKind != JsonValueKind.String) return null;
            list.Add(e.GetString()!);
        }
        return list;
    }
}

/// <summary>Montagem de mensagens de saída do servidor.</summary>
public static class Out
{
    public static byte[] Build(string type, params (string Key, object? Value)[] fields)
    {
        var buffer = new ArrayBufferWriter<byte>(256);
        using (var w = new Utf8JsonWriter(buffer))
        {
            w.WriteStartObject();
            w.WriteString("t", type);
            foreach (var (k, v) in fields)
            {
                switch (v)
                {
                    case null: w.WriteNull(k); break;
                    case string s: w.WriteString(k, s); break;
                    case bool b: w.WriteBoolean(k, b); break;
                    case int i: w.WriteNumber(k, i); break;
                    case long l: w.WriteNumber(k, l); break;
                    default: throw new ArgumentException($"Tipo não suportado: {v.GetType()}");
                }
            }
            w.WriteEndObject();
        }
        return buffer.WrittenSpan.ToArray();
    }

    public static byte[] Error(string code, string message) => Build(MessageTypes.Error, ("code", code), ("msg", message));
}

public static class MessageTypes
{
    // Servidor -> cliente
    public const string Hello = "hello";
    public const string PairCommit = "pair_commit";
    public const string PairReveal = "pair_reveal";
    public const string PairOk = "pair_ok";
    public const string AuthOk = "auth_ok";
    public const string Pong = "pong";
    public const string Error = "err";
    public const string Revoked = "revoked";
    public const string Bye = "bye";

    // Cliente -> servidor (pré-autenticação)
    public const string PairInit = "pair_init";
    public const string PairNonce = "pair_nonce";
    public const string PairConfirm = "pair_confirm";
    public const string PairAbort = "pair_abort";
    public const string Auth = "auth";

    // Cliente -> servidor (sessão autenticada)
    public const string Move = "mv";
    public const string Button = "btn";
    public const string Scroll = "scr";
    public const string Text = "txt";
    public const string Key = "key";
    public const string Media = "media";
    public const string Presentation = "pres";
    public const string Ping = "ping";
    public const string Unpair = "unpair";
}

public static class ErrorCodes
{
    public const string BadMessage = "bad_message";
    public const string PairingClosed = "pairing_closed";
    public const string PairingBusy = "pairing_busy";
    public const string PairingLocked = "pairing_locked";
    public const string PairRejected = "pair_rejected";
    public const string PairTimeout = "pair_timeout";
    public const string PairFailed = "pair_failed";
    public const string UnknownDevice = "unknown_device";
    public const string AuthFailed = "auth_failed";
    public const string AuthLocked = "auth_locked";
    public const string BadSequence = "bad_sequence";
    public const string RateLimited = "rate_limited";
    public const string Timeout = "timeout";
    public const string NotAllowed = "not_allowed";
    public const string Replaced = "replaced";
}
