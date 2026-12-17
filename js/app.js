// Casca da aplicação: menu lateral, barra superior, rotas, pesquisa global,
// painel de notificações, cronômetro de foco e ações compartilhadas.
import * as store from './store.js';
import { $, $$, esc, norm, relTime, fmtDay, initials, pad } from './util.js';
import { ic, logo } from './icons.js';
import * as ui from './ui.js';
import { getSample, aiState } from './assistant.js';
import painel from './pages/painel.js';
import assessor from './pages/assessor.js';
import tarefas from './pages/tarefas.js';
import agenda from './pages/agenda.js';
import metas from './pages/metas.js';
import notas from './pages/notas.js';
import analises from './pages/analises.js';
import foco from './pages/foco.js';
import historico from './pages/historico.js';
import perfil from './pages/perfil.js';
import financas, { editTx, editBill, editAcct, editCard } from './pages/financas.js';
import * as F from './finance.js';
import { start as startSync, syncState } from './sync.js';
import * as supa from './supa.js';

const PAGES = { painel, financas, assessor, tarefas, agenda, metas, notas, analises, foco, historico, perfil };
const NAV = [
  { group: 'Principal', items: ['painel', 'financas', 'assessor'] },
  { group: 'Ferramentas', items: ['tarefas', 'agenda', 'metas', 'notas', 'analises', 'foco'] },
  { group: 'Conta', items: ['historico', 'perfil'] },
];
const ICON = { painel: 'painel', financas: 'financas', assessor: 'assessor', tarefas: 'tarefas', agenda: 'agenda', metas: 'metas', notas: 'notas', analises: 'analises', foco: 'foco', historico: 'historico', perfil: 'ajustes' };
const TABS = ['painel', 'financas', 'assessor', 'tarefas'];

let current = null;
const view = $('#view');

