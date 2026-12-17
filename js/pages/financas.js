// Finanças: resumo do mês, lançamentos por dia/semana/mês, cartões de terceiros com faturas
// e parcelas, contas mensais, saldos e meta de economia. Pensada primeiro para o celular.
import * as store from '../store.js';
import { esc, today, addDays, fmtDay, fmtLong, relTime, plural, parseISO, MOS, cap } from '../util.js';
import { ic } from '../icons.js';
import * as ui from '../ui.js';
import * as F from '../finance.js';

let tab = 'resumo';           // resumo | lanc | cartoes | contas | saldos
let month = F.thisMonth();    // mês em foco (AAAA-MM)
let period = 'dia';           // dia | semana | mes (aba de lançamentos)
let ref = today();            // data de referência dos lançamentos
let kind = '';                // '' | saida | entrada
let viewEl = null;

const TABS = [['resumo', 'Resumo'], ['lanc', 'Lançamentos'], ['cartoes', 'Cartões'], ['contas', 'Contas do mês'], ['saldos', 'Saldos']];
const cardOf = id => store.st().cards.find(c => c.id === id);
const sign = tx => tx.type === 'entrada' ? '+' : '−';

// ---------- Peças
function txRow(tx, { showDate = false } = {}) {
  const c = tx.card && cardOf(tx.card);
  const meta = [
    showDate ? fmtDay(tx.date) : '',
    tx.cat,
    tx.type === 'entrada' ? (tx.from ? `de ${tx.from}` : '') : '',
    c ? `${c.title}${tx.parc > 1 ? ` · ${tx.parc}x de ${F.brl(tx.amount / tx.parc)}` : ''}` : F.METHODS[tx.method] || '',
    tx.type === 'entrada' ? F.METHODS[tx.method] : '',
  ].filter(Boolean);
  return `<div class="li ftx" data-act="f-edit" data-id="${tx.id}">
    <span class="f-ic ${tx.type}">${ic(tx.type === 'entrada' ? 'entrada' : c ? 'cartao' : 'saida')}</span>
    <div class="li-main"><div class="li-title">${esc(tx.title)}</div><div class="li-meta">${meta.map(m => `<span>${esc(m)}</span>`).join('')}${tx.type === 'saida' && !tx.ess ? '<span class="tag warn">Não essencial</span>' : ''}</div></div>
    <b class="amt ${tx.type}">${sign(tx)} ${esc(F.brl(tx.amount))}</b></div>`;
}
const monthNav = (label, act = 'f-month') => `<div class="mnav"><button class="icon-btn sm" data-act="${act}" data-d="-1" aria-label="Anterior">${ic('esq')}</button><b>${esc(label)}</b><button class="icon-btn sm" data-act="${act}" data-d="1" aria-label="Próximo">${ic('dir')}</button></div>`;
const statLine = items => `<div class="fstats">${items.map(([l, v, cls]) => `<div class="${cls || ''}"><small>${esc(l)}</small><b>${esc(v)}</b></div>`).join('')}</div>`;

