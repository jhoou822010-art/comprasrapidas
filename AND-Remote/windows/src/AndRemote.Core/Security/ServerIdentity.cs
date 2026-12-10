using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;

namespace AndRemote.Core.Security;

/// <summary>
/// Identidade única desta instalação: um ID aleatório e um certificado TLS autoassinado (ECDSA P-256) gerados no
/// primeiro uso. Nenhum segredo é compartilhado entre instalações. O celular fixa a impressão digital SHA-256 do
/// certificado durante o pareamento.
/// </summary>
public sealed class ServerIdentity : IDisposable
{
    public string ServerId { get; }
    public X509Certificate2 Certificate { get; }
    public byte[] Fingerprint { get; }

    private ServerIdentity(string serverId, X509Certificate2 certificate)
    {
        ServerId = serverId;
        Certificate = certificate;
        Fingerprint = SHA256.HashData(certificate.RawData);
    }

    public string FingerprintHex => CryptoUtil.Hex(Fingerprint);

    public static ServerIdentity LoadOrCreate(string path, ISecretProtector protector)
    {
        if (File.Exists(path))
        {
            try
            {
                var stored = JsonSerializer.Deserialize<Stored>(File.ReadAllBytes(path))!;
                var pfx = protector.Unprotect(Convert.FromBase64String(stored.Pfx));
                return new ServerIdentity(stored.Id, Load(pfx));
            }
            catch (Exception ex) when (ex is JsonException or FormatException or CryptographicException or NullReferenceException)
            {
                // Identidade corrompida ou de outro usuário: gera outra (os celulares precisarão parear de novo).
            }
        }

        var id = CryptoUtil.Hex(CryptoUtil.Random(16));
        var pfxBytes = CreateCertificatePfx(id);
        AtomicFile.Write(path, JsonSerializer.SerializeToUtf8Bytes(new Stored(id, Convert.ToBase64String(protector.Protect(pfxBytes)))));
        return new ServerIdentity(id, Load(pfxBytes));
    }

    private sealed record Stored(string Id, string Pfx);

    private static byte[] CreateCertificatePfx(string serverId)
    {
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var req = new CertificateRequest($"CN=AND Remote {serverId[..8]}", key, HashAlgorithmName.SHA256);
        req.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
        req.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature, true));
        req.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension([new Oid("1.3.6.1.5.5.7.3.1")], false));
        var now = DateTimeOffset.UtcNow;
        using var cert = req.CreateSelfSigned(now.AddDays(-1), now.AddYears(20));
        return cert.Export(X509ContentType.Pkcs12);
    }

    // No Windows o SChannel exige chave carregável pelo provedor (não efêmera), por isso UserKeySet.
    private static X509Certificate2 Load(byte[] pfx) =>
        X509CertificateLoader.LoadPkcs12(pfx, null, X509KeyStorageFlags.UserKeySet);

    public void Dispose() => Certificate.Dispose();
}
