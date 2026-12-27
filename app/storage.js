// Salvar no aparelho (localStorage) e backup (JSON / CSV).
import { estadoVazio } from './seed.js?v=1798390186';
import { normalizarDecisoes } from './decisoes.js?v=1798390186';
import { normalizarCaixa } from './caixa.js?v=1798390186';
import { valorDoMes, totaisDoMes, nomeMes, lancamentosDoMes, categorizar, normalizarTexto } from './logic.js?v=1798390186';

export const CHAVE = 'g7p-financas-v1';

export function validarEstado(obj) {
  if (!obj || typeof obj !== 'object') return { ok: false, erro: 'Arquivo vazio ou ilegível.' };
  if (obj.versao !== 1 || !Array.isArray(obj.itens)) return { ok: false, erro: 'Não é um backup deste app.' };
  if (obj.lancamentos !== undefined && !Array.isArray(obj.lancamentos)) return { ok: false, erro: 'Lista de lançamentos inválida.' };
  for (const i of obj.itens) {
    if (!i || typeof i.id !== 'string' || typeof i.nome !== 'string' || !['saida', 'entrada'].includes(i.tipo)) {
      return { ok: false, erro: 'O backup tem itens com formato inválido.' };
    }
  }
  return { ok: true };
}

const objeto = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
const numOuNull = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null);
const mesOuNull = (m) => (typeof m === 'string' && /^\d{4}-\d{2}$/.test(m) ? m : null);

const contasItem = (o, ids) => {
  const r = {};
  Object.entries(objeto(o)).forEach(([m, c]) => { if (mesOuNull(m) && ids.has(c)) r[m] = c; });
  return r;
};

// Garante que cada item tem todos os campos com os tipos certos (backups antigos ou editados à mão).
export function normalizarEstado(obj) {
  const caixa = normalizarCaixa(obj);
  const itens = obj.itens.map((i) => {
    const dia = Number(i.dia);
    const p = i.parcelas;
    const parcelas = p && Number.isInteger(p.total) && Number.isInteger(p.numeroInicial) && p.total >= 1 && p.numeroInicial >= 1
      ? { total: p.total, numeroInicial: p.numeroInicial } : null;
    const valores = {};
    Object.entries(objeto(i.valores)).forEach(([m, v]) => { if (mesOuNull(m) && numOuNull(v) !== null) valores[m] = v; });
    const pagos = {};
    Object.entries(objeto(i.pagos)).forEach(([m, v]) => { if (mesOuNull(m) && v) pagos[m] = true; });
    return {
      id: i.id, tipo: i.tipo, nome: i.nome,
      grupo: typeof i.grupo === 'string' ? i.grupo : 'Outros',
      dia: Number.isInteger(dia) && dia >= 1 && dia <= 31 && i.dia !== null && i.dia !== '' ? dia : null,
      nota: typeof i.nota === 'string' ? i.nota : '',
      valorPadrao: numOuNull(i.valorPadrao), inicio: mesOuNull(i.inicio), fim: mesOuNull(i.fim),
      parcelas, valores, pagos, negociar: i.negociar === true, contas: contasItem(i.contas, caixa.ids),
    };
  });
  const regras = {};
  Object.entries(objeto(obj.regras)).forEach(([k, v]) => { if (typeof v === 'string' && v) regras[normalizarTexto(k)] = v; });
  const diaOk = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const lancamentos = (obj.lancamentos || [])
    .filter((l) => l && typeof l.id === 'string' && diaOk(l.data) && ['saida', 'entrada'].includes(l.tipo)
      && numOuNull(l.valor) !== null && l.valor > 0)
    .map((l) => {
      const descricao = typeof l.descricao === 'string' ? l.descricao : '';
      const categoria = typeof l.categoria === 'string' && l.categoria ? l.categoria : categorizar(descricao, l.tipo, regras);
      return { id: l.id, data: l.data, tipo: l.tipo, valor: l.valor, descricao, categoria, ...(caixa.ids.has(l.conta) ? { conta: l.conta } : {}) };
    });
  return { versao: 1, itens, lancamentos, regras, decisoes: normalizarDecisoes(obj.decisoes), contas: caixa.contas, movimentos: caixa.movimentos };
}

