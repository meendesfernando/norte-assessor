// Motor do assessor: entende comandos em português localmente e,
// quando o Claude está disponível nesta página, responde com IA usando as mesmas ferramentas.
import * as store from './store.js';
import { today, addDays, parseISO, iso, isoOf, norm, fmtDay, fmtLong, fmtMin, plural, fmtNum, fmtSize, cap, WD } from './util.js';
import * as F from './finance.js';

// ---------- Disponibilidade da IA
let samplePromise = null;
export const aiState = { status: 'checking' }; // checking | on | off | denied
export function getSample() {
  if (!samplePromise) {
    const use = window.claude && typeof window.claude.use === 'function' ? window.claude.use('sample') : Promise.resolve(null);
    samplePromise = Promise.resolve(use).catch(() => null).then(s => { if (aiState.status !== 'denied') aiState.status = s ? 'on' : 'off'; return s; });
  }
  return samplePromise;
}
const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

// ---------- Interpretação de datas e horários
const W = w => new RegExp(`(?<![\\p{L}\\d])(?:${w})(?![\\p{L}\\d])`, 'iu');
const DAYS = { domingo: 0, segunda: 1, 'terça': 2, terca: 2, quarta: 3, quinta: 4, sexta: 5, 'sábado': 6, sabado: 6 };
function nextWeekday(name) {
  const want = DAYS[name.toLowerCase()];
  const d = parseISO(today());
  let k = (want - d.getDay() + 7) % 7; if (k === 0) k = 7;
  return addDays(today(), k);
}
export function parseWhen(input) {
  let rest = ' ' + input + ' ', date = null, time = null;
  const take = (re, fn) => { const m = rest.match(re); if (m) { fn(m); rest = rest.replace(m[0], ' '); } };
  take(W('(?:para |pra )?depois de amanh[ãa]'), () => date = addDays(today(), 2));
  take(W('(?:para |pra )?amanh[ãa]'), () => date = addDays(today(), 1));
  take(W('(?:para |pra )?hoje'), () => date = today());
  take(W('(?:na |no |nesta |neste |pr[óo]xima |pr[óo]ximo |para |pra |at[ée] )*(segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)(?:-feira| feira)?'), m => date = nextWeekday(m[1].replace('ç', 'ç')));
  take(/(?:(?:no |para |pra |at[ée] )?dia\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/i, m => {
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : parseISO(today()).getFullYear();
    let d = iso(new Date(y, Number(m[2]) - 1, Number(m[1])));
    if (!m[3] && d < today()) d = iso(new Date(y + 1, Number(m[2]) - 1, Number(m[1])));
    date = d;
  });
  take(W('(?:em|daqui a) (\\d{1,2}) dias?'), m => date = addDays(today(), Number(m[1])));
  take(/(?:\s(?:[àa]s?|ao meio-dia e|por volta das?)\s+)?(\d{1,2})(?:h(\d{2})?|:(\d{2}))(?:min)?(?![\p{L}\d])/iu, m => { time = `${String(Math.min(23, Number(m[1]))).padStart(2, '0')}:${m[2] || m[3] || '00'}`; });
  if (!time) take(/\s[àa]s\s+(\d{1,2})(?![\d:/])/i, m => { time = `${String(Math.min(23, Number(m[1]))).padStart(2, '0')}:00`; });
  take(W('ao meio-dia|meio dia|meio-dia'), () => time = '12:00');
  return { date, time, rest: rest.replace(/\s+/g, ' ').trim() };
}
const TAIL = /\s+(alta|m[ée]dia|baixa)(?=(?:\s+#\S+)*\s*$)/iu;
function parsePriority(s) {
  const tm = s.match(TAIL); if (tm) return norm(tm[1]) === 'media' ? 'media' : norm(tm[1]);
  if (W('urgente|alta prioridade|prioridade alta|importante|cr[íi]tic[oa]').test(s)) return 'alta';
  if (W('baixa prioridade|prioridade baixa|sem pressa|quando der').test(s)) return 'baixa';
  return 'media';
}
const stripPrio = s => s.replace(TAIL, ' ').replace(W('urgente|com alta prioridade|alta prioridade|prioridade alta|importante|cr[íi]tic[oa]|baixa prioridade|prioridade baixa|sem pressa|quando der'), ' ');
function cleanTitle(s, lead) {
  let t = s.replace(lead, ' ');
  t = stripPrio(t).replace(/#\S+/g, ' ');
  t = t.replace(/^[\s,:;.-]+|[\s,:;.-]+$/g, '').replace(/\s+/g, ' ');
  t = t.replace(/^(?:de|para|pra|que|a|o|uma|um)\s+/i, '').replace(/\s+(?:para|pra|at[ée]|no|na|em|dia|com prazo)$/i, '');
  return cap(t.trim());
}
function parseProject(s) {
  const m = s.match(/#([\p{L}\d_-]+)/u);
  if (m) { const p = cap(m[1]); return store.PROJECTS.find(x => norm(x) === norm(p)) || p; }
  const n = norm(s);
  if (/(fatura|pagar|boleto|orcamento|banco|investi|cartao|dinheiro)/.test(n)) return 'Finanças';
  if (/(estudar|curso|aula|ler |livro|prova)/.test(n)) return 'Estudos';
  if (/(cliente|proposta|reuniao|relatorio|projeto|equipe|fornecedor|contrato|e-mail|email)/.test(n)) return 'Trabalho';
  return 'Pessoal';
}

// ---------- Contexto em texto para respostas e para a IA
export function digest() {
  const s = store.stats(7), S = store.st(), t = today();
  const pend = S.tasks.filter(x => x.status !== 'done').sort(store.byUrgency);
  const next = store.sortEvents(S.events.filter(e => e.date >= t && e.date <= addDays(t, 7)));
  return { s, pend, next };
}

// ---------- Respostas locais (sempre disponíveis)
const B = {
  text: v => ({ t: 'text', v }),
  list: (title, items) => ({ t: 'list', title, items }),
  stats: items => ({ t: 'stats', items }),
  created: (kind, id) => ({ t: 'created', kind, id }),
  actions: items => ({ t: 'actions', items }),
  file: f => ({ t: 'file', ...f }),
};
const taskItem = x => ({ text: x.title, meta: x.status === 'done' ? `Concluída · ${x.project}` : [x.due ? fmtDay(x.due) : 'Sem prazo', store.PRIO[x.priority], x.project].join(' · '), ref: ['task', x.id], late: x.status !== 'done' && x.due && x.due < today() });
const evItem = e => ({ text: e.title, meta: `${fmtDay(e.date)} às ${e.time}${e.place ? ' · ' + e.place : ''}`, ref: ['event', e.id] });

function summary() {
  const { s, pend } = digest();
  const t = today();
  const lines = [];
  const first = s.events.find(e => e.time >= new Date().toTimeString().slice(0, 5));
  lines.push(`**${fmtLong(t)}.** Você tem ${plural(s.todayTasks.length, 'tarefa', 'tarefas')} para hoje e ${plural(s.events.length, 'compromisso', 'compromissos')} na agenda.`);
  if (s.overdue.length) lines.push(`Há ${plural(s.overdue.length, 'tarefa atrasada', 'tarefas atrasadas')}: comece por “${s.overdue[0].title}”.`);
  if (first) lines.push(`Seu próximo compromisso é **${first.title}**, às ${first.time}.`);
  const blocks = [B.text(lines.join('\n')), B.stats([
    { l: 'Para hoje', v: s.todayTasks.length }, { l: 'Atrasadas', v: s.overdue.length },
    { l: 'Compromissos', v: s.events.length }, { l: 'Foco hoje', v: fmtMin(s.focusToday) },
  ])];
  if (s.events.length) blocks.push(B.list('Agenda de hoje', s.events.map(evItem)));
  const focus = [...s.overdue, ...pend.filter(x => x.due === t)].slice(0, 5);
  if (focus.length) blocks.push(B.list('Tarefas para resolver hoje', focus.map(taskItem)));
  blocks.push(B.actions([{ label: 'Abrir agenda', a: 'go:agenda' }, { label: 'Iniciar foco', a: 'go:foco' }]));
  return blocks;
}
function deadlines() {
  const t = today(), S = store.st();
  const tasks = S.tasks.filter(x => x.status !== 'done' && x.due && x.due <= addDays(t, 14)).sort(store.byUrgency);
  const evs = store.sortEvents(S.events.filter(e => e.kind === 'prazo' && e.date >= t));
  if (!tasks.length && !evs.length) return [B.text('Nenhum prazo nos próximos 14 dias. Sua agenda de entregas está livre.')];
  const out = [B.text(`Encontrei ${plural(tasks.length, 'tarefa', 'tarefas')} com prazo nos próximos 14 dias${evs.length ? ` e ${plural(evs.length, 'entrega', 'entregas')} na agenda` : ''}.`)];
  if (tasks.length) out.push(B.list('Prazos das tarefas', tasks.slice(0, 8).map(taskItem)));
  if (evs.length) out.push(B.list('Entregas agendadas', evs.map(evItem)));
  out.push(B.actions([{ label: 'Ver todas as tarefas', a: 'go:tarefas' }]));
  return out;
}
function priorities() {
  const { pend } = digest();
  const t = today();
  const score = x => (x.due ? Math.max(0, 10 - Math.max(-5, (parseISO(x.due) - parseISO(t)) / 864e5)) : 0) + { alta: 8, media: 4, baixa: 1 }[x.priority] + (x.status === 'doing' ? 3 : 0);
  const top = [...pend].sort((a, b) => score(b) - score(a)).slice(0, 5);
  if (!top.length) return [B.text('Você não tem tarefas pendentes. Que tal planejar a próxima semana ou registrar uma meta?')];
  return [
    B.text(`Esta é a ordem que sugiro, considerando prazo, prioridade e o que já está em andamento. Comece por **${top[0].title}**.`),
    B.list('Ordem sugerida', top.map(taskItem)),
    B.actions([{ label: `Focar em “${top[0].title.slice(0, 28)}${top[0].title.length > 28 ? '…' : ''}”`, a: 'focus:' + top[0].id }, { label: 'Abrir tarefas', a: 'go:tarefas' }]),
  ];
}
function productivity() {
  const s = store.stats(7);
  const d = s.week - s.prevWeek;
  const best = [...s.series].sort((a, b) => b.done - a.done)[0];
  const focus = s.series.reduce((a, x) => a + x.focus, 0);
  return [
    B.text(`Nos últimos 7 dias você concluiu **${plural(s.week, 'tarefa', 'tarefas')}** (${d >= 0 ? '+' : ''}${d} em relação à semana anterior) e somou ${fmtMin(focus)} de foco. ${best.done ? `Seu dia mais produtivo foi ${WD[parseISO(best.date).getDay()]}, com ${best.done}.` : ''}`),
    B.stats([{ l: 'Concluídas', v: s.week }, { l: 'No prazo', v: s.rate + '%' }, { l: 'Sequência', v: plural(s.streak, 'dia', 'dias') }, { l: 'Foco', v: fmtMin(focus) }]),
    B.actions([{ label: 'Abrir análises', a: 'go:analises' }]),
  ];
}
// ---------- Finanças pela conversa
const txItem = tx => {
  const c = tx.card && store.st().cards.find(x => x.id === tx.card);
  return { text: `${tx.type === 'entrada' ? '+' : '−'} ${F.brl(tx.amount)} · ${tx.title}`, meta: [fmtDay(tx.date), tx.cat, tx.from ? `de ${tx.from}` : '', c ? `${c.title}${tx.parc > 1 ? ` em ${tx.parc}x` : ''}` : F.METHODS[tx.method]].filter(Boolean).join(' · '), ref: ['tx', tx.id] };
};
function goalLine() {
  const g = F.goalStatus();
  if (!g.goal || !g.m.inc) return '';
  return g.free >= 0 ? `Para guardar ${F.brl(g.goal)} este mês, você ainda pode gastar até **${F.brl(g.perDay)} por dia**.`
    : `Atenção: para guardar ${F.brl(g.goal)} este mês, faltam **${F.brl(-g.free)}**. Segure os gastos não essenciais.`;
}
function finPeriod(period, what) {
  const t = today();
  if (period === 'mes') {
    const m = F.monthTotals(F.thisMonth());
    const cats = Object.entries(m.byCat).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const ne = F.nonEssentialList();
    const out = [B.text([`**${F.monthLabel(F.thisMonth())}:** você recebeu **${F.brl(m.inc)}** e gastou **${F.brl(m.out)}**, saldo de ${F.brl(m.bal)}.${m.cardOut ? ` Dos gastos, ${F.brl(m.cardOut)} são parcelas e compras nas faturas deste mês.` : ''}`, m.billsOpen ? `Ainda há ${F.brl(m.billsOpen)} em contas mensais a pagar.` : '', goalLine()].filter(Boolean).join('\n')),
      B.stats([{ l: 'Recebido', v: F.brl(m.inc) }, { l: 'Gasto', v: F.brl(m.out) }, { l: 'Saldo', v: F.brl(m.bal) }, { l: 'Não essenciais', v: F.brl(m.nonEss) }])];
    if (cats.length && what !== 'entrada') out.push(B.list('Onde mais gastou', cats.map(([c, v]) => ({ text: `${c}: ${F.brl(v)}`, meta: m.out ? `${Math.round(v / m.out * 100)}% dos gastos` : '' }))));
    if (what === 'entrada' || what === 'ambos') { const src = Object.entries(m.bySrc).sort((a, b) => b[1] - a[1]).slice(0, 5); if (src.length) out.push(B.list('De onde veio', src.map(([c, v]) => ({ text: `${c}: ${F.brl(v)}` })))); }
    if (ne.length && what !== 'entrada') out.push(B.list('Gastos não essenciais', ne.slice(0, 4).map(x => txItem(x.tx))));
    out.push(B.actions([{ label: 'Abrir finanças', a: 'go:financas' }]));
    return out;
  }
  const [a, b] = period === 'dia' ? [t, t] : period === 'ontem' ? [addDays(t, -1), addDays(t, -1)] : F.weekRange(t);
  let list = F.txBetween(a, b); const sum = F.sumTx(list);
  if (what !== 'ambos') list = list.filter(x => x.type === what);
  const label = period === 'dia' ? 'Hoje' : period === 'ontem' ? 'Ontem' : 'Nesta semana';
  if (!list.length) return [B.text(`${label} não há ${what === 'entrada' ? 'recebimentos' : what === 'saida' ? 'gastos' : 'lançamentos'} registrados.${period === 'dia' ? ' Me conte quando gastar ou receber algo, por exemplo “gastei 25 no almoço no pix”.' : ''}`)];
  return [B.text(`${label} você ${what !== 'entrada' ? `gastou **${F.brl(sum.out)}**` : ''}${what === 'ambos' ? ' e ' : ''}${what !== 'saida' ? `recebeu **${F.brl(sum.inc)}**` : ''}.${period === 'dia' && what !== 'entrada' ? ' ' + goalLine() : ''}`),
    B.list(period === 'semana' ? 'Lançamentos da semana' : 'Lançamentos', list.slice(0, 12).map(txItem)), B.actions([{ label: 'Abrir finanças', a: 'go:financas' }])];
}
function finOwe() {
  const owe = F.owed();
  const total = owe.reduce((a, x) => a + x.total, 0);
  if (!total) return [B.text('Você não tem faturas em aberto nos cartões. Nada a acertar com ninguém por enquanto.')];
  const parcs = F.installmentsOf(F.thisMonth());
  const out = [B.text(`No total, você deve **${F.brl(total)}** nas faturas em aberto:`),
    B.list('Quanto deve a cada pessoa', owe.filter(o => o.total).map(o => ({ text: `${o.card.owner}: ${F.brl(o.total)}`, meta: o.invs.map(iv => `fatura de ${F.monthLabel(iv.k, true)} vence ${fmtDay(iv.due).toLowerCase()}: ${F.brl(iv.total)}`).join(' · ') })))];
  if (parcs.length) out.push(B.list('Parcelas deste mês', parcs.map(x => ({ text: `${x.tx.title}: parcela ${x.p.k} de ${x.p.n} (${F.brl(x.p.value)})`, meta: `${x.card?.title || ''}${x.paid ? ' · abatida' : ''}${x.p.k < x.p.n ? ` · faltam ${F.brl(x.left)}` : ' · última'}`, ref: ['tx', x.tx.id] }))));
  out.push(B.actions([{ label: 'Ver cartões', a: 'go:financas' }]));
  return out;
}
function finBalance() {
  const A = store.st().accounts, t = F.accountTotals();
  if (!A.length) return [B.text('Ainda não há saldos registrados. Diga, por exemplo, “saldo da conta 1.500” ou “investimentos 5 mil”.')];
  return [B.text(`Você tem **${F.brl(t.total)}** no total: ${F.brl(t.corrente)} em conta e dinheiro e ${F.brl(t.invest)} investidos.`), B.list('Saldos', A.map(a => ({ text: `${a.title}: ${F.brl(a.balance)}`, meta: `${F.ACCT_KINDS[a.kind]} · atualizado ${fmtDay(isoOf(a.updated)).toLowerCase()}`, ref: ['acct', a.id] })))];
}
function finGoal() {
  const g = F.goalStatus();
  if (!g.goal) return [B.text('Você ainda não definiu quanto quer guardar por mês. Diga, por exemplo, “quero juntar 800 por mês”.')];
  const ne = F.nonEssentialList();
  return [B.text(`Sua meta é guardar **${F.brl(g.goal)}** por mês. Pelo que entrou e saiu até agora, a sobra prevista é de **${F.brl(g.m.proj)}** (${g.pct}% da meta).\n${goalLine()}`),
    ...(ne.length ? [B.list('Onde dá para cortar', ne.slice(0, 5).map(x => txItem(x.tx)))] : []), B.actions([{ label: 'Abrir finanças', a: 'go:financas' }])];
}
export function finReply(raw) {
  const many = F.splitBalances(raw);
  if (many) {
    const done = many.map(p => {
      const r = F.parse(p);
      let a = r.acct;
      if (!a) a = store.add('acct', { title: r.name, kind: r.kind, balance: 0, updated: Date.now(), hist: [] }, `O assessor criou a conta “${r.name}”`);
      F.setBalance(a.id, r.value);
      return a;
    });
    return [B.text(`Atualizei ${done.length} saldos: ${done.map(a => `**${a.title}** ${F.brl(a.balance)}`).join(', ')}. ${finBalance()[0].v}`), ...done.map(a => B.created('acct', a.id))];
  }
  const r = F.parse(raw);
  if (!r) return null;
  switch (r.action) {
    case 'q-period': return finPeriod(r.period, r.what);
    case 'q-owe': return finOwe();
    case 'q-balance': return finBalance();
    case 'q-goal': return finGoal();
    case 'ask-amount': return [B.text(`Qual foi o valor? Escreva, por exemplo: “${r.type === 'entrada' ? 'recebi 300 do João no pix' : 'gastei 45 no mercado no débito'}”.`)];
    case 'goal': F.setGoal(r.value); return [B.text(`Meta definida: guardar **${F.brl(r.value)} por mês**. ${goalLine()}`), B.actions([{ label: 'Ver meta', a: 'go:financas' }])];
    case 'bill': { const b = store.add('bill', { title: r.title, amount: F.r2(r.amount), day: r.day, cat: r.cat, start: F.thisMonth() }, `O assessor cadastrou a conta mensal “${r.title}”`); return [B.text(`Cadastrei a conta mensal **${b.title}** de ${F.brl(b.amount)}, todo dia ${b.day}.`), B.created('bill', b.id)]; }
    case 'balance': {
      let a = r.acct;
      if (!a) a = store.add('acct', { title: r.name, kind: r.kind, balance: 0, updated: Date.now(), hist: [] }, `O assessor criou a conta “${r.name}”`);
      F.setBalance(a.id, r.value);
      return [B.text(`Atualizei o saldo de **${a.title}** para ${F.brl(r.value)}. ${finBalance()[0].v}`), B.created('acct', a.id)];
    }
    case 'tx': {
      if (r.needsAmount) return [B.text(`Qual foi o valor? Escreva, por exemplo: “${r.type === 'entrada' ? 'recebi 300 do João no pix' : 'gastei 45 no mercado no pix'}”.`)];
      if (r.needsCard) {
        const withCard = c => { const re = /\b(?:no|na|com o)\s+cart[aã]o(?:\s+de\s+cr[eé]dito)?\b|\bno\s+cr[eé]dito\b/i; return re.test(raw) ? raw.trim().replace(re, `no ${c.name}`) : `${raw.trim()} no ${c.name}`; };
        const cards = store.st().cards;
        return [B.text(`Em qual cartão foi? Toque em um deles ou escreva, por exemplo: “${withCard(cards[0] || { name: 'cartão da mãe' })}”.`), B.actions(cards.map(c => ({ label: c.title, a: 'fin-card', arg: withCard(c) })))];
      }
      const tx = F.addTx({ ...r, logText: undefined });
      const c = tx.card && store.st().cards.find(x => x.id === tx.card);
      let text;
      if (tx.type === 'entrada') text = `Registrei o recebimento de **${F.brl(tx.amount)}**${tx.from ? ` de ${tx.from}` : ''} por ${F.METHODS[tx.method].toLowerCase()}${tx.date !== today() ? `, em ${fmtDay(tx.date).toLowerCase()}` : ''}.`;
      else if (c) { const ps = F.installments(tx); text = `Registrei **${tx.title}**: ${F.brl(tx.amount)} no ${c.name}${tx.parc > 1 ? `, em ${tx.parc}x de ${F.brl(ps[0].value)}` : ''}. Entra na fatura de ${F.monthLabel(ps[0].inv).toLowerCase()}, que vence dia ${c.due}, na parte que você deve para ${F.toOwner(c)}.`; }
      else text = `Registrei o gasto de **${F.brl(tx.amount)}** em ${tx.title.toLowerCase()} (${tx.cat.toLowerCase()}, ${F.METHODS[tx.method].toLowerCase()})${tx.date !== today() ? `, em ${fmtDay(tx.date).toLowerCase()}` : ''}.`;
      const g = F.goalStatus();
      if (tx.type === 'saida' && !tx.ess && g.goal && g.m.inc) text += g.free < 0 ? `\nEsse gasto não era essencial e agora faltam **${F.brl(-g.free)}** para a meta de economia do mês.` : `\nGasto não essencial. ${goalLine()}`;
      else if (tx.type === 'saida') { const sum = F.sumTx(F.txBetween(today(), today())).out; if (tx.date === today()) text += `\nHoje você já gastou ${F.brl(sum)}.`; }
      return [B.text(text), B.created('tx', tx.id)];
    }
  }
  return null;
}

function help() {
  return [
    B.text('Posso organizar seu dia e criar itens direto pela conversa. Alguns exemplos que funcionam:'),
    B.list('Comandos', [
      { text: 'Gastei 45 no mercado no pix', meta: 'Registra um gasto com categoria e forma de pagamento', cmd: true },
      { text: 'Comprei um fone de 300 em 3x no cartão da mãe', meta: 'Lança no cartão certo e divide em parcelas', cmd: true },
      { text: 'Recebi 500 do cliente por transferência', meta: 'Registra o recebimento e de onde veio', cmd: true },
      { text: 'Quanto gastei este mês?', meta: 'Recebido x gasto, categorias e não essenciais', cmd: true },
      { text: 'Quanto devo nos cartões?', meta: 'O que você deve a cada pessoa e as parcelas', cmd: true },
      { text: 'Quero juntar 800 por mês', meta: 'Define a meta de economia', cmd: true },
      { text: 'Saldo da conta 1.250', meta: 'Atualiza o saldo da conta ou dos investimentos', cmd: true },
      { text: 'Criar tarefa enviar proposta amanhã urgente', meta: 'Cria uma tarefa com prazo e prioridade', cmd: true },
      { text: 'Agendar reunião com a equipe sexta às 15h', meta: 'Cria um compromisso na agenda', cmd: true },
      { text: 'Anotar ideia de conteúdo para o blog', meta: 'Salva uma nota', cmd: true },
      { text: 'Nova meta ler 6 livros', meta: 'Cria uma meta para acompanhar', cmd: true },
      { text: 'Como está meu dia?', meta: 'Resumo com tarefas e agenda', cmd: true },
      { text: 'O que devo priorizar?', meta: 'Ordem sugerida de execução', cmd: true },
      { text: 'Concluir relatório semanal', meta: 'Marca uma tarefa como feita', cmd: true },
      { text: 'Buscar proposta', meta: 'Procura em tarefas, notas e agenda', cmd: true },
    ]),
  ];
}
function searchAll(q) {
  const S = store.st(), n = norm(q);
  const hit = s => norm(s).includes(n);
  const items = [
    ...S.tasks.filter(x => hit(x.title) || hit(x.notes)).sort((a, b) => (a.status === 'done') - (b.status === 'done')).map(taskItem),
    ...S.events.filter(e => hit(e.title) || hit(e.place)).map(evItem),
    ...S.notes.filter(x => hit(x.title) || hit(x.body)).map(x => ({ text: x.title, meta: 'Nota · ' + x.tag, ref: ['note', x.id] })),
    ...S.goals.filter(g => hit(g.title)).map(g => ({ text: g.title, meta: 'Meta · ' + Math.round(g.current / g.target * 100) + '%', ref: ['goal', g.id] })),
  ];
  return items.length ? [B.text(`Encontrei ${plural(items.length, 'resultado', 'resultados')} para “${q}”.`), B.list('Resultados', items.slice(0, 10))]
    : [B.text(`Não encontrei nada com “${q}” em tarefas, agenda, notas ou metas. Quer que eu crie uma tarefa com esse texto?`), B.actions([{ label: 'Criar como tarefa', a: 'as-task', arg: q }])];
}
function fileBlocks(files) {
  const out = [];
  for (const f of files) {
    let info = `${f.type || 'arquivo'} · ${fmtSize(f.size)}`;
    let preview = '';
    if (f.text != null) {
      const lines = f.text.split(/\r?\n/).filter(l => l.trim());
      const words = f.text.split(/\s+/).filter(Boolean).length;
      if (/\.csv$/i.test(f.name) || f.type === 'text/csv') {
        const cols = (lines[0] || '').split(/[;,\t]/).map(c => c.trim()).filter(Boolean);
        info = `Planilha CSV · ${plural(Math.max(0, lines.length - 1), 'linha', 'linhas')} de dados · ${plural(cols.length, 'coluna', 'colunas')}`;
        preview = cols.length ? 'Colunas: ' + cols.slice(0, 8).join(', ') : '';
      } else {
        info = `Texto · ${plural(lines.length, 'linha', 'linhas')} · ${plural(words, 'palavra', 'palavras')}`;
        preview = lines.slice(0, 3).join('\n').slice(0, 280);
      }
    } else if (/^image\//.test(f.type)) info = `Imagem · ${fmtSize(f.size)}`;
    else if (/pdf/.test(f.type)) info = `PDF · ${fmtSize(f.size)}`;
    out.push(B.file({ name: f.name, info, preview }));
  }
  return out;
}

export function localReply(text, files = []) {
  const raw = text.trim();
  const n = norm(raw);
  if (!raw && files.length) {
    return [B.text(`Recebi ${plural(files.length, 'arquivo', 'arquivos')}. Veja o que identifiquei:`), ...fileBlocks(files),
      B.actions([{ label: 'Criar tarefa para revisar', a: 'as-task', arg: `Revisar ${files[0].name}` }, { label: 'Salvar como nota', a: 'as-note', arg: files[0].name, body: files[0].text ? files[0].text.slice(0, 4000) : '' }])];
  }
  const withFiles = blocks => files.length ? [...blocks, ...fileBlocks(files)] : blocks;

  if (/^(ajuda|help|comandos|o que (voce|vc) (faz|pode)|como (te |voce )?uso)/.test(n)) return help();
  let m;
  if ((m = raw.match(/^(?:concluir|conclui|concluí|finalizei|terminei|marcar como feita|feito:?)\s+(.+)/i))) {
    const q = norm(m[1]);
    const t = store.st().tasks.filter(x => x.status !== 'done').find(x => norm(x.title).includes(q) || q.includes(norm(x.title)));
    if (!t) return [B.text(`Não encontrei uma tarefa pendente parecida com “${m[1]}”.`), B.actions([{ label: 'Ver tarefas', a: 'go:tarefas' }])];
    store.toggleTask(t.id);
    return [B.text(`Pronto, marquei **${t.title}** como concluída.`), B.created('task', t.id)];
  }
  if ((m = raw.match(/^(?:buscar|busque|procurar|procure|encontrar|encontre|pesquisar|pesquise)\s+(?:por\s+)?(.+)/i))) return searchAll(m[1].trim());
  const fin = finReply(raw);
  if (fin) return withFiles(fin);

  const EV = /^(?:agendar|agende|marcar|marque|agenda|nova reuni[ãa]o|criar compromisso|novo compromisso|compromisso:?)\s*/i;
  const NT = /^(?:anotar|anote|nota:?|nova nota|criar nota|registrar ideia|registre|ideia:?)\s*/i;
  const GL = /^(?:nova meta|criar meta|meta:?)\s*/i;
  const TK = /^(?:criar tarefa|crie (?:uma )?tarefa|nova tarefa|adicionar tarefa|adicione|adicionar|tarefa:?|lembrar de|me lembre de|me lembra de|lembre-me de|preciso|tenho que)\s*/i;

  if (EV.test(raw) || /^reuni[ãa]o\s/i.test(raw)) {
    const w = parseWhen(raw);
    const title = cleanTitle(w.rest, EV) || 'Compromisso';
    const kind = /reuni/i.test(raw) ? 'reuniao' : /entrega|prazo/i.test(raw) ? 'prazo' : 'compromisso';
    const e = store.addEvent({ title, date: w.date || addDays(today(), 1), time: w.time || '09:00', kind, dur: 60, logText: `O assessor agendou “${title}”` });
    const notes = [];
    if (!w.date) notes.push('Não identifiquei a data, então marquei para amanhã.');
    if (!w.time) notes.push('Sem horário informado, usei 9h.');
    return withFiles([B.text(`Agendei **${e.title}** para ${fmtDay(e.date).toLowerCase()} às ${e.time}.${notes.length ? ' ' + notes.join(' ') : ''}`), B.created('event', e.id)]);
  }
  if (NT.test(raw)) {
    const body = raw.replace(NT, '').trim();
    const title = cap(body.split(/[.\n]/)[0].slice(0, 60)) || (files[0]?.name ?? 'Nota rápida');
    const nt = store.addNote({ title, body: body + (files[0]?.text ? '\n\n' + files[0].text.slice(0, 4000) : ''), tag: /ideia/i.test(raw) ? 'Ideias' : 'Geral', logText: `O assessor salvou a nota “${title}”` });
    return withFiles([B.text(`Anotado. Salvei **${nt.title}** nas suas notas.`), B.created('note', nt.id)]);
  }
  if (GL.test(raw)) {
    const body = raw.replace(GL, '');
    const num = body.match(/(\d+(?:[.,]\d+)?)\s*(livros?|h|horas?|km|treinos?|%|reais|r\$)?/i);
    const target = num ? Number(num[1].replace(',', '.')) : 10;
    const unit = num && num[2] ? ({ hora: 'h', horas: 'h', reais: 'R$', 'r$': 'R$' }[num[2].toLowerCase()] || num[2].toLowerCase()) : '';
    const w = parseWhen(body);
    const title = cap(w.rest.trim()) || 'Nova meta';
    const g = store.addGoal({ title, current: 0, target, unit, step: target >= 100 ? Math.round(target / 20) : 1, due: w.date, area: parseProject(body), logText: `O assessor criou a meta “${title}”` });
    return [B.text(`Criei a meta **${g.title}** com objetivo de ${fmtNum(g.target, g.unit)}. Você pode registrar o avanço com um toque na página de metas.`), B.created('goal', g.id)];
  }
  if (TK.test(raw)) {
    const w = parseWhen(raw);
    const title = cleanTitle(w.rest, TK);
    if (!title) return [B.text('Qual é a tarefa? Escreva, por exemplo: “criar tarefa revisar contrato amanhã”.')];
    const tk = store.addTask({ title, due: w.date, priority: parsePriority(raw), project: parseProject(raw), logText: `O assessor criou a tarefa “${title}”` });
    return withFiles([B.text(`Criei a tarefa **${tk.title}**${tk.due ? ` com prazo para ${fmtDay(tk.due).toLowerCase()}` : ''}${tk.priority === 'alta' ? ', com prioridade alta' : ''}.`), B.created('task', tk.id)]);
  }
  if (/(meu dia|resumo|o que tenho|agenda de hoje|como esta|bom dia|boa tarde|boa noite)/.test(n)) return withFiles(summary());
  if (/(priori|por onde comec|o que fazer|planej|organiz)/.test(n)) return priorities();
  if (/(prazo|entrega|vencim|semana|proxim)/.test(n)) return deadlines();
  if (/(produtiv|desempenho|estatistic|relatorio de|rendimento|como fui)/.test(n)) return productivity();
  if (/(pomodoro|foco|concentr)/.test(n)) return [B.text('Uma sessão de foco ajuda a avançar no que importa. Escolha a tarefa e comece quando quiser.'), B.actions([{ label: 'Abrir modo foco', a: 'go:foco' }])];
  if (files.length) return [B.text('Recebi seus arquivos. Veja o que identifiquei:'), ...fileBlocks(files), B.actions([{ label: 'Criar tarefa para revisar', a: 'as-task', arg: `Revisar ${files[0].name}` }])];
  return [
    B.text(`Entendi: “${raw}”. Posso transformar isso em um item para você acompanhar.`),
    B.actions([{ label: 'Criar como tarefa', a: 'as-task', arg: raw }, { label: 'Agendar', a: 'as-event', arg: raw }, { label: 'Salvar como nota', a: 'as-note', arg: raw }, { label: 'Ver comandos', a: 'help' }]),
  ];
}

// ---------- Resposta com IA (Claude), com as mesmas ações reais
function contextFor() {
  const { s, pend, next } = digest();
  const S = store.st();
  return [
    `Hoje é ${fmtLong(today())} (${today()}). Hora local: ${new Date().toTimeString().slice(0, 5)}.`,
    `Usuário: ${S.profile.name}${S.profile.role ? ', ' + S.profile.role : ''}.`,
    `Tarefas pendentes (${pend.length}):`, ...pend.slice(0, 30).map(x => `- [${x.id}] ${x.title} | prazo: ${x.due || 'sem'} | prioridade: ${x.priority} | projeto: ${x.project} | ${store.STATUS[x.status]}`),
    `Agenda dos próximos 7 dias:`, ...next.map(e => `- [${e.id}] ${e.date} ${e.time} ${e.title} (${store.KINDS[e.kind]}${e.place ? ', ' + e.place : ''})`),
    `Metas:`, ...S.goals.map(g => `- [${g.id}] ${g.title}: ${g.current}/${g.target} ${g.unit} | prazo ${g.due || 'sem'}`),
    `Notas: ${S.notes.map(n => n.title).join('; ')}`,
    ...finContext(),
    `Concluídas nos últimos 7 dias: ${s.week} (semana anterior: ${s.prevWeek}). Foco hoje: ${s.focusToday} min. Taxa no prazo: ${s.rate}%.`,
  ].join('\n');
}
function finContext() {
  const S = store.st(), m = F.monthTotals(F.thisMonth()), g = F.goalStatus(), t = F.accountTotals();
  return [
    `Finanças de ${F.monthLabel(F.thisMonth())} (cartões contam pela parcela no mês da fatura): recebido ${F.brl(m.inc)}, gasto ${F.brl(m.out)}, saldo ${F.brl(m.bal)}, contas mensais a pagar ${F.brl(m.billsOpen)}, não essenciais ${F.brl(m.nonEss)}.`,
    `Meta de economia mensal: ${g.goal ? F.brl(g.goal) + `; sobra prevista ${F.brl(m.proj)}; pode gastar ${F.brl(g.perDay)} por dia nos ${g.left} dias restantes` : 'não definida'}.`,
    `Gastos por categoria no mês: ${Object.entries(m.byCat).map(([c, v]) => `${c} ${F.brl(v)}`).join(', ') || 'nenhum'}.`,
    `Cartões (nenhum no nome do usuário; ele paga a cada dono só a parte dele): ${S.cards.map(c => `[${c.id}] ${c.title}, dono ${c.owner}, vence dia ${c.due}`).join('; ')}.`,
    `Quanto deve a cada pessoa: ${F.owed().map(o => `${o.card.owner} ${F.brl(o.total)}`).join(', ')}.`,
    `Contas mensais: ${S.bills.map(b => `${b.title} ${F.brl(b.amount)} dia ${b.day}`).join(', ') || 'nenhuma'}.`,
    `Saldos: ${S.accounts.map(a => `[${a.id}] ${a.title} ${F.brl(a.balance)}`).join(', ') || 'nenhum'} (total ${F.brl(t.total)}).`,
    `Lançamentos dos últimos 7 dias:`, ...F.txBetween(addDays(today(), -7), today()).slice(0, 25).map(x => `- ${x.date} ${x.type === 'entrada' ? 'recebeu' : 'gastou'} ${F.brl(x.amount)} ${x.title} (${x.cat}${x.card ? ', cartão ' + (S.cards.find(c => c.id === x.card)?.owner || '') + (x.parc > 1 ? ` ${x.parc}x` : '') : ', ' + x.method})`),
  ];
}
const SYS = `Você é o assessor do Norte, um centro de comando pessoal e profissional. Responda sempre em português do Brasil, de forma direta, organizada e cordial.
Use listas curtas com "- " quando houver vários itens e **negrito** para destacar o essencial. Não use tabelas nem títulos longos.
Você pode agir de verdade usando as ferramentas: criar tarefas, compromissos, notas e metas, concluir tarefas e registrar gastos, recebimentos, saldos e a meta de economia.
Finanças são o principal para o usuário: quando ele contar um gasto ou recebimento do jeito que fala ("gastei 30 no almoço", "caiu 500 do cliente no pix", "comprei um tênis de 600 em 3x no cartão da mãe"), registre com a ferramenta. Ele não tem cartão no próprio nome: usa os da mãe, do padrasto e da namorada e paga a cada um só a parte dele. Se ele disser cartão sem dizer de quem, pergunte. Avise com franqueza quando um gasto não essencial atrapalhar a meta de economia. Use-as quando o usuário pedir algo que deva ficar registrado. Datas sempre no formato AAAA-MM-DD, horários HH:MM. Depois de agir, confirme em uma frase o que fez.
Não invente dados: baseie-se no contexto abaixo. Se faltar informação essencial, pergunte.`;

export async function aiReply({ history, text, files, onText }) {
  const sample = await withTimeout(getSample(), 6000);
  if (!sample) throw Object.assign(new Error('sem IA'), { code: 'unavailable' });
  const created = [];
  const tools = [
    { name: 'criar_tarefa', description: 'Cria uma tarefa na lista do usuário.', inputSchema: { type: 'object', properties: { titulo: { type: 'string' }, prazo: { type: 'string', description: 'AAAA-MM-DD, opcional' }, prioridade: { type: 'string', enum: ['alta', 'media', 'baixa'] }, projeto: { type: 'string', description: 'Trabalho, Pessoal, Finanças ou Estudos' }, detalhes: { type: 'string' } }, required: ['titulo'] },
      execute: i => { const t = store.addTask({ title: String(i.titulo).slice(0, 140), due: i.prazo || null, priority: i.prioridade || 'media', project: i.projeto || parseProject(i.titulo), notes: i.detalhes || '', logText: `O assessor criou a tarefa “${i.titulo}”` }); created.push(B.created('task', t.id)); return { ok: true, id: t.id }; } },
    { name: 'criar_compromisso', description: 'Agenda um compromisso.', inputSchema: { type: 'object', properties: { titulo: { type: 'string' }, data: { type: 'string', description: 'AAAA-MM-DD' }, hora: { type: 'string', description: 'HH:MM' }, duracao_min: { type: 'number' }, local: { type: 'string' }, tipo: { type: 'string', enum: ['reuniao', 'compromisso', 'prazo', 'pessoal'] } }, required: ['titulo', 'data', 'hora'] },
      execute: i => { const e = store.addEvent({ title: String(i.titulo).slice(0, 140), date: i.data, time: i.hora, dur: i.duracao_min || 60, place: i.local || '', kind: i.tipo || 'compromisso', logText: `O assessor agendou “${i.titulo}”` }); created.push(B.created('event', e.id)); return { ok: true, id: e.id }; } },
    { name: 'criar_nota', description: 'Salva uma nota.', inputSchema: { type: 'object', properties: { titulo: { type: 'string' }, conteudo: { type: 'string' }, etiqueta: { type: 'string' } }, required: ['titulo', 'conteudo'] },
      execute: i => { const n = store.addNote({ title: String(i.titulo).slice(0, 140), body: i.conteudo, tag: i.etiqueta || 'Geral', logText: `O assessor salvou a nota “${i.titulo}”` }); created.push(B.created('note', n.id)); return { ok: true, id: n.id }; } },
    { name: 'criar_meta', description: 'Cria uma meta com valor-alvo.', inputSchema: { type: 'object', properties: { titulo: { type: 'string' }, objetivo: { type: 'number' }, unidade: { type: 'string' }, prazo: { type: 'string' } }, required: ['titulo', 'objetivo'] },
      execute: i => { const g = store.addGoal({ title: String(i.titulo).slice(0, 140), target: i.objetivo, unit: i.unidade || '', due: i.prazo || null, logText: `O assessor criou a meta “${i.titulo}”` }); created.push(B.created('goal', g.id)); return { ok: true, id: g.id }; } },
    { name: 'registrar_lancamento', description: 'Registra um gasto (saida) ou recebimento (entrada) nas finanças.', inputSchema: { type: 'object', properties: { tipo: { type: 'string', enum: ['saida', 'entrada'] }, valor: { type: 'number' }, descricao: { type: 'string' }, data: { type: 'string', description: 'AAAA-MM-DD; padrão hoje' }, categoria: { type: 'string', description: `Gasto: ${F.CATS_OUT.join(', ')}. Recebimento: ${F.CATS_IN.join(', ')}` }, forma: { type: 'string', enum: Object.keys(F.METHODS) }, cartao_id: { type: 'string', description: 'id do cartão quando a forma for cartao' }, parcelas: { type: 'number' }, origem: { type: 'string', description: 'de quem ou de onde veio o recebimento' }, essencial: { type: 'boolean' } }, required: ['tipo', 'valor', 'descricao'] },
      execute: i => { const tx = F.addTx({ type: i.tipo, amount: i.valor, title: i.descricao, date: i.data || today(), cat: i.categoria, method: i.forma || (i.cartao_id ? 'cartao' : 'pix'), card: i.cartao_id || null, parc: i.parcelas || 1, from: i.origem || '', ess: i.essencial, logText: `O assessor registrou ${i.tipo === 'entrada' ? 'recebimento' : 'gasto'} de ${F.brl(i.valor)}` }); created.push(B.created('tx', tx.id)); return { ok: true, id: tx.id, meta: F.goalStatus().free }; } },
    { name: 'atualizar_saldo', description: 'Atualiza o saldo de uma conta ou investimento. Sem id, cria uma conta nova.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, nome: { type: 'string' }, tipo: { type: 'string', enum: Object.keys(F.ACCT_KINDS) }, saldo: { type: 'number' } }, required: ['saldo'] },
      execute: i => { let a = i.id && store.find('acct', i.id); if (!a) a = store.add('acct', { title: i.nome || F.ACCT_KINDS[i.tipo || 'corrente'], kind: i.tipo || 'corrente', balance: 0, updated: Date.now(), hist: [] }); F.setBalance(a.id, i.saldo); created.push(B.created('acct', a.id)); return { ok: true, id: a.id }; } },
    { name: 'definir_meta_economia', description: 'Define quanto o usuário quer guardar por mês, em reais.', inputSchema: { type: 'object', properties: { valor: { type: 'number' } }, required: ['valor'] },
      execute: i => { F.setGoal(i.valor); return { ok: true }; } },
    { name: 'concluir_tarefa', description: 'Marca uma tarefa pendente como concluída, pelo id mostrado no contexto.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      execute: i => { const t = store.find('task', i.id); if (!t) throw new Error('Tarefa não encontrada'); if (t.status !== 'done') store.toggleTask(t.id); created.push(B.created('task', t.id)); return { ok: true }; } },
  ];
  const fileText = files.filter(f => f.text != null).map(f => `\n\nArquivo anexado “${f.name}”:\n${f.text.slice(0, 12000)}`).join('')
    + files.filter(f => f.text == null).map(f => `\n\n(Arquivo anexado sem texto legível: ${f.name}, ${f.type || 'tipo desconhecido'})`).join('');
  const msgs = [{ role: 'user', content: `${SYS}\n\nContexto atual:\n${contextFor()}` }, { role: 'assistant', content: 'Entendido. Pode falar.' }];
  for (const m of history.slice(-10)) {
    const role = m.role === 'user' ? 'user' : 'assistant';
    const content = m.role === 'user' ? (m.text || '(arquivo enviado)') : blocksToText(m.blocks);
    if (!content) continue;
    if (msgs.at(-1).role === role) msgs.at(-1).content += '\n\n' + content; else msgs.push({ role, content });
  }
  const cur = (text || 'Veja os arquivos anexados.') + fileText;
  if (msgs.at(-1).role === 'user') msgs.at(-1).content += '\n\n' + cur; else msgs.push({ role: 'user', content: cur });
  try {
    const res = await sample(msgs, { tools, cache: false, onText: ({ text: tx }) => onText && onText(tx) });
    return [B.text(res.text || 'Feito.'), ...created];
  } catch (e) {
    if (e && e.code === 'not_granted') aiState.status = 'denied';
    if (created.length) return [B.text(e?.text || 'Concluí parte do pedido antes de uma falha na resposta.'), ...created];
    throw e;
  }
}
export function blocksToText(blocks = []) {
  return blocks.map(b => b.t === 'text' ? b.v : b.t === 'list' ? `${b.title}:\n${b.items.map(i => '- ' + i.text).join('\n')}` : b.t === 'created' ? `(item criado: ${b.kind})` : '').filter(Boolean).join('\n');
}

// ---------- Envio de mensagem: usado pela página do assessor e pelo painel
let busy = false;
export const isBusy = () => busy;
export async function send(text, files = [], hooks = {}) {
  const S = store.st();
  let c = store.chat();
  if (!c) c = store.newChat();
  const history = [...c.msgs];
  store.pushMsg(c.id, { role: 'user', text, files: files.map(f => ({ name: f.name, size: f.size, type: f.type })) });
  store.commit(() => {}, ['assessor', `Pediu ao assessor: “${(text || files[0]?.name || '').slice(0, 60)}”`]);
  const pending = { id: 'pending', role: 'bot', text: '', blocks: [], ts: Date.now() };
  busy = true; hooks.onStart && hooks.onStart(pending);
  let blocks, mode = 'local';
  const wantsAI = S.profile.ai && aiState.status !== 'denied' && aiState.status !== 'off';
  if (wantsAI) {
    try { blocks = await aiReply({ history, text, files, onText: tx => hooks.onStream && hooks.onStream(tx) }); mode = 'ia'; }
    catch (e) { blocks = null; }
  }
  if (!blocks) blocks = localReply(text, files);
  busy = false;
  store.pushMsg(c.id, { role: 'bot', blocks, mode });
  hooks.onDone && hooks.onDone();
}
