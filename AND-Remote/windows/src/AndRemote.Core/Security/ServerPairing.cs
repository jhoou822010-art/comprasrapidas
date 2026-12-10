using System.Security.Cryptography;

namespace AndRemote.Core.Security;

/// <summary>
/// Lado servidor do pareamento (ECDH P-256 + compromisso + código de verificação de 6 dígitos).
///
/// 1. cliente → pair_init {did, dn, pkC}
/// 2. servidor → pair_commit {pkS, c = SHA256(Lp("ANDR-v1-commit", pkS, nS))}
/// 3. cliente → pair_nonce {nC}
/// 4. servidor → pair_reveal {nS}; ambos calculam TH e o código SAS = f(TH)
/// 5. usuário confere/digita o código no celular e autoriza no computador; cliente → pair_confirm {HMAC(Kc,"client-confirm")}
/// 6. servidor → pair_ok {HMAC(Kc,"server-confirm")}; ambos guardam Kdev = HKDF(Z, TH, "ANDR-v1-device-key")
///
/// O servidor se compromete com nS antes de ver nC, e o cliente escolhe nC antes de ver nS: um intermediário não
/// consegue fazer os códigos das duas conexões coincidirem (chance de 1 em 1.000.000 por tentativa).
/// </summary>
public sealed class ServerPairing : IDisposable
{
    private readonly ECDiffieHellman _ecdh = CryptoUtil.NewEcdh();
    private readonly byte[] _nonceS = CryptoUtil.Random(32);
    private readonly byte[] _fingerprint;
    private readonly string _serverId;
    private readonly byte[] _clientPk;
    private byte[]? _z;
    private byte[]? _th;
    private byte[]? _confirmKey;

    public string DeviceId { get; }
    public string DeviceName { get; }
    public byte[] ServerPublicKey { get; }
    public byte[] Commitment { get; }
    public string? Code { get; private set; }

    public ServerPairing(byte[] fingerprint, string serverId, string deviceId, string deviceName, byte[] clientPublicKey)
    {
        _fingerprint = fingerprint;
        _serverId = serverId;
        DeviceId = deviceId;
        DeviceName = deviceName;
        _clientPk = clientPublicKey;
        CryptoUtil.ImportRawPublicKey(clientPublicKey).Dispose(); // valida antes de continuar
        ServerPublicKey = CryptoUtil.ExportRawPublicKey(_ecdh);
        Commitment = CryptoUtil.Sha256(CryptoUtil.Lp(CryptoUtil.Utf8("ANDR-v1-commit"), ServerPublicKey, _nonceS));
    }

    /// <summary>Recebe o nonce do cliente; devolve nS para revelar.</summary>
    public byte[] AcceptClientNonce(byte[] nonceC)
    {
        if (_th is not null) throw new InvalidOperationException("Nonce já recebido.");
        if (nonceC.Length != 32) throw new CryptographicException("Nonce inválido.");
        _z = CryptoUtil.DeriveRawSecret(_ecdh, _clientPk);
        _th = TranscriptHash(_fingerprint, _serverId, DeviceId, _clientPk, ServerPublicKey, nonceC, _nonceS);
        _confirmKey = CryptoUtil.Hkdf(_z, _th, CryptoUtil.Utf8("ANDR-v1-confirm"));
        Code = CryptoUtil.ComputeSas(_th);
        return _nonceS;
    }

    public bool VerifyClientConfirm(byte[] mac) =>
        _confirmKey is not null && CryptoUtil.FixedTimeEquals(mac, CryptoUtil.HmacSha256(_confirmKey, CryptoUtil.Utf8("client-confirm")));

    public byte[] ServerConfirm() =>
        CryptoUtil.HmacSha256(_confirmKey ?? throw new InvalidOperationException(), CryptoUtil.Utf8("server-confirm"));

    public byte[] DeviceKey() =>
        CryptoUtil.Hkdf(_z ?? throw new InvalidOperationException(), _th!, CryptoUtil.Utf8("ANDR-v1-device-key"));

    public static byte[] TranscriptHash(byte[] fp, string serverId, string deviceId, byte[] pkC, byte[] pkS, byte[] nC, byte[] nS) =>
        CryptoUtil.Sha256(CryptoUtil.Lp(CryptoUtil.Utf8("ANDR-v1-pair"), fp, CryptoUtil.Utf8(serverId), CryptoUtil.Utf8(deviceId), pkC, pkS, nC, nS));

    public void Dispose()
    {
        _ecdh.Dispose();
        if (_z is not null) CryptographicOperations.ZeroMemory(_z);
    }
}

/// <summary>Autenticação de cada conexão com a chave do dispositivo (desafio-resposta mútuo).</summary>
public static class SessionAuth
{
    public static byte[] ClientMac(byte[] key, byte[] fp, string serverId, string deviceId, byte[] nS, byte[] nC, long ts) =>
        CryptoUtil.HmacSha256(key, CryptoUtil.Lp(CryptoUtil.Utf8("ANDR-v1-auth"), fp, CryptoUtil.Utf8(serverId),
            CryptoUtil.Utf8(deviceId), nS, nC, CryptoUtil.Long(ts)));

    public static byte[] ServerMac(byte[] key, byte[] nS, byte[] nC) =>
        CryptoUtil.HmacSha256(key, CryptoUtil.Lp(CryptoUtil.Utf8("ANDR-v1-auth-ok"), nS, nC));
}
