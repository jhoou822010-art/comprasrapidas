namespace AndRemote.Core.Server;

public sealed record PairingRequest(string DeviceId, string DeviceName, string RemoteAddress, string Code, DateTimeOffset ExpiresAt);

/// <summary>Pede ao usuário do computador autorização explícita para parear (janela com o código).</summary>
public interface IPairingApprover
{
    /// <summary>Retorna true somente se o usuário clicar em "Permitir". O token é cancelado se o celular desistir ou o tempo acabar.</summary>
    Task<bool> ApproveAsync(PairingRequest request, CancellationToken cancellationToken);
}

public sealed record SessionInfo(string DeviceId, string DeviceName, string RemoteAddress, DateTimeOffset ConnectedAt);

public sealed class ServerOptions
{
    public int Port { get; set; } = Protocol.ProtocolConstants.DefaultPort;
    public string ComputerName { get; set; } = Environment.MachineName;

    /// <summary>Aceita somente endereços de rede local (privados, link-local, loopback). Sempre ativo em produção.</summary>
    public bool LocalNetworkOnly { get; set; } = true;
}
