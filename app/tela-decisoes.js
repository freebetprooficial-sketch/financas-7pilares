// Tela do pilar Pesquisa: Decisão de Compra (lista + detalhe em 4 etapas).
import {
  ETAPAS, STATUS, URGENCIAS, novaDecisao, novaOpcao, notaOpcao, ranking, etapaAtual,
  impactoNoMes, alertas, promptPesquisa, linkChatGPT, linkGrok, faixa,
} from './decisoes.js?v=1798388157';
import { parseValorBR, formatBRL, categorizar } from './logic.js?v=1798388157';

const linkSeguro = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');

export function criarDecisoes(ctx) {
  const { est, gravar, esc, R, abrir, aviso, sobraAtual, categoriasGasto, hoje } = ctx;
  let selId = null;
  let pesquisando = null; // id da decisão com pesquisa automática em andamento

  const lista = () => est().decisoes;
  const porId = (id) => lista().find((d) => d.id === id);
  const sel = () => porId(selId);

  function passos(d) {
    const atual = etapaAtual(d);
    const idx = ETAPAS.findIndex((e) => e.id === atual);
    return `<ol class="passos">${ETAPAS.map((e, i) => `<li class="${i < idx || d.status !== 'aberta' ? 'feito' : i === idx ? 'agora' : ''}">
      <span class="passo-n">${i < idx || d.status !== 'aberta' ? '✓' : i + 1}</span><span class="passo-t">${e.nome}</span></li>`).join('')}</ol>`;
  }

  function melhor(d) { return ranking(d)[0] || null; }

  function cartao(d) {
    const m = melhor(d);
    return `<button class="dec-card" data-acao="dec-abrir" data-id="${esc(d.id)}">
      <div class="dec-topo"><span class="dec-titulo">${esc(d.titulo)}</span>
        <span class="selo selo-${esc(d.status)}">${esc(STATUS[d.status])}</span></div>
      ${passos(d)}
      <div class="dec-rodape"><span>${d.opcoes.length} opç${d.opcoes.length === 1 ? 'ão' : 'ões'}</span>
        ${m && m.nota !== null ? `<span>Melhor: <b>${esc(m.opcao.nome)}</b> · ${m.nota}/100</span>` : '<span class="texto-suave">sem análise ainda</span>'}</div>
    </button>`;
  }

  function telaLista() {
    const ds = [...lista()].sort((a, b) => (a.status === 'aberta' ? 0 : 1) - (b.status === 'aberta' ? 0 : 1) || b.criado.localeCompare(a.criado));
    const economia = lista().filter((d) => d.status === 'desistiu').reduce((s, d) => s + (melhor(d)?.opcao.preco || d.orcamento || 0), 0);
    return `<div class="pag-intro">
        <p>Toda compra passa por <b>Decisão → Pesquisa → Análise → Veredito</b>. A IA pesquisa por você antes de gastar.</p>
        <button class="btn ouro" data-acao="dec-nova">+ Nova decisão de compra</button>
      </div>
      <div class="kpis kpis-3">
        <div class="kpi"><div class="rot">Em andamento</div><div class="val">${lista().filter((d) => d.status === 'aberta').length}</div></div>
        <div class="kpi"><div class="rot">Compradas com análise</div><div class="val">${lista().filter((d) => d.status === 'comprado').length}</div></div>
        <div class="kpi"><div class="rot">Deixou de gastar</div><div class="val pos">${R(economia)}</div></div>
      </div>
      ${ds.length ? `<div class="dec-grade">${ds.map(cartao).join('')}</div>`
        : `<div class="card vazio-grande"><div class="vazio-ic">⚖︎</div><h2>Nenhuma decisão ainda</h2>
          <p class="texto-suave">Vai comprar um equipamento, um carro, um curso? Comece aqui. A IA traz opções, preços reais, custo total e um veredito.</p>
          <button class="btn ouro" data-acao="dec-nova">Começar minha primeira decisão</button></div>`}`;
  }

  function blocoDecisao(d) {
    return `<section class="painel-bloco"><div class="bloco-cab"><h2><span class="n">1</span> Decisão</h2>
        <button class="btn" data-acao="dec-editar">Editar</button></div>
      <dl class="fatos">
        <div><dt>Por quê</dt><dd>${esc(d.motivo) || '<span class="neg">Falta dizer para que serve</span>'}</dd></div>
        <div><dt>Orçamento</dt><dd>${d.orcamento !== null ? R(d.orcamento) : '—'}</dd></div>
        <div><dt>Urgência</dt><dd>${esc(URGENCIAS[d.urgencia])}</dd></div>
        <div><dt>Obrigatório</dt><dd>${esc(d.requisitos) || '—'}</dd></div>
      </dl></section>`;
  }

  function blocoPesquisa(d) {
    return `<section class="painel-bloco"><div class="bloco-cab"><h2><span class="n">2</span> Pesquisa</h2>
        <button class="btn" data-acao="dec-opcao">+ Opção</button></div>
      <div class="ia-barra">
        <span class="ia-rot">Pesquisar com IA</span>
        ${pesquisando === d.id
          ? '<div class="ia-carregando"><span class="giro"></span>A IA está pesquisando lojas e preços… (leva uns 30 segundos)</div>'
          : `<button class="btn ouro ia-auto" data-acao="dec-ia-auto">✦ Pesquisa automática</button>`}
        <span class="ia-ou">ou abrir em:</span>
        <a class="btn ia" href="${esc(linkChatGPT(promptPesquisa(d, sobraAtual(), hoje())))}" target="_blank" rel="noopener">ChatGPT ↗</a>
        <a class="btn ia" href="${esc(linkGrok(promptPesquisa(d, sobraAtual(), hoje())))}" target="_blank" rel="noopener">Grok ↗</a>
        <button class="btn" data-acao="dec-copiar">Copiar pedido</button>
      </div>
      <p class="texto-suave peq">${ctx.logado() ? 'A pesquisa automática' : 'Com uma conta, a pesquisa automática'} busca opções reais, preenche as opções e as notas sozinha. A IA recebe o que você quer, o orçamento, a sobra do mês e os critérios, e devolve opções com preço, fonte, custo total e veredito. Cadastre abaixo as opções que ela trouxer.</p>
      <div class="lista">${d.opcoes.length ? d.opcoes.map((o) => `<div class="linha clicavel ${o.eliminada ? 'eliminada' : ''}" data-acao="dec-opcao" data-id="${esc(o.id)}">
          <div class="info"><div class="nome">${esc(o.nome)}${o.eliminada ? '<span class="chip neg-chip">eliminada</span>' : ''}</div>
            <div class="nota">${esc(o.obs || (linkSeguro(o.link) ? new URL(linkSeguro(o.link)).hostname : 'sem observação'))}</div></div>
          <span class="valor">${o.preco !== null ? R(o.preco) : '—'}</span></div>`).join('')
        : '<div class="vazio">Nenhuma opção ainda. Use a IA acima ou cadastre as que você já viu.</div>'}</div>
      <div class="campo" style="margin-top:12px"><label for="dec-ia">Resposta da IA (cole aqui para guardar)</label>
        <textarea id="dec-ia" rows="4" placeholder="Cole aqui a análise do ChatGPT ou do Grok">${esc(d.analiseIA)}</textarea></div>
    </section>`;
  }

  function blocoAnalise(d) {
    if (!d.opcoes.length) return `<section class="painel-bloco desligado"><h2><span class="n">3</span> Análise</h2><p class="texto-suave">Cadastre opções para comparar.</p></section>`;
    const rk = ranking(d);
    const sobra = sobraAtual();
    const top = rk[0];
    const imp = impactoNoMes(top?.opcao.preco, sobra);
    const al = alertas(d, sobra);
    return `<section class="painel-bloco"><h2><span class="n">3</span> Análise</h2>
      <p class="texto-suave peq">Dê uma nota de 0 a 10 a cada opção em cada critério (use a tabela da IA). O peso diz o quanto o critério importa pra você.</p>
      <div class="tabela-wrap"><table class="matriz">
        <thead><tr><th>Critério</th><th>Peso</th>${d.opcoes.map((o) => `<th>${esc(o.nome)}</th>`).join('')}</tr></thead>
        <tbody>${d.criterios.map((c) => `<tr><td class="crit">${esc(c.nome)}</td>
          <td><select class="peso" data-crit="${esc(c.id)}" aria-label="Peso de ${esc(c.nome)}">${[0, 1, 2, 3, 4, 5].map((p) => `<option ${p === c.peso ? 'selected' : ''}>${p}</option>`).join('')}</select></td>
          ${d.opcoes.map((o) => `<td><input class="nota-in" type="number" min="0" max="10" step="1" inputmode="numeric" ${o.eliminada ? 'disabled' : ''}
            data-op="${esc(o.id)}" data-crit="${esc(c.id)}" value="${o.notas[c.id] ?? ''}" aria-label="Nota de ${esc(o.nome)} em ${esc(c.nome)}"></td>`).join('')}</tr>`).join('')}</tbody>
        <tfoot><tr><td>Nota final</td><td></td>${d.opcoes.map((o) => {
          const n = notaOpcao(o, d.criterios); const f = faixa(n);
          return `<td><b class="nota-final f-${f?.id || 'nd'}">${n === null ? '—' : n}</b></td>`;
        }).join('')}</tr></tfoot>
      </table></div>
      ${top && top.nota !== null ? `<div class="veredito-ia f-${faixa(top.nota).id}">
          <div><div class="rot">Melhor opção</div><div class="v-nome">${esc(top.opcao.nome)} · ${top.nota}/100</div>
          <div class="v-faixa">${esc(faixa(top.nota).nome)}</div></div>
          ${imp ? `<div><div class="rot">Sobra do mês depois</div><div class="v-nome ${imp.depois < 0 ? 'neg' : ''}">${R(imp.depois)}</div>
            <div class="v-faixa">${imp.pct !== null ? `${String(imp.pct).replace('.', ',')}% da sobra` : 'mês já está no vermelho'}</div></div>` : ''}
        </div>` : ''}
      ${al.length ? `<ul class="alertas">${al.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
    </section>`;
  }

  function blocoVeredito(d) {
    if (d.status !== 'aberta') {
      const escolhida = d.opcoes.find((o) => o.id === d.escolha);
      const [a, m, dd] = (d.decididoEm || '').split('-');
      return `<section class="painel-bloco veredito-final"><h2><span class="n">4</span> Veredito</h2>
        <p class="v-grande">${esc(STATUS[d.status])}${escolhida ? `: ${esc(escolhida.nome)}` : ''}</p>
        <p class="texto-suave">${d.decididoEm ? `Decidido em ${dd}/${m}/${a}.` : ''}
          ${d.status === 'esperar' && d.revisarEm ? ` Rever em ${d.revisarEm.split('-').reverse().join('/')}.` : ''}
          ${d.lancamentoId ? ' Gasto lançado no Financeiro.' : ''}</p>
        <button class="btn" data-acao="dec-reabrir">Reabrir decisão</button></section>`;
    }
    const pronto = etapaAtual(d) === 'veredito';
    return `<section class="painel-bloco ${pronto ? '' : 'desligado'}"><h2><span class="n">4</span> Veredito</h2>
      <p class="texto-suave peq">${pronto ? 'A análise está completa. Qual é a decisão?' : 'Complete as etapas acima para decidir com segurança. (Você pode decidir antes, mas o app vai te lembrar.)'}</p>
      <div class="pilha-h">
        <button class="btn ouro" data-acao="dec-comprar">Comprar</button>
        <button class="btn" data-acao="dec-esperar">Esperar</button>
        <button class="btn" data-acao="dec-desistir">Desistir</button>
      </div></section>`;
  }

  function telaDetalhe(d) {
    return `<button class="voltar" data-acao="dec-voltar">‹ Todas as decisões</button>
      <div class="dec-cab"><h1 class="dec-h1">${esc(d.titulo)}</h1>${passos(d)}</div>
      <div class="dec-colunas"><div>${blocoDecisao(d)}${blocoPesquisa(d)}</div>
      <div>${blocoAnalise(d)}${blocoVeredito(d)}
        <button class="btn perigo peq-btn" data-acao="dec-apagar">Apagar esta decisão</button></div></div>`;
  }

  function tela() {
    const d = sel();
    if (selId && !d) selId = null;
    return d ? telaDetalhe(d) : telaLista();
  }

  function titulo() { return sel() ? 'Decisão de compra' : 'Decisões de compra'; }

  /* ---------- diálogos ---------- */
  function dialogoDecisao(d) {
    const nova = !d;
    abrir(`<form method="dialog" id="f-dec">
      <h2>${nova ? 'Nova decisão de compra' : 'Editar decisão'}</h2>
      <div class="campo"><label for="dt">O que você quer comprar?</label><input id="dt" name="dt" required placeholder="Ex.: impressora para o escritório" value="${esc(d?.titulo || '')}"></div>
      <div class="campo"><label for="dm">Para quê? Qual problema resolve?</label><textarea id="dm" name="dm" rows="2" placeholder="Ex.: imprimir 200 contratos por mês">${esc(d?.motivo || '')}</textarea></div>
      <div class="dupla">
        <div class="campo"><label for="do">Orçamento máximo (R$)</label><input id="do" name="do" inputmode="decimal" placeholder="opcional" value="${d?.orcamento != null ? esc(String(d.orcamento).replace('.', ',')) : ''}"></div>
        <div class="campo"><label for="du">Urgência</label><select id="du" name="du">${Object.entries(URGENCIAS).map(([k, v]) => `<option value="${k}" ${(d?.urgencia || 'media') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      </div>
      <div class="campo"><label for="dr">Requisitos obrigatórios</label><input id="dr" name="dr" placeholder="Ex.: Wi-Fi, nota fiscal, garantia de 1 ano" value="${esc(d?.requisitos || '')}"></div>
      <div class="erro" id="erro"></div>
      <div class="acoes"><button type="button" class="btn" data-acao="fechar">Cancelar</button><button class="btn ouro">${nova ? 'Criar e pesquisar' : 'Salvar'}</button></div>
    </form>`, (dl) => {
      const f = dl.querySelector('#f-dec');
      f.dt.focus();
      f.onsubmit = (e) => {
        const titulo = f.dt.value.trim();
        if (!titulo) { e.preventDefault(); dl.querySelector('#erro').textContent = 'Diga o que você quer comprar.'; return; }
        const orc = f.do.value.trim() ? parseValorBR(f.do.value) : null;
        if (f.do.value.trim() && !(orc > 0)) { e.preventDefault(); dl.querySelector('#erro').textContent = 'Orçamento inválido. Ex.: 1.500,00'; return; }
        const dados = { titulo, motivo: f.dm.value.trim(), orcamento: orc, urgencia: f.du.value, requisitos: f.dr.value.trim() };
        if (nova) { const n = novaDecisao(dados, hoje()); lista().push(n); selId = n.id; } else Object.assign(d, dados);
        gravar();
      };
    });
  }

  function dialogoOpcao(d, o) {
    const nova = !o;
    abrir(`<form method="dialog" id="f-op">
      <h2>${nova ? 'Nova opção' : 'Editar opção'}</h2>
      <div class="campo"><label for="on">Produto / serviço</label><input id="on" name="on" required placeholder="Ex.: Epson L3250 — Magazine" value="${esc(o?.nome || '')}"></div>
      <div class="dupla">
        <div class="campo"><label for="op">Preço (R$)</label><input id="op" name="op" inputmode="decimal" value="${o?.preco != null ? esc(String(o.preco).replace('.', ',')) : ''}"></div>
        <div class="campo"><label for="ol">Link</label><input id="ol" name="ol" type="url" placeholder="https://" value="${esc(o?.link || '')}"></div>
      </div>
      <div class="campo"><label for="oo">Observação (prós, contras, frete…)</label><textarea id="oo" name="oo" rows="2">${esc(o?.obs || '')}</textarea></div>
      <label class="marcar"><input type="checkbox" name="oe" ${o?.eliminada ? 'checked' : ''}><span>Não atende um requisito obrigatório (eliminar)</span></label>
      ${linkSeguro(o?.link) ? `<p><a class="link-ouro" href="${esc(linkSeguro(o.link))}" target="_blank" rel="noopener">Abrir link ↗</a></p>` : ''}
      <div class="erro" id="erro"></div>
      <div class="acoes">${nova ? '' : '<button type="button" class="btn perigo esq" data-acao="dec-op-apagar">Apagar</button>'}
        <button type="button" class="btn" data-acao="fechar">Cancelar</button><button class="btn ouro">Salvar</button></div>
    </form>`, (dl) => {
      const f = dl.querySelector('#f-op');
      dl.dataset.op = o?.id || '';
      f.on.focus();
      f.onsubmit = (e) => {
        const nome = f.on.value.trim();
        const preco = f.op.value.trim() ? parseValorBR(f.op.value) : null;
        const erro = (m) => { e.preventDefault(); dl.querySelector('#erro').textContent = m; };
        if (!nome) return erro('Dê um nome à opção.');
        if (f.op.value.trim() && !(preco > 0)) return erro('Preço inválido. Ex.: 899,90');
        const dados = { nome, preco, link: f.ol.value.trim(), obs: f.oo.value.trim(), eliminada: f.oe.checked };
        if (nova) d.opcoes.push({ ...novaOpcao(dados), eliminada: dados.eliminada }); else Object.assign(o, dados);
        gravar();
      };
    });
  }

  function dialogoComprar(d) {
    const rk = ranking(d).filter((r) => !r.opcao.eliminada);
    const al = alertas(d, sobraAtual());
    const cats = categoriasGasto();
    const opts = rk.length ? rk : d.opcoes.map((o) => ({ opcao: o, nota: null }));
    abrir(`<form method="dialog" id="f-comp">
      <h2>Comprar</h2>
      ${al.length ? `<ul class="alertas">${al.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '<p class="pos">Análise completa. Boa compra!</p>'}
      ${opts.length ? `<div class="campo"><label for="ce">Qual opção?</label><select id="ce" name="ce">${opts.map((r) => `<option value="${esc(r.opcao.id)}">${esc(r.opcao.nome)}${r.nota !== null ? ` · ${r.nota}/100` : ''}</option>`).join('')}</select></div>` : ''}
      <div class="dupla">
        <div class="campo"><label for="cv">Valor pago (R$)</label><input id="cv" name="cv" inputmode="decimal" value="${opts[0]?.opcao.preco != null ? esc(String(opts[0].opcao.preco).replace('.', ',')) : ''}"></div>
        <div class="campo"><label for="cd">Data</label><input id="cd" name="cd" type="date" value="${hoje()}"></div>
      </div>
      <div class="campo"><label for="cc">Categoria</label><select id="cc" name="cc">${cats.map((c) => `<option ${c === categorizar(d.titulo, 'saida', est().regras) ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
      <label class="marcar"><input type="checkbox" name="cl" checked><span>Lançar o gasto no Financeiro</span></label>
      <div class="erro" id="erro"></div>
      <div class="acoes"><button type="button" class="btn" data-acao="fechar">Cancelar</button><button class="btn ouro">Confirmar compra</button></div>
    </form>`, (dl) => {
      const f = dl.querySelector('#f-comp');
      if (f.ce) f.ce.onchange = () => { const o = d.opcoes.find((x) => x.id === f.ce.value); if (o?.preco != null) f.cv.value = String(o.preco).replace('.', ','); };
      f.onsubmit = (e) => {
        const valor = parseValorBR(f.cv.value);
        const erro = (m) => { e.preventDefault(); dl.querySelector('#erro').textContent = m; };
        if (f.cl.checked && !(valor > 0)) return erro('Informe o valor pago.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f.cd.value)) return erro('Data inválida.');
        const o = f.ce ? d.opcoes.find((x) => x.id === f.ce.value) : null;
        if (f.cl.checked) {
          const l = { id: `l-${Date.now().toString(36)}`, data: f.cd.value, tipo: 'saida', valor,
            descricao: o ? `${d.titulo} — ${o.nome}` : d.titulo, categoria: f.cc.value };
          est().lancamentos.push(l); d.lancamentoId = l.id;
        }
        Object.assign(d, { status: 'comprado', escolha: o?.id || null, decididoEm: f.cd.value });
        gravar(); aviso(f.cl.checked ? 'Compra registrada e lançada no Financeiro' : 'Compra registrada');
      };
    });
  }

  function dialogoEsperar(d) {
    abrir(`<form method="dialog" id="f-esp"><h2>Esperar</h2>
      <p class="texto-suave">Boa decisão quando não é urgente: preços caem em promoções e a necessidade fica mais clara.</p>
      <div class="campo"><label for="er">Rever em</label><input id="er" name="er" type="date" value="${(() => { const x = new Date(); x.setDate(x.getDate() + 30); return x.toLocaleDateString('sv-SE'); })()}"></div>
      <div class="acoes"><button type="button" class="btn" data-acao="fechar">Cancelar</button><button class="btn ouro">Salvar</button></div></form>`, (dl) => {
      const f = dl.querySelector('#f-esp');
      f.onsubmit = () => {
        Object.assign(d, { status: 'esperar', decididoEm: hoje(), revisarEm: /^\d{4}-\d{2}-\d{2}$/.test(f.er.value) ? f.er.value : null });
        gravar(); aviso('Decisão adiada');
      };
    });
  }

  function aplicarAnalise(d, a) {
    const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
    let novas = 0;
    for (const o of a.opcoes) {
      const nome = o.loja ? `${o.nome} — ${o.loja}` : o.nome;
      const existente = d.opcoes.find((x) => norm(x.nome) === norm(nome) || norm(x.nome) === norm(o.nome));
      if (existente) {
        if (existente.preco === null) existente.preco = o.preco;
        if (!existente.link) existente.link = o.link;
        if (!existente.obs) existente.obs = o.obs;
        Object.entries(o.notas).forEach(([k, v]) => { if (existente.notas[k] === undefined) existente.notas[k] = v; });
        if (o.eliminada) existente.eliminada = true;
      } else {
        d.opcoes.push({ ...novaOpcao({ nome, preco: o.preco, link: o.link, obs: o.obs }), notas: { ...o.notas }, eliminada: o.eliminada });
        novas++;
      }
    }
    const acao = { comprar: 'COMPRAR', negociar: 'NEGOCIAR', esperar: 'ESPERAR', nao_comprar: 'NÃO COMPRAR' }[a.veredito.acao];
    const [aa, mm, dd] = hoje().split('-');
    d.analiseIA = [
      `Pesquisa automática — ${dd}/${mm}/${aa}`,
      a.resumo && `\n${a.resumo}`,
      `\nVEREDITO DA IA: ${acao}${a.veredito.motivo ? ` — ${a.veredito.motivo}` : ''}`,
      a.alternativas && `\nAlternativas: ${a.alternativas}`,
      a.riscos && `\nRiscos: ${a.riscos}`,
      a.fontes.length && `\nFontes:\n${a.fontes.join('\n')}`,
      d.analiseIA && `\n— Anotações anteriores —\n${d.analiseIA}`,
    ].filter(Boolean).join('\n');
    return novas;
  }

  const acoes = {
    'dec-ia-auto': async () => {
      if (!ctx.logado()) {
        if (confirm('A pesquisa automática precisa de uma conta (7 dias grátis). Criar agora?')) ctx.irConta();
        return;
      }
      const d = sel(); if (!d || pesquisando) return;
      pesquisando = d.id; ctx.render();
      try {
        const r = await ctx.pesquisarIA(promptPesquisa(d, sobraAtual(), hoje()), d.criterios);
        const alvo = porId(d.id);
        if (alvo) { const n = aplicarAnalise(alvo, r.analise); pesquisando = null; gravar(); aviso(`Pesquisa pronta: ${n} opç${n === 1 ? 'ão nova' : 'ões novas'}. Restam ${r.restantesHoje} hoje.`); }
      } catch (e) {
        aviso(e.message || 'A pesquisa falhou. Tente de novo.');
      } finally {
        if (pesquisando) { pesquisando = null; ctx.render(); }
      }
    },
    'dec-nova': () => dialogoDecisao(null),
    'dec-abrir': (el) => { selId = el.dataset.id; ctx.render(); window.scrollTo(0, 0); },
    'dec-voltar': () => { selId = null; ctx.render(); },
    'dec-editar': () => dialogoDecisao(sel()),
    'dec-opcao': (el) => dialogoOpcao(sel(), sel().opcoes.find((o) => o.id === el.dataset.id)),
    'dec-op-apagar': () => {
      const d = sel(); const id = ctx.$dlg.dataset.op;
      d.opcoes = d.opcoes.filter((o) => o.id !== id); ctx.$dlg.close(); gravar(); aviso('Opção apagada');
    },
    'dec-copiar': async () => {
      const txt = promptPesquisa(sel(), sobraAtual(), hoje());
      try { await navigator.clipboard.writeText(txt); aviso('Pedido copiado. Cole no ChatGPT, Grok ou Claude.'); }
      catch { abrir(`<h2>Pedido para a IA</h2><textarea rows="14" readonly style="width:100%">${esc(txt)}</textarea><div class="acoes"><button class="btn" data-acao="fechar">Fechar</button></div>`); }
    },
    'dec-comprar': () => dialogoComprar(sel()),
    'dec-esperar': () => dialogoEsperar(sel()),
    'dec-desistir': () => {
      const d = sel();
      if (!confirm(`Desistir de "${d.titulo}"? O valor entra como "deixou de gastar".`)) return;
      Object.assign(d, { status: 'desistiu', decididoEm: hoje() }); gravar(); aviso('Dinheiro preservado 👏');
    },
    'dec-reabrir': () => { Object.assign(sel(), { status: 'aberta', decididoEm: null, revisarEm: null }); gravar(); },
    'dec-apagar': () => {
      const d = sel();
      if (!confirm(`Apagar a decisão "${d.titulo}"? (O gasto lançado, se houver, continua no Financeiro.)`)) return;
      est().decisoes = lista().filter((x) => x !== d); selId = null; gravar(); aviso('Decisão apagada');
    },
  };

  // edições diretas na tela (notas, pesos, resposta da IA)
  function aoMudar(e) {
    const d = sel(); if (!d) return false;
    const t = e.target;
    if (t.classList.contains('nota-in')) {
      const o = d.opcoes.find((x) => x.id === t.dataset.op);
      const v = t.value === '' ? null : Math.max(0, Math.min(10, Math.round(Number(t.value))));
      if (v === null || Number.isNaN(v)) delete o.notas[t.dataset.crit]; else o.notas[t.dataset.crit] = v;
      gravar(); return true;
    }
    if (t.classList.contains('peso')) {
      d.criterios.find((c) => c.id === t.dataset.crit).peso = Number(t.value); gravar(); return true;
    }
    if (t.id === 'dec-ia') { d.analiseIA = t.value; ctx.salvarSemRender(); aviso('Resposta da IA guardada'); return true; }
    return false;
  }

  const abrirDecisao = (id) => { selId = id; };
  const fecharDetalhe = () => { selId = null; };

  return { tela, titulo, acoes, aoMudar, abrirDecisao, fecharDetalhe, formatBRL };
}
