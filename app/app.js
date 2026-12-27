import {
  addMes, rangeMeses, mesAtual, nomeMes, parcelaDoMes, valorDoMes, itensDoMes, totaisDoMes,
  proximosVencimentos, parseValorBR, formatBRL, fimItem, reancorarParcelas, congelarAntes,
  parseLancamento, lancamentosDoMes, categorizar, gastosPorCategoria, normalizarTexto,
  CATEGORIAS_GASTO, CATEGORIAS_ENTRADA,
} from './logic.js?v=1798388970';
import { carregar, salvar, exportarJSON, importarJSON, exportarCSV, mesclarEstado, validarEstado, normalizarEstado } from './storage.js?v=1798388970';
import * as nuvem from './nuvem.js?v=1798388970';
import { estadoVazio, GRUPOS_SAIDA, GRUPOS_ENTRADA } from './seed.js?v=1798388970';
import { criarDecisoes } from './tela-decisoes.js?v=1798388970';
import { criarCaixa } from './tela-caixa.js?v=1798388970';
import { detectarConta, resumoCaixa } from './caixa.js?v=1798388970';
import { etapaAtual, ETAPAS, ranking } from './decisoes.js?v=1798388970';

// dados da planilha só existem no computador (arquivo não publicado); no site publicado o app começa vazio
const planilha = null;
const estadoInicial = () => (planilha ? planilha.criarDadosIniciais() : estadoVazio());

let estado = carregar(localStorage, estadoInicial());
let mesSel = mesAtual();
let aba = 'painel';

const $app = document.getElementById('app');
const $dlg = document.getElementById('dialogo');
const $arquivo = document.getElementById('arquivo');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = (n) => esc(formatBRL(n));
const porId = (id) => estado.itens.find((i) => i.id === id);
// grupos padrão + os que já existem nos seus itens (ex.: grupos vindos do backup)
const gruposDe = (tipo) => {
  const lista = [...(tipo === 'saida' ? GRUPOS_SAIDA : GRUPOS_ENTRADA)];
  estado.itens.forEach((i) => { if (i.tipo === tipo && i.grupo && !lista.includes(i.grupo)) lista.push(i.grupo); });
  return lista;
};
const parcTxt = (p) => (p ? `${p.numero}/${p.total}` : '');

function gravar() { salvar(estado); render(); agendarEnvio(); }

/* ---------- Nuvem (conta + sincronização) ---------- */
let sync = nuvem.logado() ? 'pendente' : 'local'; // local | sincronizando | ok | pendente | offline | erro
let timerEnvio = null;
const PENDENTE = 'g7p-pendente';
const doServidor = (srv) => (validarEstado(srv).ok ? normalizarEstado(srv) : null);

function statusSync() {
  const el = document.getElementById('sync');
  if (!el) return;
  const u = nuvem.usuario();
  const txt = { local: 'Dados salvos só neste aparelho', sincronizando: 'Sincronizando…', ok: 'Sincronizado na nuvem', pendente: 'Alterações a enviar', offline: 'Sem internet — envio depois', erro: 'Falha ao sincronizar' }[sync];
  el.className = `plano sync-${sync}`;
  el.innerHTML = `<span class="plano-ponto"></span><span>${esc(txt)}${u ? `<br><b>${esc(u.nome)}</b>` : ''}</span>`;
  el.dataset.aba = 'conta';
}

function agendarEnvio() {
  if (!nuvem.logado()) return;
  localStorage.setItem(PENDENTE, '1');
  sync = 'pendente'; statusSync();
  clearTimeout(timerEnvio);
  timerEnvio = setTimeout(enviarAgora, 1200);
}

async function enviarAgora() {
  if (!nuvem.logado()) return;
  sync = 'sincronizando'; statusSync();
  try {
    const final = await nuvem.enviar(estado, (srv) => {
      const s2 = doServidor(srv);
      return s2 ? mesclarEstado(s2, estado).estado : estado;
    });
    if (final !== estado) { estado = final; salvar(estado); render(); aviso('Atualizado com o que veio de outro aparelho'); }
    localStorage.removeItem(PENDENTE);
    sync = 'ok';
  } catch (e) {
    sync = e.offline ? 'offline' : nuvem.logado() ? 'erro' : 'local';
    if (!nuvem.logado()) aviso('Sua sessão expirou. Entre de novo para sincronizar.');
  }
  statusSync();
}

// Ao abrir o app (ou voltar para ele): pega a versão da nuvem.
async function sincronizar() {
  if (!nuvem.logado()) { sync = 'local'; statusSync(); return; }
  if (localStorage.getItem(PENDENTE)) return enviarAgora();
  sync = 'sincronizando'; statusSync();
  try {
    const srv = await nuvem.baixar();
    const s2 = srv && doServidor(srv);
    if (!s2) { await enviarAgora(); return; }
    estado = s2; salvar(estado); render();
    sync = 'ok';
  } catch (e) { sync = e.offline ? 'offline' : nuvem.logado() ? 'erro' : 'local'; }
  statusSync();
}

// Primeiro login neste aparelho: junta o que está aqui com o que já está na conta.
async function aposEntrar() {
  sync = 'sincronizando'; statusSync();
  try {
    const srv = await nuvem.baixar();
    const s2 = srv && doServidor(srv);
    if (s2) {
      const m = mesclarEstado(s2, estado);
      estado = m.estado;
      salvar(estado);
      if (m.novos) { localStorage.setItem(PENDENTE, '1'); await enviarAgora(); }
      else sync = 'ok';
    } else await enviarAgora();
  } catch (e) { sync = e.offline ? 'offline' : nuvem.logado() ? 'erro' : 'local'; }
  aba = 'painel'; render(); statusSync();
}

let modoConta = 'entrar';
function telaConta() {
  const u = nuvem.usuario();
  if (u) {
    const ate = u.testeAte ? new Date(u.testeAte).toLocaleDateString('pt-BR') : '';
    return `<div class="conta-card painel-bloco">
      <div class="conta-topo"><div class="avatar">${esc((u.nome || '?').trim()[0].toUpperCase())}</div>
        <div><div class="conta-nome">${esc(u.nome)}</div><div class="texto-suave">${esc(u.email)}</div></div></div>
      <dl class="fatos">
        <div><dt>Plano</dt><dd>${u.plano === 'teste' ? `Teste grátis${ate ? ` até ${esc(ate)}` : ''}` : esc(u.plano)}</dd></div>
        <div><dt>Nuvem</dt><dd id="sync-conta">${{ ok: 'Sincronizado ✓', sincronizando: 'Sincronizando…', pendente: 'Alterações a enviar', offline: 'Sem internet', erro: 'Falha — tente de novo', local: '—' }[sync]}</dd></div>
      </dl>
      <p class="texto-suave peq">Seus dados ficam guardados na sua conta e aparecem em qualquer aparelho em que você entrar.</p>
      <div class="pilha-h"><button class="btn ouro" data-acao="sync-agora">Sincronizar agora</button><button class="btn" data-acao="sair">Sair da conta</button></div>
    </div>`;
  }
  const criar = modoConta === 'criar';
  return `<div class="conta-card painel-bloco">
    <div class="segmento conta-seg"><label><input type="radio" name="mc" value="entrar" ${criar ? '' : 'checked'} data-acao="modo-conta">Entrar</label>
      <label><input type="radio" name="mc" value="criar" ${criar ? 'checked' : ''} data-acao="modo-conta">Criar conta</label></div>
    <h2>${criar ? 'Crie sua conta — 7 dias grátis' : 'Entre na sua conta'}</h2>
    <p class="texto-suave">${criar ? 'Seus dados na nuvem, em todos os aparelhos, e a IA pesquisando suas compras.' : 'Use o e-mail e a senha que você cadastrou.'}</p>
    <form id="f-conta" autocomplete="on">
      ${criar ? '<div class="campo"><label for="cn">Nome</label><input id="cn" name="cn" autocomplete="name" required></div>' : ''}
      <div class="campo"><label for="ce2">E-mail</label><input id="ce2" name="ce2" type="email" autocomplete="email" required></div>
      <div class="campo"><label for="cs">Senha${criar ? ' (mínimo 8 caracteres)' : ''}</label><input id="cs" name="cs" type="password" autocomplete="${criar ? 'new-password' : 'current-password'}" minlength="${criar ? 8 : 1}" required></div>
      <div class="erro" id="erro-conta"></div>
      <button class="btn ouro largo" id="btn-conta">${criar ? 'Criar conta e começar' : 'Entrar'}</button>
    </form>
    <p class="texto-suave peq" style="margin-top:14px">Os dados que você já tem neste aparelho vão junto para a conta.</p>
  </div>`;
}

