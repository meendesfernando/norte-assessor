// Histórico: tudo o que foi feito no sistema, agrupado por dia, com filtro e busca.
import * as store from '../store.js';
import { esc, norm, isoOf, fmtDay, fmtTime, plural } from '../util.js';
import { ic } from '../icons.js';
import * as ui from '../ui.js';
import { actIcon } from './painel.js';

const TYPES = [['', 'Tudo'], ['tarefa', 'Tarefas'], ['agenda', 'Agenda'], ['nota', 'Notas'], ['meta', 'Metas'], ['financas', 'Finanças'], ['foco', 'Foco'], ['assessor', 'Assessor'], ['sistema', 'Sistema']];
let type = '', q = '', limit = 60;

function body() {
  const S = store.st();
  let arr = S.log;
  if (type) arr = arr.filter(a => a.type === type);
  if (q) { const k = norm(q); arr = arr.filter(a => norm(a.text).includes(k)); }
  if (!arr.length) return `<div class="card">${ui.empty('historico', 'Nada por aqui', q || type ? 'Nenhuma atividade corresponde ao filtro.' : 'O que você fizer no Norte aparece aqui.')}</div>`;
  const shown = arr.slice(0, limit), days = new Map();
  for (const a of shown) { const d = isoOf(a.ts); (days.get(d) || days.set(d, []).get(d)).push(a); }
  return `${[...days].map(([d, items]) => `<section class="card hday"><h3>${esc(fmtDay(d))} · ${plural(items.length, 'atividade', 'atividades')}</h3>
    ${items.map(a => `<div class="hrow"><span class="a-ic">${ic(actIcon(a.type))}</span><span>${esc(a.text)}</span><time>${esc(fmtTime(a.ts))}</time></div>`).join('')}</section>`).join('')}
    ${arr.length > limit ? `<div style="text-align:center;margin-top:8px"><button class="btn" data-act="h-more">Carregar mais (${arr.length - limit})</button></div>` : ''}`;
}

export default {
  title: 'Histórico', short: 'Histórico', keys: 'atividades registro log',
  render(view) {
    const S = store.st();
    view.innerHTML = `<div>
      <header class="ph"><div><h1>Histórico</h1><p>${plural(S.log.length, 'atividade registrada', 'atividades registradas')}</p></div>
        <div class="acts"><button class="btn danger" data-act="h-clear"${S.log.length ? '' : ' disabled'}>${ic('lixo')}Limpar histórico</button></div></header>
      <div class="toolbar"><label class="search-in grow">${ic('busca')}<input id="h-q" type="search" placeholder="Buscar no histórico" value="${esc(q)}" aria-label="Buscar no histórico"></label>
        <div class="scroll" style="max-width:100%"><div class="filters">${TYPES.map(([v, l]) => `<button class="fchip${v === type ? ' on' : ''}" data-act="h-type" data-v="${v}">${l}</button>`).join('')}</div></div></div>
      <div id="h-body">${body()}</div></div>`;
    view.querySelector('#h-q').addEventListener('input', e => { q = e.target.value; limit = 60; view.querySelector('#h-body').innerHTML = body(); });
  },
  onChange(view) {
    if (document.activeElement?.id === 'h-q') { view.querySelector('#h-body').innerHTML = body(); return; }
    const y = view.scrollTop; this.render(view); view.scrollTop = y;
  },
  onClick(act, el) {
    const view = document.getElementById('view');
    if (act === 'h-type') { type = el.dataset.v; limit = 60; this.render(view); return true; }
    if (act === 'h-more') { limit += 60; view.querySelector('#h-body').innerHTML = body(); return true; }
    if (act === 'h-clear') {
      ui.confirmBox({ title: 'Limpar o histórico?', text: 'As atividades registradas serão apagadas. Tarefas, agenda, notas e metas continuam como estão.', ok: 'Limpar', danger: true })
        .then(ok => { if (ok) { store.commit(s => { s.log = []; }); ui.toast('Histórico limpo.'); } });
      return true;
    }
  },
};
