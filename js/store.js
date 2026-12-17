// Estado da aplicação, persistência local, ações e dados derivados.
import { uid, today, addDays, parseISO, tsAt, diffDays, isoOf, fmtDay } from './util.js';
import { defaultCards, baseFin, purgeDemo, finNotifs } from './finance.js';

const KEY = 'norte.v1';
let S = null;
const subs = new Set();

export const st = () => S;
export const subscribe = f => (subs.add(f), () => subs.delete(f));
const emit = () => subs.forEach(f => { try { f(); } catch (e) { console.error(e); } });

export const COL = { task: 'tasks', event: 'events', note: 'notes', goal: 'goals', tx: 'tx', bill: 'bills', acct: 'accounts', card: 'cards' };
export const TYPE = { task: 'tarefa', event: 'agenda', note: 'nota', goal: 'meta', tx: 'financas', bill: 'financas', acct: 'financas', card: 'financas' };
export const LABEL = { task: 'a tarefa', event: 'o compromisso', note: 'a nota', goal: 'a meta', tx: 'o lançamento', bill: 'a conta mensal', acct: 'a conta', card: 'o cartão' };
export const PROJECTS = ['Trabalho', 'Pessoal', 'Finanças', 'Estudos'];
export const PRIO = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
export const KINDS = { reuniao: 'Reunião', compromisso: 'Compromisso', prazo: 'Prazo', pessoal: 'Pessoal' };
export const STATUS = { todo: 'A fazer', doing: 'Em andamento', done: 'Concluída' };

function base() {
  return {
    v: 1,
    profile: {
      name: 'Fernando', role: 'Profissional autônomo', email: '',
      accent: 'verde', compact: false, ai: true,
      focusMin: 25, breakMin: 5, focusGoal: 120,
      notify: { prazos: true, agenda: true, metas: true, financas: true },
    },
    tasks: [], events: [], notes: [], goals: [], focus: [], log: [], inbox: [],
    tx: [], bills: [], accounts: [], cards: defaultCards(uid), fin: baseFin(),
    chats: [], activeChat: null,
    timer: { mode: 'foco', running: false, endsAt: null, left: 25 * 60, taskId: null },
    read: {}, hidden: {}, demo: false, demoLine: true,
  };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && d.v === 1) {
        const b = base();
        for (const k of Object.keys(b)) if (d[k] === undefined) d[k] = b[k];
        d.profile = { ...b.profile, ...d.profile, notify: { ...b.profile.notify, ...(d.profile?.notify || {}) } };
        d.fin = { ...b.fin, ...d.fin };
        // Finanças começam sem exemplos: apaga os que tiverem sido criados antes
        const purged = purgeDemo(d);
        S = d;
        if (purged) log('financas', 'Apagou os dados de exemplo das finanças');
        if (purged) save();
        return;
      }
    }
  } catch (e) { /* sem armazenamento: segue com demonstração */ }
  S = seed(); save();
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* armazenamento indisponível */ } }
export const storageOk = () => { try { localStorage.setItem('norte.t', '1'); localStorage.removeItem('norte.t'); return true; } catch (e) { return false; } };

// Troca o estado inteiro (dados vindos da nuvem) sem registrar atividade
export function replaceAll(next) { S = next; save(); emit(); }
export function commit(fn, entry) {
  fn(S);
  if (entry) log(entry[0], entry[1]);
  save(); emit();
}
export function log(type, text) {
  S.log.unshift({ id: uid(), ts: Date.now(), type, text });
  if (S.log.length > 400) S.log.length = 400;
}
export function push(kind, title, text, route) {
  S.inbox.unshift({ id: 'in-' + uid(), ts: Date.now(), kind, title, text, route });
  if (S.inbox.length > 40) S.inbox.length = 40;
}

// ---- Entidades genéricas
export const find = (k, id) => S[COL[k]].find(x => x.id === id);
export function add(k, obj, text) {
  const o = { id: uid(), created: Date.now(), ...obj };
  if (k === 'note') o.updated = Date.now();
  commit(s => s[COL[k]].unshift(o), [TYPE[k], text || `Criou ${LABEL[k]} “${o.title}”`]);
  return o;
}
export function update(k, id, patch, text) {
  const o = find(k, id); if (!o) return;
  commit(() => Object.assign(o, patch, k === 'note' ? { updated: Date.now() } : {}), text === false ? null : [TYPE[k], text || `Editou ${LABEL[k]} “${o.title}”`]);
}
export function remove(k, id) {
  const arr = S[COL[k]];
  const i = arr.findIndex(x => x.id === id);
  if (i < 0) return null;
  const [o] = arr.splice(i, 1);
  commit(() => {}, [TYPE[k], `Excluiu ${LABEL[k]} “${o.title}”`]);
  return () => commit(s => s[COL[k]].splice(Math.min(i, s[COL[k]].length), 0, o), [TYPE[k], `Restaurou ${LABEL[k]} “${o.title}”`]);
}

