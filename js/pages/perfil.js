// Perfil e configurações: dados pessoais, aparência, assessor, foco, notificações e dados.
import * as store from '../store.js';
import { esc, initials } from '../util.js';
import { ic } from '../icons.js';
import * as ui from '../ui.js';
import { profileCard as cloudCard } from '../supa.js';
import { aiState } from '../assistant.js';

const ACCENTS = [['verde', 'Verde', '#0d7a5a'], ['azul', 'Azul', '#2851c4'], ['grafite', 'Grafite', '#2a2d30'], ['vinho', 'Vinho', '#9a2b3e']];
const sw = (id, on, label) => `<label class="switch"><input type="checkbox" data-set="${id}"${on ? ' checked' : ''} aria-label="${esc(label)}"><i></i></label>`;
const AI_TXT = { on: 'Conectado à IA do Claude', checking: 'Verificando a conexão', off: 'IA indisponível aqui; o modo local responde', denied: 'Permissão negada; o modo local responde' };

export default {
  title: 'Perfil e configurações', short: 'Perfil', keys: 'perfil configuracoes ajustes preferencias conta dados notificacoes',
  render(view) {
    const S = store.st(), p = S.profile;
    const counts = `${S.tasks.length} tarefas, ${S.events.length} compromissos, ${S.notes.length} notas, ${S.goals.length} metas, ${S.chats.length} conversas`;
    view.innerHTML = `<div>
      <header class="ph"><div><h1>Perfil e configurações</h1><p>Suas informações e preferências ficam salvas neste navegador</p></div></header>
      <section class="prof">
        <div style="display:grid;gap:18px">
          <div class="card">
            <div class="prof-hero"><span class="av">${esc(initials(p.name))}</span><div><h2>${esc(p.name)}</h2><p class="muted">${esc(p.role || 'Sem função definida')}</p></div></div>
            <form class="form" id="p-form">
              <div class="fld"><label for="p-name">Nome</label><input id="p-name" name="name" value="${esc(p.name)}" autocomplete="name" required></div>
              <div class="fld"><label for="p-role">Função ou ocupação</label><input id="p-role" name="role" value="${esc(p.role)}"></div>
              <div class="fld"><label for="p-email">E-mail</label><input id="p-email" name="email" type="email" value="${esc(p.email)}" autocomplete="email" placeholder="voce@exemplo.com"></div>
              <button class="btn pri" type="submit">Salvar perfil</button>
            </form>
          </div>
          <div class="card">
            <div class="c-head"><h2>Aparência</h2></div>
            <div class="set"><div><b>Cor de destaque</b><small>${esc(ACCENTS.find(a => a[0] === p.accent)?.[1] || 'Verde')}</small></div>
              <div class="swatches" role="radiogroup" aria-label="Cor de destaque">${ACCENTS.map(([id, l, c]) => `<button class="sw${p.accent === id ? ' on' : ''}" style="background:${c}" data-act="accent" data-v="${id}" role="radio" aria-checked="${p.accent === id}" aria-label="${l}" title="${l}"></button>`).join('')}</div></div>
            <div class="set"><div><b>Menu lateral compacto</b><small>Mostra só os ícones no computador</small></div>${sw('compact', p.compact, 'Menu lateral compacto')}</div>
          </div>
          <div class="card">
            <div class="c-head"><h2>Notificações</h2></div>
            <div class="set"><div><b>Prazos de tarefas</b><small>Tarefas atrasadas e que vencem hoje</small></div>${sw('notify.prazos', p.notify.prazos, 'Prazos de tarefas')}</div>
            <div class="set"><div><b>Agenda</b><small>Compromissos de hoje e de amanhã</small></div>${sw('notify.agenda', p.notify.agenda, 'Agenda')}</div>
            <div class="set"><div><b>Metas</b><small>Metas que vencem em até 14 dias</small></div>${sw('notify.metas', p.notify.metas, 'Metas')}</div>
            <div class="set"><div><b>Finanças</b><small>Faturas e contas que vencem em até 3 dias e meta de economia em risco</small></div>${sw('notify.financas', p.notify.financas, 'Finanças')}</div>
          </div>
        </div>
        <div style="display:grid;gap:18px">
          <div class="card">
            <div class="c-head"><h2>Assessor</h2></div>
            <div class="set"><div><b>Usar a IA do Claude</b><small>${esc(p.ai ? AI_TXT[aiState.status] : 'Desligado; o modo local responde aos comandos')}</small></div>${sw('ai', p.ai, 'Usar a IA do Claude')}</div>
            <div class="set"><div><b>Conversas</b><small>${S.chats.length} salvas neste navegador</small></div><button class="btn sm" data-act="p-chats"${S.chats.length ? '' : ' disabled'}>Apagar conversas</button></div>
          </div>
          <div class="card">
            <div class="c-head"><h2>Foco</h2></div>
            <div class="set"><div><b>Duração da sessão</b><small>Minutos</small></div><input type="number" min="5" max="120" data-num="focusMin" value="${p.focusMin}" aria-label="Duração da sessão em minutos"></div>
            <div class="set"><div><b>Duração da pausa</b><small>Minutos</small></div><input type="number" min="1" max="60" data-num="breakMin" value="${p.breakMin}" aria-label="Duração da pausa em minutos"></div>
            <div class="set"><div><b>Meta diária de foco</b><small>Minutos por dia</small></div><input type="number" min="15" max="720" step="15" data-num="focusGoal" value="${p.focusGoal}" aria-label="Meta diária de foco em minutos"></div>
          </div>
          ${cloudCard()}
          <div class="card">
            <div class="c-head"><h2>Seus dados</h2></div>
            <p class="muted" style="font-size:14px">${esc(counts)}.</p>
            <div class="data-box">
              <button class="btn sm" data-act="p-export">${ic('copiar')}Copiar backup</button>
              <button class="btn sm" data-act="p-import">${ic('dados')}Importar backup</button>
              <button class="btn sm" data-act="p-demo">${ic('reiniciar')}Restaurar demonstração</button>
              <button class="btn sm danger" data-act="p-wipe">${ic('lixo')}Começar do zero</button>
            </div>
            <p class="note-small">${store.storageOk() ? 'Tudo é salvo automaticamente no armazenamento local deste navegador.' : 'O armazenamento local está bloqueado aqui; as alterações valem até você fechar a página.'}</p>
          </div>
        </div>
      </section></div>`;

    view.querySelector('#p-form').addEventListener('submit', e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target).entries());
      if (!d.name.trim()) { ui.toast('Informe seu nome.'); return; }
      store.commit(s => { s.profile.name = d.name.trim(); s.profile.role = d.role.trim(); s.profile.email = d.email.trim(); }, ['sistema', 'Atualizou o perfil']);
      ui.toast('Perfil salvo.');
    });
    view.querySelectorAll('[data-set]').forEach(inp => inp.addEventListener('change', () => {
      const k = inp.dataset.set, v = inp.checked;
      store.commit(s => { if (k.startsWith('notify.')) s.profile.notify[k.slice(7)] = v; else s.profile[k] = v; });
      if (k === 'ai' && v) import('../assistant.js').then(m => m.getSample());
    }));
    view.querySelectorAll('[data-num]').forEach(inp => inp.addEventListener('change', () => {
      const k = inp.dataset.num, min = Number(inp.min), max = Number(inp.max);
      const v = Math.round(Number(inp.value));
      if (!(v >= min && v <= max)) { ui.toast(`Use um valor entre ${min} e ${max}.`); inp.value = store.st().profile[k]; return; }
      store.commit(s => {
        s.profile[k] = v;
        if (!s.timer.running && ((k === 'focusMin' && s.timer.mode === 'foco') || (k === 'breakMin' && s.timer.mode === 'pausa'))) s.timer.left = v * 60;
      });
      ui.toast('Preferência salva.');
    }));
  },
  onChange(view) {
    const a = document.activeElement;
    if (a && view.contains(a) && (a.tagName === 'INPUT' && a.type !== 'checkbox')) return;
    const y = view.scrollTop; this.render(view); view.scrollTop = y;
  },
  onClick(act, el) {
    if (act === 'accent') { store.commit(s => { s.profile.accent = el.dataset.v; }); return true; }
    if (act === 'p-chats') {
      ui.confirmBox({ title: 'Apagar todas as conversas?', text: 'O histórico de conversas com o assessor será apagado. Os itens criados por ele continuam.', ok: 'Apagar', danger: true })
        .then(ok => { if (ok) { store.commit(s => { s.chats = []; s.activeChat = null; }, ['assessor', 'Apagou as conversas com o assessor']); ui.toast('Conversas apagadas.'); } });
      return true;
    }
    if (act === 'p-export') {
      const txt = JSON.stringify(store.st());
      const done = () => ui.toast('Backup copiado. Cole em um lugar seguro para guardar.');
      const fallback = () => ui.modal({ title: 'Backup dos dados', body: `<p class="muted" style="margin-bottom:10px">Copie o texto abaixo e guarde em um lugar seguro.</p><textarea rows="10" readonly style="font-size:12px">${esc(txt)}</textarea>`, foot: '<button class="btn pri" data-close>Fechar</button>', onMount: el => el.querySelector('textarea').select() });
      try { navigator.clipboard.writeText(txt).then(done, fallback); } catch (e) { fallback(); }
      return true;
    }
    if (act === 'p-import') {
      ui.formModal({
        title: 'Importar backup', submit: 'Importar',
        fields: [{ id: 'json', label: 'Cole aqui o texto do backup', type: 'textarea', rows: 8, required: true, hint: 'Os dados atuais serão substituídos.' }],
        onSubmit: v => { try { store.importData(JSON.parse(v.json)); ui.toast('Backup importado.'); } catch (e) { ui.toast('Esse texto não é um backup válido do Norte.'); return false; } },
      });
      return true;
    }
    if (act === 'p-demo') {
      ui.confirmBox({ title: 'Restaurar a demonstração?', text: 'Tarefas, agenda, notas, metas, foco e conversas voltam aos dados de exemplo. As finanças não têm exemplos e ficam como estão. Seu perfil continua.', ok: 'Restaurar' })
        .then(ok => { if (ok) { store.reset(true); ui.toast('Dados de demonstração restaurados.'); } });
      return true;
    }
    if (act === 'p-wipe') {
      ui.confirmBox({ title: 'Começar do zero?', text: 'Todos os dados serão apagados deste navegador, menos o seu perfil. Não dá para desfazer, a não ser com um backup.', ok: 'Apagar tudo', danger: true })
        .then(ok => { if (ok) { store.reset(false); ui.toast('Tudo apagado. Bom recomeço.'); } });
      return true;
    }
  },
};
