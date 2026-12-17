// Sincronização com a nuvem quando o Norte roda como artifact do claude.ai.
// Os dados ficam na área privada da pessoa (data/users/<id>), visível só para ela,
// e chegam a qualquer aparelho em que ela abrir o link. Sem nuvem, tudo segue no navegador.
import * as store from './store.js';

const AT_KEY = 'norte.sync.at';
const MISC = ['v', 'activeChat', 'timer', 'read', 'hidden', 'demo', 'demoLine'];
const LISTS = ['profile', 'tasks', 'events', 'notes', 'goals', 'focus', 'log', 'inbox', 'chats', 'cards', 'bills', 'accounts', 'fin'];

let coll = null, at = {}, pushed = {}, timer = null, writing = false, again = false;
export const syncState = { status: 'local' }; // local | loading | on | error

const loadAt = () => { try { at = JSON.parse(localStorage.getItem(AT_KEY) || '{}') || {}; } catch (e) { at = {}; } };
const saveAt = () => { try { localStorage.setItem(AT_KEY, JSON.stringify(at)); } catch (e) { /* sem armazenamento */ } };

// Divide o estado em documentos: um por lista, gastos por mês, conversas limitadas
function parts(S) {
  const out = {};
  for (const k of LISTS) out[k] = k === 'chats' ? trimChats(S.chats) : S[k];
  out.misc = Object.fromEntries(MISC.map(k => [k, S[k]]));
  for (const tx of S.tx || []) { const k = 'tx_' + String(tx.date || '0000-00').slice(0, 7).replace(/[^\d-]/g, '0'); (out[k] = out[k] || []).push(tx); }
  const json = {};
  for (const [k, v] of Object.entries(out)) json[k] = JSON.stringify(v ?? null);
  return json;
}
function trimChats(chats = []) {
  let c = chats.slice(0, 30).map(x => ({ ...x, msgs: (x.msgs || []).slice(-60) }));
  while (c.length > 1 && JSON.stringify(c).length > 200000) c = c.slice(0, -1);
  return c;
}
// Aplica documentos vindos da nuvem ao estado local
function apply(S, k, json) {
  const v = JSON.parse(json);
  if (k === 'misc') { if (v) for (const key of MISC) if (key in v) S[key] = v[key]; return; }
  if (k.startsWith('tx_')) { const m = k.slice(3); S.tx = (S.tx || []).filter(x => String(x.date || '').slice(0, 7) !== m).concat(v || []); return; }
  if (LISTS.includes(k)) S[k] = v ?? S[k];
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);

export async function start(onStatus = () => {}) {
  const use = window.claude && typeof window.claude.use === 'function' ? window.claude.use.bind(window.claude) : null;
  if (!use) return;
  syncState.status = 'loading'; onStatus();
  let db = null, uid = null;
  try {
    db = await use('db');
    const user = await use('user');
    uid = user ? await user.id() : null;
  } catch (e) { db = null; }
  if (!db || !uid) { syncState.status = 'local'; onStatus(); return; }
  coll = db.collection(`data/users/${uid}`);
  loadAt();

  // 1) Lê o que está na nuvem antes de qualquer gravação
  let snap;
  try { snap = await withTimeout(coll.get(), 15000); }
  catch (e) { syncState.status = 'error'; onStatus(); coll = null; return; }
  const S = store.st(), local = parts(S), remote = {};
  for (const d of snap.docs) { const b = d.data(); if (b && typeof b.j === 'string') remote[d.id] = { j: b.j, at: Number(b.at) || 0 }; }
  let changed = false;
  for (const [k, r] of Object.entries(remote)) {
    // A nuvem vence, a não ser que este aparelho tenha mudado a parte depois
    if (!(at[k] > r.at)) { if (local[k] !== r.j) { apply(S, k, r.j); changed = true; } at[k] = r.at; pushed[k] = r.j; }
  }
  // Meses de gastos que existem só aqui e não foram editados aqui vieram de dados antigos deste aparelho:
  // se a nuvem já tem dados, eles são de outro momento e não devem voltar
  if (!snap.empty) for (const k of Object.keys(local)) if (k.startsWith('tx_') && !(k in remote) && !at[k]) { apply(S, k, '[]'); changed = true; }
  saveAt();
  if (changed) store.replaceAll(S);
  syncState.status = 'on'; onStatus();

  // 2) Envia o que mudou aqui
  store.subscribe(schedule);
  schedule();

  // 3) Recebe o que outro aparelho mudar
  coll.onSnapshot(qs => {
    if (qs.metadata.hasPendingWrites) return;
    const S2 = store.st(); let ch = false;
    for (const c of qs.docChanges()) {
      const k = c.doc.id;
      if (c.type === 'removed') { if (k.startsWith('tx_')) { apply(S2, k, '[]'); delete pushed[k]; ch = true; } continue; }
      const b = c.doc.data(); if (!b || typeof b.j !== 'string') continue;
      if (b.j === pushed[k]) continue;                 // é o que este aparelho mesmo enviou
      if (at[k] > Number(b.at)) continue;               // a versão daqui é mais nova
      apply(S2, k, b.j); pushed[k] = b.j; at[k] = Number(b.at) || Date.now(); ch = true;
    }
    if (ch) { saveAt(); store.replaceAll(S2); }
  }, () => { syncState.status = 'error'; onStatus(); });
}

function schedule() { if (!coll) return; clearTimeout(timer); timer = setTimeout(push, 1200); }
async function push() {
  if (!coll) return;
  if (writing) { again = true; return; }
  writing = true;
  try {
    const cur = parts(store.st());
    for (const [k, j] of Object.entries(cur)) {
      if (pushed[k] === j) continue;
      const now = Date.now();
      await coll.doc(k).set({ j, at: now });
      pushed[k] = j; at[k] = now;
    }
    // Meses que ficaram sem lançamentos
    for (const k of Object.keys(pushed)) if (k.startsWith('tx_') && !(k in cur)) { await coll.doc(k).delete(); delete pushed[k]; at[k] = Date.now(); }
    saveAt();
    if (syncState.status !== 'on') syncState.status = 'on';
  } catch (e) {
    syncState.status = 'error';
  } finally {
    writing = false;
    if (again) { again = false; schedule(); }
  }
}
