// Interpretador de frases em português (funciona offline, sem IA paga).
// Recebe o texto reconhecido (ou digitado) e devolve um rascunho de lançamento + o que faltou entender.
// Nada é salvo aqui: o app sempre mostra uma tela de confirmação antes de gravar.
import { normalizar, capitalizar, isoData, horaAgora, mesDe, addMeses, addDias, lerValor } from './fmt.js';

/* ------------------------------------------------------------ números por extenso */
const UNID = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const DEZ = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const CEM = { cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900 };
const classe = w => (w in CEM ? 3 : w in DEZ ? 2 : w in UNID ? 1 : 0);
const valorPalavra = w => CEM[w] ?? DEZ[w] ?? UNID[w];
// "um/uma" só vira número quando claramente é quantidade ("um real", "uma vez", "um mil")
const UM_SEGUIDO = /^(real|reais|mil|vez|vezes|parcela|parcelas|centavo|centavos)$/;

/**
 * Converte números por extenso em algarismos, preservando o restante do texto.
 * "quarenta e cinco reais" -> "45 reais"; "mil e duzentos" -> "1200"; "três vezes" -> "3 vezes".
 * Uma sequência só continua quando a ordem de grandeza diminui (evita juntar "45 e 90").
 */
export function numerosPorExtenso(texto) {
  const orig = texto.split(/\s+/).filter(Boolean);
  const norm = orig.map(t => normalizar(t).replace(/[.,!?;:]+$/, ''));
  const saida = [];
  let i = 0;
  while (i < orig.length) {
    const w = norm[i];
    const ehNum = (classe(w) || w === 'mil') && !((w === 'um' || w === 'uma') && !UM_SEGUIDO.test(norm[i + 1] || ''));
    if (!ehNum) { saida.push(orig[i]); i++; continue; }
    let total = 0, atual = 0, ultima = 9, j = i, fim = i;
    while (j < orig.length) {
      const t = norm[j];
      if (t === 'mil') { total += (atual || 1) * 1000; atual = 0; ultima = 4; fim = j + 1; j++; continue; }
      const c = classe(t);
      if (c && c < ultima) { atual += valorPalavra(t); ultima = c; fim = j + 1; j++; continue; }
      if (t === 'e' && j + 1 < orig.length && (classe(norm[j + 1]) && classe(norm[j + 1]) < ultima)) { j++; continue; }
      break;
    }
    saida.push(String(total + atual));
    // mantém pontuação final da última palavra numérica (ex.: "vinte.")
    i = fim;
  }
  return saida.join(' ');
}

/* ------------------------------------------------------------ dicionários */
export const BANCOS_CONHECIDOS = [
  ['Nubank', ['nubank', 'nu bank', 'roxinho']],
  ['Itaú', ['itau']],
  ['Bradesco', ['bradesco']],
  ['Santander', ['santander']],
  ['Banco do Brasil', ['banco do brasil']],
  ['Caixa', ['caixa economica', 'caixa'], true],
  ['Inter', ['banco inter', 'inter'], true],
  ['C6 Bank', ['c6 bank', 'c6', 'c 6', 'c seis']],
  ['PicPay', ['picpay', 'pic pay']],
  ['Mercado Pago', ['mercado pago']],
  ['PagBank', ['pagbank', 'pag bank', 'pagseguro']],
  ['Next', ['next'], true],
  ['Neon', ['neon']],
  ['Original', ['banco original', 'original'], true],
  ['Sicoob', ['sicoob']],
  ['Sicredi', ['sicredi']],
  ['BTG', ['btg']],
  ['XP', ['xp']],
  ['Will Bank', ['will bank', 'will'], true],
  ['Pan', ['banco pan', 'pan'], true],
  ['BMG', ['bmg']],
  ['Safra', ['safra']],
];

