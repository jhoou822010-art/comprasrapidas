// Testes das regras puras. Rodar: node --test gastos/testes/
import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretar, numerosPorExtenso } from '../js/parser.js';
import { competenciaFatura, fechamentoFatura, dividirValor, gerarParcelas, faturasDoCartao, usoDoCartao, resumoDoMes, avaliarRetencao } from '../js/regras.js';
import { lerValor, brl, addMeses, dataNoMes } from '../js/fmt.js';
import { criarXlsx, crc32 } from '../js/xlsx.js';
import { nomeArquivoMes } from '../js/exportar.js';

const agora = new Date(2026, 11, 9, 14, 30);
const bancos = [{ id: 'b1', nome: 'Nubank' }, { id: 'b2', nome: 'Itaú' }];
const cartoes = [
  { id: 'c1', bancoId: 'b1', nome: 'Nubank Roxinho', tipo: 'credito', diaFechamento: 3, diaVencimento: 10, limite: 1000 },
  { id: 'c2', bancoId: 'b2', nome: 'Itaú Click', tipo: 'credito', diaFechamento: 25, diaVencimento: 5, limite: 2000 },
  { id: 'c3', bancoId: 'b2', nome: 'Itaú Débito', tipo: 'debito' },
];
const contas = [{ id: 'k1', descricao: 'Conta de luz', categoria: 'Energia elétrica', valor: 180, vencimento: '2026-12-15', status: 'pendente' }];
const ctx = { bancos, cartoes, contas };
const I = f => interpretar(f, ctx, agora);

test('formatação e valores', () => {
  assert.equal(brl(1234.5), 'R$ 1.234,50');
  assert.equal(lerValor('1.234,56'), 1234.56);
  assert.equal(lerValor('45.9'), 45.9);
  assert.equal(lerValor('1.200'), 1200);
  assert.ok(Number.isNaN(lerValor('abc')));
  assert.equal(addMeses('2026-12', 1), '2027-01');
  assert.equal(dataNoMes('2027-02', 31), '2027-02-28');
});

test('números por extenso', () => {
  assert.equal(numerosPorExtenso('quarenta e cinco reais'), '45 reais');
  assert.equal(numerosPorExtenso('mil e duzentos reais'), '1200 reais');
  assert.equal(numerosPorExtenso('em três vezes'), 'em 3 vezes');
  assert.equal(numerosPorExtenso('cento e vinte e cinco'), '125');
  assert.equal(numerosPorExtenso('comprei uma pizza'), 'comprei uma pizza');
});

test('frases do enunciado', () => {
  let r = I('Gastei 45 reais no mercado no Nubank.');
  assert.equal(r.intencao, 'despesa'); assert.equal(r.rascunho.valor, 45); assert.equal(r.rascunho.cartaoId, 'c1');
  assert.equal(r.rascunho.categoria, 'Mercado'); assert.equal(r.rascunho.estabelecimento, 'Mercado'); assert.equal(r.rascunho.data, '2026-12-09'); assert.equal(r.rascunho.hora, '14:30');

  r = interpretar('Paguei 120 reais de internet no Pix.', { bancos, cartoes, contas: [] }, agora);
  assert.equal(r.intencao, 'despesa'); assert.equal(r.rascunho.valor, 120); assert.equal(r.rascunho.formaPagamento, 'pix'); assert.equal(r.rascunho.descricao, 'Internet');

  r = I('Recebi 500 reais.'); assert.equal(r.intencao, 'entrada'); assert.equal(r.rascunho.valor, 500);
  r = I('Gastei 80 reais no cartão Itaú em três vezes.');
  assert.equal(r.rascunho.parcelas, 3); assert.equal(r.rascunho.cartaoId, 'c2'); assert.equal(r.rascunho.formaPagamento, 'credito');
  r = I('Acrescenta 200 reais no dinheiro.'); assert.equal(r.intencao, 'entrada'); assert.equal(r.rascunho.formaRecebimento, 'dinheiro');
  r = I('Paguei a conta de luz.'); assert.equal(r.intencao, 'conta'); assert.equal(r.rascunho.contaId, 'k1'); assert.equal(r.rascunho.valor, 180);
  r = I('Quanto gastei este mês?'); assert.equal(r.intencao, 'consulta'); assert.equal(r.rascunho.mes, '2026-12');
  r = I('Quanto gastei no cartão Nubank?'); assert.equal(r.intencao, 'consulta'); assert.equal(r.rascunho.banco.id, 'b1');
});

test('nunca inventa valor e pede o que falta', () => {
  let r = I('gastei no mercado');
  assert.equal(r.rascunho.valor, null); assert.ok(r.faltando.includes('valor')); assert.ok(r.faltando.includes('forma'));
  r = I('Gastei 1.250,90 reais na Shopee no crédito em 10x');
  assert.equal(r.rascunho.valor, 1250.9); assert.equal(r.rascunho.parcelas, 10); assert.ok(r.faltando.includes('cartao'));
  r = I('gastei quarenta e cinco reais e noventa centavos na farmácia no débito do Itaú');
  assert.equal(r.rascunho.valor, 45.9); assert.equal(r.rascunho.cartaoId, 'c3'); assert.equal(r.rascunho.categoria, 'Saúde');
  r = I('bom dia'); assert.equal(r.intencao, null);
});