// ---------- Abas
function resumo() {
  const S = store.st(), cur = month === F.thisMonth();
  const g = F.goalStatus(month), m = g.m;
  const series = Array.from({ length: 6 }, (_, i) => F.monthTotals(F.addMonths(month, i - 5)));
  const max = Math.max(1, ...series.flatMap(x => [x.inc, x.out]));
  const cats = Object.entries(m.byCat).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([l, v]) => ({ l, v }));
  const srcs = Object.entries(m.bySrc).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([l, v]) => ({ l, v }));
  const ne = F.nonEssentialList(month);
  const parcs = F.installmentsOf(month);
  const up = cur ? F.upcoming(35) : [];
  const neSum = F.r2(ne.reduce((a, x) => a + x.value, 0));
  const nePct = m.out ? Math.round(neSum / m.out * 100) : 0;
  const neByCat = Object.entries(ne.reduce((o, x) => (o[x.tx.cat] = (o[x.tx.cat] || 0) + x.value, o), {})).sort((a, b) => b[1] - a[1]);

  let advice;
  if (!g.goal) advice = 'Defina quanto quer guardar por mês. Com a meta, mostro quanto ainda pode gastar por dia e aviso quando um gasto atrapalhar.';
  else if (!m.inc) advice = `Ainda não há recebimentos em ${F.monthLabel(month).toLowerCase()}. Registre o que entrar para eu calcular quanto sobra.`;
  else if (!cur) advice = m.proj >= g.goal ? `Meta cumprida: sobraram ${F.brl(m.proj)}.` : `Faltaram ${F.brl(g.goal - m.proj)} para a meta neste mês.`;
  else if (g.free >= 0) advice = `Para guardar **${F.brl(g.goal)}**, você pode gastar até **${F.brl(g.perDay)} por dia** nos ${plural(g.left, 'dia que falta', 'dias que faltam')} do mês, já descontando faturas e contas pendentes.`;
  else advice = `Com o que já foi gasto e o que ainda vence, faltam **${F.brl(-g.free)}** para chegar à meta. ${neByCat.length ? `Os gastos não essenciais somam ${F.brl(neSum)}, principalmente em ${neByCat.slice(0, 2).map(x => x[0].toLowerCase()).join(' e ')}.` : 'Evite novos gastos não essenciais até o fim do mês.'}`;

  return `
    <section class="kpis">
      <div class="kpi"><small>${ic('entrada')}Recebido</small><b class="pos">${esc(F.brlShort(m.inc))}</b><span>${esc(F.brl(m.inc))}</span></div>
      <div class="kpi"><small>${ic('saida')}Gasto</small><b>${esc(F.brlShort(m.out))}</b><span>${m.cardOut ? `Inclui ${esc(F.brl(m.cardOut))} das faturas que vencem no mês` : esc(F.brl(m.out))}</span></div>
      <div class="kpi"><small>${ic('financas')}Saldo do mês</small><b class="${m.bal < 0 ? 'neg' : ''}">${esc(F.brlShort(m.bal))}</b><span>${m.billsOpen ? `Sobra prevista ${esc(F.brl(m.proj))}` : m.bal >= 0 ? 'Recebeu mais do que gastou' : 'Gastou mais do que recebeu'}</span></div>
      <button class="kpi" data-act="f-goal" type="button"><small>${ic('cofre')}Meta de economia</small>${g.goal ? `<b>${g.pct}%</b><div class="bar ${g.state}"><i style="width:${g.pct}%"></i></div><span>${esc(F.brl(Math.max(0, m.proj)))} de ${esc(F.brl(g.goal))}</span>` : `<b class="muted-b">—</b><span class="up">Definir meta</span>`}</button>
    </section>
    <section class="dash">
      <div class="card s7">
        <div class="c-head"><h2>Recebido x gasto</h2><span class="sp"></span><div class="legend"><span><i class="lg-in"></i>Recebido</span><span><i class="lg-out"></i>Gasto</span></div></div>
        <div class="fbars">${series.map(x => `<div class="fb${x.k === month ? ' on' : ''}" title="${esc(F.monthLabel(x.k))}: recebido ${esc(F.brl(x.inc))}, gasto ${esc(F.brl(x.out))}">
          <div class="fb-c"><i class="in" style="height:${Math.round(x.inc / max * 100)}%"></i><i class="out" style="height:${Math.round(x.out / max * 100)}%"></i></div>
          <span>${esc(F.monthLabel(x.k, true))}</span><small class="${x.bal < 0 ? 'neg' : 'pos'}">${x.inc || x.out ? esc(F.brlShort(x.bal)) : ''}</small></div>`).join('')}</div>
        <p class="hint fnote">Compras no cartão entram no mês em que a fatura vence, pelo valor da parcela.</p>
      </div>
      <div class="card s5 fgoal ${g.state}">
        <div class="c-head"><h2>Meta de economia</h2><span class="sp"></span><button class="btn sm" data-act="f-goal">${g.goal ? 'Alterar' : 'Definir meta'}</button></div>
        ${g.goal ? `<div class="fg-n"><b>${esc(F.brl(Math.max(0, m.proj)))}</b><span>previstos de ${esc(F.brl(g.goal))}</span></div><div class="bar ${g.state}"><i style="width:${g.pct}%"></i></div>` : ''}
        <div class="rich"><p>${md(advice)}</p></div>
        ${g.goal && cur && m.inc ? statLine([['Pode gastar por dia', F.brl(Math.max(0, g.perDay)), g.perDay < 0 ? 'neg' : ''], ['Contas a pagar', F.brl(m.billsOpen)], ['Não essenciais', `${F.brl(neSum)}`]]) : ''}
      </div>
      <div class="card s6">
        <div class="c-head"><h2>Para onde foi o dinheiro</h2></div>
        ${cats.length ? ui.hbars(cats, { fmt: F.brlShort }) : ui.empty('saida', 'Nenhum gasto no mês', 'Os gastos registrados aparecem aqui por categoria.')}
      </div>
      <div class="card s6">
        <div class="c-head"><h2>De onde veio</h2></div>
        ${srcs.length ? ui.hbars(srcs, { fmt: F.brlShort }) : ui.empty('entrada', 'Nenhum recebimento no mês', 'Registre Pix, transferências e dinheiro que entrar.')}
        ${Object.keys(m.byMethod).length ? `<div class="mini-stats">${Object.entries(m.byMethod).map(([k, v]) => `<span><b>${esc(F.brl(v))}</b>${esc(F.METHODS[k] || k)}</span>`).join('')}</div>` : ''}
      </div>
      <div class="card s6">
        <div class="c-head"><h2>Gastos não essenciais</h2><span class="sp"></span>${ne.length ? `<span class="tag ${nePct >= 30 ? 'bad' : nePct >= 15 ? 'warn' : ''}">${nePct}% dos gastos</span>` : ''}</div>
        ${ne.length ? `<p class="muted fpar">${esc(F.brl(neSum))} no mês${neByCat.length ? `, mais em ${esc(neByCat.slice(0, 3).map(x => `${x[0].toLowerCase()} (${F.brl(x[1])})`).join(', '))}` : ''}.${g.goal && g.state !== 'ok' && cur ? ' Cortar parte deles é o caminho mais rápido para a meta.' : ''}</p>
          <div class="list">${ne.slice(0, 5).map(x => txRowMini(x)).join('')}</div>`
        : ui.empty('check', 'Nada supérfluo por enquanto', 'Delivery, lazer, compras e assinaturas aparecem aqui.')}
      </div>
      <div class="card s6">
        <div class="c-head"><h2>Parcelas deste mês</h2></div>
        ${parcs.length ? `<div class="list">${parcs.map(x => `<div class="li" data-act="f-edit" data-id="${x.tx.id}"><span class="f-ic saida">${ic('cartao')}</span>
          <div class="li-main"><div class="li-title">${esc(x.tx.title)}</div><div class="li-meta"><span>Parcela ${x.p.k} de ${x.p.n}</span><span>${esc(x.card?.title || '')}</span>${x.paid ? '<span class="tag ok">Abatida</span>' : '<span class="tag">Na fatura</span>'}${x.p.k < x.p.n ? `<span>Faltam ${esc(F.brl(x.left))}</span>` : '<span>Última parcela</span>'}</div></div>
          <b class="amt">${esc(F.brl(x.p.value))}</b></div>`).join('')}</div>`
        : ui.empty('cartao', 'Sem parcelas neste mês', 'Compras parceladas nos cartões aparecem aqui, com a parcela abatida.')}
      </div>
      ${cur ? `<div class="card s12">
        <div class="c-head"><h2>Próximos pagamentos</h2><span class="sp"></span><button class="lnk" data-act="f-tab" data-v="cartoes">Faturas</button></div>
        ${up.length ? `<div class="list">${up.map(u => `<div class="li${u.late ? ' late' : ''}"><span class="f-ic ${u.kind === 'inv' ? 'card' : 'bill'}">${ic(u.kind === 'inv' ? 'cartao' : 'conta')}</span>
          <div class="li-main"><div class="li-title">${esc(u.title)}</div><div class="li-meta"><span class="due${u.late ? ' late' : u.date === today() ? ' now' : ''}">${ic('relogio')}${esc(u.late ? 'Venceu ' + fmtDay(u.date).toLowerCase() : fmtDay(u.date))}</span><span>${esc(u.sub)}</span></div></div>
          <b class="amt">${esc(F.brl(u.value))}</b>
          <button class="btn sm" data-act="${u.kind === 'inv' ? 'f-inv' : 'f-bill-pay'}" data-card="${u.card?.id || ''}" data-id="${u.bill?.id || ''}" data-k="${u.k}">Paguei</button></div>`).join('')}</div>`
        : ui.empty('check', 'Nada a pagar nos próximos dias', 'Faturas e contas mensais aparecem aqui antes de vencer.')}
      </div>` : ''}
    </section>`;
}
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
function txRowMini(x) {
  return `<div class="li" data-act="f-edit" data-id="${x.tx.id}"><div class="li-main"><div class="li-title">${esc(x.tx.title)}</div><div class="li-meta"><span>${esc(fmtDay(x.tx.date))}</span><span>${esc(x.tx.cat)}</span>${x.parc ? `<span>Parcela ${x.parc.k}/${x.parc.n}</span>` : ''}</div></div><b class="amt">${esc(F.brl(x.value))}</b></div>`;
}

