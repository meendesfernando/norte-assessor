// Agenda: semana navegável, compromissos do dia e prazos da semana.
import * as store from '../store.js';
import { esc, today, addDays, weekStart, parseISO, WDS, MO, fmtLong, fmtDay, plural, cap, fmtMin } from '../util.js';
import { ic } from '../icons.js';
import * as ui from '../ui.js';

let sel = null, wk = null;

export default {
  title: 'Agenda', short: 'Agenda', keys: 'compromissos calendario reunioes prazos',
  render(view) {
    const S = store.st(), t = today();
    if (!sel) sel = t;
    if (!wk) wk = weekStart(sel);
    const days = Array.from({ length: 7 }, (_, i) => addDays(wk, i));
    const evOn = d => store.sortEvents(S.events.filter(e => e.date === d));
    const dayEvents = evOn(sel);
    const dueTasks = S.tasks.filter(x => x.due && x.due >= wk && x.due <= days[6]).sort(store.byUrgency);
    const selTasks = S.tasks.filter(x => x.due === sel && x.status !== 'done');
    const weekEv = S.events.filter(e => e.date >= wk && e.date <= days[6]);
    const busy = weekEv.reduce((a, e) => a + e.dur, 0);
    const m0 = parseISO(days[0]), m6 = parseISO(days[6]);
    const label = m0.getMonth() === m6.getMonth() ? `${cap(MO[m0.getMonth()])} de ${m0.getFullYear()}` : `${cap(MO[m0.getMonth()]).slice(0, 3)} a ${MO[m6.getMonth()].slice(0, 3)} de ${m6.getFullYear()}`;
    view.innerHTML = `<div>
      <header class="ph"><div><h1>Agenda</h1><p>${esc(label)} · ${plural(weekEv.length, 'compromisso', 'compromissos')} na semana, ${esc(fmtMin(busy))} ocupados</p></div>
        <div class="acts"><button class="icon-btn" data-act="wk" data-n="-7" aria-label="Semana anterior" style="border:1px solid var(--line2)">${ic('esq')}</button>
          <button class="btn" data-act="wk-today">Hoje</button>
          <button class="icon-btn" data-act="wk" data-n="7" aria-label="Próxima semana" style="border:1px solid var(--line2)">${ic('dir')}</button>
          <button class="btn pri" data-act="event-new" data-date="${sel}">${ic('mais')}Novo compromisso</button></div></header>
      <div class="week" role="tablist" aria-label="Dias da semana">${days.map(d => {
        const n = evOn(d).length + S.tasks.filter(x => x.due === d && x.status !== 'done').length;
        return `<button class="wd${d === sel ? ' on' : ''}${d === t ? ' today' : ''}" data-act="day" data-d="${d}" role="tab" aria-selected="${d === sel}" aria-label="${esc(fmtLong(d))}">
          <small>${WDS[parseISO(d).getDay()]}</small><b>${parseISO(d).getDate()}</b><span class="dots">${'<i></i>'.repeat(Math.min(n, 4))}</span></button>`;
      }).join('')}</div>
      <section class="dash">
        <div class="card s7">
          <div class="day-h"><h2>${esc(fmtLong(sel))}</h2><span class="muted" style="font-size:14px">${esc(sel === t ? 'Hoje' : fmtDay(sel))}</span></div>
          ${dayEvents.length ? `<div>${dayEvents.map(e => ui.eventRow(e)).join('')}</div>` : `<div class="free">Dia livre. <button class="lnk" data-act="event-new" data-date="${sel}">Agendar algo</button></div>`}
          ${selTasks.length ? `<div class="grp-h" style="margin-top:8px">Tarefas com prazo neste dia <b>${selTasks.length}</b></div><div class="list">${selTasks.map(x => ui.taskRow(x, { actions: false })).join('')}</div>` : ''}
        </div>
        <div class="card s5">
          <div class="c-head"><h2>Prazos da semana</h2><span class="sp"></span><button class="btn sm" data-act="task-new" data-preset='${esc(JSON.stringify({ due: sel }))}'>${ic('mais')}Tarefa</button></div>
          <div class="list">${dueTasks.map(x => ui.taskRow(x, { compact: true, actions: false })).join('') || ui.empty('bandeira', 'Sem prazos', 'Nenhuma tarefa vence nesta semana.')}</div>
        </div>
        <div class="card s12">
          <div class="c-head"><h2>Ocupação da semana</h2><span class="sp"></span><span class="muted" style="font-size:14px">Minutos em compromissos por dia</span></div>
          ${ui.hbars(days.map(d => ({ l: `${WDS[parseISO(d).getDay()]} ${parseISO(d).getDate()}`, v: evOn(d).reduce((a, e) => a + e.dur, 0) })), { fmt: v => v ? fmtMin(v) : '0' })}
        </div>
      </section></div>`;
  },
  onClick(act, el) {
    if (act === 'day') { sel = el.dataset.d; this.render(document.getElementById('view')); return true; }
    if (act === 'wk') { wk = addDays(wk, Number(el.dataset.n)); sel = wk <= today() && today() <= addDays(wk, 6) ? today() : wk; this.render(document.getElementById('view')); return true; }
    if (act === 'wk-today') { sel = today(); wk = weekStart(sel); this.render(document.getElementById('view')); return true; }
  },
};
