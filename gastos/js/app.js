// Meu Controle de Gastos — interface. Dados só no IndexedDB deste aparelho.
import * as db from './db.js';
import * as sv from './servicos.js';
import {
  brl, esc, lerValor, numBR, dataBR, dataHoraBR, hojeISO, horaAgora, mesAtual, mesDe, addMeses, nomeMes, nomeMesCurto, dataNoMes,
  diasEntre, soma, centavos, normalizar, FORMAS, FORMAS_RECEB, CATEGORIAS, TIPOS_ENTRADA, CATEGORIAS_CONTA, BANDEIRAS,
} from './fmt.js';
import { resumoDoMes, faturasDoCartao, usoDoCartao, faturasEmAberto, historicoMensal, avaliarRetencao, competenciaFatura, gerarParcelas, DIAS_RETENCAO } from './regras.js';
import { interpretar } from './parser.js';
import { ouvir, vozSuportada, falar } from './voz.js';
import { montarPlanilhaMes, montarCsvMes, nomeArquivoMes } from './exportar.js';

export const VERSAO = '1.0.0';
const DIAS_ALERTA_BACKUP = 7;
const $ = s => document.querySelector(s);
const ic = n => `<svg class="ic"><use href="#i-${n}"/></svg>`;

const st = {
  view: 'inicio', mes: mesAtual(), d: null, cfg: {},
  fd: { q: '', de: '', ate: '', cat: '', banco: '', cartao: '', forma: '', ordem: 'data-desc' },
  fe: { q: '', tipo: '', ordem: 'data-desc' },
  instalar: null, swReg: null, retencaoPerguntada: false,
};

/* ================================================================ utilidades de tela */

let toastTimer;
function toast(msg, erro = false) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast ver' + (erro ? ' erro' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = 'toast'; }, erro ? 5000 : 2800);
}

const folha = $('#folha');
function abrirFolha(titulo, html, aoAbrir) {
  $('#folhaTitulo').textContent = titulo;
  $('#folhaCorpo').innerHTML = html;
  if (!folha.open) folha.showModal();
  $('#folhaCorpo').scrollTop = 0;
  aoAbrir?.($('#folhaCorpo'));
}
function fecharFolha() { pararVoz?.(); if (folha.open) folha.close(); }
folha.addEventListener('close', () => { pararVoz?.(); $('#folhaCorpo').innerHTML = ''; });

/** Diálogo de confirmação. `check` exige marcar uma caixa antes de liberar o botão. */
function confirmar({ titulo, html, ok = 'Confirmar', cancelar = 'Cancelar', perigo = false, check = '' }) {
  return new Promise(res => {
    const dlg = $('#confirma');
    $('#confTitulo').textContent = titulo;
    $('#confCorpo').innerHTML = `${html}
      ${check ? `<label class="check"><input type="checkbox" id="confCheck"> <span>${check}</span></label>` : ''}
      <div class="acoes"><button type="button" class="btn" id="confNao">${esc(cancelar)}</button>
      <button type="button" class="btn ${perigo ? 'btn-perigo' : 'btn-pri'}" id="confSim" ${check ? 'disabled' : ''}>${esc(ok)}</button></div>`;
    const fim = v => { dlg.close(); res(v); };
    $('#confNao').onclick = () => fim(false);
    $('#confSim').onclick = () => fim(true);
    if (check) $('#confCheck').onchange = e => { $('#confSim').disabled = !e.target.checked; };
    dlg.oncancel = e => { e.preventDefault(); fim(false); };
    dlg.showModal();
  });
}

const nomeBanco = id => st.d.bancos.find(b => b.id === id)?.nome || '';
const nomeCartao = id => st.d.cartoes.find(c => c.id === id)?.nome || '';
const opcoes = (lista, sel, vazio) => (vazio !== undefined ? `<option value="">${esc(vazio)}</option>` : '') +
  lista.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('');
const optsBancos = (sel, vazio = '—') => opcoes(st.d.bancos.map(b => [b.id, b.nome]), sel, vazio);
const optsCartoes = (sel, tipo, vazio = '—') => opcoes(st.d.cartoes.filter(c => !tipo || c.tipo === tipo).map(c => [c.id, `${c.nome} (${c.tipo === 'credito' ? 'crédito' : 'débito'})`]), sel, vazio);
const datalist = (id, itens) => `<datalist id="${id}">${itens.map(i => `<option value="${esc(i)}">`).join('')}</datalist>`;
const vazio = (icone, txt) => `<div class="vazio">${ic(icone)}${txt}</div>`;
const lerForm = f => Object.fromEntries(new FormData(f).entries());
const fimDoMes = mes => dataNoMes(mes, 31);

function mostrarErro(form, e) {
  const el = form.querySelector('.erro-form');
  const msg = e instanceof sv.ErroValidacao ? e.message : 'Não foi possível salvar: ' + (e?.message || e);
  if (el) { el.textContent = msg; el.scrollIntoView({ block: 'nearest' }); } else toast(msg, true);
  if (!(e instanceof sv.ErroValidacao)) console.error(e);
}

async function recarregar() {
  st.d = await db.carregarTudo();
  render();
}

/* ================================================================ navegação */

