// Operações de gravação com regras de negócio. Cada operação roda em UMA transação (tudo ou nada).
import { transacao, definirConfig, config } from './db.js';
import { gerarParcelas, faturasDoCartao } from './regras.js';
import { arred, centavos, soma, mesDe, hojeISO } from './fmt.js';

export class ErroValidacao extends Error {}
const exigir = (cond, msg) => { if (!cond) throw new ErroValidacao(msg); };

/** Recalcula a situação das parcelas de uma fatura: pagas quando o total pago cobre o total. */
async function recalcularFatura(t, cartaoId, competencia) {
  const parcelas = await t.porIndice('parcelas', 'cartaoCompetencia', [cartaoId, competencia]);
  const pags = (await t.porIndice('pagamentos', 'cartaoId', cartaoId)).filter(g => g.tipo === 'fatura' && g.competencia === competencia);
  const quitada = parcelas.length > 0 && centavos(soma(pags)) >= centavos(soma(parcelas));
  const compras = new Set();
  for (const p of parcelas) {
    const status = quitada ? 'paga' : 'pendente';
    if (p.status !== status) await t.put('parcelas', { ...p, status }, { manterDatas: true });
    if (p.compraId) compras.add(p.compraId);
  }
  for (const id of compras) {
    const cp = await t.get('comprasParceladas', id);
    if (!cp) continue;
    const todas = await t.porIndice('parcelas', 'compraId', id);
    const status = todas.every(p => p.status === 'paga') ? 'quitada' : 'ativa';
    if (cp.status !== status) await t.put('comprasParceladas', { ...cp, status }, { manterDatas: true });
  }
}

/* ------------------------------------------------------------ despesas */

export function validarDespesa(x, cartoes) {
  exigir(Number(x.valor) > 0, 'Informe um valor maior que zero.');
  exigir(/^\d{4}-\d{2}-\d{2}$/.test(x.data || ''), 'Informe a data.');
  exigir(x.formaPagamento, 'Escolha a forma de pagamento.');
  if (x.formaPagamento === 'credito') {
    const c = cartoes.find(c => c.id === x.cartaoId);
    exigir(c, 'Escolha o cartão de crédito usado.');
    exigir(c.tipo === 'credito', 'O cartão escolhido não é de crédito.');
    exigir(Number(x.parcelas) >= 1 && Number(x.parcelas) <= 48, 'Parcelas: de 1 a 48.');
  }
}

/** Cria/edita uma despesa. No crédito, gera as parcelas e a compra parcelada (sem duplicar o valor). */
export async function salvarDespesa(entrada, cartoes) {
  const x = { ...entrada, valor: arred(entrada.valor), parcelas: entrada.formaPagamento === 'credito' ? Math.max(1, Number(entrada.parcelas) || 1) : 1 };
  if (x.formaPagamento !== 'credito' && x.formaPagamento !== 'debito') x.cartaoId = x.cartaoId && cartoes.find(c => c.id === x.cartaoId) ? x.cartaoId : '';
  validarDespesa(x, cartoes);
  const cartao = cartoes.find(c => c.id === x.cartaoId);
  if (cartao && !x.bancoId) x.bancoId = cartao.bancoId;
  return transacao(['despesas', 'parcelas', 'comprasParceladas', 'pagamentos'], 'readwrite', async t => {
    const afetadas = new Set();
    if (x.id) {
      // edição: remove parcelas/compra antigas e gera de novo com os dados atuais
      for (const p of await t.porIndice('parcelas', 'despesaId', x.id)) { afetadas.add(p.cartaoId + '|' + p.competencia); await t.del('parcelas', p.id); }
      for (const c of await t.porIndice('comprasParceladas', 'despesaId', x.id)) await t.del('comprasParceladas', c.id);
    }
    const desp = await t.put('despesas', x);
    if (x.formaPagamento === 'credito') {
      const lista = gerarParcelas(desp, cartao);
      let compraId = '';
      if (lista.length > 1) {
        const cp = await t.put('comprasParceladas', {
          despesaId: desp.id, cartaoId: cartao.id, descricao: desp.descricao, valorTotal: desp.valor, numParcelas: lista.length,
          valorParcela: lista[lista.length - 1].valor, data: desp.data, status: 'ativa',
        });
        compraId = cp.id;
      }
      for (const p of lista) {
        await t.put('parcelas', { ...p, despesaId: desp.id, compraId, cartaoId: cartao.id, status: 'pendente' });
        afetadas.add(cartao.id + '|' + p.competencia);
      }
    }
    for (const k of afetadas) { const [c, comp] = k.split('|'); await recalcularFatura(t, c, comp); }
    return desp;
  });
}