function lancamentos() {
  let a, b, label;
  if (period === 'dia') { a = b = ref; label = `${fmtDay(ref)}${['Hoje', 'Ontem', 'Amanhã'].includes(fmtDay(ref)) ? ', ' + fmtLong(ref).split(', ')[1] : ''}`; }
  else if (period === 'semana') { [a, b] = F.weekRange(ref); const A = parseISO(a), Bd = parseISO(b); label = `${A.getDate()} ${MOS[A.getMonth()]} a ${Bd.getDate()} ${MOS[Bd.getMonth()]}`; }
  else { a = `${F.monthKey(ref)}-01`; b = F.dayOf(F.monthKey(ref), 31); label = F.monthLabel(F.monthKey(ref)); }
  const all = F.txBetween(a, b), list = kind ? all.filter(x => x.type === kind) : all;
  const s = F.sumTx(all);
  const days = new Map();
  for (const tx of list) (days.get(tx.date) || days.set(tx.date, []).get(tx.date)).push(tx);
  return `
    <div class="toolbar ftool">
      <div class="seg">${[['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês']].map(([v, l]) => `<button type="button" class="${v === period ? 'on' : ''}" data-act="f-period" data-v="${v}">${l}</button>`).join('')}</div>
      ${monthNav(label, 'f-ref')}
    </div>
    ${statLine([['Recebido', F.brl(s.inc), 'pos'], ['Gasto', F.brl(s.out)], ['Saldo', F.brl(s.bal), s.bal < 0 ? 'neg' : '']])}
    <div class="filters fkind">${[['', 'Tudo'], ['saida', 'Gastos'], ['entrada', 'Recebimentos']].map(([v, l]) => `<button class="fchip${v === kind ? ' on' : ''}" data-act="f-kind" data-v="${v}">${l}</button>`).join('')}</div>
    ${list.length ? [...days].map(([d, items]) => {
      const ds = F.sumTx(items);
      return `<section class="card fday"><h3><span>${esc(fmtDay(d))}${period !== 'dia' ? ` · ${esc(fmtLong(d).split(', ')[0].toLowerCase())}` : ''}</span><small>${ds.inc ? `<em class="pos">+ ${esc(F.brl(ds.inc))}</em>` : ''}${ds.out ? `<em>− ${esc(F.brl(ds.out))}</em>` : ''}</small></h3><div class="list">${items.map(tx => txRow(tx)).join('')}</div></section>`;
    }).join('') : `<div class="card">${ui.empty('financas', 'Nada registrado', period === 'dia' ? 'Nenhum gasto ou recebimento neste dia.' : 'Nenhum lançamento neste período.', `<button class="btn pri" data-act="f-new" data-type="saida">${ic('mais')}Registrar gasto</button>`)}</div>`}
    ${list.some(x => x.card) ? '<p class="hint fnote">Aqui, compras no cartão contam pela data da compra, com o valor total. No Resumo, elas contam pela parcela, no mês em que a fatura vence (quando o dinheiro sai). Por isso os totais podem ser diferentes.</p>' : ''}`;
}

