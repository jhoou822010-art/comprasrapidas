using System.Runtime.InteropServices;
using AndRemote.Core.Input;
using static AndRemote.Desktop.Win32.NativeMethods;

namespace AndRemote.Desktop.Win32;

/// <summary>
/// Envia os eventos ao Windows com a API SendInput, em um único lote por comando (os eventos de um atalho não se
/// intercalam com os do usuário). Movimentos são aplicados como posição absoluta na área de trabalho virtual
/// (posição atual + deslocamento), o que dá precisão de 1 px em qualquer configuração de monitores e de
/// "precisão do ponteiro" do Windows.
/// </summary>
internal sealed class SendInputSink : IInputSink
{
    private static readonly int InputSize = Marshal.SizeOf<INPUT>();

    public int Send(ReadOnlySpan<InputStep> steps)
    {
        if (steps.IsEmpty) return 0;
        var inputs = new INPUT[steps.Length];
        for (var i = 0; i < steps.Length; i++) inputs[i] = Convert(steps[i]);
        return (int)SendInput((uint)inputs.Length, inputs, InputSize);
    }

    internal static INPUT Convert(in InputStep s) => s.Kind switch
    {
        StepKind.MoveRelative => MoveTo(s.X, s.Y),
        StepKind.MouseButton => Mouse(ButtonFlags(s.Button, s.Up), 0),
        StepKind.Wheel => Mouse(MOUSEEVENTF_WHEEL, unchecked((uint)s.Y)),
        StepKind.HWheel => Mouse(MOUSEEVENTF_HWHEEL, unchecked((uint)s.X)),
        StepKind.Key => new INPUT
        {
            type = INPUT_KEYBOARD,
            u = new InputUnion
            {
                ki = new KEYBDINPUT
                {
                    wVk = s.Vk,
                    wScan = (ushort)MapVirtualKey(s.Vk, 0),
                    dwFlags = (s.Up ? KEYEVENTF_KEYUP : 0) | (s.Extended ? KEYEVENTF_EXTENDEDKEY : 0),
                    dwExtraInfo = ExtraInfoTag,
                },
            },
        },
        StepKind.Unicode => new INPUT
        {
            type = INPUT_KEYBOARD,
            u = new InputUnion
            {
                ki = new KEYBDINPUT
                {
                    wVk = 0,
                    wScan = s.Char,
                    dwFlags = KEYEVENTF_UNICODE | (s.Up ? KEYEVENTF_KEYUP : 0),
                    dwExtraInfo = ExtraInfoTag,
                },
            },
        },
        _ => throw new ArgumentOutOfRangeException(nameof(s)),
    };

    private static INPUT Mouse(uint flags, uint data) => new()
    {
        type = INPUT_MOUSE,
        u = new InputUnion { mi = new MOUSEINPUT { dwFlags = flags, mouseData = data, dwExtraInfo = ExtraInfoTag } },
    };

    private static uint ButtonFlags(MouseButton b, bool up) => b switch
    {
        MouseButton.Left => up ? MOUSEEVENTF_LEFTUP : MOUSEEVENTF_LEFTDOWN,
        MouseButton.Right => up ? MOUSEEVENTF_RIGHTUP : MOUSEEVENTF_RIGHTDOWN,
        MouseButton.Middle => up ? MOUSEEVENTF_MIDDLEUP : MOUSEEVENTF_MIDDLEDOWN,
        _ => throw new ArgumentOutOfRangeException(nameof(b)),
    };

    private static INPUT MoveTo(int dx, int dy)
    {
        if (!GetCursorPos(out var p))
            return Mouse(MOUSEEVENTF_MOVE, 0) with { u = new InputUnion { mi = new MOUSEINPUT { dx = dx, dy = dy, dwFlags = MOUSEEVENTF_MOVE, dwExtraInfo = ExtraInfoTag } } };
        var vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
        var vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
        var vw = Math.Max(1, GetSystemMetrics(SM_CXVIRTUALSCREEN));
        var vh = Math.Max(1, GetSystemMetrics(SM_CYVIRTUALSCREEN));
        var x = Math.Clamp(p.X + dx, vx, vx + vw - 1);
        var y = Math.Clamp(p.Y + dy, vy, vy + vh - 1);
        var (ax, ay) = ToAbsolute(x, y, vx, vy, vw, vh);
        return new INPUT
        {
            type = INPUT_MOUSE,
            u = new InputUnion
            {
                mi = new MOUSEINPUT { dx = ax, dy = ay, dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, dwExtraInfo = ExtraInfoTag },
            },
        };
    }

    /// <summary>
    /// Converte pixel da área virtual em coordenada normalizada 0..65535. O Windows faz pixel = abs * largura / 65536
    /// (truncado); por isso arredonda-se para cima, o que leva exatamente ao pixel desejado.
    /// </summary>
    internal static (int X, int Y) ToAbsolute(int x, int y, int vx, int vy, int vw, int vh) =>
        ((int)(((long)(x - vx) * 65536 + vw - 1) / vw), (int)(((long)(y - vy) * 65536 + vh - 1) / vh));
}
