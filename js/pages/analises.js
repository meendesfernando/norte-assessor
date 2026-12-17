// Análises: indicadores de produtividade por período, projeto e prioridade.
import * as store from '../store.js';
import { esc, today, addDays, isoOf, diffDays, fmtMin, plural, WDS, parseISO, MOS } from '../util.js';
import { ic } from '../icons.js';
import * as ui from '../ui.js';

let range = 7;

export default {
  title: 'Análises', short: 'Análises', keys: 'produtividade indicadores relatorios graficos',
  render(view) {
    const S = store.st(), t = today(), s = store.stats(range);
    const from = addDays(t, -(range - 1));
    const done = S.tasks.filter(x => x.status === 'done' && x.done && isoOf(x.done) >= from);
    const created = S.tasks.filter(x => x.created && isoOf(x.created) >= from).length;
    const focusMin = s.series.reduce((a, d) => a + d.focus, 0);
    const sessions = S.focus.filter(f => f.date >= from).length;
    const evMin = S.events.filter(e => e.date >= from && e.date <= t).reduce((a, e) => a + e.dur, 0);
    const delta = s.inDays - s.prevDays;
    const byProj = store.PROJECTS.concat([...new Set(done.map(x => x.project))].filter(p => !store.PROJECTS.includes(p)))
      .map(p => ({ l: p, v: done.filter(x => x.project === p).length })).filter(x => x.v || store.PROJECTS.includes(x.l));
    const byPrio = Object.entries(store.PRIO).map(([k, l]) => ({ l, v: done.filter(x => x.priority === k).length }));
    const every = range > 14 ? 5 : range > 7 ? 2 : 1;
    const lab = d => range === 7 ? WDS[parseISO(d).getDay()] : `${parseISO(d).getDate()}/${MOS[parseISO(d).getMonth()]}`;
    const series = s.series.map(d => ({ v: d.done, f: d.focus, l: lab(d.date), title: d.date, date: d.date }));
    const best = [...s.series].sort((a, b) => b.done - a.done)[0];
    const wd = [0, 1, 2, 3, 4, 5, 6].map(k => ({ k, v: done.filter(x => new Date(x.done).getDay() === k).length }));
    const bestWd = wd.sort((a, b) => b.v - a.v)[0];
    const topProj = [...byProj].sort((a, b) => b.v - a.v)[0];
    const overdue = s.overdue.length;
    const reading = [
      s.inDays ? `Você concluiu ${plural(s.inDays, 'tarefa', 'tarefas')} no período, ${delta === 0 ? 'o mesmo que no período anterior' : `${Math.abs(delta)} ${delta > 0 ? 'a mais' : 'a menos'} que no período anterior`}.` : 'Nenhuma tarefa foi concluída no período.',
      topProj && topProj.v ? `O projeto com mais entregas foi ${topProj.l}, com ${plural(topProj.v, 'tarefa', 'tarefas')}.` : '',
      bestWd && bestWd.v ? `Seu dia mais produtivo costuma ser ${['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][bestWd.k]}.` : '',
      `${s.rate}% das tarefas com prazo dos últimos 30 dias foram entregues em dia.`,
      overdue ? `${plural(overdue, 'tarefa está atrasada', 'tarefas estão atrasadas')}; vale replanejar ${overdue === 1 ? 'o prazo dela' : 'esses prazos'}.` : 'Nenhuma tarefa está atrasada.',
    ].filter(Boolean);
    view.innerHTML = `<div>
      <header class="ph"><div><h1>Análises</h1><p>Como você usou seu tempo nos últimos ${range} dias</p></div>
        <div class="acts"><div class="seg" role="group" aria-label="Período">${[7, 14, 30].map(n => `<button class="${n === range ? 'on' : ''}" data-act="range" data-n="${n}" aria-pressed="${n === range}">${n} dias</button>`).join('')}</div></div></header>
      <section class="kpis">
        <div class="kpi"><small>${ic('check')}Concluídas</small><b>${s.inDays}</b><span class="${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}">${delta > 0 ? '+' : ''}${delta} em relação ao período anterior</span></div>
        <div class="kpi"><small>${ic('bandeira')}Entregas no prazo</small><b>${s.rate}%</b><span>Últimos 30 dias</span></div>
        <div class="kpi"><small>${ic('foco')}Tempo de foco</small><b>${esc(fmtMin(focusMin))}</b><span>${plural(sessions, 'sessão', 'sessões')}</span></div>
        <div class="kpi"><small>${ic('agenda')}Em compromissos</small><b>${esc(fmtMin(evMin))}</b><span>${created ? plural(created, 'tarefa criada', 'tarefas criadas') : 'Período'}</span></div>
      </section>
      <section class="dash">
        <div class="card s8">
          <div class="c-head"><h2>Tarefas concluídas por dia</h2><span class="sp"></span><span class="muted" style="font-size:14px">${best && best.done ? `Pico: ${best.done} em ${esc(lab(best.date))}` : ''}</span></div>
          ${ui.vbars(series, { key: 'v', every, hi: d => d.date === t })}
        </div>
        <div class="card s4">
          <div class="c-head"><h2>Leitura do período</h2></div>
          <ul class="reading">${reading.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
          <button class="btn sm" data-act="analise-ask" style="margin-top:12px">${ic('assessor')}Pedir plano ao assessor</button>
        </div>
        <div class="card s6"><div class="c-head"><h2>Por projeto</h2></div>${ui.hbars(byProj)}</div>
        <div class="card s6"><div class="c-head"><h2>Por prioridade</h2></div>${ui.hbars(byPrio)}</div>
        <div class="card s12">
          <div class="c-head"><h2>Minutos de foco por dia</h2><span class="sp"></span><span class="muted" style="font-size:14px">Meta diária: ${esc(fmtMin(S.profile.focusGoal))}</span></div>
          ${ui.vbars(series, { key: 'f', every, fmt: v => v, hi: d => d.f >= S.profile.focusGoal })}
        </div>
      </section></div>`;
  },
  onClick(act, el) {
    if (act === 'range') { range = Number(el.dataset.n); this.render(document.getElementById('view')); return true; }
    if (act === 'analise-ask') { import('./assessor.js').then(m => { m.default.ask('O que devo priorizar?'); location.hash = 'assessor'; }); return true; }
  },
};
