using System.Runtime.InteropServices;
using AndRemote.Core.Input;
using AndRemote.Core.Tests;
using AndRemote.Desktop.Win32;

namespace AndRemote.Desktop.Tests;

/// <summary>Janela de teste numa thread STA própria, recebendo eventos reais do Windows.</summary>
internal sealed class TestWindow : IDisposable
{
    private readonly Thread _thread;
    private readonly ManualResetEventSlim _ready = new();
    public Form Form { get; private set; } = null!;
    public TextBox Box { get; private set; } = null!;
    public List<(MouseButtons Button, int Clicks)> Clicks { get; } = [];
    public List<int> Wheel { get; } = [];

    public TestWindow()
    {
        _thread = new Thread(() =>
        {
            Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
            Form = new Form { Text = "AND Remote teste", Width = 600, Height = 400, StartPosition = FormStartPosition.CenterScreen, TopMost = true };
            Box = new TextBox { Multiline = true, Dock = DockStyle.Top, Height = 150, Font = new Font("Segoe UI", 12) };
            var pad = new Panel { Dock = DockStyle.Fill, BackColor = Color.LightSteelBlue };
            pad.MouseUp += (_, e) => { lock (Clicks) Clicks.Add((e.Button, e.Clicks)); };
            pad.MouseDoubleClick += (_, e) => { lock (Clicks) Clicks.Add((e.Button, 2)); };
            pad.MouseEnter += (_, _) => pad.Focus();
            pad.MouseWheel += (_, e) => { lock (Wheel) Wheel.Add(e.Delta); };
            Form.Controls.Add(pad);
            Form.Controls.Add(Box);
            Form.Shown += (_, _) => _ready.Set();
            Application.Run(Form);
        });
        _thread.SetApartmentState(ApartmentState.STA);
        _thread.Start();
        if (!_ready.Wait(10000)) throw new TimeoutException("Janela de teste não abriu.");
    }

    public T Ui<T>(Func<T> f) => (T)Form.Invoke(f);

    public Point Center(Func<Control> c) => Ui(() => { var ctl = c(); return ctl.PointToScreen(new Point(ctl.Width / 2, ctl.Height / 2)); });

    public void Dispose()
    {
        try { Form.Invoke(Form.Close); } catch (InvalidOperationException) { }
        _thread.Join(5000);
    }
}

[Collection("desktop")]
public class WindowsInputTests
{
    private readonly SendInputSink _sink = new();

    private static Point Cursor()
    {
        Assert.True(NativeMethods.GetCursorPos(out var p), "GetCursorPos falhou: sem área de trabalho interativa?");
        return new Point(p.X, p.Y);
    }

    private void MoveTo(Point target)
    {
        var c = Cursor();
        _sink.Send([InputStep.Move(target.X - c.X, target.Y - c.Y)]);
    }

    private static async Task Until(Func<bool> cond, string what, int ms = 5000)
    {
        var end = Environment.TickCount64 + ms;
        while (!cond())
        {
            if (Environment.TickCount64 > end) throw new TimeoutException("Não aconteceu: " + what);
            await Task.Delay(30);
        }
    }

    [Fact]
    public void Input_struct_has_native_size()
    {
        Assert.Equal(IntPtr.Size == 8 ? 40 : 28, Marshal.SizeOf<NativeMethods.INPUT>());
    }

    [Fact]
    public void Absolute_mapping_hits_exact_pixel()
    {
        foreach (var (w, h) in new[] { (1920, 1080), (3840, 2160), (1366, 768), (5120, 1440) })
            for (var x = 0; x < w; x += 97)
            {
                var (ax, _) = SendInputSink.ToAbsolute(x, 0, 0, 0, w, h);
                Assert.Equal(x, (int)((long)ax * w / 65536));
            }
    }

    [Fact]
    public void Relative_move_moves_cursor_exactly()
    {
        using var w = new TestWindow();
        MoveTo(w.Center(() => w.Form));
        var start = Cursor();
        Assert.Equal(1, _sink.Send([InputStep.Move(37, -21)]));
        Thread.Sleep(50);
        var end = Cursor();
        Assert.Equal(start.X + 37, end.X);
        Assert.Equal(start.Y - 21, end.Y);
        _sink.Send([InputStep.Move(-37, 21)]);
        Thread.Sleep(50);
        Assert.Equal(start, Cursor());
    }

    [Fact]
    public async Task Left_right_double_click_and_wheel_reach_the_window()
    {
        using var w = new TestWindow();
        MoveTo(w.Center(() => w.Form.Controls[0]));
        await Task.Delay(100);
        _sink.Send([InputStep.Mouse(MouseButton.Left, false), InputStep.Mouse(MouseButton.Left, true)]);
        await Until(() => { lock (w.Clicks) return w.Clicks.Any(c => c.Button == MouseButtons.Left); }, "clique esquerdo");
        await Task.Delay(600); // passa do tempo de clique duplo
        _sink.Send([InputStep.Mouse(MouseButton.Right, false), InputStep.Mouse(MouseButton.Right, true)]);
        await Until(() => { lock (w.Clicks) return w.Clicks.Any(c => c.Button == MouseButtons.Right); }, "clique direito");
        await Task.Delay(600);
        _sink.Send([InputStep.Mouse(MouseButton.Left, false), InputStep.Mouse(MouseButton.Left, true), InputStep.Mouse(MouseButton.Left, false), InputStep.Mouse(MouseButton.Left, true)]);
        await Until(() => { lock (w.Clicks) return w.Clicks.Any(c => c.Button == MouseButtons.Left && c.Clicks == 2); }, "clique duplo");
        _sink.Send([InputStep.WheelV(-120)]);
        await Until(() => { lock (w.Wheel) return w.Wheel.Contains(-120); }, "rolagem");
    }

