namespace AndRemote.Core.Security;

/// <summary>
/// Controla quando o pareamento é aceito: só com a janela "Parear novo dispositivo" aberta no computador,
/// um pareamento por vez, e com bloqueio temporário após tentativas falhas.
/// </summary>
public sealed class PairingGate
{
    private readonly TimeProvider _time;
    private readonly Lock _lock = new();
    private DateTimeOffset _openUntil = DateTimeOffset.MinValue;
    private DateTimeOffset _lockedUntil = DateTimeOffset.MinValue;
    private readonly Queue<DateTimeOffset> _failures = new();
    private bool _busy;

    public const int MaxFailures = 5;
    public static readonly TimeSpan FailureWindow = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan LockDuration = TimeSpan.FromMinutes(5);
    public static readonly TimeSpan DefaultOpenDuration = TimeSpan.FromMinutes(3);

    public event Action? StateChanged;

    public PairingGate(TimeProvider? time = null) => _time = time ?? TimeProvider.System;

    public bool IsOpen
    {
        get { lock (_lock) return _time.GetUtcNow() < _openUntil && !IsLockedNoLock; }
    }

    public bool IsLocked
    {
        get { lock (_lock) return IsLockedNoLock; }
    }

    private bool IsLockedNoLock => _time.GetUtcNow() < _lockedUntil;

    public DateTimeOffset OpenUntil
    {
        get { lock (_lock) return _openUntil; }
    }

    public void Open(TimeSpan? duration = null)
    {
        lock (_lock) _openUntil = _time.GetUtcNow() + (duration ?? DefaultOpenDuration);
        StateChanged?.Invoke();
    }

    public void Close()
    {
        lock (_lock) _openUntil = DateTimeOffset.MinValue;
        StateChanged?.Invoke();
    }

    public enum TryBeginResult { Ok, Closed, Busy, Locked }

    public TryBeginResult TryBegin()
    {
        lock (_lock)
        {
            if (IsLockedNoLock) return TryBeginResult.Locked;
            if (_time.GetUtcNow() >= _openUntil) return TryBeginResult.Closed;
            if (_busy) return TryBeginResult.Busy;
            _busy = true;
            return TryBeginResult.Ok;
        }
    }

    /// <summary>Encerra a tentativa em andamento. Sucesso fecha a janela de pareamento.</summary>
    public void End(bool success)
    {
        lock (_lock)
        {
            _busy = false;
            var now = _time.GetUtcNow();
            if (success)
            {
                _openUntil = DateTimeOffset.MinValue;
                _failures.Clear();
            }
            else
            {
                _failures.Enqueue(now);
                while (_failures.Count > 0 && now - _failures.Peek() > FailureWindow) _failures.Dequeue();
                if (_failures.Count >= MaxFailures)
                {
                    _lockedUntil = now + LockDuration;
                    _openUntil = DateTimeOffset.MinValue;
                    _failures.Clear();
                }
            }
        }
        StateChanged?.Invoke();
    }
}

/// <summary>Limita falhas de autenticação por endereço IP.</summary>
public sealed class AuthThrottle(TimeProvider? time = null)
{
    private readonly TimeProvider _time = time ?? TimeProvider.System;
    private readonly Lock _lock = new();
    private readonly Dictionary<string, (int Count, DateTimeOffset WindowStart, DateTimeOffset LockedUntil)> _byIp = [];

    public const int MaxFailuresPerWindow = 10;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(1);
    public static readonly TimeSpan LockDuration = TimeSpan.FromMinutes(2);

    public bool IsBlocked(string ip)
    {
        lock (_lock) return _byIp.TryGetValue(ip, out var e) && _time.GetUtcNow() < e.LockedUntil;
    }

    public void RecordFailure(string ip)
    {
        lock (_lock)
        {
            var now = _time.GetUtcNow();
            var e = _byIp.TryGetValue(ip, out var found) ? found : (Count: 0, WindowStart: now, LockedUntil: DateTimeOffset.MinValue);
            if (now - e.WindowStart > Window) e = (0, now, e.LockedUntil);
            e.Count++;
            if (e.Count >= MaxFailuresPerWindow) e = (0, now, now + LockDuration);
            _byIp[ip] = e;
            if (_byIp.Count > 1000) _byIp.Clear(); // proteção de memória
        }
    }

    public void RecordSuccess(string ip)
    {
        lock (_lock) _byIp.Remove(ip);
    }
}