function cartoes() {
  const S = store.st();
  const owe = F.owed(F.addMonths(F.thisMonth(), 1));
  const totalOwe = F.r2(owe.reduce((a, x) => a + x.total, 0));
  return `
    <section class="card">
      <div class="c-head"><h2>Quanto você deve a cada pessoa</h2><span class="sp"></span><b class="amt">${esc(F.brl(totalOwe))}</b></div>
      <div class="owe">${owe.map(o => `<div class="ow"><span class="av">${esc(o.card.owner.slice(0, 1).toUpperCase())}</span><div><b>${esc(o.card.owner)}</b><small>${o.invs.length ? o.invs.map(iv => `${F.monthLabel(iv.k, true)}: ${F.brl(iv.total)}`).join(' · ') : 'Nada em aberto'}</small></div><b class="amt">${esc(F.brl(o.total))}</b></div>`).join('') || '<p class="muted">Nenhum cartão cadastrado.</p>'}</div>
      <p class="hint fnote">Soma das faturas ainda não pagas, até a do mês que vem. Marque “Paguei” quando acertar com a pessoa.</p>
    </section>
    <div class="toolbar ftool"><span class="muted">Faturas com vencimento em</span>${monthNav(F.monthLabel(month))}<span class="sp"></span><button class="btn sm" data-act="f-card-new">${ic('mais')}Cartão</button></div>
    <div class="fcards">${S.cards.map(c => {
      const iv = F.invoice(c.id, month);
      const closed = today() >= iv.close;
      const st = iv.paid ? ['ok', 'Paga'] : iv.due < today() && iv.total ? ['bad', 'Vencida'] : closed ? ['warn', 'Fechada'] : ['', 'Aberta'];
      return `<article class="card fcard">
        <div class="fc-top"><span class="f-ic card">${ic('cartao')}</span><div><h3>${esc(c.title)}</h3><small>Vence dia ${c.due} · fecha ${esc(fmtDay(iv.close).toLowerCase())}${c.close ? '' : ' (estimado)'}</small></div><span class="sp"></span><button class="icon-btn sm" data-act="f-card-edit" data-id="${c.id}" aria-label="Editar ${esc(c.title)}">${ic('editar')}</button></div>
        <div class="fc-sum"><div><small>Sua parte na fatura de ${esc(F.monthLabel(month, true))}</small><b>${esc(F.brl(iv.total))}</b></div><span class="tag ${st[0]}">${st[1]}</span></div>
        ${iv.items.length ? `<div class="list">${iv.items.map(x => `<div class="li" data-act="f-edit" data-id="${x.tx.id}"><div class="li-main"><div class="li-title">${esc(x.tx.title)}</div><div class="li-meta"><span>${esc(fmtDay(x.tx.date))}</span>${x.n > 1 ? `<span>Parcela ${x.k}/${x.n}</span>` : ''}</div></div><b class="amt">${esc(F.brl(x.value))}</b></div>`).join('')}</div>` : `<p class="muted fpar">Nenhuma compra sua nesta fatura.</p>`}
        ${iv.total ? `<button class="btn ${iv.paid ? '' : 'pri'} sm fc-pay" data-act="f-inv" data-card="${c.id}" data-k="${month}">${iv.paid ? 'Desmarcar pagamento' : `Paguei ${esc(F.brl(iv.total))} para ${esc(F.toOwner(c))}`}</button>` : ''}
      </article>`;
    }).join('')}</div>`;
}

function contas() {
  const list = F.billsOf(month);
  const paid = F.r2(list.filter(x => x.paid).reduce((a, x) => a + x.b.amount, 0));
  const open = F.r2(list.filter(x => !x.paid).reduce((a, x) => a + x.b.amount, 0));
  return `
    <div class="toolbar ftool">${monthNav(F.monthLabel(month))}<span class="sp"></span><button class="btn sm pri" data-act="f-bill-new">${ic('mais')}Conta mensal</button></div>
    ${statLine([['Pagas', F.brl(paid), 'pos'], ['A pagar', F.brl(open)], ['Total', F.brl(paid + open)]])}
    <section class="card">${list.length ? `<div class="list">${list.map(x => `<div class="li${x.late ? ' late' : ''}">
      <span class="f-ic bill">${ic('conta')}</span>
      <div class="li-main" data-act="f-bill-edit" data-id="${x.b.id}"><div class="li-title">${esc(x.b.title)}</div><div class="li-meta"><span class="due${x.late ? ' late' : x.soon ? ' now' : ''}">${ic('relogio')}Dia ${x.b.day}</span><span>${esc(x.b.cat)}</span>${x.paid ? '<span class="tag ok">Paga</span>' : x.late ? '<span class="tag bad">Atrasada</span>' : ''}</div></div>
      <b class="amt">${esc(F.brl(x.b.amount))}</b>
      <button class="chk${x.paid ? ' on' : ''}" data-act="f-bill-pay" data-id="${x.b.id}" data-k="${month}" aria-label="${x.paid ? 'Desmarcar' : 'Marcar como paga'} ${esc(x.b.title)}">${ic('check')}</button></div>`).join('')}</div>`
    : ui.empty('conta', 'Nenhuma conta mensal', 'Cadastre aluguel, internet, celular e outras contas que se repetem todo mês.', `<button class="btn pri" data-act="f-bill-new">${ic('mais')}Conta mensal</button>`)}</section>
    <p class="hint fnote">Ao marcar uma conta como paga, o Norte registra o gasto no dia.</p>`;
}

function saldos() {
  const S = store.st(), t = F.accountTotals();
  return `
    <div class="toolbar ftool"><span class="sp"></span><button class="btn sm pri" data-act="f-acct-new">${ic('mais')}Conta ou investimento</button></div>
    ${statLine([['Conta e dinheiro', F.brl(t.corrente)], ['Investimentos', F.brl(t.invest), 'pos'], ['Total', F.brl(t.total)]])}
    <section class="card">${S.accounts.length ? `<div class="list">${S.accounts.map(a => {
      const h = a.hist || [], prev = h.length > 1 ? h[h.length - 2].v : null, d = prev === null ? null : F.r2(a.balance - prev);
      return `<div class="li facct" data-act="f-acct-edit" data-id="${a.id}"><span class="f-ic ${a.kind === 'investimento' || a.kind === 'poupanca' ? 'entrada' : 'bill'}">${ic(a.kind === 'investimento' || a.kind === 'poupanca' ? 'cofre' : 'financas')}</span>
        <div class="li-main"><div class="li-title">${esc(a.title)}</div><div class="li-meta"><span>${esc(F.ACCT_KINDS[a.kind])}</span><span>Atualizado ${esc(relTime(a.updated))}</span>${d ? `<span class="${d > 0 ? 'pos' : 'neg'}">${d > 0 ? '+' : '−'} ${esc(F.brl(Math.abs(d)))}</span>` : ''}</div></div>
        <b class="amt">${esc(F.brl(a.balance))}</b><button class="btn sm" data-act="f-bal" data-id="${a.id}">Atualizar</button></div>`;
    }).join('')}</div>` : ui.empty('cofre', 'Nenhum saldo registrado', 'Registre o saldo da conta corrente e dos investimentos para acompanhar o total.', `<button class="btn pri" data-act="f-acct-new">${ic('mais')}Adicionar</button>`)}</section>
    <p class="hint fnote">Dica: diga ao assessor “saldo da conta 1.250” ou “investimentos 7 mil” para atualizar.</p>`;
}

