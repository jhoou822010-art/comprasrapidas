using System.Diagnostics;
using AndRemote.Core.Discovery;
using AndRemote.Core.Security;
using AndRemote.Core.Server;
using AndRemote.Desktop.Win32;
using Microsoft.Extensions.Logging;

namespace AndRemote.Desktop.UI;

/// <summary>Aplicativo de bandeja: ícone, menu, estado da conexão e janelas.</summary>
internal sealed class TrayContext : ApplicationContext, IPairingApprover
{
    private readonly Control _ui = new();
    private readonly NotifyIcon _tray = new();
    private readonly Icon _idleIcon = Theme.LoadIcon("app.ico");
    private readonly Icon _connectedIcon = Theme.LoadIcon("connected.ico");
    private readonly ToolStripMenuItem _status = new() { Enabled = false };
    private readonly ToolStripMenuItem _address = new();
    private readonly ToolStripMenuItem _disconnect = new("Desconectar agora");
    private readonly ToolStripMenuItem _startup = new("Iniciar com o Windows") { CheckOnClick = true };
    private readonly AppSettings _settings;
    private readonly ILogger _log;
    private readonly ISecretProtector _protector = new DpapiProtector();
    private readonly PairingGate _gate = new();
    private ServerIdentity? _identity;
    private DeviceStore? _devices;
    private RemoteServer? _server;
    private MdnsResponder? _mdns;
    private PairingForm? _pairingForm;
    private DevicesForm? _devicesForm;

    public TrayContext(bool fromStartup)
    {
        _ui.CreateControl();
        _settings = AppSettings.Load();
        _log = new FileLogger(AppPaths.LogDir);

        var menu = new ContextMenuStrip { Font = Theme.Body };
        var pair = new ToolStripMenuItem("Parear novo dispositivo…", null, (_, _) => ShowPairing()) { Font = new Font(Theme.Body, FontStyle.Bold) };
        _address.Click += (_, _) => CopyAddress();
        _disconnect.Click += (_, _) => _server?.DisconnectActive();
        _startup.Checked = StartupManager.IsEnabled;
        _startup.CheckedChanged += (_, _) => ToggleStartup();
        menu.Items.AddRange(
        [
            _status,
            _address,
            new ToolStripSeparator(),
            pair,
            new ToolStripMenuItem("Dispositivos pareados…", null, (_, _) => ShowDevices()),
            _disconnect,
            new ToolStripSeparator(),
            _startup,
            new ToolStripMenuItem("Abrir registro (log)", null, (_, _) => OpenLogs()),
            new ToolStripMenuItem("Sair", null, (_, _) => ExitThread()),
        ]);
        _tray.ContextMenuStrip = menu;
        _tray.Icon = _idleIcon;
        _tray.Text = "AND Remote";
        _tray.DoubleClick += (_, _) => ShowPairing();
        _tray.Visible = true;

        _ = StartAsync(fromStartup);
    }

    private async Task StartAsync(bool fromStartup)
    {
        try
        {
            _identity = ServerIdentity.LoadOrCreate(AppPaths.Identity, _protector);
            _devices = new DeviceStore(AppPaths.Devices, _protector);
            var options = new ServerOptions { Port = _settings.Port, ComputerName = Environment.MachineName };
            _server = new RemoteServer(options, _identity, _devices, _gate, this, new SendInputSink(), _log);
            _server.ActiveSessionChanged += s => _ui.BeginInvoke(() => OnSessionChanged(s));
            await _server.StartAsync().ConfigureAwait(true);
            try
            {
                _mdns = new MdnsResponder(Environment.MachineName, _identity.ServerId, _identity.FingerprintHex, _server.Port, _log);
                _mdns.Start();
            }
            catch (System.Net.Sockets.SocketException ex)
            {
                _log.LogWarning(ex, "Descoberta automática indisponível; use a conexão por IP.");
            }
            OnSessionChanged(null);
            _log.LogInformation("AND Remote iniciado. Servidor {Id}, impressão digital {Fp}", _identity.ServerId, _identity.FingerprintHex);
            // Primeiro uso: já abre o pareamento para o usuário não precisar procurar no menu.
            if (_devices.All.Count == 0 && !fromStartup) ShowPairing();
        }
        catch (IOException ex) when (ex.InnerException is System.Net.Sockets.SocketException || ex.Message.Contains("address", StringComparison.OrdinalIgnoreCase))
        {
            Fatal($"A porta {_settings.Port} já está em uso. Feche a outra cópia do AND Remote ou altere \"Port\" em {AppPaths.Settings}.", ex);
        }
        catch (Exception ex)
        {
            Fatal("Não foi possível iniciar o servidor: " + ex.Message, ex);
        }
    }

