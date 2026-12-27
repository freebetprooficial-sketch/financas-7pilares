// Grupos e estado vazio (público). Os dados da planilha ficam em dados-planilha.js, que não é publicado.
export const GRUPOS_SAIDA = ['Cartões', 'Financiamentos', 'Contas fixas', 'Parcelamentos'];
export const GRUPOS_ENTRADA = ['Negócios', 'Rev Share', 'Afiliados', 'Outros'];

export const estadoVazio = () => ({ versao: 1, itens: [], lancamentos: [], regras: {}, decisoes: [], contas: [], movimentos: [] });
