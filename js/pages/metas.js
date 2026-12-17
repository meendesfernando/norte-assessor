// Metas: objetivos com progresso, avanço por toque e prazo.
import * as store from '../store.js';
import { esc, today, diffDays, fmtDay, plural, clamp } from '../util.js';
import { ic } from '../icons.js';
import * as ui from '../ui.js';

let area = '';

export default {
  title: 'Metas', short: 'Metas', keys: 'objetivos acompanhamento progresso',
  render(view) {
    const S = store.st(), t = today();
    const all = S.goals;
    const list = area ? all.filter(g => g.area === area) : all;
    const pct = g => clamp(Math.round(g.current / g.target * 100), 0, 100);
    const avg = all.length ? Math.round(all.reduce((a, g) => a + pct(g), 0) / all.length) : 0;
    const done = all.filter(g => g.current >= g.target).length;
    const soon = all.filter(g => g.due && g.current < g.target && diffDays(g.due, t) >= 0 && diffDays(g.due, t) <= 14);
    const areas = [...new Set(all.map(g => g.area))];
    view.innerHTML = `<div>
      <header class="ph"><div><h1>Metas</h1><p>${plural(all.length, 'meta acompanhada', 'metas acompanhadas')}</p></div>
        <div class="acts"><button class="btn pri" data-act="goal-new">${ic('mais')}Nova meta</button></div></header>
      <section class="card big-sum">
        <div class="ring" style="--p:${avg}"><b>${avg}%</b></div>
        <div><h2 style="font-size:22px">Progresso médio das metas</h2>
          <p class="muted" style="margin-top:6px">${done ? `${plural(done, 'meta alcançada', 'metas alcançadas')}. ` : ''}${soon.length ? `${plural(soon.length, 'meta vence', 'metas vencem')} nas próximas duas semanas: ${esc(soon.map(g => g.title).join(', '))}.` : 'Nenhuma meta vence nas próximas duas semanas.'}</p></div>
      </section>
      ${areas.length > 1 ? `<div class="toolbar"><div class="scroll"><div class="filters">${['', ...areas].map(a => `<button class="fchip${a === area ? ' on' : ''}" data-act="area" data-v="${esc(a)}">${esc(a || 'Todas')}</button>`).join('')}</div></div></div>` : ''}
      ${list.length ? `<div class="goals">${list.map(g => {
        const p = pct(g), n = g.due ? diffDays(g.due, t) : null;
        return `<article class="card goal${p >= 100 ? ' ok' : ''}">
          <div class="goal-top"><h3>${esc(g.title)}</h3><button class="icon-btn sm" data-act="goal-edit" data-id="${g.id}" aria-label="Editar ${esc(g.title)}">${ic('editar')}</button></div>
          <div class="pct">${p}%<small>${esc(ui.goalText(g))}</small></div>
          ${ui.goalBar(g)}
          <div class="goal-row"><span class="tag">${esc(g.area)}</span><span>${p >= 100 ? 'Alcançada' : n === null ? 'Sem prazo' : n < 0 ? `<span style="color:var(--bad)">Prazo passou (${esc(fmtDay(g.due))})</span>` : n === 0 ? 'Vence hoje' : `Faltam ${plural(n, 'dia', 'dias')}`}</span>
            <div class="stepper"><button data-act="bump" data-id="${g.id}" data-d="-1" aria-label="Diminuir">−</button><button data-act="bump" data-id="${g.id}" data-d="1" aria-label="Avançar">+</button></div></div>
        </article>`;
      }).join('')}</div>` : `<div class="card">${ui.empty('metas', 'Nenhuma meta ainda', 'Defina um objetivo com valor-alvo para acompanhar o progresso.', `<button class="btn pri" data-act="goal-new">${ic('mais')}Nova meta</button>`)}</div>`}
    </div>`;
  },
  onClick(act, el) {
    if (act === 'bump') { if (store.bumpGoal(el.dataset.id, Number(el.dataset.d))) ui.toast('Meta alcançada. Parabéns!'); return true; }
    if (act === 'area') { area = el.dataset.v; this.render(document.getElementById('view')); return true; }
  },
};
