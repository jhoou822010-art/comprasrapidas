using AndRemote.Core.Input;

namespace AndRemote.Core.Tests;

/// <summary>Comandos, desconexão, reconexão e revogação numa sessão autenticada real.</summary>
public class SessionTests
{
    private static async Task<(ServerFixture F, TestClient C)> ConnectedAsync()
    {
        var f = await PairingAndAuthTests.PairedFixture();
        var c = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint);
        var r = await c.AuthAsync(PairingAndAuthTests.DeviceId, f.Devices.Find(PairingAndAuthTests.DeviceId)!.Key);
        Assert.Equal("auth_ok", r.GetProperty("t").GetString());
        return (f, c);
    }

    [Fact]
    public async Task Mouse_move_click_double_click_and_scroll_reach_the_sink()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        await c.CmdAsync("mv", new() { ["dx"] = 15, ["dy"] = -7 });
        await c.CmdAsync("btn", new() { ["b"] = "l", ["a"] = "click" });
        await c.CmdAsync("btn", new() { ["b"] = "r", ["a"] = "click" });
        await c.CmdAsync("btn", new() { ["b"] = "l", ["a"] = "dbl" });
        await c.CmdAsync("scr", new() { ["v"] = -240, ["h"] = 120 });
        var steps = await f.Sink.WaitForAsync(s => s.Count(x => x.Kind is StepKind.Wheel or StepKind.HWheel) == 2);

        var moves = steps.Where(s => s.Kind == StepKind.MoveRelative).ToList();
        Assert.Equal(15, moves.Sum(m => m.X));
        Assert.Equal(-7, moves.Sum(m => m.Y));
        var buttons = steps.Where(s => s.Kind == StepKind.MouseButton).Select(s => (s.Button, s.Up)).ToList();
        Assert.Equal(
        [
            (MouseButton.Left, false), (MouseButton.Left, true),
            (MouseButton.Right, false), (MouseButton.Right, true),
            (MouseButton.Left, false), (MouseButton.Left, true), (MouseButton.Left, false), (MouseButton.Left, true),
        ], buttons);
        Assert.Contains(steps, s => s.Kind == StepKind.Wheel && s.Y == -240);
        Assert.Contains(steps, s => s.Kind == StepKind.HWheel && s.X == 120);
    }

    [Fact]
    public async Task Many_small_moves_are_delivered_without_losing_precision()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        for (var i = 0; i < 200; i++) await c.CmdAsync("mv", new() { ["dx"] = 1, ["dy"] = 2 });
        var steps = await f.Sink.WaitForAsync(s => s.Where(x => x.Kind == StepKind.MoveRelative).Sum(x => x.X) >= 200);
        var moves = steps.Where(s => s.Kind == StepKind.MoveRelative).ToList();
        Assert.Equal(200, moves.Sum(m => m.X));
        Assert.Equal(400, moves.Sum(m => m.Y));
        Assert.True(moves.Count <= 200); // pode agrupar, nunca duplicar
    }

    [Fact]
    public async Task Text_with_accents_and_emoji_is_sent_as_unicode()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        const string text = "Ação ç é ü ñ ã õ € 😀";
        await c.CmdAsync("txt", new() { ["text"] = text });
        var steps = await f.Sink.WaitForAsync(s => s.Count >= text.Length * 2);
        var typed = new string([.. steps.Where(s => s.Kind == StepKind.Unicode && !s.Up).Select(s => s.Char)]);
        Assert.Equal(text, typed);
    }

    [Fact]
    public async Task Shortcuts_and_special_keys_are_mapped()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        await c.CmdAsync("key", new() { ["k"] = "c", ["m"] = new[] { "ctrl" } });
        await c.CmdAsync("key", new() { ["k"] = "enter" });
        await c.CmdAsync("key", new() { ["k"] = "tab", ["m"] = new[] { "shift", "alt" } });
        var steps = await f.Sink.WaitForAsync(s => s.Count >= 10);
        var keys = steps.Select(s => (s.Vk, s.Up)).ToList();
        Assert.Equal(
        [
            (0x11, false), (0x43, false), (0x43, true), (0x11, true),       // Ctrl+C
            (0x0D, false), (0x0D, true),                                    // Enter
            (0x12, false), (0x10, false), (0x09, false), (0x09, true), (0x10, true), (0x12, true), // Alt+Shift+Tab (ordem canônica)
        ], keys.Select(k => ((int)k.Vk, k.Up)).ToList());
    }

    [Fact]
    public async Task Media_and_presentation_commands_are_mapped()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        foreach (var a in new[] { "vol_up", "vol_down", "mute", "play_pause", "next", "prev" })
            await c.CmdAsync("media", new() { ["a"] = a });
        foreach (var a in new[] { "next", "prev", "start", "end" })
            await c.CmdAsync("pres", new() { ["a"] = a });
        var steps = await f.Sink.WaitForAsync(s => s.Count >= 20);
        var downs = steps.Where(s => !s.Up).Select(s => (int)s.Vk).ToList();
        Assert.Equal([0xAF, 0xAE, 0xAD, 0xB3, 0xB0, 0xB1, 0x22, 0x21, 0x74, 0x1B], downs);
    }

    [Theory]
    [InlineData("""{"t":"key","k":"calc"}""")]                      // tecla fora da lista
    [InlineData("""{"t":"key","k":"c","m":["hyper"]}""")]           // modificador inexistente
    [InlineData("""{"t":"exec","cmd":"cmd.exe /c del *"}""")]       // comando arbitrário
    [InlineData("""{"t":"mv","dx":999999,"dy":0}""")]               // fora dos limites
    [InlineData("""{"t":"media","a":"shutdown"}""")]
    public async Task Unknown_or_invalid_commands_terminate_the_session_without_input(string json)
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        await c.SendRawAsync(json.Replace("{", "{\"s\":1,", StringComparison.Ordinal));
        var last = await c.ReceiveUntilClosedAsync();
        Assert.Equal("bad_message", last!.Value.GetProperty("code").GetString());
        Assert.Empty(f.Sink.Snapshot());
    }

    [Fact]
    public async Task Repeated_sequence_number_is_rejected()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        await c.SendRawAsync("""{"t":"btn","s":5,"b":"l","a":"click"}""");
        await f.Sink.WaitForAsync(s => s.Count == 2);
        await c.SendRawAsync("""{"t":"btn","s":5,"b":"l","a":"click"}""");
        var last = await c.ReceiveUntilClosedAsync();
        Assert.Equal("bad_sequence", last!.Value.GetProperty("code").GetString());
        Assert.Equal(2, f.Sink.Snapshot().Count(s => s.Kind == StepKind.MouseButton)); // só o primeiro clique
    }

    [Fact]
    public async Task Flooding_is_rate_limited()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        for (var i = 0; i < 1000 && c.State == System.Net.WebSockets.WebSocketState.Open; i++)
        {
            try { await c.CmdAsync("ping"); } catch (System.Net.WebSockets.WebSocketException) { break; }
        }
        JsonCodeSeen? seen = null;
        try
        {
            while (true)
            {
                var m = await c.ReceiveAsync();
                if (m.GetProperty("t").GetString() == "err") { seen = new(m.GetProperty("code").GetString()!); break; }
            }
        }
        catch (System.Net.WebSockets.WebSocketException) { }
        Assert.Equal("rate_limited", seen?.Code);
    }

    private sealed record JsonCodeSeen(string Code);

    [Fact]
    public async Task Ping_gets_pong()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        await c.CmdAsync("ping");
        Assert.Equal("pong", (await c.ReceiveAsync()).GetProperty("t").GetString());
    }

    [Fact]
    public async Task Disconnect_from_computer_releases_held_buttons()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        await c.CmdAsync("btn", new() { ["b"] = "l", ["a"] = "down" }); // arrastando
        await f.Sink.WaitForAsync(s => s.Any(x => x.Kind == StepKind.MouseButton && !x.Up));
        f.Server.DisconnectActive();
        var last = await c.ReceiveUntilClosedAsync();
        Assert.Equal("bye", last!.Value.GetProperty("t").GetString());
        await f.Sink.WaitForAsync(s => s.Any(x => x.Kind == StepKind.MouseButton && x.Up));
        await PairingAndAuthTests.WaitUntil(() => f.Server.ActiveSession is null);
    }

    [Fact]
    public async Task Phone_dropping_connection_releases_held_buttons()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f;
        await c.CmdAsync("btn", new() { ["b"] = "l", ["a"] = "down" });
        await f.Sink.WaitForAsync(s => s.Any(x => x.Kind == StepKind.MouseButton && !x.Up));
        await c.DisposeAsync();
        await f.Sink.WaitForAsync(s => s.Any(x => x.Kind == StepKind.MouseButton && x.Up));
        await PairingAndAuthTests.WaitUntil(() => f.Server.ActiveSession is null);
    }

    [Fact]
    public async Task Reconnect_after_disconnect_authenticates_again()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f;
        await c.DisposeAsync();
        await PairingAndAuthTests.WaitUntil(() => f.Server.ActiveSession is null);
        await using var c2 = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint);
        var r = await c2.AuthAsync(PairingAndAuthTests.DeviceId, f.Devices.Find(PairingAndAuthTests.DeviceId)!.Key);
        Assert.Equal("auth_ok", r.GetProperty("t").GetString());
        await c2.CmdAsync("btn", new() { ["b"] = "l", ["a"] = "click" });
        await f.Sink.WaitForAsync(s => s.Count(x => x.Kind == StepKind.MouseButton) == 2);
    }

    [Fact]
    public async Task New_session_replaces_the_previous_one()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        await using var c2 = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint);
        Assert.Equal("auth_ok", (await c2.AuthAsync(PairingAndAuthTests.DeviceId, f.Devices.Find(PairingAndAuthTests.DeviceId)!.Key)).GetProperty("t").GetString());
        var last = await c.ReceiveUntilClosedAsync();
        Assert.Equal("replaced", last!.Value.GetProperty("code").GetString());
    }

    [Fact]
    public async Task Revoking_device_on_computer_ends_session_and_blocks_reconnect()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        var key = f.Devices.Find(PairingAndAuthTests.DeviceId)!.Key;
        Assert.True(f.Devices.Remove(PairingAndAuthTests.DeviceId));
        var last = await c.ReceiveUntilClosedAsync();
        Assert.Equal("revoked", last!.Value.GetProperty("t").GetString());
        await using var c2 = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint);
        Assert.Equal("unknown_device", (await c2.AuthAsync(PairingAndAuthTests.DeviceId, key)).GetProperty("code").GetString());
    }

    [Fact]
    public async Task Phone_can_unpair_itself()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        await c.CmdAsync("unpair");
        var last = await c.ReceiveUntilClosedAsync();
        Assert.Equal("revoked", last!.Value.GetProperty("t").GetString());
        Assert.Empty(f.Devices.All);
    }

    [Fact]
    public async Task Unpair_is_not_lost_when_a_new_connection_replaces_the_session()
    {
        // O app esquece o PC e reconecta logo em seguida; o "unpair" ainda estava atrás de um comando lento na fila.
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        var key = f.Devices.Find(PairingAndAuthTests.DeviceId)!.Key;
        f.Sink.DelayMs = 500;
        await c.CmdAsync("btn", new() { ["b"] = "l", ["a"] = "click" });
        await f.Sink.WaitForAsync(s => s.Count > 0); // o consumidor está "ocupado" por 500 ms
        await c.CmdAsync("unpair");

        await using var again = await TestClient.ConnectAsync(f.Port, f.Identity.Fingerprint);
        var r = await again.AuthAsync(PairingAndAuthTests.DeviceId, key);
        Assert.Equal("err", r.GetProperty("t").GetString());
        Assert.Equal("unknown_device", r.GetProperty("code").GetString());
        Assert.Empty(f.Devices.All);
    }

    [Fact]
    public async Task Blocked_input_is_reported_to_phone()
    {
        var (f, c) = await ConnectedAsync();
        await using var _ = f; await using var __ = c;
        f.Sink.AcceptLimit = 0; // simula o Windows recusando (janela elevada/UAC)
        await c.CmdAsync("btn", new() { ["b"] = "l", ["a"] = "click" });
        var m = await c.ReceiveAsync();
        Assert.Equal("warn", m.GetProperty("t").GetString());
        Assert.Equal("input_blocked", m.GetProperty("code").GetString());
    }
}
