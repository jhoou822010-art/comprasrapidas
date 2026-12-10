using Microsoft.Extensions.Logging;

namespace AndRemote.Desktop;

/// <summary>Registro simples em arquivo (sem dependências), com rotação ao passar de 1 MB.</summary>
internal sealed class FileLogger : ILogger
{
    private readonly string _path;
    private readonly Lock _lock = new();

    public FileLogger(string dir)
    {
        Directory.CreateDirectory(dir);
        _path = Path.Combine(dir, "andremote.log");
    }

    public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

    public bool IsEnabled(LogLevel logLevel) => logLevel >= LogLevel.Information;

    public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
    {
        if (!IsEnabled(logLevel)) return;
        var line = $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} [{logLevel}] {formatter(state, exception)}{(exception is null ? "" : " " + exception.Message)}{Environment.NewLine}";
        lock (_lock)
        {
            try
            {
                if (File.Exists(_path) && new FileInfo(_path).Length > 1_000_000) File.Move(_path, _path + ".1", overwrite: true);
                File.AppendAllText(_path, line);
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }
}