export function addTask(d) {
  return add('task', { title: d.title, notes: d.notes || '', project: d.project || 'Pessoal', priority: d.priority || 'media', due: d.due || null, status: 'todo', done: null }, d.logText);
}
export function toggleTask(id) {
  const t = find('task', id); if (!t) return;
  const done = t.status !== 'done';
  commit(() => { t.status = done ? 'done' : 'todo'; t.done = done ? Date.now() : null; }, ['tarefa', `${done ? 'Concluiu' : 'Reabriu'} a tarefa “${t.title}”`]);
  return done;
}
export function setStatus(id, status) {
  const t = find('task', id); if (!t || t.status === status) return;
  commit(() => { t.status = status; t.done = status === 'done' ? Date.now() : null; }, ['tarefa', `Moveu “${t.title}” para ${STATUS[status]}`]);
}
export function addEvent(d) {
  return add('event', { title: d.title, date: d.date || today(), time: d.time || '09:00', dur: Number(d.dur) || 60, place: d.place || '', kind: d.kind || 'compromisso' }, d.logText);
}
export function addNote(d) { return add('note', { title: d.title || 'Sem título', body: d.body || '', tag: d.tag || 'Geral', pinned: !!d.pinned }, d.logText); }
export function addGoal(d) {
  return add('goal', { title: d.title, current: Number(d.current) || 0, target: Number(d.target) || 1, unit: d.unit || '', step: Number(d.step) || 1, due: d.due || null, area: d.area || 'Pessoal' }, d.logText);
}
export function bumpGoal(id, dir) {
  const g = find('goal', id); if (!g) return;
  const v = Math.max(0, Math.round((g.current + dir * (g.step || 1)) * 100) / 100);
  const reached = v >= g.target && g.current < g.target;
  commit(() => { g.current = v; if (reached) push('ok', 'Meta alcançada', g.title, 'metas'); }, ['meta', `Atualizou “${g.title}” para ${v}${g.unit && g.unit !== '%' ? ' ' + g.unit : g.unit}`]);
  return reached;
}
export function addFocus(min, taskId) {
  const t = taskId && find('task', taskId);
  commit(s => {
    s.focus.push({ id: uid(), date: today(), min, task: taskId || null, ts: Date.now() });
    push('ok', 'Sessão de foco concluída', `${min} min${t ? ` em “${t.title}”` : ''}`, 'foco');
  }, ['foco', `Concluiu ${min} min de foco${t ? ` em “${t.title}”` : ''}`]);
}

// ---- Conversas com o assessor
export const chat = id => S.chats.find(c => c.id === (id || S.activeChat));
export function newChat(title = 'Nova conversa') {
  const c = { id: uid(), title, updated: Date.now(), msgs: [] };
  commit(s => { s.chats.unshift(c); s.activeChat = c.id; });
  return c;
}
export function pushMsg(chatId, m) {
  const c = chat(chatId); const msg = { id: uid(), ts: Date.now(), ...m };
  commit(() => {
    c.msgs.push(msg); c.updated = Date.now();
    if (m.role === 'user' && c.title === 'Nova conversa') c.title = m.text.slice(0, 48) || (m.files?.[0]?.name ?? 'Arquivo enviado');
  });
  return msg;
}

// ---- Dados derivados
const byTime = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
export const sortEvents = arr => [...arr].sort(byTime);
const PR = { alta: 0, media: 1, baixa: 2 };
export const byUrgency = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || PR[a.priority] - PR[b.priority];
export const byPriority = (a, b) => PR[a.priority] - PR[b.priority] || (a.due || '9999').localeCompare(b.due || '9999');

