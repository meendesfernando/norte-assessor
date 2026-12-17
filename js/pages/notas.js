// Notas: ideias, atas e referências, com etiquetas, busca e fixação.
import * as store from '../store.js';
import { esc, md, norm, relTime, plural } from '../util.js';
import { ic } from '../icons.js';
import * as ui from '../ui.js';

let tag = '', q = '';

function cards() {
  const S = store.st();
  let arr = S.notes;
  if (tag) arr = arr.filter(n => n.tag === tag);
  if (q) { const k = norm(q); arr = arr.filter(n => norm(n.title + ' ' + n.body + ' ' + n.tag).includes(k)); }
  arr = [...arr].sort((a, b) => (b.pinned - a.pinned) || b.updated - a.updated);
  if (!arr.length) return `<div class="card">${ui.empty('notas', q || tag ? 'Nenhuma nota encontrada' : 'Nenhuma nota ainda', q || tag ? 'Tente outra busca ou etiqueta.' : 'Registre ideias, resumos de reuniões e referências.', `<button class="btn pri" data-act="note-new">${ic('mais')}Nova nota</button>`)}</div>`;
  return `<div class="notes">${arr.map(n => `<article class="card note" data-act="note-edit" data-id="${n.id}">
    <button class="icon-btn sm pin${n.pinned ? ' on' : ''}" data-act="pin" data-id="${n.id}" aria-label="${n.pinned ? 'Desafixar' : 'Fixar'} ${esc(n.title)}" title="${n.pinned ? 'Desafixar' : 'Fixar'}">${ic('fixar')}</button>
    <h3>${esc(n.title)}</h3><div class="rich">${md(n.body) || '<p>Sem conteúdo</p>'}</div>
    <footer><span class="tag">${esc(n.tag)}</span><span>${esc(relTime(n.updated))}</span></footer></article>`).join('')}</div>`;
}

export default {
  title: 'Notas', short: 'Notas', keys: 'anotacoes ideias organizacao',
  render(view) {
    const S = store.st();
    const tags = [...new Set(S.notes.map(n => n.tag))];
    view.innerHTML = `<div>
      <header class="ph"><div><h1>Notas</h1><p>${plural(S.notes.length, 'nota', 'notas')} · ${S.notes.filter(n => n.pinned).length} fixadas</p></div>
        <div class="acts"><button class="btn pri" data-act="note-new">${ic('mais')}Nova nota</button></div></header>
      <div class="toolbar"><label class="search-in grow">${ic('busca')}<input id="n-q" type="search" placeholder="Buscar nas notas" value="${esc(q)}" aria-label="Buscar nas notas"></label>
        <div class="scroll" style="max-width:100%"><div class="filters">${['', ...tags].map(t => `<button class="fchip${t === tag ? ' on' : ''}" data-act="tag" data-v="${esc(t)}">${esc(t || 'Todas')}</button>`).join('')}</div></div></div>
      <div id="n-body">${cards()}</div></div>`;
    view.querySelector('#n-q').addEventListener('input', e => { q = e.target.value; view.querySelector('#n-body').innerHTML = cards(); });
  },
  onChange(view) {
    if (document.activeElement?.id === 'n-q') { view.querySelector('#n-body').innerHTML = cards(); return; }
    const y = view.scrollTop; this.render(view); view.scrollTop = y;
  },
  onClick(act, el) {
    if (act === 'pin') { const n = store.find('note', el.dataset.id); store.update('note', n.id, { pinned: !n.pinned }, `${n.pinned ? 'Desafixou' : 'Fixou'} a nota “${n.title}”`); return true; }
    if (act === 'tag') { tag = el.dataset.v; this.render(document.getElementById('view')); return true; }
  },
};