document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'f-conta') return;
  e.preventDefault();
  const f = e.target; const btn = f.querySelector('#btn-conta'); const er = f.querySelector('#erro-conta');
  er.textContent = ''; btn.disabled = true; btn.textContent = 'Aguarde…';
  try {
    if (modoConta === 'criar') await nuvem.cadastrar(f.cn.value.trim(), f.ce2.value.trim(), f.cs.value);
    else await nuvem.entrar(f.ce2.value.trim(), f.cs.value);
    aviso(`Bem-vindo, ${nuvem.usuario().nome.split(' ')[0]}!`);
    await aposEntrar();
  } catch (err) {
    er.textContent = err.message; btn.disabled = false; btn.textContent = modoConta === 'criar' ? 'Criar conta e começar' : 'Entrar';
  }
});
window.addEventListener('online', () => { if (nuvem.logado()) (localStorage.getItem(PENDENTE) ? enviarAgora() : sincronizar()); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && nuvem.logado()) sincronizar(); });

function aviso(txt, desfazer) {
  document.querySelectorAll('.aviso').forEach((x) => x.remove());
  const el = document.createElement('div');
  el.className = 'aviso';
  el.append(txt);
  if (desfazer) {
    const b = document.createElement('button');
    b.className = 'aviso-btn'; b.textContent = 'Desfazer';
    b.onclick = () => { el.remove(); desfazer(); };
    el.append(b);
  }
  document.body.append(el);
  setTimeout(() => el.remove(), desfazer ? 6000 : 2200);
}

// agrupa linhas na ordem dos grupos conhecidos; grupos desconhecidos vão para o fim
function agrupar(linhas, tipo, chave = (l) => l.item.grupo) {
  const ordem = [...gruposDe(tipo)];
  linhas.forEach((l) => { if (!ordem.includes(chave(l))) ordem.push(chave(l)); });
  return ordem.map((g) => [g, linhas.filter((l) => chave(l) === g)]).filter(([, ls]) => ls.length);
}

/* ---------- Tela Mês ---------- */
function navMes() {
  const atual = mesAtual();
  return `<div class="mes-nav">
    <button data-acao="mes" data-d="-1" aria-label="Mês anterior">‹</button>
    <div class="titulo">${esc(nomeMes(mesSel))}</div>
    <button data-acao="mes" data-d="1" aria-label="Próximo mês">›</button>
  </div>${mesSel !== atual ? '<button class="hoje-btn" data-acao="hoje">voltar para o mês atual</button>' : ''}`;
}

function linhaMes(r, mes) {
  const { item, valor, parcela, pago } = r;
  const editado = item.valorPadrao !== null && item.valores?.[mes] !== undefined;
  return `<div class="linha ${pago ? 'pago' : ''}">
    <div class="dia">${esc(item.dia ?? '–')}</div>
    <div class="info">
      <div class="nome">${esc(item.nome)}${parcela ? `<span class="chip">${parcTxt(parcela)}</span>` : ''}</div>
      ${item.nota ? `<div class="nota">${esc(item.nota)}</div>` : ''}
    </div>
    <button class="valor ${editado ? 'editado' : ''}" data-acao="valor" data-id="${esc(item.id)}" title="Alterar valor deste mês">${R(valor)}</button>
    <button class="check ${pago ? 'on' : ''}" data-acao="pago" data-id="${esc(item.id)}"
      aria-label="${item.tipo === 'saida' ? 'Marcar como pago' : 'Marcar como recebido'}">✓</button>
  </div>`;
}

function blocoTipo(tipo, titulo) {
  const linhas = itensDoMes(estado.itens, mesSel, tipo);
  const total = linhas.reduce((s, l) => s + l.valor, 0);
  const feito = linhas.filter((l) => l.pago).reduce((s, l) => s + l.valor, 0);
  const rotFeito = tipo === 'saida' ? 'pago' : 'recebido';
  if (!linhas.length) return `<h2>${titulo}</h2><div class="lista"><div class="vazio">Nada neste mês.</div></div>`;
  return `<h2>${titulo} <small>${R(feito)} ${rotFeito} de ${R(total)}</small></h2>
    ${agrupar(linhas, tipo).map(([g, ls]) => `<h3>${esc(g)}</h3>
      <div class="lista">${ls.map((l) => linhaMes(l, mesSel)).join('')}</div>`).join('')}`;
}

function telaMes() {
  const t = totaisDoMes(estado.itens, mesSel, estado.lancamentos);
  const pend = proximosVencimentos(estado.itens, mesSel, new Date());
  const totPend = pend.reduce((s, p) => s + p.valor, 0);
  const atrasados = pend.filter((p) => p.atrasado).length;
  const vazio = !estado.itens.length && !estado.lancamentos.length;
  return `${barraLancar()}
  ${vazio ? `<div class="card boas-vindas"><h2>Bem-vindo</h2>
    <p class="texto-suave">Para trazer seus dados do computador: lá, vá em <b>Mais → Exportar backup</b>, mande o arquivo para o celular (WhatsApp, Drive…) e importe aqui.</p>
    <div class="pilha"><button class="btn ouro largo" data-acao="imp-json">Importar backup</button>
    <button class="btn largo" data-aba="itens">Começar do zero (cadastrar contas)</button></div></div>` : ''}
  ${navMes()}
  <div class="resumo">
    <div class="card sobra"><div class="rot">Sobra do mês</div>
      <div class="val ${t.sobra >= 0 ? 'pos' : 'neg'}">${R(t.sobra)}</div></div>
    <div class="card"><div class="rot">Entradas</div><div class="val">${R(t.entradas)}</div></div>
    <div class="card"><div class="rot">Saídas</div><div class="val">${R(t.saidas)}</div></div>
  </div>
  <h2>A pagar <small>${pend.length ? `${R(totPend)}${atrasados ? ` · <span class="neg">${atrasados} atrasado${atrasados > 1 ? 's' : ''}</span>` : ''}` : ''}</small></h2>
  <div class="lista">${pend.length ? pend.slice(0, 5).map((p) => `<div class="linha">
      <div class="dia ${p.atrasado ? 'atraso' : ''}">${p.data.getDate()}</div>
      <div class="info"><div class="nome">${esc(p.item.nome)}</div>
        ${p.atrasado ? '<div class="nota neg">Venceu</div>' : ''}</div>
      <button class="valor" data-acao="valor" data-id="${esc(p.item.id)}">${R(p.valor)}</button>
      <button class="check" data-acao="pago" data-id="${esc(p.item.id)}" aria-label="Marcar como pago">✓</button>
    </div>`).join('') + (pend.length > 5 ? `<div class="vazio">e mais ${pend.length - 5} conta${pend.length - 5 > 1 ? 's' : ''} em Saídas, abaixo</div>` : '') : '<div class="vazio">Tudo pago neste mês ✓</div>'}</div>
  ${blocoAvulsos()}
  <div class="colunas"><div>${blocoTipo('saida', 'Saídas')}</div><div>${blocoTipo('entrada', 'Entradas')}</div></div>`;
}

const temVoz = !!(window.SpeechRecognition || window.webkitSpeechRecognition);