export async function excluirDespesa(id) {
  return transacao(['despesas', 'parcelas', 'comprasParceladas', 'pagamentos'], 'readwrite', async t => {
    const afetadas = new Set();
    for (const p of await t.porIndice('parcelas', 'despesaId', id)) { afetadas.add(p.cartaoId + '|' + p.competencia); await t.del('parcelas', p.id); }
    for (const c of await t.porIndice('comprasParceladas', 'despesaId', id)) await t.del('comprasParceladas', c.id);
    await t.del('despesas', id);
    for (const k of afetadas) { const [c, comp] = k.split('|'); await recalcularFatura(t, c, comp); }
  });
}

/* ------------------------------------------------------------ entradas */

export async function salvarEntrada(e) {
  const x = { ...e, valor: arred(e.valor) };
  exigir(x.valor > 0, 'Informe um valor maior que zero.');
  exigir(/^\d{4}-\d{2}-\d{2}$/.test(x.data || ''), 'Informe a data.');
  exigir(String(x.descricao || '').trim(), 'Informe a descrição.');
  return transacao(['entradas'], 'readwrite', t => t.put('entradas', x));
}
export const excluirEntrada = id => transacao(['entradas'], 'readwrite', t => t.del('entradas', id));

/* ------------------------------------------------------------ bancos e cartões */

export async function salvarBanco(b) {
  exigir(String(b.nome || '').trim(), 'Informe o nome do banco.');
  return transacao(['bancos'], 'readwrite', t => t.put('bancos', { ...b, nome: b.nome.trim() }));
}
export async function salvarCartao(c) {
  exigir(String(c.nome || '').trim(), 'Informe o nome do cartão.');
  exigir(c.bancoId, 'Escolha o banco do cartão.');
  exigir(c.tipo === 'credito' || c.tipo === 'debito', 'Escolha o tipo do cartão.');
  const x = { ...c, nome: c.nome.trim() };
  if (x.tipo === 'credito') {
    x.limite = arred(x.limite);
    exigir(x.limite >= 0, 'Limite inválido.');
    x.diaFechamento = Number(x.diaFechamento); x.diaVencimento = Number(x.diaVencimento);
    exigir(x.diaFechamento >= 1 && x.diaFechamento <= 31, 'Dia de fechamento: de 1 a 31.');
    exigir(x.diaVencimento >= 1 && x.diaVencimento <= 31, 'Dia de vencimento: de 1 a 31.');
    exigir(x.diaFechamento !== x.diaVencimento, 'O fechamento e o vencimento não podem ser no mesmo dia.');
  } else { x.limite = 0; x.diaFechamento = null; x.diaVencimento = null; }
  // nunca guardar número completo, CVV ou senha
  delete x.numero; delete x.cvv; delete x.senha;
  return transacao(['cartoes', 'parcelas', 'despesas', 'comprasParceladas', 'pagamentos'], 'readwrite', async t => {
    const antigo = x.id ? await t.get('cartoes', x.id) : null;
    const salvo = await t.put('cartoes', x);
    // mudou fechamento/vencimento: recalcula as parcelas pendentes deste cartão
    if (antigo && antigo.tipo === 'credito' && x.tipo === 'credito' && (antigo.diaFechamento !== x.diaFechamento || antigo.diaVencimento !== x.diaVencimento)) {
      const desps = await t.porIndice('despesas', 'cartaoId', x.id);
      const afetadas = new Set();
      for (const d of desps) {
        const ps = await t.porIndice('parcelas', 'despesaId', d.id);
        if (ps.some(p => p.status === 'paga')) continue; // parcelas já quitadas não mudam de fatura
        const novas = gerarParcelas(d, salvo);
        for (const p of ps) {
          const n = novas.find(q => q.numero === p.numero);
          afetadas.add(x.id + '|' + p.competencia);
          if (n) { await t.put('parcelas', { ...p, competencia: n.competencia, vencimento: n.vencimento }); afetadas.add(x.id + '|' + n.competencia); }
        }
      }
      for (const k of afetadas) { const [c, comp] = k.split('|'); await recalcularFatura(t, c, comp); }
    }
    return salvo;
  });
}

