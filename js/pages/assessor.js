// Assessor: conversa com histórico, sugestões, anexos, respostas organizadas e criação de itens.
import * as store from '../store.js';
import { esc, md, relTime, fmtTime, fmtDay, fmtSize, plural } from '../util.js';
import { ic, logo } from '../icons.js';
import * as ui from '../ui.js';
import * as A from '../assistant.js';
import * as F from '../finance.js';

let files = [];          // anexos aguardando envio
let draft = '';          // texto em edição
let pending = null;      // resposta em andamento
let streamText = '';
let showConvs = false;
let viewEl = null;
let queued = null;       // pedido vindo do painel ou da pesquisa

const SUG = [
  ['saida', 'Registrar um gasto', 'Do jeito que você fala, com pix ou cartão', 'Gastei 32 no almoço no pix'],
  ['financas', 'Quanto gastei no mês', 'Recebido x gasto e onde foi o dinheiro', 'Quanto gastei este mês?'],
  ['cartao', 'Quanto devo nos cartões', 'Sua parte para cada pessoa e as parcelas', 'Quanto devo nos cartões?'],
  ['agenda', 'Resumo do meu dia', 'Tarefas, agenda e o que está atrasado', 'Como está meu dia?'],
];
const CMDS = ['Gastei ', 'Recebi ', 'Quanto gastei hoje?', 'Quanto devo nos cartões?', 'Como está meu dia?', 'Quais são meus prazos?', 'O que devo priorizar?', 'Como está minha produtividade?', 'Criar tarefa ', 'Agendar ', 'Anotar ', 'Nova meta ', 'Ajuda'];
const KIND = { task: ['tarefas', 'Tarefa'], event: ['agenda', 'Compromisso'], note: ['notas', 'Nota'], goal: ['metas', 'Meta'], tx: ['financas', 'Lançamento'], bill: ['conta', 'Conta mensal'], acct: ['cofre', 'Saldo'], card: ['cartao', 'Cartão'] };

function modeBadge() {
  const S = store.st();
  const on = S.profile.ai && A.aiState.status === 'on';
  const label = !S.profile.ai ? 'Modo local' : A.aiState.status === 'on' ? 'IA do Claude' : A.aiState.status === 'checking' ? 'Conectando IA…' : 'Modo local';
  return `<span class="mode${on ? ' on' : ''}" title="${on ? 'Respostas geradas pelo Claude, com acesso às suas tarefas e agenda' : 'Respostas do motor de comandos local'}">${label}</span>`;
}

