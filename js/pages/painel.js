// Painel: visão geral do dia, indicadores, pendências, prazos, produtividade e atalhos.
import * as store from '../store.js';
import { esc, today, fmtLong, fmtDay, fmtMin, relTime, plural, addDays, WDS, parseISO, clamp } from '../util.js';
import { ic } from '../icons.js';
import * as ui from '../ui.js';
import assessor from './assessor.js';
import * as F from '../finance.js';

const TYPE_IC = { financas: 'financas', tarefa: 'tarefas', agenda: 'agenda', nota: 'notas', meta: 'metas', foco: 'foco', assessor: 'assessor', sistema: 'ajustes' };
export const actIcon = t => TYPE_IC[t] || 'historico';
const TOOLS = [
  ['financas', 'Finanças', 'Gastos, recebimentos e cartões'],
  ['assessor', 'Assessor', 'Converse e crie itens por comando'],
  ['tarefas', 'Tarefas', 'Lista e quadro de execução'],
  ['agenda', 'Agenda', 'Compromissos e prazos da semana'],
  ['metas', 'Metas', 'Acompanhe objetivos com progresso'],
  ['notas', 'Notas', 'Ideias, atas e referências'],
  ['foco', 'Foco', 'Sessões cronometradas'],
];

function finCard() {
  const g = F.goalStatus(), m = g.m, up = F.upcoming(10).slice(0, 3);
  const todayOut = F.sumTx(F.txBetween(today(), today())).out;
  return `<div class="card s12 pfin">
    <div class="c-head"><h2>Finanças de ${esc(F.monthLabel(F.thisMonth()).split(' de ')[0].toLowerCase())}</h2><span class="sp"></span><button class="btn sm" data-act="dash-spend">${ic('saida')}Gasto</button><a class="lnk" href="#financas">Abrir</a></div>
    <div class="fstats">
      <div class="pos"><small>Recebido</small><b>${esc(F.brl(m.inc))}</b></div>
      <div><small>Gasto</small><b>${esc(F.brl(m.out))}</b></div>
      <div class="${m.bal < 0 ? 'neg' : ''}"><small>Saldo do mês</small><b>${esc(F.brl(m.bal))}</b></div>
      <div><small>Gasto hoje</small><b>${esc(F.brl(todayOut))}</b></div>
    </div>
    ${g.goal ? `<div class="pf-goal"><span>Meta de economia: <b>${esc(F.brl(Math.max(0, m.proj)))}</b> previstos de ${esc(F.brl(g.goal))}${g.left && m.inc ? ` · pode gastar <b>${esc(F.brl(Math.max(0, g.perDay)))}/dia</b>` : ''}</span><div class="bar ${g.state}"><i style="width:${g.pct}%"></i></div></div>` : ''}
    ${up.length ? `<div class="list">${up.map(u => `<a class="li${u.late ? ' late' : ''}" href="#financas"><span class="f-ic ${u.kind === 'inv' ? 'card' : 'bill'}">${ic(u.kind === 'inv' ? 'cartao' : 'conta')}</span><div class="li-main"><div class="li-title">${esc(u.title)}</div><div class="li-meta"><span class="due${u.late ? ' late' : ''}">${ic('relogio')}${esc(fmtDay(u.date))}</span><span>${esc(u.sub)}</span></div></div><b class="amt">${esc(F.brl(u.value))}</b></a>`).join('')}</div>` : ''}
  </div>`;
}

function greeting(name) {
  const h = new Date().getHours();
  return `${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, ${name.split(' ')[0]}`;
}

