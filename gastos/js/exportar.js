// Monta o fechamento mensal: planilha Excel (7 abas), CSV e nomes de arquivo.
import { criarXlsx } from './xlsx.js';
import { MESES, dataBR, nomeMes, FORMAS, FORMAS_RECEB, soma, centavos, reais, dataHoraBR } from './fmt.js';
import { resumoDoMes, faturasDoCartao, usoDoCartao, faturasEmAberto } from './regras.js';

/** "2026-12" -> "Gastos_Dezembro_2026" */
export const nomeArquivoMes = mes => { const [a, m] = mes.split('-').map(Number); return `Gastos_${MESES[m - 1]}_${a}`; };

const M = v => ({ v: Number(v) || 0, e: 'moeda' });
const MN = v => ({ v: Number(v) || 0, e: 'moedaNegrito' });
const C = t => ({ v: t, e: 'cab' });
const B = t => ({ v: t, e: 'negrito' });
const T = t => ({ v: t, e: 'titulo' });
const S = t => ({ v: t, e: 'sub' });

function nomes(d) {
  const banco = id => d.bancos.find(b => b.id === id)?.nome || '';
  const cartao = id => d.cartoes.find(c => c.id === id)?.nome || '';
  return { banco, cartao };
}

/** Registros que entram no fechamento do mês (usados também para contar). */
export function registrosDoMes(d, mes) {
  return {
    despesas: d.despesas.filter(x => x.mes === mes).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)),
    entradas: d.entradas.filter(x => x.mes === mes).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)),
    pagamentos: d.pagamentos.filter(x => x.mes === mes).sort((a, b) => a.data.localeCompare(b.data)),
  };
}

