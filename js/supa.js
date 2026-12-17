// Conta e nuvem pelo Supabase (quando o Norte roda fora do claude.ai, como no GitHub Pages).
// Cada pessoa entra com e-mail e senha; o estado inteiro fica numa linha só dela (tabela norte_state,
// protegida por RLS). O navegador guarda uma cópia para abrir rápido e funcionar sem internet.
import * as store from './store.js';
import * as ui from './ui.js';
import { esc } from './util.js';

const SB_URL = 'https://bddyvotlqeemgbbkmchl.supabase.co';
const SB_KEY = 'sb_publishable_X6Krs9-3U3D6iEMygK_7rg_42DMZN3e'; // chave publicável: pode ficar no código
const META = 'norte.cloud';      // { uid, at (updated_at da nuvem visto por último), dirty }
const SKIP = 'norte.cloud.skip'; // pessoa escolheu usar sem conta neste aparelho

let sb = null, user = null, meta = {}, timer = null, writing = false, again = false, applying = false;
export const cloud = { status: 'off', email: '' }; // off | out | loading | on | error
let onStatus = () => {};

const readMeta = () => { try { meta = JSON.parse(localStorage.getItem(META) || '{}') || {}; } catch (e) { meta = {}; } };
const writeMeta = () => { try { localStorage.setItem(META, JSON.stringify(meta)); } catch (e) { /* sem armazenamento */ } };
const set = s => { cloud.status = s; onStatus(); };

export async function start(cb) {
  if (cb) onStatus = cb;
  readMeta();
  try {
    const m = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    sb = m.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  } catch (e) { set('error'); return; }
  store.subscribe(schedule);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && user) pull(); });
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'SIGNED_OUT') { user = null; cloud.email = ''; set('out'); }
    else if (session?.user && (!user || user.id !== session.user.id)) setTimeout(() => signedIn(session.user), 0);
  });
  const { data } = await sb.auth.getSession();
  if (data?.session?.user) await signedIn(data.session.user);
  else { set('out'); if (!localStorage.getItem(SKIP)) loginModal(); }
}

async function signedIn(u) {
  if (user && user.id === u.id) return;
  user = u; cloud.email = u.email || ''; set('loading');
  const { data: row, error } = await sb.from('norte_state').select('data, updated_at').maybeSingle();
  if (error) { set('error'); return; }
  const firstHere = meta.uid !== u.id;
  if (!row || !row.data || row.data.v !== 1) {
    // Nuvem vazia: sobe o que está neste aparelho, para não perder nada
    meta = { uid: u.id, at: null, dirty: true }; writeMeta();
    await push(true);
    ui.toast('Conta conectada. Seus dados agora ficam salvos na nuvem.');
  } else if (firstHere || new Date(row.updated_at) > new Date(meta.at || 0)) {
    // Neste aparelho pela primeira vez, ou outro aparelho salvou depois: a nuvem vale
    if (!firstHere && meta.dirty) ui.toast('Havia mudanças mais novas em outro aparelho; elas foram carregadas.');
    applyRemote(row);
    if (firstHere) ui.toast('Seus dados da nuvem foram carregados.');
  } else if (meta.dirty) await push(true);
  set('on');
}

function applyRemote(row) {
  applying = true;
  try { store.replaceAll(fill(row.data)); } finally { applying = false; }
  meta = { uid: user.id, at: row.updated_at, dirty: false }; writeMeta();
}
// Garante os campos novos em dados salvos por versões antigas
function fill(d) {
  const S = JSON.parse(JSON.stringify(d));
  const cur = store.st();
  for (const k of Object.keys(cur)) if (S[k] === undefined) S[k] = cur[k];
  return S;
}

function schedule() {
  if (applying) return;
  meta.dirty = true; writeMeta();
  if (!user) return;
  clearTimeout(timer); timer = setTimeout(() => push(), 1500);
}
async function push(force = false) {
  if (!user || !sb) return;
  if (writing) { again = true; return; }
  if (!force && !meta.dirty) return;
  writing = true;
  try {
    // Antes de gravar, confere se outro aparelho salvou depois do que vimos
    const { data: head } = await sb.from('norte_state').select('updated_at').maybeSingle();
    if (head && meta.at && new Date(head.updated_at) > new Date(meta.at) && !force) {
      const { data: row } = await sb.from('norte_state').select('data, updated_at').maybeSingle();
      if (row) { applyRemote(row); ui.toast('Outro aparelho salvou mudanças agora há pouco; carreguei a versão mais nova.'); return; }
    }
    const now = new Date().toISOString();
    const { data, error } = await sb.from('norte_state').upsert({ user_id: user.id, data: store.st(), updated_at: now }, { onConflict: 'user_id' }).select('updated_at').single();
    if (error) throw error;
    meta = { uid: user.id, at: data.updated_at, dirty: false }; writeMeta();
    if (cloud.status !== 'on') set('on');
  } catch (e) {
    set('error');
  } finally {
    writing = false;
    if (again) { again = false; schedule(); }
  }
}
async function pull() {
  if (writing || !user) return;
  const { data: head, error } = await sb.from('norte_state').select('updated_at').maybeSingle();
  if (error || !head) return;
  if (new Date(head.updated_at) > new Date(meta.at || 0)) {
    const { data: row } = await sb.from('norte_state').select('data, updated_at').maybeSingle();
    if (row) applyRemote(row);
  }
}