// ---------- Página
function paint() {
  if (!viewEl) return;
  const S = store.st();
  const body = { resumo, lanc: lancamentos, cartoes, contas, saldos }[tab]();
  viewEl.innerHTML = `<div class="fin">
    <header class="ph"><div><h1>Finanças</h1>${tab === 'resumo' ? `<div class="ph-sub">${monthNav(F.monthLabel(month))}</div>` : `<p>${esc(fmtLong(today()))}</p>`}</div>
      <div class="acts"><button class="btn" data-act="f-new" data-type="entrada">${ic('entrada')}Recebimento</button><button class="btn pri" data-act="f-new" data-type="saida">${ic('saida')}Gasto</button></div></header>
    <form class="fquick" id="fquick">${ic('assessor')}<input id="fq" placeholder="Ex.: mercado 45 pix · tênis 300 3x cartão da mãe" autocomplete="off" enterkeyhint="send" aria-label="Registrar por frase"><button class="send" aria-label="Registrar">${ic('enviar')}</button></form>
    ${S.fin.demo ? `<p class="demo">Estes valores são de exemplo. Seus cartões (mãe, padrasto e namorada) já estão cadastrados. <button data-act="f-clear-demo">Apagar exemplos e começar</button></p>` : ''}
    <div class="scroll ftabs"><div class="seg">${TABS.map(([v, l]) => `<button type="button" class="${v === tab ? 'on' : ''}" data-act="f-tab" data-v="${v}">${l}</button>`).join('')}</div></div>
    <div class="fbody">${body}</div></div>`;
  viewEl.querySelector('#fquick').addEventListener('submit', e => { e.preventDefault(); quick(viewEl.querySelector('#fq').value); });
}

// Frase digitada na barra rápida: lança direto quando entende tudo; se faltar algo, abre o formulário já preenchido
function quick(text) {
  if (!text.trim()) return;
  const inp = viewEl?.querySelector('#fq');
  const many = F.splitBalances(text);
  if (many) {
    if (inp) inp.value = '';
    const done = many.map(p => applyBalance(F.parse(p), true));
    ui.toast(`Saldos atualizados: ${done.map(a => `${a.title} ${F.brl(a.balance)}`).join(' · ')}`);
    return;
  }
  const r = F.parse(text, { loose: true });
  if (r && r.action.startsWith('q-')) { import('./assessor.js').then(m => { m.default.ask(text); location.hash = 'assessor'; }); return; }
  if (inp) inp.value = '';
  if (!r || r.action === 'ask-amount') { editTx(null, { type: /receb|ganh|entrou|caiu/i.test(text) ? 'entrada' : 'saida', title: text }); return; }
  if (r.action === 'tx') {
    const preset = { ...r, amount: r.amount ?? '', card: r.card || '', ess: null };
    if (r.needsAmount) { editTx(null, preset); ui.toast('Falta o valor. O resto já está preenchido.'); return; }
    if (r.needsCard) { editTx(null, { ...preset, method: 'cartao' }); ui.toast('Em qual cartão? Escolha no formulário.'); return; }
    afterAdd(F.addTx(r));
  } else if (r.action === 'goal') { F.setGoal(r.value); ui.toast(`Meta de economia: ${F.brl(r.value)} por mês`); }
  else if (r.action === 'balance') { applyBalance(r); }
  else if (r.action === 'bill') { const b = store.add('bill', { title: r.title, amount: F.r2(r.amount), day: r.day, cat: r.cat, start: F.thisMonth() }); ui.toast(`Conta mensal “${b.title}” criada, todo dia ${b.day}`); }
}
export function applyBalance(r, quiet) {
  let a = r.acct;
  if (!a) a = store.add('acct', { title: r.name, kind: r.kind, balance: 0, updated: Date.now(), hist: [] });
  F.setBalance(a.id, r.value);
  if (!quiet) ui.toast(`Saldo de “${a.title}”: ${F.brl(r.value)}`);
  return a;
}
function afterAdd(tx) {
  const c = tx.card && cardOf(tx.card);
  // Mostra como a frase foi entendida, para conferir na hora
  const msg = tx.type === 'entrada'
    ? `Recebimento registrado: ${F.brl(tx.amount)} · ${tx.title} · ${F.METHODS[tx.method]}`
    : `Gasto registrado: ${F.brl(tx.amount)} · ${tx.title} · ${tx.cat} · ${c ? `${c.title}${tx.parc > 1 ? ` em ${tx.parc}x de ${F.brl(F.installments(tx)[0].value)}` : ''}` : F.METHODS[tx.method]}${tx.date !== today() ? ` · ${fmtDay(tx.date).toLowerCase()}` : ''}`;
  ui.toast(msg, { action: 'Desfazer', onAction: () => store.remove('tx', tx.id), ms: 6000 });
  const w = warnFor(tx);
  if (w) setTimeout(() => ui.toast(w, { ms: 7000 }), 400);
}
// Aviso quando um gasto não essencial atrapalha a meta
export function warnFor(tx) {
  if (tx.type !== 'saida' || tx.ess) return '';
  const g = F.goalStatus();
  if (!g.goal || !g.m.inc) return '';
  if (g.free < 0) return `Atenção: com este gasto, faltam ${F.brl(-g.free)} para guardar ${F.brl(g.goal)} este mês.`;
  if (g.perDay < 30) return `Cuidado: para manter a meta, sobram ${F.brl(g.perDay)} por dia até o fim do mês.`;
  return '';
}

