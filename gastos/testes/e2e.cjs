// Teste ponta a ponta no Chromium emulando um Android (Pixel 7).
// Pré-requisito: servir a RAIZ do repositório (o app fica em /gastos/, como no GitHub Pages):
//   python3 -m http.server 8765        e depois:   node gastos/testes/e2e.cjs
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const URL_APP = process.env.URL_APP || 'http://localhost:8765/gastos/';
const SAIDA = fs.mkdtempSync(path.join(os.tmpdir(), 'mcg-e2e-'));
const resultados = [];
const ok = (n, desc) => { resultados.push([n, desc, 'OK']); console.log(`✔ ${n}. ${desc}`); };
const falha = (n, desc, e) => { resultados.push([n, desc, 'FALHOU: ' + e]); console.log(`✘ ${n}. ${desc} — ${e}`); };
const exigir = (c, m) => { if (!c) throw new Error(m); };

// Reconhecimento de voz falso: devolve a frase de window.__fraseFalada (o microfone real não existe no teste).
const vozFalsa = () => {
  window.__fraseFalada = 'Gastei 45 reais no mercado no Nubank';
  class FakeRec {
    start() { setTimeout(() => { const t = window.__fraseFalada; this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] }); this.onend?.(); }, 100); }
    stop() {}
  }
  window.webkitSpeechRecognition = FakeRec; window.SpeechRecognition = FakeRec;
};

