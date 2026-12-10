namespace AndRemote.Desktop.UI;

internal static class Theme
{
    public static readonly Color Primary = Color.FromArgb(0x30, 0x3F, 0x9F);
    public static readonly Color Accent = Color.FromArgb(0x00, 0xA8, 0x96);
    public static readonly Font Body = new("Segoe UI", 10f);
    public static readonly Font Title = new("Segoe UI Semibold", 13f);
    public static readonly Font Code = new("Consolas", 34f, FontStyle.Bold);

    public static Icon LoadIcon(string name)
    {
        using var s = typeof(Theme).Assembly.GetManifestResourceStream(name) ?? throw new InvalidOperationException(name);
        return new Icon(s);
    }

    public static void Apply(Form f)
    {
        f.AutoScaleMode = AutoScaleMode.Dpi;
        f.Font = Body;
        f.BackColor = Color.White;
        f.Icon = LoadIcon("app.ico");
        f.StartPosition = FormStartPosition.CenterScreen;
    }

    public static Button MakeButton(string text, bool primary = false)
    {
        var b = new Button
        {
            Text = text,
            AutoSize = true,
            MinimumSize = new Size(110, 36),
            Padding = new Padding(10, 2, 10, 2),
            FlatStyle = FlatStyle.Flat,
            UseVisualStyleBackColor = false,
            BackColor = primary ? Primary : Color.FromArgb(0xEE, 0xEE, 0xF2),
            ForeColor = primary ? Color.White : Color.Black,
            Cursor = Cursors.Hand,
        };
        b.FlatAppearance.BorderSize = 0;
        return b;
    }
}
