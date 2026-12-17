// Componentes reutilizáveis: modais, formulários, avisos, linhas de lista e gráficos.
import { $, esc, fmtDay, diffDays, today, fmtNum, clamp } from './util.js';
import { ic } from './icons.js';
import * as store from './store.js';

// ---------- Modal
let openModals = [];
export function modal({ title, body, foot = '', wide = false, onMount, onClose }) {
  const root = $('#modal-root');
  const el = document.createElement('div');
  el.className = 'ov';
  el.innerHTML = `<div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header class="m-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Fechar">${ic('x')}</button></header>
    <div class="m-body">${body}</div>${foot ? `<footer class="m-foot">${foot}</footer>` : ''}</div>`;
  const prev = document.activeElement;
  const close = () => {
    if (!el.isConnected) return;
    el.classList.add('out');
    openModals = openModals.filter(m => m !== api);
    setTimeout(() => el.remove(), 160);
    onClose && onClose();
    prev && prev.focus && prev.focus({ preventScroll: true });
  };
  const api = { el, close };
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) close(); });
  root.appendChild(el); openModals.push(api);
  onMount && onMount(el, close);
  const f = el.querySelector('[autofocus], input, textarea, select');
  if (f && matchMedia('(min-width: 700px)').matches) f.focus(); else el.querySelector('.modal').focus?.();
  return api;
}
export const closeTopModal = () => { const m = openModals.at(-1); if (m) { m.close(); return true; } return false; };