export function carregar(storage = globalThis.localStorage, inicial = estadoVazio()) {
  try {
    const obj = JSON.parse(storage.getItem(CHAVE));
    if (validarEstado(obj).ok) return normalizarEstado(obj);
  } catch { /* cai para os dados iniciais */ }
  salvar(inicial, storage);
  return inicial;
}

export function salvar(estado, storage = globalThis.localStorage) {
  storage.setItem(CHAVE, JSON.stringify(estado));
}

export const exportarJSON = (estado) => JSON.stringify(estado, null, 2);

export function importarJSON(txt) {
  let obj;
  try { obj = JSON.parse(txt); } catch { throw new Error('Este arquivo não é um backup válido (JSON ilegível).'); }
  const v = validarEstado(obj);
  if (!v.ok) throw new Error(`Este arquivo não é um backup válido: ${v.erro}`);
  return normalizarEstado(obj);
}

const num = (n) => (n === null || n === undefined ? '' : n.toFixed(2).replace('.', ','));
const cel = (s) => (/[;"\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s ?? ''));

export function exportarCSV(estado, meses) {
  const linhas = [['Tipo', 'Grupo', 'Item', 'Dia', ...meses.map(nomeMes)]];
  for (const tipo of ['saida', 'entrada']) {
    for (const i of estado.itens.filter((x) => x.tipo === tipo && !x.negociar)) {
      linhas.push([tipo === 'saida' ? 'Saída' : 'Entrada', i.grupo, i.nome, i.dia ?? '',
        ...meses.map((m) => num(valorDoMes(i, m)))]);
    }
  }
  const avulso = (tipo) => meses.map((m) => {
    const v = lancamentosDoMes(estado.lancamentos, m).filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0);
    return v ? num(Math.round(v * 100) / 100) : '';
  });
  linhas.push(['Saída', 'Avulsos', 'Gastos avulsos', '', ...avulso('saida')]);
  linhas.push(['Entrada', 'Avulsos', 'Entradas avulsas', '', ...avulso('entrada')]);
  const tot = meses.map((m) => totaisDoMes(estado.itens, m, estado.lancamentos));
  linhas.push(['Total saídas', '', '', '', ...tot.map((t) => num(t.saidas))]);
  linhas.push(['Total entradas', '', '', '', ...tot.map((t) => num(t.entradas))]);
  linhas.push(['Sobra', '', '', '', ...tot.map((t) => num(t.sobra))]);
  return linhas.map((l) => l.map(cel).join(';')).join('\n') + '\n';
}

// Junta um backup ao que já existe, sem apagar nada: entra só o que tem id novo.
export function mesclarEstado(atual, novo) {
  const faltando = (lista, extra) => {
    const ids = new Set(lista.map((x) => x.id));
    return extra.filter((x) => !ids.has(x.id));
  };
  const add = {
    itens: faltando(atual.itens, novo.itens),
    lancamentos: faltando(atual.lancamentos, novo.lancamentos),
    decisoes: faltando(atual.decisoes || [], novo.decisoes || []),
    contas: faltando(atual.contas || [], novo.contas || []),
    movimentos: faltando(atual.movimentos || [], novo.movimentos || []),
  };
  return {
    estado: {
      ...atual,
      itens: [...atual.itens, ...add.itens],
      lancamentos: [...atual.lancamentos, ...add.lancamentos],
      decisoes: [...(atual.decisoes || []), ...add.decisoes],
      contas: [...(atual.contas || []), ...add.contas],
      movimentos: [...(atual.movimentos || []), ...add.movimentos],
      regras: { ...novo.regras, ...atual.regras },
    },
    novos: add.itens.length + add.lancamentos.length + add.decisoes.length + add.contas.length + add.movimentos.length,
    nomes: [...add.itens.map((i) => i.nome), ...add.contas.map((c) => `conta ${c.nome}`)],
  };
}