test('competência das faturas', () => {
  // fecha dia 3, vence dia 10 (mesmo mês)
  assert.equal(competenciaFatura('2026-12-02', 3, 10), '2026-12');
  assert.equal(competenciaFatura('2026-12-03', 3, 10), '2027-01'); // no dia do fechamento -> próxima
  // fecha dia 25, vence dia 5 (mês seguinte)
  assert.equal(competenciaFatura('2026-12-09', 25, 5), '2027-01');
  assert.equal(competenciaFatura('2026-12-26', 25, 5), '2027-02');
  assert.equal(fechamentoFatura('2027-01', 25, 5), '2026-12-25');
});

test('parcelas sem duplicar valor', () => {
  assert.deepEqual(dividirValor(80, 3), [26.68, 26.66, 26.66]);
  const ps = gerarParcelas({ valor: 80, parcelas: 3, data: '2026-12-09' }, cartoes[1]);
  assert.deepEqual(ps.map(p => p.competencia), ['2027-01', '2027-02', '2027-03']);
  assert.equal(ps.reduce((n, p) => n + Math.round(p.valor * 100), 0), 8000);
});

test('pagamento de fatura não cria despesa e libera limite', () => {
  const desp = [{ id: 'd1', mes: '2026-12', data: '2026-12-09', valor: 300, formaPagamento: 'credito', cartaoId: 'c2', categoria: 'Compras' }];
  const parc = gerarParcelas({ valor: 300, parcelas: 3, data: '2026-12-09' }, cartoes[1]).map((p, i) => ({ ...p, id: 'p' + i, despesaId: 'd1', cartaoId: 'c2', status: 'pendente' }));
  const pag = [{ id: 'g1', tipo: 'fatura', cartaoId: 'c2', competencia: '2027-01', valor: 100, data: '2027-01-05', mes: '2027-01' }];
  const fs = faturasDoCartao(cartoes[1], parc, pag, '2027-01-05');
  assert.equal(fs.find(f => f.competencia === '2027-01').status, 'paga');
  assert.equal(usoDoCartao(cartoes[1], parc, pag).usado, 200);
  const d = { despesas: desp, entradas: [], pagamentos: pag, contas: [], parcelas: parc, cartoes, fechamentos: [] };
  assert.equal(resumoDoMes(d, '2026-12').totalDespesas, 300);
  assert.equal(resumoDoMes(d, '2027-01').totalDespesas, 0); // pagar a fatura não gera despesa
  assert.equal(resumoDoMes(d, '2027-01').totalFaturasPagas, 100);
});

test('retenção de 90 dias: só com fechamento confirmado e sem pendências', () => {
  const hoje = '2026-12-09';
  const exp = '2026-10-01T00:00:00.000Z', alt = '2026-08-31T00:00:00.000Z';
  const d = {
    despesas: [
      { id: 'velha', mes: '2026-08', data: '2026-08-10', valor: 10, formaPagamento: 'pix', atualizadoEm: alt },
      { id: 'velhaCred', mes: '2026-08', data: '2026-08-11', valor: 90, formaPagamento: 'credito', cartaoId: 'c1', atualizadoEm: alt },
      { id: 'nova', mes: '2026-12', data: '2026-12-01', valor: 5, formaPagamento: 'pix', atualizadoEm: alt },
      { id: 'semFech', mes: '2026-07', data: '2026-07-10', valor: 7, formaPagamento: 'pix', atualizadoEm: alt },
    ],
    parcelas: [{ id: 'pp', despesaId: 'velhaCred', cartaoId: 'c1', competencia: '2027-01', status: 'pendente', valor: 30 }],
    entradas: [{ id: 'e1', mes: '2026-08', data: '2026-08-05', valor: 100, atualizadoEm: alt }],
    contas: [{ id: 'k1', status: 'pendente', vencimento: '2026-08-01' }, { id: 'k2', status: 'paga', dataPagamento: '2026-08-02', atualizadoEm: alt }],
    pagamentos: [{ id: 'g2', tipo: 'conta', contaId: 'k2', data: '2026-08-02', mes: '2026-08', atualizadoEm: alt }],
    comprasParceladas: [],
    fechamentos: [{ mes: '2026-08', confirmado: true, dataExportacao: exp }, { mes: '2026-07', confirmado: false, dataExportacao: exp }],
  };
  const a = avaliarRetencao(d, hoje);
  assert.deepEqual(a.excluir.despesas, ['velha']);
  assert.deepEqual(a.excluir.entradas, ['e1']);
  assert.deepEqual(a.excluir.contas, ['k2']);
  assert.deepEqual(a.excluir.pagamentos, ['g2']);
  assert.equal(a.protegidos.contasPendentes, 1);
  assert.equal(a.protegidos.comprasComPendencia, 1);
  assert.equal(a.aguardando['2026-07'], 1);
  // registro alterado depois da exportação não sai
  d.entradas[0].atualizadoEm = '2026-11-01T00:00:00.000Z';
  assert.deepEqual(avaliarRetencao(d, hoje).excluir.entradas, []);
});

test('xlsx e nomes de arquivo', () => {
  assert.equal(nomeArquivoMes('2026-12'), 'Gastos_Dezembro_2026');
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
  const b = criarXlsx([{ nome: 'RESUMO', linhas: [['a', 1]] }]);
  assert.equal(b[0], 0x50); assert.equal(b[1], 0x4b);
});
