using System.Security.Cryptography;
using AndRemote.Core.Security;

namespace AndRemote.Desktop;

/// <summary>Protege chaves em disco com DPAPI, vinculadas à conta do usuário do Windows.</summary>
internal sealed class DpapiProtector : ISecretProtector
{
    private static readonly byte[] Entropy = "AND Remote v1"u8.ToArray();

    public byte[] Protect(byte[] data) => ProtectedData.Protect(data, Entropy, DataProtectionScope.CurrentUser);

    public byte[] Unprotect(byte[] data) => ProtectedData.Unprotect(data, Entropy, DataProtectionScope.CurrentUser);
}
