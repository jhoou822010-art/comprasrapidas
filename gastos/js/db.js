// Camada de dados: IndexedDB "MeuControleGastos".
// Tudo fica somente no aparelho. Atualizar o app NÃO apaga o banco: a migração só cria o que falta.
import { uuid, mesDe } from './fmt.js';

export const DB_NOME = 'MeuControleGastos';
export const DB_VERSAO = 1;

/** Estrutura: store -> { índices }. Cada índice: [nome, caminho, opções]. */
export const ESQUEMA = {
  despesas: [['data', 'data'], ['mes', 'mes'], ['ano', 'ano'], ['categoria', 'categoria'], ['bancoId', 'bancoId'], ['cartaoId', 'cartaoId'], ['formaPagamento', 'formaPagamento']],
  entradas: [['data', 'data'], ['mes', 'mes'], ['ano', 'ano'], ['categoria', 'tipo'], ['bancoId', 'bancoId']],
  bancos: [['nome', 'nome']],
  cartoes: [['bancoId', 'bancoId'], ['tipo', 'tipo']],
  contas: [['vencimento', 'vencimento'], ['mes', 'mes'], ['ano', 'ano'], ['status', 'status'], ['categoria', 'categoria']],
  pagamentos: [['data', 'data'], ['mes', 'mes'], ['ano', 'ano'], ['tipo', 'tipo'], ['cartaoId', 'cartaoId'], ['contaId', 'contaId']],
  comprasParceladas: [['despesaId', 'despesaId'], ['cartaoId', 'cartaoId'], ['data', 'data'], ['mes', 'mes'], ['status', 'status']],
  parcelas: [['despesaId', 'despesaId'], ['compraId', 'compraId'], ['cartaoId', 'cartaoId'], ['competencia', 'competencia'], ['status', 'status'], ['cartaoCompetencia', ['cartaoId', 'competencia']]],
  fechamentos: [['mes', 'mes'], ['ano', 'ano'], ['confirmado', 'confirmadoNum']],
  configuracoes: [],
};
export const STORES = Object.keys(ESQUEMA);
/** Stores com dados financeiros (os que entram em backup/fechamento). */
export const STORES_DADOS = STORES.filter(s => s !== 'configuracoes');

let conexao = null;

/** Abre (ou cria/atualiza) o banco com segurança. */
export function abrir() {
  if (conexao) return Promise.resolve(conexao);
  return new Promise((ok, falha) => {
    if (!('indexedDB' in globalThis)) return falha(new Error('Este navegador não oferece IndexedDB.'));
    const req = indexedDB.open(DB_NOME, DB_VERSAO);
    req.onupgradeneeded = ev => {
      // Migração incremental: só CRIA stores e índices que faltam. Nunca remove nada existente.
      const db = req.result, tx = req.transaction;
      for (const [nome, indices] of Object.entries(ESQUEMA)) {
        const st = db.objectStoreNames.contains(nome)
          ? tx.objectStore(nome)
          : db.createObjectStore(nome, { keyPath: nome === 'configuracoes' ? 'chave' : 'id' });
        for (const [iNome, caminho, opc] of indices) if (!st.indexNames.contains(iNome)) st.createIndex(iNome, caminho, opc || {});
      }
      // Espaço para migrações de dados futuras: if (ev.oldVersion < 2) { ... }
    };
    req.onblocked = () => falha(new Error('Feche outras abas do app para concluir a atualização do banco.'));
    req.onerror = () => falha(req.error || new Error('Não foi possível abrir o banco de dados.'));
    req.onsuccess = () => {
      conexao = req.result;
      // outra aba com versão nova pediu atualização: fecha esta conexão sem perder dados
      conexao.onversionchange = () => { conexao.close(); conexao = null; };
      ok(conexao);
    };
  });
}

const prom = req => new Promise((ok, falha) => { req.onsuccess = () => ok(req.result); req.onerror = () => falha(req.error); });