const CAT_PALAVRAS = [
  ['Compras', ['mercado livre', 'shopee', 'amazon', 'magalu', 'magazine luiza', 'shein', 'aliexpress', 'shopping', 'presente', 'eletronico']],
  ['Assinaturas', ['netflix', 'spotify', 'prime video', 'disney', 'globoplay', 'youtube premium', 'assinatura', 'streaming', 'max']],
  ['Mercado', ['supermercado', 'mercado', 'atacadao', 'assai', 'carrefour', 'feira', 'hortifruti', 'sacolao', 'acougue', 'mercearia']],
  ['Alimentação', ['restaurante', 'lanchonete', 'lanche', 'ifood', 'padaria', 'pizza', 'pizzaria', 'almoco', 'jantar', 'cafe', 'comida', 'hamburguer', 'sorvete', 'delivery', 'marmita', 'acai', 'bar']],
  ['Transporte', ['uber', '99', 'taxi', 'gasolina', 'combustivel', 'posto', 'onibus', 'metro', 'estacionamento', 'pedagio', 'etanol', 'alcool', 'diesel', 'oficina', 'mecanico', 'passagem']],
  ['Saúde', ['farmacia', 'drogaria', 'remedio', 'medico', 'consulta', 'exame', 'dentista', 'hospital', 'plano de saude', 'academia']],
  ['Contas da casa', ['conta de luz', 'luz', 'energia', 'agua', 'internet', 'telefone', 'celular', 'gas', 'condominio']],
  ['Moradia', ['aluguel', 'iptu', 'reforma', 'material de construcao', 'moveis']],
  ['Educação', ['escola', 'curso', 'faculdade', 'livro', 'livraria', 'material escolar', 'mensalidade']],
  ['Lazer', ['cinema', 'show', 'viagem', 'passeio', 'festa', 'ingresso', 'jogo', 'parque']],
  ['Vestuário', ['roupa', 'roupas', 'sapato', 'tenis', 'calcado', 'camisa', 'calca']],
  ['Pets', ['pet', 'petshop', 'racao', 'veterinario']],
  ['Beleza e cuidados', ['salao', 'cabelo', 'cabeleireiro', 'barbeiro', 'barbearia', 'manicure', 'cosmetico', 'perfume']],
  ['Impostos e taxas', ['imposto', 'taxa', 'multa', 'ipva', 'tarifa', 'anuidade']],
];

// conta pendente -> palavras que a identificam na fala
const CONTA_PALAVRAS = {
  'Energia elétrica': ['luz', 'energia', 'eletrica', 'enel', 'cemig', 'copel', 'light', 'celpe', 'coelba'],
  'Água': ['agua', 'sabesp', 'saneamento', 'esgoto'],
  'Internet': ['internet', 'wifi', 'fibra'],
  'Telefone': ['telefone', 'celular', 'plano', 'vivo', 'claro', 'tim', 'oi'],
  'Aluguel': ['aluguel'],
};

const has = (s, palavra) => new RegExp(`(^|[^a-z0-9])${palavra.replace(/ /g, '\\s+')}($|[^a-z0-9])`).test(s);

/* ------------------------------------------------------------ extrações */

/** Extrai o valor em reais. Devolve { valor, certeza } ou null. */
export function extrairValor(s) {
  // s já normalizado e com números convertidos
  const num = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)';
  const centav = s.match(new RegExp(`${num}\\s*(?:reais|real|conto|contos|pila|pilas)?\\s*e\\s*(\\d{1,2})\\s*centavos?`));
  if (centav) {
    const r = lerValor(centav[1]); const c = Number(centav[2]);
    if (!Number.isNaN(r)) return { valor: Math.round(r * 100 + c) / 100, certeza: true };
  }
  let m = s.match(new RegExp(`r\\s?\\$\\s*${num}`));
  if (m) return { valor: lerValor(m[1]), certeza: true };
  m = s.match(new RegExp(`${num}\\s*(?:reais|real|conto|contos|pila|pilas|mangos)\\b`));
  if (m) return { valor: lerValor(m[1]), certeza: true };
  m = s.match(new RegExp(`(\\d+)\\s*centavos?`));
  if (m) return { valor: Number(m[1]) / 100, certeza: true };
  // último recurso: um número solto que não seja parcelas, dia ou hora
  const re = new RegExp(`${num}(?!\\s*(?:x\\b|vez|vezes|parcela|parcelas|de\\s+\\w+\\s+de|h\\b|horas))`, 'g');
  let a;
  while ((a = re.exec(s))) {
    const antes = s.slice(Math.max(0, a.index - 8), a.index);
    if (/\b(em|dia)\s*$/.test(antes) && /^\d{1,2}$/.test(a[1])) continue; // "em 3", "dia 10"
    if (/c\s?$/.test(antes)) continue; // "c6"
    const v = lerValor(a[1]);
    if (v > 0) return { valor: v, certeza: false };
  }
  return null;
}