export async function signOut() {
  if (!sb) return;
  clearTimeout(timer);
  if (meta.dirty) await push(true);
  await sb.auth.signOut();
}

// ---------- Tela de entrada
export function loginModal() {
  if (!sb) { ui.toast('A nuvem não está disponível agora. Os dados seguem salvos neste aparelho.'); return; }
  ui.modal({
    title: 'Entrar no Norte',
    body: `<form class="form" id="lg" novalidate>
      <p class="muted" style="font-size:14px;margin:0">Entre para salvar seus dados na nuvem e ver tudo no celular e no computador.</p>
      <div class="fld"><label for="lg-email">E-mail</label><input id="lg-email" name="email" type="email" autocomplete="email" inputmode="email" required autofocus></div>
      <div class="fld"><label for="lg-pass">Senha</label><input id="lg-pass" name="password" type="password" autocomplete="current-password" minlength="6" required></div>
      <p class="hint" id="lg-msg" style="text-align:left;margin:0" aria-live="polite"></p>
    </form>`,
    foot: `<button class="btn ghost" type="button" data-skip>Usar sem conta</button><span class="sp"></span><button class="btn" type="button" data-signup>Criar conta</button><button class="btn pri" type="submit" form="lg">Entrar</button>`,
    onMount(el, close) {
      const f = el.querySelector('form'), msg = el.querySelector('#lg-msg');
      const say = t => { msg.textContent = t; };
      const vals = () => ({ email: f.email.value.trim(), password: f.password.value });
      const busy = b => el.querySelectorAll('.m-foot .btn').forEach(x => { x.disabled = b; });
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const v = vals(); if (!v.email || v.password.length < 6) { say('Informe o e-mail e uma senha de pelo menos 6 caracteres.'); return; }
        busy(true); say('Entrando…');
        const { error } = await sb.auth.signInWithPassword(v);
        busy(false);
        if (error) { say(/confirm/i.test(error.message) ? 'Confirme seu e-mail pelo link que enviamos e tente de novo.' : /invalid/i.test(error.message) ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar: ' + error.message); return; }
        try { localStorage.removeItem(SKIP); } catch (err) { /* ok */ }
        close();
      });
      el.querySelector('[data-signup]').addEventListener('click', async () => {
        const v = vals(); if (!v.email || v.password.length < 6) { say('Para criar a conta, informe o e-mail e uma senha de pelo menos 6 caracteres.'); return; }
        busy(true); say('Criando a conta…');
        const { data, error } = await sb.auth.signUp({ ...v, options: { emailRedirectTo: location.origin + location.pathname } });
        busy(false);
        if (error) { say(/registered|exists/i.test(error.message) ? 'Esse e-mail já tem conta. Use Entrar.' : 'Não foi possível criar a conta: ' + error.message); return; }
        if (data.session) { close(); return; }
        say('Conta criada. Enviamos um link de confirmação para ' + v.email + '. Abra o e-mail, confirme e depois toque em Entrar aqui.');
      });
      el.querySelector('[data-skip]').addEventListener('click', () => {
        try { localStorage.setItem(SKIP, '1'); } catch (err) { /* ok */ }
        close(); ui.toast('Tudo bem. Os dados ficam só neste aparelho. Para entrar depois, vá em Perfil.');
      });
    },
  });
}

// Bloco para a página de Perfil
export function profileCard() {
  if (cloud.status === 'off') return '';
  const label = { out: 'Você não está conectado. Os dados ficam só neste aparelho.', loading: 'Conectando…', on: 'Seus dados estão salvos na nuvem e aparecem em qualquer aparelho em que você entrar.', error: 'Não foi possível sincronizar agora. Os dados seguem salvos neste aparelho e sobem quando a conexão voltar.' }[cloud.status];
  return `<div class="card"><div class="c-head"><h2>Conta e nuvem</h2></div>
    ${cloud.email ? `<p style="font-size:15px"><b>${esc(cloud.email)}</b></p>` : ''}
    <p class="muted" style="font-size:14px">${esc(label)}</p>
    <div class="data-box">${user ? '<button class="btn sm" data-act="cloud-sync">Sincronizar agora</button><button class="btn sm" data-act="cloud-out">Sair</button>' : '<button class="btn sm pri" data-act="cloud-in">Entrar ou criar conta</button>'}</div></div>`;
}
export async function syncNow() { if (meta.dirty) await push(true); else await pull(); ui.toast(cloud.status === 'error' ? 'Não foi possível sincronizar agora.' : 'Tudo sincronizado.'); }
