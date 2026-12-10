using AndRemote.Desktop.UI;

namespace AndRemote.Desktop;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        // Uma única instância por sessão do usuário.
        using var mutex = new Mutex(true, @"Local\AndRemoteDesktop", out var isFirst);
        if (!isFirst)
        {
            MessageBox.Show("O AND Remote já está em execução. Procure o ícone perto do relógio.", "AND Remote",
                MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        ApplicationConfiguration.Initialize();
        Application.Run(new TrayContext(fromStartup: args.Contains("--startup")));
    }
}
