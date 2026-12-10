namespace AndRemote.Desktop;

internal static class AppPaths
{
    public static string DataDir { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "AND Remote");
    public static string LogDir { get; } = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AND Remote", "logs");
    public static string Identity => Path.Combine(DataDir, "identity.json");
    public static string Devices => Path.Combine(DataDir, "devices.json");
    public static string Settings => Path.Combine(DataDir, "settings.json");
}
