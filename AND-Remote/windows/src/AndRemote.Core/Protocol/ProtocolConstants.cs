namespace AndRemote.Core.Protocol;

/// <summary>Constantes do protocolo AND Remote v1 (ver protocol/PROTOCOL.md).</summary>
public static class ProtocolConstants
{
    public const int Version = 1;
    public const int DefaultPort = 47800;
    public const string WebSocketPath = "/andremote/v1";
    public const string ServiceType = "_andremote._tcp";

    /// <summary>Tamanho máximo de uma mensagem recebida. Mensagens maiores encerram a conexão.</summary>
    public const int MaxMessageBytes = 8 * 1024;

    /// <summary>Máximo de caracteres por mensagem de texto.</summary>
    public const int MaxTextLength = 1000;

    /// <summary>Limite de deslocamento por mensagem de movimento (px) e de rolagem (unidades).</summary>
    public const int MaxMoveDelta = 2000;
    public const int MaxScrollDelta = 12000;

    /// <summary>Tempo sem nenhuma mensagem do cliente após o qual a sessão é encerrada.</summary>
    public static readonly TimeSpan IdleTimeout = TimeSpan.FromSeconds(20);

    /// <summary>Tempo máximo para concluir a autenticação após abrir o socket.</summary>
    public static readonly TimeSpan AuthTimeout = TimeSpan.FromSeconds(10);

    /// <summary>Tolerância de relógio para o carimbo de tempo da autenticação.</summary>
    public static readonly TimeSpan AuthClockSkew = TimeSpan.FromMinutes(10);

    /// <summary>Validade do pareamento depois que o código aparece na tela.</summary>
    public static readonly TimeSpan PairingCodeLifetime = TimeSpan.FromSeconds(120);

    /// <summary>Máximo de mensagens por segundo aceitas de uma sessão autenticada.</summary>
    public const int MaxMessagesPerSecond = 400;
}
