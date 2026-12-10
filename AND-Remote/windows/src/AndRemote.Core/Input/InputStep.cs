namespace AndRemote.Core.Input;

public enum StepKind : byte { MoveRelative, MouseButton, Wheel, HWheel, Key, Unicode }

public enum MouseButton : byte { None, Left, Right, Middle }

/// <summary>
/// Um evento elementar de entrada, independente de API. O projeto Desktop o converte em uma estrutura INPUT do
/// SendInput. <see cref="Vk"/> usa os códigos de tecla virtual do Windows.
/// </summary>
public readonly record struct InputStep(
    StepKind Kind,
    int X = 0,
    int Y = 0,
    MouseButton Button = MouseButton.None,
    bool Up = false,
    ushort Vk = 0,
    char Char = '\0',
    bool Extended = false)
{
    public static InputStep Move(int dx, int dy) => new(StepKind.MoveRelative, X: dx, Y: dy);
    public static InputStep Mouse(MouseButton b, bool up) => new(StepKind.MouseButton, Button: b, Up: up);
    public static InputStep WheelV(int delta) => new(StepKind.Wheel, Y: delta);
    public static InputStep WheelH(int delta) => new(StepKind.HWheel, X: delta);
    public static InputStep KeyEv(ushort vk, bool up, bool extended) => new(StepKind.Key, Vk: vk, Up: up, Extended: extended);
    public static InputStep Uni(char c, bool up) => new(StepKind.Unicode, Char: c, Up: up);
}

/// <summary>Destino dos eventos (SendInput no Windows; gravador nos testes).</summary>
public interface IInputSink
{
    /// <summary>Envia os eventos em ordem, como um lote. Retorna quantos foram aceitos pelo sistema.</summary>
    int Send(ReadOnlySpan<InputStep> steps);
}
