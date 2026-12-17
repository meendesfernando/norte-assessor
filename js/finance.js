// Finanças: lançamentos, cartões de terceiros com faturas e parcelas, contas mensais,
// saldos, meta de economia e o intérprete de frases como "gastei 35 no ifood no pix".
import * as store from './store.js';
import { today, addDays, parseISO, iso, norm, cap, weekStart, MO, pad } from './util.js';

// ---------- Constantes
export const CATS_OUT = ['Alimentação', 'Mercado', 'Delivery', 'Transporte', 'Moradia', 'Contas da casa', 'Saúde', 'Educação', 'Lazer', 'Compras', 'Assinaturas', 'Cuidados pessoais', 'Presentes', 'Outros'];
export const CATS_IN = ['Salário', 'Serviços e freelas', 'Vendas', 'Reembolso', 'Rendimentos', 'Presente', 'Outros'];
export const NONESSENTIAL = ['Delivery', 'Lazer', 'Compras', 'Assinaturas', 'Presentes'];
export const METHODS = { pix: 'Pix', transferencia: 'Transferência', dinheiro: 'Dinheiro', debito: 'Débito', cartao: 'Cartão', boleto: 'Boleto' };
export const ACCT_KINDS = { corrente: 'Conta corrente', investimento: 'Investimento', poupanca: 'Poupança', carteira: 'Dinheiro em mãos' };

// Palavras que indicam a categoria de um gasto ou recebimento
// Palavras inteiras (aceita plural); a ordem importa: a primeira que casar vence
const W = list => new RegExp(`(?:^|[^a-z0-9])(?:${list})(?:s|es)?(?=[^a-z0-9]|$)`);
const CAT_WORDS = [
  ['Compras', W('mercado livre|roupa|tenis|sapato|camisa|camiseta|calca|bermuda|loja|shopping|shopee|amazon|shein|magalu|eletronico|fone|celular novo|relogio|mochila')],
  ['Delivery', W('ifood|i food|rappi|delivery|ze delivery|aiqfome|pedido')],
  ['Mercado', W('mercado|supermercado|feira|hortifruti|atacadao|atacado|acougue|padaria|sacolao')],
  ['Alimentação', W('almoco|janta|jantar|lanche|cafe|restaurante|comida|pizza|hamburguer|burger|marmita|salgado|sorvete|acai|esfiha|pastel|refeicao')],
  ['Transporte', W('uber|99|99pop|onibus|metro|gasolina|combustivel|etanol|estacionamento|pedagio|passagem|taxi|carro|moto|oficina|bilhete')],
  ['Moradia', W('aluguel|condominio|iptu|reforma|movel|moveis')],
  ['Contas da casa', W('luz|energia|agua|internet|gas|telefone|plano de celular|conta de luz|conta de agua|wifi')],
  ['Saúde', W('farmacia|remedio|medico|consulta|exame|dentista|plano de saude|academia|psicologo|psicologa|terapia|hospital')],
  ['Educação', W('curso|faculdade|livro|escola|mensalidade|apostila|aula|material escolar')],
  ['Assinaturas', W('netflix|spotify|prime video|amazon prime|disney|hbo|max|youtube premium|assinatura|icloud|google one|chatgpt|claude|deezer|globoplay')],
  ['Lazer', W('cinema|show|bar|cerveja|chopp|balada|festa|viagem|passeio|jogo|ingresso|role|boteco|praia')],
  ['Cuidados pessoais', W('cabelo|corte|barbearia|barbeiro|salao|manicure|perfume|cosmetico')],
  ['Presentes', W('presente|lembrancinha')],
];
const IN_WORDS = [
  ['Salário', W('salario|pagamento do mes|holerite|empresa')],
  ['Serviços e freelas', W('cliente|servico|freela|job|projeto|consultoria|atendimento|trabalho')],
  ['Vendas', W('venda|vendi')],
  ['Reembolso', W('reembolso|devolucao|devolveu|estorno')],
  ['Rendimentos', W('rendimento|juros|dividendo|cdb|tesouro')],
  ['Presente', W('presente|mesada')],
];
export const guessCat = (text, type = 'saida') => {
  const n = ' ' + norm(text) + ' ';
  for (const [c, re] of (type === 'entrada' ? IN_WORDS : CAT_WORDS)) if (re.test(n)) return c;
  return 'Outros';
};

