// Pilar Pesquisa — Decisão de Compra. Toda compra passa por: Decisão -> Pesquisa -> Análise -> Veredito.
// Funções puras (testadas em tests/decisoes.test.js).

export const ETAPAS = [
  { id: 'decisao', nome: 'Decisão', desc: 'O que, por quê e quanto posso gastar' },
  { id: 'pesquisa', nome: 'Pesquisa', desc: 'Opções reais, preços e alternativas' },
  { id: 'analise', nome: 'Análise', desc: 'Notas por critério e impacto no mês' },
  { id: 'veredito', nome: 'Veredito', desc: 'Comprar, esperar ou desistir' },
];

export const STATUS = {
  aberta: 'Em andamento',
  comprado: 'Comprado',
  esperar: 'Esperando',
  desistiu: 'Desistiu',
};

// Critérios padrão (peso 1 a 5). O usuário pode mudar os pesos.
export const CRITERIOS_PADRAO = [
  { id: 'custo', nome: 'Custo total (preço + manutenção)', peso: 5 },
  { id: 'necessidade', nome: 'Resolve a necessidade', peso: 5 },
  { id: 'qualidade', nome: 'Qualidade e durabilidade', peso: 4 },
  { id: 'garantia', nome: 'Garantia e suporte', peso: 3 },
  { id: 'reputacao', nome: 'Reputação do vendedor', peso: 3 },
  { id: 'revenda', nome: 'Valor de revenda', peso: 2 },
];

export const URGENCIAS = { baixa: 'Pode esperar', media: 'Neste mês', alta: 'Urgente' };

const novoId = () => (globalThis.crypto?.randomUUID?.() ?? `d${Date.now()}${Math.random().toString(16).slice(2)}`);

export function novaDecisao({ titulo, motivo = '', orcamento = null, urgencia = 'media', requisitos = '' }, hoje = new Date().toISOString().slice(0, 10)) {
  return {
    id: novoId(), criado: hoje, titulo: String(titulo || '').trim(), motivo, orcamento, requisitos,
    urgencia: URGENCIAS[urgencia] ? urgencia : 'media',
    criterios: CRITERIOS_PADRAO.map((c) => ({ ...c })),
    opcoes: [], analiseIA: '', status: 'aberta', escolha: null, decididoEm: null, revisarEm: null, lancamentoId: null,
  };
}

export function novaOpcao({ nome, preco = null, link = '', obs = '' }) {
  return { id: novoId(), nome: String(nome || '').trim(), preco, link, obs, notas: {}, eliminada: false };
}

// Nota ponderada de 0 a 100 (cada critério recebe 0 a 10; ignora critérios sem nota). null se nenhuma nota.
// Opção eliminada (não atende requisito obrigatório) vale 0.
export function notaOpcao(opcao, criterios) {
  if (opcao.eliminada) return 0;
  let soma = 0, pesos = 0;
  for (const c of criterios) {
    const n = opcao.notas?.[c.id];
    if (typeof n === 'number' && Number.isFinite(n) && c.peso > 0) { soma += n * c.peso; pesos += c.peso; }
  }
  return pesos ? Math.round((soma / pesos) * 10) : null;
}

// Faixa de recomendação (sugestão de ChatGPT + Grok).
export function faixa(nota) {
  if (nota === null || nota === undefined) return null;
  if (nota >= 75) return { id: 'comprar', nome: 'Comprar, se couber no orçamento' };
  if (nota >= 60) return { id: 'negociar', nome: 'Negociar ou adiar' };
  return { id: 'nao', nome: 'Não comprar' };
}

export function ranking(decisao) {
  return decisao.opcoes
    .map((o) => ({ opcao: o, nota: notaOpcao(o, decisao.criterios) }))
    .sort((a, b) => (b.nota ?? -1) - (a.nota ?? -1) || (a.opcao.preco ?? Infinity) - (b.opcao.preco ?? Infinity));
}

// Em que etapa a decisão está agora.
export function etapaAtual(d) {
  if (d.status !== 'aberta') return 'veredito';
  if (!d.titulo || !d.motivo) return 'decisao';
  if (d.opcoes.length < 2) return 'pesquisa';
  if (d.opcoes.some((o) => !o.eliminada && notaOpcao(o, d.criterios) === null)) return 'analise';
  return 'veredito';
}

// Impacto do preço na sobra do mês. sobra = entradas - saídas do mês.
export function impactoNoMes(preco, sobra) {
  if (typeof preco !== 'number' || !Number.isFinite(preco)) return null;
  const depois = Math.round((sobra - preco) * 100) / 100;
  const pct = sobra > 0 ? Math.round((preco / sobra) * 1000) / 10 : null;
  let nivel;
  if (depois < 0) nivel = 'estoura';
  else if (pct !== null && pct > 30) nivel = 'pesado';
  else nivel = 'cabe';
  return { depois, pct, nivel };
}