export function montarPlanilhaMes(d, mes, hoje) {
  const { banco, cartao } = nomes(d);
  const r = resumoDoMes(d, mes, hoje);
  const reg = registrosDoMes(d, mes);
  const credito = d.cartoes.filter(c => c.tipo === 'credito');
  const faturasPend = faturasEmAberto(d.cartoes, d.parcelas, d.pagamentos, hoje);

  // 1. RESUMO
  const resumo = [
    [T(`Fechamento mensal — ${nomeMes(mes)}`)],
    [`Gerado em ${dataHoraBR(new Date().toISOString())} pelo Meu Controle de Gastos`],
    [],
    [C('Indicador'), C('Valor')],
    ['Total de entradas', M(r.totalEntradas)],
    ['Total de despesas (lançamentos)', M(r.totalDespesas)],
    ['Total de pagamentos de contas', M(r.totalContas)],
    [B('Saldo do período'), MN(r.saldo)],
    ['Pagamentos de faturas (não somam como despesa)', M(r.totalFaturasPagas)],
    ['Despesas pendentes (contas a pagar)', M(r.totalContasPendentes)],
    ['Faturas pendentes', M(soma(faturasPend, 'restante'))],
    [],
    [S('Gastos por forma de pagamento')],
    [C('Forma'), C('Valor')],
    ...Object.entries(FORMAS).map(([k, n]) => [n, M(r.porForma[k] || 0)]),
    [],
    [S('Gastos por cartão')],
    [C('Cartão'), C('Valor')],
    ...(Object.keys(r.porCartao).length ? Object.entries(r.porCartao).map(([id, v]) => [cartao(id) || '(cartão removido)', M(v)]) : [['Nenhum gasto em cartão', '']]),
    [],
    [S('Gastos por categoria')],
    [C('Categoria'), C('Valor')],
    ...Object.entries(r.porCategoria).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, M(v)]),
    [],
    [S('Contas pendentes')],
    [C('Conta'), C('Valor'), C('Vencimento')],
    ...(r.contasPendentes.length ? r.contasPendentes.map(c => [c.descricao, M(c.valor), dataBR(c.vencimento)]) : [['Nenhuma conta pendente']]),
    [],
    [S('Faturas pendentes')],
    [C('Cartão'), C('A pagar'), C('Vencimento'), C('Situação')],
    ...(faturasPend.length ? faturasPend.map(f => [f.cartao.nome, M(f.restante), dataBR(f.vencimento), f.status]) : [['Nenhuma fatura pendente']]),
  ];

  // 2. DESPESAS
  const despesas = [
    ['ID', 'Data', 'Horário', 'Descrição', 'Estabelecimento', 'Categoria', 'Valor', 'Banco', 'Cartão', 'Forma de pagamento', 'Parcelas', 'Observações'].map(C),
    ...reg.despesas.map(x => [x.seq, dataBR(x.data), x.hora, x.descricao, x.estabelecimento, x.categoria, M(x.valor), banco(x.bancoId), cartao(x.cartaoId), FORMAS[x.formaPagamento] || '', x.parcelas || 1, x.observacoes]),
    [],
    ['', '', '', '', '', B('Total'), MN(r.totalDespesas)],
  ];

  // 3. ENTRADAS
  const entradas = [
    ['ID', 'Data', 'Hora', 'Descrição', 'Tipo', 'Origem', 'Valor', 'Forma de recebimento', 'Banco', 'Observação'].map(C),
    ...reg.entradas.map(x => [x.seq, dataBR(x.data), x.hora, x.descricao, x.tipo, x.origem, M(x.valor), FORMAS_RECEB[x.formaRecebimento] || '', banco(x.bancoId), x.observacoes]),
    [],
    ['', '', '', '', '', B('Total'), MN(r.totalEntradas)],
  ];

  // 4. PAGAMENTOS (contas pagas e faturas pagas no mês) + contas pendentes
  const pagamentos = [
    ['ID', 'Data', 'Tipo', 'Descrição', 'Categoria', 'Valor', 'Forma', 'Banco', 'Cartão / Fatura'].map(C),
    ...reg.pagamentos.map(g => [g.seq, dataBR(g.data), g.tipo === 'fatura' ? 'Fatura de cartão' : 'Conta', g.descricao, g.categoria || '', M(g.valor), FORMAS[g.formaPagamento] || '', banco(g.bancoId),
      g.tipo === 'fatura' ? `${cartao(g.cartaoId)} — fatura ${g.competencia.slice(5)}/${g.competencia.slice(0, 4)}` : '']),
    [],
    ['', '', '', '', B('Contas pagas'), MN(r.totalContas)],
    ['', '', '', '', B('Faturas pagas'), MN(r.totalFaturasPagas)],
    [],
    [S('Contas pendentes (até o fim do mês)')],
    ['Descrição', 'Categoria', 'Valor', 'Vencimento', 'Situação'].map(C),
    ...r.contasPendentes.map(c => [c.descricao, c.categoria, M(c.valor), dataBR(c.vencimento), c.vencimento < hoje ? 'Vencida' : 'Pendente']),
  ];

  // 5. CARTÕES
  const cartoes = [
    ['Banco', 'Cartão', 'Bandeira', 'Tipo', 'Limite', 'Utilizado', 'Disponível', 'Fechamento (dia)', 'Vencimento (dia)', 'Gastos no mês', `Fatura ${mes.slice(5)}/${mes.slice(0, 4)}`, 'Pago', 'Situação'].map(C),
    ...d.cartoes.map(c => {
      const gasto = r.porCartao[c.id] || 0;
      if (c.tipo !== 'credito') return [banco(c.bancoId), c.nome, c.bandeira, 'Débito', '', '', '', '', '', M(gasto)];
      const u = usoDoCartao(c, d.parcelas, d.pagamentos);
      const f = faturasDoCartao(c, d.parcelas, d.pagamentos, hoje).find(x => x.competencia === mes);
      return [banco(c.bancoId), c.nome, c.bandeira, 'Crédito', M(u.limite), M(u.usado), M(u.disponivel), c.diaFechamento, c.diaVencimento, M(gasto),
        M(f ? f.total : 0), M(f ? f.pago : 0), f ? f.status : '—'];
    }),
  ];
  if (credito.length) {
    cartoes.push([], [S('Faturas por cartão')], ['Cartão', 'Competência', 'Fechamento', 'Vencimento', 'Total', 'Pago', 'Restante', 'Situação'].map(C));
    for (const c of credito) for (const f of faturasDoCartao(c, d.parcelas, d.pagamentos, hoje).filter(f => f.total > 0 || f.pago > 0))
      cartoes.push([c.nome, `${f.competencia.slice(5)}/${f.competencia.slice(0, 4)}`, dataBR(f.fechamento), dataBR(f.vencimento), M(f.total), M(f.pago), M(f.restante), f.status]);
  }

  // 6. PARCELAMENTOS (compras parceladas ativas ou com parcela no mês)
  const parc = [['Compra', 'Data da compra', 'Cartão', 'Valor total', 'Nº de parcelas', 'Valor da parcela', 'Parcela deste mês', 'Pagas', 'Faltam', 'Saldo restante'].map(C)];
  for (const cp of [...d.comprasParceladas].sort((a, b) => a.data.localeCompare(b.data))) {
    const ps = d.parcelas.filter(p => p.compraId === cp.id).sort((a, b) => a.numero - b.numero);
    const doMes = ps.find(p => p.competencia === mes);
    const pend = ps.filter(p => p.status !== 'paga');
    if (!doMes && !pend.length && cp.mes !== mes) continue;
    const desp = d.despesas.find(x => x.id === cp.despesaId);
    parc.push([desp?.descricao || cp.descricao || '', dataBR(cp.data), cartao(cp.cartaoId), M(cp.valorTotal), cp.numParcelas, M(cp.valorParcela),
      doMes ? `${doMes.numero}/${doMes.total}` : '—', ps.length - pend.length, pend.length, M(soma(pend))]);
  }
  if (parc.length === 1) parc.push(['Nenhuma compra parcelada ativa']);
  parc.push([], [S('Parcelas com vencimento neste mês')], ['Compra', 'Cartão', 'Parcela', 'Valor', 'Vencimento', 'Situação'].map(C));
  for (const p of d.parcelas.filter(p => p.competencia === mes && p.total > 1)) {
    const desp = d.despesas.find(x => x.id === p.despesaId);
    parc.push([desp?.descricao || '', cartao(p.cartaoId), `${p.numero}/${p.total}`, M(p.valor), dataBR(p.vencimento), p.status === 'paga' ? 'Paga' : 'Pendente']);
  }

  // 7. CATEGORIAS
  const totalCat = Object.values(r.porCategoria).reduce((n, v) => n + centavos(v), 0);
  const categorias = [
    ['Categoria', 'Valor', '% do total', 'Lançamentos'].map(C),
    ...Object.entries(r.porCategoria).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, M(v), totalCat ? `${((centavos(v) / totalCat) * 100).toFixed(1).replace('.', ',')}%` : '0%',
      r.despesas.filter(x => (x.categoria || 'Outros') === k).length + r.pagContas.filter(x => (x.categoria || 'Contas da casa') === k).length]),
    [],
    [B('Total'), MN(reais(totalCat))],
  ];

  const quantidade = reg.despesas.length + reg.entradas.length + reg.pagamentos.length;
  const bytes = criarXlsx([
    { nome: 'RESUMO', linhas: resumo, larguras: [44, 18, 14, 12], congelar: 0 },
    { nome: 'DESPESAS', linhas: despesas, larguras: [6, 12, 8, 28, 22, 18, 14, 16, 18, 16, 9, 30], congelar: 1 },
    { nome: 'ENTRADAS', linhas: entradas, larguras: [6, 12, 8, 28, 22, 22, 14, 18, 16, 30], congelar: 1 },
    { nome: 'PAGAMENTOS', linhas: pagamentos, larguras: [6, 12, 16, 28, 18, 14, 14, 16, 30], congelar: 1 },
    { nome: 'CARTÕES', linhas: cartoes, larguras: [16, 20, 12, 10, 14, 14, 14, 12, 12, 14, 14, 14, 10], congelar: 1 },
    { nome: 'PARCELAMENTOS', linhas: parc, larguras: [28, 14, 18, 14, 10, 14, 20, 8, 8, 14], congelar: 1 },
    { nome: 'CATEGORIAS', linhas: categorias, larguras: [24, 14, 12, 12], congelar: 1 },
  ], { titulo: `Gastos ${nomeMes(mes)}` });
  return {
    bytes, quantidade, nomeArquivo: nomeArquivoMes(mes) + '.xlsx',
    resumo: { totalEntradas: r.totalEntradas, totalDespesas: r.totalDespesas, totalContas: r.totalContas, saldo: r.saldo, porCategoria: r.porCategoria },
  };
}