function barraLancar() {
  return `<form class="lancar" id="f-lancar" autocomplete="off">
    <input id="lancar-txt" enterkeyhint="send" placeholder="gastei 30,00 padaria camponesa" aria-label="Lançamento rápido">
    ${temVoz ? '<button type="button" class="lancar-mic" data-acao="mic" aria-label="Falar o lançamento">🎤</button>' : ''}
    <button class="lancar-ok" aria-label="Lançar">+</button>
  </form>
  <div class="lancar-dica">Digite ou ${temVoz ? 'toque no 🎤 e fale' : 'use o 🎤 do teclado'}: "gastei 30 padaria", "recebi 500 pix", "ontem paguei 80 farmácia".</div>`;
}

function blocoAvulsos() {
  const ls = lancamentosDoMes(estado.lancamentos, mesSel);
  if (!ls.length) return '';
  const tot = (tipo) => ls.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0);
  const g = tot('saida'); const r = tot('entrada');
  const cats = gastosPorCategoria(estado.lancamentos, mesSel);
  const maior = cats[0]?.total || 1;
  const barras = cats.length ? `<h3>Gastos por categoria</h3><div class="lista cats">${cats.map((c) => `<div class="cat-linha">
      <div class="cat-topo"><span>${esc(c.categoria)}</span><b>${R(c.total)}</b></div>
      <div class="cat-barra"><span style="width:${Math.max(3, (c.total / maior) * 100).toFixed(1)}%"></span></div>
    </div>`).join('')}</div><h3>Lançamentos</h3>` : '';
  return `<h2>Lançamentos avulsos <small>${g ? `<span class="neg">−${R(g)}</span>` : ''}${g && r ? ' · ' : ''}${r ? `<span class="pos">+${R(r)}</span>` : ''}</small></h2>
    ${barras}
    <div class="lista">${ls.map((l) => `<div class="linha clicavel" data-acao="editar-lanc" data-id="${esc(l.id)}">
      <div class="dia">${esc(Number(l.data.slice(8)))}</div>
      <div class="info"><div class="nome">${esc(l.descricao)}</div><div class="nota"><span class="chip cat">${esc(l.categoria || 'Outros')}</span></div></div>
      <span class="valor ${l.tipo === 'saida' ? 'neg' : 'pos'}">${l.tipo === 'saida' ? '−' : '+'}${R(l.valor)}</span>
      <button class="check apagar" data-acao="apagar-lanc" data-id="${esc(l.id)}" aria-label="Apagar lançamento">×</button>
    </div>`).join('')}</div>`;
}

const categoriasDe = (tipo) => {
  const lista = [...(tipo === 'saida' ? CATEGORIAS_GASTO : CATEGORIAS_ENTRADA)];
  estado.lancamentos.forEach((l) => { if (l.tipo === tipo && l.categoria && !lista.includes(l.categoria)) lista.splice(lista.length - 1, 0, l.categoria); });
  return lista;
};