export function extrairParcelas(s) {
  const m = s.match(/(?:em\s+|parcelad[oa]\s+em\s+)?(\d{1,2})\s*(?:x\b|vezes\b|parcelas\b)/) || s.match(/parcelad[oa]\s+em\s+(\d{1,2})\b/);
  if (m) { const n = Number(m[1]); if (n >= 1 && n <= 48) return n; }
  if (/\b(a vista|avista)\b/.test(s)) return 1;
  return null;
}

export function extrairForma(s) {
  if (has(s, 'pix')) return 'pix';
  if (has(s, 'debito')) return 'debito';
  if (has(s, 'credito')) return 'credito';
  if (/\b(dinheiro|especie|dinheiro vivo|cash)\b/.test(s)) return 'dinheiro';
  if (has(s, 'boleto')) return 'boleto';
  if (/\b(transferencia|ted|doc)\b/.test(s)) return 'transferencia';
  return null;
}

export function extrairCategoria(s) {
  const lista = CAT_PALAVRAS.flatMap(([cat, ps]) => ps.map(p => [cat, p])).sort((a, b) => b[1].length - a[1].length);
  for (const [cat, p] of lista) if (has(s, p)) return { categoria: cat, palavra: p };
  return null;
}

/** Procura banco e cartão citados, comparando com os cadastrados e com bancos conhecidos. */
export function extrairBancoCartao(s, bancos = [], cartoes = []) {
  const res = { banco: null, cartao: null, nomeBanco: null, trecho: [] };
  // 1) nome de cartão cadastrado (ex.: "Nubank Ultravioleta", "Itaú Click")
  const cards = [...cartoes].sort((a, b) => (b.nome || '').length - (a.nome || '').length);
  for (const c of cards) {
    const n = normalizar(c.nome).trim();
    if (n.length >= 3 && has(s, n)) { res.cartao = c; res.trecho.push(n); break; }
  }
  // 2) nome de banco cadastrado
  const bks = [...bancos].sort((a, b) => (b.nome || '').length - (a.nome || '').length);
  for (const b of bks) {
    const n = normalizar(b.nome).trim();
    if (n.length >= 2 && has(s, n)) { res.banco = b; res.nomeBanco = b.nome; res.trecho.push(n); break; }
  }
  // 3) bancos conhecidos (mesmo sem cadastro)
  if (!res.banco) {
    for (const [nome, aliases, ambiguo] of BANCOS_CONHECIDOS) {
      const hit = aliases.find(a => ambiguo
        ? new RegExp(`\\b(no|na|do|da|pelo|pela|banco|cartao|conta)\\s+${a.replace(/ /g, '\\s+')}\\b`).test(s)
        : has(s, a));
      if (hit) {
        res.nomeBanco = nome; res.trecho.push(hit);
        const nn = normalizar(nome);
        res.banco = bancos.find(b => { const bn = normalizar(b.nome); return bn === nn || bn.includes(nn) || nn.includes(bn) || aliases.some(a => bn.includes(a)); }) || null;
        break;
      }
    }
  }
  if (res.cartao && !res.banco) res.banco = bancos.find(b => b.id === res.cartao.bancoId) || null;
  return res;
}

const PARADAS = new Set(['no', 'na', 'nos', 'nas', 'com', 'pelo', 'pela', 'em', 'de', 'do', 'da', 'via', 'usando', 'parcelado', 'parcelada', 'cartao', 'e', 'hoje', 'ontem', 'anteontem', 'agora', 'reais', 'real', 'pra', 'para', 'no pix']);
const VAZIAS = new Set(['pix', 'debito', 'credito', 'dinheiro', 'especie', 'boleto', 'transferencia', 'cartao', 'conta', 'mes', 'vista']);