// ---------- Editores
export function editTx(id, preset = {}) {
  const S = store.st();
  const tx = id ? store.find('tx', id) : null;
  const v = tx ? { ...tx } : { type: 'saida', amount: '', title: '', date: today(), cat: '', method: 'pix', card: '', parc: 1, from: '', ess: null, notes: '', ...preset };
  if (!tx && preset.amount) v.amount = preset.amount;
  const opts = (arr, sel) => arr.map(o => { const [val, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}"${String(val) === String(sel ?? '') ? ' selected' : ''}>${esc(l)}</option>`; }).join('');
  const body = `<form class="form" id="txf" novalidate>
    <div class="fld"><label>Tipo</label><div class="seg" role="radiogroup">${[['saida', 'Gasto'], ['entrada', 'Recebimento']].map(([val, l]) => `<label><input type="radio" name="type" value="${val}"${val === v.type ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
    <div class="fld half"><label for="t-amount">Valor (R$)</label><input id="t-amount" name="amount" inputmode="decimal" placeholder="0,00" value="${v.amount === '' ? '' : esc(String(v.amount).replace('.', ','))}" required autofocus></div>
    <div class="fld half"><label for="t-date">Data</label><input id="t-date" name="date" type="date" value="${esc(v.date)}" required></div>
    <div class="fld"><label for="t-title">Descrição</label><input id="t-title" name="title" value="${esc(v.title)}" placeholder="Mercado, almoço, pagamento do cliente…"></div>
    <div class="fld half" data-only="entrada"><label for="t-from">De onde veio</label><input id="t-from" name="from" value="${esc(v.from)}" placeholder="Quem pagou ou a origem"></div>
    <div class="fld half"><label for="t-cat">Categoria</label><select id="t-cat" name="cat"></select></div>
    <div class="fld half"><label for="t-method">Forma</label><select id="t-method" name="method"></select></div>
    <div class="fld half" data-only="cartao"><label for="t-card">Cartão</label><select id="t-card" name="card">${opts(S.cards.map(c => [c.id, c.title]), v.card)}</select></div>
    <div class="fld half" data-only="cartao"><label for="t-parc">Parcelas</label><input id="t-parc" name="parc" type="number" min="1" max="48" step="1" value="${esc(v.parc || 1)}"></div>
    <div class="fld" data-only="saida"><label>Este gasto era necessário?</label><div class="seg" role="radiogroup"><label><input type="radio" name="ess" value="1"${v.ess === true ? ' checked' : ''}><span>Essencial</span></label><label><input type="radio" name="ess" value="0"${v.ess === false ? ' checked' : ''}><span>Não essencial</span></label><label><input type="radio" name="ess" value=""${v.ess === null || v.ess === undefined ? ' checked' : ''}><span>Pela categoria</span></label></div></div>
    <div class="fld"><label for="t-notes">Observação</label><input id="t-notes" name="notes" value="${esc(v.notes || '')}" placeholder="Opcional"></div>
    <p class="hint" id="t-info" style="text-align:left;margin:0"></p></form>`;
  const foot = `${tx ? `<button class="btn ghost danger" data-del type="button">${ic('lixo')}<span>Excluir</span></button>` : ''}<span class="sp"></span><button class="btn ghost" data-close type="button">Cancelar</button><button class="btn pri" type="submit" form="txf">${tx ? 'Salvar' : 'Registrar'}</button>`;
  ui.modal({
    title: tx ? 'Editar lançamento' : v.type === 'entrada' ? 'Novo recebimento' : 'Novo gasto', body, foot,
    onMount(el, close) {
      const f = el.querySelector('form'), q = s => f.querySelector(s);
      const sync = (keep) => {
        const type = f.elements.type.value;
        const catSel = q('#t-cat'), mSel = q('#t-method');
        const cur = keep ? (catSel.value || v.cat) : '';
        catSel.innerHTML = opts(['', ...(type === 'entrada' ? F.CATS_IN : F.CATS_OUT)].map(c => c ? c : ['', 'Automática']), cur && (type === 'entrada' ? F.CATS_IN : F.CATS_OUT).includes(cur) ? cur : '');
        const curM = mSel.value || v.method;
        const ms = Object.entries(F.METHODS).filter(([k]) => type === 'saida' || !['cartao', 'debito', 'boleto'].includes(k));
        mSel.innerHTML = opts(ms, ms.some(([k]) => k === curM) ? curM : 'pix');
        const card = type === 'saida' && mSel.value === 'cartao';
        f.querySelectorAll('[data-only]').forEach(x => { x.hidden = !({ entrada: type === 'entrada', saida: type === 'saida', cartao: card })[x.dataset.only]; });
        info();
      };
      const info = () => {
        const out = q('#t-info');
        const amount = F.parseMoney(q('#t-amount').value);
        if (f.elements.type.value !== 'saida' || q('#t-method').value !== 'cartao' || !(amount > 0)) { out.textContent = ''; return; }
        const card = S.cards.find(c => c.id === q('#t-card').value); if (!card) { out.textContent = ''; return; }
        const n = Math.max(1, Number(q('#t-parc').value) || 1);
        const first = F.invoiceOf(card, q('#t-date').value || today());
        out.textContent = `${n > 1 ? `${n}x de ${F.brl(amount / n)}. ` : ''}Entra na fatura de ${F.monthLabel(first).toLowerCase()} (vence dia ${card.due}), na parte que você deve para ${F.toOwner(card)}.`;
      };
      f.addEventListener('change', e => sync(e.target.name !== 'type'));
      f.addEventListener('input', info);
      sync(true);
      if (v.cat) q('#t-cat').value = v.cat;
      f.addEventListener('submit', e => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(f).entries());
        const amount = F.parseMoney(d.amount);
        if (!(amount > 0)) { q('#t-amount').classList.add('bad'); q('#t-amount').focus(); return; }
        const data = { type: d.type, amount: F.r2(amount), title: d.title.trim() || (d.type === 'entrada' ? (d.from ? `Recebido de ${d.from.trim()}` : 'Recebimento') : 'Gasto'), date: d.date || today(), cat: d.cat || F.guessCat(`${d.title} ${d.from || ''}`, d.type), method: d.method, card: d.method === 'cartao' ? d.card : null, parc: d.method === 'cartao' ? Number(d.parc) || 1 : 1, from: d.type === 'entrada' ? (d.from || '').trim() : '', notes: d.notes || '' };
        data.ess = d.type === 'entrada' ? true : d.ess === '' || d.ess === undefined ? !F.NONESSENTIAL.includes(data.cat) : d.ess === '1';
        if (tx) { const keepPv = tx.pv && data.amount === tx.amount && data.parc === tx.parc && data.card === tx.card; store.update('tx', tx.id, { ...data, title: cap(data.title), pv: keepPv ? tx.pv : null }); ui.toast('Lançamento atualizado'); }
        else { const n = F.addTx(data); afterAdd(n); }
        close();
      });
      el.querySelector('[data-del]')?.addEventListener('click', () => { close(); delWithUndo('tx', tx.id, 'Lançamento excluído'); });
    },
  });
}
function delWithUndo(k, id, text) {
  const undo = store.remove(k, id);
  if (undo) ui.toast(text, { action: 'Desfazer', onAction: undo, ms: 6000 });
}
export function editCard(id) {
  const c = id ? store.find('card', id) : null;
  const v = c || { title: '', owner: '', due: 10, close: '', alias: [] };
  ui.formModal({
    title: c ? 'Editar cartão' : 'Novo cartão',
    fields: [
      { id: 'owner', label: 'Dono do cartão', value: v.owner, required: true, autofocus: !c, placeholder: 'Mãe, padrasto, namorada…', half: true },
      { id: 'title', label: 'Nome', value: v.title, placeholder: 'Cartão da mãe', half: true },
      { id: 'due', label: 'Dia do vencimento', type: 'number', value: v.due, min: 1, step: 1, half: true, required: true },
      { id: 'close', label: 'Dia do fechamento', type: 'number', value: v.close || '', min: 1, step: 1, half: true, hint: 'Vazio: 7 dias antes do vencimento' },
      { id: 'alias', label: 'Outros nomes para o assessor', value: (v.alias || []).join(', '), placeholder: 'Ex.: mae, minha mãe', hint: 'Separe por vírgula' },
    ],
    submit: c ? 'Salvar' : 'Adicionar cartão',
    del: c && { label: 'Excluir', onClick: () => delWithUndo('card', c.id, 'Cartão excluído') },
    onSubmit(d) {
      const due = Number(d.due), close = d.close ? Number(d.close) : null;
      if (!(due >= 1 && due <= 31) || (close && !(close >= 1 && close <= 31))) { ui.toast('Use dias entre 1 e 31'); return false; }
      const owner = d.owner.trim();
      const data = { owner, title: d.title.trim() || `Cartão de ${owner.toLowerCase()}`, name: (d.title.trim() || `cartão de ${owner}`).toLowerCase(), due, close, alias: d.alias.split(',').map(x => x.trim()).filter(Boolean) };
      if (c) { store.update('card', c.id, data); ui.toast('Cartão atualizado'); }
      else { store.add('card', data); ui.toast('Cartão adicionado'); }
    },
  });
}
export function editBill(id) {
  const b = id ? store.find('bill', id) : null;
  const v = b || { title: '', amount: '', day: 10, cat: 'Contas da casa' };
  ui.formModal({
    title: b ? 'Editar conta mensal' : 'Nova conta mensal',
    fields: [
      { id: 'title', label: 'Conta', value: v.title, required: true, autofocus: !b, placeholder: 'Aluguel, internet, luz…' },
      { id: 'amount', label: 'Valor (R$)', type: 'number', value: v.amount, step: '0.01', min: 0, half: true, required: true },
      { id: 'day', label: 'Dia do vencimento', type: 'number', value: v.day, min: 1, step: 1, half: true, required: true },
      { id: 'cat', label: 'Categoria', type: 'select', value: v.cat, options: F.CATS_OUT },
    ],
    submit: b ? 'Salvar' : 'Adicionar conta',
    del: b && { label: 'Excluir', onClick: () => delWithUndo('bill', b.id, 'Conta mensal excluída') },
    onSubmit(d) {
      const amount = F.parseMoney(d.amount), day = Number(d.day);
      if (!(amount > 0) || !(day >= 1 && day <= 31)) { ui.toast('Confira o valor e o dia'); return false; }
      const data = { title: cap(d.title.trim()), amount: F.r2(amount), day, cat: d.cat };
      if (b) { store.update('bill', b.id, data); ui.toast('Conta atualizada'); }
      else { store.add('bill', { ...data, start: F.thisMonth() }); ui.toast('Conta mensal adicionada'); }
    },
  });
}
export function editAcct(id) {
  const a = id ? store.find('acct', id) : null;
  const v = a || { title: '', kind: 'corrente', balance: '' };
  ui.formModal({
    title: a ? 'Editar conta' : 'Nova conta ou investimento',
    fields: [
      { id: 'title', label: 'Nome', value: v.title, required: true, autofocus: !a, placeholder: 'Nubank, Inter, Tesouro…' },
      { id: 'kind', label: 'Tipo', type: 'select', value: v.kind, options: Object.entries(F.ACCT_KINDS), half: true },
      { id: 'balance', label: 'Saldo atual (R$)', type: 'number', value: v.balance, step: '0.01', half: true, required: true },
    ],
    submit: a ? 'Salvar' : 'Adicionar',
    del: a && { label: 'Excluir', onClick: () => delWithUndo('acct', a.id, 'Conta excluída') },
    onSubmit(d) {
      const bal = F.parseMoney(d.balance);
      if (!Number.isFinite(bal)) { ui.toast('Informe o saldo'); return false; }
      if (a) { store.update('acct', a.id, { title: d.title.trim(), kind: d.kind }, false); if (bal !== a.balance) F.setBalance(a.id, bal); ui.toast('Conta atualizada'); }
      else { const n = store.add('acct', { title: d.title.trim(), kind: d.kind, balance: 0, updated: Date.now(), hist: [] }); F.setBalance(n.id, bal); ui.toast('Conta adicionada'); }
    },
  });
}
function balanceModal(id) {
  const a = store.find('acct', id); if (!a) return;
  ui.formModal({
    title: `Saldo de ${a.title}`,
    fields: [{ id: 'balance', label: 'Saldo de hoje (R$)', type: 'number', value: a.balance, step: '0.01', required: true, autofocus: true, hint: `Último registro: ${F.brl(a.balance)}, ${relTime(a.updated)}` }],
    submit: 'Atualizar',
    onSubmit(d) { const v = F.parseMoney(d.balance); if (!Number.isFinite(v)) return false; F.setBalance(a.id, v); ui.toast('Saldo atualizado'); },
  });
}
function goalModal() {
  const g = store.st().fin.goal;
  const avgInc = F.r2([1, 2, 3].map(i => F.monthTotals(F.addMonths(F.thisMonth(), -i)).inc).reduce((a, b) => a + b, 0) / 3);
  ui.formModal({
    title: 'Meta de economia',
    fields: [{ id: 'goal', label: 'Quanto quer guardar por mês (R$)', type: 'number', value: g || '', step: '0.01', min: 0, autofocus: true, hint: avgInc ? `Você recebeu em média ${F.brl(avgInc)} nos últimos 3 meses. 10% seria ${F.brl(avgInc * .1)}; 20%, ${F.brl(avgInc * .2)}.` : 'Deixe vazio para remover a meta.' }],
    submit: 'Salvar meta',
    onSubmit(d) { F.setGoal(d.goal); ui.toast(d.goal ? `Meta: guardar ${F.brl(F.parseMoney(d.goal))} por mês` : 'Meta removida'); },
  });
}

export default {
  title: 'Finanças', short: 'Finanças', keys: 'dinheiro gastos recebimentos cartao fatura parcelas saldo investimentos economia orcamento pix',
  render(view) { viewEl = view; paint(); },
  onChange() { const y = viewEl?.scrollTop || 0; const v = viewEl?.querySelector('#fq')?.value || ''; paint(); if (viewEl) { viewEl.scrollTop = y; const i = viewEl.querySelector('#fq'); if (i && v) i.value = v; } },
  destroy() { viewEl = null; },
  open(t) { if (t) tab = t; },
  onClick(act, el) {
    switch (act) {
      case 'f-tab': tab = el.dataset.v; paint(); viewEl.scrollTop = 0; return true;
      case 'f-month': month = F.addMonths(month, Number(el.dataset.d)); paint(); return true;
      case 'f-period': period = el.dataset.v; paint(); return true;
      case 'f-ref': {
        const d = Number(el.dataset.d);
        ref = period === 'dia' ? addDays(ref, d) : period === 'semana' ? addDays(ref, 7 * d) : `${F.addMonths(F.monthKey(ref), d)}-01`;
        paint(); return true;
      }
      case 'f-kind': kind = el.dataset.v; paint(); return true;
      case 'f-new': editTx(null, { type: el.dataset.type }); return true;
      case 'f-edit': editTx(el.dataset.id); return true;
      case 'f-goal': goalModal(); return true;
      case 'f-inv': { const paid = F.toggleInvoice(el.dataset.card, el.dataset.k); ui.toast(paid ? 'Fatura marcada como paga' : 'Pagamento desmarcado'); return true; }
      case 'f-bill-pay': { const paid = F.payBill(el.dataset.id, el.dataset.k); ui.toast(paid ? 'Conta paga e registrada nos gastos' : 'Pagamento desmarcado'); return true; }
      case 'f-bill-new': editBill(); return true;
      case 'f-bill-edit': editBill(el.dataset.id); return true;
      case 'f-card-new': editCard(); return true;
      case 'f-card-edit': editCard(el.dataset.id); return true;
      case 'f-acct-new': editAcct(); return true;
      case 'f-acct-edit': editAcct(el.dataset.id); return true;
      case 'f-bal': balanceModal(el.dataset.id); return true;
      case 'f-clear-demo':
        ui.confirmBox({ title: 'Apagar os exemplos?', text: 'Os lançamentos, contas mensais e saldos de exemplo serão apagados. Seus três cartões continuam cadastrados.', ok: 'Apagar exemplos', danger: true })
          .then(ok => { if (ok) { store.commit(s => { F.purgeDemo(s); }, ['financas', 'Apagou os dados de exemplo das finanças']); ui.toast('Pronto. Agora é só registrar seus gastos e recebimentos.'); } });
        return true;
    }
  },
};