export function stats(days = 7) {
  const t = today();
  const done = S.tasks.filter(x => x.status === 'done' && x.done);
  const inRange = (a, b) => done.filter(x => { const n = diffDays(t, isoOf(x.done)); return n >= a && n < b; }).length;
  const pending = S.tasks.filter(x => x.status !== 'done');
  const focusOn = d => S.focus.filter(f => f.date === d).reduce((a, f) => a + f.min, 0);
  const doneOn = d => done.filter(x => isoOf(x.done) === d).length;
  const series = [];
  for (let i = days - 1; i >= 0; i--) { const d = addDays(t, -i); series.push({ date: d, done: doneOn(d), focus: focusOn(d) }); }
  const recent = done.filter(x => x.due && diffDays(t, isoOf(x.done)) < 30);
  const onTime = recent.filter(x => isoOf(x.done) <= x.due).length;
  let streak = 0, d = doneOn(t) ? t : addDays(t, -1);
  while (doneOn(d)) { streak++; d = addDays(d, -1); }
  return {
    pending: pending.length,
    overdue: pending.filter(x => x.due && x.due < t),
    todayTasks: pending.filter(x => x.due === t),
    week: inRange(0, 7), prevWeek: inRange(7, 14),
    inDays: inRange(0, days), prevDays: inRange(days, days * 2),
    events: sortEvents(S.events.filter(e => e.date === t)),
    focusToday: focusOn(t),
    rate: recent.length ? Math.round(onTime / recent.length * 100) : 100,
    streak, series,
  };
}

export function notifs() {
  const t = today(), p = S.profile.notify, out = [];
  if (p.prazos) for (const x of S.tasks) {
    if (x.status === 'done' || !x.due) continue;
    const n = diffDays(x.due, t);
    if (n < 0) out.push({ id: `ov-${x.id}-${x.due}`, kind: 'bad', icon: 'bandeira', title: 'Tarefa atrasada', text: x.title, sub: `O prazo era ${fmtDay(x.due).toLowerCase()}`, route: 'tarefas', ref: ['task', x.id], w: 0 });
    else if (n === 0) out.push({ id: `td-${x.id}-${x.due}`, kind: 'warn', icon: 'tarefas', title: 'Vence hoje', text: x.title, sub: x.priority === 'alta' ? 'Prioridade alta' : 'Prazo de hoje', route: 'tarefas', ref: ['task', x.id], w: 1 });
  }
  if (p.agenda) {
    const now = new Date(), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    for (const e of sortEvents(S.events)) {
      if (e.date === t && e.time >= hm) out.push({ id: `ev-${e.id}-${e.date}${e.time}`, kind: 'info', icon: 'agenda', title: `Hoje às ${e.time}`, text: e.title, sub: e.place || KINDS[e.kind], route: 'agenda', ref: ['event', e.id], w: 2 });
      else if (e.date === addDays(t, 1)) out.push({ id: `ev-${e.id}-${e.date}${e.time}`, kind: 'info', icon: 'agenda', title: `Amanhã às ${e.time}`, text: e.title, sub: e.place || KINDS[e.kind], route: 'agenda', ref: ['event', e.id], w: 3 });
    }
  }
  if (p.metas) for (const g of S.goals) {
    if (!g.due || g.current >= g.target) continue;
    const n = diffDays(g.due, t);
    if (n >= 0 && n <= 14) out.push({ id: `gl-${g.id}-${g.due}`, kind: 'warn', icon: 'metas', title: `Meta vence em ${n === 0 ? 'hoje' : n + (n === 1 ? ' dia' : ' dias')}`, text: g.title, sub: `${Math.round(g.current / g.target * 100)}% concluída`, route: 'metas', ref: ['goal', g.id], w: 4 });
  }
  if (p.financas) out.push(...finNotifs());
  out.sort((a, b) => a.w - b.w);
  const inbox = S.inbox.map(n => ({ ...n, icon: n.kind === 'ok' ? 'check' : 'sino', sub: n.text, text: n.title, title: '', w: -1 }));
  return [...inbox, ...out].filter(n => !S.hidden[n.id]);
}
export const unread = () => notifs().filter(n => !S.read[n.id]).length;