// Alertas objetivos antes de comprar.
export function alertas(d, sobra) {
  const out = [];
  if (d.opcoes.length < 2) out.push('Compare pelo menos 2 opções antes de decidir.');
  const melhor = ranking(d)[0];
  const preco = melhor?.opcao.preco;
  if (typeof d.orcamento === 'number' && typeof preco === 'number' && preco > d.orcamento) {
    out.push('A opção mais bem avaliada passa do orçamento que você definiu.');
  }
  const imp = impactoNoMes(preco, sobra);
  if (imp?.nivel === 'estoura') out.push('Comprar agora deixa o mês no vermelho.');
  else if (imp?.nivel === 'pesado') out.push(`Esta compra consome ${String(imp.pct).replace('.', ',')}% da sobra do mês.`);
  if (melhor?.nota !== null && melhor?.nota !== undefined && melhor.nota < 60) out.push('Nenhuma opção passou de 60 pontos: o melhor agora é não comprar.');
  if (d.urgencia === 'baixa') out.push('Não é urgente: vale esperar uma promoção ou considerar usado/aluguel.');
  return out;
}

const brl = (n) => (typeof n === 'number' ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'não definido');

// Prompt para a IA pesquisadora (ChatGPT / Grok / Claude com acesso à web).
export function promptPesquisa(d, sobra, hoje = new Date().toISOString().slice(0, 10)) {
  const opcoes = d.opcoes.length
    ? d.opcoes.map((o) => `- ${o.nome}${typeof o.preco === 'number' ? ` (vi por ${brl(o.preco)})` : ''}${o.link ? ` ${o.link}` : ''}`).join('\n')
    : '- (ainda não tenho opções — encontre as melhores)';
  const [a, m, dd] = hoje.split('-');
  return `Você é o pesquisador de compras do Grupo 7 Pilares. Mercado: Brasil. Moeda: R$. Data de hoje: ${dd}/${m}/${a}.
Pesquise na internet (lojas, marketplaces e classificados) ANTES de responder.

O QUE QUERO COMPRAR: ${d.titulo}
PARA QUÊ / PROBLEMA QUE RESOLVE: ${d.motivo || 'não informado'}
ORÇAMENTO MÁXIMO: ${brl(d.orcamento)}
URGÊNCIA: ${URGENCIAS[d.urgencia]}
REQUISITOS OBRIGATÓRIOS: ${d.requisitos || 'nenhum informado'}
SOBRA DO MEU MÊS: ${brl(sobra)}
OPÇÕES QUE JÁ VI:
${opcoes}

ENTREGUE, nesta ordem:
1. De 3 a 5 opções REAIS. Para cada uma: loja/vendedor, link direto, preço à vista e parcelado, frete, garantia, prazo de entrega e a data da consulta.
2. Custo total em 12 meses: preço + frete + instalação + manutenção + consumíveis − valor de revenda. Diga as premissas.
3. Alternativas: usado, aluguel, versão mais simples ou esperar (existe promoção prevista?).
4. Tabela de notas de 0 a 10 por critério: ${d.criterios.map((c) => `${c.nome} (peso ${c.peso})`).join('; ')}. Opção que não atende um requisito obrigatório = ELIMINADA.
5. Riscos: golpe, vendedor sem reputação, preço fora da média, nota fiscal.
6. Veredito: COMPRAR (qual e onde), NEGOCIAR, ESPERAR (até quando) ou NÃO COMPRAR, com o motivo em 2 linhas.
Regras: separe fato confirmado de estimativa; preço sem fonte = "não confirmado"; não invente números; cite as fontes.`;
}

export const linkChatGPT = (prompt) => `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
export const linkGrok = (prompt) => `https://grok.com/?q=${encodeURIComponent(prompt)}`;

// Normaliza decisões vindas do armazenamento/backup.
export function normalizarDecisoes(lista) {
  if (!Array.isArray(lista)) return [];
  const num = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : null);
  const str = (s) => (typeof s === 'string' ? s : '');
  return lista.filter((d) => d && typeof d.id === 'string' && typeof d.titulo === 'string').map((d) => {
    const criterios = Array.isArray(d.criterios) && d.criterios.length
      ? d.criterios.filter((c) => c && typeof c.id === 'string').map((c) => ({ id: c.id, nome: str(c.nome) || c.id, peso: Math.min(5, Math.max(0, num(c.peso) ?? 1)) }))
      : CRITERIOS_PADRAO.map((c) => ({ ...c }));
    const opcoes = (Array.isArray(d.opcoes) ? d.opcoes : []).filter((o) => o && typeof o.id === 'string').map((o) => {
      const notas = {};
      Object.entries(o.notas && typeof o.notas === 'object' ? o.notas : {}).forEach(([k, v]) => {
        if (num(v) !== null && v >= 0 && v <= 10) notas[k] = v;
      });
      return { id: o.id, nome: str(o.nome), preco: num(o.preco), link: str(o.link), obs: str(o.obs), notas, eliminada: o.eliminada === true };
    });
    return {
      id: d.id, criado: str(d.criado), titulo: d.titulo, motivo: str(d.motivo), orcamento: num(d.orcamento), requisitos: str(d.requisitos),
      urgencia: URGENCIAS[d.urgencia] ? d.urgencia : 'media', criterios, opcoes, analiseIA: str(d.analiseIA),
      status: STATUS[d.status] ? d.status : 'aberta',
      escolha: typeof d.escolha === 'string' ? d.escolha : null,
      decididoEm: typeof d.decididoEm === 'string' ? d.decididoEm : null,
      revisarEm: typeof d.revisarEm === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.revisarEm) ? d.revisarEm : null,
      lancamentoId: typeof d.lancamentoId === 'string' ? d.lancamentoId : null,
    };
  });
}
