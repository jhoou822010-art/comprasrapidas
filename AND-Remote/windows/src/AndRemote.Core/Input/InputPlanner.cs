using AndRemote.Core.Protocol;

namespace AndRemote.Core.Input;

/// <summary>
/// Converte mensagens autenticadas do protocolo em eventos de entrada. Valida todos os campos e limites; rejeita
/// o que não estiver previsto. Guarda os botões do mouse pressionados para soltá-los ao desconectar.
/// </summary>
public sealed class InputPlanner
{
    private readonly HashSet<MouseButton> _held = [];

    public IReadOnlyCollection<MouseButton> HeldButtons => _held;

    /// <summary>Planeja os eventos de uma mensagem. Retorna false se a mensagem for inválida.</summary>
    public bool TryPlan(Message m, List<InputStep> output)
    {
        switch (m.Type)
        {
            case MessageTypes.Move:
                {
                    var dx = m.Int("dx"); var dy = m.Int("dy");
                    if (dx is null || dy is null || Math.Abs(dx.Value) > ProtocolConstants.MaxMoveDelta || Math.Abs(dy.Value) > ProtocolConstants.MaxMoveDelta) return false;
                    if (dx != 0 || dy != 0) output.Add(InputStep.Move(dx.Value, dy.Value));
                    return true;
                }
            case MessageTypes.Button:
                return PlanButton(m.Str("b", 1), m.Str("a", 8), output);
            case MessageTypes.Scroll:
                {
                    var v = m.Int("v") ?? 0; var h = m.Int("h") ?? 0;
                    if (Math.Abs(v) > ProtocolConstants.MaxScrollDelta || Math.Abs(h) > ProtocolConstants.MaxScrollDelta) return false;
                    if (v != 0) output.Add(InputStep.WheelV(v));
                    if (h != 0) output.Add(InputStep.WheelH(h));
                    return true;
                }
            case MessageTypes.Text:
                return PlanText(m.Str("text", ProtocolConstants.MaxTextLength), output);
            case MessageTypes.Key:
                {
                    var mods = m.StrArray("m", 4);
                    return mods is not null && PlanKey(m.Str("k", 16), mods, output);
                }
            case MessageTypes.Media:
                {
                    var a = m.Str("a", 16);
                    if (a is null || !KeyMap.Media.TryGetValue(a, out var k)) return false;
                    Press(k, output);
                    return true;
                }
            case MessageTypes.Presentation:
                {
                    var a = m.Str("a", 8);
                    if (a is null || !KeyMap.Presentation.TryGetValue(a, out var keyName)) return false;
                    Press(KeyMap.Keys[keyName], output);
                    return true;
                }
            default:
                return false;
        }
    }

    /// <summary>Eventos para soltar tudo o que ficou pressionado (chamado ao encerrar a sessão).</summary>
    public void ReleaseAll(List<InputStep> output)
    {
        foreach (var b in _held) output.Add(InputStep.Mouse(b, up: true));
        _held.Clear();
    }

    private bool PlanButton(string? b, string? a, List<InputStep> output)
    {
        var button = b switch { "l" => MouseButton.Left, "r" => MouseButton.Right, "m" => MouseButton.Middle, _ => MouseButton.None };
        if (button == MouseButton.None) return false;
        switch (a)
        {
            case "click":
                if (_held.Remove(button)) output.Add(InputStep.Mouse(button, true));
                output.Add(InputStep.Mouse(button, false));
                output.Add(InputStep.Mouse(button, true));
                return true;
            case "dbl":
                if (_held.Remove(button)) output.Add(InputStep.Mouse(button, true));
                for (var i = 0; i < 2; i++)
                {
                    output.Add(InputStep.Mouse(button, false));
                    output.Add(InputStep.Mouse(button, true));
                }
                return true;
            case "down":
                if (_held.Add(button)) output.Add(InputStep.Mouse(button, false));
                return true;
            case "up":
                if (_held.Remove(button)) output.Add(InputStep.Mouse(button, true));
                return true;
            default:
                return false;
        }
    }

    private static bool PlanKey(string? key, IReadOnlyList<string> mods, List<InputStep> output)
    {
        if (key is null || !KeyMap.Keys.TryGetValue(key, out var vk)) return false;
        var set = new HashSet<string>(StringComparer.Ordinal);
        foreach (var mod in mods)
            if (!KeyMap.Modifiers.ContainsKey(mod) || !set.Add(mod)) return false;
        if (key == "win" && set.Contains("win")) return false;

        var ordered = KeyMap.ModifierOrder.Where(set.Contains).Select(n => KeyMap.Modifiers[n]).ToList();
        foreach (var mk in ordered) output.Add(InputStep.KeyEv(mk.Vk, false, mk.Extended));
        Press(vk, output);
        for (var i = ordered.Count - 1; i >= 0; i--) output.Add(InputStep.KeyEv(ordered[i].Vk, true, ordered[i].Extended));
        return true;
    }

    private static void Press(KeyMap.VKey k, List<InputStep> output)
    {
        output.Add(InputStep.KeyEv(k.Vk, false, k.Extended));
        output.Add(InputStep.KeyEv(k.Vk, true, k.Extended));
    }

    /// <summary>
    /// Texto livre é enviado como caracteres Unicode (KEYEVENTF_UNICODE), o que preserva acentos, cedilha e emojis
    /// independentemente do layout de teclado do Windows. Quebra de linha vira Enter e tabulação vira Tab.
    /// </summary>
    private static bool PlanText(string? text, List<InputStep> output)
    {
        if (string.IsNullOrEmpty(text)) return false;
        for (var i = 0; i < text.Length; i++)
        {
            var c = text[i];
            if (c == '\r')
            {
                if (i + 1 < text.Length && text[i + 1] == '\n') continue;
                Press(KeyMap.Keys["enter"], output);
            }
            else if (c == '\n') Press(KeyMap.Keys["enter"], output);
            else if (c == '\t') Press(KeyMap.Keys["tab"], output);
            else if (char.IsControl(c)) continue;
            else
            {
                output.Add(InputStep.Uni(c, false));
                output.Add(InputStep.Uni(c, true));
            }
        }
        return true;
    }
}
