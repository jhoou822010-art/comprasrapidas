// Regras financeiras puras: faturas, parcelas, totais do mês e retenção de 90 dias.
// Não acessam o banco nem a tela: recebem os dados e devolvem resultados (testáveis no Node).
import { addMeses, dataNoMes, mesDe, centavos, reais, soma, addDias, hojeISO } from './fmt.js';

export const DIAS_RETENCAO = 90;

/* ---------------------------------------------------------------- faturas */

/**
 * Competência (mês de vencimento, "AAAA-MM") da fatura em que cai uma compra feita em `dataISO`.
 * Compras feitas no dia do fechamento ou depois entram na fatura seguinte.
 */
export function competenciaFatura(dataISO, diaFech, diaVenc) {
  const mes = mesDe(dataISO);
  const dia = Number(dataISO.slice(8, 10));
  const fechEsteMes = Number(dataNoMes(mes, diaFech).slice(8, 10));
  const mesFechamento = dia < fechEsteMes ? mes : addMeses(mes, 1);
  // vencimento depois do fechamento no mesmo mês (ex.: fecha 3, vence 10) ou no mês seguinte (fecha 25, vence 5)
  return Number(diaVenc) > Number(diaFech) ? mesFechamento : addMeses(mesFechamento, 1);
}
/** Data de fechamento da fatura da competência `comp`. */
export const fechamentoFatura = (comp, diaFech, diaVenc) =>
  dataNoMes(Number(diaVenc) > Number(diaFech) ? comp : addMeses(comp, -1), Number(diaFech));
/** Data de vencimento da fatura da competência `comp`. */
export const vencimentoFatura = (comp, diaVenc) => dataNoMes(comp, Number(diaVenc));

/** Divide um total em n parcelas, em centavos; a diferença de arredondamento fica na 1ª parcela. */
export function dividirValor(total, n) {
  n = Math.max(1, Math.floor(n) || 1);
  const c = centavos(total), base = Math.floor(c / n);
  return Array.from({ length: n }, (_, i) => reais(i === 0 ? c - base * (n - 1) : base));
}

/** Gera as parcelas de uma compra no crédito (1 parcela quando à vista). */
export function gerarParcelas(despesa, cartao) {
  const n = Math.max(1, Number(despesa.parcelas) || 1);
  const valores = dividirValor(despesa.valor, n);
  const comp0 = competenciaFatura(despesa.data, cartao.diaFechamento, cartao.diaVencimento);
  return valores.map((valor, i) => {
    const competencia = addMeses(comp0, i);
    return { numero: i + 1, total: n, valor, competencia, vencimento: vencimentoFatura(competencia, cartao.diaVencimento) };
  });
}

/** Situação de uma fatura: aberta (antes do fechamento), fechada (aguardando pagamento) ou paga. */
export function statusFatura({ total, pago, fechamento }, hoje = hojeISO()) {
  if (total > 0 && centavos(pago) >= centavos(total)) return 'paga';
  if (hoje < fechamento) return 'aberta';
  return total > 0 ? 'fechada' : 'paga';
}

/** Lista as faturas de um cartão de crédito, agrupando as parcelas por competência. */
export function faturasDoCartao(cartao, parcelas, pagamentos, hoje = hojeISO()) {
  const mapa = new Map();
  const pegar = comp => {
    if (!mapa.has(comp)) mapa.set(comp, { cartaoId: cartao.id, competencia: comp, parcelas: [], pagamentos: [] });
    return mapa.get(comp);
  };
  for (const p of parcelas) if (p.cartaoId === cartao.id) pegar(p.competencia).parcelas.push(p);
  for (const g of pagamentos) if (g.tipo === 'fatura' && g.cartaoId === cartao.id) pegar(g.competencia).pagamentos.push(g);
  // a fatura do ciclo atual aparece mesmo vazia
  pegar(competenciaFatura(hoje, cartao.diaFechamento, cartao.diaVencimento));
  return [...mapa.values()].map(f => {
    f.total = soma(f.parcelas);
    f.pago = soma(f.pagamentos);
    f.restante = reais(Math.max(0, centavos(f.total) - centavos(f.pago)));
    f.fechamento = fechamentoFatura(f.competencia, cartao.diaFechamento, cartao.diaVencimento);
    f.vencimento = vencimentoFatura(f.competencia, cartao.diaVencimento);
    f.status = statusFatura(f, hoje);
    return f;
  }).sort((a, b) => a.competencia.localeCompare(b.competencia));
}