function block(b) {
  if (b.t === 'text') return `<div class="rich">${md(b.v)}</div>`;
  if (b.t === 'stats') return `<div class="stats">${b.items.map(i => `<div><small>${esc(i.l)}</small><b>${esc(i.v)}</b></div>`).join('')}</div>`;
  if (b.t === 'list') return `<div class="blk"><h5>${esc(b.title)}</h5><div class="list">${b.items.map(i => {
    const attrs = i.cmd ? `data-act="cmd" data-q="${esc(i.text)}"` : i.ref ? `data-act="open-ref" data-kind="${i.ref[0]}" data-id="${i.ref[1]}"` : '';
    return `<div class="li${i.late ? ' late' : ''}${i.cmd ? ' cmd' : ''}" ${attrs}><div class="li-main"><div class="li-title">${esc(i.text)}</div>${i.meta ? `<div class="li-meta">${esc(i.meta)}</div>` : ''}</div>${i.ref || i.cmd ? ic('dir') : ''}</div>`;
  }).join('')}</div></div>`;
  if (b.t === 'created') {
    const o = store.find(b.kind, b.id);
    const [icon, label] = KIND[b.kind];
    if (!o) return `<div class="made gone"><span class="m-ic">${ic(icon)}</span><span><b>${label} ${['tx', 'acct', 'card'].includes(b.kind) ? 'removido' : 'removida'}</b><small>Este item foi excluído depois.</small></span></div>`;
    const sub = b.kind === 'task' ? `${o.status === 'done' ? 'Concluída' : o.due ? 'Prazo: ' + fmtDay(o.due) : 'Sem prazo'} · ${store.PRIO[o.priority]} · ${o.project}`
      : b.kind === 'event' ? `${fmtDay(o.date)} às ${o.time} · ${o.dur} min` : b.kind === 'note' ? `Nota · ${o.tag}`
      : b.kind === 'tx' ? `${o.type === 'entrada' ? '+' : '−'} ${F.brl(o.amount)} · ${fmtDay(o.date)} · ${o.cat}${o.card ? ` · ${store.st().cards.find(c => c.id === o.card)?.title || 'cartão'}${o.parc > 1 ? ` em ${o.parc}x` : ''}` : ` · ${F.METHODS[o.method] || ''}`}`
      : b.kind === 'bill' ? `${F.brl(o.amount)} · todo dia ${o.day}` : b.kind === 'acct' ? `${F.brl(o.balance)} · ${F.ACCT_KINDS[o.kind]}` : b.kind === 'card' ? `Vence dia ${o.due}` : `${ui.goalText(o)}`;
    return `<button class="made" data-act="open-ref" data-kind="${b.kind}" data-id="${b.id}"><span class="m-ic">${ic(icon)}</span><span style="flex:1"><small>${label}</small><b>${esc(o.title)}</b><small>${esc(sub)}</small></span>${ic('editar')}</button>`;
  }
  if (b.t === 'actions') return `<div class="bacts">${b.items.map(a => `<button class="btn sm" data-act="bot-act" data-a="${esc(a.a)}" data-arg="${esc(a.arg || '')}" data-body="${esc(a.body || '')}">${esc(a.label)}</button>`).join('')}</div>`;
  if (b.t === 'file') return `<div class="blk fblk">${ic('arquivo')}<div><b>${esc(b.name)}</b><small>${esc(b.info)}</small>${b.preview ? `<pre>${esc(b.preview)}</pre>` : ''}</div></div>`;
  return '';
}
function msgHTML(m) {
  if (m.role === 'user') return `<div class="msg u"><div class="bub">${esc(m.text)}${(m.files || []).map(f => `<span class="ffile">${ic('clipe')}${esc(f.name)}</span>`).join('')}<time>${esc(fmtTime(m.ts))}</time></div></div>`;
  return `<div class="msg b"><span class="who">${logo(30)}</span><div class="bub">${(m.blocks || []).map(block).join('')}<time>${esc(fmtTime(m.ts))}${m.mode === 'ia' ? ' · IA do Claude' : ''}</time></div></div>`;
}
function pendingHTML() {
  return `<div class="msg b" id="pending"><span class="who">${logo(30)}</span><div class="bub">${streamText ? `<div class="rich">${md(streamText)}</div>` : '<span class="typing" aria-label="O assessor está respondendo"><i></i><i></i><i></i></span>'}</div></div>`;
}
function msgsHTML() {
  const c = store.chat();
  if (!c || !c.msgs.length) return `<div class="welcome">${logo(52)}<h2>Como posso ajudar hoje?</h2><p>Conte o que gastou ou recebeu, pergunte quanto deve nos cartões, peça um resumo do dia ou crie tarefas e compromissos escrevendo do seu jeito.</p>
    <div class="sug">${SUG.map(([i, t, d, q]) => `<button data-act="cmd" data-q="${esc(q)}">${ic(i)}<b>${t}</b><small>${d}</small></button>`).join('')}</div></div>${pending ? pendingHTML() : ''}`;
  return c.msgs.map(msgHTML).join('') + (pending ? pendingHTML() : '');
}
function convsHTML() {
  const S = store.st();
  return S.chats.map(c => `<button class="cv${c.id === S.activeChat ? ' on' : ''}" data-act="chat-open" data-id="${c.id}"><b>${esc(c.title)}</b><small>${esc(relTime(c.updated))} · ${plural(c.msgs.length, 'mensagem', 'mensagens')}</small></button>`).join('')
    || `<p class="muted" style="padding:10px 12px;font-size:14px">Nenhuma conversa ainda.</p>`;
}
function attachHTML() {
  return files.map((f, i) => `<span>${ic('arquivo')}${esc(f.name)} <small class="muted">${esc(fmtSize(f.size))}</small><button type="button" data-act="unattach" data-i="${i}" aria-label="Remover ${esc(f.name)}">${ic('x')}</button></span>`).join('');
}