export default {
  title: 'Painel', short: 'Painel', keys: 'inicio dashboard visao geral',
  render(view) {
    const S = store.st(), s = store.stats(7), t = today();
    const now = new Date().toTimeString().slice(0, 5);
    const pend = S.tasks.filter(x => x.status !== 'done').sort(store.byUrgency);
    const nextIdx = s.events.findIndex(e => e.time >= now);
    const lede = [
      s.todayTasks.length ? plural(s.todayTasks.length, 'tarefa para hoje', 'tarefas para hoje') : 'nenhuma tarefa com prazo hoje',
      plural(s.events.length, 'compromisso', 'compromissos'),
    ];
    const deadlines = [
      ...pend.filter(x => x.due && x.due <= addDays(t, 14)).map(x => ({ d: x.due, x, k: 'task' })),
      ...S.events.filter(e => e.kind === 'prazo' && e.date >= t).map(e => ({ d: e.date, x: e, k: 'event' })),
    ].sort((a, b) => a.d.localeCompare(b.d)).slice(0, 6);
    const dWeek = s.week - s.prevWeek;
    const focusPct = clamp(Math.round(s.focusToday / S.profile.focusGoal * 100), 0, 100);
    const series = s.series.map(d => ({ v: d.done, f: d.focus, l: WDS[parseISO(d.date).getDay()], title: fmtDay(d.date), date: d.date }));

    view.innerHTML = `<div>
    <section class="hero">
      <div class="hero-l">
        <p class="date">${esc(fmtLong(t))}</p>
        <h1>${esc(greeting(S.profile.name))}</h1>
        <p class="lede">Você tem ${esc(lede.join(' e '))}${s.overdue.length ? `, além de ${plural(s.overdue.length, 'tarefa atrasada', 'tarefas atrasadas')}` : ''}.</p>
        <form class="ask" id="dash-ask-f">${ic('assessor')}
          <input id="dash-ask" placeholder="Peça algo ao assessor…" autocomplete="off" aria-label="Mensagem para o assessor">
          <button class="send" aria-label="Enviar ao assessor">${ic('enviar')}</button></form>
        <div class="chips">${['Como está meu dia?', 'Quanto gastei este mês?', 'Quanto devo nos cartões?', 'O que devo priorizar?'].map(c => `<button class="chip" data-act="dash-chip" data-q="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      </div>
      <div class="hero-r">
        <h2><span>Agenda de hoje</span><a href="#agenda">Abrir</a></h2>
        ${s.events.length ? `<div class="tl">${s.events.map((e, i) => `<button class="tl-i${i === nextIdx ? ' now' : e.time < now ? ' past' : ''}" data-act="event-edit" data-id="${e.id}"><b>${esc(e.time)}</b><i class="dot"></i><span>${esc(e.title)}<small>${e.dur} min${e.place ? ' · ' + esc(e.place) : ''}</small></span></button>`).join('')}</div>`
        : `<p style="opacity:.75">Nenhum compromisso hoje. Bom dia para avançar nas tarefas.</p>`}
        <button class="chip" data-act="event-new" style="justify-self:start">${'+ Novo compromisso'}</button>
      </div>
    </section>
    ${S.demo && S.demoLine ? `<p class="demo">Você está vendo dados de demonstração. Edite à vontade ou comece do zero em Perfil e configurações. <button data-act="hide-demo">Ocultar aviso</button></p>` : ''}
    <section class="kpis">
      <a class="kpi" href="#tarefas"><small>${ic('tarefas')}Pendentes</small><b>${s.pending}</b><span class="${s.overdue.length ? 'down' : ''}">${s.overdue.length ? plural(s.overdue.length, 'atrasada', 'atrasadas') : 'Nenhuma atrasada'}</span></a>
      <a class="kpi" href="#analises"><small>${ic('check')}Concluídas na semana</small><b>${s.week}</b><span class="${dWeek > 0 ? 'up' : dWeek < 0 ? 'down' : ''}">${dWeek > 0 ? '+' : ''}${dWeek} em relação à anterior</span></a>
      <a class="kpi" href="#agenda"><small>${ic('agenda')}Compromissos hoje</small><b>${s.events.length}</b><span>${nextIdx >= 0 ? `Próximo às ${esc(s.events[nextIdx].time)}` : 'Agenda encerrada'}</span></a>
      <a class="kpi" href="#foco"><small>${ic('foco')}Foco hoje</small><b>${esc(fmtMin(s.focusToday))}</b><div class="bar"><i style="width:${focusPct}%"></i></div><span>${focusPct}% da meta de ${esc(fmtMin(S.profile.focusGoal))}</span></a>
    </section>
    <section class="dash">
      ${finCard()}
      <div class="card s7">
        <div class="c-head"><h2>Tarefas pendentes</h2><span class="sp"></span><button class="btn sm" data-act="task-new">${ic('mais')}Nova</button><a class="lnk" href="#tarefas">Ver todas</a></div>
        <div class="list">${pend.slice(0, 6).map(x => ui.taskRow(x, { actions: false })).join('') || ui.empty('check', 'Nada pendente', 'Todas as tarefas estão concluídas.')}</div>
      </div>
      <div class="card s5">
        <div class="c-head"><h2>Prazos e compromissos</h2><span class="sp"></span><a class="lnk" href="#agenda">Agenda</a></div>
        <div class="list">${deadlines.map(({ x, k }) => k === 'task' ? ui.taskRow(x, { compact: true, actions: false }) : ui.eventRow(x, { showDay: true })).join('') || ui.empty('agenda', 'Sem prazos próximos', 'Nada vence nas próximas duas semanas.')}</div>
      </div>
      <div class="card s7">
        <div class="c-head"><h2>Produtividade da semana</h2><span class="sp"></span><div class="legend"><span><i></i>Tarefas concluídas</span></div></div>
        ${ui.vbars(series, { key: 'v', label: 'l', hi: d => d.date === t || d.v > 0 })}
        <div class="mini-stats"><span><b>${s.rate}%</b>no prazo (30 dias)</span><span><b>${plural(s.streak, 'dia', 'dias')}</b>de sequência</span><span><b>${esc(fmtMin(s.series.reduce((a, d) => a + d.focus, 0)))}</b>de foco na semana</span></div>
      </div>
      <div class="card s5">
        <div class="c-head"><h2>Atividades recentes</h2><span class="sp"></span><a class="lnk" href="#historico">Histórico</a></div>
        <div>${S.log.slice(0, 6).map(a => `<div class="act"><span class="a-ic">${ic(actIcon(a.type))}</span><div>${esc(a.text)}<small>${esc(relTime(a.ts))}</small></div></div>`).join('') || ui.empty('historico', 'Sem atividades', 'O que você fizer aparece aqui.')}</div>
      </div>
      <div class="card s12">
        <div class="c-head"><h2>Atalhos</h2></div>
        <div class="tools">${TOOLS.map(([id, n, d]) => `<a class="tool" href="#${id}">${ic(id)}<span><b>${n}</b><br><small>${d}</small></span></a>`).join('')}</div>
      </div>
    </section></div>`;

    view.querySelector('#dash-ask-f').addEventListener('submit', e => {
      e.preventDefault();
      const v = view.querySelector('#dash-ask').value.trim();
      if (v) { assessor.ask(v); location.hash = 'assessor'; }
    });
  },
  onClick(act, el) {
    if (act === 'dash-chip') { assessor.ask(el.dataset.q); location.hash = 'assessor'; return true; }
    if (act === 'dash-spend') { import('./financas.js').then(m => m.editTx(null, { type: 'saida' })); return true; }
    if (act === 'hide-demo') { store.commit(s => { s.demoLine = false; }); return true; }
  },
};