/**
 * Executa `fn` dentro de UMA transação (tudo ou nada).
 * `t` oferece get/getAll/put/del/porIndice ligados à transação. Não use await de outras coisas dentro.
 */
export async function transacao(stores, modo, fn) {
  const db = await abrir();
  const lista = [...new Set(modo === 'readwrite' ? [...stores, 'configuracoes'] : stores)];
  const tx = db.transaction(lista, modo);
  const st = n => tx.objectStore(n);
  const agora = new Date().toISOString();
  const t = {
    get: (s, id) => prom(st(s).get(id)),
    getAll: s => prom(st(s).getAll()),
    porIndice: (s, ind, valor) => prom(st(s).index(ind).getAll(valor)),
    del: (s, id) => prom(st(s).delete(id)),
    clear: s => prom(st(s).clear()),
    /** Grava com id, número sequencial (exibido como ID), mês/ano e datas de criação/alteração. */
    async put(s, obj, { manterDatas = false } = {}) {
      const o = { ...obj };
      if (s !== 'configuracoes') {
        if (!o.id) o.id = uuid();
        if (!o.seq) {
          const c = (await prom(st('configuracoes').get('seq_' + s))) || { chave: 'seq_' + s, valor: 0 };
          c.valor += 1; o.seq = c.valor;
          await prom(st('configuracoes').put(c));
        }
        if (!manterDatas || !o.criadoEm) o.criadoEm = o.criadoEm || agora;
        if (!manterDatas || !o.atualizadoEm) o.atualizadoEm = agora;
        const ref = o.data || (s === 'contas' ? o.vencimento : null);
        if (ref && s !== 'parcelas') { o.mes = mesDe(ref); o.ano = Number(ref.slice(0, 4)); }
      }
      await prom(st(s).put(o));
      return o;
    },
  };
  let resultado, erro;
  const fim = new Promise((ok, falha) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => falha(tx.error || erro);
    tx.onabort = () => falha(tx.error || erro || new Error('Operação cancelada.'));
  });
  try { resultado = await fn(t); } catch (e) { erro = e; try { tx.abort(); } catch (_) {} }
  try { await fim; } catch (e) { throw erro || e; }
  if (erro) throw erro;
  return resultado;
}

export const todos = s => transacao([s], 'readonly', t => t.getAll(s));
export const obter = (s, id) => transacao([s], 'readonly', t => t.get(s, id));
export const porIndice = (s, ind, v) => transacao([s], 'readonly', t => t.porIndice(s, ind, v));
export const salvar = (s, obj) => transacao([s], 'readwrite', t => t.put(s, obj));
export const excluir = (s, id) => transacao([s], 'readwrite', t => t.del(s, id));

export async function config(chave, padrao = null) {
  const r = await transacao(['configuracoes'], 'readonly', t => t.get('configuracoes', chave));
  return r ? r.valor : padrao;
}
export const definirConfig = (chave, valor) => transacao(['configuracoes'], 'readwrite', t => t.put('configuracoes', { chave, valor }));

/** Carrega todos os dados financeiros em memória (uso pessoal: volume pequeno). */
export async function carregarTudo() {
  return transacao(STORES_DADOS, 'readonly', async t => {
    const d = {};
    for (const s of STORES_DADOS) d[s] = await t.getAll(s);
    return d;
  });
}

/* ------------------------------------------------------------ backup e restauração */

const CONFIG_NO_BACKUP = k => !/^(pin|seq_)/.test(k); // o PIN não vai no backup; contadores são recalculados

export async function gerarBackup() {
  const dados = await carregarTudo();
  const cfg = (await todos('configuracoes')).filter(c => CONFIG_NO_BACKUP(c.chave));
  return { app: 'MeuControleGastos', formato: 1, versaoBanco: DB_VERSAO, exportadoEm: new Date().toISOString(), dados: { ...dados, configuracoes: cfg } };
}