// ---------- Casca
function renderShell() {
  const S = store.st();
  document.documentElement.dataset.accent = S.profile.accent;
  $('#app').classList.toggle('compact', !!S.profile.compact);
  $('#side').innerHTML = `
    <div class="brand"><a href="#painel" class="brand-a" aria-label="Norte, ir para o painel">${logo(30)}<span>Norte</span></a>
      <button class="icon-btn sm only-mobile" data-act="side-close" aria-label="Fechar menu">${ic('x')}</button></div>
    <nav class="nav" aria-label="Menu principal">${NAV.map(g => `<div class="nav-g"><p>${g.group}</p>${g.items.map(id => `
      <a href="#${id}" class="item" data-route="${id}" title="${esc(PAGES[id].title)}">${ic(ICON[id])}<span>${esc(PAGES[id].title)}</span><em class="cnt" data-cnt="${id}"></em></a>`).join('')}</div>`).join('')}
    </nav>
    <div class="side-foot">
      <a href="#perfil" class="me" title="Perfil">${avatar()}<span><b>${esc(S.profile.name)}</b><small>${esc(S.profile.role || 'Perfil')}</small></span></a>
      <button class="icon-btn sm only-desk" data-act="side-toggle" aria-label="${S.profile.compact ? 'Expandir menu' : 'Recolher menu'}" title="${S.profile.compact ? 'Expandir menu' : 'Recolher menu'}">${ic(S.profile.compact ? 'expandir' : 'recolher')}</button>
    </div>`;
  $('#tabbar').innerHTML = TABS.map(id => `<a href="#${id}" data-route="${id}">${ic(ICON[id])}<span>${PAGES[id].short || PAGES[id].title}</span></a>`).join('') +
    `<button type="button" data-act="side-open">${ic('menu')}<span>Mais</span></button>`;
  $('#top-avatar').innerHTML = avatar();
  updateBadges();
  markNav();
}
const avatar = () => `<span class="av">${esc(initials(store.st().profile.name))}</span>`;
function markNav() {
  $$('[data-route]').forEach(a => a.classList.toggle('on', a.dataset.route === current));
  $$('[data-route]').forEach(a => a.dataset.route === current ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}
function updateBadges() {
  const s = store.stats(7);
  const n = store.unread();
  const b = $('#bell-n'); b.textContent = n > 9 ? '9+' : n; b.hidden = !n;
  const set = (id, v, bad) => { const el = $(`[data-cnt="${id}"]`); if (el) { el.textContent = v || ''; el.classList.toggle('bad', !!bad); } };
  set('tarefas', s.overdue.length || s.todayTasks.length, s.overdue.length);
  set('agenda', s.events.length);
  const due = F.upcoming(3);
  set('financas', due.length, due.some(u => u.late));
  updateTimerChip();
}

// ---------- Rotas
function route() {
  let id = location.hash.slice(1);
  if (!PAGES[id]) id = 'painel';
  if (current && PAGES[current].destroy) PAGES[current].destroy();
  current = id;
  const p = PAGES[id];
  document.title = `${p.title} · Norte`;
  $('#top-title').textContent = p.title;
  view.className = 'view' + (p.fill ? ' fill' : '');
  p.render(view);
  view.classList.remove('in'); void view.offsetWidth; view.classList.add('in');
  if (!p.fill) view.scrollTop = 0;
  markNav();
  closeSide();
}
export const go = id => { if (location.hash.slice(1) === id) route(); else location.hash = id; };
function rerender() {
  renderShell();
  const p = PAGES[current];
  if (!p) return;
  if (p.onChange) p.onChange(view);
  else { const y = view.scrollTop; p.render(view); view.scrollTop = y; }
  if (!$('#notifs').hidden) renderNotifs();
}

// ---------- Menu lateral no celular
const openSide = () => { $('#app').classList.add('side-open'); $('#side').querySelector('.item.on, .item')?.focus(); };
const closeSide = () => $('#app').classList.remove('side-open');

// ---------- Notificações
function renderNotifs() {
  const list = store.notifs();
  const S = store.st();
  $('#notifs').innerHTML = `<header class="d-head"><h2>Notificações</h2>
      <button class="btn ghost sm" data-act="notif-readall"${list.some(n => !S.read[n.id]) ? '' : ' disabled'}>Marcar como lidas</button>
      <button class="icon-btn sm" data-act="notif-close" aria-label="Fechar notificações">${ic('x')}</button></header>
    <div class="d-body">${list.length ? list.map(n => `<div class="nt k-${n.kind}${S.read[n.id] ? '' : ' unread'}" data-act="notif-open" data-id="${esc(n.id)}" role="button" tabindex="0">
        <span class="nt-ic">${ic(n.icon)}</span>
        <div class="nt-main">${n.title ? `<small>${esc(n.title)}</small>` : ''}<b>${esc(n.text)}</b><span>${esc(n.sub || '')}${n.ts ? ` · ${esc(relTime(n.ts))}` : ''}</span></div>
        <button class="icon-btn sm" data-act="notif-hide" data-id="${esc(n.id)}" aria-label="Dispensar">${ic('x')}</button></div>`).join('')
      : ui.empty('sino', 'Tudo em dia', 'Você não tem notificações no momento.')}</div>
    <footer class="d-foot"><a href="#perfil" data-act="notif-prefs">${ic('ajustes')} Preferências de notificação</a></footer>`;
}
function toggleNotifs(open) {
  const d = $('#notifs');
  const show = open ?? d.hidden;
  if (show) { renderNotifs(); d.hidden = false; requestAnimationFrame(() => d.classList.add('open')); $('#scrim').classList.add('on'); }
  else { d.classList.remove('open'); $('#scrim').classList.remove('on'); setTimeout(() => { d.hidden = true; }, 180); }
}

// ---------- Pesquisa global (paleta de comandos)
let sIdx = 0, sItems = [];
function openSearch(q = '') {
  const pop = $('#search-pop');
  pop.hidden = false;
  pop.innerHTML = `<div class="sp-box" role="dialog" aria-label="Pesquisa global">
    <div class="sp-in">${ic('busca')}<input id="gsearch" type="search" placeholder="Pesquisar tarefas, agenda, notas, metas, páginas…" autocomplete="off" value="${esc(q)}"><kbd>Esc</kbd></div>
    <div class="sp-res" id="sres"></div></div>`;
  const inp = $('#gsearch');
  inp.focus(); inp.setSelectionRange(q.length, q.length);
  inp.addEventListener('input', () => { sIdx = 0; renderResults(inp.value); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sIdx = Math.min(sItems.length - 1, sIdx + 1); hl(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sIdx = Math.max(0, sIdx - 1); hl(); }
    else if (e.key === 'Enter') { e.preventDefault(); sItems[sIdx] && runResult(sItems[sIdx]); }
  });
  renderResults(q);
}
const closeSearch = () => { const p = $('#search-pop'); p.hidden = true; p.innerHTML = ''; };
function renderResults(q) {
  const S = store.st(), n = norm(q.trim());
  const hit = (...s) => !n || s.some(x => norm(x).includes(n));
  const groups = [];
  const add = (title, items) => items.length && groups.push({ title, items });
  const actions = [
    { icon: 'saida', t: 'Registrar gasto', s: 'Ação', run: () => editTx(null, { type: 'saida' }) },
    { icon: 'entrada', t: 'Registrar recebimento', s: 'Ação', run: () => editTx(null, { type: 'entrada' }) },
    { icon: 'mais', t: 'Nova tarefa', s: 'Ação', run: () => ui.editTask() },
    { icon: 'agenda', t: 'Novo compromisso', s: 'Ação', run: () => ui.editEvent() },
    { icon: 'notas', t: 'Nova nota', s: 'Ação', run: () => ui.editNote() },
    { icon: 'foco', t: 'Iniciar sessão de foco', s: 'Ação', run: () => go('foco') },
  ];
  if (n) actions.unshift({ icon: 'assessor', t: `Perguntar ao assessor: “${q.trim()}”`, s: 'Assessor', run: () => { assessor.ask(q.trim()); go('assessor'); } });
  add('Ações', actions.filter(a => !n || a.s === 'Assessor' || hit(a.t)).slice(0, n ? 3 : 5));
  add('Páginas', Object.entries(PAGES).filter(([, p]) => hit(p.title, p.keys || '')).map(([id, p]) => ({ icon: ICON[id], t: p.title, s: 'Página', run: () => go(id) })).slice(0, n ? 4 : 10));
  if (n) {
    add('Tarefas', S.tasks.filter(x => hit(x.title, x.notes, x.project)).sort((a, b) => (a.status === 'done') - (b.status === 'done')).slice(0, 6).map(x => ({ icon: 'tarefas', t: x.title, s: `${x.status === 'done' ? 'Concluída' : x.due ? fmtDay(x.due) : 'Sem prazo'} · ${x.project}`, run: () => ui.editTask(x.id) })));
    add('Agenda', S.events.filter(e => hit(e.title, e.place)).slice(0, 5).map(e => ({ icon: 'agenda', t: e.title, s: `${fmtDay(e.date)} às ${e.time}`, run: () => ui.editEvent(e.id) })));
    add('Notas', S.notes.filter(x => hit(x.title, x.body, x.tag)).slice(0, 5).map(x => ({ icon: 'notas', t: x.title, s: x.tag, run: () => ui.editNote(x.id) })));
    add('Finanças', S.tx.filter(x => hit(x.title, x.cat, x.from)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map(x => ({ icon: x.type === 'entrada' ? 'entrada' : 'saida', t: x.title, s: `${x.type === 'entrada' ? '+' : '−'} ${F.brl(x.amount)} · ${fmtDay(x.date)} · ${x.cat}`, run: () => editTx(x.id) })));
    add('Metas', S.goals.filter(g => hit(g.title, g.area)).slice(0, 4).map(g => ({ icon: 'metas', t: g.title, s: `${Math.round(g.current / g.target * 100)}% concluída`, run: () => ui.editGoal(g.id) })));
    add('Conversas', S.chats.filter(c => hit(c.title)).slice(0, 4).map(c => ({ icon: 'conversa', t: c.title, s: relTime(c.updated), run: () => { store.commit(s => { s.activeChat = c.id; }); go('assessor'); } })));
  }
  sItems = groups.flatMap(g => g.items);
  let k = 0;
  $('#sres').innerHTML = groups.length ? groups.map(g => `<div class="sr-g"><p>${esc(g.title)}</p>${g.items.map(i => `<button class="sr" data-i="${k++}">${ic(i.icon)}<span><b>${esc(i.t)}</b><small>${esc(i.s)}</small></span></button>`).join('')}</div>`).join('')
    : `<div class="sr-none">Nada encontrado para “${esc(q)}”.</div>`;
  hl();
}
function hl() { $$('#sres .sr').forEach(b => b.classList.toggle('on', Number(b.dataset.i) === sIdx)); $(`#sres .sr[data-i="${sIdx}"]`)?.scrollIntoView({ block: 'nearest' }); }
function runResult(i) { closeSearch(); i.run(); }

// ---------- Cronômetro de foco (continua rodando em qualquer página)
export function timerLeft() {
  const t = store.st().timer;
  return t.running ? Math.max(0, Math.round((t.endsAt - Date.now()) / 1000)) : t.left;
}
function updateTimerChip() {
  const t = store.st().timer, chip = $('#timer-chip');
  if (!t.running) { chip.hidden = true; return; }
  const s = timerLeft();
  chip.hidden = false;
  chip.innerHTML = `${ic(t.mode === 'foco' ? 'foco' : 'relogio')}<span>${pad(Math.floor(s / 60))}:${pad(s % 60)}</span>`;
  chip.title = t.mode === 'foco' ? 'Sessão de foco em andamento' : 'Pausa em andamento';
}
function tick() {
  const S = store.st(), t = S.timer;
  if (t.running && Date.now() >= t.endsAt) {
    const wasFocus = t.mode === 'foco';
    const min = S.profile.focusMin;
    store.commit(s => { s.timer = { ...t, running: false, endsAt: null, mode: wasFocus ? 'pausa' : 'foco', left: (wasFocus ? s.profile.breakMin : s.profile.focusMin) * 60 }; });
    if (wasFocus) { store.addFocus(min, t.taskId); ui.toast(`Sessão de ${min} min concluída. Hora de uma pausa.`); }
    else ui.toast('Pausa encerrada. Pronto para mais uma sessão?');
  }
  updateTimerChip();
  if (current === 'foco' && foco.tick) foco.tick(view);
}

// ---------- Ações compartilhadas (cliques com data-act)
const ACTIONS = {
  'side-open': openSide,
  'side-close': closeSide,
  'side-toggle': () => store.commit(s => { s.profile.compact = !s.profile.compact; }),
  'notif-toggle': () => toggleNotifs(),
  'notif-close': () => toggleNotifs(false),
  'notif-prefs': () => { toggleNotifs(false); go('perfil'); },
  'notif-readall': () => store.commit(s => { for (const n of store.notifs()) s.read[n.id] = true; }),
  'notif-open': el => { const n = store.notifs().find(x => x.id === el.dataset.id); if (!n) return; store.commit(s => { s.read[n.id] = true; }); toggleNotifs(false); if (n.route) go(n.route); if (n.ref) setTimeout(() => openRef(n.ref), 220); },
  'notif-hide': el => store.commit(s => { s.hidden[el.dataset.id] = true; s.read[el.dataset.id] = true; }),
  'search': () => openSearch(),
  'go': el => go(el.dataset.to),
  'task-toggle': el => { const done = store.toggleTask(el.dataset.id); if (done) ui.toast('Tarefa concluída', { action: 'Desfazer', onAction: () => store.toggleTask(el.dataset.id) }); },
  'task-edit': el => ui.editTask(el.dataset.id),
  'task-new': el => ui.editTask(null, el.dataset.preset ? JSON.parse(el.dataset.preset) : {}),
  'task-del': el => ui.delWithUndo('task', el.dataset.id),
  'event-edit': el => ui.editEvent(el.dataset.id),
  'event-new': el => ui.editEvent(null, el.dataset.date ? { date: el.dataset.date } : {}),
  'note-edit': el => ui.editNote(el.dataset.id),
  'note-new': () => ui.editNote(),
  'goal-edit': el => ui.editGoal(el.dataset.id),
  'goal-new': () => ui.editGoal(),
  'open-ref': el => openRef([el.dataset.kind, el.dataset.id]),
  'cloud-in': () => supa.loginModal(),
  'cloud-out': () => supa.signOut().then(() => ui.toast('Você saiu. Os dados continuam neste aparelho.')),
  'cloud-sync': () => supa.syncNow(),
};
export function openRef([k, id]) {
  if (!store.find(k, id)) { ui.toast('Este item não existe mais'); return; }
  ({ task: ui.editTask, event: ui.editEvent, note: ui.editNote, goal: ui.editGoal, tx: editTx, bill: editBill, acct: editAcct, card: editCard })[k](id);
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) {
    if (e.target.closest('#search-pop') && !e.target.closest('.sp-box')) closeSearch();
    const r = e.target.closest('#sres .sr'); if (r) runResult(sItems[Number(r.dataset.i)]);
    return;
  }
  const act = el.dataset.act;
  const page = PAGES[current];
  if (el.closest('#view') && page && page.onClick && page.onClick(act, el, e) !== undefined) { e.stopPropagation(); return; }
  if (ACTIONS[act]) { e.preventDefault(); e.stopPropagation(); ACTIONS[act](el, e); }
});
$('#search-pop').addEventListener('click', e => { if (e.target.id === 'search-pop') closeSearch(); });
$('#scrim').addEventListener('click', () => { closeSide(); toggleNotifs(false); });
document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#search-pop').hidden ? openSearch() : closeSearch(); return; }
  if (e.key === 'Escape') {
    if (!$('#search-pop').hidden) return closeSearch();
    if (ui.closeTopModal()) return;
    if (!$('#notifs').hidden) return toggleNotifs(false);
    closeSide(); return;
  }
  if (!typing && e.key === '/') { e.preventDefault(); openSearch(); return; }
  if (e.key === 'Enter' && document.activeElement?.matches('[role="button"][data-act]')) document.activeElement.click();
});
$('#top-search').addEventListener('click', () => openSearch());
$('#top-search').addEventListener('keydown', e => { if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); openSearch(e.key); } });

// ---------- Início
store.load();
window.addEventListener('hashchange', route);
store.subscribe(rerender);
renderShell();
route();
setInterval(tick, 1000);
setInterval(updateBadges, 60000);
getSample().then(() => { if (current === 'assessor' || current === 'perfil') rerender(); });
// Dentro do claude.ai: nuvem do artifact. Fora dele (GitHub Pages, localhost): conta no Supabase.
if (window.claude && typeof window.claude.use === 'function') startSync(() => { if (syncState.status === 'error') ui.toast('Não foi possível sincronizar agora. Os dados seguem salvos neste aparelho.'); });
else supa.start(() => { if (current === 'perfil') rerender(); });
export { aiState };