/** Primeiro "no/na/em X" que não seja banco, forma de pagamento ou parcelas: vira o estabelecimento. */
function extrairLugar(tokOrig, tokNorm, ignorar) {
  for (let i = 0; i < tokNorm.length; i++) {
    if (!/^(no|na|nos|nas|num|numa|em)$/.test(tokNorm[i])) continue;
    const partes = [], partesN = [];
    for (let j = i + 1; j < tokNorm.length && partes.length < 4; j++) {
      const t = tokNorm[j];
      if (PARADAS.has(t) || /^\d/.test(t) || /^r\$/.test(t)) break;
      partes.push(tokOrig[j]); partesN.push(t);
    }
    if (!partes.length) continue;
    const frase = partesN.join(' ');
    if (VAZIAS.has(partesN[0]) || ignorar.some(x => x && (frase === x || frase.startsWith(x) || x.startsWith(frase)))) continue;
    if (/^(o|a|os|as)$/.test(partesN[0]) && partes.length > 1) { partes.shift(); partesN.shift(); }
    return capitalizar(partes.join(' ').replace(/[.,!?;:]+$/, ''));
  }
  return null;
}

/** "de internet", "com remédio" -> objeto da despesa */
function extrairObjeto(tokOrig, tokNorm, ignorar) {
  for (let i = 0; i < tokNorm.length; i++) {
    if (!/^(de|com|numa|num)$/.test(tokNorm[i])) continue;
    if (/^\d/.test(tokNorm[i - 1] || '') === false && !/^(reais|real|gastei|paguei|comprei|centavos)$/.test(tokNorm[i - 1] || '')) continue;
    const partes = [], partesN = [];
    for (let j = i + 1; j < tokNorm.length && partes.length < 4; j++) {
      const t = tokNorm[j];
      if (PARADAS.has(t) || /^\d/.test(t)) break;
      partes.push(tokOrig[j]); partesN.push(t);
    }
    if (/^(o|a|os|as|uma|um)$/.test(partesN[0] || '') && partes.length > 1) { partes.shift(); partesN.shift(); }
    const frase = partesN.join(' ');
    if (!partes.length || VAZIAS.has(partesN[0]) || ignorar.some(x => x && frase.startsWith(x))) continue;
    return capitalizar(partes.join(' ').replace(/[.,!?;:]+$/, ''));
  }
  return null;
}

function extrairData(s, agora) {
  if (/\banteontem\b/.test(s)) return addDias(isoData(agora), -2);
  if (/\bontem\b/.test(s)) return addDias(isoData(agora), -1);
  return isoData(agora);
}

/** Acha a conta pendente citada na frase ("paguei a conta de luz"). */
export function acharConta(s, contas) {
  const pend = contas.filter(c => c.status !== 'paga');
  let melhor = null, pontos = 0;
  for (const c of pend) {
    const desc = normalizar(c.descricao);
    let p = 0;
    if (desc.length >= 3 && has(s, desc)) p += 5;
    for (const w of desc.split(/\s+/)) if (w.length >= 4 && has(s, w)) p += 2;
    for (const w of CONTA_PALAVRAS[c.categoria] || []) if (has(s, w)) p += 3;
    // prefere a que vence primeiro
    if (p > pontos || (p === pontos && p > 0 && c.vencimento < melhor.vencimento)) { melhor = c; pontos = p; }
  }
  return pontos > 0 ? melhor : null;
}

/* ------------------------------------------------------------ intenção */

export function detectarIntencao(s) {
  if (/^(quanto|qual|quais|me diga|mostra|mostre)\b/.test(s) || /\bquanto (eu )?(gastei|recebi|ganhei|devo|tenho|falta)/.test(s)) return 'consulta';
  if (/\bpague?i\b.*\bfatura\b|\bfatura\b.*\bpaga\b|\bpagar a fatura\b/.test(s)) return 'fatura';
  if (/\b(recebi|ganhei|entrou|entraram|caiu|recebimento|acrescenta|acrescentar|acrescentei|adiciona|adicionar|adicionei|depositaram|deposito|salario|me pagaram|vendi)\b/.test(s) && !/\b(gastei|comprei|gasto)\b/.test(s)) return 'entrada';
  if (/\b(gastei|paguei|comprei|gasto|gastar|despesa|compra|torrei|pago|pagamento|pagar)\b/.test(s)) return 'despesa';
  return null;
}

