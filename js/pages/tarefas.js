// Tarefas: lista agrupada por prazo ou quadro por situação, com filtros, busca e ordenação.
import * as store from '../store.js';
import { esc, today, addDays, norm, fmtDay, diffDays } from '../util.js';
import { ic } from '../icons.js';
import * as ui from '../ui.js';

const F = { filter: 'abertas', q: '', project: '', sort: 'prazo', mode: 'lista' };
const FILTERS = [['abertas', 'Abertas'], ['hoje', 'Hoje'], ['proximas', 'Próximas'], ['atrasadas', 'Atrasadas'], ['concluidas', 'Concluídas']];

function pick(f) {
  const t = today(), S = store.st();
  let arr = S.tasks;
  if (f === 'abertas') arr = arr.filter(x => x.status !== 'done');
  if (f === 'hoje') arr = arr.filter(x => x.status !== 'done' && x.due === t);
  if (f === 'proximas') arr = arr.filter(x => x.status !== 'done' && x.due && x.due > t && x.due <= addDays(t, 7));
  if (f === 'atrasadas') arr = arr.filter(x => x.status !== 'done' && x.due && x.due < t);
  if (f === 'concluidas') arr = arr.filter(x => x.status === 'done');
  return arr;
}
function filtered() {
  let arr = pick(F.filter);
  if (F.project) arr = arr.filter(x => x.project === F.project);
  if (F.q) { const q = norm(F.q); arr = arr.filter(x => norm(x.title + ' ' + x.notes + ' ' + x.project).includes(q)); }
  if (F.filter === 'concluidas') return [...arr].sort((a, b) => b.done - a.done);
  return [...arr].sort(F.sort === 'prioridade' ? store.byPriority : F.sort === 'recentes' ? (a, b) => b.created - a.created : store.byUrgency);
}
function groups(arr) {
  if (F.filter === 'concluidas') {
    const m = new Map();
    for (const x of arr) { const k = fmtDay(iso(x.done)); (m.get(k) || m.set(k, []).get(k)).push(x); }
    return [...m].map(([title, items]) => ({ title: `Concluídas ${title.toLowerCase() === 'hoje' || title.toLowerCase() === 'ontem' ? title.toLowerCase() : 'em ' + title}`, items }));
  }
  if (F.sort !== 'prazo') return [{ title: '', items: arr }];
  const t = today(), G = [['Atrasadas', []], ['Hoje', []], ['Amanhã', []], ['Próximos 7 dias', []], ['Mais adiante', []], ['Sem prazo', []]];
  for (const x of arr) {
    const n = x.due ? diffDays(x.due, t) : null;
    const i = n === null ? 5 : n < 0 ? 0 : n === 0 ? 1 : n === 1 ? 2 : n <= 7 ? 3 : 4;
    G[i][1].push(x);
  }
  return G.filter(g => g[1].length).map(([title, items], i) => ({ title, items, bad: title === 'Atrasadas' }));
}
const iso = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function listHTML(arr) {
  if (!arr.length) return `<div class="card">${ui.empty('tarefas', F.q || F.project ? 'Nenhuma tarefa encontrada' : 'Nada por aqui', F.q || F.project ? 'Ajuste a busca ou os filtros.' : 'Crie uma tarefa ou peça ao assessor.', '<button class="btn pri" data-act="task-new">' + ic('mais') + 'Nova tarefa</button>')}</div>`;
  return `<div class="card">${groups(arr).map(g => `${g.title ? `<div class="grp-h${g.bad ? ' bad' : ''}">${esc(g.title)} <b>${g.items.length}</b></div>` : ''}<div class="list">${g.items.map(x => ui.taskRow(x)).join('')}</div>`).join('')}</div>`;
}
function boardHTML(arr) {
  const cols = Object.entries(store.STATUS);
  let items = arr;
  if (F.filter !== 'concluidas' && F.filter !== 'abertas') items = arr;
  else if (F.filter === 'abertas') items = [...arr, ...store.st().tasks.filter(x => x.status === 'done' && Date.now() - x.done < 864e5 * 2 && (!F.project || x.project === F.project))];
  return `<div class="board">${cols.map(([k, label], ci) => {
    const list = items.filter(x => x.status === k);
    return `<section class="col"><h3>${label}<b>${list.length}</b></h3>${list.map(x => `<article class="kc" data-act="task-edit" data-id="${x.id}">
      <div class="li-title">${esc(x.title)}</div>
      <div class="li-meta">${ui.dueLabel(x.due, x.status === 'done')}<span class="tag">${esc(x.project)}</span>${ui.prio(x.priority)}</div>
      <div class="kc-mv">${ci > 0 ? `<button class="icon-btn sm" data-act="mv" data-id="${x.id}" data-to="${cols[ci - 1][0]}" aria-label="Mover para ${cols[ci - 1][1]}">${ic('esq')}</button>` : ''}${ci < 2 ? `<button class="icon-btn sm" data-act="mv" data-id="${x.id}" data-to="${cols[ci + 1][0]}" aria-label="Mover para ${cols[ci + 1][1]}">${ic('dir')}</button>` : ''}</div>
    </article>`).join('') || '<p class="muted" style="font-size:14px;padding:6px 4px">Vazio</p>'}
    ${k === 'todo' ? `<button class="btn ghost sm" data-act="task-new">${ic('mais')}Adicionar</button>` : ''}</section>`;
  }).join('')}</div>`;
}