    private void Fatal(string message, Exception ex)
    {
        _log.LogError(ex, "{Message}", message);
        MessageBox.Show(message, "AND Remote", MessageBoxButtons.OK, MessageBoxIcon.Error);
        ExitThread();
    }

    private string Addresses()
    {
        var port = _server?.Port ?? _settings.Port;
        var ips = MdnsResponder.LocalIPv4Addresses().Where(a => NetworkPolicy.IsLocal(a)).Select(a => $"{a}:{port}").ToList();
        return ips.Count == 0 ? "sem rede local" : string.Join("  ou  ", ips);
    }

    private void OnSessionChanged(SessionInfo? s)
    {
        _disconnect.Enabled = s is not null;
        _address.Text = "Endereço: " + Addresses() + "  (copiar)";
        if (s is null)
        {
            _status.Text = "Aguardando conexão";
            _tray.Icon = _idleIcon;
            _tray.Text = "AND Remote — aguardando conexão";
        }
        else
        {
            _status.Text = $"Conectado: {s.DeviceName} ({s.RemoteAddress})";
            _tray.Icon = _connectedIcon;
            var tip = $"AND Remote — {s.DeviceName}";
            _tray.Text = tip.Length > 63 ? tip[..63] : tip;
            if (_settings.ShowNotifications)
                _tray.ShowBalloonTip(3000, "AND Remote", $"{s.DeviceName} está controlando este computador.", ToolTipIcon.Info);
        }
    }

    private void ShowPairing()
    {
        if (_server is null) return;
        if (_pairingForm is { IsDisposed: false })
        {
            _pairingForm.Activate();
            return;
        }
        _pairingForm = new PairingForm(_gate, Environment.MachineName, Addresses());
        _pairingForm.FormClosed += (_, _) => _pairingForm = null;
        _pairingForm.Show();
    }

    private void ShowDevices()
    {
        if (_devices is null) return;
        if (_devicesForm is { IsDisposed: false })
        {
            _devicesForm.Activate();
            return;
        }
        _devicesForm = new DevicesForm(_devices);
        _devicesForm.FormClosed += (_, _) => _devicesForm = null;
        _devicesForm.Show();
    }

    /// <summary>Chamado pelo servidor quando um celular pede pareamento (com a janela de pareamento aberta).</summary>
    public Task<bool> ApproveAsync(PairingRequest request, CancellationToken cancellationToken)
    {
        var tcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        _ui.BeginInvoke(async () =>
        {
            try
            {
                if (_pairingForm is not { IsDisposed: false } form)
                {
                    tcs.TrySetResult(false);
                    return;
                }
                var allowed = await form.RequestApproval(request, cancellationToken).ConfigureAwait(true);
                tcs.TrySetResult(allowed);
                if (allowed) WatchPairingResult(request);
            }
            catch (Exception ex)
            {
                tcs.TrySetException(ex);
            }
        });
        return tcs.Task;
    }

    private void WatchPairingResult(PairingRequest request)
    {
        // O dispositivo é gravado quando o celular também confirma o código; mostra o resultado quando isso acontecer.
        void Handler()
        {
            if (_devices?.Find(request.DeviceId) is null) return;
            _devices.Changed -= Handler;
            _ui.BeginInvoke(() => _pairingForm?.ShowResult(true, request.DeviceName));
        }
        _devices!.Changed += Handler;
        var t = new System.Windows.Forms.Timer { Interval = (int)Core.Protocol.ProtocolConstants.PairingCodeLifetime.TotalMilliseconds };
        t.Tick += (_, _) => { t.Dispose(); _devices.Changed -= Handler; };
        t.Start();
    }

    private void CopyAddress()
    {
        try { Clipboard.SetText(Addresses()); } catch (System.Runtime.InteropServices.ExternalException) { }
    }

    private void ToggleStartup()
    {
        try
        {
            StartupManager.Set(_startup.Checked);
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or System.Security.SecurityException or IOException)
        {
            MessageBox.Show("Não foi possível alterar a inicialização automática: " + ex.Message, "AND Remote");
        }
    }

    private static void OpenLogs()
    {
        Directory.CreateDirectory(AppPaths.LogDir);
        Process.Start(new ProcessStartInfo("explorer.exe", $"\"{AppPaths.LogDir}\"") { UseShellExecute = true });
    }

    protected override void ExitThreadCore()
    {
        _tray.Visible = false;
        _mdns?.Dispose();
        if (_server is not null)
        {
            try { _server.DisposeAsync().AsTask().Wait(TimeSpan.FromSeconds(3)); } catch (AggregateException) { }
        }
        _identity?.Dispose();
        _tray.Dispose();
        base.ExitThreadCore();
    }
}
