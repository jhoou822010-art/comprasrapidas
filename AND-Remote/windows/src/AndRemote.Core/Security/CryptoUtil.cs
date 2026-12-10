using System.Security.Cryptography;
using System.Text;

namespace AndRemote.Core.Security;

/// <summary>
/// Primitivas criptográficas usadas pelo protocolo. Todas são padrão (P-256, SHA-256, HMAC-SHA256, HKDF)
/// e têm implementação idêntica no aplicativo Android (core/.../Crypto.kt).
/// </summary>
public static class CryptoUtil
{
    public static byte[] Random(int size) => RandomNumberGenerator.GetBytes(size);

    public static byte[] Sha256(params byte[][] parts)
    {
        using var h = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var p in parts) h.AppendData(p);
        return h.GetHashAndReset();
    }

    public static byte[] HmacSha256(byte[] key, params byte[][] parts)
    {
        using var h = IncrementalHash.CreateHMAC(HashAlgorithmName.SHA256, key);
        foreach (var p in parts) h.AppendData(p);
        return h.GetHashAndReset();
    }

    public static byte[] Hkdf(byte[] ikm, byte[] salt, byte[] info, int length = 32) =>
        HKDF.DeriveKey(HashAlgorithmName.SHA256, ikm, length, salt, info);

    public static byte[] Utf8(string s) => Encoding.UTF8.GetBytes(s);

    public static bool FixedTimeEquals(byte[]? a, byte[]? b) =>
        a is not null && b is not null && a.Length == b.Length && CryptographicOperations.FixedTimeEquals(a, b);

    /// <summary>Concatena com prefixo de tamanho (4 bytes big-endian) para evitar ambiguidade entre campos.</summary>
    public static byte[] Lp(params byte[][] parts)
    {
        var total = parts.Sum(p => 4 + p.Length);
        var buf = new byte[total];
        var o = 0;
        foreach (var p in parts)
        {
            buf[o++] = (byte)(p.Length >> 24);
            buf[o++] = (byte)(p.Length >> 16);
            buf[o++] = (byte)(p.Length >> 8);
            buf[o++] = (byte)p.Length;
            p.CopyTo(buf, o);
            o += p.Length;
        }
        return buf;
    }

    public static byte[] Long(long v)
    {
        var b = new byte[8];
        for (var i = 7; i >= 0; i--) { b[i] = (byte)v; v >>= 8; }
        return b;
    }

    // ---- ECDH P-256 com chave pública em formato não comprimido (0x04 || X || Y, 65 bytes) ----

    public static ECDiffieHellman NewEcdh() => ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);

    public static byte[] ExportRawPublicKey(ECDiffieHellman ecdh)
    {
        var p = ecdh.ExportParameters(false);
        var raw = new byte[65];
        raw[0] = 0x04;
        p.Q.X!.CopyTo(raw, 1);
        p.Q.Y!.CopyTo(raw, 33);
        return raw;
    }

    /// <summary>Importa uma chave pública P-256 não comprimida; lança se o ponto for inválido.</summary>
    public static ECDiffieHellmanPublicKey ImportRawPublicKey(byte[] raw)
    {
        if (raw.Length != 65 || raw[0] != 0x04) throw new CryptographicException("Chave pública inválida.");
        var parameters = new ECParameters
        {
            Curve = ECCurve.NamedCurves.nistP256,
            Q = new ECPoint { X = raw[1..33], Y = raw[33..65] },
        };
        parameters.Validate();
        using var tmp = ECDiffieHellman.Create(parameters); // valida que o ponto pertence à curva
        return tmp.PublicKey;
    }

    /// <summary>Segredo ECDH bruto (coordenada X do ponto compartilhado), igual ao KeyAgreement "ECDH" do Java.</summary>
    public static byte[] DeriveRawSecret(ECDiffieHellman own, byte[] peerRawPublicKey)
    {
        using var peer = ImportRawPublicKey(peerRawPublicKey);
        return own.DeriveRawSecretAgreement(peer);
    }

    /// <summary>
    /// Código de verificação de 6 dígitos (SAS). Derivado de toda a transcrição do pareamento, inclusive da
    /// impressão digital do certificado TLS visto pelo celular: um intermediário produz códigos diferentes nas duas pontas.
    /// </summary>
    public static string ComputeSas(byte[] transcriptHash)
    {
        var h = HmacSha256(transcriptHash, Utf8("ANDR-v1-sas"));
        var n = ((uint)h[0] << 24 | (uint)h[1] << 16 | (uint)h[2] << 8 | h[3]) % 1_000_000u;
        return n.ToString("D6", System.Globalization.CultureInfo.InvariantCulture);
    }

    public static string B64(byte[] b) => Convert.ToBase64String(b);

    public static byte[]? FromB64(string? s, int expectedLength = -1)
    {
        if (s is null || s.Length > 512) return null;
        try
        {
            var b = Convert.FromBase64String(s);
            return expectedLength < 0 || b.Length == expectedLength ? b : null;
        }
        catch (FormatException) { return null; }
    }

    public static string Hex(byte[] b) => Convert.ToHexString(b).ToLowerInvariant();
}
