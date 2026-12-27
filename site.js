'use strict';

// Valores em centavos. Os textos de reserva para acesso sem JS ficam em #planos.
const prices = { monthly: 3490, annual: 2490 };
const purchase = { cost: 359900, initialBalance: 490483 };
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = cents => money.format(cents / 100);
const byId = id => document.getElementById(id);
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

document.documentElement.classList.add('js');

for (const [period, amount] of Object.entries({ ...prices, total: prices.annual * 12 })) {
  document.querySelector('[data-price="' + period + '"]').textContent = brl(amount);
}
const discount = (prices.monthly - prices.annual) * 12;
byId('saving').hidden = discount <= 0;
byId('saving').textContent = 'Economize ' + brl(discount).replace(/,00$/, '') + ' por ano';

// Menu compacto
const menu = byId('menu');
const hamburger = byId('hamburger');
function toggleMenu(open) {
  menu.classList.toggle('open', open);
  hamburger.setAttribute('aria-expanded', String(open));
}
hamburger.addEventListener('click', () => toggleMenu(!menu.classList.contains('open')));
document.addEventListener('click', event => {
  if (!hamburger.contains(event.target)) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    toggleMenu(false);
    hamburger.focus();
  }
});
document.addEventListener('focusin', event => {
  if (!menu.contains(event.target) && !hamburger.contains(event.target)) toggleMenu(false);
});
hamburger.addEventListener('keydown', event => {
  if (event.key === 'Tab' && !event.shiftKey && menu.classList.contains('open')) {
    event.preventDefault();
    menu.querySelector('a').focus();
  }
});
menu.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || !menu.classList.contains('open')) return;
  if (event.shiftKey && event.target === menu.firstElementChild) {
    event.preventDefault();
    hamburger.focus();
  } else if (!event.shiftKey && event.target === menu.lastElementChild) {
    event.preventDefault();
    toggleMenu(false);
    document.querySelector('.actions a').focus();
  }
});
window.matchMedia('(min-width: 1050px)').addEventListener('change', () => toggleMenu(false));

// Ampliação das capturas originais, com retorno de foco pelo diálogo nativo.
const dialog = document.querySelector('dialog');
const viewport = dialog.querySelector('.image-scroll');
document.querySelectorAll('.zoom').forEach(trigger => {
  trigger.addEventListener('click', () => {
    const image = trigger.querySelector('img').cloneNode();
    image.hidden = false;
    viewport.replaceChildren(image);
    dialog.showModal();
    // Na tela estreita, comece no conteúdo, logo após a barra lateral do painel.
    const wide = image.width > viewport.clientWidth;
    dialog.classList.toggle('wide', wide);
    viewport.scrollTo(wide ? Math.round(image.width * 0.184) : 0, 0);
  });
});
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});

// Apenas a demonstração local. Nenhum valor digitado é enviado a um serviço.
const demo = document.querySelector('.simulation');
const balance = byId('balance');
const statusText = byId('status');
const after = byId('after');
let timer;
let frame;
let started = false;

function showResult(animate = false) {
  started = true;
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  demo.classList.remove('analyzing');
  const available = Number(balance.value);
  const difference = available - purchase.cost;
  byId('before').value = brl(available);
  balance.setAttribute('aria-valuetext', brl(available));
  statusText.textContent = difference < 0 ? 'Esperar ou negociar' : 'Comprar o IdeaPad';
  if (!animate || reduce.matches) {
    after.textContent = brl(difference);
    return;
  }
  const start = performance.now();
  function count(time) {
    const progress = Math.min(1, Math.max(0, (time - start) / 650));
    after.textContent = brl(Math.round(difference * (1 - (1 - progress) ** 3)));
    if (progress < 1) frame = requestAnimationFrame(count);
  }
  frame = requestAnimationFrame(count);
}

function simulate() {
  started = true;
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  if (reduce.matches) return showResult();
  demo.classList.add('analyzing');
  statusText.textContent = 'Comparando as opções…';
  after.textContent = '—';
  timer = setTimeout(() => {
    statusText.textContent = 'Calculando a sobra…';
    timer = setTimeout(() => showResult(true), 780);
  }, 920);
}
balance.value = purchase.initialBalance;
balance.setAttribute('aria-valuetext', brl(purchase.initialBalance));
balance.addEventListener('input', () => showResult());
balance.addEventListener('keydown', event => {
  // As setas alteram R$ 100 por vez, em vez de um centavo.
  const change = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
  if (!change) return;
  event.preventDefault();
  balance.valueAsNumber += change * 10000;
  showResult();
});
byId('replay').addEventListener('click', simulate);
reduce.addEventListener('change', () => {
  if (reduce.matches) showResult();
});

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const item = entry.target;
      observer.unobserve(item);
      item.classList.add('shown');
      if (item === demo && !started) simulate();
    }
  }, { threshold: 0.22 });
  document.querySelectorAll('.reveal').forEach(item => observer.observe(item));
}

// Exemplos de lançamentos. Não acessam o microfone.
const voice = document.querySelector('.voice');
const examples = voice.querySelectorAll('button');
examples.forEach((button, index) => {
  button.addEventListener('click', () => {
    examples.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    byId('entry').textContent = index === 0
      ? 'Saída de R$ 30,00 em Alimentação'
      : 'Entrada de R$ 3.000,00 na Hotmart';
    voice.classList.add('changed');
  });
});
voice.addEventListener('animationend', () => voice.classList.remove('changed'));

// A ordem segue as colunas crescentes da marca.
const pillars = [
  { name: 'Pesquisa', active: true, text: 'Compare ofertas de lojas brasileiras, confira o custo total e veja como a compra afeta o que sobra no mês.' },
  { name: 'Agenda', text: 'Integração prevista com o Google Agenda para reunir compromissos e lembretes.' },
  { name: 'Tarefas', text: 'Listas e prazos para acompanhar as pendências pessoais e do trabalho.' },
  { name: 'Operação', text: 'Contas compartilhadas para organizar o dia a dia com seus sócios ou sua família.' },
  { name: 'Fiscal', text: 'Emissão de notas fiscais de serviço eletrônicas (NFS-e) pelo painel.' },
  { name: 'Investimentos', text: 'Acompanhamento das aplicações e do patrimônio com integração ao Open Finance.' },
  { name: 'Financeiro', active: true, text: byId('pillar-text').textContent }
];
const columns = document.querySelectorAll('.columns button');
function selectPillar(index) {
  const pillar = pillars[index];
  columns.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  byId('availability').textContent = pillar.active ? 'Disponível agora' : 'Em breve';
  byId('pillar-name').textContent = pillar.name;
  byId('pillar-text').textContent = pillar.text;
}
columns.forEach((button, i) => {
  const pillar = pillars[i];
  button.style.setProperty('--index', i);
  button.classList.toggle('available', Boolean(pillar.active));
  button.setAttribute('aria-controls', 'pillar-info');
  button.setAttribute('aria-label', pillar.name + (pillar.active ? ', disponível agora' : ', em breve'));
  button.addEventListener('click', () => selectPillar(i));
  button.addEventListener('keydown', event => {
    const last = pillars.length - 1;
    const next = { ArrowLeft: i === 0 ? last : i - 1, ArrowRight: i === last ? 0 : i + 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    columns[next].focus();
    selectPillar(next);
  });
});
