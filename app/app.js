import {
  addMes, rangeMeses, mesAtual, nomeMes, parcelaDoMes, valorDoMes, itensDoMes, totaisDoMes,
  proximosVencimentos, parseValorBR, formatBRL, fimItem, reancorarParcelas, congelarAntes,
  parseLancamento, lancamentosDoMes, categorizar, gastosPorCategoria, normalizarTexto,
  CATEGORIAS_GASTO, CATEGORIAS_ENTRADA,
} from './logic.js?v=1798327025';
import { carregar, salvar, exportarJSON, importarJSON, exportarCSV } from './storage.js?v=1798327025';
import { estadoVazio, GRUPOS_SAIDA, GRUPOS_ENTRADA } from './seed.js?v=1798327025';

// dados da planilha só existem no computador (arquivo não publicado); no site publicado o app começa vazio
const planilha = null;
const estadoInicial = () => (planilha ? planilha.criarDadosIniciais() : estadoVazio());

let estado = carregar(localStorage, estadoInicial());
let mesSel = mesAtual();
let aba = 'mes';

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

function gravar() { salvar(estado); render(); }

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
  const l = { id: `l-${Date.now().toString(36)}`, ...r, categoria: categorizar(r.descricao, r.tipo, estado.regras) };
  estado.lancamentos.push(l);
  mesSel = l.data.slice(0, 7);
  gravar();
  const [a, m, d] = l.data.split('-');
  aviso(`${l.tipo === 'saida' ? 'Gasto' : 'Entrada'} ${formatBRL(l.valor)} · ${l.descricao} · ${l.categoria} · ${d}/${m}`, () => {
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
function telaPlanilha() {
  const meses = rangeMeses(mesSel, 6);
  const cab = `<tr><th>Item</th>${meses.map((m) => `<th>${esc(nomeMes(m).replace(/ (\d{2})(\d{2})$/, '/$2'))}</th>`).join('')}</tr>`;
  const corpo = ['saida', 'entrada'].map((tipo) => {
    const itens = estado.itens.filter((i) => i.tipo === tipo && !i.negociar).map((item) => ({ item }));
    const grupos = agrupar(itens, tipo);
    return `<tr class="secao"><td>${tipo === 'saida' ? 'SAÍDAS' : 'CAPITAL'}</td>${meses.map(() => '<td></td>').join('')}</tr>
      ${grupos.map(([g, ls]) => `<tr class="grupo"><td>${esc(g)}</td>${meses.map(() => '<td></td>').join('')}</tr>
        ${ls.map(({ item }) => `<tr><td title="${esc(item.nome)}">${item.dia ? `<span class="texto-suave">${esc(item.dia)} · </span>` : ''}${esc(item.nome)}</td>
          ${meses.map((m) => {
            const v = valorDoMes(item, m);
            if (v === null) return '<td></td>';
            const p = parcelaDoMes(item, m);
            return `<td class="${item.pagos?.[m] ? 'pago' : ''}">${R(v)}${p ? `<span class="parc">${parcTxt(p)}</span>` : ''}</td>`;
          }).join('')}</tr>`).join('')}`).join('')}`;
  }).join('');
  const tot = meses.map((m) => totaisDoMes(estado.itens, m, estado.lancamentos));
  const pe = `<tr class="total"><td>Total saídas</td>${tot.map((t) => `<td class="neg">${R(t.saidas)}</td>`).join('')}</tr>
    <tr class="total"><td>Total entradas</td>${tot.map((t) => `<td class="pos">${R(t.entradas)}</td>`).join('')}</tr>
    <tr class="total sobra"><td>Sobra</td>${tot.map((t) => `<td class="${t.sobra < 0 ? 'neg' : ''}">${R(t.sobra)}</td>`).join('')}</tr>`;
  return `${navMes()}
    <p class="texto-suave" style="text-align:center">6 meses a partir de ${esc(nomeMes(mesSel))} · ✓ = pago/recebido</p>
    <div class="tabela-wrap"><table>${cab}${corpo}${pe}</table></div>`;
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
      <button class="btn largo" data-acao="imp-json">Importar backup</button>
      <button class="btn largo" data-acao="exp-csv">Exportar planilha (.csv) — 12 meses a partir de ${esc(nomeMes(mesSel))}</button>
      <button class="btn perigo largo" data-acao="restaurar">${planilha ? 'Restaurar dados da planilha original' : 'Apagar todos os dados deste aparelho'}</button>
    </div>`;
}

/* ---------- Diálogos ---------- */
function abrir(html, aoAbrir) {
  $dlg.innerHTML = html;
  $dlg.showModal();
  aoAbrir?.($dlg);
}

function dialogoValor(id) {
  const item = porId(id);
  const atual = valorDoMes(item, mesSel);
  const temPadrao = item.valorPadrao !== null && item.valores?.[mesSel] !== undefined;
  abrir(`<form method="dialog" id="f-valor">
    <h2>${esc(item.nome)}</h2>
    <p class="texto-suave">Valor de ${esc(nomeMes(mesSel))}. Os outros meses não mudam.</p>
    <div class="campo"><label for="v">Valor (R$)</label>
      <input id="v" name="v" inputmode="decimal" autocomplete="off" value="${atual === null ? '' : esc(String(atual).replace('.', ','))}"></div>
    <div class="erro" id="erro"></div>
    <div class="acoes">
      ${temPadrao ? `<button type="button" class="btn esq" data-acao="valor-padrao">Voltar a ${R(item.valorPadrao)}</button>` : ''}
      <button type="button" class="btn" data-acao="fechar">Cancelar</button>
      <button class="btn ouro">Salvar</button>
    </div></form>`, (d) => {
    const inp = d.querySelector('#v'); inp.focus(); inp.select();
    d.querySelector('#f-valor').onsubmit = (e) => {
      const n = parseValorBR(inp.value);
      if (inp.value.trim() === '') { delete item.valores[mesSel]; }
      else if (n === null) { e.preventDefault(); d.querySelector('#erro').textContent = 'Valor inválido. Ex.: 1.196,31'; return; }
      else item.valores[mesSel] = n;
      gravar();
    };
  });
  $dlg.dataset.id = id;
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
const hojeISO = () => new Date().toISOString().slice(0, 10);

$arquivo.onchange = async () => {
  const f = $arquivo.files[0];
  $arquivo.value = '';
  if (!f) return;
  try {
    const novo = importarJSON(await f.text());
    if (!confirm(`Substituir todos os dados atuais pelo backup "${f.name}" (${novo.itens.length} itens)?`)) return;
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
    if (i.pagos[mesSel]) delete i.pagos[mesSel]; else i.pagos[mesSel] = true;
    gravar();
  },
  valor: (el) => dialogoValor(el.dataset.id),
  'valor-padrao': () => { delete porId($dlg.dataset.id).valores[mesSel]; $dlg.close(); gravar(); },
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
  if (tab) { aba = tab.dataset.aba; render(); window.scrollTo(0, 0); return; }
  const el = e.target.closest('[data-acao]');
  if (el && acoes[el.dataset.acao]) { e.preventDefault(); acoes[el.dataset.acao](el); }
});

function render() {
  const telas = { mes: telaMes, planilha: telaPlanilha, itens: telaItens, mais: telaMais };
  $app.innerHTML = telas[aba]();
  document.querySelectorAll('#abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === aba));
}

render();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js?v=1798327025').catch(() => {});
}