export async function excluirBanco(id, d) {
  exigir(!d.cartoes.some(c => c.bancoId === id), 'Este banco tem cartões cadastrados. Exclua os cartões primeiro.');
  exigir(![...d.despesas, ...d.entradas, ...d.pagamentos].some(x => x.bancoId === id), 'Há lançamentos guardados ligados a este banco. Ele poderá ser excluído depois que esses lançamentos forem exportados e removidos pela retenção de 90 dias.');
  return transacao(['bancos'], 'readwrite', t => t.del('bancos', id));
}
export async function excluirCartao(id, d) {
  exigir(!d.parcelas.some(p => p.cartaoId === id && p.status !== 'paga'), 'Este cartão tem parcelas ou faturas pendentes. Quite-as antes de excluir.');
  exigir(![...d.despesas, ...d.pagamentos].some(x => x.cartaoId === id), 'Há lançamentos guardados ligados a este cartão. Ele poderá ser excluído depois que esses lançamentos forem exportados e removidos pela retenção de 90 dias.');
  return transacao(['cartoes'], 'readwrite', t => t.del('cartoes', id));
}

/* ------------------------------------------------------------ faturas */

/**
 * Registra o pagamento de uma fatura. NÃO cria despesa: as compras originais já são as despesas.
 * Apenas marca as parcelas da fatura como pagas (libera limite).
 */
export async function pagarFatura({ cartaoId, competencia, valor, data, bancoId, formaPagamento }, d) {
  const cartao = d.cartoes.find(c => c.id === cartaoId);
  exigir(cartao && cartao.tipo === 'credito', 'Escolha o cartão de crédito.');
  exigir(/^\d{4}-\d{2}$/.test(competencia || ''), 'Escolha a fatura.');
  exigir(arred(valor) > 0, 'Informe o valor pago.');
  exigir(/^\d{4}-\d{2}-\d{2}$/.test(data || ''), 'Informe a data do pagamento.');
  return transacao(['pagamentos', 'parcelas', 'comprasParceladas'], 'readwrite', async t => {
    const g = await t.put('pagamentos', {
      tipo: 'fatura', cartaoId, competencia, valor: arred(valor), data, bancoId: bancoId || cartao.bancoId, formaPagamento: formaPagamento || '',
      descricao: `Fatura ${cartao.nome} ${competencia.slice(5)}/${competencia.slice(0, 4)}`, categoria: '',
    });
    await recalcularFatura(t, cartaoId, competencia);
    return g;
  });
}
export async function excluirPagamento(id) {
  return transacao(['pagamentos', 'parcelas', 'comprasParceladas', 'contas'], 'readwrite', async t => {
    const g = await t.get('pagamentos', id);
    if (!g) return;
    await t.del('pagamentos', id);
    if (g.tipo === 'fatura') await recalcularFatura(t, g.cartaoId, g.competencia);
    if (g.tipo === 'conta' && g.contaId) {
      const c = await t.get('contas', g.contaId);
      if (c) await t.put('contas', { ...c, status: 'pendente', dataPagamento: null, valorPago: null });
    }
  });
}

/* ------------------------------------------------------------ contas */

export async function salvarConta(c) {
  exigir(String(c.descricao || '').trim(), 'Informe a descrição da conta.');
  exigir(arred(c.valor) > 0, 'Informe o valor da conta.');
  exigir(/^\d{4}-\d{2}-\d{2}$/.test(c.vencimento || ''), 'Informe o vencimento.');
  const x = { ...c, valor: arred(c.valor), status: c.status || 'pendente' };
  return transacao(['contas', 'pagamentos'], 'readwrite', async t => {
    const salvo = await t.put('contas', x);
    // conta já paga e editada: mantém o pagamento coerente
    if (salvo.status === 'paga') for (const g of await t.porIndice('pagamentos', 'contaId', salvo.id))
      await t.put('pagamentos', { ...g, descricao: salvo.descricao, categoria: salvo.categoria });
    return salvo;
  });
}