function dialogoLancamento(id) {
  const l = estado.lancamentos.find((x) => x.id === id);
  abrir(`<form method="dialog" id="f-lanc">
    <h2>${l.tipo === 'saida' ? 'Gasto' : 'Entrada'}</h2>
    <div class="campo"><label for="ld">Descrição</label><input id="ld" name="ld" value="${esc(l.descricao)}"></div>
    <div class="dupla">
      <div class="campo"><label for="lv">Valor (R$)</label><input id="lv" name="lv" inputmode="decimal" value="${esc(String(l.valor).replace('.', ','))}"></div>
      <div class="campo"><label for="ldt">Data</label><input id="ldt" name="ldt" type="date" value="${esc(l.data)}"></div>
    </div>
    ${estado.contas.length ? `<div class="campo"><label for="lconta">${l.tipo === 'saida' ? 'Saiu de qual conta?' : 'Caiu em qual conta?'}</label><select id="lconta" name="lconta">${caixa.opcoesConta(l.conta || '')}</select></div>` : ''}
    <div class="campo"><label for="lc">Categoria</label><select id="lc" name="lc">
      ${categoriasDe(l.tipo).map((c) => `<option ${c === l.categoria ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      <option value="__nova">+ Nova categoria…</option></select></div>
    <div class="campo" id="nova-cat" hidden><label for="lcn">Nome da nova categoria</label><input id="lcn" name="lcn"></div>
    <label class="marcar"><input type="checkbox" name="lembrar" checked><span>Usar esta categoria sempre para “<span id="lembrar-txt">${esc(l.descricao)}</span>”</span></label>
    <div class="erro" id="erro"></div>
    <div class="acoes">
      <button type="button" class="btn perigo esq" data-acao="apagar-lanc" data-id="${esc(l.id)}">Apagar</button>
      <button type="button" class="btn" data-acao="fechar">Cancelar</button>
      <button class="btn ouro">Salvar</button>
    </div></form>`, (d) => {
    const f = d.querySelector('#f-lanc');
    f.lc.onchange = () => { d.querySelector('#nova-cat').hidden = f.lc.value !== '__nova'; if (f.lc.value === '__nova') f.lcn.focus(); };
    f.ld.oninput = () => { d.querySelector('#lembrar-txt').textContent = f.ld.value; };
    f.onsubmit = (e) => {
      const erro = (m) => { e.preventDefault(); d.querySelector('#erro').textContent = m; };
      const descricao = f.ld.value.trim() || (l.tipo === 'saida' ? 'Gasto avulso' : 'Entrada avulsa');
      const valor = parseValorBR(f.lv.value);
      if (!valor || valor <= 0) return erro('Valor inválido. Ex.: 30,00');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(f.ldt.value)) return erro('Data inválida.');
      const categoria = f.lc.value === '__nova' ? f.lcn.value.trim() : f.lc.value;
      if (!categoria) return erro('Dê um nome à nova categoria.');
      Object.assign(l, { descricao, valor, data: f.ldt.value, categoria });
      if (f.lconta) { if (f.lconta.value) l.conta = f.lconta.value; else delete l.conta; }
      if (f.lembrar.checked) estado.regras[normalizarTexto(descricao)] = categoria;
      mesSel = l.data.slice(0, 7);
      gravar();
      aviso('Lançamento salvo');
    };
  });
}

function lancar(texto) {
  const r = parseLancamento(texto, new Date());
  if (!r) { aviso('Não achei o valor. Ex.: "gastei 30,00 padaria"'); return false; }
  const conta = detectarConta(texto, estado.contas);
  if (conta) {
    // tira o nome da conta (e o "no/na/em" antes dele) da descrição, se sobrar algo
    const tokens = new Set(normalizarTexto(conta.nome).replace(/\([^)]*\)/g, ' ').split(/[^a-z0-9]+/).filter(Boolean));
    const palavras = r.descricao.split(/\s+/);
    const limpa = palavras.filter((w) => !tokens.has(normalizarTexto(w).replace(/[^a-z0-9]/g, ''))).join(' ')
      .replace(/\s+(no|na|em|do|da|pelo|pela|via)$/i, '').trim();
    if (limpa) r.descricao = limpa.charAt(0).toUpperCase() + limpa.slice(1);
  }
  const l = { id: `l-${Date.now().toString(36)}`, ...r, categoria: categorizar(r.descricao, r.tipo, estado.regras), ...(conta ? { conta: conta.id } : {}) };
  estado.lancamentos.push(l);
  mesSel = l.data.slice(0, 7);
  gravar();
  const [a, m, d] = l.data.split('-');
  aviso(`${l.tipo === 'saida' ? 'Gasto' : 'Entrada'} ${formatBRL(l.valor)} · ${l.descricao} · ${l.categoria}${conta ? ` · ${conta.nome}` : ''} · ${d}/${m}`, () => {
    estado.lancamentos = estado.lancamentos.filter((x) => x.id !== l.id); gravar();
  });
  return true;
}

function ouvir(botao) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new SR();
  rec.lang = 'pt-BR'; rec.interimResults = true; rec.maxAlternatives = 1;
  const inp = document.getElementById('lancar-txt');
  botao.classList.add('ouvindo'); inp.placeholder = 'Ouvindo… fale o lançamento';
  let final = '';
  rec.onresult = (e) => {
    const txt = [...e.results].map((x) => x[0].transcript).join(' ');
    inp.value = txt;
    if (e.results[e.results.length - 1].isFinal) final = txt;
  };
  rec.onerror = (e) => {
    aviso(e.error === 'not-allowed' ? 'Permita o microfone para o app nas configurações' : 'Não entendi, tente de novo');
  };
  rec.onend = () => {
    botao.classList.remove('ouvindo');
    if (final && lancar(final)) return;
    inp.placeholder = 'gastei 30,00 padaria camponesa';
  };
  rec.start();
}

/* ---------- Tela Planilha ---------- */
// Planilha em blocos de trimestre (3 trimestres por tela: ex. Out–Dez, Jan–Mar, Abr–Jun).
const inicioTri = (m) => { const [a, mm] = m.split('-').map(Number); return `${a}-${String(Math.floor((mm - 1) / 3) * 3 + 1).padStart(2, '0')}`; };
const curtoMes = (m) => nomeMes(m).replace(/^(\S{3})\S*\s(\d{2})(\d{2})$/, '$1/$3');

function blocoTrimestre(ini) {
  const atual = mesAtual();
  // no trimestre de hoje, os meses que já passaram ficam de fora (dá para ver voltando com ‹)
  const meses = rangeMeses(ini, 3).filter((m) => inicioTri(atual) !== ini || m >= atual);
  const [a, mm] = ini.split('-').map(Number);
  const n = Math.floor((mm - 1) / 3) + 1;
  const cab = `<tr><th>Item <span class="th-venc">· venc.</span></th>${meses.map((m) => `<th class="${m === atual ? 'mes-atual' : ''}">${esc(curtoMes(m))}</th>`).join('')}<th class="th-tri">Total</th></tr>`;
  const soma = (item) => meses.reduce((s, m) => s + (valorDoMes(item, m) || 0), 0);
  const corpo = ['saida', 'entrada'].map((tipo) => {
    const itens = estado.itens.filter((i) => i.tipo === tipo && !i.negociar).map((item) => ({ item }));
    const grupos = agrupar(itens, tipo);
    const vazio = meses.map(() => '<td></td>').join('') + '<td></td>';
    return `<tr class="secao"><td>${tipo === 'saida' ? 'SAÍDAS' : 'CAPITAL'}</td>${vazio}</tr>
      ${grupos.map(([g, ls]) => `<tr class="grupo"><td>${esc(g)}</td>${vazio}</tr>
        ${ls.map(({ item }) => {
          const tot = soma(item);
          return `<tr><td class="cel-nome" data-acao="editar" data-id="${esc(item.id)}" title="${esc(item.nome)} — toque para editar a conta">${item.dia ? `<span class="venc" title="Vence dia ${esc(item.dia)}">${esc(item.dia)}</span>` : '<span class="venc vazio-venc">–</span>'}${esc(item.nome)}</td>
          ${meses.map((m) => {
            const v = valorDoMes(item, m);
            const p = parcelaDoMes(item, m);
            const editado = item.valorPadrao !== null && item.valores?.[m] !== undefined;
            return `<td class="cel ${item.pagos?.[m] ? 'pago' : ''} ${editado ? 'editado' : ''} ${m === atual ? 'mes-atual' : ''}" data-acao="valor" data-id="${esc(item.id)}" data-mes="${m}" title="Toque para editar ${esc(nomeMes(m))}">${v === null ? '<span class="cel-vazia">+</span>' : `${R(v)}${p ? `<span class="parc">${parcTxt(p)}</span>` : ''}`}</td>`;
          }).join('')}<td class="td-tri">${tot ? R(Math.round(tot * 100) / 100) : ''}</td></tr>`;
        }).join('')}`).join('')}`;
  }).join('');
  const tot = meses.map((m) => totaisDoMes(estado.itens, m, estado.lancamentos));
  const t3 = (k) => Math.round(tot.reduce((s, t) => s + t[k], 0) * 100) / 100;
  const pe = `<tr class="total"><td>Total saídas</td>${tot.map((t) => `<td class="neg">${R(t.saidas)}</td>`).join('')}<td class="neg td-tri">${R(t3('saidas'))}</td></tr>
    <tr class="total"><td>Total entradas</td>${tot.map((t) => `<td class="pos">${R(t.entradas)}</td>`).join('')}<td class="pos td-tri">${R(t3('entradas'))}</td></tr>
    <tr class="total sobra"><td>Sobra</td>${tot.map((t) => `<td class="${t.sobra < 0 ? 'neg' : ''}">${R(t.sobra)}</td>`).join('')}<td class="td-tri ${t3('sobra') < 0 ? 'neg' : ''}">${R(t3('sobra'))}</td></tr>`;
  return `<section class="tri">
    <div class="tri-cab"><h2>${n}º trimestre ${a}</h2><span class="tri-meses">${meses.length > 1 ? `${esc(nomeMes(meses[0]).split(' ')[0])} a ${esc(nomeMes(meses.at(-1)).split(' ')[0])}` : esc(nomeMes(meses[0]).split(' ')[0])}</span>
      <span class="tri-sobra">Sobra no trimestre: <b class="${t3('sobra') < 0 ? 'neg' : 'pos'}">${R(t3('sobra'))}</b></span></div>
    <div class="tabela-wrap"><table>${cab}${corpo}${pe}</table></div></section>`;
}

function telaPlanilha() {
  const ini = inicioTri(mesSel);
  const blocos = [0, 3, 6].map((d) => addMes(ini, d));
  const fim = addMes(ini, 8);
  return `<div class="mes-nav">
      <button data-acao="mes" data-d="-3" aria-label="Trimestre anterior">‹</button>
      <div class="titulo">${esc(curtoMes(inicioTri(mesAtual()) === ini && mesAtual() > ini ? mesAtual() : ini))} – ${esc(curtoMes(fim))}</div>
      <button data-acao="mes" data-d="3" aria-label="Próximo trimestre">›</button>
    </div>${inicioTri(mesAtual()) !== ini ? '<button class="hoje-btn" data-acao="hoje">voltar para o trimestre atual</button>' : ''}
    <p class="texto-suave" style="text-align:center">Toque em qualquer valor para editar · o número antes do nome é o dia de vencimento · ✓ = pago/recebido</p>
    ${blocos.map(blocoTrimestre).join('')}`;
}

/* ---------- Tela Itens ---------- */
function descricaoItem(i) {
  if (i.negociar) return 'A negociar';
  if (i.parcelas) {
    const p = parcelaDoMes(i, mesSel);
    return `${formatBRL(i.valorPadrao)} · parcelado ${i.parcelas.total}x · termina ${nomeMes(fimItem(i))}${p ? ` · agora ${parcTxt(p)}` : ''}`;
  }
  if (i.valorPadrao !== null) return `${formatBRL(i.valorPadrao)}/mês desde ${nomeMes(i.inicio)}${i.fim ? ` até ${nomeMes(i.fim)}` : ''}`;
  return 'Valor definido mês a mês';
}

function telaItens() {
  return `<div class="pilha"><button class="btn ouro largo" data-acao="novo">+ Novo item</button></div>
    ${['saida', 'entrada'].map((tipo) => {
      const ls = estado.itens.filter((i) => i.tipo === tipo).map((item) => ({ item }));
      return `<h2>${tipo === 'saida' ? 'Saídas' : 'Entradas (capital)'} <small>${ls.length} itens</small></h2>
        ${agrupar(ls, tipo).map(([g, xs]) => `<h3>${esc(g)}</h3><div class="lista">
          ${xs.map(({ item: i }) => `<div class="linha clicavel" data-acao="editar" data-id="${esc(i.id)}">
            <div class="dia">${esc(i.dia ?? '–')}</div>
            <div class="info"><div class="nome">${esc(i.nome)}</div><div class="nota">${esc(descricaoItem(i))}</div></div>
            <span class="texto-suave">›</span></div>`).join('')}</div>`).join('')}`;
    }).join('')}`;
}

/* ---------- Tela Mais ---------- */
function telaMais() {
  const neg = estado.itens.filter((i) => i.negociar);
  return `<h2>A negociar <small>${neg.length}</small></h2>
    <div class="lista">${neg.length ? neg.map((i) => `<div class="linha">
      <div class="info"><div class="nome">${esc(i.nome)}</div><div class="nota">${esc(i.nota || 'Sem anotação')}</div></div>
      <button class="btn" data-acao="editar" data-id="${esc(i.id)}">Editar</button>
      <button class="btn ouro" data-acao="virou" data-id="${esc(i.id)}">Negociado</button>
    </div>`).join('') : '<div class="vazio">Nenhuma dívida a negociar.</div>'}</div>
    <div class="pilha" style="margin-top:10px"><button class="btn largo" data-acao="nova-negociar">+ Adicionar dívida a negociar</button></div>

    <h2>Backup</h2>
    <p class="texto-suave">Seus dados ficam só neste aparelho. Faça backup de vez em quando e guarde o arquivo (ex.: no Google Drive).</p>
    <div class="pilha">
      <button class="btn largo" data-acao="exp-json">Exportar backup (.json)</button>
      <button class="btn largo" data-acao="imp-json">Importar backup ou adicionar itens (.json)</button>
      <button class="btn largo" data-acao="exp-csv">Exportar planilha (.csv) — 12 meses a partir de ${esc(nomeMes(mesSel))}</button>
      <button class="btn perigo largo" data-acao="restaurar">${planilha ? 'Restaurar dados da planilha original' : 'Apagar todos os dados deste aparelho'}</button>
    </div>`;
}

/* ---------- Menu lateral (padrão painel) ---------- */
const MENU = [
  { secao: 'Visão geral', itens: [{ aba: 'painel', nome: 'Dashboard', ic: '◈' }] },
  { secao: 'Financeiro', pilar: true, itens: [
    { aba: 'caixa', nome: 'Caixa e saldos', ic: '◎', selo: 'NOVO' },
    { aba: 'mes', nome: 'Mês atual', ic: '◉' },
    { aba: 'planilha', nome: 'Planilha por trimestre', ic: '▦' },
    { aba: 'itens', nome: 'Contas fixas e receitas', ic: '☰' },
  ] },
  { secao: 'Pesquisa', pilar: true, itens: [{ aba: 'decisoes', nome: 'Decisões de compra', ic: '⚖︎', selo: 'IA' }] },
  { secao: 'Em breve', itens: [
    { aba: 'breve-agenda', nome: 'Agenda', ic: '◷', breve: true },
    { aba: 'breve-tarefas', nome: 'Tarefas', ic: '☑', breve: true },
    { aba: 'breve-operacao', nome: 'Operação', ic: '⚙', breve: true },
    { aba: 'breve-fiscal', nome: 'Fiscal (NFS-e)', ic: '§', breve: true },
    { aba: 'breve-investimentos', nome: 'Investimentos', ic: '↗', breve: true },
  ] },
];
const BREVE = {
  agenda: 'Seus compromissos e vencimentos no Google Agenda, com lembretes pelo WhatsApp.',
  tarefas: 'Listas de tarefas ligadas a cada decisão e a cada conta, com prazos.',
  operacao: 'Contas compartilhadas com sócios e família, com permissões por pessoa.',
  fiscal: 'Emissão de notas fiscais de serviço (NFS-e) direto do painel.',
  investimentos: 'Carteira, aportes e metas — conectado ao Open Finance.',
};
const pilarDe = (a) => MENU.find((m) => m.itens.some((i) => i.aba === a));
const itemMenu = (a) => MENU.flatMap((m) => m.itens).find((i) => i.aba === a);

function renderMenu() {
  document.getElementById('menu').innerHTML = MENU.map((m) => `<div class="menu-secao">
      <div class="menu-rot">${esc(m.secao)}</div>
      ${m.itens.map((i) => `<button class="menu-item ${i.aba === aba ? 'ativo' : ''} ${i.breve ? 'breve' : ''}" data-aba="${i.aba}">
        <span class="mi">${i.ic}</span><span>${esc(i.nome)}</span>${i.selo ? `<span class="menu-selo">${i.selo}</span>` : ''}${i.breve ? '<span class="menu-selo apagado">em breve</span>' : ''}</button>`).join('')}
    </div>`).join('');
  document.querySelectorAll('.lateral-rodape [data-aba]').forEach((b) => b.classList.toggle('ativo', b.dataset.aba === aba));
}

function relogio() {
  const d = new Date();
  const el = document.getElementById('relogio');
  if (el) el.innerHTML = `<div class="rel-data">${d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</div>
    <div class="rel-hora">${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>`;
}

/* ---------- Dashboard ---------- */
function telaPainel() {
  const mes = mesAtual();
  const t = totaisDoMes(estado.itens, mes, estado.lancamentos);
  const pend = proximosVencimentos(estado.itens, mes, new Date());
  const totPend = pend.reduce((s, p) => s + p.valor, 0);
  const atrasados = pend.filter((p) => p.atrasado).length;
  const meses = rangeMeses(mes, 6);
  const serie = meses.map((m) => ({ m, ...totaisDoMes(estado.itens, m, estado.lancamentos) }));
  const maxV = Math.max(1, ...serie.flatMap((x) => [x.entradas, x.saidas]));
  const cats = gastosPorCategoria(estado.lancamentos, mes).slice(0, 6);
  const maiorCat = cats[0]?.total || 1;
  const abertas = estado.decisoes.filter((d) => d.status === 'aberta');
  const hora = new Date().getHours();
  const saud = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const curto = (m) => nomeMes(m).split(' ')[0].slice(0, 3);
  return `<div class="saudacao"><div><h2 class="saud-h">${saud}.</h2><p class="texto-suave">Resumo de ${esc(nomeMes(mes))}.</p></div>
      <button class="btn ouro" data-acao="dec-nova-painel">⚖︎ Vou comprar algo</button></div>
    ${barraLancar()}
    <div class="kpis kpis-5">
      ${estado.contas.length ? `<div class="kpi clicavel-kpi" data-aba="caixa"><div class="rot">Saldo em caixa</div><div class="val">${R(resumoCaixa(estado).total)}</div><div class="det">${estado.contas.length} contas ›</div></div>` : `<div class="kpi clicavel-kpi" data-aba="caixa"><div class="rot">Saldo em caixa</div><div class="val texto-suave">—</div><div class="det">Cadastrar contas ›</div></div>`}
      <div class="kpi destaque"><div class="rot">Sobra do mês</div><div class="val ${t.sobra >= 0 ? 'pos' : 'neg'}">${R(t.sobra)}</div></div>
      <div class="kpi"><div class="rot">Entradas</div><div class="val">${R(t.entradas)}</div></div>
      <div class="kpi"><div class="rot">Saídas</div><div class="val">${R(t.saidas)}</div></div>
      <div class="kpi"><div class="rot">A pagar</div><div class="val">${R(totPend)}</div>
        <div class="det">${pend.length} conta${pend.length === 1 ? '' : 's'}${atrasados ? ` · <span class="neg">${atrasados} atrasada${atrasados > 1 ? 's' : ''}</span>` : ''}</div></div>
    </div>
    <div class="grade-painel">
      <section class="painel-bloco largo2"><div class="bloco-cab"><h2>Próximos 6 meses</h2>
          <div class="legenda"><span class="lg ent"></span>Entradas <span class="lg sai"></span>Saídas</div></div>
        <div class="grafico">${serie.map((x) => `<div class="g-col" title="${esc(nomeMes(x.m))}: sobra ${esc(formatBRL(x.sobra))}">
            <div class="g-barras"><span class="g-ent" style="height:${((x.entradas / maxV) * 100).toFixed(1)}%"></span><span class="g-sai" style="height:${((x.saidas / maxV) * 100).toFixed(1)}%"></span></div>
            <div class="g-rot">${esc(curto(x.m))}</div><div class="g-sobra ${x.sobra >= 0 ? 'pos' : 'neg'}">${esc(formatBRL(x.sobra).replace(/,\d\d$/, ''))}</div>
          </div>`).join('')}</div></section>
      <section class="painel-bloco"><div class="bloco-cab"><h2>Decisões de compra</h2><button class="btn" data-aba="decisoes">Ver todas</button></div>
        ${abertas.length ? `<div class="lista">${abertas.slice(0, 4).map((d) => {
          const et = ETAPAS.find((e) => e.id === etapaAtual(d)); const m = ranking(d)[0];
          return `<div class="linha clicavel" data-acao="dec-ir" data-id="${esc(d.id)}"><div class="info"><div class="nome">${esc(d.titulo)}</div>
            <div class="nota">Etapa: ${esc(et.nome)}${m && m.nota !== null ? ` · melhor ${m.nota}/100` : ''}</div></div><span class="seta">›</span></div>`;
        }).join('')}</div>` : `<div class="vazio-bloco"><p>Antes de qualquer compra: <b>decisão, pesquisa e análise.</b></p>
          <button class="btn ouro" data-acao="dec-nova-painel">Começar uma decisão</button></div>`}
      </section>
      <section class="painel-bloco"><div class="bloco-cab"><h2>A pagar</h2><button class="btn" data-aba="mes">Abrir mês</button></div>
        <div class="lista">${pend.length ? pend.slice(0, 5).map((p) => `<div class="linha">
          <div class="dia ${p.atrasado ? 'atraso' : ''}">${p.data.getDate()}</div>
          <div class="info"><div class="nome">${esc(p.item.nome)}</div>${p.atrasado ? '<div class="nota neg">Venceu</div>' : ''}</div>
          <span class="valor">${R(p.valor)}</span>
          <button class="check" data-acao="pago-atual" data-id="${esc(p.item.id)}" aria-label="Marcar como pago">✓</button></div>`).join('')
          : '<div class="vazio">Tudo pago neste mês ✓</div>'}</div></section>
      <section class="painel-bloco"><div class="bloco-cab"><h2>Gastos por categoria</h2></div>
        ${cats.length ? `<div class="lista cats">${cats.map((c) => `<div class="cat-linha">
          <div class="cat-topo"><span>${esc(c.categoria)}</span><b>${R(c.total)}</b></div>
          <div class="cat-barra"><span style="width:${Math.max(3, (c.total / maiorCat) * 100).toFixed(1)}%"></span></div></div>`).join('')}</div>`
          : '<div class="vazio-bloco"><p class="texto-suave">Lance seus gastos do dia acima (texto ou voz) e eles aparecem aqui por categoria.</p></div>'}
      </section>
    </div>`;
}

function telaBreve() {
  const chave = aba.replace('breve-', '');
  const i = itemMenu(aba);
  return `<div class="card vazio-grande"><div class="vazio-ic">${i.ic}</div><h2>${esc(i.nome)}</h2>
    <p class="texto-suave">${esc(BREVE[chave])}</p><span class="selo selo-esperar">Em construção</span>
    <p class="texto-suave peq" style="margin-top:18px">O pilar Financeiro e o de Pesquisa já estão funcionando.</p>
    <button class="btn ouro" data-aba="painel">Voltar ao dashboard</button></div>`;
}

/* ---------- Diálogos ---------- */
function abrir(html, aoAbrir) {
  $dlg.innerHTML = html;
  $dlg.showModal();
  aoAbrir?.($dlg);
}

function dialogoValor(id, mes = mesSel) {
  const item = porId(id);
  const atual = valorDoMes(item, mes);
  const temPadrao = item.valorPadrao !== null && item.valores?.[mes] !== undefined;
  const rotPago = item.tipo === 'saida' ? 'Já paguei' : 'Já recebi';
  abrir(`<form method="dialog" id="f-valor">
    <h2>${esc(item.nome)}</h2>
    <p class="texto-suave">Valor de <b>${esc(nomeMes(mes))}</b>${item.dia ? ` · vence dia ${esc(item.dia)}` : ''}. Os outros meses não mudam.</p>
    <div class="campo"><label for="v">Valor (R$)</label>
      <input id="v" name="v" inputmode="decimal" autocomplete="off" placeholder="Ex.: 133,50" value="${atual === null ? '' : esc(atual.toFixed(2).replace('.', ','))}"></div>
    <label class="marcar"><input type="checkbox" name="pg" ${item.pagos?.[mes] ? 'checked' : ''}><span>${rotPago} (${esc(nomeMes(mes))})</span></label>
    ${estado.contas.length ? `<div class="campo" id="campo-conta" ${item.pagos?.[mes] ? '' : 'hidden'}><label for="vconta">${item.tipo === 'saida' ? 'Saiu de qual conta?' : 'Caiu em qual conta?'}</label><select id="vconta" name="vconta">${caixa.opcoesConta(item.contas?.[mes] || Object.values(item.contas || {}).at(-1) || '')}</select></div>` : ''}
    <div class="erro" id="erro"></div>
    <div class="acoes">
      ${temPadrao ? `<button type="button" class="btn esq" data-acao="valor-padrao">Voltar a ${R(item.valorPadrao)}</button>` : ''}
      <button type="button" class="btn" data-acao="fechar">Cancelar</button>
      <button class="btn ouro">Salvar</button>
    </div></form>`, (d) => {
    const inp = d.querySelector('#v'); inp.focus(); inp.select();
    const pgBox = d.querySelector('[name=pg]'); const cc = d.querySelector('#campo-conta');
    if (cc) pgBox.onchange = () => { cc.hidden = !pgBox.checked; };
    d.querySelector('#f-valor').onsubmit = (e) => {
      const n = parseValorBR(inp.value);
      if (inp.value.trim() === '') { delete item.valores[mes]; }
      else if (n === null) { e.preventDefault(); d.querySelector('#erro').textContent = 'Valor inválido. Ex.: 133,50'; return; }
      else if (n === item.valorPadrao && item.valores[mes] === undefined) { /* igual ao padrão: nada a mudar */ }
      else item.valores[mes] = n;
      item.contas = item.contas || {};
      if (pgBox.checked) {
        item.pagos[mes] = true;
        const vc = d.querySelector('#vconta');
        if (vc) { if (vc.value) item.contas[mes] = vc.value; else delete item.contas[mes]; }
      } else { delete item.pagos[mes]; delete item.contas[mes]; }
      gravar();
      aviso(`${item.nome}: ${inp.value.trim() ? formatBRL(n) : 'valor removido'} em ${nomeMes(mes)}`);
    };
  });
  $dlg.dataset.id = id;
  $dlg.dataset.mes = mes;
}

function formaDe(i) { return i.parcelas ? 'parcelado' : i.valorPadrao !== null ? 'fixo' : 'pormes'; }

function dialogoItem(id, preset = {}) {
  const existente = id ? porId(id) : null;
  const i = existente ? { ...existente, ...preset } : {
    tipo: 'saida', nome: '', grupo: 'Contas fixas', dia: null, nota: '', valorPadrao: null,
    inicio: mesSel, fim: null, parcelas: null, negociar: false, ...preset,
  };
  const forma = preset.forma || formaDe(i);
  const optsGrupo = (tipo, sel) => gruposDe(tipo).map((g) => `<option ${g === sel ? 'selected' : ''}>${esc(g)}</option>`).join('');
  const parcAtual = i.parcelas ? parcelaDoMes(i, mesSel) : null;
  // mês de referência da parcela: o mês aberto, ou o início do parcelamento se ele estiver fora do período
  const refMes = i.parcelas && !parcAtual ? i.inicio : mesSel;
  const refNum = parcAtual ? parcAtual.numero : (i.parcelas?.numeroInicial ?? 1);
  abrir(`<form method="dialog" id="f-item">
    <h2>${existente ? 'Editar item' : 'Novo item'}</h2>
    <div class="segmento">
      <label><input type="radio" name="tipo" value="saida" ${i.tipo === 'saida' ? 'checked' : ''}>Saída</label>
      <label><input type="radio" name="tipo" value="entrada" ${i.tipo === 'entrada' ? 'checked' : ''}>Entrada</label>
    </div>
    <div class="campo"><label for="nome">Nome</label><input id="nome" name="nome" required value="${esc(i.nome)}"></div>
    <div class="dupla">
      <div class="campo"><label for="grupo">Grupo</label><select id="grupo" name="grupo">${optsGrupo(i.tipo, i.grupo)}</select></div>
      <div class="campo"><label for="dia">Dia do vencimento</label><input id="dia" name="dia" type="number" min="1" max="31" inputmode="numeric" value="${esc(i.dia ?? '')}"></div>
    </div>
    <div class="campo"><label for="nota">Anotação</label><input id="nota" name="nota" value="${esc(i.nota)}"></div>
    <label class="marcar"><input type="checkbox" name="negociar" ${i.negociar ? 'checked' : ''}>Dívida a negociar (ainda sem valor)</label>
    <div id="bloco-valor">
      <div class="rotulo" style="margin-bottom:6px">Como é o valor?</div>
      <div class="segmento">
        <label><input type="radio" name="forma" value="fixo" ${forma === 'fixo' ? 'checked' : ''}>Fixo mensal</label>
        <label><input type="radio" name="forma" value="parcelado" ${forma === 'parcelado' ? 'checked' : ''}>Parcelado</label>
        <label><input type="radio" name="forma" value="pormes" ${forma === 'pormes' ? 'checked' : ''}>Muda todo mês</label>
      </div>
      <div data-forma="fixo">
        <div class="campo"><label for="vf">Valor mensal (R$)</label><input id="vf" name="vf" inputmode="decimal" value="${forma === 'fixo' && i.valorPadrao !== null ? esc(String(i.valorPadrao).replace('.', ',')) : ''}"></div>
        <div class="dupla">
          <div class="campo"><label for="ini">A partir de</label><input id="ini" name="ini" type="month" value="${esc(i.inicio || mesSel)}"></div>
          <div class="campo"><label for="fim">Até (opcional)</label><input id="fim" name="fim" type="month" value="${esc(forma === 'fixo' ? i.fim || '' : '')}"></div>
        </div>
      </div>
      <div data-forma="parcelado">
        <div class="campo"><label for="vp">Valor da parcela (R$)</label><input id="vp" name="vp" inputmode="decimal" value="${forma === 'parcelado' && i.valorPadrao !== null ? esc(String(i.valorPadrao).replace('.', ',')) : ''}"></div>
        <div class="dupla">
          <div class="campo"><label for="pn">Parcela em ${esc(nomeMes(refMes))}</label><input id="pn" name="pn" type="number" min="1" inputmode="numeric" value="${refNum}"></div>
          <div class="campo"><label for="pt">Total de parcelas</label><input id="pt" name="pt" type="number" min="1" inputmode="numeric" value="${i.parcelas?.total ?? ''}"></div>
        </div>
      </div>
      <p data-forma="pormes" class="texto-suave">Defina o valor de cada mês tocando nele na tela <b>Mês</b> (como fatura de cartão).</p>
    </div>
    <div class="erro" id="erro"></div>
    <div class="acoes">
      ${existente ? '<button type="button" class="btn perigo esq" data-acao="excluir">Excluir</button>' : ''}
      <button type="button" class="btn" data-acao="fechar">Cancelar</button>
      <button class="btn ouro">Salvar</button>
    </div></form>`, (d) => {
    const f = d.querySelector('#f-item');
    const sync = () => {
      const fm = f.forma.value;
      d.querySelectorAll('[data-forma]').forEach((el) => { el.hidden = el.dataset.forma !== fm; });
      d.querySelector('#bloco-valor').hidden = f.negociar.checked;
    };
    f.querySelectorAll('input[name=tipo]').forEach((r) => { r.onchange = () => { f.grupo.innerHTML = optsGrupo(f.tipo.value); }; });
    f.querySelectorAll('input[name=forma], input[name=negociar]').forEach((r) => { r.onchange = sync; });
    sync();
    if (!existente) f.nome.focus();
    f.onsubmit = (e) => {
      const erro = (m) => { e.preventDefault(); d.querySelector('#erro').textContent = m; };
      const nome = f.nome.value.trim();
      if (!nome) return erro('Dê um nome ao item.');
      const dia = f.dia.value ? Number(f.dia.value) : null;
      if (dia !== null && (dia < 1 || dia > 31)) return erro('Dia deve ser entre 1 e 31.');
      const novo = {
        id: existente?.id || `i-${Date.now().toString(36)}`, tipo: f.tipo.value, nome, grupo: f.grupo.value, dia,
        nota: f.nota.value.trim(), negociar: f.negociar.checked, valores: existente?.valores || {}, pagos: existente?.pagos || {},
        valorPadrao: null, inicio: null, fim: null, parcelas: null,
      };
      const mesOk = (m) => /^\d{4}-\d{2}$/.test(m);
      if (!novo.negociar) {
        const fm = f.forma.value;
        if (fm === 'fixo') {
          const v = parseValorBR(f.vf.value);
          if (v === null) return erro('Informe o valor mensal. Ex.: 104,90');
          if (!mesOk(f.ini.value)) return erro('Mês de início inválido (use AAAA-MM).');
          if (f.fim.value && (!mesOk(f.fim.value) || f.fim.value < f.ini.value)) return erro('O mês final deve ser depois do início.');
          if (existente && existente.valorPadrao !== null && existente.valorPadrao !== v) congelarAntes(existente, mesSel);
          Object.assign(novo, { valorPadrao: v, inicio: f.ini.value, fim: f.fim.value || null });
        } else if (fm === 'parcelado') {
          const v = parseValorBR(f.vp.value);
          const pn = Number(f.pn.value); const pt = Number(f.pt.value);
          if (v === null) return erro('Informe o valor da parcela.');
          if (!Number.isInteger(pt) || pt < 1) return erro('Informe o total de parcelas.');
          if (!Number.isInteger(pn) || pn < 1 || pn > pt) return erro(`A parcela atual deve estar entre 1 e ${pt}.`);
          if (existente && existente.valorPadrao !== null && existente.valorPadrao !== v) congelarAntes(existente, mesSel);
          const ancora = reancorarParcelas(existente, refMes, pn);
          Object.assign(novo, { valorPadrao: v, inicio: ancora.inicio, parcelas: { total: pt, numeroInicial: ancora.numeroInicial } });
        }
      }
      if (existente) Object.assign(existente, novo); else estado.itens.push(novo);
      gravar();
      aviso('Item salvo');
    };
  });
  $dlg.dataset.id = id || '';
}

/* ---------- Backup ---------- */
function baixar(nome, conteudo, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const hojeISO = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD no fuso do aparelho

$arquivo.onchange = async () => {
  const f = $arquivo.files[0];
  $arquivo.value = '';
  if (!f) return;
  try {
    const novo = importarJSON(await f.text());
    const temDados = estado.itens.length || estado.lancamentos.length || estado.decisoes.length;
    const m = mesclarEstado(estado, novo);
    if (temDados && m.novos && confirm(`Adicionar ${m.novos} item(ns) novo(s) do arquivo "${f.name}" sem apagar nada do que você já tem?

${m.nomes.slice(0, 10).join(', ')}${m.nomes.length > 10 ? '…' : ''}

(Cancelar = outras opções)`)) {
      estado = m.estado; gravar(); aviso(`${m.novos} item(ns) adicionado(s)`); return;
    }
    if (!confirm(`Substituir TODOS os dados atuais pelo backup "${f.name}" (${novo.itens.length} itens)?`)) return;
    estado = novo; gravar(); aviso('Backup importado');
  } catch (err) {
    alert(err.message);
  }
};

/* ---------- Ações ---------- */
const acoes = {
  mes: (el) => { mesSel = addMes(mesSel, Number(el.dataset.d)); render(); },
  hoje: () => { mesSel = mesAtual(); render(); },
  pago: (el) => {
    const i = porId(el.dataset.id);
    if (i.pagos[mesSel]) { caixa.desfazerBaixa(i, mesSel); gravar(); return; }
    if (estado.contas.length) { caixa.dialogoBaixa(i, mesSel); return; }
    i.pagos[mesSel] = true; gravar();
  },
  valor: (el) => dialogoValor(el.dataset.id, el.dataset.mes || mesSel),
  'valor-padrao': () => { delete porId($dlg.dataset.id).valores[$dlg.dataset.mes || mesSel]; $dlg.close(); gravar(); },
  fechar: () => $dlg.close(),
  novo: () => dialogoItem(null),
  editar: (el) => dialogoItem(el.dataset.id),
  'nova-negociar': () => dialogoItem(null, { negociar: true, grupo: 'Parcelamentos' }),
  virou: (el) => dialogoItem(el.dataset.id, { negociar: false, forma: 'parcelado', grupo: 'Parcelamentos' }),
  excluir: () => {
    const i = porId($dlg.dataset.id);
    if (!confirm(`Excluir "${i.nome}"? Isso apaga o item de todos os meses.`)) return;
    estado.itens = estado.itens.filter((x) => x !== i);
    $dlg.close(); gravar(); aviso('Item excluído');
  },
  'exp-json': () => baixar(`backup-7pilares-${hojeISO()}.json`, exportarJSON(estado), 'application/json'),
  'imp-json': () => $arquivo.click(),
  'exp-csv': () => baixar(`planilha-7pilares-${mesSel}.csv`, '﻿' + exportarCSV(estado, rangeMeses(mesSel, 12)), 'text/csv;charset=utf-8'),
  mic: (el) => ouvir(el),
  'editar-lanc': (el) => dialogoLancamento(el.dataset.id),
  'apagar-lanc': (el) => {
    const l = estado.lancamentos.find((x) => x.id === el.dataset.id);
    estado.lancamentos = estado.lancamentos.filter((x) => x !== l);
    if ($dlg.open) $dlg.close();
    gravar();
    aviso(`Apagado: ${l.descricao}`, () => { estado.lancamentos.push(l); gravar(); });
  },
  restaurar: () => {
    if (!confirm(planilha ? 'Apagar tudo o que foi editado e voltar aos dados da planilha original?' : 'Apagar todos os dados deste aparelho?')) return;
    estado = estadoInicial(); gravar(); aviso(planilha ? 'Dados restaurados' : 'Dados apagados');
  },
};

document.addEventListener('submit', (e) => {
  if (e.target.id !== 'f-lancar') return;
  e.preventDefault();
  const inp = document.getElementById('lancar-txt');
  if (inp.value.trim() && lancar(inp.value)) document.getElementById('lancar-txt')?.blur();
});

document.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-aba]');
  if (tab) {
    if (tab.dataset.aba === 'decisoes' && aba === 'decisoes') decisoes.fecharDetalhe();
    aba = tab.dataset.aba; document.body.classList.remove('menu-aberto'); render(); window.scrollTo(0, 0); return;
  }
  const el = e.target.closest('[data-acao]');
  if (el && acoes[el.dataset.acao]) { e.preventDefault(); acoes[el.dataset.acao](el); }
});

const TITULOS = { conta: 'Minha conta', painel: 'Dashboard', mes: 'Mês atual', planilha: 'Planilha por trimestre', itens: 'Contas fixas e receitas', caixa: 'Caixa e saldos', mais: 'Configurações' };

function render() {
  // guarda o foco para não perder o campo ao redesenhar (ex.: tabela de notas)
  const a = document.activeElement;
  const foco = a && $app.contains(a) ? (a.id ? `#${CSS.escape(a.id)}` : a.dataset.op ? `[data-op="${CSS.escape(a.dataset.op)}"][data-crit="${CSS.escape(a.dataset.crit)}"]` : null) : null;
  if (!itemMenu(aba) && !TITULOS[aba]) aba = 'painel';
  const telas = { caixa: caixa.tela, conta: telaConta, painel: telaPainel, mes: telaMes, planilha: telaPlanilha, itens: telaItens, mais: telaMais, decisoes: decisoes.tela };
  $app.innerHTML = aba.startsWith('breve-') ? telaBreve() : telas[aba]();
  document.getElementById('cab-h1').textContent = aba === 'decisoes' ? decisoes.titulo() : TITULOS[aba] || itemMenu(aba)?.nome || '';
  document.getElementById('cab-pilar').textContent = aba === 'mais' || aba === 'conta' ? 'Conta' : pilarDe(aba)?.pilar ? `Pilar ${pilarDe(aba).secao}` : (pilarDe(aba)?.secao || '');
  document.title = `${document.getElementById('cab-h1').textContent} — Grupo 7 Pilares`;
  renderMenu();
  statusSync();
  document.querySelectorAll('#abas button[data-aba]').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === aba));
  if (foco) $app.querySelector(foco)?.focus();
}

const decisoes = criarDecisoes({
  est: () => estado, gravar, esc, R, abrir, aviso, render, $dlg,
  salvarSemRender: () => salvar(estado),
  sobraAtual: () => totaisDoMes(estado.itens, mesAtual(), estado.lancamentos).sobra,
  categoriasGasto: () => categoriasDe('saida'),
  hoje: hojeISO,
  logado: nuvem.logado,
  pesquisarIA: nuvem.pesquisarIA,
  irConta: () => { aba = 'conta'; modoConta = 'criar'; render(); window.scrollTo(0, 0); },
});
const caixa = criarCaixa({ est: () => estado, gravar, esc, R, abrir, aviso, $dlg, hoje: hojeISO });
Object.assign(acoes, decisoes.acoes, caixa.acoes, {
  'modo-conta': (el) => { modoConta = el.value; render(); },
  'sync-agora': () => (localStorage.getItem(PENDENTE) ? enviarAgora() : sincronizar()).then(() => render()),
  sair: () => {
    const apagar = confirm('Sair da conta.\n\nOK = também apagar os dados deste aparelho (recomendado em aparelho de outra pessoa).\nCancelar = sair e manter os dados aqui.');
    nuvem.sair(); localStorage.removeItem(PENDENTE);
    if (apagar) { estado = estadoVazio(); salvar(estado); }
    sync = 'local'; aba = 'painel'; render(); aviso('Você saiu da conta');
  },
  'menu-abrir': () => document.body.classList.add('menu-aberto'),
  'menu-fechar': () => document.body.classList.remove('menu-aberto'),
  'dec-nova-painel': () => { aba = 'decisoes'; decisoes.fecharDetalhe(); render(); decisoes.acoes['dec-nova'](); },
  'dec-ir': (el) => { aba = 'decisoes'; decisoes.abrirDecisao(el.dataset.id); render(); window.scrollTo(0, 0); },
  'pago-atual': (el) => {
    const i = porId(el.dataset.id);
    if (estado.contas.length) { caixa.dialogoBaixa(i, mesAtual()); return; }
    i.pagos[mesAtual()] = true; gravar(); aviso(`${i.nome} marcado como pago`, () => { delete i.pagos[mesAtual()]; gravar(); });
  },
});
document.addEventListener('change', (e) => { if (aba === 'decisoes') decisoes.aoMudar(e); });
relogio(); setInterval(relogio, 30000);

if (/^#(entrar|criar)$/.test(location.hash)) { aba = nuvem.logado() ? 'conta' : 'conta'; modoConta = location.hash === '#criar' ? 'criar' : 'entrar'; history.replaceState(null, '', location.pathname); }
render();
sincronizar();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js?v=1798388970').catch(() => {});
}