// ---------- Formulário genérico
function field(f) {
  const id = `f-${f.id}`;
  const req = f.required ? ' required' : '';
  let input;
  if (f.type === 'select') input = `<select id="${id}" name="${f.id}">${f.options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(f.value ?? '') ? ' selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
  else if (f.type === 'textarea') input = `<textarea id="${id}" name="${f.id}" rows="${f.rows || 4}" placeholder="${esc(f.placeholder || '')}"${req}>${esc(f.value ?? '')}</textarea>`;
  else if (f.type === 'seg') input = `<div class="seg" role="radiogroup">${f.options.map(([v, l]) => `<label><input type="radio" name="${f.id}" value="${esc(v)}"${v === f.value ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
  else input = `<input id="${id}" name="${f.id}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" placeholder="${esc(f.placeholder || '')}"${f.step ? ` step="${f.step}"` : ''}${f.min !== undefined ? ` min="${f.min}"` : ''}${req}${f.autofocus ? ' autofocus' : ''}>`;
  return `<div class="fld${f.half ? ' half' : ''}"><label for="${id}">${esc(f.label)}</label>${input}${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</div>`;
}
export function formModal({ title, fields, submit = 'Salvar', onSubmit, extra = '', del }) {
  const body = `<form class="form" id="mform" novalidate>${fields.map(field).join('')}${extra}</form>`;
  const foot = `${del ? `<button class="btn ghost danger" data-del type="button">${ic('lixo')}<span>${esc(del.label || 'Excluir')}</span></button>` : ''}<span class="sp"></span><button class="btn ghost" data-close type="button">Cancelar</button><button class="btn pri" type="submit" form="mform">${esc(submit)}</button>`;
  return modal({
    title, body, foot,
    onMount(el, close) {
      const form = el.querySelector('form');
      form.addEventListener('submit', e => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(form).entries());
        for (const f of fields) if (f.required && !String(data[f.id] || '').trim()) {
          const inp = form.querySelector(`[name="${f.id}"]`); inp.classList.add('bad'); inp.focus(); return;
        }
        if (onSubmit(data) !== false) close();
      });
      el.querySelector('[data-del]')?.addEventListener('click', () => { close(); del.onClick(); });
    },
  });
}

export function confirmBox({ title, text, ok = 'Confirmar', danger = false }) {
  return new Promise(res => {
    let answered = false;
    const m = modal({
      title, body: `<p class="m-text">${esc(text)}</p>`,
      foot: `<span class="sp"></span><button class="btn ghost" data-close type="button">Cancelar</button><button class="btn ${danger ? 'danger-fill' : 'pri'}" data-ok type="button">${esc(ok)}</button>`,
      onMount(el, close) { el.querySelector('[data-ok]').addEventListener('click', () => { answered = true; res(true); close(); }); },
      onClose() { if (!answered) res(false); },
    });
    return m;
  });
}

// ---------- Avisos
export function toast(text, { action, onAction, ms = 4200 } = {}) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(text)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  box.appendChild(el);
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 200); };
  el.querySelector('button')?.addEventListener('click', () => { onAction && onAction(); kill(); });
  setTimeout(kill, ms);
}

// ---------- Peças de interface
export const empty = (icon, title, text, btn = '') => `<div class="empty">${ic(icon)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${btn}</div>`;
export const prio = p => `<span class="prio p-${p}" title="Prioridade ${store.PRIO[p].toLowerCase()}">${store.PRIO[p]}</span>`;
export function dueLabel(due, done) {
  if (!due) return '';
  const n = diffDays(due, today());
  const cls = done ? '' : n < 0 ? ' late' : n === 0 ? ' now' : '';
  return `<span class="due${cls}">${ic('relogio')}${esc(fmtDay(due))}</span>`;
}
export function taskRow(t, { compact = false, actions = true } = {}) {
  const done = t.status === 'done';
  return `<div class="li task${done ? ' is-done' : ''}" data-act="task-edit" data-id="${t.id}">
    <button class="chk${done ? ' on' : ''}" data-act="task-toggle" data-id="${t.id}" aria-label="${done ? 'Reabrir' : 'Concluir'} ${esc(t.title)}">${ic('check')}</button>
    <div class="li-main"><div class="li-title">${esc(t.title)}</div>
      <div class="li-meta">${t.status === 'doing' ? '<span class="tag doing">Em andamento</span>' : ''}${dueLabel(t.due, done)}<span class="tag">${esc(t.project)}</span>${compact ? '' : prio(t.priority)}</div></div>
    ${actions ? `<button class="icon-btn sm" data-act="task-del" data-id="${t.id}" aria-label="Excluir ${esc(t.title)}">${ic('lixo')}</button>` : ''}
  </div>`;
}
export function eventRow(e, { showDay = false } = {}) {
  return `<div class="li ev k-${e.kind}" data-act="event-edit" data-id="${e.id}">
    <div class="ev-time"><b>${esc(e.time)}</b><span>${e.dur} min</span></div>
    <div class="li-main"><div class="li-title">${esc(e.title)}</div>
      <div class="li-meta">${showDay ? `<span class="due">${ic('agenda')}${esc(fmtDay(e.date))}</span>` : ''}<span class="tag k">${store.KINDS[e.kind]}</span>${e.place ? `<span class="muted">${ic('local')}${esc(e.place)}</span>` : ''}</div></div>
  </div>`;
}
export function goalBar(g) {
  const pct = clamp(Math.round(g.current / g.target * 100), 0, 100);
  return `<div class="bar"><i style="width:${pct}%"></i></div>`;
}
export const goalText = g => `${fmtNum(g.current, g.unit)} de ${fmtNum(g.target, g.unit)}`;

// Barras verticais em HTML
export function vbars(items, { key = 'v', label = 'l', fmt = v => v, every = 1, hi } = {}) {
  const max = Math.max(1, ...items.map(i => i[key]));
  return `<div class="vbars" style="--n:${items.length}">${items.map((i, k) => `<div class="vb${hi && hi(i) ? ' hi' : ''}" title="${esc(i.title || '')}: ${esc(fmt(i[key]))}">
    <span class="vb-v">${i[key] ? esc(fmt(i[key])) : ''}</span><i style="height:${Math.round(i[key] / max * 100)}%"></i><span class="vb-l">${(k % every === 0 || k === items.length - 1) ? esc(i[label]) : ''}</span></div>`).join('')}</div>`;
}
export function hbars(items, { fmt = v => v } = {}) {
  const max = Math.max(1, ...items.map(i => i.v));
  return `<div class="hbars">${items.map(i => `<div class="hb"><span class="hb-l">${esc(i.l)}</span><span class="hb-t"><i style="width:${Math.max(2, Math.round(i.v / max * 100))}%"></i></span><b>${esc(fmt(i.v))}</b></div>`).join('')}</div>`;
}

// ---------- Editores das entidades (usados por qualquer página)
const projOpts = () => [...new Set([...store.PROJECTS, ...store.st().tasks.map(t => t.project)])];
export function editTask(id, preset = {}) {
  const t = id ? store.find('task', id) : null;
  const v = t || { title: '', notes: '', project: 'Pessoal', priority: 'media', due: today(), status: 'todo', ...preset };
  formModal({
    title: t ? 'Editar tarefa' : 'Nova tarefa',
    fields: [
      { id: 'title', label: 'Título', value: v.title, required: true, autofocus: true, placeholder: 'O que precisa ser feito?' },
      { id: 'due', label: 'Prazo', type: 'date', value: v.due || '', half: true },
      { id: 'project', label: 'Projeto', type: 'select', value: v.project, options: projOpts(), half: true },
      { id: 'priority', label: 'Prioridade', type: 'seg', value: v.priority, options: [['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']] },
      { id: 'status', label: 'Situação', type: 'seg', value: v.status, options: Object.entries(store.STATUS) },
      { id: 'notes', label: 'Detalhes', type: 'textarea', value: v.notes, rows: 3, placeholder: 'Anotações, links, próximos passos' },
    ],
    submit: t ? 'Salvar' : 'Criar tarefa',
    del: t && { onClick: () => delWithUndo('task', t.id) },
    onSubmit(d) {
      const data = { title: d.title.trim(), due: d.due || null, project: d.project, priority: d.priority, notes: d.notes };
      if (t) {
        const wasDone = t.status === 'done';
        store.update('task', t.id, { ...data, status: d.status, done: d.status === 'done' ? (wasDone ? t.done : Date.now()) : null });
        toast('Tarefa atualizada');
      } else {
        const n = store.addTask(data);
        if (d.status !== 'todo') store.setStatus(n.id, d.status);
        toast('Tarefa criada');
      }
    },
  });
}
export function editEvent(id, preset = {}) {
  const e = id ? store.find('event', id) : null;
  const v = e || { title: '', date: today(), time: '10:00', dur: 60, place: '', kind: 'compromisso', ...preset };
  formModal({
    title: e ? 'Editar compromisso' : 'Novo compromisso',
    fields: [
      { id: 'title', label: 'Título', value: v.title, required: true, autofocus: true, placeholder: 'Reunião, ligação, entrega…' },
      { id: 'date', label: 'Data', type: 'date', value: v.date, required: true, half: true },
      { id: 'time', label: 'Horário', type: 'time', value: v.time, required: true, half: true },
      { id: 'dur', label: 'Duração (min)', type: 'number', value: v.dur, min: 5, step: 5, half: true },
      { id: 'kind', label: 'Tipo', type: 'select', value: v.kind, options: Object.entries(store.KINDS), half: true },
      { id: 'place', label: 'Local', value: v.place, placeholder: 'Endereço, sala ou link' },
    ],
    submit: e ? 'Salvar' : 'Agendar',
    del: e && { onClick: () => delWithUndo('event', e.id) },
    onSubmit(d) {
      const data = { title: d.title.trim(), date: d.date, time: d.time, dur: Number(d.dur) || 60, kind: d.kind, place: d.place.trim() };
      if (e) { store.update('event', e.id, data); toast('Compromisso atualizado'); }
      else { store.addEvent(data); toast('Compromisso agendado'); }
    },
  });
}
export function editNote(id, preset = {}) {
  const n = id ? store.find('note', id) : null;
  const v = n || { title: '', body: '', tag: 'Geral', pinned: false, ...preset };
  formModal({
    title: n ? 'Editar nota' : 'Nova nota',
    fields: [
      { id: 'title', label: 'Título', value: v.title, required: true, autofocus: !n },
      { id: 'tag', label: 'Etiqueta', value: v.tag, half: true, placeholder: 'Ideias, Reuniões…' },
      { id: 'pinned', label: 'Fixar no topo', type: 'select', value: v.pinned ? '1' : '0', options: [['0', 'Não'], ['1', 'Sim']], half: true },
      { id: 'body', label: 'Conteúdo', type: 'textarea', value: v.body, rows: 9, placeholder: 'Escreva livremente. Linhas iniciadas com “-” viram lista.' },
    ],
    submit: n ? 'Salvar' : 'Criar nota',
    del: n && { onClick: () => delWithUndo('note', n.id) },
    onSubmit(d) {
      const data = { title: d.title.trim(), tag: d.tag.trim() || 'Geral', pinned: d.pinned === '1', body: d.body };
      if (n) { store.update('note', n.id, data); toast('Nota salva'); }
      else { store.addNote(data); toast('Nota criada'); }
    },
  });
}
export function editGoal(id) {
  const g = id ? store.find('goal', id) : null;
  const v = g || { title: '', current: 0, target: 10, unit: '', step: 1, due: '', area: 'Pessoal' };
  formModal({
    title: g ? 'Editar meta' : 'Nova meta',
    fields: [
      { id: 'title', label: 'Meta', value: v.title, required: true, autofocus: !g, placeholder: 'Ex.: Ler 12 livros no ano' },
      { id: 'current', label: 'Valor atual', type: 'number', value: v.current, step: 'any', half: true },
      { id: 'target', label: 'Objetivo', type: 'number', value: v.target, step: 'any', min: 0, half: true, required: true },
      { id: 'unit', label: 'Unidade', value: v.unit, half: true, placeholder: 'livros, h, R$, %' },
      { id: 'step', label: 'Avanço por clique', type: 'number', value: v.step, step: 'any', min: 0, half: true },
      { id: 'due', label: 'Prazo', type: 'date', value: v.due || '', half: true },
      { id: 'area', label: 'Área', type: 'select', value: v.area, options: store.PROJECTS, half: true },
    ],
    submit: g ? 'Salvar' : 'Criar meta',
    del: g && { onClick: () => delWithUndo('goal', g.id) },
    onSubmit(d) {
      const target = Number(d.target);
      if (!(target > 0)) { toast('Informe um objetivo maior que zero'); return false; }
      const data = { title: d.title.trim(), current: Number(d.current) || 0, target, unit: d.unit.trim(), step: Number(d.step) || 1, due: d.due || null, area: d.area };
      if (g) { store.update('goal', g.id, data); toast('Meta atualizada'); }
      else { store.addGoal(data); toast('Meta criada'); }
    },
  });
}
export function delWithUndo(k, id) {
  const undo = store.remove(k, id);
  if (undo) toast(`${{ task: 'Tarefa', event: 'Compromisso', note: 'Nota', goal: 'Meta', tx: 'Lançamento', bill: 'Conta', acct: 'Conta', card: 'Cartão' }[k]} excluída`, { action: 'Desfazer', onAction: undo, ms: 6000 });
}