/** Limite usado = saldo devedor de todas as faturas, inclusive parcelas futuras (descontando pagamentos parciais). */
export function usoDoCartao(cartao, parcelas, pagamentos = []) {
  const usado = soma(faturasDoCartao(cartao, parcelas, pagamentos), 'restante');
  const limite = Number(cartao.limite) || 0;
  return { limite, usado, disponivel: reais(centavos(limite) - centavos(usado)) };
}

/** Faturas a pagar até o ciclo atual (exclui parcelas de meses futuros). */
export function faturasEmAberto(cartoes, parcelas, pagamentos, hoje = hojeISO()) {
  const lista = [];
  for (const c of cartoes.filter(c => c.tipo === 'credito')) {
    const atual = competenciaFatura(hoje, c.diaFechamento, c.diaVencimento);
    for (const f of faturasDoCartao(c, parcelas, pagamentos, hoje))
      if (f.competencia <= atual && f.restante > 0) lista.push({ ...f, cartao: c });
  }
  return lista;
}

/* ---------------------------------------------------------------- totais do mês */

export function resumoDoMes(d, mes, hoje = hojeISO()) {
  const despesas = d.despesas.filter(x => x.mes === mes);
  const entradas = d.entradas.filter(x => x.mes === mes);
  const pagMes = d.pagamentos.filter(x => x.mes === mes);
  const pagContas = pagMes.filter(x => x.tipo === 'conta');
  const pagFaturas = pagMes.filter(x => x.tipo === 'fatura');
  const porForma = {}, porCategoria = {}, porCartao = {};
  const add = (obj, k, v) => { obj[k] = reais(centavos(obj[k] || 0) + centavos(v)); };
  for (const x of despesas) {
    add(porForma, x.formaPagamento || 'outro', x.valor);
    add(porCategoria, x.categoria || 'Outros', x.valor);
    if (x.cartaoId) add(porCartao, x.cartaoId, x.valor);
  }
  for (const x of pagContas) add(porCategoria, x.categoria || 'Contas da casa', x.valor);
  const totalDespesas = soma(despesas), totalEntradas = soma(entradas), totalContas = soma(pagContas);
  const fimMes = dataNoMes(mes, 31);
  const contasPendentes = d.contas.filter(c => c.status !== 'paga' && c.vencimento <= fimMes)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  return {
    mes, despesas, entradas, pagContas, pagFaturas,
    totalDespesas, totalEntradas, totalContas,
    totalFaturasPagas: soma(pagFaturas),
    saldo: reais(centavos(totalEntradas) - centavos(totalDespesas) - centavos(totalContas)),
    porForma, porCategoria, porCartao,
    contasPendentes, totalContasPendentes: soma(contasPendentes),
    contasVencidas: contasPendentes.filter(c => c.vencimento < hoje),
  };
}

/** Totais por mês para o comparativo: dados atuais + resumos guardados nos fechamentos. */
export function historicoMensal(d, ultimos = 6, mesRef) {
  const meses = Array.from({ length: ultimos }, (_, i) => addMeses(mesRef, i - ultimos + 1));
  return meses.map(mes => {
    const r = resumoDoMes(d, mes);
    const temDados = r.despesas.length || r.entradas.length || r.pagContas.length;
    if (!temDados) {
      // dados já excluídos pela retenção: usa o resumo guardado no fechamento confirmado
      const f = [...d.fechamentos].filter(f => f.mes === mes && f.resumo).sort((a, b) => b.dataExportacao.localeCompare(a.dataExportacao))[0];
      if (f) return { mes, despesas: reais(centavos(f.resumo.totalDespesas) + centavos(f.resumo.totalContas || 0)), entradas: f.resumo.totalEntradas, fonte: 'fechamento' };
    }
    return { mes, despesas: reais(centavos(r.totalDespesas) + centavos(r.totalContas)), entradas: r.totalEntradas, fonte: temDados ? 'dados' : 'vazio' };
  });
}

/* ---------------------------------------------------------------- retenção de 90 dias */

/**
 * Identifica o que pode ser excluído com segurança. NUNCA exclui nada: só devolve a lista
 * para o app mostrar ao usuário e pedir confirmação explícita.
 *
 * Um registro só é elegível quando:
 *  - tem 90 dias ou mais (pela data do lançamento / do pagamento);
 *  - o mês dele tem fechamento exportado E confirmado pelo usuário como salvo,
 *    exportado depois da última alteração do registro;
 *  - não tem obrigação pendente (conta pendente, parcela/fatura não paga).
 * Bancos, cartões, configurações e fechamentos nunca entram na lista.
 */
