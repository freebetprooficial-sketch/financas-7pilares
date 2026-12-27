// Os sete pilares: do menor ao maior, como no logo. O Financeiro (disponível) é o mais alto.
const PILARES = [
  { nome: 'Pesquisa', disponivel: true, voce: 'vou comprar uma impressora pro escritório', assessor: 'Antes de comprar: comparei 3 opções. A melhor nota foi 75/100 e cabe na sobra do mês. Quer ver a análise?', desc: 'Toda compra passa por decisão, pesquisa e análise. A IA compara preços, custo total e o impacto no seu mês antes de você gastar.' },
  { nome: 'Agenda', voce: 'marca reunião com o contador sexta às 10h', assessor: 'Marcado para sexta, 10h. Te lembro às 9h.', desc: 'Compromissos e lembretes, junto com a sua agenda do Google.' },
  { nome: 'Tarefas', voce: 'lembra de renovar o seguro do carro até dia 15', assessor: 'Tarefa criada para o dia 15. Te aviso dois dias antes.', desc: 'Listas, prazos e projetos sem esquecer nada.' },
  { nome: 'Operação', voce: 'adiciona meu sócio na conta da empresa', assessor: 'Convite enviado. Ele vai ver só Financeiro e Fiscal.', desc: 'Contas compartilhadas com sócios e família, cada um com o acesso que você liberar.' },
  { nome: 'Fiscal', voce: 'emite uma nota de 1.500 para a Ana Souza', assessor: 'Nota de R$ 1.500,00 pronta. Confirma a emissão?', desc: 'Notas fiscais de serviço emitidas e guardadas sem abrir o site da prefeitura.' },
  { nome: 'Investimentos', voce: 'quanto rendeu meu CDB este mês?', assessor: 'Seu CDB rendeu R$ 86,40 em dezembro. Patrimônio total: R$ 48.920,00.', desc: 'Aplicações, rendimentos e patrimônio em um só lugar.' },
  { nome: 'Financeiro', voce: 'gastei 30 na padaria camponesa', assessor: 'Lancei R$ 30,00 em Alimentação. Neste mês você já gastou R$ 412,00 com alimentação.', desc: 'Contas, cartões, parcelas e gastos do dia a dia, com categorias automáticas.', disponivel: true },
];

const colunata = document.querySelector('.colunata');
const conversa = document.querySelector('.conversa');
const el = (id) => document.getElementById(id);
const reduzMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;

PILARES.forEach((p, i) => {
  const b = document.createElement('button');
  b.className = `pilar${p.disponivel ? '' : ' em-breve'}`;
  b.type = 'button';
  b.setAttribute('role', 'tab');
  b.setAttribute('aria-label', `${p.nome}${p.disponivel ? ', disponível agora' : ', em breve'}`);
  b.style.setProperty('--h', `${52 + i * 8}%`);
  b.style.setProperty('--i', i);
  b.innerHTML = '<span class="capitel"></span><span class="fuste"><span class="rotulo"></span></span><span class="pe"></span>';
  b.querySelector('.rotulo').textContent = p.nome;
  b.addEventListener('click', () => escolher(i));
  colunata.append(b);
});

let atual = PILARES.length - 1;

function preencher(p) {
  el('c-nome').textContent = p.nome;
  el('c-voce').textContent = p.voce;
  el('c-assessor').textContent = p.assessor;
  el('c-desc').textContent = p.desc;
  const selo = el('c-selo');
  selo.textContent = p.disponivel ? 'Disponível agora' : 'Em breve';
  selo.classList.toggle('ativo', !!p.disponivel);
}

function escolher(i, foco = false) {
  atual = i;
  colunata.querySelectorAll('.pilar').forEach((b, j) => {
    b.setAttribute('aria-selected', String(j === i));
    b.tabIndex = j === i ? 0 : -1;
  });
  if (foco) colunata.children[i].focus();
  if (reduzMovimento) { preencher(PILARES[i]); return; }
  conversa.classList.add('trocando');
  setTimeout(() => { preencher(PILARES[i]); conversa.classList.remove('trocando'); }, 200);
}

// setas do teclado entre os pilares
colunata.addEventListener('keydown', (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  escolher((atual + d + PILARES.length) % PILARES.length, true);
});

escolher(atual);