/** CSV (separador ";" e vírgula decimal, como o Excel em português espera). */
export function montarCsvMes(d, mes) {
  const { banco, cartao } = nomes(d);
  const reg = registrosDoMes(d, mes);
  const q = v => { const s = String(v ?? ''); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const n = v => (Number(v) || 0).toFixed(2).replace('.', ',');
  const linhas = [['Tipo', 'ID', 'Data', 'Hora', 'Descrição', 'Estabelecimento/Origem', 'Categoria', 'Valor', 'Banco', 'Cartão', 'Forma', 'Parcelas', 'Observações']];
  for (const x of reg.despesas) linhas.push(['Despesa', x.seq, dataBR(x.data), x.hora, x.descricao, x.estabelecimento, x.categoria, n(x.valor), banco(x.bancoId), cartao(x.cartaoId), FORMAS[x.formaPagamento] || '', x.parcelas || 1, x.observacoes]);
  for (const x of reg.entradas) linhas.push(['Entrada', x.seq, dataBR(x.data), x.hora, x.descricao, x.origem, x.tipo, n(x.valor), banco(x.bancoId), '', FORMAS_RECEB[x.formaRecebimento] || '', '', x.observacoes]);
  for (const g of reg.pagamentos) linhas.push([g.tipo === 'fatura' ? 'Pagamento de fatura' : 'Pagamento de conta', g.seq, dataBR(g.data), '', g.descricao, '', g.categoria || '', n(g.valor), banco(g.bancoId), cartao(g.cartaoId), FORMAS[g.formaPagamento] || '', '', '']);
  return { texto: '﻿' + linhas.map(l => l.map(q).join(';')).join('\r\n'), nomeArquivo: nomeArquivoMes(mes) + '.csv', quantidade: linhas.length - 1 };
}