export function avaliarRetencao(d, hoje = hojeISO(), dias = DIAS_RETENCAO) {
  const limite = addDias(hoje, -dias); // registros com data <= limite têm 90 dias ou mais
  const antigo = data => !!data && data.slice(0, 10) <= limite;
  const confirmados = d.fechamentos.filter(f => f.confirmado);
  const fechado = (mes, alteradoEm) => confirmados.some(f => f.mes === mes && (!alteradoEm || f.dataExportacao >= alteradoEm));
  const ex = { despesas: new Set(), entradas: new Set(), contas: new Set(), pagamentos: new Set(), comprasParceladas: new Set(), parcelas: new Set() };
  const protegidos = { contasPendentes: 0, parcelasPendentes: 0, comprasComPendencia: 0, faturasAbertas: 0 };
  const aguardando = {}; // mês -> quantidade de registros antigos sem fechamento confirmado
  const espera = mes => { aguardando[mes] = (aguardando[mes] || 0) + 1; };
  const parcelasPorDespesa = new Map();
  for (const p of d.parcelas) {
    if (!parcelasPorDespesa.has(p.despesaId)) parcelasPorDespesa.set(p.despesaId, []);
    parcelasPorDespesa.get(p.despesaId).push(p);
  }

  for (const x of d.despesas) {
    if (!antigo(x.data)) continue;
    const ps = parcelasPorDespesa.get(x.id) || [];
    if (ps.some(p => p.status !== 'paga')) { protegidos.comprasComPendencia++; continue; }
    if (!fechado(x.mes, x.atualizadoEm)) { espera(x.mes); continue; }
    ex.despesas.add(x.id);
    ps.forEach(p => ex.parcelas.add(p.id));
    d.comprasParceladas.filter(c => c.despesaId === x.id).forEach(c => ex.comprasParceladas.add(c.id));
  }
  for (const p of d.parcelas) if (p.status !== 'paga') protegidos.parcelasPendentes++;

  for (const x of d.entradas) {
    if (!antigo(x.data)) continue;
    if (!fechado(x.mes, x.atualizadoEm)) { espera(x.mes); continue; }
    ex.entradas.add(x.id);
  }

  for (const c of d.contas) {
    if (c.status !== 'paga') { protegidos.contasPendentes++; continue; }
    if (!antigo(c.dataPagamento)) continue;
    const mes = mesDe(c.dataPagamento);
    if (!fechado(mes, c.atualizadoEm)) { espera(mes); continue; }
    ex.contas.add(c.id);
    d.pagamentos.filter(g => g.tipo === 'conta' && g.contaId === c.id).forEach(g => ex.pagamentos.add(g.id));
  }

  for (const g of d.pagamentos) {
    if (ex.pagamentos.has(g.id) || !antigo(g.data)) continue;
    if (g.tipo === 'conta' && d.contas.some(c => c.id === g.contaId)) continue; // segue a conta
    if (g.tipo === 'fatura') {
      // só sai quando nenhuma parcela daquela fatura continuar guardada
      const resta = d.parcelas.some(p => p.cartaoId === g.cartaoId && p.competencia === g.competencia && !ex.parcelas.has(p.id));
      if (resta) { protegidos.faturasAbertas++; continue; }
    }
    if (!fechado(g.mes, g.atualizadoEm)) { espera(g.mes); continue; }
    ex.pagamentos.add(g.id);
  }

  const excluir = Object.fromEntries(Object.entries(ex).map(([k, s]) => [k, [...s]]));
  const total = Object.values(excluir).reduce((n, l) => n + l.length, 0);
  // meses envolvidos (para registrar a exclusão no histórico dos fechamentos)
  const porMes = {};
  const conta = mes => { porMes[mes] = (porMes[mes] || 0) + 1; };
  for (const id of excluir.despesas) conta(d.despesas.find(x => x.id === id).mes);
  for (const id of excluir.entradas) conta(d.entradas.find(x => x.id === id).mes);
  for (const id of excluir.pagamentos) conta(d.pagamentos.find(x => x.id === id).mes);
  for (const id of excluir.contas) conta(mesDe(d.contas.find(x => x.id === id).dataPagamento));
  return { limite, excluir, total, protegidos, aguardando, porMes, meses: Object.keys(porMes).sort() };
}
