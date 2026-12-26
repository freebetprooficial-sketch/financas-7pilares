// Lógica pura do app: meses 'AAAA-MM', valores, parcelas e totais.

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho',
  'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const partes = (mes) => mes.split('-').map(Number);
const pad = (n) => String(n).padStart(2, '0');

export function addMes(mes, n) {
  const [a, m] = partes(mes);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

export function diffMeses(a, b) {
  const [a1, m1] = partes(a);
  const [a2, m2] = partes(b);
  return (a2 - a1) * 12 + (m2 - m1);
}

export const rangeMeses = (inicio, qtd) => Array.from({ length: qtd }, (_, i) => addMes(inicio, i));

export const mesAtual = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export function nomeMes(mes) {
  const [a, m] = partes(mes);
  return `${MESES[m - 1]} ${a}`;
}

export function fimItem(item) {
  if (item.parcelas && item.inicio) {
    return addMes(item.inicio, item.parcelas.total - item.parcelas.numeroInicial);
  }
  return item.fim || null;
}

const dentro = (item, mes) => {
  if (!item.inicio || mes < item.inicio) return false;
  const fim = fimItem(item);
  return !fim || mes <= fim;
};

export function parcelaDoMes(item, mes) {
  if (!item.parcelas || !dentro(item, mes)) return null;
  return { numero: item.parcelas.numeroInicial + diffMeses(item.inicio, mes), total: item.parcelas.total };
}

export function valorDoMes(item, mes) {
  const v = item.valores?.[mes];
  if (v !== undefined && v !== null) return v;
  if (item.valorPadrao === null || item.valorPadrao === undefined) return null;
  return dentro(item, mes) ? item.valorPadrao : null;
}

export function itensDoMes(itens, mes, tipo) {
  return itens
    .filter((i) => i.tipo === tipo && !i.negociar)
    .map((item) => ({ item, valor: valorDoMes(item, mes), parcela: parcelaDoMes(item, mes), pago: !!item.pagos?.[mes] }))
    .filter((r) => r.valor !== null)
    .sort((a, b) => (a.item.dia ?? 99) - (b.item.dia ?? 99));
}

const centavos = (n) => Math.round(n * 100) / 100;
const soma = (rs) => centavos(rs.reduce((s, r) => s + r.valor, 0));

export function totaisDoMes(itens, mes, lancamentos = []) {
  const avulsos = lancamentosDoMes(lancamentos, mes);
  const entradas = soma([...itensDoMes(itens, mes, 'entrada'), ...avulsos.filter((l) => l.tipo === 'entrada')]);
  const saidas = soma([...itensDoMes(itens, mes, 'saida'), ...avulsos.filter((l) => l.tipo === 'saida')]);
  return { entradas, saidas, sobra: centavos(entradas - saidas) };
}

export function dataVencimento(item, mes) {
  const [a, m] = partes(mes);
  const ultimo = new Date(a, m, 0).getDate();
  return new Date(a, m - 1, Math.min(item.dia || ultimo, ultimo));
}

export function proximosVencimentos(itens, mes, hoje = new Date()) {
  const dia0 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return itensDoMes(itens, mes, 'saida')
    .filter((r) => !r.pago)
    .map(({ item, valor }) => {
      const data = dataVencimento(item, mes);
      return { item, valor, data, atrasado: data < dia0 };
    });
}

export function parseValorBR(txt) {
  let s = String(txt ?? '').replace(/R\$|\s/g, '');
  if (!/^-?[\d.,]+$/.test(s)) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) ? centavos(n) : null;
}

const fmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const formatBRL = (n) => fmt.format(n);

// Ao editar um parcelado: mantém o início original e recalcula a numeração inicial.
// Só move o início para refMes se a nova numeração cairia antes da parcela 1.
export function reancorarParcelas(existente, refMes, numeroEmRef) {
  if (existente?.parcelas && existente.inicio) {
    const numeroInicial = numeroEmRef - diffMeses(existente.inicio, refMes);
    if (numeroInicial >= 1) return { inicio: existente.inicio, numeroInicial };
  }
  return { inicio: refMes, numeroInicial: numeroEmRef };
}

