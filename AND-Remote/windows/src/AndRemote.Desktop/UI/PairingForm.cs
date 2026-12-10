using AndRemote.Core.Security;
using AndRemote.Core.Server;

namespace AndRemote.Desktop.UI;

/// <summary>
/// Janela "Parear novo dispositivo". Enquanto aberta, o computador aceita pedidos de pareamento.
/// Quando um celular pede, mostra o código de 6 dígitos e exige o clique em "Permitir".
/// </summary>
internal sealed class PairingForm : Form
{
    private readonly PairingGate _gate;
    private readonly Label _title = new() { AutoSize = true, Font = Theme.Title, ForeColor = Theme.Primary };
    private readonly Label _text = new() { AutoSize = true, MaximumSize = new Size(440, 0) };
    private readonly Label _code = new() { AutoSize = true, Font = Theme.Code, ForeColor = Theme.Primary, Visible = false };
    private readonly Label _timer = new() { AutoSize = true, ForeColor = Color.DimGray };
    private readonly Button _allow = Theme.MakeButton("Permitir", primary: true);
    private readonly Button _deny = Theme.MakeButton("Recusar");
    private readonly Button _close = Theme.MakeButton("Fechar");
    private readonly System.Windows.Forms.Timer _tick = new() { Interval = 500 };
    private TaskCompletionSource<bool>? _pending;
    private CancellationTokenRegistration _pendingReg;
    private DateTimeOffset _deadline;

    public PairingForm(PairingGate gate, string computerName, string addresses)
    {
        _gate = gate;
        Theme.Apply(this);
        Text = "AND Remote — Parear novo dispositivo";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        ShowInTaskbar = true;
        TopMost = true;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Padding = new Padding(24);

        var buttons = new FlowLayoutPanel { AutoSize = true, FlowDirection = FlowDirection.RightToLeft, Dock = DockStyle.Fill, Margin = new Padding(0, 16, 0, 0) };
        buttons.Controls.AddRange([_close, _allow, _deny]);
        var layout = new TableLayoutPanel { AutoSize = true, ColumnCount = 1, Dock = DockStyle.Fill };
        foreach (var c in new Control[] { _title, _text, _code, _timer, buttons })
        {
            c.Margin = new Padding(0, 0, 0, 10);
            layout.Controls.Add(c);
        }
        Controls.Add(layout);

        _allow.Click += (_, _) => Resolve(true);
        _deny.Click += (_, _) => Resolve(false);
        _close.Click += (_, _) => Close();
        _tick.Tick += (_, _) => UpdateTimer();

        ShowWaiting(computerName, addresses);
        _gate.Open();
        _deadline = _gate.OpenUntil;
        _tick.Start();
    }

    private string _computer = "";
    private string _addresses = "";

    private void ShowWaiting(string computerName, string addresses)
    {
        _computer = computerName;
        _addresses = addresses;
        _title.Text = "Aguardando o celular…";
        _text.Text = $"No celular, abra o AND Remote e toque em \"{computerName}\" na lista.\n" +
                     $"Se ele não aparecer, use \"Conectar por IP\" com: {addresses}";
        _code.Visible = false;
        _allow.Visible = _deny.Visible = false;
        _close.Visible = true;
        _close.Text = "Cancelar";
        _deadline = _gate.OpenUntil;
    }

    /// <summary>Exibe o pedido e espera a decisão do usuário (chamado na thread da interface).</summary>
    public Task<bool> RequestApproval(PairingRequest request, CancellationToken ct)
    {
        Resolve(false); // só um pedido por vez
        _pending = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        _pendingReg = ct.Register(() => BeginInvoke(() =>
        {
            if (_pending is null) return;
            Resolve(false);
            _title.Text = "Pareamento cancelado";
            _text.Text = "O celular desistiu, o código foi digitado errado ou o tempo acabou.";
            _close.Text = "Fechar";
        }));
        _title.Text = "Permitir este dispositivo?";
        _text.Text = $"\"{request.DeviceName}\" ({request.RemoteAddress}) quer controlar o mouse e o teclado deste computador.\n\n" +
                     "Confira se é o seu celular e digite nele o código abaixo. Depois clique em Permitir.";
        _code.Text = $"{request.Code[..3]} {request.Code[3..]}";
        _code.Visible = true;
        _allow.Visible = _deny.Visible = true;
        _close.Visible = false;
        _deadline = request.ExpiresAt;
        Activate();
        BringToFront();
        return _pending.Task;
    }

    private void Resolve(bool allowed)
    {
        var p = _pending;
        if (p is null) return;
        _pending = null;
        _pendingReg.Dispose();
        p.TrySetResult(allowed);
        _allow.Visible = _deny.Visible = false;
        _close.Visible = true;
        _close.Text = "Fechar";
        if (allowed)
        {
            _title.Text = "Autorizado";
            _text.Text = "Termine a confirmação no celular. Esta janela fecha sozinha.";
        }
        else
        {
            _title.Text = "Pedido recusado";
            _text.Text = "Nenhum dispositivo foi pareado.";
            _code.Visible = false;
        }
    }

    public void ShowResult(bool success, string deviceName)
    {
        if (success)
        {
            _title.Text = "Pareado com sucesso";
            _text.Text = $"\"{deviceName}\" agora pode controlar este computador. Remova-o a qualquer momento em \"Dispositivos pareados\".";
            _code.Visible = false;
            var t = new System.Windows.Forms.Timer { Interval = 2500 };
            t.Tick += (_, _) => { t.Dispose(); Close(); };
            t.Start();
        }
    }

    private void UpdateTimer()
    {
        var left = _deadline - DateTimeOffset.UtcNow;
        if (_pending is null && !_gate.IsOpen && _title.Text == "Aguardando o celular…")
        {
            _title.Text = _gate.IsLocked ? "Pareamento bloqueado" : "Tempo esgotado";
            _text.Text = _gate.IsLocked
                ? "Muitas tentativas falharam. Aguarde 5 minutos e tente de novo."
                : "Abra \"Parear novo dispositivo\" novamente para tentar outra vez.";
            _close.Text = "Fechar";
        }
        _timer.Text = left > TimeSpan.Zero && (_pending is not null || _gate.IsOpen) ? $"Expira em {left:m\\:ss}" : "";
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        Resolve(false);
        _tick.Dispose();
        _gate.Close();
        base.OnFormClosed(e);
    }
}
