using System.Text.Json;

namespace AndRemote.Desktop;

internal sealed class AppSettings
{
    public int Port { get; set; } = Core.Protocol.ProtocolConstants.DefaultPort;
    public bool ShowNotifications { get; set; } = true;

    private static readonly JsonSerializerOptions Options = new() { WriteIndented = true };

    public static AppSettings Load()
    {
        try
        {
            if (File.Exists(AppPaths.Settings))
            {
                var s = JsonSerializer.Deserialize<AppSettings>(File.ReadAllBytes(AppPaths.Settings)) ?? new AppSettings();
                if (s.Port is < 1024 or > 65535) s.Port = Core.Protocol.ProtocolConstants.DefaultPort;
                return s;
            }
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
        }
        return new AppSettings();
    }

    public void Save()
    {
        Directory.CreateDirectory(AppPaths.DataDir);
        File.WriteAllBytes(AppPaths.Settings, JsonSerializer.SerializeToUtf8Bytes(this, Options));
    }
}
