// Foco: cronômetro de sessões com pausa, tarefa vinculada e meta diária.
import * as store from '../store.js';
import { esc, pad, today, fmtMin, fmtTime, plural, clamp } from '../util.js';
import { ic } from '../icons.js';
import * as ui from '../ui.js';

const R = 140, C = 2 * Math.PI * R;
const left = () => { const t = store.st().timer; return t.running ? Math.max(0, Math.round((t.endsAt - Date.now()) / 1000)) : t.left; };
const total = () => { const S = store.st(); return (S.timer.mode === 'foco' ? S.profile.focusMin : S.profile.breakMin) * 60; };

function setTimer(patch) { store.commit(s => { s.timer = { ...s.timer, ...patch }; }); }

export default {
  title: 'Foco', short: 'Foco', keys: 'cronometro pomodoro concentracao sessao',
  render(view) {
    const S = store.st(), t = S.timer, d = today();
    const todays = S.focus.filter(f => f.date === d).sort((a, b) => b.ts - a.ts);
    const mins = todays.reduce((a, f) => a + f.min, 0);
    const goalPct = clamp(Math.round(mins / S.profile.focusGoal * 100), 0, 100);
    const open = S.tasks.filter(x => x.status !== 'done').sort(store.byPriority);
    view.innerHTML = `<div>
      <header class="ph"><div><h1>Foco</h1><p>Sessões de ${S.profile.focusMin} min com pausas de ${S.profile.breakMin} min</p></div>
        <div class="acts"><a class="btn" href="#perfil">${ic('ajustes')}Ajustar tempos</a></div></header>
      <section class="focus">
        <div class="card timer">
          <div class="seg" role="group" aria-label="Modo">
            <button class="${t.mode === 'foco' ? 'on' : ''}" data-act="mode" data-m="foco" aria-pressed="${t.mode === 'foco'}">Foco</button>
            <button class="${t.mode === 'pausa' ? 'on' : ''}" data-act="mode" data-m="pausa" aria-pressed="${t.mode === 'pausa'}">Pausa</button></div>
          <div class="tring"><svg viewBox="0 0 300 300" aria-hidden="true"><circle class="tr-bg" cx="150" cy="150" r="${R}"/><circle class="tr-fg" id="tr-fg" cx="150" cy="150" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg>
            <div class="tr-t"><b id="tr-time" aria-live="off">00:00</b><small id="tr-sub">${t.mode === 'foco' ? 'Sessão de foco' : 'Pausa'}</small></div></div>
          <div class="tctl">
            <button class="icon-btn" data-act="t-reset" aria-label="Reiniciar" title="Reiniciar">${ic('reiniciar')}</button>
            <button class="main-b" data-act="t-play" aria-label="${t.running ? 'Pausar' : 'Iniciar'}">${ic(t.running ? 'pausa' : 'play')}</button>
            <button class="icon-btn" data-act="t-skip" aria-label="Pular para ${t.mode === 'foco' ? 'a pausa' : 'o foco'}" title="Pular">${ic('pular')}</button></div>
          <label class="fld focus-task"><span style="font-size:14px;font-weight:600">Trabalhando em</span>
            <select id="f-task" aria-label="Tarefa da sessão"><option value="">Sem tarefa vinculada</option>${open.map(x => `<option value="${x.id}"${x.id === t.taskId ? ' selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label>
        </div>
        <div style="display:grid;gap:18px;align-content:start">
          <div class="card"><div class="c-head"><h2>Meta de hoje</h2><span class="sp"></span><span class="muted" style="font-size:14px">${esc(fmtMin(mins))} de ${esc(fmtMin(S.profile.focusGoal))}</span></div>
            <div class="bar" style="height:10px"><i style="width:${goalPct}%"></i></div>
            <p class="muted" style="font-size:14px;margin-top:10px">${goalPct >= 100 ? 'Meta do dia alcançada.' : `Faltam ${esc(fmtMin(Math.max(0, S.profile.focusGoal - mins)))}, cerca de ${plural(Math.ceil(Math.max(0, S.profile.focusGoal - mins) / S.profile.focusMin), 'sessão', 'sessões')}.`}</p></div>
          <div class="card"><div class="c-head"><h2>Sessões de hoje</h2><span class="sp"></span><button class="btn sm" data-act="f-log">${ic('mais')}Registrar</button></div>
            <div class="list">${todays.map(f => { const x = f.task && store.find('task', f.task); return `<div class="li" style="cursor:default"><span class="a-ic" style="display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:var(--accs);color:var(--acc)">${ic('foco')}</span><div class="li-main"><div class="li-title">${esc(fmtMin(f.min))}</div><div class="li-meta">${x ? esc(x.title) : 'Sem tarefa vinculada'}</div></div><time class="muted" style="font-size:13px">${esc(fmtTime(f.ts))}</time></div>`; }).join('') || ui.empty('foco', 'Nenhuma sessão hoje', 'Inicie o cronômetro para registrar seu tempo de foco.')}</div></div>
        </div>
      </section></div>`;
    view.querySelector('#f-task').addEventListener('change', e => setTimer({ taskId: e.target.value || null }));
    this.tick(view);
  },
  tick(view) {
    const el = view.querySelector('#tr-time'); if (!el) return;
    const s = left(), tot = total();
    el.textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
    view.querySelector('#tr-fg').style.strokeDashoffset = String(C * (1 - clamp(s / tot, 0, 1)));
  },
  onChange(view) { if (document.activeElement?.id !== 'f-task') this.render(view); },
  onClick(act, el) {
    const S = store.st(), t = S.timer;
    if (act === 't-play') {
      if (t.running) setTimer({ running: false, left: left(), endsAt: null });
      else { const l = left() || total(); setTimer({ running: true, endsAt: Date.now() + l * 1000, left: l }); }
      return true;
    }
    if (act === 't-reset') { setTimer({ running: false, endsAt: null, left: total() }); return true; }
    if (act === 'mode' || act === 't-skip') {
      const m = act === 'mode' ? el.dataset.m : (t.mode === 'foco' ? 'pausa' : 'foco');
      store.commit(s => { s.timer = { ...s.timer, mode: m, running: false, endsAt: null, left: (m === 'foco' ? s.profile.focusMin : s.profile.breakMin) * 60 }; });
      return true;
    }
    if (act === 'f-log') {
      ui.formModal({
        title: 'Registrar sessão de foco', submit: 'Registrar',
        fields: [{ id: 'min', label: 'Minutos', type: 'number', value: S.profile.focusMin, half: true },
          { id: 'task', label: 'Tarefa', type: 'select', half: true, value: t.taskId || '', options: [['', 'Sem tarefa'], ...S.tasks.filter(x => x.status !== 'done').map(x => [x.id, x.title])] }],
        onSubmit: v => { const m = Math.round(Number(v.min)); if (!(m > 0 && m <= 480)) { ui.toast('Informe entre 1 e 480 minutos.'); return false; } store.addFocus(m, v.task || null); ui.toast('Sessão registrada.'); },
      });
      return true;
    }
  },
};
