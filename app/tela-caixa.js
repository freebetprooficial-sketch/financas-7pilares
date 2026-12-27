// Tela "Caixa e saldos": saldo por conta, previsto x realizado e movimentações.
import {
  TIPOS_CONTA, novaConta, movimentoAjuste, movimentosTransferencia, extrato, saldoConta,
  resumoCaixa, previstoDoMes, ordem,
} from './caixa.js?v=1798388970';
import { parseValorBR, nomeMes, mesAtual, valorDoMes } from './logic.js?v=1798388970';

export function criarCaixa(ctx) {
  const { est, gravar, esc, R, abrir, aviso, hoje } = ctx;
  const contas = () => est().contas;
  const porId = (id) => contas().find((c) => c.id === id);
  const nomeConta = (id) => porId(id)?.nome || '';
  const valorBR = (n) => (n === null || n === undefined ? '' : Number(n).toFixed(2).replace('.', ','));

  // conta sugerida para um item: a última usada nele
  const sugerida = (item) => {
    const usadas = Object.entries(item.contas || {}).sort(([a], [b]) => b.localeCompare(a));
    return usadas[0]?.[1] || contas()[0]?.id || '';
  };
  const opcoesConta = (sel, comNenhuma = true) => `${comNenhuma ? `<option value="">— não informar —</option>` : ''}
    ${Object.entries(TIPOS_CONTA).map(([t, rot]) => {
      const cs = contas().filter((c) => c.tipo === t);
      return cs.length ? `<optgroup label="${esc(rot)}">${cs.map((c) => `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</optgroup>` : '';
    }).join('')}`;

  function tela() {
    const r = resumoCaixa(est());
    const mes = mesAtual();
    const pv = previstoDoMes(est().itens, mes);
    const pct = pv.previsto ? Math.min(100, (pv.recebido / pv.previsto) * 100) : 0;
    const movs = r.contas.flatMap((c) => extrato(est(), c.id).map((l) => ({ ...l, conta: c.nome })))
      .sort((a, b) => b.data.localeCompare(a.data) || ordem(b.id) - ordem(a.id)).slice(0, 12);
    if (!r.contas.length) {
      return `<div class="card vazio-grande"><div class="vazio-ic">◎</div><h2>Seu caixa em um lugar só</h2>
        <p class="texto-suave">Cadastre onde seu dinheiro fica: bancos (Mercado Pago, Nubank), cripto (Binance, EtherFi), plataformas (Hotmart, Mercado Livre) e valores a receber. Depois, cada entrada e saída diz em qual conta caiu, e o saldo se atualiza sozinho.</p>
        <div class="pilha-h" style="max-width:420px;width:100%"><button class="btn ouro" data-acao="cx-nova">+ Cadastrar primeira conta</button>
        <button class="btn" data-acao="imp-json">Importar arquivo de contas</button></div></div>`;
    }
    return `<div class="kpis">
        <div class="kpi destaque"><div class="rot">Total em caixa</div><div class="val ${r.total < 0 ? 'neg' : 'pos'}">${R(r.total)}</div></div>
        <div class="kpi"><div class="rot">Disponível</div><div class="val">${R(r.disponivel)}</div><div class="det">sem os valores a receber</div></div>
        <div class="kpi"><div class="rot">A receber</div><div class="val">${R(r.aReceber)}</div></div>
        <div class="kpi"><div class="rot">Falta entrar em ${esc(nomeMes(mes).split(' ')[0])}</div><div class="val">${R(pv.falta)}</div><div class="det">de ${R(pv.previsto)} previstos</div></div>
      </div>
      <div class="pilha-h cx-acoes">
        <button class="btn ouro" data-acao="cx-saldos">Atualizar saldos</button>
        <button class="btn" data-acao="cx-transferir">⇄ Transferir</button>
        <button class="btn" data-acao="cx-nova">+ Conta</button>
      </div>
      <div class="grade-painel">
        <section class="painel-bloco"><div class="bloco-cab"><h2>Previsto x realizado</h2><span class="texto-suave">${esc(nomeMes(mes))}</span></div>
          <div class="pr-barra"><span style="width:${pct.toFixed(1)}%"></span></div>
          <div class="pr-legenda"><span><b class="pos">${R(pv.recebido)}</b> recebido</span><span><b>${R(pv.falta)}</b> a receber</span></div>
          <div class="lista">${pv.linhas.length ? pv.linhas.map((l) => `<div class="linha ${l.recebido ? 'pago-ok' : ''}">
              ${l.item.dia ? `<div class="dia">${esc(l.item.dia)}</div>` : ''}
              <div class="info"><div class="nome">${esc(l.item.nome)}</div><div class="nota">${l.recebido ? `Recebido${l.conta ? ` em ${esc(nomeConta(l.conta))}` : ''}` : 'Previsto'}</div></div>
              <span class="valor">${R(l.valor)}</span>
              ${l.recebido ? `<button class="check on" data-acao="cx-desfazer" data-id="${esc(l.item.id)}" aria-label="Desfazer recebimento">✓</button>`
                : `<button class="btn peq-btn" data-acao="cx-receber" data-id="${esc(l.item.id)}">Recebi</button>`}
            </div>`).join('') : '<div class="vazio">Nenhuma receita prevista neste mês. Cadastre em "Contas fixas e receitas".</div>'}</div>
        </section>
        <section class="painel-bloco"><div class="bloco-cab"><h2>Saldo por conta</h2></div>
          ${Object.entries(TIPOS_CONTA).map(([t, rot]) => {
            const cs = r.contas.filter((c) => c.tipo === t);
            if (!cs.length) return '';
            const sub = cs.reduce((s, c) => s + c.saldo, 0);
            return `<h3 class="cx-grupo"><span>${esc(rot)}</span><b>${R(Math.round(sub * 100) / 100)}</b></h3>
              <div class="lista">${cs.map((c) => `<div class="linha clicavel" data-acao="cx-extrato" data-id="${esc(c.id)}">
                <div class="info"><div class="nome">${esc(c.nome)}</div></div>
                <span class="valor ${c.saldo < 0 ? 'neg' : ''}">${R(c.saldo)}</span><span class="seta">›</span></div>`).join('')}</div>`;
          }).join('')}
        </section>
        <section class="painel-bloco largo2"><div class="bloco-cab"><h2>Últimas movimentações</h2></div>
          <div class="lista">${movs.length ? movs.map((m) => `<div class="linha">
              <div class="dia">${esc(Number(m.data.slice(8)))}</div>
              <div class="info"><div class="nome">${esc(m.descricao || '—')}</div><div class="nota">${esc(m.conta)} · ${esc({ ajuste: 'ajuste de saldo', transferencia: 'transferência', lancamento: 'lançamento', item: 'conta fixa' }[m.origem])}</div></div>
              <span class="valor ${m.valor < 0 ? 'neg' : 'pos'}">${m.valor < 0 ? '−' : '+'}${R(Math.abs(m.valor))}</span></div>`).join('')
            : '<div class="vazio">Sem movimentações ainda.</div>'}</div>
          <p class="texto-suave peq" style="margin-top:10px">Dica: no lançamento rápido, diga a conta — "recebi 3000 hotmart", "paguei 80 farmácia nubank pf" — e o saldo dela se atualiza.</p>
        </section>
      </div>`;
  }

  /* ---------- diálogos ---------- */
  function dialogoConta(c) {
    const nova = !c;
    const saldo = c ? saldoConta(est(), c.id) : 0;
    abrir(`<form method="dialog" id="f-cx"><h2>${nova ? 'Nova conta' : 'Editar conta'}</h2>
      <div class="campo"><label for="cxn">Nome</label><input id="cxn" name="cxn" required placeholder="Ex.: Mercado Pago, Binance, Hotmart" value="${esc(c?.nome || '')}"></div>
      <div class="campo"><label for="cxt">Tipo</label><select id="cxt" name="cxt">${Object.entries(TIPOS_CONTA).map(([t, rot]) => `<option value="${t}" ${(c?.tipo || 'banco') === t ? 'selected' : ''}>${esc(rot)}</option>`).join('')}</select></div>
      <div class="campo"><label for="cxs">Saldo atual (R$)</label><input id="cxs" name="cxs" inputmode="decimal" value="${valorBR(saldo)}"></div>
      <div class="erro" id="erro"></div>
      <div class="acoes">${nova ? '' : '<button type="button" class="btn perigo esq" data-acao="cx-excluir">Excluir</button>'}
        <button type="button" class="btn" data-acao="fechar">Cancelar</button><button class="btn ouro">Salvar</button></div></form>`, (d) => {
      const f = d.querySelector('#f-cx'); d.dataset.conta = c?.id || ''; f.cxn.focus();
      f.onsubmit = (e) => {
        const nome = f.cxn.value.trim();
        const s = f.cxs.value.trim() ? parseValorBR(f.cxs.value) : 0;
        if (!nome) { e.preventDefault(); d.querySelector('#erro').textContent = 'Dê um nome à conta.'; return; }
        if (s === null) { e.preventDefault(); d.querySelector('#erro').textContent = 'Saldo inválido. Ex.: 1.235,00'; return; }
        let conta = c;
        if (nova) { conta = novaConta({ nome, tipo: f.cxt.value }); contas().push(conta); } else Object.assign(conta, { nome, tipo: f.cxt.value });
        const m = movimentoAjuste(est(), conta.id, s, hoje());
        if (m) est().movimentos.push(m);
        gravar(); aviso(nova ? `Conta ${nome} criada` : 'Conta salva');
      };
    });
  }

  function dialogoExtrato(c) {
    const ex = extrato(est(), c.id);
    abrir(`<div class="extrato"><h2>${esc(c.nome)}</h2>
      <p class="texto-suave">${esc(TIPOS_CONTA[c.tipo])} · saldo <b class="${saldoConta(est(), c.id) < 0 ? 'neg' : 'pos'}">${R(saldoConta(est(), c.id))}</b></p>
      <div class="lista extrato-lista">${ex.length ? ex.map((l) => `<div class="linha">
        <div class="info"><div class="nome">${esc(l.descricao || '—')}</div><div class="nota">${esc(l.data.split('-').reverse().join('/'))} · ${esc({ ajuste: 'ajuste', transferencia: 'transferência', lancamento: 'lançamento', item: 'conta fixa' }[l.origem])}</div></div>
        <span class="valor ${l.valor < 0 ? 'neg' : 'pos'}">${l.valor < 0 ? '−' : '+'}${R(Math.abs(l.valor))}</span>
        ${l.origem === 'ajuste' || l.origem === 'transferencia' ? `<button class="check apagar" data-acao="cx-apagar-mov" data-id="${esc(l.id)}" aria-label="Apagar movimentação">×</button>` : ''}</div>`).join('')
        : '<div class="vazio">Sem movimentações.</div>'}</div>
      <div class="acoes"><button class="btn esq" data-acao="cx-editar" data-id="${esc(c.id)}">Editar / ajustar saldo</button><button class="btn" data-acao="fechar">Fechar</button></div></div>`);
  }

  function dialogoTransferir() {
    if (contas().length < 2) { aviso('Cadastre pelo menos 2 contas para transferir.'); return; }
    abrir(`<form method="dialog" id="f-tr"><h2>Transferir entre contas</h2>
      <p class="texto-suave">Ex.: saque da Hotmart para o Nubank PJ. Não conta como receita nem despesa — só muda onde o dinheiro está.</p>
      <div class="dupla"><div class="campo"><label for="tde">De</label><select id="tde" name="tde">${opcoesConta(contas()[0].id, false)}</select></div>
        <div class="campo"><label for="tpa">Para</label><select id="tpa" name="tpa">${opcoesConta(contas()[1].id, false)}</select></div></div>
      <div class="dupla"><div class="campo"><label for="tv">Valor (R$)</label><input id="tv" name="tv" inputmode="decimal" required></div>
        <div class="campo"><label for="td">Data</label><input id="td" name="td" type="date" value="${hoje()}"></div></div>
      <div class="erro" id="erro"></div>
      <div class="acoes"><button type="button" class="btn" data-acao="fechar">Cancelar</button><button class="btn ouro">Transferir</button></div></form>`, (d) => {
      const f = d.querySelector('#f-tr'); f.tv.focus();
      f.onsubmit = (e) => {
        const v = parseValorBR(f.tv.value);
        const erro = (m) => { e.preventDefault(); d.querySelector('#erro').textContent = m; };
        if (f.tde.value === f.tpa.value) return erro('Escolha contas diferentes.');
        if (!(v > 0)) return erro('Valor inválido.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(f.td.value)) return erro('Data inválida.');
        est().movimentos.push(...movimentosTransferencia(f.tde.value, f.tpa.value, v, f.td.value, `${nomeConta(f.tde.value)} → ${nomeConta(f.tpa.value)}`));
        gravar(); aviso(`Transferido ${R(v).replace(/&nbsp;/g, ' ')}`);
      };
    });
  }

  // Conferir todos os saldos de uma vez (como na planilha).
  function dialogoSaldos() {
    const r = resumoCaixa(est());
    abrir(`<form method="dialog" id="f-sd"><h2>Atualizar saldos</h2>
      <p class="texto-suave">Digite quanto tem hoje em cada conta. O app registra a diferença como ajuste (não conta como receita).</p>
      <div class="saldos-lista">${Object.entries(TIPOS_CONTA).map(([t, rot]) => {
        const cs = r.contas.filter((c) => c.tipo === t);
        return cs.length ? `<h3>${esc(rot)}</h3>${cs.map((c) => `<div class="saldo-linha"><label for="sd-${esc(c.id)}">${esc(c.nome)}</label>
          <input id="sd-${esc(c.id)}" data-conta="${esc(c.id)}" inputmode="decimal" value="${valorBR(c.saldo)}"></div>`).join('')}` : '';
      }).join('')}</div>
      <div class="erro" id="erro"></div>
      <div class="acoes"><button type="button" class="btn" data-acao="fechar">Cancelar</button><button class="btn ouro">Salvar saldos</button></div></form>`, (d) => {
      const f = d.querySelector('#f-sd');
      f.onsubmit = (e) => {
        const novos = [];
        for (const inp of f.querySelectorAll('[data-conta]')) {
          const v = inp.value.trim() ? parseValorBR(inp.value) : 0;
          if (v === null) { e.preventDefault(); d.querySelector('#erro').textContent = `Valor inválido em ${nomeConta(inp.dataset.conta)}.`; inp.focus(); return; }
          const m = movimentoAjuste(est(), inp.dataset.conta, v, hoje());
          if (m) novos.push(m);
        }
        est().movimentos.push(...novos);
        gravar(); aviso(novos.length ? `${novos.length} saldo(s) atualizado(s)` : 'Nada mudou');
      };
    });
  }

  // Dar baixa (pago/recebido) num item do mês escolhendo a conta e o valor real.
  function dialogoBaixa(item, mes, aoSalvar) {
    const entrada = item.tipo === 'entrada';
    const v = valorDoMes(item, mes);
    abrir(`<form method="dialog" id="f-bx"><h2>${entrada ? 'Recebi' : 'Paguei'}: ${esc(item.nome)}</h2>
      <p class="texto-suave">${esc(nomeMes(mes))}${item.dia ? ` · dia ${esc(item.dia)}` : ''}</p>
      <div class="campo"><label for="bv">Valor ${entrada ? 'recebido' : 'pago'} (R$)</label><input id="bv" name="bv" inputmode="decimal" value="${valorBR(v)}"></div>
      <div class="campo"><label for="bc">${entrada ? 'Caiu em qual conta?' : 'Saiu de qual conta?'}</label><select id="bc" name="bc">${opcoesConta(sugerida(item))}</select></div>
      <div class="erro" id="erro"></div>
      <div class="acoes"><button type="button" class="btn" data-acao="fechar">Cancelar</button><button class="btn ouro">Confirmar</button></div></form>`, (d) => {
      const f = d.querySelector('#f-bx');
      f.onsubmit = (e) => {
        const n = parseValorBR(f.bv.value);
        if (!(n > 0)) { e.preventDefault(); d.querySelector('#erro').textContent = 'Valor inválido.'; return; }
        if (n !== v) item.valores[mes] = n;
        item.pagos[mes] = true;
        item.contas = item.contas || {};
        if (f.bc.value) item.contas[mes] = f.bc.value; else delete item.contas[mes];
        gravar();
        aviso(`${item.nome}: ${entrada ? 'recebido' : 'pago'}${f.bc.value ? ` · ${nomeConta(f.bc.value)}` : ''}`);
        aoSalvar?.();
      };
    });
  }

  const desfazerBaixa = (item, mes) => { delete item.pagos[mes]; if (item.contas) delete item.contas[mes]; };

  const acoes = {
    'cx-nova': () => dialogoConta(null),
    'cx-editar': (el) => dialogoConta(porId(el.dataset.id)),
    'cx-extrato': (el) => dialogoExtrato(porId(el.dataset.id)),
    'cx-transferir': dialogoTransferir,
    'cx-saldos': dialogoSaldos,
    'cx-receber': (el) => dialogoBaixa(est().itens.find((i) => i.id === el.dataset.id), mesAtual()),
    'cx-desfazer': (el) => {
      const i = est().itens.find((x) => x.id === el.dataset.id); const mes = mesAtual();
      const antes = { pago: i.pagos[mes], conta: i.contas?.[mes] };
      desfazerBaixa(i, mes); gravar();
      aviso(`${i.nome}: voltou para previsto`, () => { i.pagos[mes] = antes.pago; if (antes.conta) (i.contas ||= {})[mes] = antes.conta; gravar(); });
    },
    'cx-apagar-mov': (el) => {
      const m = est().movimentos.find((x) => x.id === el.dataset.id);
      if (!m || !confirm(m.par ? 'Apagar esta transferência (das duas contas)?' : 'Apagar este ajuste de saldo?')) return;
      est().movimentos = est().movimentos.filter((x) => (m.par ? x.par !== m.par : x.id !== m.id));
      const c = porId(m.conta); gravar(); if (c) dialogoExtrato(c);
    },
    'cx-excluir': () => {
      const c = porId(ctx.$dlg.dataset.conta);
      if (!c || !confirm(`Excluir a conta "${c.nome}"? Os ajustes e transferências dela somem; os lançamentos continuam, só sem conta.`)) return;
      const e = est();
      e.contas = e.contas.filter((x) => x !== c);
      const pares = new Set(e.movimentos.filter((m) => m.conta === c.id && m.par).map((m) => m.par));
      e.movimentos = e.movimentos.filter((m) => m.conta !== c.id && !pares.has(m.par));
      e.lancamentos.forEach((l) => { if (l.conta === c.id) delete l.conta; });
      e.itens.forEach((i) => Object.keys(i.contas || {}).forEach((m) => { if (i.contas[m] === c.id) delete i.contas[m]; }));
      ctx.$dlg.close(); gravar(); aviso('Conta excluída');
    },
  };

  return { tela, acoes, dialogoBaixa, desfazerBaixa, opcoesConta, nomeConta };
}
