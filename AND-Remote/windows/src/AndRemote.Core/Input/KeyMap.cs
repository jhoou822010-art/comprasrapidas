using System.Collections.Frozen;

namespace AndRemote.Core.Input;

/// <summary>
/// Lista fechada de teclas aceitas pelo protocolo e seus códigos virtuais do Windows.
/// Qualquer nome fora desta lista é rejeitado: o celular não consegue enviar teclas arbitrárias.
/// </summary>
public static class KeyMap
{
    public readonly record struct VKey(ushort Vk, bool Extended);

    public static readonly FrozenDictionary<string, VKey> Keys = Build();

    public static readonly FrozenDictionary<string, VKey> Modifiers = new Dictionary<string, VKey>
    {
        ["ctrl"] = new(0x11, false),
        ["alt"] = new(0x12, false),
        ["shift"] = new(0x10, false),
        ["win"] = new(0x5B, true),
    }.ToFrozenDictionary();

    /// <summary>Ordem canônica de pressionamento dos modificadores.</summary>
    public static readonly string[] ModifierOrder = ["ctrl", "alt", "shift", "win"];

    private static FrozenDictionary<string, VKey> Build()
    {
        var d = new Dictionary<string, VKey>
        {
            ["enter"] = new(0x0D, false),
            ["esc"] = new(0x1B, false),
            ["tab"] = new(0x09, false),
            ["backspace"] = new(0x08, false),
            ["space"] = new(0x20, false),
            ["delete"] = new(0x2E, true),
            ["insert"] = new(0x2D, true),
            ["home"] = new(0x24, true),
            ["end"] = new(0x23, true),
            ["pgup"] = new(0x21, true),
            ["pgdn"] = new(0x22, true),
            ["left"] = new(0x25, true),
            ["up"] = new(0x26, true),
            ["right"] = new(0x27, true),
            ["down"] = new(0x28, true),
            ["win"] = new(0x5B, true),
            ["menu"] = new(0x5D, true),
            ["printscreen"] = new(0x2C, true),
            ["capslock"] = new(0x14, false),
        };
        for (var i = 1; i <= 12; i++) d[$"f{i}"] = new((ushort)(0x6F + i), false);
        for (var c = 'a'; c <= 'z'; c++) d[c.ToString()] = new((ushort)char.ToUpperInvariant(c), false);
        for (var c = '0'; c <= '9'; c++) d[c.ToString()] = new(c, false);
        return d.ToFrozenDictionary();
    }

    public static readonly FrozenDictionary<string, VKey> Media = new Dictionary<string, VKey>
    {
        ["vol_up"] = new(0xAF, true),
        ["vol_down"] = new(0xAE, true),
        ["mute"] = new(0xAD, true),
        ["next"] = new(0xB0, true),
        ["prev"] = new(0xB1, true),
        ["stop"] = new(0xB2, true),
        ["play_pause"] = new(0xB3, true),
    }.ToFrozenDictionary();

    /// <summary>Apresentação: PageDown/PageUp funcionam no PowerPoint, LibreOffice Impress, Google Slides e leitores de PDF.</summary>
    public static readonly FrozenDictionary<string, string> Presentation = new Dictionary<string, string>
    {
        ["next"] = "pgdn",
        ["prev"] = "pgup",
        ["start"] = "f5",
        ["end"] = "esc",
    }.ToFrozenDictionary();
}
