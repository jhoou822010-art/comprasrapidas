using AndRemote.Core.Security;

namespace AndRemote.Desktop.UI;

/// <summary>Lista de dispositivos pareados, com remoção (revogação imediata).</summary>
internal sealed class DevicesForm : Form
{
    private readonly DeviceStore _store;
    private readonly ListView _list = new()
    {
        View = View.Details,
        FullRowSelect = true,
        MultiSelect = false,
        Dock = DockStyle.Fill,
        HeaderStyle = ColumnHeaderStyle.Nonclickable,
    };
    private readonly Button _remove = Theme.MakeButton("Remover");

    public DevicesForm(DeviceStore store)
    {
        _store = store;
        Theme.Apply(this);
        Text = "AND Remote — Dispositivos pareados";
        Size = new Size(620, 380);
        MinimumSize = new Size(480, 300);
        Padding = new Padding(16);
        _list.Columns.Add("Dispositivo", 220);
        _list.Columns.Add("Pareado em", 150);
        _list.Columns.Add("Último acesso", 150);

        var close = Theme.MakeButton("Fechar", primary: true);
        close.Click += (_, _) => Close();
        _remove.Click += (_, _) => RemoveSelected();
        _list.SelectedIndexChanged += (_, _) => _remove.Enabled = _list.SelectedItems.Count > 0;
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, FlowDirection = FlowDirection.RightToLeft, AutoSize = true, Padding = new Padding(0, 12, 0, 0) };
        buttons.Controls.AddRange([close, _remove]);
        Controls.Add(_list);
        Controls.Add(buttons);

        _store.Changed += OnChanged;
        Reload();
    }

    private void OnChanged()
    {
        if (IsHandleCreated) BeginInvoke(Reload);
    }

    private void Reload()
    {
        _list.Items.Clear();
        foreach (var d in _store.All)
        {
            var item = new ListViewItem([d.Name, d.PairedAt.LocalDateTime.ToString("g", System.Globalization.CultureInfo.CurrentCulture), d.LastSeen?.LocalDateTime.ToString("g", System.Globalization.CultureInfo.CurrentCulture) ?? "—"]) { Tag = d.DeviceId };
            _list.Items.Add(item);
        }
        if (_list.Items.Count == 0) _list.Items.Add(new ListViewItem(["Nenhum dispositivo pareado", "", ""]) { ForeColor = Color.Gray });
        _remove.Enabled = false;
    }

    private void RemoveSelected()
    {
        if (_list.SelectedItems.Count == 0 || _list.SelectedItems[0].Tag is not string id) return;
        var name = _list.SelectedItems[0].Text;
        var answer = MessageBox.Show(this, $"Remover \"{name}\"?\n\nEle será desconectado agora e precisará parear de novo para voltar a controlar este computador.",
            "AND Remote", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2);
        if (answer == DialogResult.Yes) _store.Remove(id);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        _store.Changed -= OnChanged;
        base.OnFormClosed(e);
    }
}
