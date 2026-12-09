// Formatação, datas e utilitários puros (sem acesso ao DOM): usados pelo app e pelos testes.

export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
/** 1234.5 -> "R$ 1.234,50" */
export const brl = v => fmtBRL.format(Number(v) || 0).replace(/ /g, ' ');

/** Trabalha em centavos para evitar erros de arredondamento. */
export const centavos = v => Math.round((Number(v) || 0) * 100);
export const reais = c => Math.round(c) / 100;
export const arred = v => reais(centavos(v));
export function soma(lista, campo = 'valor') {
  let c = 0;
  for (const x of lista) c += centavos(typeof campo === 'function' ? campo(x) : x[campo]);
  return reais(c);
}

/** Converte texto digitado ("1.234,56", "45.9", "R$ 10") em número; NaN se inválido. */
export function lerValor(txt) {
  if (typeof txt === 'number') return txt;
  let s = String(txt || '').replace(/[R$\s]/gi, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? arred(n) : NaN;
}

/** Número no formato brasileiro, sem símbolo: 1234.5 -> "1.234,50" */
export const numBR = v => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const p2 = n => String(n).padStart(2, '0');
/** Data local -> "AAAA-MM-DD" */
export const isoData = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const hojeISO = () => isoData(new Date());
export const horaAgora = (d = new Date()) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
/** "AAAA-MM-DD" -> Date local (meio-dia, imune a horário de verão) */
export const paraDate = iso => { const [a, m, d] = String(iso).split('-').map(Number); return new Date(a, m - 1, d || 1, 12); };
/** "AAAA-MM-DD" -> "DD/MM/AAAA" */
export const dataBR = iso => { if (!iso) return ''; const [a, m, d] = String(iso).slice(0, 10).split('-'); return d ? `${d}/${m}/${a}` : ''; };
/** ISO completo (timestamp) -> "DD/MM/AAAA HH:MM" no horário local */
export const dataHoraBR = ts => { if (!ts) return ''; const d = new Date(ts); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${horaAgora(d)}`; };
/** "AAAA-MM-DD" -> "AAAA-MM" */
export const mesDe = iso => String(iso || '').slice(0, 7);
export const mesAtual = () => mesDe(hojeISO());
/** Soma meses a "AAAA-MM" */
export function addMeses(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${p2((t % 12) + 1)}`;
}
export const diasNoMes = mes => { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); };
/** Data no mês com o dia limitado ao último dia do mês (ex.: dia 31 em fevereiro -> 28/29) */
export const dataNoMes = (mes, dia) => `${mes}-${p2(Math.min(Math.max(1, dia), diasNoMes(mes)))}`;
export const addDias = (iso, n) => { const d = paraDate(iso); d.setDate(d.getDate() + n); return isoData(d); };
export const diasEntre = (isoA, isoB) => Math.round((paraDate(isoB) - paraDate(isoA)) / 86400000);
/** "2026-12" -> "Dezembro 2026" */
export const nomeMes = mes => { const [a, m] = mes.split('-').map(Number); return `${MESES[m - 1]} ${a}`; };
export const nomeMesCurto = mes => { const [a, m] = mes.split('-').map(Number); return `${MESES[m - 1].slice(0, 3)}/${String(a).slice(2)}`; };

/** Remove acentos e põe em minúsculas, para comparações tolerantes. */
export const normalizar = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MINUSC = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'na', 'no']);
export const capitalizar = s => String(s || '').split(' ').map((w, i) => (i > 0 && MINUSC.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = new Uint8Array(16); (globalThis.crypto || { getRandomValues: x => x.map(() => Math.random() * 256) }).getRandomValues(b);
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Escapa texto para inserir em HTML. */
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const FORMAS = { credito: 'Crédito', debito: 'Débito', pix: 'Pix', dinheiro: 'Dinheiro', boleto: 'Boleto', transferencia: 'Transferência' };
export const FORMAS_RECEB = { pix: 'Pix', dinheiro: 'Dinheiro', transferencia: 'Transferência', deposito: 'Depósito', outro: 'Outro' };
export const CATEGORIAS = ['Alimentação', 'Mercado', 'Transporte', 'Moradia', 'Contas da casa', 'Saúde', 'Educação', 'Lazer', 'Assinaturas', 'Vestuário', 'Beleza e cuidados', 'Pets', 'Compras', 'Serviços', 'Impostos e taxas', 'Outros'];
export const TIPOS_ENTRADA = ['Salário', 'Serviços', 'Dinheiro recebido', 'Transferência recebida', 'Outras entradas'];
export const CATEGORIAS_CONTA = ['Água', 'Energia elétrica', 'Internet', 'Telefone', 'Aluguel', 'Compras', 'Outras contas'];
export const BANDEIRAS = ['Visa', 'Mastercard', 'Elo', 'Hipercard', 'American Express', 'Outra'];