const VIEWS_MES = ['inicio', 'despesas', 'entradas', 'contas'];
function render() {
  if (!st.d) return;
  $('#mesNome').textContent = nomeMes(st.mes);
  const abaAtiva = { fechamento: 'mais', backup: 'mais', manutencao: 'mais', seguranca: 'mais', ajuda: 'mais' }[st.view] || st.view;
  document.querySelectorAll('.abas [data-v]').forEach(b => { if (b.dataset.v === abaAtiva) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const v = VIEWS[st.view] || VIEWS.inicio;
  $('#conteudo').innerHTML = v();
  if (st.view === 'despesas') renderTabelaDespesas();
  if (st.view === 'entradas') renderTabelaEntradas();
  renderFaixas();
}

function irPara(view) {
  st.view = view;
  render();
  window.scrollTo(0, 0);
  if (location.hash.slice(1) !== view) history.replaceState(null, '', '#' + view);
}

function mudarMes(mes) {
  st.mes = mes;
  st.fd.de = ''; st.fd.ate = '';
  render();
}

/* ================================================================ faixas (avisos no topo) */

function renderFaixas() {
  const f = [];
  if (!navigator.onLine) f.push(`<div class="faixa faixa-info">${ic('alerta')}<span>Sem internet: tudo continua funcionando. Só o reconhecimento de voz pode precisar de conexão.</span></div>`);
  if (st.swReg?.waiting) f.push(`<div class="faixa faixa-info">${ic('baixar')}<span>Nova versão do app disponível. Seus dados são mantidos.</span><button class="btn btn-peq btn-pri" data-acao="atualizarApp">Atualizar</button></div>`);
  if (st.view === 'inicio') {
    const dias = diasSemBackup();
    if (dias !== null && dias >= DIAS_ALERTA_BACKUP) f.push(`<div class="faixa faixa-alerta">${ic('escudo')}<span>${st.cfg.ultimoBackup ? `Faz ${dias} dias desde o último backup.` : 'Você ainda não fez nenhum backup.'} Guarde uma cópia dos seus dados.</span><button class="btn btn-peq" data-acao="ir" data-v="backup">Fazer</button></div>`);
    if (st.instalar) f.push(`<div class="faixa faixa-info">${ic('baixar')}<span>Instale o app na tela inicial para abrir como aplicativo.</span><button class="btn btn-peq btn-pri" data-acao="instalar">Instalar</button></div>`);
  }
  $('#faixas').innerHTML = f.join('');
}

function diasSemBackup() {
  const d = st.d;
  const tem = d.despesas.length + d.entradas.length + d.contas.length;
  if (!tem) return null;
  if (st.cfg.ultimoBackup) return diasEntre(st.cfg.ultimoBackup.slice(0, 10), hojeISO());
  const primeiro = [...d.despesas, ...d.entradas, ...d.contas].map(x => (x.criadoEm || '').slice(0, 10)).filter(Boolean).sort()[0];
  return primeiro ? diasEntre(primeiro, hojeISO()) : 0;
}

/* ================================================================ INÍCIO */

function viewInicio() {
  const d = st.d, hoje = hojeISO();
  const r = resumoDoMes(d, st.mes, hoje);
  const fat = faturasEmAberto(d.cartoes, d.parcelas, d.pagamentos, hoje);
  const totalFat = soma(fat, 'restante');
  const cats = Object.entries(r.porCategoria).sort((a, b) => b[1] - a[1]);
  const maxCat = cats.length ? cats[0][1] : 0;
  const hist = historicoMensal(d, 6, st.mes);
  const comHist = hist.filter(h => h.fonte !== 'vazio').length >= 2;
  const maxHist = Math.max(1, ...hist.map(h => Math.max(h.despesas, h.entradas)));
  const ret = avaliarRetencao(d, hoje);
  const aguardando = Object.keys(ret.aguardando);
  const primeiroUso = !d.bancos.length && !d.despesas.length && !d.entradas.length;
  return `
  ${primeiroUso ? `<div class="aviso info">${ic('cartoes')}<div><b>Comece cadastrando seus bancos e cartões</b> na aba Cartões. Assim o app reconhece “no Nubank”, “no cartão Itaú” etc. quando você falar.</div></div>` : ''}
  <button class="voz-hero" data-acao="voz"><span class="bola">${ic('mic')}</span><span><b>Toque e fale</b><span>“Gastei 45 reais no mercado no Pix”</span></span></button>
  <div class="grade">
    <div class="card kpi grande saldo"><span class="rot">Saldo de ${esc(nomeMes(st.mes))}</span><span class="val num">${brl(r.saldo)}</span><span class="sub" style="color:#dce6ff">Entradas − despesas − contas pagas</span></div>
    <div class="card kpi"><span class="rot">Despesas</span><span class="val num neg">${brl(r.totalDespesas)}</span><span class="sub">${r.despesas.length} lançamento(s)</span></div>
    <div class="card kpi"><span class="rot">Entradas</span><span class="val num pos">${brl(r.totalEntradas)}</span><span class="sub">${r.entradas.length} lançamento(s)</span></div>
    <div class="card kpi"><span class="rot">Contas pagas</span><span class="val num neg">${brl(r.totalContas)}</span><span class="sub">${r.pagContas.length} pagamento(s)</span></div>
    <div class="card kpi"><span class="rot">Contas pendentes</span><span class="val num ${r.contasPendentes.length ? 'neg' : ''}">${brl(r.totalContasPendentes)}</span><span class="sub">${r.contasPendentes.length} conta(s)${r.contasVencidas.length ? ` · <b class="neg">${r.contasVencidas.length} vencida(s)</b>` : ''}</span></div>
  </div>
  <div class="card"><h3>Gastos por forma de pagamento</h3>
    <div class="formas">${['credito', 'debito', 'pix', 'dinheiro'].map(k => `<div class="forma"><span>${FORMAS[k]}</span><b class="num">${brl(r.porForma[k] || 0)}</b></div>`).join('')}</div>
    ${(r.porForma.boleto || r.porForma.transferencia) ? `<p class="sub" style="margin:8px 0 0">Boleto: ${brl(r.porForma.boleto || 0)} · Transferência: ${brl(r.porForma.transferencia || 0)}</p>` : ''}
  </div>
  <div class="card"><div class="linha-kpi"><h3>Faturas abertas</h3><b class="num neg">${brl(totalFat)}</b></div>
    ${fat.length ? `<ul class="lista">${fat.map(f => `<li><div class="info"><b>${esc(f.cartao.nome)}</b><span class="sub">Vence ${dataBR(f.vencimento)} · <span class="etiqueta ${f.status === 'fechada' ? 'amar' : 'azul'}">${f.status}</span></span></div><span class="num">${brl(f.restante)}</span>
      <button class="btn btn-peq" data-acao="pagarFatura" data-c="${f.cartaoId}" data-comp="${f.competencia}">Pagar</button></li>`).join('')}</ul>` : '<p class="sub">Nenhuma fatura a pagar.</p>'}
  </div>
  <div class="card"><div class="linha-kpi"><h3>Contas pendentes</h3><button class="btn btn-peq" data-acao="ir" data-v="contas">Ver todas</button></div>
    ${r.contasPendentes.length ? `<ul class="lista">${r.contasPendentes.slice(0, 4).map(c => `<li><div class="info"><b>${esc(c.descricao)}</b><span class="sub">${c.vencimento < hoje ? '<b class="neg">Vencida</b> em' : 'Vence'} ${dataBR(c.vencimento)}</span></div><span class="num">${brl(c.valor)}</span>
      <button class="btn btn-peq btn-verde" data-acao="pagarConta" data-id="${c.id}">Pagar</button></li>`).join('')}</ul>` : '<p class="sub">Nenhuma conta pendente até o fim do mês.</p>'}
  </div>
  <div class="card"><h3>Despesas por categoria</h3>
    ${cats.length ? `<div class="barras">${cats.map(([k, v]) => `<div class="barra-l"><span class="nome">${esc(k)}</span><span class="barra-t"><i style="width:${(v / maxCat) * 100}%"></i></span><b class="num">${brl(v)}</b></div>`).join('')}</div>` : '<p class="sub">Sem despesas neste mês.</p>'}
  </div>
  ${comHist ? `<div class="card"><h3>Comparativo mensal</h3>
    <div class="comp">${hist.map(h => `<div class="comp-col ${h.mes === st.mes ? 'atual' : ''}" title="${esc(nomeMes(h.mes))}: despesas ${brl(h.despesas)}, entradas ${brl(h.entradas)}">
      <div class="comp-bars"><i class="d" style="height:${(h.despesas / maxHist) * 100}%"></i><i class="e" style="height:${(h.entradas / maxHist) * 100}%"></i></div><span>${nomeMesCurto(h.mes)}</span></div>`).join('')}</div>
    <div class="legenda"><span><i style="background:var(--verm)"></i>Despesas + contas</span><span><i style="background:var(--verde)"></i>Entradas</span></div>
    ${hist.some(h => h.fonte === 'fechamento') ? '<p class="sub" style="margin:6px 0 0">Meses antigos vêm do resumo guardado no fechamento.</p>' : ''}</div>` : ''}
  ${aguardando.length ? `<div class="aviso">${ic('alerta')}<div>Há registros com ${DIAS_RETENCAO} dias ou mais em ${aguardando.map(nomeMes).join(', ')}. Exporte o fechamento desses meses e confirme que salvou o arquivo para poder liberar espaço. <button class="btn btn-peq" data-acao="ir" data-v="fechamento">Fechamento</button></div></div>` : ''}
  <div class="atalhos">
    <button class="btn" data-acao="novaDespesa">${ic('mais-op')}Despesa manual</button>
    <button class="btn" data-acao="novaEntrada">${ic('mais-op')}Entrada</button>
    <button class="btn" data-acao="ir" data-v="fechamento">${ic('planilha')}Fechamento</button>
    <button class="btn" data-acao="ir" data-v="backup">${ic('escudo')}Backup</button>
  </div>`;
}

/* ================================================================ DESPESAS */

function viewDespesas() {
  const f = st.fd;
  if (!f.de) f.de = `${st.mes}-01`;
  if (!f.ate) f.ate = fimDoMes(st.mes);
  return `
  <h2 class="titulo">${ic('despesas')}Despesas</h2>
  <div class="barra-ferr">
    <label class="busca">${ic('busca')}<input type="search" data-filtro="fd.q" value="${esc(f.q)}" placeholder="Pesquisar descrição, local, observação" aria-label="Pesquisar despesas"></label>
    <button class="btn btn-pri" data-acao="novaDespesa">${ic('mais-op')}Nova</button>
  </div>
  <details class="filtros"><summary>Filtros e ordenação</summary><div class="filtros-corpo">
    <div class="campo"><label>De</label><input type="date" data-filtro="fd.de" value="${f.de}"></div>
    <div class="campo"><label>Até</label><input type="date" data-filtro="fd.ate" value="${f.ate}"></div>
    <div class="campo"><label>Categoria</label><select data-filtro="fd.cat">${opcoes([...new Set([...CATEGORIAS, ...st.d.despesas.map(x => x.categoria)])].filter(Boolean).map(c => [c, c]), f.cat, 'Todas')}</select></div>
    <div class="campo"><label>Forma</label><select data-filtro="fd.forma">${opcoes(Object.entries(FORMAS), f.forma, 'Todas')}</select></div>
    <div class="campo"><label>Banco</label><select data-filtro="fd.banco">${optsBancos(f.banco, 'Todos')}</select></div>
    <div class="campo"><label>Cartão</label><select data-filtro="fd.cartao">${optsCartoes(f.cartao, '', 'Todos')}</select></div>
    <div class="campo"><label>Ordenar por</label><select data-filtro="fd.ordem">${opcoes([['data-desc', 'Data (mais recente)'], ['data-asc', 'Data (mais antiga)'], ['valor-desc', 'Valor (maior)'], ['valor-asc', 'Valor (menor)']], f.ordem)}</select></div>
    <div class="campo"><label>&nbsp;</label><button class="btn" data-acao="limparFiltros">Limpar filtros</button></div>
  </div></details>
  <div id="tabDesp"></div>`;
}

function filtrarDespesas() {
  const f = st.fd, q = normalizar(f.q);
  let l = st.d.despesas.filter(x => (!f.de || x.data >= f.de) && (!f.ate || x.data <= f.ate) && (!f.cat || x.categoria === f.cat) &&
    (!f.forma || x.formaPagamento === f.forma) && (!f.banco || x.bancoId === f.banco) && (!f.cartao || x.cartaoId === f.cartao) &&
    (!q || normalizar([x.descricao, x.estabelecimento, x.observacoes, x.categoria, nomeBanco(x.bancoId), nomeCartao(x.cartaoId), x.seq].join(' ')).includes(q)));
  const [campo, dir] = f.ordem.split('-');
  l.sort((a, b) => (campo === 'valor' ? a.valor - b.valor : (a.data + a.hora).localeCompare(b.data + b.hora)) * (dir === 'asc' ? 1 : -1));
  return l;
}

function renderTabelaDespesas() {
  const l = filtrarDespesas();
  const el = $('#tabDesp'); if (!el) return;
  if (!l.length) { el.innerHTML = `<div class="tabela-wrap">${vazio('despesas', 'Nenhuma despesa encontrada neste período.')}</div>`; return; }
  el.innerHTML = `<div class="tabela-wrap"><table class="tab"><thead><tr><th>ID</th><th>Data</th><th>Horário</th><th>Descrição</th><th>Estabelecimento</th><th>Categoria</th><th>Valor</th><th>Banco</th><th>Cartão</th><th>Forma</th><th>Parc.</th><th>Observações</th></tr></thead><tbody>
    ${l.map(x => `<tr class="clicavel" data-acao="editarDespesa" data-id="${x.id}">
      <td class="m-oculto">${x.seq}</td><td class="m-oculto">${dataBR(x.data)}</td><td class="m-oculto">${esc(x.hora)}</td>
      <td class="m-titulo">${esc(x.descricao || x.estabelecimento || x.categoria)}</td><td class="m-oculto">${esc(x.estabelecimento)}</td>
      <td class="m-meta">#${x.seq} · ${dataBR(x.data)} ${esc(x.hora)} · ${esc(x.categoria)} · ${esc(FORMAS[x.formaPagamento] || '')}${x.cartaoId ? ' · ' + esc(nomeCartao(x.cartaoId)) : x.bancoId ? ' · ' + esc(nomeBanco(x.bancoId)) : ''}${x.parcelas > 1 ? ` · ${x.parcelas}x` : ''}${x.observacoes ? ' · ' + esc(x.observacoes) : ''}</td>
      <td class="m-valor num neg">${brl(x.valor)}</td><td class="m-oculto">${esc(nomeBanco(x.bancoId))}</td><td class="m-oculto">${esc(nomeCartao(x.cartaoId))}</td>
      <td class="m-oculto">${esc(FORMAS[x.formaPagamento] || '')}</td><td class="m-oculto">${x.parcelas || 1}</td><td class="m-oculto">${esc(x.observacoes)}</td></tr>`).join('')}
    <tr class="total"><td class="m-titulo" colspan="6">Total (${l.length})</td><td class="m-valor num neg">${brl(soma(l))}</td><td class="m-oculto" colspan="5"></td></tr>
  </tbody></table></div>`;
}

/* ================================================================ ENTRADAS */

function viewEntradas() {
  const f = st.fe;
  return `
  <h2 class="titulo">${ic('entradas')}Entradas</h2>
  <div class="barra-ferr">
    <label class="busca">${ic('busca')}<input type="search" data-filtro="fe.q" value="${esc(f.q)}" placeholder="Pesquisar" aria-label="Pesquisar entradas"></label>
    <button class="btn btn-verde" data-acao="novaEntrada">${ic('mais-op')}Nova</button>
  </div>
  <details class="filtros"><summary>Filtros e ordenação</summary><div class="filtros-corpo">
    <div class="campo"><label>Tipo</label><select data-filtro="fe.tipo">${opcoes(TIPOS_ENTRADA.map(t => [t, t]), f.tipo, 'Todos')}</select></div>
    <div class="campo"><label>Ordenar por</label><select data-filtro="fe.ordem">${opcoes([['data-desc', 'Data (mais recente)'], ['data-asc', 'Data (mais antiga)'], ['valor-desc', 'Valor (maior)'], ['valor-asc', 'Valor (menor)']], f.ordem)}</select></div>
  </div></details>
  <div id="tabEnt"></div>`;
}

function renderTabelaEntradas() {
  const f = st.fe, q = normalizar(f.q);
  const l = st.d.entradas.filter(x => x.mes === st.mes && (!f.tipo || x.tipo === f.tipo) &&
    (!q || normalizar([x.descricao, x.origem, x.tipo, x.observacoes, x.seq].join(' ')).includes(q)));
  const [campo, dir] = f.ordem.split('-');
  l.sort((a, b) => (campo === 'valor' ? a.valor - b.valor : (a.data + a.hora).localeCompare(b.data + b.hora)) * (dir === 'asc' ? 1 : -1));
  const el = $('#tabEnt'); if (!el) return;
  if (!l.length) { el.innerHTML = `<div class="tabela-wrap">${vazio('entradas', `Nenhuma entrada em ${esc(nomeMes(st.mes))}.`)}</div>`; return; }
  el.innerHTML = `<div class="tabela-wrap"><table class="tab"><thead><tr><th>ID</th><th>Data</th><th>Hora</th><th>Descrição</th><th>Tipo</th><th>Origem</th><th>Valor</th><th>Recebimento</th><th>Observação</th></tr></thead><tbody>
    ${l.map(x => `<tr class="clicavel" data-acao="editarEntrada" data-id="${x.id}"><td class="m-oculto">${x.seq}</td><td class="m-oculto">${dataBR(x.data)}</td><td class="m-oculto">${esc(x.hora)}</td>
      <td class="m-titulo">${esc(x.descricao)}</td><td class="m-oculto">${esc(x.tipo)}</td>
      <td class="m-meta">#${x.seq} · ${dataBR(x.data)} ${esc(x.hora)} · ${esc(x.tipo)}${x.origem ? ' · ' + esc(x.origem) : ''}${x.formaRecebimento ? ' · ' + esc(FORMAS_RECEB[x.formaRecebimento]) : ''}</td>
      <td class="m-valor num pos">${brl(x.valor)}</td><td class="m-oculto">${esc(FORMAS_RECEB[x.formaRecebimento] || '')}</td><td class="m-oculto">${esc(x.observacoes)}</td></tr>`).join('')}
    <tr class="total"><td class="m-titulo" colspan="6">Total (${l.length})</td><td class="m-valor num pos">${brl(soma(l))}</td><td class="m-oculto" colspan="2"></td></tr>
  </tbody></table></div>`;
}

/* ================================================================ CONTAS */

function viewContas() {
  const hoje = hojeISO();
  const pend = st.d.contas.filter(c => c.status !== 'paga').sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const pagas = st.d.contas.filter(c => c.status === 'paga' && mesDe(c.dataPagamento) === st.mes).sort((a, b) => b.dataPagamento.localeCompare(a.dataPagamento));
  const item = c => `<li><div class="info" data-acao="editarConta" data-id="${c.id}" style="cursor:pointer"><b>${esc(c.descricao)}</b>
    <span class="sub">${esc(c.categoria)} · ${c.status === 'paga' ? `Paga em ${dataBR(c.dataPagamento)}` : `${c.vencimento < hoje ? '<b class="neg">Vencida</b> em' : 'Vence'} ${dataBR(c.vencimento)}`}</span></div>
    <b class="num">${brl(c.status === 'paga' ? c.valorPago ?? c.valor : c.valor)}</b>
    ${c.status === 'paga' ? `<button class="btn btn-peq" data-acao="desfazerConta" data-id="${c.id}">Desfazer</button>` : `<button class="btn btn-peq btn-verde" data-acao="pagarConta" data-id="${c.id}">${ic('check')}Pagar</button>`}</li>`;
  return `
  <h2 class="titulo">${ic('contas')}Contas e pagamentos</h2>
  <div class="barra-ferr"><span class="sub" style="flex:1">Água, luz, internet, aluguel e outras contas a pagar.</span><button class="btn btn-pri" data-acao="novaConta">${ic('mais-op')}Nova conta</button></div>
  <div class="card"><div class="linha-kpi"><h3>Pendentes</h3><b class="num neg">${brl(soma(pend))}</b></div>
    ${pend.length ? `<ul class="lista">${pend.map(item).join('')}</ul>` : '<p class="sub">Nenhuma conta pendente.</p>'}</div>
  <div class="card"><div class="linha-kpi"><h3>Pagas em ${esc(nomeMes(st.mes))}</h3><b class="num">${brl(soma(pagas, c => c.valorPago ?? c.valor))}</b></div>
    ${pagas.length ? `<ul class="lista">${pagas.map(item).join('')}</ul>` : '<p class="sub">Nenhuma conta paga neste mês.</p>'}</div>
  <p class="sub">Pagar uma fatura de cartão é feito na aba Cartões e não gera nova despesa: as compras originais já estão lançadas.</p>`;
}

/* ================================================================ CARTÕES */

function viewCartoes() {
  const d = st.d, hoje = hojeISO();
  const blocos = d.bancos.map(b => {
    const cards = d.cartoes.filter(c => c.bancoId === b.id);
    return `<div class="card"><div class="linha-kpi"><h3 style="display:flex;gap:8px;align-items:center">${ic('banco')}${esc(b.nome)}</h3>
      <span><button class="btn-ic" data-acao="editarBanco" data-id="${b.id}" aria-label="Editar banco">${ic('editar')}</button><button class="btn btn-peq" data-acao="novoCartao" data-banco="${b.id}">${ic('mais-op')}Cartão</button></span></div>
      ${cards.length ? cards.map(c => blocoCartao(c, hoje)).join('') : '<p class="sub">Nenhum cartão neste banco.</p>'}</div>`;
  }).join('');
  return `
  <h2 class="titulo">${ic('cartoes')}Bancos e cartões</h2>
  <div class="barra-ferr"><span class="sub" style="flex:1">Não guarde número completo, CVV nem senha: o app não pede nem armazena.</span><button class="btn btn-pri" data-acao="novoBanco">${ic('mais-op')}Banco</button></div>
  ${blocos || `<div class="card">${vazio('banco', 'Cadastre seu primeiro banco (ex.: Nubank, Itaú) e depois os cartões.')}</div>`}`;
}

function blocoCartao(c, hoje) {
  const d = st.d;
  if (c.tipo !== 'credito') {
    const gasto = soma(d.despesas.filter(x => x.cartaoId === c.id && x.mes === st.mes));
    return `<div class="cc debito"><div class="cc-topo"><div><div class="cc-nome">${esc(c.nome)}</div><div class="cc-sub">Débito · ${esc(c.bandeira || '')}</div></div>
      <button class="btn-ic" data-acao="editarCartao" data-id="${c.id}" aria-label="Editar cartão">${ic('editar')}</button></div>
      <div class="cc-lin" style="margin-top:10px"><span>Gasto em ${esc(nomeMesCurto(st.mes))}</span><b class="num">${brl(gasto)}</b></div></div>`;
  }
  const u = usoDoCartao(c, d.parcelas, d.pagamentos);
  const pct = u.limite ? Math.min(100, (u.usado / u.limite) * 100) : 0;
  const atual = competenciaFatura(hoje, c.diaFechamento, c.diaVencimento);
  const fats = faturasDoCartao(c, d.parcelas, d.pagamentos, hoje).filter(f => f.competencia >= addMeses(atual, -1) || f.restante > 0).slice(0, 8);
  const compras = d.comprasParceladas.filter(cp => cp.cartaoId === c.id && cp.status !== 'quitada');
  return `<div class="cc"><div class="cc-topo"><div><div class="cc-nome">${esc(c.nome)}</div><div class="cc-sub">Crédito · ${esc(c.bandeira || '')} · fecha dia ${c.diaFechamento}, vence dia ${c.diaVencimento}</div></div>
      <button class="btn-ic" data-acao="editarCartao" data-id="${c.id}" aria-label="Editar cartão">${ic('editar')}</button></div>
    <div class="limite"><i style="width:${pct}%"></i></div>
    <div class="cc-lin"><span>Usado <b class="num">${brl(u.usado)}</b></span><span>Disponível <b class="num">${brl(u.disponivel)}</b></span></div>
    <div class="cc-lin"><span>Limite total</span><span class="num">${brl(u.limite)}</span></div></div>
  <div style="padding:0 2px 8px">
    <b style="font-size:.9rem">Faturas</b>
    ${fats.map(f => `<div class="fat"><div class="info"><b>${f.competencia === atual ? 'Atual · ' : ''}Vence ${dataBR(f.vencimento)}</b><span class="sub">Fecha ${dataBR(f.fechamento)} · ${f.parcelas.length} item(ns)${f.pago ? ` · pago ${brl(f.pago)}` : ''}</span>
      <div><span class="etiqueta ${f.status === 'paga' ? 'verde' : f.status === 'fechada' ? 'amar' : 'azul'}">${f.status}</span></div></div>
      <b class="num">${brl(f.total)}</b>${f.restante > 0 ? `<button class="btn btn-peq" data-acao="pagarFatura" data-c="${c.id}" data-comp="${f.competencia}">Pagar</button>` : ''}</div>`).join('')}
    ${compras.length ? `<b style="font-size:.9rem;display:block;margin-top:8px">Parcelamentos ativos</b>${compras.map(cp => {
      const ps = d.parcelas.filter(p => p.compraId === cp.id), falt = ps.filter(p => p.status !== 'paga');
      const desc = d.despesas.find(x => x.id === cp.despesaId)?.descricao || cp.descricao;
      return `<div class="fat"><div class="info"><b>${esc(desc || 'Compra')}</b><span class="sub">${cp.numParcelas}x de ${brl(cp.valorParcela)} · total ${brl(cp.valorTotal)} · compra em ${dataBR(cp.data)}</span></div>
        <span class="etiqueta amar">faltam ${falt.length}</span><b class="num">${brl(soma(falt))}</b></div>`;
    }).join('')}` : ''}
  </div>`;
}

/* ================================================================ MAIS */

function viewMais() {
  const item = (v, icone, t, s) => `<li><button data-acao="ir" data-v="${v}">${ic(icone)}<span><b>${t}</b><span class="sub">${s}</span></span></button></li>`;
  return `
  <h2 class="titulo">${ic('mais')}Mais opções</h2>
  <div class="card"><ul class="lista menu-lista">
    ${item('fechamento', 'planilha', 'Fechamento mensal', 'Exportar Excel (.xlsx), CSV e histórico de fechamentos')}
    ${item('backup', 'escudo', 'Backup e restauração', 'Cópia completa em JSON e recuperação')}
    ${item('manutencao', 'vassoura', 'Manutenção (retenção de 90 dias)', 'Liberar registros antigos já exportados')}
    ${item('seguranca', 'cadeado', 'Segurança e preferências', 'PIN de bloqueio e opções de voz')}
    ${item('ajuda', 'contas', 'Ajuda', 'Como usar, comandos de voz e privacidade')}
    ${st.instalar ? `<li><button data-acao="instalar">${ic('baixar')}<span><b>Instalar app</b><span class="sub">Adicionar à tela inicial</span></span></button></li>` : ''}
  </ul></div>
  <p class="rodape-info">Meu Controle de Gastos v${VERSAO} · dados guardados somente neste aparelho</p>`;
}

const voltar = () => `<button class="btn btn-peq" data-acao="ir" data-v="mais">${ic('esq')}Voltar</button>`;

/* ---------------------------------------------------------------- fechamento */

function viewFechamento() {
  const fs = [...st.d.fechamentos].sort((a, b) => b.dataExportacao.localeCompare(a.dataExportacao));
  const podeCompartilhar = !!navigator.canShare;
  return `
  <div class="barra-ferr">${voltar()}</div>
  <h2 class="titulo">${ic('planilha')}Fechamento mensal</h2>
  <div class="card">
    <div class="campo"><label for="mesFech">Mês do fechamento</label><input id="mesFech" type="month" value="${st.mes}" max="${mesAtual()}"></div>
    <p class="sub">A planilha terá as abas RESUMO, DESPESAS, ENTRADAS, PAGAMENTOS, CARTÕES, PARCELAMENTOS e CATEGORIAS. Nome do arquivo: <b id="nomeArqFech">${esc(nomeArquivoMes(st.mes))}.xlsx</b></p>
    <div class="acoes">
      <button class="btn btn-pri" data-acao="exportarXlsx">${ic('planilha')}Exportar Excel (.xlsx)</button>
      <button class="btn" data-acao="exportarCsv">${ic('baixar')}Exportar CSV</button>
      ${podeCompartilhar ? `<button class="btn" data-acao="exportarXlsx" data-compartilhar="1">${ic('compartilhar')}Salvar no Drive / compartilhar</button>` : ''}
    </div>
    <div class="aviso info" style="margin-top:12px">${ic('alerta')}<div>Depois de exportar, confirme que o arquivo foi salvo. Só meses com fechamento <b>confirmado</b> podem ter registros antigos (${DIAS_RETENCAO}+ dias) liberados.</div></div>
  </div>
  <div class="card"><h3>Histórico de fechamentos</h3>
    ${fs.length ? `<div style="overflow-x:auto"><table class="tabela-simples"><thead><tr><th>Mês</th><th>Exportado em</th><th>Registros</th><th>Arquivo</th><th>Confirmação</th></tr></thead><tbody>
      ${fs.map(f => `<tr><td>${esc(nomeMes(f.mes))}</td><td>${dataHoraBR(f.dataExportacao)}</td><td>${f.quantidadeRegistros}</td><td>${esc(f.nomeArquivo)}</td>
        <td>${f.confirmado ? `<span class="etiqueta verde">salvo em ${dataHoraBR(f.dataConfirmacao)}</span>${f.registrosExcluidos ? `<br><span class="sub">${f.registrosExcluidos} excluído(s) em ${dataBR(f.dataExclusao)}</span>` : ''}` : `<button class="btn btn-peq" data-acao="confirmarFech" data-id="${f.id}">Confirmar que salvei</button>`}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="sub">Nenhum fechamento exportado ainda.</p>'}
  </div>`;
}

/* ---------------------------------------------------------------- backup */

function viewBackup() {
  const dias = diasSemBackup();
  return `
  <div class="barra-ferr">${voltar()}</div>
  <h2 class="titulo">${ic('escudo')}Backup e restauração</h2>
  <div class="card"><h3>Exportar backup completo</h3>
    <p class="sub">Gera um arquivo JSON com todos os lançamentos, bancos, cartões, contas, parcelas, fechamentos e preferências (o PIN não é incluído). Guarde-o no Google Drive, e-mail ou computador.</p>
    <p>Último backup: <b>${st.cfg.ultimoBackup ? dataHoraBR(st.cfg.ultimoBackup) : 'nunca'}</b>${dias !== null && dias >= DIAS_ALERTA_BACKUP ? ` <span class="etiqueta amar">há ${dias} dias</span>` : ''}</p>
    <div class="acoes"><button class="btn btn-pri" data-acao="exportarBackup">${ic('baixar')}Baixar backup JSON</button>
      ${navigator.canShare ? `<button class="btn" data-acao="exportarBackup" data-compartilhar="1">${ic('compartilhar')}Salvar no Drive / compartilhar</button>` : ''}</div>
  </div>
  <div class="card"><h3>Restaurar backup</h3>
    <p class="sub">O arquivo é validado antes. Você escolhe entre <b>mesclar</b> (só adiciona o que falta, sem duplicar) ou <b>substituir</b> tudo.</p>
    <div class="campo"><label for="arqBackup">Arquivo de backup (.json)</label><input id="arqBackup" type="file" accept="application/json,.json"></div>
    <div id="resBackup"></div>
  </div>
  <div class="card"><h3>Armazenamento</h3><p class="sub" id="infoArmaz">Verificando…</p>
    <button class="btn btn-peq" data-acao="persistir">Pedir armazenamento permanente</button></div>`;
}

/* ---------------------------------------------------------------- manutenção */

function viewManutencao() {
  const a = avaliarRetencao(st.d, hojeISO());
  const nomes = { despesas: 'Despesas', entradas: 'Entradas', contas: 'Contas pagas', pagamentos: 'Pagamentos', comprasParceladas: 'Compras parceladas quitadas', parcelas: 'Parcelas pagas' };
  const ag = Object.entries(a.aguardando);
  return `
  <div class="barra-ferr">${voltar()}</div>
  <h2 class="titulo">${ic('vassoura')}Manutenção — retenção de ${DIAS_RETENCAO} dias</h2>
  <div class="aviso info">${ic('escudo')}<div>Nada é apagado automaticamente. Registros com ${DIAS_RETENCAO} dias ou mais (data até ${dataBR(a.limite)}) só podem ser excluídos se o mês tiver fechamento exportado <b>e confirmado</b>, e depois da sua confirmação aqui.</div></div>
  <div class="card"><h3>Prontos para excluir</h3>
    ${a.total ? `<table class="tabela-simples"><tbody>${Object.entries(a.excluir).filter(([, l]) => l.length).map(([k, l]) => `<tr><td>${nomes[k]}</td><td><b>${l.length}</b></td></tr>`).join('')}
      <tr><td><b>Total</b></td><td><b>${a.total}</b></td></tr></tbody></table>
      <p class="sub">Meses: ${a.meses.map(nomeMes).join(', ')}</p>
      <button class="btn btn-perigo btn-bloco" data-acao="executarRetencao">${ic('lixo')}Excluir ${a.total} registro(s)…</button>`
    : '<p class="sub">Nenhum registro pode ser excluído agora.</p>'}
  </div>
  <div class="card"><h3>Protegidos (não serão excluídos)</h3>
    <table class="tabela-simples"><tbody>
      <tr><td>Contas pendentes</td><td>${a.protegidos.contasPendentes}</td></tr>
      <tr><td>Parcelas pendentes (inclui futuras)</td><td>${a.protegidos.parcelasPendentes}</td></tr>
      <tr><td>Compras antigas com obrigação pendente</td><td>${a.protegidos.comprasComPendencia}</td></tr>
      <tr><td>Pagamentos de faturas ainda em aberto</td><td>${a.protegidos.faturasAbertas}</td></tr>
      <tr><td>Bancos, cartões, configurações e histórico de fechamentos</td><td>sempre</td></tr>
    </tbody></table></div>
  ${ag.length ? `<div class="card"><h3>Aguardando fechamento confirmado</h3><ul class="lista">${ag.map(([m, n]) => `<li><div class="info"><b>${esc(nomeMes(m))}</b><span class="sub">${n} registro(s) antigo(s) — exporte o fechamento e confirme que salvou</span></div>
    <button class="btn btn-peq" data-acao="irFechamento" data-mes="${m}">Exportar</button></li>`).join('')}</ul></div>` : ''}`;
}

/* ---------------------------------------------------------------- segurança */

function viewSeguranca() {
  const temPin = !!st.cfg.pin;
  return `
  <div class="barra-ferr">${voltar()}</div>
  <h2 class="titulo">${ic('cadeado')}Segurança e preferências</h2>
  <div class="card"><h3>Bloqueio por PIN</h3>
    <div class="aviso">${ic('alerta')}<div>O PIN impede que outra pessoa abra o app no seu celular, mas <b>não é criptografia profissional</b>: os dados ficam no armazenamento do navegador sem criptografia própria. Mantenha também o bloqueio de tela do celular.</div></div>
    ${temPin ? `<p><span class="etiqueta verde">PIN ativo</span></p>
      <form id="formRemPin"><div class="campo"><label>PIN atual</label><input name="pin" type="password" inputmode="numeric" maxlength="8" required></div><p class="erro erro-form"></p>
      <div class="acoes"><button class="btn" type="button" data-acao="bloquearAgora">${ic('cadeado')}Bloquear agora</button><button class="btn btn-txt-perigo" type="submit">Remover PIN</button></div></form>`
    : `<form id="formPin2"><div class="duas"><div class="campo"><label>Novo PIN (4 a 8 números)</label><input name="pin" type="password" inputmode="numeric" maxlength="8" required></div>
      <div class="campo"><label>Repita o PIN</label><input name="pin2" type="password" inputmode="numeric" maxlength="8" required></div></div><p class="erro erro-form"></p>
      <button class="btn btn-pri" type="submit">${ic('cadeado')}Ativar PIN</button></form>`}
  </div>
  <div class="card"><h3>Voz</h3>
    <p class="sub">${vozSuportada() ? 'Seu navegador oferece reconhecimento de voz.' : '<b>Seu navegador não oferece reconhecimento de voz.</b> Use a digitação da frase ou o lançamento manual (no Android, use o Google Chrome atualizado).'}</p>
    <label class="check"><input type="checkbox" data-pref="vozLocal" ${st.cfg.vozLocal ? 'checked' : ''}><span>Preferir reconhecimento no próprio aparelho (quando o navegador permitir). Sem isso, o Chrome pode enviar o áudio da frase ao serviço de voz dele para transcrever.</span></label>
    <label class="check"><input type="checkbox" data-pref="falarRespostas" ${st.cfg.falarRespostas !== false ? 'checked' : ''}><span>Ler em voz alta as respostas de consultas (“Quanto gastei este mês?”).</span></label>
  </div>`;
}

function viewAjuda() {
  return `
  <div class="barra-ferr">${voltar()}</div>
  <h2 class="titulo">${ic('contas')}Ajuda</h2>
  <div class="card"><h3>Comandos de voz</h3><ul class="exemplos">
    <li>“Gastei 45 reais no mercado no Nubank”</li><li>“Paguei 120 reais de internet no Pix”</li><li>“Gastei 80 reais no cartão Itaú em três vezes”</li>
    <li>“Recebi 500 reais” · “Recebi 1500 de salário”</li><li>“Acrescenta 200 reais no dinheiro”</li><li>“Paguei a conta de luz” (marca a conta pendente como paga)</li>
    <li>“Paguei a fatura do Nubank”</li><li>“Quanto gastei este mês?” · “Quanto gastei no cartão Nubank?” · “Qual meu saldo?”</li></ul>
    <p class="sub">Sempre aparece uma tela de confirmação antes de salvar. Se faltar o valor, a forma de pagamento ou o cartão, o app pergunta.</p></div>
  <div class="card"><h3>Como os valores são somados</h3><ul class="exemplos">
    <li><b>Despesas</b> contam no mês da compra, pelo valor total — mesmo parceladas.</li>
    <li><b>Parcelas</b> são distribuídas nas faturas dos meses seguintes e controlam o limite do cartão.</li>
    <li><b>Pagar uma fatura</b> não cria despesa nova: só quita as parcelas daquela fatura.</li>
    <li><b>Contas</b> (luz, água…) entram no saldo quando marcadas como pagas.</li>
    <li><b>Saldo</b> = entradas − despesas − contas pagas.</li></ul></div>
  <div class="card"><h3>Privacidade</h3><p class="sub">Os dados financeiros ficam só no IndexedDB deste aparelho e não são enviados a nenhum servidor. O app bloqueia conexões externas (política de segurança de conteúdo). Faça backups regulares: se você limpar os dados do navegador ou perder o celular, só o backup recupera as informações.</p></div>`;
}

const VIEWS = { inicio: viewInicio, despesas: viewDespesas, entradas: viewEntradas, contas: viewContas, cartoes: viewCartoes, mais: viewMais, fechamento: viewFechamento, backup: viewBackup, manutencao: viewManutencao, seguranca: viewSeguranca, ajuda: viewAjuda };

/* ================================================================ FORMULÁRIOS */

function avisosVoz(meta) {
  if (!meta) return '';
  const msgs = {
    valor: 'Não entendi o <b>valor</b>. Digite o valor abaixo — nada é salvo sem ele.',
    forma: 'Como você pagou? Escolha a <b>forma de pagamento</b>.',
    cartao: 'Qual <b>cartão de crédito</b>? Escolha abaixo (cadastre em Cartões se ainda não existir).',
  };
  return `${meta.texto ? `<div class="aviso info">${ic('mic')}<div>Você disse: “${esc(meta.texto)}”<br>Confira os dados e toque em Salvar.</div></div>` : ''}
    ${(meta.faltando || []).filter(f => msgs[f]).map(f => `<div class="aviso">${ic('alerta')}<div>${msgs[f]}</div></div>`).join('')}
    ${(meta.avisos || []).map(a => `<div class="aviso">${ic('alerta')}<div>${esc(a)}</div></div>`).join('')}`;
}

function formDespesa(x = {}, meta = null) {
  const editar = !!x.id;
  const f = { data: hojeISO(), hora: horaAgora(), categoria: 'Outros', parcelas: 1, formaPagamento: '', ...x };
  const falta = k => (meta?.faltando || []).includes(k) ? 'falta' : '';
  const temPaga = editar && st.d.parcelas.some(p => p.despesaId === x.id && p.status === 'paga');
  abrirFolha(meta ? 'Confirme a despesa' : editar ? `Editar despesa #${x.seq}` : 'Nova despesa', `
  ${avisosVoz(meta)}
  ${temPaga ? `<div class="aviso">${ic('alerta')}<div>Esta compra tem parcelas em fatura já paga. Ao salvar, as parcelas são recalculadas.</div></div>` : ''}
  <form id="fDesp" novalidate>
    <div class="campo campo-valor ${falta('valor')}"><label for="dValor">Valor (R$)</label><input id="dValor" name="valor" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${f.valor != null ? numBR(f.valor) : ''}" required></div>
    <div class="campo"><label for="dDesc">Descrição</label><input id="dDesc" name="descricao" value="${esc(f.descricao || '')}" placeholder="Ex.: Mercado, Internet, Farmácia" maxlength="80"></div>
    <div class="duas">
      <div class="campo"><label>Estabelecimento</label><input name="estabelecimento" value="${esc(f.estabelecimento || '')}" maxlength="60"></div>
      <div class="campo"><label>Categoria</label><input name="categoria" list="dlCat" value="${esc(f.categoria || '')}" maxlength="40">${datalist('dlCat', CATEGORIAS)}</div>
    </div>
    <div class="duas">
      <div class="campo"><label>Data</label><input type="date" name="data" value="${f.data}" required></div>
      <div class="campo"><label>Horário</label><input type="time" name="hora" value="${esc(f.hora)}"></div>
    </div>
    <div class="campo ${falta('forma')}"><label for="dForma">Forma de pagamento</label><select id="dForma" name="formaPagamento" required>${opcoes(Object.entries(FORMAS), f.formaPagamento, 'Escolha…')}</select></div>
    <div class="duas">
      <div class="campo" id="cBanco"><label>Banco</label><select name="bancoId">${optsBancos(f.bancoId)}</select></div>
      <div class="campo ${falta('cartao')}" id="cCartao"><label>Cartão</label><select name="cartaoId" id="dCartao"></select></div>
    </div>
    <div class="campo" id="cParc"><label for="dParc">Número de parcelas</label><input id="dParc" type="number" name="parcelas" min="1" max="48" value="${f.parcelas || 1}"><span class="dica" id="dPrev"></span></div>
    <div class="campo"><label>Observações</label><textarea name="observacoes" maxlength="300">${esc(f.observacoes || '')}</textarea></div>
    <p class="erro erro-form" role="alert"></p>
    <div class="acoes">
      ${editar ? `<button type="button" class="btn btn-txt-perigo" data-acao="excluirDespesa" data-id="${x.id}">${ic('lixo')}Excluir</button>` : ''}
      ${meta ? `<button type="button" class="btn" data-acao="voz">${ic('mic')}Falar de novo</button>` : ''}
      <button type="submit" class="btn btn-pri">${ic('check')}Salvar despesa</button>
    </div>
  </form>`, corpo => {
    const form = corpo.querySelector('#fDesp');
    const sync = () => {
      const forma = form.formaPagamento.value;
      const tipo = forma === 'credito' ? 'credito' : forma === 'debito' ? 'debito' : null;
      const atual = form.cartaoId.value || f.cartaoId || '';
      form.cartaoId.innerHTML = tipo ? optsCartoes(atual, tipo, tipo === 'credito' ? 'Escolha o cartão…' : '—') : '<option value="">—</option>';
      corpo.querySelector('#cCartao').hidden = !tipo;
      corpo.querySelector('#cParc').hidden = forma !== 'credito';
      corpo.querySelector('#cBanco').hidden = forma === 'dinheiro';
      previa();
    };
    const previa = () => {
      const el = corpo.querySelector('#dPrev'), c = st.d.cartoes.find(c => c.id === form.cartaoId.value);
      const v = lerValor(form.valor.value), n = Number(form.parcelas.value) || 1;
      if (form.formaPagamento.value !== 'credito' || !c || !(v > 0) || !form.data.value) { el.textContent = ''; return; }
      const ps = gerarParcelas({ valor: v, parcelas: n, data: form.data.value }, c);
      el.textContent = `${n}x de ${brl(ps[ps.length - 1].valor)}${ps[0].valor !== ps[ps.length - 1].valor ? ` (1ª ${brl(ps[0].valor)})` : ''} · 1ª parcela na fatura que vence em ${dataBR(ps[0].vencimento)}`;
    };
    form.formaPagamento.onchange = sync;
    form.cartaoId.onchange = () => { const c = st.d.cartoes.find(c => c.id === form.cartaoId.value); if (c) form.bancoId.value = c.bancoId; previa(); };
    form.valor.oninput = form.parcelas.oninput = form.data.onchange = previa;
    sync();
    if (!meta && !editar) setTimeout(() => form.valor.focus(), 50);
    form.onsubmit = async e => {
      e.preventDefault();
      const v = lerForm(form);
      const valor = lerValor(v.valor);
      if (!(valor > 0)) return mostrarErro(form, new sv.ErroValidacao('Informe o valor (ex.: 45,90). Nada é salvo sem o valor.'));
      try {
        await sv.salvarDespesa({ ...x, ...v, valor, descricao: v.descricao.trim(), estabelecimento: v.estabelecimento.trim(), categoria: v.categoria.trim() || 'Outros', origemLancamento: x.origemLancamento || 'manual' }, st.d.cartoes);
        fecharFolha(); toast(editar ? 'Despesa atualizada.' : 'Despesa salva.'); await recarregar();
      } catch (er) { mostrarErro(form, er); }
    };
  });
}

function formEntrada(x = {}, meta = null) {
  const editar = !!x.id;
  const f = { data: hojeISO(), hora: horaAgora(), tipo: 'Outras entradas', ...x };
  abrirFolha(meta ? 'Confirme a entrada' : editar ? `Editar entrada #${x.seq}` : 'Nova entrada', `
  ${avisosVoz(meta)}
  <form id="fEnt" novalidate>
    <div class="campo campo-valor entrada ${(meta?.faltando || []).includes('valor') ? 'falta' : ''}"><label>Valor (R$)</label><input name="valor" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${f.valor != null ? numBR(f.valor) : ''}" required></div>
    <div class="campo"><label>Tipo</label><select name="tipo">${opcoes(TIPOS_ENTRADA.map(t => [t, t]), f.tipo)}</select></div>
    <div class="campo"><label>Descrição</label><input name="descricao" value="${esc(f.descricao || f.tipo)}" maxlength="80" required></div>
    <div class="campo"><label>Origem</label><input name="origem" value="${esc(f.origem || '')}" placeholder="Ex.: Empresa, cliente, pessoa" maxlength="60"></div>
    <div class="duas">
      <div class="campo"><label>Data</label><input type="date" name="data" value="${f.data}" required></div>
      <div class="campo"><label>Hora</label><input type="time" name="hora" value="${esc(f.hora)}"></div>
    </div>
    <div class="duas">
      <div class="campo"><label>Forma de recebimento</label><select name="formaRecebimento">${opcoes(Object.entries(FORMAS_RECEB), f.formaRecebimento, '—')}</select></div>
      <div class="campo"><label>Banco</label><select name="bancoId">${optsBancos(f.bancoId)}</select></div>
    </div>
    <div class="campo"><label>Observação</label><textarea name="observacoes" maxlength="300">${esc(f.observacoes || '')}</textarea></div>
    <p class="erro erro-form" role="alert"></p>
    <div class="acoes">
      ${editar ? `<button type="button" class="btn btn-txt-perigo" data-acao="excluirEntrada" data-id="${x.id}">${ic('lixo')}Excluir</button>` : ''}
      <button type="submit" class="btn btn-verde">${ic('check')}Salvar entrada</button>
    </div>
  </form>`, corpo => {
    const form = corpo.querySelector('#fEnt');
    let descManual = editar;
    form.descricao.oninput = () => { descManual = true; };
    form.tipo.onchange = () => { if (!descManual) form.descricao.value = form.tipo.value; };
    if (!meta && !editar) setTimeout(() => form.valor.focus(), 50);
    form.onsubmit = async e => {
      e.preventDefault();
      const v = lerForm(form), valor = lerValor(v.valor);
      if (!(valor > 0)) return mostrarErro(form, new sv.ErroValidacao('Informe o valor (ex.: 500,00).'));
      try {
        await sv.salvarEntrada({ ...x, ...v, valor, descricao: v.descricao.trim(), origem: v.origem.trim(), origemLancamento: x.origemLancamento || 'manual' });
        fecharFolha(); toast(editar ? 'Entrada atualizada.' : 'Entrada salva.'); await recarregar();
      } catch (er) { mostrarErro(form, er); }
    };
  });
}

function formBanco(x = {}) {
  abrirFolha(x.id ? 'Editar banco' : 'Novo banco', `
  <form id="fBanco"><div class="campo"><label>Nome do banco</label><input name="nome" list="dlBancos" value="${esc(x.nome || '')}" required maxlength="40" placeholder="Ex.: Nubank">
    ${datalist('dlBancos', ['Nubank', 'Itaú', 'Bradesco', 'Santander', 'Banco do Brasil', 'Caixa', 'Inter', 'C6 Bank', 'PicPay', 'Mercado Pago', 'PagBank', 'Next', 'Neon', 'Sicoob', 'Sicredi'])}</div>
    <p class="erro erro-form"></p>
    <div class="acoes">${x.id ? `<button type="button" class="btn btn-txt-perigo" data-acao="excluirBanco" data-id="${x.id}">${ic('lixo')}Excluir</button>` : ''}<button class="btn btn-pri" type="submit">Salvar</button></div></form>`, corpo => {
    const form = corpo.querySelector('#fBanco');
    setTimeout(() => form.nome.focus(), 50);
    form.onsubmit = async e => {
      e.preventDefault();
      try { await sv.salvarBanco({ ...x, nome: form.nome.value }); fecharFolha(); toast('Banco salvo.'); await recarregar(); } catch (er) { mostrarErro(form, er); }
    };
  });
}

function formCartao(x = {}) {
  const f = { tipo: 'credito', bandeira: 'Mastercard', ...x };
  abrirFolha(x.id ? 'Editar cartão' : 'Novo cartão', `
  <form id="fCartao">
    <div class="campo"><label>Banco</label><select name="bancoId" required>${optsBancos(f.bancoId, 'Escolha…')}</select></div>
    <div class="campo"><label>Nome do cartão</label><input name="nome" value="${esc(f.nome || '')}" required maxlength="40" placeholder="Ex.: Nubank Roxinho, Itaú Click"></div>
    <div class="duas">
      <div class="campo"><label>Tipo</label><select name="tipo">${opcoes([['credito', 'Crédito'], ['debito', 'Débito']], f.tipo)}</select></div>
      <div class="campo"><label>Bandeira</label><select name="bandeira">${opcoes(BANDEIRAS.map(b => [b, b]), f.bandeira)}</select></div>
    </div>
    <div id="cCred">
      <div class="campo"><label>Limite total (R$)</label><input name="limite" inputmode="decimal" value="${f.limite ? numBR(f.limite) : ''}" placeholder="0,00"></div>
      <div class="duas">
        <div class="campo"><label>Dia de fechamento</label><input name="diaFechamento" type="number" min="1" max="31" value="${f.diaFechamento || ''}"></div>
        <div class="campo"><label>Dia de vencimento</label><input name="diaVencimento" type="number" min="1" max="31" value="${f.diaVencimento || ''}"></div>
      </div>
      <p class="sub">Compras feitas no dia do fechamento ou depois entram na fatura seguinte.</p>
    </div>
    <p class="sub">${ic('escudo')} Não informe número do cartão, CVV ou senha.</p>
    <p class="erro erro-form"></p>
    <div class="acoes">${x.id ? `<button type="button" class="btn btn-txt-perigo" data-acao="excluirCartao" data-id="${x.id}">${ic('lixo')}Excluir</button>` : ''}<button class="btn btn-pri" type="submit">Salvar</button></div>
  </form>`, corpo => {
    const form = corpo.querySelector('#fCartao');
    const sync = () => { corpo.querySelector('#cCred').hidden = form.tipo.value !== 'credito'; };
    form.tipo.onchange = sync; sync();
    form.onsubmit = async e => {
      e.preventDefault();
      const v = lerForm(form);
      if (v.tipo === 'credito' && Number.isNaN(lerValor(v.limite || '0'))) return mostrarErro(form, new sv.ErroValidacao('Limite inválido.'));
      try { await sv.salvarCartao({ ...x, ...v, limite: lerValor(v.limite || '0') || 0 }); fecharFolha(); toast('Cartão salvo.'); await recarregar(); } catch (er) { mostrarErro(form, er); }
    };
  });
}

function formConta(x = {}) {
  const f = { categoria: 'Energia elétrica', vencimento: hojeISO(), ...x };
  abrirFolha(x.id ? 'Editar conta' : 'Nova conta', `
  <form id="fConta">
    <div class="campo"><label>Descrição</label><input name="descricao" value="${esc(f.descricao || '')}" required maxlength="60" placeholder="Ex.: Conta de luz"></div>
    <div class="duas">
      <div class="campo"><label>Valor (R$)</label><input name="valor" inputmode="decimal" value="${f.valor ? numBR(f.valor) : ''}" required placeholder="0,00"></div>
      <div class="campo"><label>Vencimento</label><input type="date" name="vencimento" value="${f.vencimento}" required></div>
    </div>
    <div class="campo"><label>Categoria</label><select name="categoria">${opcoes(CATEGORIAS_CONTA.map(c => [c, c]), f.categoria)}</select></div>
    <div class="campo"><label>Observações</label><textarea name="observacoes" maxlength="300">${esc(f.observacoes || '')}</textarea></div>
    ${f.status === 'paga' ? `<p class="sub">Situação: <span class="etiqueta verde">paga em ${dataBR(f.dataPagamento)}</span></p>` : ''}
    <p class="erro erro-form"></p>
    <div class="acoes">${x.id ? `<button type="button" class="btn btn-txt-perigo" data-acao="excluirConta" data-id="${x.id}">${ic('lixo')}Excluir</button>` : ''}<button class="btn btn-pri" type="submit">Salvar</button></div>
  </form>`, corpo => {
    const form = corpo.querySelector('#fConta');
    let descManual = !!x.id;
    form.descricao.oninput = () => { descManual = true; };
    form.categoria.onchange = () => { if (!descManual) form.descricao.value = { 'Água': 'Conta de água', 'Energia elétrica': 'Conta de luz', Internet: 'Internet', Telefone: 'Telefone', Aluguel: 'Aluguel' }[form.categoria.value] || ''; };
    if (!x.id) form.categoria.onchange();
    form.onsubmit = async e => {
      e.preventDefault();
      const v = lerForm(form);
      try { await sv.salvarConta({ ...x, ...v, valor: lerValor(v.valor), descricao: v.descricao.trim() }); fecharFolha(); toast('Conta salva.'); await recarregar(); } catch (er) { mostrarErro(form, er); }
    };
  });
}

function formPagarConta(conta, rasc = {}, meta = null) {
  abrirFolha('Marcar conta como paga', `
  ${avisosVoz(meta)}
  <div class="card" style="box-shadow:none;background:var(--fundo)"><b>${esc(conta.descricao)}</b><div class="sub">${esc(conta.categoria)} · vence ${dataBR(conta.vencimento)} · ${brl(conta.valor)}</div></div>
  <form id="fPagConta">
    <div class="duas">
      <div class="campo"><label>Valor pago (R$)</label><input name="valor" inputmode="decimal" value="${numBR(rasc.valor ?? conta.valor)}" required></div>
      <div class="campo"><label>Data do pagamento</label><input type="date" name="dataPagamento" value="${rasc.dataPagamento || hojeISO()}" required></div>
    </div>
    <div class="duas">
      <div class="campo"><label>Forma</label><select name="formaPagamento">${opcoes(Object.entries(FORMAS).filter(([k]) => k !== 'credito'), rasc.formaPagamento, '—')}</select></div>
      <div class="campo"><label>Banco</label><select name="bancoId">${optsBancos(rasc.bancoId)}</select></div>
    </div>
    <p class="sub">Contas pagas com cartão de crédito devem ser lançadas como despesa no crédito (elas entram na fatura).</p>
    <p class="erro erro-form"></p>
    <div class="acoes">
      ${meta ? `<button type="button" class="btn" data-acao="vozComoDespesa">Não é esta conta: lançar como despesa</button>` : ''}
      <button class="btn btn-verde" type="submit">${ic('check')}Confirmar pagamento</button>
    </div>
  </form>`, corpo => {
    const form = corpo.querySelector('#fPagConta');
    form.onsubmit = async e => {
      e.preventDefault();
      const v = lerForm(form);
      try { await sv.pagarConta({ contaId: conta.id, ...v, valor: lerValor(v.valor) }); fecharFolha(); toast('Conta marcada como paga.'); await recarregar(); } catch (er) { mostrarErro(form, er); }
    };
  });
}

function formPagarFatura(cartaoId, competencia, rasc = {}, meta = null) {
  const hoje = hojeISO();
  const credito = st.d.cartoes.filter(c => c.tipo === 'credito');
  if (!credito.length) { toast('Cadastre um cartão de crédito primeiro.', true); return; }
  abrirFolha('Pagar fatura', `
  ${avisosVoz(meta)}
  <div class="aviso info">${ic('alerta')}<div>O pagamento da fatura <b>não gera nova despesa</b>: as compras já foram lançadas. Ele apenas quita as parcelas e libera o limite.</div></div>
  <form id="fFat">
    <div class="campo ${(meta?.faltando || []).includes('cartao') ? 'falta' : ''}"><label>Cartão</label><select name="cartaoId" required>${opcoes(credito.map(c => [c.id, c.nome]), cartaoId, 'Escolha…')}</select></div>
    <div class="campo"><label>Fatura</label><select name="competencia" required></select></div>
    <div class="duas">
      <div class="campo"><label>Valor pago (R$)</label><input name="valor" inputmode="decimal" required></div>
      <div class="campo"><label>Data do pagamento</label><input type="date" name="data" value="${rasc.data || hoje}" required></div>
    </div>
    <div class="duas">
      <div class="campo"><label>Pago com</label><select name="formaPagamento">${opcoes(Object.entries(FORMAS).filter(([k]) => k !== 'credito'), rasc.formaPagamento || 'boleto')}</select></div>
      <div class="campo"><label>Banco de origem</label><select name="bancoId">${optsBancos('')}</select></div>
    </div>
    <p class="erro erro-form"></p>
    <button class="btn btn-pri btn-bloco" type="submit">${ic('check')}Registrar pagamento</button>
  </form>`, corpo => {
    const form = corpo.querySelector('#fFat');
    const carregar = (comp) => {
      const c = st.d.cartoes.find(c => c.id === form.cartaoId.value);
      if (!c) { form.competencia.innerHTML = ''; form.valor.value = ''; return; }
      const fs = faturasDoCartao(c, st.d.parcelas, st.d.pagamentos, hoje);
      const abertas = fs.filter(f => f.restante > 0);
      const alvo = comp || (abertas[0] || fs.find(f => f.status !== 'paga') || fs[0])?.competencia;
      form.competencia.innerHTML = opcoes(fs.map(f => [f.competencia, `Vence ${dataBR(f.vencimento)} · ${brl(f.total)} · ${f.status}${f.restante > 0 && f.pago ? ` (falta ${brl(f.restante)})` : ''}`]), alvo);
      preencher(rasc.valor);
      if (!form.bancoId.value) form.bancoId.value = c.bancoId;
    };
    const preencher = (v) => {
      const c = st.d.cartoes.find(c => c.id === form.cartaoId.value);
      const f = c && faturasDoCartao(c, st.d.parcelas, st.d.pagamentos, hoje).find(f => f.competencia === form.competencia.value);
      form.valor.value = numBR(v ?? (f ? f.restante : 0));
    };
    form.cartaoId.onchange = () => carregar();
    form.competencia.onchange = () => preencher();
    carregar(competencia);
    form.onsubmit = async e => {
      e.preventDefault();
      const v = lerForm(form);
      try { await sv.pagarFatura({ ...v, valor: lerValor(v.valor) }, st.d); fecharFolha(); toast('Pagamento da fatura registrado.'); await recarregar(); } catch (er) { mostrarErro(form, er); }
    };
  });
}

/* ================================================================ VOZ */

let pararVoz = null;
let ultimoRascunhoVoz = null;

function abrirVoz() {
  const suporta = vozSuportada();
  abrirFolha('Lançar por voz', `
  <div class="voz-painel">
    ${suporta ? `<button class="mic-grande" id="micBtn" type="button" aria-label="Começar a ouvir">${ic('mic')}</button>
      <p id="vozStatus" class="sub">Toque no microfone e fale.</p>`
    : `<div class="aviso">${ic('alerta')}<div><b>Seu navegador não oferece reconhecimento de voz.</b> Digite a frase abaixo (o teclado do celular também tem microfone) ou use o lançamento manual.</div></div>`}
    <div class="transcricao" id="vozTexto" aria-live="polite"></div>
    <div id="vozResposta"></div>
  </div>
  <div class="divisor">ou digite a frase</div>
  <form id="fFrase" class="barra-ferr"><label class="busca">${ic('teclado')}<input name="frase" placeholder="Gastei 45 reais no mercado no Pix" autocomplete="off" aria-label="Frase"></label><button class="btn btn-pri" type="submit">Interpretar</button></form>
  <div class="acoes" style="margin-top:4px"><button type="button" class="btn" data-acao="novaDespesa">${ic('mais-op')}Despesa manual</button><button type="button" class="btn" data-acao="novaEntrada">${ic('mais-op')}Entrada manual</button></div>
  <details style="margin-top:12px"><summary class="sub">Exemplos de frases</summary><ul class="exemplos">
    <li>Gastei 45 reais no mercado no Nubank</li><li>Paguei 120 reais de internet no Pix</li><li>Gastei 80 reais no cartão Itaú em três vezes</li>
    <li>Recebi 500 reais</li><li>Acrescenta 200 reais no dinheiro</li><li>Paguei a conta de luz</li><li>Quanto gastei este mês?</li><li>Quanto gastei no cartão Nubank?</li></ul></details>`, corpo => {
    corpo.querySelector('#fFrase').onsubmit = e => { e.preventDefault(); const t = e.target.frase.value.trim(); if (t) processarFrase(t); };
    const btn = corpo.querySelector('#micBtn');
    if (btn) { btn.onclick = () => (pararVoz ? pararVoz() : comecarOuvir()); comecarOuvir(); }
  });
}

function comecarOuvir() {
  const btn = $('#micBtn'), status = $('#vozStatus'), txt = $('#vozTexto');
  if (!btn) return;
  $('#vozResposta').innerHTML = '';
  btn.classList.add('ouvindo'); status.textContent = 'Ouvindo… fale agora.'; txt.textContent = '';
  const parar = ouvir({
    local: !!st.cfg.vozLocal,
    onParcial: t => { txt.textContent = t; },
    onFinal: t => { txt.textContent = t; processarFrase(t); },
    onErro: m => { if ($('#vozStatus')) { $('#vozStatus').innerHTML = `<b class="neg">${esc(m)}</b>`; } },
    onFim: () => { pararVoz = null; $('#micBtn')?.classList.remove('ouvindo'); const s = $('#vozStatus'); if (s && s.textContent.startsWith('Ouvindo')) s.textContent = 'Toque no microfone para falar de novo.'; },
  });
  pararVoz = () => { parar(); pararVoz = null; };
}

function responderConsulta(c) {
  const d = st.d;
  const periodo = c.dia ? `em ${dataBR(c.dia)}` : `em ${nomeMes(c.mes)}`;
  const noPeriodo = x => (c.dia ? x.data === c.dia : x.mes === c.mes);
  const cartoesDoBanco = c.banco ? d.cartoes.filter(k => k.bancoId === c.banco.id).map(k => k.id) : [];
  if (c.alvo === 'entradas') {
    const l = d.entradas.filter(noPeriodo);
    return `Você recebeu ${brl(soma(l))} ${periodo} (${l.length} entrada(s)).`;
  }
  if (c.alvo === 'saldo') {
    const r = resumoDoMes(d, c.mes);
    return `Seu saldo ${periodo === `em ${nomeMes(c.mes)}` ? periodo : 'no mês'} é ${brl(r.saldo)}: entradas ${brl(r.totalEntradas)}, despesas ${brl(r.totalDespesas)} e contas pagas ${brl(r.totalContas)}.`;
  }
  if (c.alvo === 'pendencias') {
    const pend = d.contas.filter(k => k.status !== 'paga');
    const fat = faturasEmAberto(d.cartoes, d.parcelas, d.pagamentos);
    return `Você tem ${pend.length} conta(s) pendente(s) somando ${brl(soma(pend))} e ${fat.length} fatura(s) a pagar somando ${brl(soma(fat, 'restante'))}.`;
  }
  if (c.alvo === 'fatura') {
    const fat = faturasEmAberto(d.cartoes, d.parcelas, d.pagamentos).filter(f => (!c.cartao || f.cartaoId === c.cartao.id) && (!c.banco || f.cartao.bancoId === c.banco.id));
    if (!fat.length) return 'Não há fatura a pagar' + (c.nomeBanco ? ` no ${c.nomeBanco}.` : '.');
    return fat.map(f => `Fatura ${f.cartao.nome}: ${brl(f.restante)}, vence ${dataBR(f.vencimento)}.`).join(' ');
  }
  let l = d.despesas.filter(noPeriodo), filtro = '';
  if (c.cartao) { l = l.filter(x => x.cartaoId === c.cartao.id); filtro = ` no cartão ${c.cartao.nome}`; }
  else if (c.banco) { l = l.filter(x => x.bancoId === c.banco.id || cartoesDoBanco.includes(x.cartaoId)); filtro = ` no ${c.banco.nome}`; }
  else if (c.nomeBanco) return `O banco ${c.nomeBanco} não está cadastrado. Cadastre-o na aba Cartões.`;
  if (c.forma) { l = l.filter(x => x.formaPagamento === c.forma); filtro += ` no ${FORMAS[c.forma].toLowerCase()}`; }
  if (c.categoria) { l = l.filter(x => x.categoria === c.categoria); filtro += ` com ${c.categoria.toLowerCase()}`; }
  const total = soma(l);
  if (!filtro && !c.dia) {
    const contas = soma(d.pagamentos.filter(g => g.tipo === 'conta' && g.mes === c.mes));
    return `Você gastou ${brl(total + contas)} ${periodo}: ${brl(total)} em ${l.length} despesa(s) e ${brl(contas)} em contas pagas.`;
  }
  return `Você gastou ${brl(total)}${filtro} ${periodo} (${l.length} lançamento(s)).`;
}

function processarFrase(texto) {
  pararVoz?.();
  const r = interpretar(texto, { bancos: st.d.bancos, cartoes: st.d.cartoes, contas: st.d.contas });
  ultimoRascunhoVoz = r;
  const meta = { texto, faltando: r.faltando, avisos: r.avisos };
  if (!r.intencao) {
    const el = $('#vozResposta');
    const html = `<div class="aviso">${ic('alerta')}<div>Não entendi se é uma despesa, uma entrada ou uma consulta. Tente começar com “Gastei…”, “Paguei…”, “Recebi…” ou “Quanto…”, ou use o lançamento manual.</div></div>`;
    if (el) el.innerHTML = html; else abrirVoz();
    return;
  }
  if (r.intencao === 'consulta') {
    const resp = responderConsulta(r.rascunho);
    const el = $('#vozResposta');
    if (el) el.innerHTML = `<div class="resposta">${esc(resp)}</div>`;
    if (st.cfg.falarRespostas !== false) falar(resp);
    return;
  }
  if (r.intencao === 'despesa') return formDespesa(r.rascunho, meta);
  if (r.intencao === 'entrada') return formEntrada(r.rascunho, meta);
  if (r.intencao === 'conta') return formPagarConta(st.d.contas.find(c => c.id === r.rascunho.contaId), r.rascunho, meta);
  if (r.intencao === 'fatura') {
    const c = st.d.cartoes.find(c => c.id === r.rascunho.cartaoId);
    const comp = c ? faturasEmAberto([c], st.d.parcelas, st.d.pagamentos)[0]?.competencia : '';
    return formPagarFatura(r.rascunho.cartaoId, comp, r.rascunho, meta);
  }
}

/* ================================================================ EXPORTAÇÕES */

function baixar(conteudo, nome, tipo) {
  const blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome; a.rel = 'noopener';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return blob;
}
async function compartilharArquivo(blob, nome, tipo) {
  const arq = new File([blob], nome, { type: tipo });
  if (!navigator.canShare?.({ files: [arq] })) throw new Error('Este aparelho não permite compartilhar arquivos. Use o botão de baixar.');
  await navigator.share({ files: [arq], title: nome });
}

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function exportarXlsx(compartilhar) {
  const mes = $('#mesFech')?.value || st.mes;
  const p = montarPlanilhaMes(st.d, mes, hojeISO());
  if (!p.quantidade && !(await confirmar({ titulo: 'Mês sem lançamentos', html: `<p>${esc(nomeMes(mes))} não tem despesas, entradas nem pagamentos. Exportar mesmo assim?</p>`, ok: 'Exportar' }))) return;
  const blob = new Blob([p.bytes], { type: MIME_XLSX });
  try {
    if (compartilhar) await compartilharArquivo(blob, p.nomeArquivo, MIME_XLSX); else baixar(blob, p.nomeArquivo, MIME_XLSX);
  } catch (e) { if (e.name !== 'AbortError') toast(e.message, true); return; }
  const f = await sv.registrarFechamento({ mes, nomeArquivo: p.nomeArquivo, quantidade: p.quantidade, resumo: p.resumo });
  await recarregar();
  await perguntarSalvou(f);
}

async function perguntarSalvou(f) {
  const ok = await confirmar({
    titulo: 'O arquivo foi salvo?',
    html: `<p>Verifique se <b>${esc(f.nomeArquivo)}</b> está guardado (pasta Downloads, Google Drive ou onde você escolheu).</p>
      <p class="sub">O clique em exportar não garante que o arquivo foi salvo. Só confirme depois de conferir. Sem essa confirmação, os registros de ${esc(nomeMes(f.mes))} nunca serão excluídos pela retenção de ${DIAS_RETENCAO} dias.</p>`,
    ok: 'Sim, o arquivo está salvo', cancelar: 'Ainda não', check: 'Conferi que o arquivo está salvo no meu aparelho ou na nuvem.',
  });
  if (ok) { await sv.confirmarFechamento(f.id); toast('Fechamento confirmado.'); await recarregar(); }
  else toast('Tudo bem. Você pode confirmar depois no histórico de fechamentos.');
}

function exportarCsv() {
  const mes = $('#mesFech')?.value || st.mes;
  const c = montarCsvMes(st.d, mes);
  baixar(c.texto, c.nomeArquivo, 'text/csv;charset=utf-8');
  toast(`CSV gerado com ${c.quantidade} linha(s).`);
}

async function exportarBackup(compartilhar) {
  const b = await db.gerarBackup();
  const agora = new Date();
  const nome = `Backup_MeuControleGastos_${hojeISO()}_${horaAgora(agora).replace(':', 'h')}.json`;
  const blob = new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' });
  try {
    if (compartilhar) await compartilharArquivo(blob, nome, 'application/json'); else baixar(blob, nome, 'application/json');
  } catch (e) { if (e.name !== 'AbortError') toast(e.message, true); return; }
  await db.definirConfig('ultimoBackup', agora.toISOString());
  st.cfg.ultimoBackup = agora.toISOString();
  const total = Object.entries(b.dados).filter(([k]) => k !== 'configuracoes').reduce((n, [, l]) => n + l.length, 0);
  toast(`Backup gerado com ${total} registro(s).`);
  render();
}

async function lerArquivoBackup(arquivo) {
  const el = $('#resBackup');
  let obj;
  try { obj = JSON.parse(await arquivo.text()); } catch (_) { el.innerHTML = `<div class="aviso perigo">${ic('alerta')}<div>O arquivo não é um JSON válido.</div></div>`; return; }
  const v = db.validarBackup(obj);
  const nomes = { despesas: 'Despesas', entradas: 'Entradas', bancos: 'Bancos', cartoes: 'Cartões', contas: 'Contas', pagamentos: 'Pagamentos', comprasParceladas: 'Compras parceladas', parcelas: 'Parcelas', fechamentos: 'Fechamentos', configuracoes: 'Preferências' };
  if (!v.ok) { el.innerHTML = `<div class="aviso perigo">${ic('alerta')}<div><b>Backup inválido — nada foi alterado.</b><br>${v.erros.map(esc).join('<br>')}</div></div>`; return; }
  el.innerHTML = `<div class="aviso ok">${ic('check')}<div>Backup válido, gerado em ${dataHoraBR(obj.exportadoEm)}.</div></div>
    <table class="tabela-simples"><tbody>${Object.entries(v.contagem).filter(([k]) => k !== 'configuracoes').map(([k, n]) => `<tr><td>${nomes[k]}</td><td>${n}</td></tr>`).join('')}</tbody></table>
    <div class="acoes"><button class="btn btn-pri" id="btnMesclar">Mesclar (recomendado)</button><button class="btn btn-txt-perigo" id="btnSubstituir">Substituir tudo</button></div>`;
  const executar = async modo => {
    const atual = Object.entries(st.d).reduce((n, [, l]) => n + l.length, 0);
    const ok = await confirmar(modo === 'mesclar'
      ? { titulo: 'Mesclar backup', html: '<p>Serão adicionados apenas os registros que ainda não existem neste aparelho. Nada será apagado ou duplicado.</p>', ok: 'Mesclar' }
      : { titulo: 'Substituir todos os dados?', html: `<p>Os <b>${atual} registro(s)</b> atuais deste aparelho serão apagados e trocados pelos do backup. Seu PIN é mantido.</p><p class="sub">Recomendação: baixe um backup atual antes.</p>`, ok: 'Substituir', perigo: true, check: 'Entendo que os dados atuais serão substituídos.' });
    if (!ok) return;
    try {
      const res = await db.restaurarBackup(obj, modo);
      const add = Object.entries(res.adicionados).filter(([k]) => k !== 'configuracoes');
      const total = add.reduce((n, [, q]) => n + q, 0), ign = Object.entries(res.ignorados).filter(([k]) => k !== 'configuracoes').reduce((n, [, q]) => n + q, 0);
      await carregarCfg(); await recarregar();
      $('#resBackup').innerHTML = `<div class="aviso ok">${ic('check')}<div><b>${total} registro(s) recuperado(s).</b>${ign ? ` ${ign} já existiam e foram ignorados (sem duplicar).` : ''}<br>${add.filter(([, q]) => q).map(([k, q]) => `${nomes[k]}: ${q}`).join(' · ')}</div></div>`;
      toast(`${total} registro(s) recuperado(s).`);
    } catch (e) { $('#resBackup').innerHTML = `<div class="aviso perigo">${ic('alerta')}<div>Falha ao restaurar — nenhuma alteração foi feita. ${esc(e.message)}</div></div>`; }
  };
  $('#btnMesclar').onclick = () => executar('mesclar');
  $('#btnSubstituir').onclick = () => executar('substituir');
}

async function infoArmazenamento() {
  const el = $('#infoArmaz'); if (!el) return;
  try {
    const p = await navigator.storage?.persisted?.();
    const e = await navigator.storage?.estimate?.();
    el.textContent = `${p ? 'Armazenamento permanente ativo: o navegador não apaga os dados para liberar espaço.' : 'Armazenamento comum: em falta de espaço o navegador pode apagar dados de sites. Instale o app e peça armazenamento permanente.'}${e ? ` Uso: ${(e.usage / 1024).toFixed(0)} KB.` : ''}`;
  } catch (_) { el.textContent = 'Não foi possível verificar o armazenamento.'; }
}

/* ================================================================ RETENÇÃO */

async function fluxoRetencao(automatico = false) {
  st.d = await db.carregarTudo();
  const a = avaliarRetencao(st.d, hojeISO());
  if (!a.total) { if (!automatico) toast('Nenhum registro elegível para exclusão.'); return; }
  const linhas = Object.entries(a.excluir).filter(([, l]) => l.length).map(([k, l]) => `<li>${{ despesas: 'Despesas', entradas: 'Entradas', contas: 'Contas pagas', pagamentos: 'Pagamentos', comprasParceladas: 'Compras parceladas quitadas', parcelas: 'Parcelas pagas' }[k]}: <b>${l.length}</b></li>`).join('');
  const ok = await confirmar({
    titulo: `Registros com ${DIAS_RETENCAO} dias ou mais`,
    html: `<p><b>${a.total} registro(s)</b> de ${a.meses.map(m => esc(nomeMes(m))).join(', ')} já têm fechamento exportado e confirmado e podem ser excluídos deste aparelho:</p><ul>${linhas}</ul>
      <p class="sub">Contas pendentes, parcelas futuras, faturas abertas, bancos, cartões e o histórico de fechamentos são mantidos. Se não confirmar, nada é apagado.</p>`,
    ok: `Excluir ${a.total}`, cancelar: 'Manter os dados', perigo: true, check: 'Confirmo que as planilhas desses meses estão salvas e autorizo a exclusão.',
  });
  if (!ok) { toast('Nada foi excluído.'); return; }
  const n = await sv.executarRetencao(a);
  toast(`${n} registro(s) excluído(s).`);
  await recarregar();
}

/* ================================================================ AÇÕES (cliques) */

const acoes = {
  ir: d => irPara(d.v),
  mes: d => mudarMes(addMeses(st.mes, Number(d.d))),
  mesHoje: () => mudarMes(mesAtual()),
  voz: () => abrirVoz(),
  fecharFolha: () => fecharFolha(),
  novaDespesa: () => formDespesa(),
  novaEntrada: () => formEntrada(),
  novaConta: () => formConta(),
  novoBanco: () => formBanco(),
  novoCartao: d => formCartao({ bancoId: d.banco }),
  editarDespesa: d => formDespesa(st.d.despesas.find(x => x.id === d.id)),
  editarEntrada: d => formEntrada(st.d.entradas.find(x => x.id === d.id)),
  editarConta: d => formConta(st.d.contas.find(x => x.id === d.id)),
  editarBanco: d => formBanco(st.d.bancos.find(x => x.id === d.id)),
  editarCartao: d => formCartao(st.d.cartoes.find(x => x.id === d.id)),
  pagarConta: d => formPagarConta(st.d.contas.find(x => x.id === d.id)),
  pagarFatura: d => formPagarFatura(d.c, d.comp),
  vozComoDespesa: () => {
    const r = interpretar(ultimoRascunhoVoz.texto.replace(/\bconta\b/gi, ''), { bancos: st.d.bancos, cartoes: st.d.cartoes, contas: [] });
    formDespesa(r.rascunho || {}, { texto: ultimoRascunhoVoz.texto, faltando: r.faltando, avisos: r.avisos });
  },
  async excluirDespesa(d) {
    const x = st.d.despesas.find(y => y.id === d.id);
    const parc = st.d.parcelas.filter(p => p.despesaId === d.id);
    if (!await confirmar({ titulo: 'Excluir despesa?', html: `<p><b>${esc(x.descricao || x.categoria)}</b> — ${brl(x.valor)} em ${dataBR(x.data)}</p>${parc.length > 1 ? `<p class="sub">As ${parc.length} parcelas desta compra também serão removidas das faturas.</p>` : ''}`, ok: 'Excluir', perigo: true })) return;
    await sv.excluirDespesa(d.id); fecharFolha(); toast('Despesa excluída.'); await recarregar();
  },
  async excluirEntrada(d) {
    const x = st.d.entradas.find(y => y.id === d.id);
    if (!await confirmar({ titulo: 'Excluir entrada?', html: `<p><b>${esc(x.descricao)}</b> — ${brl(x.valor)} em ${dataBR(x.data)}</p>`, ok: 'Excluir', perigo: true })) return;
    await sv.excluirEntrada(d.id); fecharFolha(); toast('Entrada excluída.'); await recarregar();
  },
  async excluirConta(d) {
    const x = st.d.contas.find(y => y.id === d.id);
    if (!await confirmar({ titulo: 'Excluir conta?', html: `<p><b>${esc(x.descricao)}</b> — ${brl(x.valor)}${x.status === 'paga' ? '<br><span class="sub">O pagamento registrado também será removido.</span>' : ''}</p>`, ok: 'Excluir', perigo: true })) return;
    await sv.excluirConta(d.id); fecharFolha(); toast('Conta excluída.'); await recarregar();
  },
  async desfazerConta(d) {
    if (!await confirmar({ titulo: 'Desfazer pagamento?', html: '<p>A conta volta a ficar pendente e o pagamento é removido.</p>', ok: 'Desfazer' })) return;
    await sv.desfazerPagamentoConta(d.id); toast('Pagamento desfeito.'); await recarregar();
  },
  async excluirBanco(d) {
    if (!await confirmar({ titulo: 'Excluir banco?', html: `<p>${esc(nomeBanco(d.id))}</p>`, ok: 'Excluir', perigo: true })) return;
    try { await sv.excluirBanco(d.id, st.d); fecharFolha(); toast('Banco excluído.'); await recarregar(); } catch (e) { toast(e.message, true); }
  },
  async excluirCartao(d) {
    if (!await confirmar({ titulo: 'Excluir cartão?', html: `<p>${esc(nomeCartao(d.id))}</p>`, ok: 'Excluir', perigo: true })) return;
    try { await sv.excluirCartao(d.id, st.d); fecharFolha(); toast('Cartão excluído.'); await recarregar(); } catch (e) { toast(e.message, true); }
  },
  limparFiltros: () => { st.fd = { q: '', de: '', ate: '', cat: '', banco: '', cartao: '', forma: '', ordem: 'data-desc' }; render(); },
  exportarXlsx: d => exportarXlsx(!!d.compartilhar),
  exportarCsv: () => exportarCsv(),
  exportarBackup: d => exportarBackup(!!d.compartilhar),
  async confirmarFech(d) { await perguntarSalvou(st.d.fechamentos.find(f => f.id === d.id)); },
  irFechamento: d => { st.mes = d.mes; irPara('fechamento'); },
  executarRetencao: () => fluxoRetencao(false),
  async persistir() { const ok = await navigator.storage?.persist?.(); toast(ok ? 'Armazenamento permanente ativado.' : 'O navegador não concedeu agora. Instalar o app ajuda.'); infoArmazenamento(); },
  async instalar() { if (!st.instalar) return; st.instalar.prompt(); await st.instalar.userChoice; st.instalar = null; render(); },
  atualizarApp() { st.swReg?.waiting?.postMessage('atualizar'); },
  bloquearAgora: () => bloquear(),
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-acao]');
  if (!el || el.disabled) return;
  const fn = acoes[el.dataset.acao];
  if (!fn) return;
  e.preventDefault();
  Promise.resolve(fn(el.dataset, el)).catch(er => { console.error(er); toast(er.message || 'Erro inesperado.', true); });
});

// filtros: atualizam só a tabela, mantendo o foco no campo
document.addEventListener('input', e => {
  const k = e.target.dataset?.filtro;
  if (!k) return;
  const [obj, campo] = k.split('.');
  st[obj][campo] = e.target.value;
  if (obj === 'fd') renderTabelaDespesas(); else renderTabelaEntradas();
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'arqBackup' && t.files[0]) lerArquivoBackup(t.files[0]);
  if (t.id === 'mesFech') { const n = $('#nomeArqFech'); if (n) n.textContent = nomeArquivoMes(t.value || st.mes) + '.xlsx'; }
  if (t.dataset?.pref) { await db.definirConfig(t.dataset.pref, t.checked); st.cfg[t.dataset.pref] = t.checked; toast('Preferência salva.'); }
});
document.addEventListener('submit', async e => {
  const f = e.target;
  if (f.id === 'formPin2') {
    e.preventDefault();
    if (f.pin.value !== f.pin2.value) return mostrarErro(f, new sv.ErroValidacao('Os PINs não conferem.'));
    try { await sv.definirPin(f.pin.value); await carregarCfg(); toast('PIN ativado.'); render(); } catch (er) { mostrarErro(f, er); }
  }
  if (f.id === 'formRemPin') {
    e.preventDefault();
    if (!(await sv.verificarPin(f.pin.value))) return mostrarErro(f, new sv.ErroValidacao('PIN incorreto.'));
    await sv.removerPin(); await carregarCfg(); toast('PIN removido.'); render();
  }
});

/* ================================================================ PIN / BLOQUEIO */

let tentativas = 0, bloqueadoAte = 0, saiuEm = 0;
function bloquear() {
  document.body.classList.add('travado');
  $('#bloqueio').hidden = false;
  $('#pinErro').textContent = '';
  if (folha.open) folha.close();
  setTimeout(() => $('#campoPin').focus(), 50);
}
function aguardarDesbloqueio() {
  return new Promise(res => {
    bloquear();
    $('#formPin').onsubmit = async e => {
      e.preventDefault();
      if (Date.now() < bloqueadoAte) { $('#pinErro').textContent = `Muitas tentativas. Aguarde ${Math.ceil((bloqueadoAte - Date.now()) / 1000)} s.`; return; }
      const ok = await sv.verificarPin($('#campoPin').value);
      $('#campoPin').value = '';
      if (!ok) {
        tentativas++;
        if (tentativas >= 5) { bloqueadoAte = Date.now() + 30000; tentativas = 0; }
        $('#pinErro').textContent = 'PIN incorreto.';
        return;
      }
      tentativas = 0;
      $('#bloqueio').hidden = true; document.body.classList.remove('travado');
      res();
    };
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) saiuEm = Date.now();
  else if (st.cfg.pin && saiuEm && Date.now() - saiuEm > 60000 && $('#bloqueio').hidden) aguardarDesbloqueio();
});

/* ================================================================ INICIALIZAÇÃO */

async function carregarCfg() {
  const todos = await db.todos('configuracoes');
  st.cfg = Object.fromEntries(todos.map(c => [c.chave, c.valor]));
}

function registrarSW() {
  if (!('serviceWorker' in navigator)) return;
  let recarregando = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!recarregando) { recarregando = true; location.reload(); } });
  navigator.serviceWorker.register('service-worker.js').then(reg => {
    st.swReg = reg;
    if (reg.waiting && navigator.serviceWorker.controller) renderFaixas();
    reg.addEventListener('updatefound', () => {
      const novo = reg.installing;
      novo?.addEventListener('statechange', () => { if (novo.state === 'installed' && navigator.serviceWorker.controller) renderFaixas(); });
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(e => console.warn('Service worker não registrado:', e.message));
}

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); st.instalar = e; renderFaixas(); });
window.addEventListener('appinstalled', () => { st.instalar = null; toast('App instalado.'); renderFaixas(); });
window.addEventListener('online', renderFaixas);
window.addEventListener('offline', renderFaixas);
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (VIEWS[v] && v !== st.view) irPara(v); });