export async function pagarConta({ contaId, valor, dataPagamento, formaPagamento, bancoId }) {
  exigir(arred(valor) > 0, 'Informe o valor pago.');
  exigir(/^\d{4}-\d{2}-\d{2}$/.test(dataPagamento || ''), 'Informe a data do pagamento.');
  return transacao(['contas', 'pagamentos'], 'readwrite', async t => {
    const c = await t.get('contas', contaId);
    exigir(c, 'Conta não encontrada.');
    exigir(c.status !== 'paga', 'Esta conta já está paga.');
    await t.put('contas', { ...c, status: 'paga', dataPagamento, valorPago: arred(valor), formaPagamento: formaPagamento || '', bancoId: bancoId || '' });
    return t.put('pagamentos', { tipo: 'conta', contaId, valor: arred(valor), data: dataPagamento, formaPagamento: formaPagamento || '', bancoId: bancoId || '', descricao: c.descricao, categoria: c.categoria });
  });
}
export async function desfazerPagamentoConta(contaId) {
  return transacao(['contas', 'pagamentos'], 'readwrite', async t => {
    for (const g of await t.porIndice('pagamentos', 'contaId', contaId)) await t.del('pagamentos', g.id);
    const c = await t.get('contas', contaId);
    if (c) await t.put('contas', { ...c, status: 'pendente', dataPagamento: null, valorPago: null });
  });
}
export async function excluirConta(id) {
  return transacao(['contas', 'pagamentos'], 'readwrite', async t => {
    for (const g of await t.porIndice('pagamentos', 'contaId', id)) await t.del('pagamentos', g.id);
    await t.del('contas', id);
  });
}

/* ------------------------------------------------------------ fechamentos e retenção */

export async function registrarFechamento({ mes, nomeArquivo, quantidade, resumo, formato = 'xlsx' }) {
  return transacao(['fechamentos'], 'readwrite', t => t.put('fechamentos', {
    mes, ano: Number(mes.slice(0, 4)), nomeArquivo, quantidadeRegistros: quantidade, resumo, formato,
    dataExportacao: new Date().toISOString(), confirmado: false, confirmadoNum: 0, dataConfirmacao: null,
  }));
}
/** O usuário confirma explicitamente que salvou o arquivo (o clique em exportar não comprova isso). */
export async function confirmarFechamento(id) {
  return transacao(['fechamentos'], 'readwrite', async t => {
    const f = await t.get('fechamentos', id);
    exigir(f, 'Fechamento não encontrado.');
    return t.put('fechamentos', { ...f, confirmado: true, confirmadoNum: 1, dataConfirmacao: new Date().toISOString() }, { manterDatas: true });
  });
}

/** Exclui SOMENTE os ids recebidos (calculados por avaliarRetencao e confirmados pelo usuário). */
export async function executarRetencao(avaliacao) {
  const stores = Object.keys(avaliacao.excluir);
  return transacao([...stores, 'fechamentos'], 'readwrite', async t => {
    let n = 0;
    for (const s of stores) for (const id of avaliacao.excluir[s]) { await t.del(s, id); n++; }
    const agora = new Date().toISOString();
    for (const mes of avaliacao.meses) {
      const conf = (await t.porIndice('fechamentos', 'mes', mes)).filter(f => f.confirmado).sort((a, b) => b.dataExportacao.localeCompare(a.dataExportacao));
      for (const f of conf.slice(0, 1)) { // registra no fechamento confirmado mais recente do mês
        await t.put('fechamentos', { ...f, dataExclusao: agora, registrosExcluidos: (f.registrosExcluidos || 0) + (avaliacao.porMes[mes] || 0) }, { manterDatas: true });
      }
    }
    return n;
  });
}

/* ------------------------------------------------------------ PIN local */

const b64 = u8 => btoa(String.fromCharCode(...u8));
const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function derivar(pin, sal, iter) {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iter }, chave, 256);
  return b64(new Uint8Array(bits));
}
export async function definirPin(pin) {
  exigir(/^\d{4,8}$/.test(pin), 'O PIN deve ter de 4 a 8 números.');
  exigir(globalThis.crypto?.subtle, 'Este navegador não permite criar PIN fora de conexão segura (https).');
  const sal = crypto.getRandomValues(new Uint8Array(16)), iter = 150000;
  const hash = await derivar(pin, sal, iter);
  await definirConfig('pin', { sal: b64(sal), iter, hash });
}
export async function verificarPin(pin) {
  const cfg = await config('pin');
  if (!cfg) return true;
  return (await derivar(pin, deB64(cfg.sal), cfg.iter)) === cfg.hash;
}
export const removerPin = () => definirConfig('pin', null);
export const temPin = async () => !!(await config('pin'));

export { hojeISO, mesDe, faturasDoCartao };
