namespace AndRemote.Core.Security;

public sealed record PairedDevice(string DeviceId, string Name, byte[] Key, DateTimeOffset PairedAt, DateTimeOffset? LastSeen);

/// <summary>Protege segredos em repouso (DPAPI no Windows; nos testes, uma implementação de memória).</summary>
public interface ISecretProtector
{
    byte[] Protect(byte[] data);
    byte[] Unprotect(byte[] data);
}