// ---- Dados de demonstração, sempre relativos a hoje
export function seed() {
  const s = base(); s.demo = true;
  const t = today(), D = n => addDays(t, n);
  const dow = parseISO(t).getDay();
  const nextMon = D(((8 - dow) % 7) || 7);
  let r = 11; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const now = Date.now();

  const T = (title, project, priority, due, status = 'todo', notes = '') => ({ id: uid(), title, project, priority, due, status, notes, created: now - 864e5 * 3, done: null });
  s.tasks = [
    T('Revisar proposta comercial do cliente', 'Trabalho', 'alta', t, 'doing', 'Conferir valores, prazos de entrega e condições de pagamento antes de enviar.'),
    T('Enviar relatório semanal', 'Trabalho', 'media', t),
    T('Responder e-mails pendentes', 'Trabalho', 'baixa', t),
    T('Renovar documentação do carro', 'Pessoal', 'media', D(-1)),
    T('Revisar orçamento do mês', 'Finanças', 'alta', D(1)),
    T('Pagar fatura do cartão', 'Finanças', 'alta', D(2)),
    T('Estudar fórmulas avançadas de planilha', 'Estudos', 'media', D(3), 'doing'),
    T('Organizar arquivos do projeto', 'Trabalho', 'baixa', D(4)),
    T('Preparar pauta da reunião de segunda', 'Trabalho', 'media', nextMon),
    T('Comprar presente de aniversário', 'Pessoal', 'baixa', D(6)),
    T('Atualizar portfólio', 'Trabalho', 'media', null),
  ];
  const pool = [['Atualizar planilha de contatos', 'Trabalho'], ['Revisar contrato de prestação de serviço', 'Trabalho'], ['Enviar orçamento', 'Trabalho'], ['Organizar caixa de entrada', 'Trabalho'], ['Ligar para o banco', 'Finanças'], ['Finalizar apresentação', 'Trabalho'], ['Ler capítulo 4 do curso', 'Estudos'], ['Fazer backup do celular', 'Pessoal'], ['Separar comprovantes do mês', 'Finanças'], ['Planejar a semana', 'Pessoal'], ['Responder fornecedor', 'Trabalho'], ['Conferir extrato', 'Finanças'], ['Criar roteiro do vídeo', 'Trabalho'], ['Corrigir planilha de custos', 'Finanças'], ['Comprar material de escritório', 'Pessoal'], ['Revisar metas do mês', 'Pessoal'], ['Assistir aula de inglês', 'Estudos'], ['Agendar manutenção do notebook', 'Pessoal']];
  let pi = 0;
  for (let i = 0; i <= 20; i++) {
    const day = D(-i);
    const n = i === 0 ? 2 : Math.floor(rnd() * 3.4) + (parseISO(day).getDay() % 6 === 0 ? 0 : 1);
    for (let k = 0; k < n; k++) {
      const [title, project] = pool[pi++ % pool.length];
      const late = rnd() < .15;
      s.tasks.push({ id: uid(), title, project, priority: ['alta', 'media', 'baixa'][Math.floor(rnd() * 3)], due: late ? D(-i - 1) : D(-i + Math.floor(rnd() * 2)), status: 'done', notes: '', created: tsAt(D(-i - 3), 9), done: tsAt(day, 9 + k * 2, Math.floor(rnd() * 50)) });
    }
  }

  const E = (title, date, time, dur, place, kind) => ({ id: uid(), title, date, time, dur, place, kind, created: now });
  s.events = [
    E('Revisão trimestral', D(-1), '15:00', 60, 'Sala 2', 'reuniao'),
    E('Reunião de alinhamento', t, '09:30', 45, 'Videochamada', 'reuniao'),
    E('Ligação com fornecedor', t, '14:00', 30, 'Telefone', 'compromisso'),
    E('Academia', t, '19:00', 60, '', 'pessoal'),
    E('Apresentação de resultados', D(1), '10:00', 60, 'Escritório', 'reuniao'),
    E('Dentista', D(2), '16:30', 45, 'Clínica do bairro', 'pessoal'),
    E('Entrega do relatório final', D(3), '18:00', 15, '', 'prazo'),
    E('Almoço com a equipe', D(5), '12:30', 90, 'Restaurante perto do escritório', 'compromisso'),
    E('Planejamento da semana', nextMon, '08:30', 30, '', 'pessoal'),
  ];

  const N = (title, body, tag, pinned, ago) => ({ id: uid(), title, body, tag, pinned, created: now - ago, updated: now - ago });
  s.notes = [
    N('Ideias para o próximo trimestre', '- Criar pacote de serviços mensal\n- Montar portfólio com os melhores trabalhos\n- Separar duas manhãs por semana para prospecção\n- Testar anúncios com orçamento pequeno', 'Ideias', true, 36e5 * 5),
    N('Resumo da reunião de alinhamento', 'Decidimos priorizar a proposta comercial esta semana. Próximo ponto de controle: apresentação de resultados amanhã às 10h.', 'Reuniões', true, 864e5),
    N('Checklist de viagem', '- Documentos\n- Carregadores\n- Reserva do hotel impressa\n- Roupa para 3 dias', 'Pessoal', false, 864e5 * 3),
    N('Livros para ler', '- Hábitos Atômicos\n- Essencialismo\n- A Única Coisa', 'Estudos', false, 864e5 * 6),
    N('Comandos úteis do assessor', 'Experimente escrever: “criar tarefa enviar proposta amanhã urgente”, “agendar reunião sexta às 15h”, “anotar ideia de post” ou “como está meu dia?”.', 'Geral', false, 864e5 * 8),
  ];

  const G = (title, current, target, unit, step, due, area) => ({ id: uid(), title, current, target, unit, step, due, area, created: now });
  s.goals = [
    G('Ler 12 livros no ano', 10, 12, 'livros', 1, D(14), 'Estudos'),
    G('Reserva de emergência', 6800, 10000, 'R$', 200, D(120), 'Finanças'),
    G('Horas de estudo no mês', 14, 30, 'h', 1, D(13), 'Estudos'),
    G('Concluir curso de inglês', 62, 100, '%', 2, D(75), 'Estudos'),
    G('Treinar 3 vezes por semana', 2, 3, 'treinos', 1, D(3), 'Pessoal'),
  ];

  for (let i = 1; i <= 20; i++) {
    if (rnd() < .22) continue;
    const n = 1 + Math.floor(rnd() * 4);
    for (let k = 0; k < n; k++) s.focus.push({ id: uid(), date: D(-i), min: 25, task: null, ts: tsAt(D(-i), 9 + k) });
  }
  s.focus.push({ id: uid(), date: t, min: 25, task: s.tasks[0].id, ts: tsAt(t, 8) }, { id: uid(), date: t, min: 25, task: s.tasks[0].id, ts: tsAt(t, 8, 35) });

  const L = [];
  for (const x of s.tasks) if (x.done && diffDays(t, isoOf(x.done)) <= 4) L.push({ id: uid(), ts: x.done, type: 'tarefa', text: `Concluiu a tarefa “${x.title}”` });
  for (const f of s.focus) if (diffDays(t, f.date) <= 2) L.push({ id: uid(), ts: f.ts + 25 * 6e4, type: 'foco', text: 'Concluiu 25 min de foco' });
  L.push({ id: uid(), ts: now - 36e5 * 5, type: 'nota', text: 'Criou a nota “Ideias para o próximo trimestre”' });
  L.push({ id: uid(), ts: now - 864e5 - 36e5 * 2, type: 'agenda', text: 'Criou o compromisso “Apresentação de resultados”' });
  L.push({ id: uid(), ts: now - 864e5 * 2, type: 'meta', text: 'Atualizou “Ler 12 livros no ano” para 10 livros' });
  L.push({ id: uid(), ts: now - 36e5 * 3, type: 'assessor', text: 'Pediu ao assessor o resumo do dia' });
  L.push({ id: uid(), ts: now - 864e5 * 9, type: 'sistema', text: 'Conta criada e dados de demonstração carregados' });
  s.log = L.filter(x => x.ts <= now).sort((a, b) => b.ts - a.ts);

  s.inbox = [{ id: 'in-boas-vindas', ts: now - 864e5 * 9, kind: 'ok', title: 'Boas-vindas ao Norte', text: 'Comece pelo assessor: peça um resumo do seu dia.', route: 'assessor' }];
  s.read['in-boas-vindas'] = true;
  return s;
}

export function reset(demo = true) {
  const keep = S ? S.profile : null;
  const fin = demo && S ? { tx: S.tx, bills: S.bills, accounts: S.accounts, cards: S.cards, fin: S.fin } : null;
  S = demo ? seed() : base();
  if (keep) S.profile = keep;
  if (fin) Object.assign(S, fin); // restaurar a demonstração não mexe nas finanças reais
  if (!demo) log('sistema', 'Apagou todos os dados');
  else log('sistema', 'Restaurou os dados de demonstração');
  save(); emit();
}
export function importData(obj) {
  if (!obj || obj.v !== 1 || !Array.isArray(obj.tasks)) throw new Error('Arquivo de dados inválido');
  S = obj; const b = base();
  for (const k of Object.keys(b)) if (S[k] === undefined) S[k] = b[k];
  S.fin = { ...b.fin, ...S.fin };
  log('sistema', 'Importou dados'); save(); emit();
}
