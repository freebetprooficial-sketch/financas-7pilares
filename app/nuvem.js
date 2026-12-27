// Conta e sincronização com o servidor (Railway). Sem conta, o app continua funcionando só no aparelho.
export const API = 'https://api-production-2de62392.up.railway.app';
const CHAVE_SESSAO = 'g7p-sessao';

let sessao = null;
try { sessao = JSON.parse(localStorage.getItem(CHAVE_SESSAO)); } catch { sessao = null; }

export const logado = () => !!sessao?.token;
export const usuario = () => sessao?.usuario || null;

function guardar(s) {
  sessao = s;
  if (s) localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s)); else localStorage.removeItem(CHAVE_SESSAO);
}

async function chamar(caminho, { metodo = 'GET', corpo, timeout = 20000 } = {}) {
  let r;
  try {
    r = await fetch(API + caminho, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', ...(sessao?.token ? { Authorization: `Bearer ${sessao.token}` } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw Object.assign(new Error('Sem conexão com o servidor.'), { offline: true });
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && sessao) guardar(null);
  if (!r.ok) throw Object.assign(new Error(j.erro || `Erro ${r.status}`), { status: r.status, dados: j });
  return j;
}

export async function entrar(email, senha) {
  const j = await chamar('/auth/entrar', { metodo: 'POST', corpo: { email, senha } });
  guardar({ token: j.token, usuario: j.usuario, base: null });
  return j.usuario;
}

export async function cadastrar(nome, email, senha) {
  const j = await chamar('/auth/cadastro', { metodo: 'POST', corpo: { nome, email, senha } });
  guardar({ token: j.token, usuario: j.usuario, base: null });
  return j.usuario;
}

export function sair() { guardar(null); }

export async function baixar() {
  const j = await chamar('/dados');
  guardar({ ...sessao, base: j.atualizadoEm });
  return j.estado;
}

// Envia o estado. Se outro aparelho salvou antes, chama aoConflito(estadoDoServidor) e tenta de novo com o resultado.
export async function enviar(estado, aoConflito) {
  try {
    const j = await chamar('/dados', { metodo: 'PUT', corpo: { estado, base: sessao.base } });
    guardar({ ...sessao, base: j.atualizadoEm });
    return estado;
  } catch (e) {
    if (e.status !== 409) throw e;
    guardar({ ...sessao, base: e.dados.atualizadoEm });
    const junto = aoConflito(e.dados.estado);
    const j = await chamar('/dados', { metodo: 'PUT', corpo: { estado: junto, base: sessao.base } });
    guardar({ ...sessao, base: j.atualizadoEm });
    return junto;
  }
}

export async function pesquisarIA(pedido, criterios) {
  return chamar('/ia/pesquisa', { metodo: 'POST', corpo: { pedido, criterios: criterios.map((c) => ({ id: c.id, nome: c.nome })) }, timeout: 150000 });
}
