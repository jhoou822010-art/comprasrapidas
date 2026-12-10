using System.Text.Json;
using AndRemote.Core.Input;
using AndRemote.Core.Security;
using AndRemote.Core.Server;

// Host de teste: servidor AND Remote real (TLS, pareamento, autenticação) com um gravador no lugar do SendInput.
// Saída (uma linha por evento): READY <porta> <impressão>, PAIR <código> <nome>, INPUT <json>, SESSION <nome|none>.
// Entrada: "open", "approve", "deny", "revoke <id>", "disconnect", "quit".
var dir = args.Length > 0 ? args[0] : Directory.CreateTempSubdirectory("andremote-host-").FullName;
var protector = new PlainProtector();
using var identity = ServerIdentity.LoadOrCreate(Path.Combine(dir, "identity.json"), protector);
var devices = new DeviceStore(Path.Combine(dir, "devices.json"), protector);
var gate = new PairingGate();
var approver = new StdinApprover();
var server = new RemoteServer(new ServerOptions { Port = 0, ComputerName = "PC-Integracao" }, identity, devices, gate, approver, new PrintSink());
server.ActiveSessionChanged += s => Out.Line($"SESSION {s?.DeviceName ?? "none"}");
await server.StartAsync();
Out.Line($"READY {server.Port} {identity.FingerprintHex}");

string? line;
while ((line = Console.ReadLine()) is not null)
{
    var parts = line.Split(' ', 2);
    switch (parts[0])
    {
        case "open": gate.Open(); Out.Line("OK open"); break;
        case "approve": approver.Decide(true); break;
        case "deny": approver.Decide(false); break;
        case "revoke": foreach (var d in devices.All) devices.Remove(d.DeviceId); Out.Line("OK revoke"); break;
        case "disconnect": server.DisconnectActive(); Out.Line("OK disconnect"); break;
        case "quit": await server.DisposeAsync(); return;
    }
}
await server.DisposeAsync();

internal static class Out
{
    private static readonly Lock L = new();
    public static void Line(string s) { lock (L) { Console.Out.WriteLine(s); Console.Out.Flush(); } }
}

internal sealed class PlainProtector : ISecretProtector
{
    public byte[] Protect(byte[] data) => data;
    public byte[] Unprotect(byte[] data) => data;
}

internal sealed class StdinApprover : IPairingApprover
{
    private TaskCompletionSource<bool>? _tcs;

    public Task<bool> ApproveAsync(PairingRequest request, CancellationToken ct)
    {
        _tcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        ct.Register(() => _tcs.TrySetResult(false));
        Out.Line($"PAIR {request.Code} {request.DeviceName}");
        return _tcs.Task;
    }

    public void Decide(bool ok) => _tcs?.TrySetResult(ok);
}

internal sealed class PrintSink : IInputSink
{
    public int Send(ReadOnlySpan<InputStep> steps)
    {
        var list = steps.ToArray().Select(s => new
        {
            k = s.Kind.ToString(), x = s.X, y = s.Y, b = s.Button.ToString(), up = s.Up, vk = s.Vk, c = (int)s.Char,
        });
        Out.Line("INPUT " + JsonSerializer.Serialize(list));
        return steps.Length;
    }
}