// ---------- Formatação
export const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const brlShort = v => {
  const a = Math.abs(v);
  if (a >= 1e6) return `R$ ${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (a >= 1e4) return `R$ ${(v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return `R$ ${Math.round(v).toLocaleString('pt-BR')}`;
};
export const r2 = v => Math.round(Number(v) * 100) / 100;
export const parseMoney = s => {
  if (typeof s === 'number') return s;
  let t = String(s || '').replace(/[R$\s]/gi, '');
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/\.\d{3}(\.|$)/.test(t)) t = t.replace(/\./g, '');
  else t = t.replace(',', '.');
  const v = Number(t);
  return Number.isFinite(v) ? v : NaN;
};

// ---------- Meses (chave AAAA-MM)
export const monthKey = d => String(d).slice(0, 7);
export const thisMonth = () => monthKey(today());
export const addMonths = (k, n) => { const [y, m] = k.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
export const monthLabel = (k, short = false) => { const [y, m] = k.split('-').map(Number); return short ? `${MO[m - 1].slice(0, 3)}` : `${cap(MO[m - 1])} de ${y}`; };
const daysIn = k => { const [y, m] = k.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const dayOf = (k, day) => `${k}-${pad(Math.min(Number(day) || 1, daysIn(k)))}`;
export const inMonth = (d, k) => monthKey(d) === k;

// ---------- Cartões e faturas
// Fechamento: o dia informado ou, se não houver, 7 dias antes do vencimento.
export const dueDate = (card, k) => dayOf(k, card.due);
export function closeDate(card, k) {
  const due = dueDate(card, k);
  if (!card.close) return addDays(due, -7);
  const c = Number(card.close);
  return c < Number(card.due) ? dayOf(k, c) : dayOf(addMonths(k, -1), c);
}
// Fatura (mês de vencimento) em que cai uma compra feita na data informada
export function invoiceOf(card, date) {
  let k = monthKey(addMonths(monthKey(date), -1));
  for (let i = 0; i < 4; i++, k = addMonths(k, 1)) if (date < closeDate(card, k)) return k;
  return k;
}
// Parcelas de uma compra no cartão: [{k: nº da parcela, inv: mês da fatura, value}]
export function installments(tx) {
  const card = store.st().cards.find(c => c.id === tx.card);
  if (!card) return [];
  const n = Math.max(1, Number(tx.parc) || 1);
  const first = invoiceOf(card, tx.date);
  // pv: valor exato da parcela, quando informado (evita diferença de centavos)
  const base = tx.pv ? r2(tx.pv) : Math.floor(tx.amount / n * 100) / 100;
  return Array.from({ length: n }, (_, i) => ({ k: i + 1, n, inv: addMonths(first, i), value: i === n - 1 && !tx.pv ? r2(tx.amount - base * (n - 1)) : base }));
}
// "sua mãe", "seu padrasto", "sua namorada"; nomes próprios ficam como estão
export const toOwner = c => {
  const o = String(c?.owner || '').trim(), n = norm(o);
  const REL = { mae: 'sua', pai: 'seu', padrasto: 'seu', madrasta: 'sua', namorada: 'sua', namorado: 'seu', irma: 'sua', irmao: 'seu', tia: 'sua', tio: 'seu', avo: 'sua', esposa: 'sua', marido: 'seu', amiga: 'sua', amigo: 'seu' };
  return REL[n] ? `${REL[n]} ${o.toLowerCase()}` : o;
};
export const invKey = (cardId, k) => `${cardId}|${k}`;
export const invPaid = (cardId, k) => !!store.st().fin.paidInv[invKey(cardId, k)];
export function invoice(cardId, k) {
  const S = store.st();
  const items = [];
  for (const tx of S.tx) {
    if (tx.type !== 'saida' || tx.card !== cardId) continue;
    for (const p of installments(tx)) if (p.inv === k) items.push({ tx, ...p });
  }
  items.sort((a, b) => b.tx.date.localeCompare(a.tx.date));
  const card = S.cards.find(c => c.id === cardId);
  return { card, k, items, total: r2(items.reduce((a, i) => a + i.value, 0)), due: card ? dueDate(card, k) : null, close: card ? closeDate(card, k) : null, paid: invPaid(cardId, k) };
}
// Fatura aberta agora (a próxima a fechar) para um cartão
export const openInvoiceKey = card => invoiceOf(card, today());
// Quanto Fernando deve a cada dono de cartão, nas faturas ainda não pagas até o mês informado
export function owed(upTo = addMonths(thisMonth(), 1)) {
  const S = store.st(), out = [];
  for (const c of S.cards) {
    const invs = [];
    for (let k = addMonths(thisMonth(), -3); k <= upTo; k = addMonths(k, 1)) {
      const iv = invoice(c.id, k);
      if (iv.total > 0 && !iv.paid) invs.push(iv);
    }
    out.push({ card: c, invs, total: r2(invs.reduce((a, i) => a + i.total, 0)) });
  }
  return out;
}

// ---------- Contas mensais
export const billPaid = (b, k) => (store.st().fin.paidBill[`${b.id}|${k}`] || null);
export function billsOf(k) {
  const t = today();
  return store.st().bills.filter(b => !b.start || b.start <= k).map(b => {
    const due = dayOf(k, b.day), paid = billPaid(b, k);
    return { b, due, paid, late: !paid && due < t, soon: !paid && due >= t && due <= addDays(t, 3) };
  }).sort((a, b) => a.due.localeCompare(b.due));
}

// ---------- Totais
// No mês, compras no cartão contam pelo valor da parcela, no mês em que a fatura vence
// (é quando o dinheiro sai). No dia e na semana, contam pela data da compra.
export function monthTotals(k) {
  const S = store.st();
  let inc = 0, cash = 0, cardOut = 0, nonEss = 0;
  const byCat = {}, bySrc = {}, byMethod = {};
  for (const tx of S.tx) {
    if (tx.type === 'entrada') {
      if (!inMonth(tx.date, k)) continue;
      inc += tx.amount;
      const src = tx.from || tx.cat || 'Outros';
      bySrc[src] = (bySrc[src] || 0) + tx.amount;
      byMethod[tx.method] = (byMethod[tx.method] || 0) + tx.amount;
      continue;
    }
    if (tx.card) {
      for (const p of installments(tx)) if (p.inv === k) {
        cardOut += p.value; byCat[tx.cat] = (byCat[tx.cat] || 0) + p.value;
        if (!tx.ess) nonEss += p.value;
      }
    } else if (inMonth(tx.date, k)) {
      cash += tx.amount; byCat[tx.cat] = (byCat[tx.cat] || 0) + tx.amount;
      if (!tx.ess) nonEss += tx.amount;
    }
  }
  const bills = billsOf(k);
  const billsOpen = r2(bills.filter(x => !x.paid).reduce((a, x) => a + x.b.amount, 0));
  const out = r2(cash + cardOut);
  return { k, inc: r2(inc), out, cash: r2(cash), cardOut: r2(cardOut), nonEss: r2(nonEss), billsOpen, bal: r2(inc - out), proj: r2(inc - out - billsOpen), byCat, bySrc, byMethod };
}
// Lançamentos por data (dia ou intervalo)
export function txBetween(a, b) {
  return store.st().tx.filter(x => x.date >= a && x.date <= b).sort((x, y) => y.date.localeCompare(x.date) || (y.created || 0) - (x.created || 0));
}
export function sumTx(list) {
  const inc = list.filter(x => x.type === 'entrada').reduce((a, x) => a + x.amount, 0);
  const out = list.filter(x => x.type === 'saida').reduce((a, x) => a + x.amount, 0);
  return { inc: r2(inc), out: r2(out), bal: r2(inc - out) };
}
export const weekRange = d => { const a = weekStart(d); return [a, addDays(a, 6)]; };

// ---------- Meta de economia e ritmo de gastos
export function goalStatus(k = thisMonth()) {
  const S = store.st(), m = monthTotals(k), goal = S.fin.goal;
  const t = today(), cur = k === thisMonth();
  const left = cur ? daysIn(k) - parseISO(t).getDate() + 1 : 0;
  // Faturas do mês que ainda não fecharam podem receber novas compras; o valor de hoje já está em m.out
  const free = r2(m.inc - m.out - m.billsOpen - (goal || 0));
  const perDay = cur && left > 0 ? r2(free / left) : 0;
  const pct = goal ? Math.max(0, Math.min(100, Math.round(m.proj / goal * 100))) : 0;
  let state = 'none';
  if (goal) state = m.proj >= goal ? 'ok' : m.proj >= goal * .6 ? 'warn' : 'bad';
  return { goal, m, free, perDay, left, pct, state };
}
// Gastos não essenciais do mês, do maior para o menor
export function nonEssentialList(k = thisMonth()) {
  const S = store.st(), out = [];
  for (const tx of S.tx) {
    if (tx.type !== 'saida' || tx.ess) continue;
    if (tx.card) { for (const p of installments(tx)) if (p.inv === k) out.push({ tx, value: p.value, parc: p }); }
    else if (inMonth(tx.date, k)) out.push({ tx, value: tx.amount });
  }
  return out.sort((a, b) => b.value - a.value);
}
// Parcelas abatidas no mês: compras parceladas que têm uma parcela na fatura do mês
export function installmentsOf(k) {
  const S = store.st(), out = [];
  for (const tx of S.tx) {
    if (tx.type !== 'saida' || !tx.card || (Number(tx.parc) || 1) < 2) continue;
    const ps = installments(tx), p = ps.find(x => x.inv === k);
    if (!p) continue;
    const paidCount = ps.filter(x => invPaid(tx.card, x.inv)).length;
    out.push({ tx, p, paid: invPaid(tx.card, k), paidCount, left: r2(ps.filter(x => x.k > p.k).reduce((a, x) => a + x.value, 0)), card: S.cards.find(c => c.id === tx.card) });
  }
  return out.sort((a, b) => a.p.n - a.p.k - (b.p.n - b.p.k));
}
// Próximos pagamentos: faturas e contas mensais dos próximos 35 dias
export function upcoming(days = 35) {
  const S = store.st(), t = today(), end = addDays(t, days), out = [];
  for (const c of S.cards) for (const k of [addMonths(thisMonth(), -1), thisMonth(), addMonths(thisMonth(), 1)]) {
    const iv = invoice(c.id, k);
    if (iv.total > 0 && !iv.paid && iv.due <= end) out.push({ kind: 'inv', date: iv.due, title: `Fatura do ${c.name}`, sub: `Sua parte para ${toOwner(c)}`, value: iv.total, card: c, k, late: iv.due < t });
  }
  for (const k of [thisMonth(), addMonths(thisMonth(), 1)]) for (const x of billsOf(k)) {
    if (!x.paid && x.due <= end) out.push({ kind: 'bill', date: x.due, title: x.b.title, sub: 'Conta mensal', value: x.b.amount, bill: x.b, k, late: x.late });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
export function accountTotals() {
  const A = store.st().accounts;
  const sum = kinds => r2(A.filter(a => kinds.includes(a.kind)).reduce((s, a) => s + Number(a.balance || 0), 0));
  return { corrente: sum(['corrente', 'carteira']), invest: sum(['investimento', 'poupanca']), total: sum(Object.keys(ACCT_KINDS)) };
}

// ---------- Ações
export function addTx(d) {
  const type = d.type === 'entrada' ? 'entrada' : 'saida';
  const amount = r2(Math.abs(parseMoney(d.amount)));
  const cat = d.cat || guessCat(`${d.title} ${d.from || ''}`, type);
  const method = d.card ? 'cartao' : (d.method || 'pix');
  const o = {
    type, amount, title: cap(String(d.title || (type === 'entrada' ? 'Recebimento' : 'Gasto')).trim()).slice(0, 120), cat,
    date: d.date || today(), method, card: method === 'cartao' ? (d.card || null) : null,
    parc: method === 'cartao' ? Math.max(1, Math.min(48, Number(d.parc) || 1)) : 1,
    from: type === 'entrada' ? String(d.from || '').trim() : '',
    ess: type === 'entrada' ? true : d.ess !== undefined ? !!d.ess : !NONESSENTIAL.includes(cat),
    notes: d.notes || '', bill: d.bill || null,
  };
  const card = o.card && store.st().cards.find(c => c.id === o.card);
  const what = type === 'entrada' ? `Registrou recebimento de ${brl(amount)}${o.from ? ` de ${o.from}` : ''}` : `Registrou gasto de ${brl(amount)} em “${o.title}”${card ? ` no ${card.name}${o.parc > 1 ? ` em ${o.parc}x` : ''}` : ''}`;
  return store.add('tx', o, d.logText || what);
}
export function setGoal(v) {
  const n = v === null || v === '' ? null : r2(parseMoney(v));
  store.commit(s => { s.fin.goal = n && n > 0 ? n : null; }, ['financas', n ? `Definiu a meta de economia em ${brl(n)} por mês` : 'Removeu a meta de economia']);
}
export function toggleInvoice(cardId, k) {
  const key = invKey(cardId, k), card = store.st().cards.find(c => c.id === cardId);
  const paid = !store.st().fin.paidInv[key];
  store.commit(s => { if (paid) s.fin.paidInv[key] = Date.now(); else delete s.fin.paidInv[key]; },
    ['financas', `${paid ? 'Marcou como paga' : 'Reabriu'} a fatura de ${monthLabel(k).toLowerCase()} do ${card?.name || 'cartão'}`]);
  return paid;
}
export function payBill(billId, k, method = 'pix') {
  const b = store.find('bill', billId); if (!b) return;
  const pk = `${b.id}|${k}`;
  if (store.st().fin.paidBill[pk]) {
    const txId = store.st().fin.paidBill[pk];
    store.commit(s => { delete s.fin.paidBill[pk]; s.tx = s.tx.filter(x => x.id !== txId); }, ['financas', `Desmarcou o pagamento de “${b.title}”`]);
    return false;
  }
  const t = today();
  const date = monthKey(t) === k ? t : dayOf(k, b.day);
  const tx = addTx({ type: 'saida', amount: b.amount, title: b.title, cat: b.cat, method, date, bill: b.id, ess: true, logText: `Pagou a conta “${b.title}” de ${brl(b.amount)}` });
  store.commit(s => { s.fin.paidBill[pk] = tx.id; });
  return true;
}
export function setBalance(acctId, value) {
  const a = store.find('acct', acctId); if (!a) return;
  const v = r2(parseMoney(value));
  store.commit(() => { a.balance = v; a.updated = Date.now(); a.hist = [...(a.hist || []), { date: today(), v }].slice(-24); }, ['financas', `Atualizou o saldo de “${a.title}” para ${brl(v)}`]);
}

// ---------- Notificações de finanças
export function finNotifs() {
  const out = [];
  for (const u of upcoming(3)) {
    const n = Math.round((parseISO(u.date) - parseISO(today())) / 864e5);
    const when = n < 0 ? `venceu ${n === -1 ? 'ontem' : `há ${-n} dias`}` : n === 0 ? 'vence hoje' : n === 1 ? 'vence amanhã' : `vence em ${n} dias`;
    out.push({ id: `fin-${u.kind}-${u.card?.id || u.bill?.id}-${u.k}`, kind: n < 0 ? 'bad' : 'warn', icon: u.kind === 'inv' ? 'cartao' : 'financas', title: cap(when), text: `${u.title}: ${brl(u.value)}`, sub: u.sub, route: 'financas', w: n < 0 ? 0 : 1 });
  }
  const g = goalStatus();
  if (g.goal && g.m.inc > 0 && g.state === 'bad') out.push({ id: `fin-meta-${thisMonth()}-${Math.floor(g.m.out / 100)}`, kind: 'warn', icon: 'metas', title: 'Meta de economia em risco', text: `Sobra prevista de ${brl(g.m.proj)} para guardar ${brl(g.goal)}`, sub: 'Veja os gastos não essenciais do mês', route: 'financas', w: 2 });
  return out;
}

// ---------- Intérprete de frases
const NUM = String.raw`(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*(?:reais|real|conto|contos|pila|mil))?`;
function findAmount(s) {
  const re = new RegExp(String.raw`(?<![\d/:])` + NUM + String.raw`(?!\s*(?:x\b|vezes|parcelas|h\b|:|\/|º|°|de\s+(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)))`, 'iu');
  const m = s.match(re);
  if (!m) return null;
  let v = parseMoney(m[1]);
  if (/mil\b/i.test(m[0])) v *= 1000;
  return { v, raw: m[0] };
}
function findDate(s) {
  const n = norm(s), t = today();
  if (/\banteontem\b/.test(n)) return { date: addDays(t, -2), re: /anteontem/i };
  if (/\bontem\b/.test(n)) return { date: addDays(t, -1), re: /ontem/i };
  if (/\bhoje\b/.test(n)) return { date: t, re: /hoje/i };
  let m = s.match(/(?:\bno\s+|\bem\s+)?\bdia\s+(\d{1,2})(?:\/(\d{1,2}))?\b/i) || s.match(/\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/);
  if (m) {
    const d = parseISO(t);
    let date = iso(new Date(d.getFullYear(), m[2] ? Number(m[2]) - 1 : d.getMonth(), Number(m[1])));
    if (date > t) date = iso(new Date(d.getFullYear() - (m[2] ? 1 : 0), m[2] ? Number(m[2]) - 1 : d.getMonth() - 1, Number(m[1])));
    return { date, re: new RegExp(m[0].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'), 'i') };
  }
  return { date: t, re: null };
}
function findMethod(s) {
  const n = norm(s);
  if (/\bpix\b/.test(n)) return 'pix';
  if (/(transferencia|\bted\b|\bdoc\b|transferi)/.test(n)) return 'transferencia';
  if (/(dinheiro|especie|em maos|cash)/.test(n)) return 'dinheiro';
  if (/(debito)/.test(n)) return 'debito';
  if (/(boleto)/.test(n)) return 'boleto';
  if (/(cartao|credito|parcel|\d+\s*x\b|\bvezes\b)/.test(n)) return 'cartao';
  return null;
}
// Cartão citado: pelo dono ("da mãe", "do padrasto", "da namorada") ou pelo nome
export function findCard(s) {
  const n = norm(s), cards = store.st().cards;
  for (const c of cards) {
    const keys = [c.owner, c.name, ...(c.alias || [])].filter(Boolean).map(norm);
    if (keys.some(k => k && new RegExp(`(^|[^a-z])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(n))) return c;
  }
  return null;
}
function findParc(s) {
  const m = norm(s).match(/(\d{1,2})\s*x\b|em\s+(\d{1,2})\s+(?:vezes|parcelas)|parcelad[oa]\s+em\s+(\d{1,2})/);
  return m ? Number(m[1] || m[2] || m[3]) : 1;
}
const STRIP = [
  /^\s*(?:eu\s+)?(?:gastei|gasto|paguei|pago|comprei|compra|gastamos|saiu|saida|despesa|debitou|passei(?:\s+no\s+cart[aã]o)?)\b[:\s]*/i,
  /^\s*(?:eu\s+)?(?:recebi|recebimento|ganhei|entrou|entrada|caiu|me\s+pagaram|me\s+pagou|me\s+mandaram|me\s+mandou|me\s+transferiram|me\s+fizeram\s+um\s+pix)\b[:\s]*/i,
];
function cleanDesc(s, parts) {
  let t = ' ' + s + ' ';
  for (const p of parts) if (p) t = t.replace(p, ' ');
  t = t.replace(/\b(?:no|na|do|da|com|pelo|pela|via|por|em|de)?\s*(?:pix|transfer[eê]ncia|ted|doc|dinheiro|esp[eé]cie|d[eé]bito|boleto|cart[aã]o(?:\s+de\s+cr[eé]dito)?|cr[eé]dito)\b/gi, ' ');
  t = t.replace(/\b(?:em\s+)?\d{1,2}\s*x\b|\bem\s+\d{1,2}\s+(?:vezes|parcelas)\b|\bparcelad[oa]\s+em\s+\d{1,2}(?:\s*(?:vezes|parcelas|x))?\b|\bparcelad[oa]\b|\b[àa]\s+vista\b/gi, ' ');
  t = t.replace(/\b(?:reais|real|conto|contos|pila)\b/gi, ' ');
  t = t.replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '').replace(/\s+/g, ' ');
  // remove conectivos soltos no começo e no fim, quantas vezes for preciso ("de no mercado" vira "mercado")
  for (let i = 0; i < 4; i++) t = t.replace(/^(?:com|no|na|nos|nas|em|de|do|da|dos|das|pra|para|pro|o|a|os|as|um|uma|e)\s+/i, '').replace(/\s+(?:no|na|nos|nas|de|do|da|em|com|pra|para|pro|e|o|a)$/i, '').trim();
  return cap(t.trim());
}

// Frase com mais de um saldo ("saldo da conta 1.250 e investimentos 7 mil"): devolve as partes,
// uma frase por saldo, ou null quando não for esse caso. Quem chama interpreta e aplica uma de cada vez,
// para a segunda parte já enxergar a conta criada pela primeira.
export function splitBalances(raw) {
  const parts = String(raw).split(/\s*(?:[,;]|\be\b|\btamb[eé]m\b)\s*(?=(?:(?:o|a|os|as|meu|minha|meus|minhas)\s+)?(?:saldo|investimentos?\b|poupan[cç]a|carteira|dinheiro em m[aã]os|tenho\b))/i).map(x => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  // "poupança 2 mil" ou "carteira 150" sem a palavra saldo
  const fixed = parts.map(p => { const r = parse(p); return r || !findAmount(p) ? p : 'saldo ' + p; });
  return fixed.every(p => parse(p)?.action === 'balance') ? fixed : null;
}

// Devolve { action, ... } ou null quando a frase não é sobre dinheiro
export function parse(raw, opts = {}) {
  const s = raw.trim(), n = norm(s);
  if (!s) return null;

  // Consultas
  if (/^(quanto|qual|quais|como (?:esta|estao|anda|andam)|me mostra|mostre|resumo)/.test(n) || /\?$/.test(s)) {
    if (/(devo|deve|fatura|cartao|cartoes|parcela)/.test(n)) return { action: 'q-owe' };
    if (/(saldo|patrimonio|investi|conta corrente|tenho guardado|tenho na conta)/.test(n)) return { action: 'q-balance' };
    if (/(meta de economia|economizar|guardar|juntar|sobra|sobrar|posso gastar)/.test(n)) return { action: 'q-goal' };
    if (/(gastei|gasto|gastos|recebi|recebimento|entrou|financ|dinheiro|despesa|receita)/.test(n)) {
      const period = /\b(hoje|dia)\b/.test(n) ? 'dia' : /semana/.test(n) ? 'semana' : /\bontem\b/.test(n) ? 'ontem' : 'mes';
      return { action: 'q-period', period, what: /recebi|recebimento|entrou|receita/.test(n) && !/gast|despesa/.test(n) ? 'entrada' : /gast|despesa/.test(n) && !/recebi|entrou/.test(n) ? 'saida' : 'ambos' };
    }
  }
  if (/^(minhas )?financas$|^resumo financeiro|^como estao minhas financas/.test(n)) return { action: 'q-period', period: 'mes', what: 'ambos' };

  // Meta de economia
  let m;
  if (/(meta de economia|quero (?:juntar|guardar|economizar|poupar)|meta (?:de|para) (?:juntar|guardar)|juntar por mes|guardar por mes)/.test(n)) {
    const a = findAmount(s);
    if (a) return { action: 'goal', value: a.v };
  }

  // Saldo de conta ou investimento
  if (/^(?:(?:meu|o)\s+)?saldo|^(?:tenho|estou com|to com|tô com)\s.*(?:na conta|no banco|investid|aplicad|na poupanca|guardad|em maos)|^(?:meus\s+)?investimentos?\s|^(?:atualizar|atualize)\s+saldo/.test(n)) {
    const a = findAmount(s);
    if (a) {
      const kind = /(investi|aplicad|cdb|tesouro|acoes|fundo|cofrinho|caixinha)/.test(n) ? 'investimento' : /poupanca|guardad/.test(n) ? 'poupanca' : /(em maos|carteira|dinheiro vivo)/.test(n) ? 'carteira' : 'corrente';
      const accts = store.st().accounts;
      // Nome próprio da conta, se houver ("saldo nubank 900", "tenho 300 no inter")
      const GENERIC = /^(?:o|a|os|as|meu|minha|meus|minhas|saldo|saldos|da|do|de|na|no|em|conta|contas|corrente|banco|tenho|estou|to|tô|com|atualizar|atualize|investimento|investimentos|investido|investida|aplicado|aplicada|poupanca|poupança|guardado|guardada|dinheiro|maos|mãos|carteira|reais|real|mil|r\$|hoje|agora|e|é|ta|tá|esta|está)$/i;
      const left = s.replace(a.raw, ' ').split(/[\s,.:;]+/).filter(w => w && !GENERIC.test(norm(w)) && !GENERIC.test(w));
      const name = left.length ? cap(left.join(' ')) : '';
      const named = (name && accts.find(x => norm(x.title).includes(norm(name)) || norm(name).includes(norm(x.title)))) || (!name ? accts.find(x => x.kind === kind) : null);
      return { action: 'balance', value: a.v, kind, acct: named || null, name: name || ACCT_KINDS[kind] };
    }
  }

  // Conta mensal fixa
  if ((m = s.match(/^(?:nova\s+)?conta\s+(?:mensal|fixa)\s*:?\s*(.+)$/i)) || /todo (?:dia|mes)\s+\d{0,2}/.test(n) && /^(?:conta|pagar|pago)\b/.test(n)) {
    const body = m ? m[1] : s;
    const a = findAmount(body);
    const d = body.match(/(?:todo\s+)?dia\s+(\d{1,2})/i);
    if (a) {
      const title = cleanDesc(body, [a.raw, d && d[0], /todo\s+m[eê]s/i, /^conta\s+(?:de\s+)?/i, /\bvence\b/i]) || 'Conta mensal';
      return { action: 'bill', title, amount: a.v, day: d ? Number(d[1]) : parseISO(today()).getDate(), cat: guessCat(title) };
    }
  }

  // Gasto ou recebimento
  const isIn = /^(?:eu\s+)?(recebi|ganhei|entrou|caiu|me pagaram|me pagou|me mandaram|me mandou|me transferiram|me fizeram um pix|recebimento|entrada)\b/.test(n);
  let isOut = !isIn && /^(?:eu\s+)?(gastei|gasto|paguei|comprei|gastamos|saiu|despesa|debitou|passei)\b/.test(n);
  let looseIn = false;
  // No campo das Finanças, aceita frases sem verbo: "mercado 45 pix", "uber 18,50", "salário 3200"
  if (!isIn && !isOut && opts.loose && (findAmount(s) || findCard(s) || findMethod(s))) {
    looseIn = /(salario|recebido|recebimento|me pagou|me pagaram|reembolso|vendi|venda de|freela|pagamento d[oa] cliente)/.test(n);
    isOut = !looseIn;
  }
  if (!isIn && !isOut && !looseIn) return null;
  const a = findAmount(s);
  const when = findDate(s);
  const method = findMethod(s);
  if (isIn || looseIn) {
    const fm = s.match(/\b(?:de|do|da|dos|das)\s+(.+?)(?=\s+(?:no|na|por|via|pelo|pela|em|hoje|ontem|anteontem|dia)\b|[,.;]|$)/i);
    let from = fm ? fm[1].replace(new RegExp(NUM, 'iu'), '').trim() : '';
    if (/^(pix|transfer|dinheiro)/i.test(norm(from))) from = '';
    const ref = s.match(/\b(?:referente|ref\.?|pelo|pela|por)\s+(?!pix|transfer|dinheiro)(.+?)(?=[,.;]|$)/i);
    const title = ref ? cap(ref[1].trim()) : from ? `Recebido de ${cap(from)}` : looseIn ? (cleanDesc(s, [a && a.raw, when.re]) || 'Recebimento') : 'Recebimento';
    return { action: 'tx', type: 'entrada', amount: a ? a.v : null, needsAmount: !a, date: when.date, method: method && method !== 'cartao' ? method : 'pix', from: cap(from), title, cat: guessCat(`${title} ${from}`, 'entrada') };
  }
  const card = findCard(s);
  const parc = findParc(s);
  const useCard = card && (method === 'cartao' || method === null || /cart/.test(n));
  const cardRe = card ? new RegExp(`(?:no|na|do|da|com\\s+o|com\\s+a)?\\s*(?:cart[aã]o\\s+(?:de\\s+cr[eé]dito\\s+)?)?(?:d[aoe]\\s+)?(?:minha\\s+|meu\\s+)?(?:${[card.owner, ...(card.alias || [])].filter(Boolean).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi') : null;
  const title = cleanDesc(s, [STRIP[0], a && a.raw, when.re, cardRe]) || 'Gasto';
  return { action: 'tx', type: 'saida', amount: a ? a.v : null, needsAmount: !a, date: when.date, method: useCard ? 'cartao' : (method === 'cartao' ? 'cartao' : method || 'pix'), card: useCard ? card.id : null, parc: useCard || method === 'cartao' ? parc : 1, title, cat: guessCat(title), needsCard: !useCard && method === 'cartao' };
}

// ---------- Dados iniciais
// Cartões reais informados: nenhum no nome do Fernando. Fechamento ainda não confirmado (7 dias antes).
export const defaultCards = uid => [
  { id: uid(), title: 'Cartão da mãe', name: 'cartão da mãe', owner: 'Mãe', alias: ['mae', 'minha mae'], due: 10, close: null, color: 'verde', created: Date.now() },
  { id: uid(), title: 'Cartão do padrasto', name: 'cartão do padrasto', owner: 'Padrasto', alias: ['padrasto', 'meu padrasto'], due: 24, close: null, color: 'azul', created: Date.now() },
  { id: uid(), title: 'Cartão da namorada', name: 'cartão da namorada', owner: 'Namorada', alias: ['namorada', 'minha namorada'], due: 10, close: null, color: 'vinho', created: Date.now() },
];
export const baseFin = () => ({ goal: null, paidInv: {}, paidBill: {}, demo: false });

// Remove só o que foi criado como exemplo (marcado com demo), mantendo cartões e tudo o que for real
export function purgeDemo(s) {
  const has = x => x && x.demo;
  if (!s.fin?.demo && !(s.tx || []).some(has) && !(s.bills || []).some(has) && !(s.accounts || []).some(has)) return false;
  const seedTs = new Set([...(s.bills || []), ...(s.accounts || [])].filter(has).map(x => x.created));
  const demoTx = new Set((s.tx || []).filter(has).map(x => x.id));
  const demoBills = new Set((s.bills || []).filter(has).map(x => x.id));
  s.tx = (s.tx || []).filter(x => !has(x));
  s.bills = (s.bills || []).filter(x => !has(x));
  s.accounts = (s.accounts || []).filter(x => !has(x));
  const f = { ...baseFin(), ...(s.fin || {}) };
  const wasDemo = f.demo;
  f.paidInv = Object.fromEntries(Object.entries(f.paidInv || {}).filter(([, ts]) => !seedTs.has(ts)));
  f.paidBill = Object.fromEntries(Object.entries(f.paidBill || {}).filter(([k, txId]) => !demoTx.has(txId) && !demoBills.has(k.split('|')[0])));
  if (wasDemo) f.goal = null; // os R$ 800 eram exemplo
  f.demo = false;
  s.fin = f;
  return true;
}

// Aplica lançamentos de uma lista (mesmo formato de LOTES), uma vez por item.
// A data da compra é estimada: véspera do fechamento da fatura em que caiu a 1ª parcela.
export function applyLotes(s, lotes) {
  s.fin.applied = s.fin.applied || {};
  let n = 0;
  for (const L of lotes) {
    const card = (s.cards || []).find(c => norm(c.owner) === norm(L.cartao));
    if (!card) continue;
    for (const it of L.itens) {
      if (s.fin.applied[it.id] || s.tx.some(x => x.id === it.id)) continue;
      const first = addMonths(L.fatura, -(it.parcela - 1));
      const date = addDays(closeDate(card, first), -1);
      const ess = !NONESSENTIAL.includes(it.cat);
      s.tx.unshift({
        id: it.id, type: 'saida', amount: r2(it.valor * it.de), pv: it.de > 1 ? it.valor : null, title: it.descricao, cat: it.cat,
        date, method: 'cartao', card: card.id, parc: it.de, from: '', ess, bill: null, created: Date.now(),
        notes: `Da lista da fatura de ${monthLabel(L.fatura).toLowerCase()}${it.de > 1 ? `, parcela ${it.parcela} de ${it.de}` : ''}. Data da compra estimada.`,
      });
      s.fin.applied[it.id] = Date.now(); n++;
      // Parcelas anteriores à fatura informada já foram pagas: marca essas faturas como pagas
      for (let k = first; k < L.fatura; k = addMonths(k, 1)) { const key = invKey(card.id, k); if (!s.fin.paidInv[key]) s.fin.paidInv[key] = Date.now(); }
    }
  }
  return n;
}