const OBRIGATORIOS = {
  despesas: ['id', 'data', 'valor'], entradas: ['id', 'data', 'valor'], bancos: ['id', 'nome'], cartoes: ['id', 'nome', 'tipo'],
  contas: ['id', 'descricao', 'valor', 'vencimento'], pagamentos: ['id', 'tipo', 'data', 'valor'], comprasParceladas: ['id', 'despesaId'],
  parcelas: ['id', 'despesaId', 'competencia', 'valor'], fechamentos: ['id', 'mes'], configuracoes: ['chave'],
};

/** Valida um backup antes de restaurar. Devolve { ok, erros, contagem }. */
export function validarBackup(obj) {
  const erros = [], contagem = {};
  if (!obj || typeof obj !== 'object') return { ok: false, erros: ['Arquivo não é um JSON válido.'], contagem };
  if (obj.app !== 'MeuControleGastos') erros.push('Este arquivo não é um backup do Meu Controle de Gastos.');
  if (!obj.dados || typeof obj.dados !== 'object') erros.push('Backup sem a seção de dados.');
  else for (const s of STORES) {
    const l = obj.dados[s];
    if (l === undefined) { contagem[s] = 0; continue; }
    if (!Array.isArray(l)) { erros.push(`"${s}" não é uma lista.`); continue; }
    const ruins = l.filter(r => !r || typeof r !== 'object' || OBRIGATORIOS[s].some(c => r[c] === undefined || r[c] === null || r[c] === ''));
    if (ruins.length) erros.push(`${ruins.length} registro(s) incompleto(s) em "${s}".`);
    const numericos = ['despesas', 'entradas', 'contas', 'pagamentos', 'parcelas'].includes(s) ? l.filter(r => r && !Number.isFinite(Number(r.valor))) : [];
    if (numericos.length) erros.push(`${numericos.length} valor(es) inválido(s) em "${s}".`);
    contagem[s] = l.length;
  }
  return { ok: erros.length === 0, erros, contagem };
}

/**
 * Restaura um backup já validado.
 * modo "mesclar": adiciona só o que não existe (mesmo id) — nunca duplica nem sobrescreve.
 * modo "substituir": apaga os dados financeiros atuais e grava os do backup (PIN é mantido).
 */
export async function restaurarBackup(obj, modo = 'mesclar') {
  const res = { adicionados: {}, ignorados: {} };
  await transacao(STORES, 'readwrite', async t => {
    for (const s of STORES) {
      const lista = obj.dados[s] || [];
      res.adicionados[s] = 0; res.ignorados[s] = 0;
      if (modo === 'substituir' && s !== 'configuracoes') await t.clear(s);
      const existentes = new Set(modo === 'substituir' && s !== 'configuracoes' ? [] : (await t.getAll(s)).map(r => (s === 'configuracoes' ? r.chave : r.id)));
      let maxSeq = 0;
      const seqs = new Set(modo === 'substituir' || s === 'configuracoes' ? [] : (await t.getAll(s)).map(r => r.seq));
      for (const r0 of lista) {
        const r = { ...r0 };
        if (s !== 'configuracoes' && seqs.has(r.seq)) delete r.seq; // número já usado neste aparelho: recebe outro
        if (r.seq) seqs.add(r.seq);
        const chave = s === 'configuracoes' ? r.chave : r.id;
        if (s === 'configuracoes' && !CONFIG_NO_BACKUP(chave)) continue;
        if (existentes.has(chave)) { res.ignorados[s]++; continue; }
        await t.put(s, r, { manterDatas: true });
        existentes.add(chave); res.adicionados[s]++;
        if (r.seq > maxSeq) maxSeq = r.seq;
      }
      if (s !== 'configuracoes') {
        const atual = (await t.get('configuracoes', 'seq_' + s)) || { chave: 'seq_' + s, valor: 0 };
        let maior = maxSeq;
        for (const r of await t.getAll(s)) if (r.seq > maior) maior = r.seq;
        if (maior > atual.valor) await t.put('configuracoes', { chave: 'seq_' + s, valor: maior });
      }
    }
  });
  return res;
}
