// Fluxo de caixa: contas (bancos, cripto, plataformas, a receber), saldos e previsto x realizado.
// O saldo é sempre CALCULADO (nunca guardado), para não contar nada duas vezes:
//   saldo = ajustes/transferências (movimentos) + lançamentos com conta + contas fixas pagas/recebidas com conta.
import { valorDoMes, normalizarTexto } from './logic.js?v=1798390186';

export const TIPOS_CONTA = {
  banco: 'Bancos',
  cripto: 'Cripto',
  plataforma: 'Plataformas e casas',
  receber: 'A receber',
  outros: 'Outros (pessoas e demais)',
};

const novoId = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const r2 = (n) => Math.round(n * 100) / 100;

export function novaConta({ nome, tipo = 'banco' }) {
  return { id: novoId('c'), nome: String(nome || '').trim(), tipo: TIPOS_CONTA[tipo] ? tipo : 'banco' };
}

// Ajuste: diferença entre o saldo real informado e o calculado.
export function movimentoAjuste(estado, contaId, saldoReal, data) {
  const dif = r2(saldoReal - saldoConta(estado, contaId));
  if (!dif) return null;
  return { id: novoId('m'), data, conta: contaId, valor: dif, tipo: 'ajuste', descricao: 'Ajuste de saldo' };
}

export function movimentosTransferencia(de, para, valor, data, descricao = 'Transferência') {
  const par = novoId('t');
  return [
    { id: `${par}-s`, data, conta: de, valor: -r2(valor), tipo: 'transferencia', descricao, par },
    { id: `${par}-e`, data, conta: para, valor: r2(valor), tipo: 'transferencia', descricao, par },
  ];
}

// Momento de criação a partir do id (ex.: "l-mjx1k2" → Date.now em base 36); serve para ordenar o mesmo dia.
export function ordem(id) {
  const n = parseInt(String(id).split(/[-:]/)[1], 36);
  return Number.isFinite(n) && n > 1e12 && n < 1e13 ? n : 0;
}

// Extrato da conta: todas as movimentações que mexem no saldo, mais recentes primeiro.
export function extrato(estado, contaId) {
  const linhas = [];
  for (const m of estado.movimentos || []) {
    if (m.conta === contaId) linhas.push({ id: m.id, data: m.data, valor: m.valor, descricao: m.descricao, origem: m.tipo });
  }
  for (const l of estado.lancamentos || []) {
    if (l.conta === contaId) linhas.push({ id: l.id, data: l.data, valor: l.tipo === 'entrada' ? l.valor : -l.valor, descricao: l.descricao, origem: 'lancamento' });
  }
  for (const i of estado.itens || []) {
    for (const [mes, c] of Object.entries(i.contas || {})) {
      if (c !== contaId || !i.pagos?.[mes]) continue;
      const v = valorDoMes(i, mes);
      if (v === null) continue;
      const dia = String(Math.min(i.dia || 1, 28)).padStart(2, '0');
      linhas.push({ id: `${i.id}:${mes}`, data: `${mes}-${dia}`, valor: i.tipo === 'entrada' ? v : -v, descricao: i.nome, origem: 'item' });
    }
  }
  return linhas.sort((a, b) => b.data.localeCompare(a.data) || ordem(b.id) - ordem(a.id));
}

export const saldoConta = (estado, contaId) => r2(extrato(estado, contaId).reduce((s, l) => s + l.valor, 0));

export function resumoCaixa(estado) {
  const contas = (estado.contas || []).map((c) => ({ ...c, saldo: saldoConta(estado, c.id) }));
  const soma = (f) => r2(contas.filter(f).reduce((s, c) => s + c.saldo, 0));
  return {
    contas,
    disponivel: soma((c) => c.tipo !== 'receber'),
    aReceber: soma((c) => c.tipo === 'receber'),
    total: soma(() => true),
  };
}

// Receitas previstas do mês (itens de entrada) separadas em já recebidas e ainda por receber.
export function previstoDoMes(itens, mes) {
  const linhas = itens
    .filter((i) => i.tipo === 'entrada' && !i.negociar)
    .map((i) => ({ item: i, valor: valorDoMes(i, mes), recebido: !!i.pagos?.[mes], conta: i.contas?.[mes] || null }))
    .filter((l) => l.valor !== null && l.valor > 0);
  const soma = (f) => r2(linhas.filter(f).reduce((s, l) => s + l.valor, 0));
  return { linhas, previsto: soma(() => true), recebido: soma((l) => l.recebido), falta: soma((l) => !l.recebido) };
}

// Acha a conta citada no texto ("recebi 500 hotmart" → Hotmart). O nome mais longo vence.
export function detectarConta(texto, contas) {
  const t = ` ${normalizarTexto(texto).replace(/[^a-z0-9]+/g, ' ')} `;
  let melhor = null;
  for (const c of contas || []) {
    const n = normalizarTexto(c.nome).replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
    if (n && t.includes(` ${n} `) && (!melhor || n.length > melhor.n.length)) melhor = { c, n };
  }
  return melhor?.c || null;
}

export function normalizarCaixa(obj) {
  const contas = (Array.isArray(obj.contas) ? obj.contas : [])
    .filter((c) => c && typeof c.id === 'string' && typeof c.nome === 'string' && c.nome.trim())
    .map((c) => ({ id: c.id, nome: c.nome.trim().slice(0, 60), tipo: TIPOS_CONTA[c.tipo] ? c.tipo : 'banco' }));
  const ids = new Set(contas.map((c) => c.id));
  const movimentos = (Array.isArray(obj.movimentos) ? obj.movimentos : [])
    .filter((m) => m && typeof m.id === 'string' && ids.has(m.conta) && typeof m.valor === 'number' && Number.isFinite(m.valor)
      && typeof m.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.data))
    .map((m) => ({ id: m.id, data: m.data, conta: m.conta, valor: r2(m.valor), tipo: m.tipo === 'transferencia' ? 'transferencia' : 'ajuste',
      descricao: typeof m.descricao === 'string' ? m.descricao.slice(0, 120) : '', ...(typeof m.par === 'string' ? { par: m.par } : {}) }));
  return { contas, movimentos, ids };
}