/**
 * Interpreta uma frase. `ctx` = { bancos, cartoes, contas }.
 * Retorna { intencao, rascunho, faltando: [...], avisos: [...], texto }.
 */
export function interpretar(textoOriginal, ctx = {}, agora = new Date()) {
  const { bancos = [], cartoes = [], contas = [] } = ctx;
  const texto = String(textoOriginal || '').trim();
  const convertido = numerosPorExtenso(texto.replace(/(\d)\s*x\b/gi, '$1x'));
  const s = normalizar(convertido).replace(/[!?;:]/g, ' ').replace(/\s+/g, ' ').trim();
  const tokOrig = convertido.replace(/[!?;:]/g, ' ').split(/\s+/).filter(Boolean);
  const tokNorm = tokOrig.map(t => normalizar(t).replace(/[.,]+$/, ''));
  const intencao = detectarIntencao(s);
  const faltando = [], avisos = [];
  const v = extrairValor(s);
  const bc = extrairBancoCartao(s, bancos, cartoes);
  let forma = extrairForma(s);
  const parcelas = extrairParcelas(s);
  const data = extrairData(s, agora);
  const hora = horaAgora(agora);
  const base = { texto, intencao, faltando, avisos };

  if (!intencao) {
    faltando.push('tipo');
    return { ...base, rascunho: null };
  }

  if (intencao === 'consulta') {
    const consulta = { alvo: /\b(recebi|ganhei|entrada|entradas)\b/.test(s) ? 'entradas' : /\bsaldo\b/.test(s) ? 'saldo' : /\b(devo|pendente|pendentes|falta pagar|contas)\b/.test(s) ? 'pendencias' : /\bfatura\b/.test(s) ? 'fatura' : 'despesas' };
    consulta.mes = /\bmes passado\b/.test(s) ? addMeses(mesDe(isoData(agora)), -1) : mesDe(isoData(agora));
    if (/\bhoje\b/.test(s)) consulta.dia = isoData(agora);
    if (/\bontem\b/.test(s)) consulta.dia = addDias(isoData(agora), -1);
    consulta.cartao = bc.cartao; consulta.banco = bc.banco; consulta.nomeBanco = bc.nomeBanco;
    consulta.forma = forma;
    const cat = extrairCategoria(s); if (cat && !bc.trecho.includes(cat.palavra)) consulta.categoria = cat.categoria;
    return { ...base, rascunho: consulta };
  }

  if (intencao === 'fatura') {
    const cartoesCredito = cartoes.filter(c => c.tipo === 'credito');
    let cartao = bc.cartao && bc.cartao.tipo === 'credito' ? bc.cartao : null;
    if (!cartao && bc.banco) { const l = cartoesCredito.filter(c => c.bancoId === bc.banco.id); if (l.length === 1) cartao = l[0]; }
    if (!cartao && cartoesCredito.length === 1) cartao = cartoesCredito[0];
    if (!cartao) faltando.push('cartao');
    return { ...base, rascunho: { cartaoId: cartao?.id || '', valor: v ? v.valor : null, data } };
  }

  if (intencao === 'entrada') {
    let tipo = 'Outras entradas';
    if (/\bsalario\b/.test(s)) tipo = 'Salário';
    else if (/\b(servico|servicos|freela|freelance|bico|trabalho|diaria|vendi|venda)\b/.test(s)) tipo = 'Serviços';
    else if (/\b(transferencia|transferiram|pix|ted)\b/.test(s)) tipo = 'Transferência recebida';
    else if (/\b(dinheiro|especie)\b/.test(s)) tipo = 'Dinheiro recebido';
    let formaR = forma === 'debito' || forma === 'credito' || forma === 'boleto' ? null : forma;
    if (/\bdeposit/.test(s)) formaR = 'deposito';
    // origem: "recebi 500 do João", "salário da empresa"
    let origem = null;
    for (const mo of convertido.matchAll(/(?:^|\s)(?:d[oa]s?|de)\s+([\p{L}][\p{L}\s]{1,40}?)(?=\s+(?:no|na|em|via|pelo|pela|hoje|ontem|d[oa]s?|de)\s|[.,!?]|$)/gu)) {
      const w = normalizar(mo[1]).trim().split(' ')[0];
      if (VAZIAS.has(w) || /^(salario|servico|servicos|transferencia|reais|real|freela|bico|venda)$/.test(w)) continue;
      origem = capitalizar(mo[1].trim()); break;
    }
    if (!v) faltando.push('valor'); else if (!v.certeza) avisos.push('Confira o valor: não ouvi "reais" junto do número.');
    return {
      ...base,
      rascunho: {
        data, hora, descricao: tipo === 'Outras entradas' && origem ? `Recebido de ${origem}` : tipo, tipo, origem: origem || '',
        valor: v ? v.valor : null, formaRecebimento: formaR || '', bancoId: bc.banco?.id || '', observacoes: '', origemLancamento: 'voz',
      },
    };
  }

  // ---- despesa (ou pagamento de conta pendente)
  const ehPagamento = /\b(paguei|pago|pagamento|pagar|quitei)\b/.test(s);
  if (ehPagamento) {
    const conta = acharConta(s, contas);
    if (conta && (/\bconta\b/.test(s) || !v || Math.abs(v.valor - conta.valor) < 0.01 || (CONTA_PALAVRAS[conta.categoria] || []).some(w => has(s, w)))) {
      return {
        ...base, intencao: 'conta',
        rascunho: { contaId: conta.id, valor: v ? v.valor : conta.valor, dataPagamento: data, formaPagamento: forma || '', bancoId: bc.banco?.id || '' },
      };
    }
  }

  // cartão: cadastrado, ou deduzido pelo banco + forma
  let cartao = bc.cartao;
  const banco = bc.banco;
  if (!cartao && banco) {
    const doBanco = cartoes.filter(c => c.bancoId === banco.id);
    const tipoDesejado = forma === 'credito' || (parcelas && parcelas > 1) || /\bcartao\b/.test(s) && forma !== 'debito' ? (forma === 'debito' ? 'debito' : 'credito') : forma === 'debito' ? 'debito' : null;
    const cand = tipoDesejado ? doBanco.filter(c => c.tipo === tipoDesejado) : doBanco;
    if (cand.length === 1 && (tipoDesejado || !forma || forma === 'credito' || forma === 'debito')) cartao = cand[0];
  }
  if (!forma && parcelas && parcelas > 1) forma = 'credito';
  if (!forma && cartao) { forma = cartao.tipo; avisos.push(`Forma de pagamento deduzida pelo cartão ${cartao.nome}: confira.`); }
  if (!forma && /\bcartao\b/.test(s)) forma = 'credito';
  if (forma === 'credito' && cartao && cartao.tipo !== 'credito') cartao = null;
  if (forma === 'credito' && !cartao) {
    const cc = cartoes.filter(c => c.tipo === 'credito' && (!banco || c.bancoId === banco.id));
    if (cc.length === 1) cartao = cc[0]; else faltando.push('cartao');
  }
  if (!forma) faltando.push('forma');
  if (!v) faltando.push('valor'); else if (!v.certeza) avisos.push('Confira o valor: não ouvi "reais" junto do número.');
  if (bc.nomeBanco && !banco) avisos.push(`O banco ${bc.nomeBanco} ainda não está cadastrado. Cadastre em Cartões para vinculá-lo.`);

  const ignorar = [...bc.trecho];
  const lugar = extrairLugar(tokOrig, tokNorm, ignorar);
  const objeto = extrairObjeto(tokOrig, tokNorm, ignorar);
  const cat = extrairCategoria(normalizar([lugar, objeto].filter(Boolean).join(' ')) || s) || extrairCategoria(s.replace(new RegExp(ignorar.join('|') || '$^', 'g'), ' '));
  const descricao = objeto || lugar || (cat ? capitalizar(cat.palavra) : '');
  if (!descricao) avisos.push('Não identifiquei a descrição: preencha se quiser.');
  return {
    ...base, intencao: 'despesa',
    rascunho: {
      data, hora, descricao, estabelecimento: lugar || '', categoria: cat ? cat.categoria : 'Outros',
      valor: v ? v.valor : null, bancoId: banco?.id || cartao?.bancoId || '', cartaoId: cartao?.id || '',
      formaPagamento: forma || '', parcelas: forma === 'credito' ? (parcelas || 1) : 1, observacoes: '', origemLancamento: 'voz',
    },
  };
}