// Grava o valor atual nos meses anteriores a `mes`, para que mudar o valor padrão não reescreva o passado.
export function congelarAntes(item, mes) {
  if (!item.inicio || item.inicio >= mes) return item;
  for (let m = item.inicio; m < mes; m = addMes(m, 1)) {
    if (item.valores[m] === undefined) {
      const v = valorDoMes(item, m);
      if (v !== null) item.valores[m] = v;
    }
  }
  return item;
}

/* ---------- Lançamentos rápidos ("gastei 30,00 padaria camponesa") ---------- */

const PALAVRAS_ENTRADA = ['recebi', 'ganhei', 'entrou', 'entrada', 'vendi', 'caiu', 'recebido'];
const PALAVRAS_VERBO = ['gastei', 'paguei', 'comprei', 'abasteci', 'almocei', 'jantei', 'lanchei', 'tomei', 'peguei', 'fiz', 'fui', 'gasto', 'gastos', 'saida', 'saída', 'pagamento', ...PALAVRAS_ENTRADA];
const PALAVRAS_RECHEIO = ['na', 'no', 'em', 'com', 'de', 'da', 'do', 'pra', 'para', 'pro', 'um', 'uma', 'reais', 'real', 'conto', 'contos', 'e'];
const isoDia = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parseLancamento(texto, hoje = new Date()) {
  let s = ` ${String(texto ?? '').trim()} `;
  const valorRe = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i;
  const m = s.match(valorRe);
  if (!m) return null;
  const valor = parseValorBR(m[1]);
  if (!valor || valor <= 0) return null;
  s = s.replace(m[0], ' ');

  let dias = 0;
  if (/\banteontem\b/i.test(s)) dias = 2;
  else if (/\bontem\b/i.test(s)) dias = 1;
  s = s.replace(/\b(anteontem|ontem|hoje)\b/gi, ' ');
  const data = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - dias);

  const palavras = s.split(/\s+/).filter(Boolean);
  const tipo = palavras.some((p) => PALAVRAS_ENTRADA.includes(p.toLowerCase())) ? 'entrada' : 'saida';
  const resto = palavras.filter((p) => !PALAVRAS_VERBO.includes(p.toLowerCase()));
  while (resto.length && PALAVRAS_RECHEIO.includes(resto[0].toLowerCase())) resto.shift();
  while (resto.length && PALAVRAS_RECHEIO.includes(resto[resto.length - 1].toLowerCase())) resto.pop();
  let descricao = resto.join(' ');
  descricao = descricao
    ? descricao.charAt(0).toUpperCase() + descricao.slice(1)
    : tipo === 'saida' ? 'Gasto avulso' : 'Entrada avulsa';
  return { tipo, valor, descricao, data: isoDia(data) };
}

export const lancamentosDoMes = (lancamentos = [], mes) =>
  [...lancamentos].reverse().filter((l) => l.data.startsWith(mes)).sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));

/* ---------- Categorias automáticas ---------- */

export const CATEGORIAS_GASTO = ['Alimentação', 'Mercado', 'Transporte', 'Combustível', 'Casa', 'Saúde', 'Compras',
  'Lazer', 'Assinaturas', 'Cuidados pessoais', 'Pets', 'Educação', 'Outros'];
export const CATEGORIAS_ENTRADA = ['Recebimentos', 'Vendas', 'Outros'];

