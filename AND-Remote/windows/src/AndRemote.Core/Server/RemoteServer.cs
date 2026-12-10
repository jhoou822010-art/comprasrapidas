using System.Net.WebSockets;
using System.Security.Authentication;
using AndRemote.Core.Input;
using AndRemote.Core.Protocol;
using AndRemote.Core.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Server.Kestrel.Core;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace AndRemote.Core.Server;

/// <summary>
/// Servidor WebSocket sobre TLS (wss) que atende o protocolo AND Remote. Apenas uma sessão controla o computador
/// por vez; uma nova sessão autenticada substitui a anterior.
/// </summary>
public sealed class RemoteServer : IAsyncDisposable
{
    private readonly ServerOptions _options;
    private readonly Lock _lock = new();
    private WebApplication? _app;
    private ClientSession? _active;

    internal ServerIdentity Identity { get; }
    internal DeviceStore Devices { get; }
    internal PairingGate Gate { get; }
    internal AuthThrottle Throttle { get; }
    internal IPairingApprover Approver { get; }
    internal IInputSink Sink { get; }
    internal ILogger Logger { get; }
    internal TimeProvider Time { get; }
    internal string ComputerName => _options.ComputerName;

    public event Action<SessionInfo?>? ActiveSessionChanged;

    public RemoteServer(ServerOptions options, ServerIdentity identity, DeviceStore devices, PairingGate gate,
        IPairingApprover approver, IInputSink sink, ILogger? logger = null, TimeProvider? time = null)
    {
        _options = options;
        Identity = identity;
        Devices = devices;
        Gate = gate;
        Approver = approver;
        Sink = sink;
        Logger = logger ?? NullLogger.Instance;
        Time = time ?? TimeProvider.System;
        Throttle = new AuthThrottle(Time);
        Devices.DeviceRemoved += OnDeviceRemoved;
    }

    public SessionInfo? ActiveSession
    {
        get { lock (_lock) return _active?.Info; }
    }

    public int Port { get; private set; }

    public async Task StartAsync(CancellationToken ct = default)
    {
        var builder = WebApplication.CreateEmptyBuilder(new WebApplicationOptions());
        builder.Services.AddSingleton<ILoggerFactory>(NullLoggerFactory.Instance);
        builder.WebHost.UseKestrelCore().UseKestrelHttpsConfiguration();
        builder.WebHost.ConfigureKestrel(k =>
        {
            k.AddServerHeader = false;
            k.Limits.MaxConcurrentConnections = 16;
            k.Limits.MaxRequestHeadersTotalSize = 8 * 1024;
            k.ListenAnyIP(_options.Port, lo =>
            {
                lo.Protocols = HttpProtocols.Http1;
                lo.UseHttps(h =>
                {
                    h.ServerCertificate = Identity.Certificate;
                    h.SslProtocols = SslProtocols.Tls12 | SslProtocols.Tls13;
                    h.HandshakeTimeout = TimeSpan.FromSeconds(10);
                });
            });
        });
        var app = builder.Build();
        app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.Zero });
        app.Run(HandleAsync);
        await app.StartAsync(ct).ConfigureAwait(false);
        _app = app;
        var addresses = app.Services.GetRequiredService<Microsoft.AspNetCore.Hosting.Server.IServer>()
            .Features.Get<Microsoft.AspNetCore.Hosting.Server.Features.IServerAddressesFeature>()?.Addresses;
        Port = addresses?.Select(a => new Uri(a.Replace("[::]", "localhost", StringComparison.Ordinal).Replace("0.0.0.0", "localhost", StringComparison.Ordinal)).Port).FirstOrDefault() ?? _options.Port;
        Logger.LogInformation("Servidor ouvindo na porta {Port}", Port);
    }

    private async Task HandleAsync(HttpContext ctx)
    {
        var remote = ctx.Connection.RemoteIpAddress;
        if (_options.LocalNetworkOnly && !NetworkPolicy.IsLocal(remote))
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }
        if (ctx.Request.Path != ProtocolConstants.WebSocketPath || !ctx.WebSockets.IsWebSocketRequest)
        {
            ctx.Response.StatusCode = StatusCodes.Status404NotFound;
            return;
        }
        using var ws = await ctx.WebSockets.AcceptWebSocketAsync().ConfigureAwait(false);
        var ip = remote?.IsIPv4MappedToIPv6 == true ? remote.MapToIPv4().ToString() : remote?.ToString() ?? "?";
        var session = new ClientSession(this, ws, ip);
        try
        {
            await session.RunAsync(ctx.RequestAborted).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or IOException)
        {
            // Conexão caiu: tratado em ReleaseSession.
        }
        finally
        {
            ReleaseSession(session);
            await session.FinishAsync().ConfigureAwait(false);
            session.Dispose();
        }
    }

    /// <summary>Torna a sessão ativa; a anterior, se houver, é encerrada.</summary>
    internal void Activate(ClientSession session)
    {
        ClientSession? previous;
        lock (_lock)
        {
            previous = _active;
            _active = session;
        }
        previous?.Terminate(Out.Error(ErrorCodes.Replaced, "Outra sessão assumiu o controle."));
        ActiveSessionChanged?.Invoke(session.Info);
    }

    private void ReleaseSession(ClientSession session)
    {
        bool changed;
        lock (_lock)
        {
            changed = ReferenceEquals(_active, session);
            if (changed) _active = null;
        }
        if (changed) ActiveSessionChanged?.Invoke(null);
    }

    /// <summary>Desconexão imediata solicitada no computador.</summary>
    public void DisconnectActive() => EndActive("user", "Desconectado pelo computador.");

    /// <summary>Encerra a sessão ativa. reason "user" (não reconectar) ou "shutdown" (o celular pode tentar depois).</summary>
    private void EndActive(string reason, string message)
    {
        ClientSession? s;
        lock (_lock) s = _active;
        s?.Terminate(Out.Build(MessageTypes.Bye, ("reason", reason), ("msg", message)));
    }

    private void OnDeviceRemoved(string deviceId)
    {
        ClientSession? s;
        lock (_lock) s = _active;
        if (s?.Info?.DeviceId == deviceId) s.Terminate(Out.Build(MessageTypes.Revoked));
    }

    public async ValueTask DisposeAsync()
    {
        Devices.DeviceRemoved -= OnDeviceRemoved;
        EndActive("shutdown", "O AND Remote foi fechado no computador.");
        await Task.Delay(200).ConfigureAwait(false); // dá tempo da mensagem chegar
        if (_app is not null)
        {
            using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(2));
            await _app.StopAsync(stop.Token).ConfigureAwait(false);
            await _app.DisposeAsync().ConfigureAwait(false);
        }
    }
}