async function main() {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'], acceptDownloads: true });
  await ctx.addInitScript(vozFalsa);
  const p = await ctx.newPage();
  const erros = [];
  p.on('pageerror', e => erros.push(e.message));
  p.on('console', m => { if (m.type() === 'error') erros.push(m.text()); });
  await p.goto(URL_APP);
  await p.waitForSelector('.voz-hero');
  const dados = () => p.evaluate(() => window.__mcg.db.carregarTudo());
  const ir = v => p.evaluate(v => { location.hash = v; }, v).then(() => p.waitForTimeout(150));
  const salvarFolha = async () => { await p.click('#folha button[type=submit]'); await p.waitForFunction(() => !document.querySelector('#folha').open); };
  const confirmarDlg = async (marcar = false) => { await p.waitForSelector('#confirma[open]'); if (marcar) await p.check('#confCheck'); await p.click('#confSim'); await p.waitForTimeout(200); };
  const t = async (n, desc, fn) => { try { await fn(); ok(n, desc); } catch (e) { falha(n, desc, e.message); } };

  await t(4, 'Cadastrar dois bancos', async () => {
    for (const nome of ['Nubank', 'Itaú']) { await ir('cartoes'); await p.click('[data-acao=novoBanco]'); await p.fill('#fBanco [name=nome]', nome); await salvarFolha(); }
    exigir((await dados()).bancos.length === 2, 'esperava 2 bancos');
  });

  await t(5, 'Cadastrar cartões diferentes (crédito e débito)', async () => {
    const d = await dados();
    const nu = d.bancos.find(x => x.nome === 'Nubank').id, it = d.bancos.find(x => x.nome === 'Itaú').id;
    const novo = async (banco, nome, tipo, lim, fe, ve) => {
      await ir('cartoes'); await p.click(`[data-acao=novoCartao][data-banco="${banco}"]`);
      await p.fill('#fCartao [name=nome]', nome); await p.selectOption('#fCartao [name=tipo]', tipo);
      if (tipo === 'credito') { await p.fill('#fCartao [name=limite]', lim); await p.fill('#fCartao [name=diaFechamento]', fe); await p.fill('#fCartao [name=diaVencimento]', ve); }
      await salvarFolha();
    };
    await novo(nu, 'Nubank Roxinho', 'credito', '1.000,00', '3', '10');
    await novo(it, 'Itaú Click', 'credito', '2.000,00', '25', '5');
    await novo(it, 'Itaú Débito', 'debito');
    const c = (await dados()).cartoes;
    exigir(c.length === 3 && c.filter(x => x.tipo === 'credito').length === 2, 'cartões não gravados');
    exigir(c.every(x => !('numero' in x) && !('cvv' in x)), 'dados sensíveis gravados');
  });

  await t(1, 'Criar uma despesa manual', async () => {
    await ir('inicio'); await p.click('[data-acao=novaDespesa]');
    await p.fill('#dValor', '32,50'); await p.fill('#dDesc', 'Padaria'); await p.selectOption('#dForma', 'pix');
    await salvarFolha();
    const d = (await dados()).despesas.find(x => x.descricao === 'Padaria');
    exigir(d && d.valor === 32.5 && d.formaPagamento === 'pix' && /^\d{2}:\d{2}$/.test(d.hora), 'despesa manual incorreta');
  });

  await t(2, 'Criar uma despesa por voz (com tela de confirmação)', async () => {
    await ir('inicio'); await p.click('.voz-hero');
    await p.waitForSelector('#fDesp');
    exigir((await p.textContent('#folhaTitulo')) === 'Confirme a despesa', 'sem tela de confirmação');
    exigir((await dados()).despesas.length === 1, 'salvou antes de confirmar');
    exigir((await p.inputValue('#dValor')) === '45,00', 'valor não reconhecido');
    await salvarFolha();
    const d = (await dados()).despesas.find(x => x.valor === 45);
    exigir(d && d.origemLancamento === 'voz' && d.formaPagamento === 'credito' && d.categoria === 'Mercado', 'despesa por voz incorreta');
  });

  await t('2b', 'Voz sem valor: pede esclarecimento e não salva', async () => {
    await p.evaluate(() => { window.__fraseFalada = 'gastei no mercado'; });
    await p.click('.voz-hero'); await p.waitForSelector('#fDesp');
    exigir((await p.textContent('#folhaCorpo')).includes('Não entendi o valor'), 'não pediu o valor');
    await p.click('#folha button[type=submit]'); await p.waitForTimeout(200);
    exigir((await p.textContent('.erro-form')).includes('valor'), 'sem mensagem de erro');
    exigir((await dados()).despesas.length === 2, 'salvou sem valor');
    await p.click('[data-acao=fecharFolha]');
  });

  await t(3, 'Criar uma entrada', async () => {
    await p.click('[data-acao=novaEntrada]');
    await p.fill('#fEnt [name=valor]', '1500'); await p.selectOption('#fEnt [name=tipo]', 'Salário'); await p.selectOption('#fEnt [name=formaRecebimento]', 'pix');
    await salvarFolha();
    const d = await dados();
    exigir(d.entradas.length === 1 && d.entradas[0].valor === 1500 && d.entradas[0].descricao === 'Salário', 'entrada incorreta');
    exigir(d.despesas.length === 2, 'entrada misturada com despesas');
  });

  await t(6, 'Criar compra parcelada (300 em 3x no Itaú Click)', async () => {
    await p.click('.aba-mic'); await p.waitForSelector('#fFrase');
    await p.fill('#fFrase [name=frase]', 'Gastei 300 reais na loja de roupas no cartão Itaú em três vezes');
    await p.click('#fFrase button[type=submit]'); await p.waitForSelector('#fDesp');
    exigir((await p.inputValue('#dParc')) === '3', 'parcelas não reconhecidas');
    await salvarFolha();
    const d = await dados();
    const desp = d.despesas.find(x => x.valor === 300);
    const ps = d.parcelas.filter(x => x.despesaId === desp.id);
    exigir(d.comprasParceladas.length === 1 && d.comprasParceladas[0].numParcelas === 3, 'compra parcelada não registrada');
    exigir(ps.length === 3 && ps.every(x => x.valor === 100) && new Set(ps.map(x => x.competencia)).size === 3, 'parcelas incorretas');
    exigir(d.despesas.filter(x => x.valor === 300).length === 1, 'valor total duplicado');
  });

  await t(7, 'Pagar fatura sem duplicar despesas', async () => {
    const antes = await dados();
    await ir('cartoes');
    const itau = antes.cartoes.find(c => c.nome === 'Itaú Click');
    await p.click(`[data-acao=pagarFatura][data-c="${itau.id}"]`);
    await p.waitForSelector('#fFat');
    await salvarFolha();
    const d = await dados();
    exigir(d.despesas.length === antes.despesas.length, 'pagamento gerou despesa');
    exigir(d.pagamentos.length === 1 && d.pagamentos[0].tipo === 'fatura', 'pagamento não registrado');
    const pagas = d.parcelas.filter(x => x.cartaoId === itau.id && x.status === 'paga');
    exigir(pagas.length === 1, 'parcela da fatura não quitada');
    const r = await p.evaluate(() => document.querySelector('.cc .cc-lin').textContent);
    exigir(r.includes('200,00'), 'limite usado não atualizado: ' + r);
  });

  await t(8, 'Editar lançamento', async () => {
    await ir('despesas');
    const id = (await dados()).despesas.find(x => x.descricao === 'Padaria').id;
    await p.click(`tr[data-id="${id}"]`); await p.fill('#dValor', '35,00'); await salvarFolha();
    exigir((await dados()).despesas.find(x => x.id === id).valor === 35, 'edição não salva');
  });

  await t(9, 'Excluir lançamento (com confirmação)', async () => {
    await p.click('[data-acao=novaDespesa]'); await p.fill('#dValor', '9,99'); await p.fill('#dDesc', 'Apagar'); await p.selectOption('#dForma', 'dinheiro'); await salvarFolha();
    const id = (await dados()).despesas.find(x => x.descricao === 'Apagar').id;
    await p.click(`tr[data-id="${id}"]`); await p.click('#folha [data-acao=excluirDespesa]');
    await p.waitForSelector('#confirma[open]'); await p.click('#confNao'); await p.waitForTimeout(150);
    exigir((await dados()).despesas.some(x => x.id === id), 'excluiu sem confirmar');
    await p.click('#folha [data-acao=excluirDespesa]'); await confirmarDlg();
    exigir(!(await dados()).despesas.some(x => x.id === id), 'não excluiu');
  });

  await t(10, 'Consultar totais (painel e consulta por voz)', async () => {
    await ir('inicio');
    const txt = await p.textContent('#conteudo');
    // despesas: 35 + 45 + 300 = 380; entradas 1500; saldo 1120
    exigir(txt.includes('R$ 380,00') && txt.includes('R$ 1.500,00') && txt.includes('R$ 1.120,00'), 'totais incorretos');
    await p.click('.aba-mic'); await p.fill('#fFrase [name=frase]', 'Quanto gastei no cartão Nubank?'); await p.click('#fFrase button[type=submit]');
    await p.waitForSelector('.resposta');
    const resp = await p.textContent('.resposta');
    exigir(resp.includes('R$ 45,00'), 'consulta incorreta: ' + resp);
    await p.click('[data-acao=fecharFolha]');
  });

  let arquivoXlsx;
  await t(11, 'Exportar Excel (.xlsx) com 7 abas e confirmar que salvou', async () => {
    await ir('fechamento');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button[data-acao=exportarXlsx]:not([data-compartilhar])')]);
    exigir(dl.suggestedFilename() === 'Gastos_Dezembro_2026.xlsx', 'nome do arquivo: ' + dl.suggestedFilename());
    arquivoXlsx = path.join(SAIDA, dl.suggestedFilename()); await dl.saveAs(arquivoXlsx);
    const abas = execFileSync('python3', ['-c', 'import openpyxl,sys; wb=openpyxl.load_workbook(sys.argv[1]); print("|".join(wb.sheetnames)); print(wb["DESPESAS"].max_row)', arquivoXlsx]).toString().trim().split('\n');
    exigir(abas[0] === 'RESUMO|DESPESAS|ENTRADAS|PAGAMENTOS|CARTÕES|PARCELAMENTOS|CATEGORIAS', 'abas: ' + abas[0]);
    await p.waitForSelector('#confirma[open]');
    exigir(await p.isDisabled('#confSim'), 'confirmação liberada sem marcar a caixa');
    await confirmarDlg(true);
    const f = (await dados()).fechamentos;
    exigir(f.length === 1 && f[0].confirmado && f[0].quantidadeRegistros === 5 && f[0].nomeArquivo === 'Gastos_Dezembro_2026.xlsx', 'fechamento não registrado');
  });

  await t(12, 'Exportar CSV', async () => {
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-acao=exportarCsv]')]);
    const arq = path.join(SAIDA, dl.suggestedFilename()); await dl.saveAs(arq);
    const c = fs.readFileSync(arq, 'utf8');
    exigir(dl.suggestedFilename() === 'Gastos_Dezembro_2026.csv' && c.includes('Padaria') && c.includes('35,00') && c.split('\r\n').length === 6, 'CSV incorreto');
  });

  let arquivoBackup, totalAntes;
  await t(13, 'Exportar backup JSON', async () => {
    await ir('backup');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button[data-acao=exportarBackup]:not([data-compartilhar])')]);
    arquivoBackup = path.join(SAIDA, dl.suggestedFilename()); await dl.saveAs(arquivoBackup);
    const j = JSON.parse(fs.readFileSync(arquivoBackup, 'utf8'));
    totalAntes = Object.entries(j.dados).filter(([k]) => k !== 'configuracoes').reduce((n, [, l]) => n + l.length, 0);
    exigir(j.app === 'MeuControleGastos' && j.dados.despesas.length === 3 && j.dados.cartoes.length === 3, 'backup incompleto');
  });

  await t(14, 'Restaurar backup em aparelho limpo, sem duplicar ao repetir', async () => {
    const ctx2 = await b.newContext({ ...devices['Pixel 7'] });
    const p2 = await ctx2.newPage();
    await p2.goto(URL_APP + '#backup'); await p2.waitForSelector('#arqBackup');
    // arquivo inválido é recusado
    const ruim = path.join(SAIDA, 'ruim.json'); fs.writeFileSync(ruim, '{"app":"outro"}');
    await p2.setInputFiles('#arqBackup', ruim); await p2.waitForSelector('#resBackup .perigo');
    await p2.setInputFiles('#arqBackup', arquivoBackup); await p2.waitForSelector('#btnMesclar');
    await p2.click('#btnMesclar'); await p2.waitForSelector('#confirma[open]'); await p2.click('#confSim');
    await p2.waitForSelector('#resBackup .ok b');
    const msg = await p2.textContent('#resBackup');
    exigir(msg.includes(`${totalAntes} registro(s) recuperado(s)`), 'contagem: ' + msg);
    await p2.setInputFiles('#arqBackup', []); await p2.setInputFiles('#arqBackup', arquivoBackup); await p2.waitForSelector('#btnMesclar');
    await p2.click('#btnMesclar'); await p2.waitForSelector('#confirma[open]'); await p2.click('#confSim');
    await p2.waitForFunction(() => document.querySelector('#resBackup').textContent.includes('0 registro(s) recuperado(s)'));
    const d2 = await p2.evaluate(() => window.__mcg.db.carregarTudo());
    exigir(d2.despesas.length === 3 && d2.parcelas.length === 4, 'duplicou ou perdeu registros');
    await ctx2.close();
  });

  // ---- retenção de 90 dias: cria registros antigos (agosto) pelo próprio serviço do app
  await t(15, 'Registros com mais de 90 dias são identificados', async () => {
    await p.evaluate(async () => {
      const { sv, db } = window.__mcg;
      const d = await db.carregarTudo();
      const nu = d.cartoes.find(c => c.nome === 'Nubank Roxinho');
      await sv.salvarDespesa({ data: '2026-08-10', hora: '10:00', descricao: 'Antiga Pix', categoria: 'Mercado', valor: 50, formaPagamento: 'pix' }, d.cartoes);
      await sv.salvarDespesa({ data: '2026-08-12', hora: '10:00', descricao: 'Antiga parcelada 12x', categoria: 'Compras', valor: 1200, formaPagamento: 'credito', cartaoId: nu.id, parcelas: 12 }, d.cartoes);
      await sv.salvarEntrada({ data: '2026-08-05', hora: '09:00', descricao: 'Antiga entrada', tipo: 'Salário', valor: 900 });
      await sv.salvarConta({ descricao: 'Água antiga pendente', categoria: 'Água', valor: 80, vencimento: '2026-08-15' });
    });
    await ir('fechamento');
    await p.fill('#mesFech', '2026-08'); await p.dispatchEvent('#mesFech', 'change');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button[data-acao=exportarXlsx]:not([data-compartilhar])')]);
    exigir(dl.suggestedFilename() === 'Gastos_Agosto_2026.xlsx', 'nome: ' + dl.suggestedFilename());
    await confirmarDlg(true);
    await ir('manutencao');
    const txt = await p.textContent('#conteudo');
    exigir(txt.includes('Excluir 2 registro(s)'), 'elegíveis incorretos: ' + txt.slice(0, 400));
  });

  await t(16, 'Aviso ao abrir o app e confirmação explícita antes de excluir', async () => {
    await p.reload(); await p.waitForSelector('#confirma[open]', { timeout: 5000 });
    exigir((await p.textContent('#confCorpo')).includes('2 registro(s)'), 'aviso sem quantidade');
    await p.click('#confNao'); await p.waitForTimeout(200);
    exigir((await dados()).despesas.some(x => x.descricao === 'Antiga Pix'), 'excluiu sem confirmação');
    await ir('manutencao'); await p.click('[data-acao=executarRetencao]');
    await p.waitForSelector('#confirma[open]');
    exigir(await p.isDisabled('#confSim'), 'botão liberado sem marcar a confirmação');
    await confirmarDlg(true);
    const d = await dados();
    exigir(!d.despesas.some(x => x.descricao === 'Antiga Pix') && !d.entradas.some(x => x.descricao === 'Antiga entrada'), 'não excluiu os elegíveis');
    const f = d.fechamentos.find(x => x.mes === '2026-08');
    exigir(f.registrosExcluidos === 2 && f.dataExclusao, 'exclusão não registrada no fechamento');
  });

  await t(17, 'Contas pendentes e parcelas pendentes são preservadas', async () => {
    const d = await dados();
    const parc = d.despesas.find(x => x.descricao === 'Antiga parcelada 12x');
    exigir(parc && d.parcelas.filter(x => x.despesaId === parc.id).length === 12, 'compra parcelada pendente excluída');
    exigir(d.contas.some(x => x.descricao === 'Água antiga pendente'), 'conta pendente excluída');
    exigir(d.bancos.length === 2 && d.cartoes.length === 3 && d.fechamentos.length === 2, 'configurações/fechamentos afetados');
  });

  await t(18, 'Atualizar o app (nova versão do service worker) sem perder dados', async () => {
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload(); await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    const antes = await dados();
    const n = o => Object.values(o).reduce((s, l) => s + l.length, 0);
    await p.route('**/gastos/service-worker.js', async rota => {
      const r = await rota.fetch(); const corpo = (await r.text()).replace("const VERSAO = 'v1.0.0'", "const VERSAO = 'v1.0.1-teste'");
      await rota.fulfill({ response: r, body: corpo });
    });
    await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
    await p.waitForSelector('[data-acao=atualizarApp]', { timeout: 10000 });
    await Promise.all([p.waitForEvent('load'), p.click('[data-acao=atualizarApp]')]);
    await p.waitForSelector('.voz-hero');
    const chaves = await p.evaluate(() => caches.keys());
    exigir(chaves.includes('mcg-v1.0.1-teste') && !chaves.includes('mcg-v1.0.0'), 'cache não atualizado: ' + chaves);
    exigir(n(await dados()) === n(antes), 'dados perdidos na atualização');
    await p.unroute('**/gastos/service-worker.js');
  });

  await t(19, 'Funcionamento offline (abrir, lançar e consultar)', async () => {
    await ctx.setOffline(true);
    await p.reload(); await p.waitForSelector('.voz-hero');
    exigir((await p.textContent('#faixas')).includes('Sem internet'), 'sem aviso offline');
    await p.click('[data-acao=novaDespesa]'); await p.fill('#dValor', '12,00'); await p.fill('#dDesc', 'Offline'); await p.selectOption('#dForma', 'dinheiro'); await salvarFolha();
    exigir((await dados()).despesas.some(x => x.descricao === 'Offline'), 'não salvou offline');
    await ctx.setOffline(false);
  });

  await t(20, 'Requisitos de instalação no Android (manifest, ícones, SW, sem erros de instalabilidade)', async () => {
    const m = await (await p.request.get(URL_APP + 'manifest.json')).json();
    exigir(m.name === 'Meu Controle de Gastos' && m.display === 'standalone' && m.start_url && m.icons.some(i => i.sizes === '512x512'), 'manifest incompleto');
    for (const i of m.icons) exigir((await p.request.get(URL_APP + i.src)).ok(), 'ícone ausente: ' + i.src);
    const cdp = await ctx.newCDPSession(p);
    const r = await cdp.send('Page.getInstallabilityErrors');
    exigir(!r.installabilityErrors.length, JSON.stringify(r.installabilityErrors));
  });

  const imgs = path.join(__dirname, 'capturas');
  fs.mkdirSync(imgs, { recursive: true });
  for (const v of ['inicio', 'despesas', 'cartoes', 'fechamento']) { await ir(v); await p.screenshot({ path: path.join(imgs, v + '.png'), fullPage: true }); }

  await b.close();
  const relevantes = erros.filter(e => !/net::ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(e));
  if (relevantes.length) console.log('Erros no console:', relevantes);
  const falhas = resultados.filter(r => r[2] !== 'OK');
  console.log(`\n${resultados.length - falhas.length}/${resultados.length} testes passaram. Arquivos gerados em ${SAIDA}`);
  process.exit(falhas.length || relevantes.length ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