// palavra exata, ou prefixo quando termina em * (ex.: farmac* pega farmácia/farmacia)
const PALAVRAS_CATEGORIA = {
  'Alimentação': ['padaria', 'restaura*', 'lanch*', 'ifood', 'pizza*', 'cafe', 'cafeteria', 'acai', 'almoco', 'jantar',
    'hamburg*', 'burger', 'mcdonalds', 'bk', 'subway', 'sorvete*', 'doceria', 'confeitaria', 'pastel*', 'churras*',
    'marmita', 'comida', 'delivery', 'rappi', 'boteco', 'cerveja', 'bar', 'salgado*', 'japones', 'sushi', 'esfiha'],
  'Mercado': ['mercado', 'supermerc*', 'atacad*', 'assai', 'carrefour', 'feira', 'hortifruti', 'sacolao', 'acougue',
    'mercearia', 'extra', 'pao de acucar', 'dia'],
  'Transporte': ['uber', '99', 'taxi', 'onibus', 'metro', 'estaciona*', 'pedagio', 'passagem', 'brt', 'trem', 'cabify', 'indriver'],
  'Combustível': ['posto', 'gasolina', 'etanol', 'alcool', 'diesel', 'combust*', 'abastec*', 'shell', 'ipiranga', 'gnv'],
  'Casa': ['aluguel', 'luz', 'energia', 'agua', 'gas', 'internet', 'condominio', 'iptu', 'reforma', 'material de construcao',
    'moveis', 'limpeza', 'diarista', 'faxina', 'cemig', 'copasa'],
  'Saúde': ['farmac*', 'drogaria', 'remedi*', 'medic*', 'dentista', 'exame*', 'hospital', 'consulta', 'clinica',
    'plano de saude', 'unimed', 'psicolog*', 'drogasil', 'pacheco', 'araujo'],
  'Compras': ['shopee', 'amazon', 'mercado livre', 'shein', 'aliexpress', 'magalu', 'roupa*', 'loja', 'tenis', 'presente*', 'americanas', 'renner'],
  'Lazer': ['cinema', 'show', 'viagem', 'hotel', 'airbnb', 'ingresso*', 'festa', 'parque', 'jogo', 'balada', 'praia'],
  'Assinaturas': ['netflix', 'spotify', 'disney', 'hbo', 'prime video', 'youtube', 'assinatura', 'claude', 'chatgpt',
    'railway', 'elevenlabs', 'icloud', 'google one', 'deezer', 'globoplay'],
  'Cuidados pessoais': ['barbearia', 'barbeiro', 'cabelo', 'cabeleireir*', 'salao', 'manicure', 'academia', 'perfume*', 'cosmetico*', 'estetica'],
  'Pets': ['pet', 'petshop', 'racao', 'veterinari*', 'cachorro', 'gato', 'banho e tosa'],
  'Educação': ['curso*', 'livro*', 'escola', 'faculdade', 'mensalidade', 'material escolar', 'udemy', 'apostila'],
};

export const normalizarTexto = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

// expressões mais longas primeiro, para "mercado livre" ganhar de "mercado"
const REGRAS_PALAVRAS = Object.entries(PALAVRAS_CATEGORIA)
  .flatMap(([cat, ps]) => ps.map((p) => [p, cat]))
  .sort((a, b) => b[0].replace('*', '').length - a[0].replace('*', '').length);

function casa(texto, palavra) {
  const toks = texto.split(' ');
  if (palavra.includes(' ')) return ` ${texto} `.includes(` ${palavra} `);
  if (palavra.endsWith('*')) return toks.some((t) => t.startsWith(palavra.slice(0, -1)));
  return toks.includes(palavra);
}

export function categorizar(descricao, tipo, regras = {}) {
  const t = normalizarTexto(descricao);
  const chaves = Object.keys(regras).sort((a, b) => b.length - a.length);
  const regra = chaves.find((k) => t === k || t.startsWith(`${k} `));
  if (regra) return regras[regra];
  if (tipo === 'entrada') return t.split(' ').some((x) => x.startsWith('vend')) ? 'Vendas' : 'Recebimentos';
  const achou = REGRAS_PALAVRAS.find(([p]) => casa(t, p));
  return achou ? achou[1] : 'Outros';
}

export function gastosPorCategoria(lancamentos = [], mes) {
  const tot = {};
  lancamentosDoMes(lancamentos, mes).filter((l) => l.tipo === 'saida').forEach((l) => {
    const c = l.categoria || 'Outros';
    tot[c] = (tot[c] || 0) + l.valor;
  });
  return Object.entries(tot).map(([categoria, total]) => ({ categoria, total: centavos(total) }))
    .sort((a, b) => b.total - a.total);
}
