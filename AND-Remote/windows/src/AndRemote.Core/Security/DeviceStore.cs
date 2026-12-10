using System.Text.Json;
using System.Text.Json.Serialization;

namespace AndRemote.Core.Security;

/// <summary>
/// Dispositivos pareados, persistidos em JSON. A chave de cada dispositivo é gravada protegida por <see cref="ISecretProtector"/>.
/// Thread-safe. Remover um dispositivo o revoga imediatamente (o evento avisa o servidor para derrubar a sessão ativa).
/// </summary>
public sealed class DeviceStore
{
    private readonly string _path;
    private readonly ISecretProtector _protector;
    private readonly Lock _lock = new();
    private readonly Dictionary<string, PairedDevice> _devices = new(StringComparer.Ordinal);

    public const int MaxDevices = 20;

    public event Action<string>? DeviceRemoved;
    public event Action? Changed;

    public DeviceStore(string path, ISecretProtector protector)
    {
        _path = path;
        _protector = protector;
        Load();
    }

    public IReadOnlyList<PairedDevice> All
    {
        get { lock (_lock) return [.. _devices.Values.OrderBy(d => d.PairedAt)]; }
    }

    public PairedDevice? Find(string deviceId)
    {
        lock (_lock) return _devices.GetValueOrDefault(deviceId);
    }

    public void Add(PairedDevice device)
    {
        lock (_lock)
        {
            if (!_devices.ContainsKey(device.DeviceId) && _devices.Count >= MaxDevices)
                throw new InvalidOperationException("Limite de dispositivos pareados atingido. Remova algum antes de parear outro.");
            _devices[device.DeviceId] = device;
            Save();
        }
        Changed?.Invoke();
    }

    public bool Remove(string deviceId)
    {
        bool removed;
        lock (_lock)
        {
            removed = _devices.Remove(deviceId);
            if (removed) Save();
        }
        if (removed)
        {
            DeviceRemoved?.Invoke(deviceId);
            Changed?.Invoke();
        }
        return removed;
    }

    public void Touch(string deviceId)
    {
        lock (_lock)
        {
            if (_devices.TryGetValue(deviceId, out var d))
            {
                _devices[deviceId] = d with { LastSeen = DateTimeOffset.UtcNow };
                Save();
            }
        }
        Changed?.Invoke();
    }

    private static readonly JsonSerializerOptions Indented = new() { WriteIndented = true };

    private sealed record StoredDevice(
        [property: JsonPropertyName("id")] string Id,
        [property: JsonPropertyName("name")] string Name,
        [property: JsonPropertyName("key")] string ProtectedKey,
        [property: JsonPropertyName("paired")] DateTimeOffset Paired,
        [property: JsonPropertyName("seen")] DateTimeOffset? Seen);

    private void Load()
    {
        if (!File.Exists(_path)) return;
        var list = JsonSerializer.Deserialize<List<StoredDevice>>(File.ReadAllBytes(_path)) ?? [];
        foreach (var s in list)
        {
            try
            {
                var key = _protector.Unprotect(Convert.FromBase64String(s.ProtectedKey));
                _devices[s.Id] = new PairedDevice(s.Id, s.Name, key, s.Paired, s.Seen);
            }
            catch (Exception ex) when (ex is FormatException or System.Security.Cryptography.CryptographicException)
            {
                // Chave ilegível (ex.: perfil do Windows diferente): o dispositivo precisa parear de novo.
            }
        }
    }

    private void Save()
    {
        var list = _devices.Values.Select(d =>
            new StoredDevice(d.DeviceId, d.Name, Convert.ToBase64String(_protector.Protect(d.Key)), d.PairedAt, d.LastSeen)).ToList();
        AtomicFile.Write(_path, JsonSerializer.SerializeToUtf8Bytes(list, Indented));
    }
}

internal static class AtomicFile
{
    public static void Write(string path, byte[] data)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path))!);
        var tmp = path + ".tmp";
        File.WriteAllBytes(tmp, data);
        File.Move(tmp, path, overwrite: true);
    }
}