function paintMsgs(scroll = true) {
  if (!viewEl) return;
  const box = viewEl.querySelector('#msgs'); if (!box) return;
  box.innerHTML = msgsHTML();
  if (scroll) box.scrollTop = box.scrollHeight;
}
function paintSide() {
  if (!viewEl) return;
  const l = viewEl.querySelector('#convs-l'); if (l) l.innerHTML = convsHTML();
  const c = store.chat();
  const h = viewEl.querySelector('#th-title'); if (h) h.textContent = c ? c.title : 'Nova conversa';
  const m = viewEl.querySelector('#mode'); if (m) m.innerHTML = modeBadge();
}
function paintAttach() {
  const a = viewEl?.querySelector('#attach'); if (a) { a.innerHTML = attachHTML(); a.hidden = !files.length; }
  syncSend();
}
function syncSend() {
  const b = viewEl?.querySelector('#send'); const t = viewEl?.querySelector('#msg');
  if (b && t) b.disabled = !!pending || (!t.value.trim() && !files.length);
}

async function readFiles(list) {
  for (const f of list) {
    if (files.length >= 5) { ui.toast('Você pode anexar até 5 arquivos por mensagem'); break; }
    if (f.size > 8 * 1048576) { ui.toast(`“${f.name}” passa de 8 MB e não foi anexado`); continue; }
    const isText = /^text\//.test(f.type) || /\.(txt|md|csv|json|tsv|log)$/i.test(f.name);
    let text = null;
    if (isText) { try { text = (await f.text()).slice(0, 60000); } catch (e) { text = null; } }
    files.push({ name: f.name, size: f.size, type: f.type || (isText ? 'text/plain' : ''), text });
  }
  paintAttach();
}

function run(text, fs) {
  if (pending) return;
  pending = { ts: Date.now() }; streamText = '';
  paintMsgs();
  syncSend();
  A.send(text, fs, {
    onStream: tx => { streamText = tx; const p = viewEl?.querySelector('#pending .bub'); if (p) { p.innerHTML = `<div class="rich">${md(tx)}</div>`; const box = viewEl.querySelector('#msgs'); box.scrollTop = box.scrollHeight; } },
    onDone: () => { pending = null; streamText = ''; paintMsgs(); paintSide(); syncSend(); },
  }).catch(() => { pending = null; paintMsgs(); syncSend(); ui.toast('Não foi possível responder agora'); });
}
function submit() {
  const t = viewEl.querySelector('#msg');
  const text = t.value.trim();
  if ((!text && !files.length) || pending) return;
  const fs = files; files = []; draft = ''; t.value = ''; t.style.height = '';
  paintAttach();
  run(text, fs);
}