    [Fact]
    public async Task Text_with_accents_shortcuts_and_special_keys_are_typed()
    {
        using var w = new TestWindow();
        MoveTo(w.Center(() => w.Box));
        _sink.Send([InputStep.Mouse(MouseButton.Left, false), InputStep.Mouse(MouseButton.Left, true)]); // foco por clique real
        await Until(() => w.Ui(() => w.Box.Focused), "foco na caixa de texto");

        var planner = new InputPlanner();
        void Cmd(string json)
        {
            var steps = new List<InputStep>();
            Assert.True(planner.TryPlan(AndRemote.Core.Protocol.Message.TryParse(System.Text.Encoding.UTF8.GetBytes(json))!, steps));
            Assert.Equal(steps.Count, _sink.Send(steps.ToArray()));
        }

        Cmd("""{"t":"txt","text":"Ação çé ü ñ € 😀"}""");
        await Until(() => w.Ui(() => w.Box.Text) == "Ação çé ü ñ € 😀", "texto acentuado");

        Cmd("""{"t":"key","k":"backspace"}""");
        Cmd("""{"t":"key","k":"backspace"}"""); // emoji ocupa 2 unidades UTF-16 mas é um caractere
        await Until(() => w.Ui(() => w.Box.Text).StartsWith("Ação çé ü ñ €", StringComparison.Ordinal) && w.Ui(() => w.Box.Text).Length <= 14, "backspace");

        Cmd("""{"t":"key","k":"a","m":["ctrl"]}""");
        Cmd("""{"t":"key","k":"c","m":["ctrl"]}""");
        await Until(() => w.Ui(() => Clipboard.ContainsText() && Clipboard.GetText().StartsWith("Ação", StringComparison.Ordinal)), "Ctrl+A, Ctrl+C");

        Cmd("""{"t":"key","k":"end","m":["ctrl"]}""");
        Cmd("""{"t":"key","k":"enter"}""");
        Cmd("""{"t":"key","k":"v","m":["ctrl"]}""");
        await Until(() => w.Ui(() => w.Box.Lines.Length) == 2 && w.Ui(() => w.Box.Lines[1]).StartsWith("Ação", StringComparison.Ordinal), "Enter + Ctrl+V");

        // O controle EDIT do Win32 tem um único nível de desfazer com agrupamento próprio; basta provar que Ctrl+Z chegou e desfez algo.
        var beforeUndo = w.Ui(() => w.Box.Text);
        Cmd("""{"t":"key","k":"z","m":["ctrl"]}""");
        await Until(() => w.Ui(() => w.Box.Text) != beforeUndo, "Ctrl+Z");
    }

    [Fact]
    public async Task End_to_end_protocol_session_drives_real_windows_input()
    {
        // Servidor real com SendInput + cliente de protocolo real sobre WSS: pareia, autentica, digita e clica.
        using var w = new TestWindow();
        var dir = Directory.CreateTempSubdirectory().FullName;
        var protector = new DpapiProtector();
        using var identity = AndRemote.Core.Security.ServerIdentity.LoadOrCreate(Path.Combine(dir, "id.json"), protector);
        var devices = new AndRemote.Core.Security.DeviceStore(Path.Combine(dir, "dev.json"), protector);
        var gate = new AndRemote.Core.Security.PairingGate();
        var approver = new TestApprover();
        await using var server = new AndRemote.Core.Server.RemoteServer(new AndRemote.Core.Server.ServerOptions { Port = 0 }, identity, devices, gate, approver, _sink);
        await server.StartAsync();
        gate.Open();

        await using var c = await TestClient.ConnectAsync(server.Port);
        var pair = await c.PairAsync("e2e00000-0000-4000-8000-000000000001", "Teste E2E");
        Assert.Equal("auth_ok", (await c.AuthAsync("e2e00000-0000-4000-8000-000000000001", pair.DeviceKey)).GetProperty("t").GetString());

        var target = w.Center(() => w.Box);
        var cur = Cursor();
        await c.CmdAsync("mv", new() { ["dx"] = target.X - cur.X, ["dy"] = target.Y - cur.Y });
        await Until(() => Cursor() == target, "cursor no alvo");
        await c.CmdAsync("btn", new() { ["b"] = "l", ["a"] = "click" });
        await Until(() => w.Ui(() => w.Box.Focused), "foco por clique remoto");
        await c.CmdAsync("txt", new() { ["text"] = "Olá, mundo! ç" });
        await Until(() => w.Ui(() => w.Box.Text) == "Olá, mundo! ç", "texto remoto");
    }
}