function body() {
  const arr = filtered();
  return F.mode === 'quadro' ? boardHTML(arr) : listHTML(arr);
}

export default {
  title: 'Tarefas', short: 'Tarefas', keys: 'execucao lista pendencias quadro kanban',
  render(view) {
    const S = store.st();
    const projects = [...new Set([...store.PROJECTS, ...S.tasks.map(x => x.project)])];
    const counts = Object.fromEntries(FILTERS.map(([k]) => [k, pick(k).length]));
    view.innerHTML = `<div>
      <header class="ph"><div><h1>Tarefas</h1><p>${counts.abertas} abertas · ${counts.atrasadas ? `<span style="color:var(--bad);font-weight:600">${counts.atrasadas} atrasadas</span>` : 'nenhuma atrasada'}</p></div>
        <div class="acts"><div class="seg" role="group" aria-label="Visualização"><button data-act="mode" data-v="lista" class="${F.mode === 'lista' ? 'on' : ''}">${ic('lista')}Lista</button><button data-act="mode" data-v="quadro" class="${F.mode === 'quadro' ? 'on' : ''}">${ic('quadro')}Quadro</button></div>
        <button class="btn pri" data-act="task-new">${ic('mais')}Nova tarefa</button></div></header>
      <div class="toolbar">
        <div class="scroll" style="max-width:100%"><div class="seg" role="group" aria-label="Filtro">${FILTERS.map(([k, l]) => `<button data-act="filter" data-v="${k}" class="${F.filter === k ? 'on' : ''}">${l} <b>${counts[k]}</b></button>`).join('')}</div></div>
        <label class="search-in grow">${ic('busca')}<input id="t-q" type="search" placeholder="Buscar tarefas" value="${esc(F.q)}" aria-label="Buscar tarefas"></label>
        <select id="t-proj" aria-label="Projeto" style="width:auto;flex:1 1 150px"><option value="">Todos os projetos</option>${projects.map(p => `<option${p === F.project ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select>
        <select id="t-sort" aria-label="Ordenar" style="width:auto;flex:1 1 150px">${[['prazo', 'Ordenar por prazo'], ['prioridade', 'Por prioridade'], ['recentes', 'Mais recentes']].map(([v, l]) => `<option value="${v}"${v === F.sort ? ' selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <div id="t-body">${body()}</div></div>`;
    const q = view.querySelector('#t-q');
    q.addEventListener('input', () => { F.q = q.value; view.querySelector('#t-body').innerHTML = body(); });
    view.querySelector('#t-proj').addEventListener('change', e => { F.project = e.target.value; view.querySelector('#t-body').innerHTML = body(); });
    view.querySelector('#t-sort').addEventListener('change', e => { F.sort = e.target.value; view.querySelector('#t-body').innerHTML = body(); });
  },
  onChange(view) {
    const a = document.activeElement;
    if (a && a.id === 't-q') { view.querySelector('#t-body').innerHTML = body(); return; }
    const y = view.scrollTop; this.render(view); view.scrollTop = y;
  },
  onClick(act, el) {
    if (act === 'filter') { F.filter = el.dataset.v; this.onChange(document.getElementById('view')); return true; }
    if (act === 'mode') { F.mode = el.dataset.v; this.onChange(document.getElementById('view')); return true; }
    if (act === 'mv') { store.setStatus(el.dataset.id, el.dataset.to); return true; }
  },
};