export default {
  title: 'Assessor', short: 'Assessor', keys: 'ia inteligencia artificial chat conversa assistente', fill: true,
  ask(text) { queued = text; },
  render(view) {
    viewEl = view;
    const S = store.st();
    if (!S.activeChat || !store.chat()) { if (S.chats[0]) S.activeChat = S.chats[0].id; }
    const c = store.chat();
    view.innerHTML = `<div class="chat${showConvs ? ' show-convs' : ''}" id="chat">
      <aside class="convs"><div class="convs-h"><h2>Conversas</h2><button class="btn sm" data-act="chat-new">${ic('mais')}Nova</button><button class="icon-btn sm only-mobile" data-act="convs-toggle" aria-label="Fechar conversas">${ic('x')}</button></div>
        <div class="convs-l" id="convs-l">${convsHTML()}</div></aside>
      <section class="thread" id="thread">
        <div class="th-h"><button class="icon-btn sm only-mobile" data-act="convs-toggle" aria-label="Ver conversas">${ic('conversa')}</button>
          <h2 id="th-title">${esc(c ? c.title : 'Nova conversa')}</h2><span id="mode">${modeBadge()}</span>
          <button class="icon-btn sm" data-act="chat-new" aria-label="Nova conversa" title="Nova conversa">${ic('mais')}</button>
          <button class="icon-btn sm" data-act="chat-del" aria-label="Excluir conversa" title="Excluir conversa"${c ? '' : ' disabled'}>${ic('lixo')}</button></div>
        <div class="msgs" id="msgs" aria-live="polite"></div>
        <form class="composer" id="comp">
          <div class="cmdline">${CMDS.map(q => `<button type="button" data-act="fill" data-q="${esc(q)}">${esc(q.trim())}</button>`).join('')}</div>
          <div class="comp">
            <div class="attach" id="attach" hidden></div>
            <textarea id="msg" rows="1" placeholder="Escreva um pedido ou comando…" aria-label="Mensagem para o assessor"></textarea>
            <div class="comp-row">
              <label class="icon-btn sm" title="Anexar arquivos" aria-label="Anexar arquivos" style="cursor:pointer">${ic('clipe')}<input type="file" id="file" multiple hidden></label>
              <span class="hint" style="margin:0;text-align:left">Enter envia · Shift+Enter quebra linha</span>
              <span class="sp"></span>
              <button class="send" id="send" type="submit" aria-label="Enviar" disabled>${ic('enviar')}</button>
            </div>
          </div>
        </form>
      </section></div>`;
    const ta = view.querySelector('#msg');
    ta.value = draft;
    const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(180, ta.scrollHeight) + 'px'; };
    ta.addEventListener('input', () => { draft = ta.value; grow(); syncSend(); });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
    view.querySelector('#comp').addEventListener('submit', e => { e.preventDefault(); submit(); });
    view.querySelector('#file').addEventListener('change', e => { readFiles([...e.target.files]); e.target.value = ''; });
    const th = view.querySelector('#thread');
    let dragN = 0;
    th.addEventListener('dragenter', e => { if (!e.dataTransfer?.types?.includes('Files')) return; e.preventDefault(); if (++dragN === 1) th.insertAdjacentHTML('beforeend', '<div class="drop" id="drop">Solte os arquivos para anexar</div>'); });
    th.addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
    th.addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; th.querySelector('#drop')?.remove(); } });
    th.addEventListener('drop', e => { e.preventDefault(); dragN = 0; th.querySelector('#drop')?.remove(); readFiles([...(e.dataTransfer?.files || [])]); });
    paintMsgs(); paintAttach(); grow();
    if (queued) { const q = queued; queued = null; if (!c || c.msgs.length) store.newChat(); run(q, []); }
    else if (matchMedia('(min-width: 900px)').matches) ta.focus({ preventScroll: true });
  },
  onChange() {
    const box = viewEl?.querySelector('#msgs');
    const atEnd = box && box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const y = box ? box.scrollTop : 0;
    paintMsgs(!!pending || atEnd);
    if (box && !pending && !atEnd) box.scrollTop = y;
    paintSide();
  },
  destroy() { viewEl = null; showConvs = false; },
  onClick(act, el) {
    const ta = viewEl.querySelector('#msg');
    switch (act) {
      case 'cmd': ta.value = ''; draft = ''; run(el.dataset.q, []); return true;
      case 'fill': ta.value = el.dataset.q; draft = ta.value; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); syncSend(); return true;
      case 'unattach': files.splice(Number(el.dataset.i), 1); paintAttach(); return true;
      case 'chat-new': if (pending) return true; store.newChat(); showConvs = false; viewEl.querySelector('#chat').classList.remove('show-convs'); return true;
      case 'chat-open': store.commit(s => { s.activeChat = el.dataset.id; }); showConvs = false; viewEl.querySelector('#chat').classList.remove('show-convs'); paintMsgs(); return true;
      case 'convs-toggle': showConvs = !showConvs; viewEl.querySelector('#chat').classList.toggle('show-convs', showConvs); return true;
      case 'chat-del': {
        const c = store.chat(); if (!c || pending) return true;
        ui.confirmBox({ title: 'Excluir conversa', text: `A conversa “${c.title}” e suas mensagens serão apagadas. Os itens criados por ela continuam salvos.`, ok: 'Excluir', danger: true })
          .then(ok => { if (ok) store.commit(s => { s.chats = s.chats.filter(x => x.id !== c.id); s.activeChat = s.chats[0]?.id || null; }, ['assessor', `Excluiu a conversa “${c.title}”`]); });
        return true;
      }
      case 'bot-act': {
        const a = el.dataset.a, arg = el.dataset.arg;
        if (a.startsWith('go:')) location.hash = a.slice(3);
        else if (a.startsWith('focus:')) { store.commit(s => { s.timer.taskId = a.slice(6); }); location.hash = 'foco'; }
        else if (a === 'as-task') ui.editTask(null, { title: arg.slice(0, 140) });
        else if (a === 'as-event') { const w = A.parseWhen(arg); ui.editEvent(null, { title: arg.slice(0, 140), ...(w.date ? { date: w.date } : {}), ...(w.time ? { time: w.time } : {}) }); }
        else if (a === 'as-note') ui.editNote(null, { title: arg.slice(0, 80), body: el.dataset.body || arg });
        else if (a === 'help') run('Ajuda', []);
        else if (a === 'fin-card') run(arg, []);
        return true;
      }
    }
  },
};