const hookView = { backup: infoArmazenamento };

async function iniciar() {
  try {
    await db.abrir();
    await carregarCfg();
  } catch (e) {
    $('#conteudo').innerHTML = `<div class="aviso perigo">${ic('alerta')}<div><b>Não foi possível abrir o banco de dados.</b><br>${esc(e.message)}<br>Verifique se o navegador não está em modo anônimo e se há espaço livre.</div></div>`;
    return;
  }
  if (st.cfg.pin) await aguardarDesbloqueio();
  const v = location.hash.slice(1);
  if (VIEWS[v]) st.view = v;
  await recarregar();
  if (v === 'voz') { history.replaceState(null, '', '#inicio'); abrirVoz(); } // atalho do ícone
  registrarSW();
  navigator.storage?.persisted?.().then(p => { if (!p) navigator.storage.persist?.(); }).catch(() => {});
  // Retenção: verifica ao abrir o app e SEMPRE pergunta antes de excluir (nunca em segundo plano).
  setTimeout(() => fluxoRetencao(true).catch(console.error), 600);
}

// executa ganchos específicos depois de renderizar algumas telas
window.__mcg = { st, db, sv, VERSAO }; // apoio a testes e diagnóstico local (não envia nada)
const obs = new MutationObserver(() => { hookView[st.view]?.(); });
obs.observe($('#conteudo'), { childList: true });

iniciar();
