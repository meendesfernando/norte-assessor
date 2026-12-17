// Utilitários compartilhados: DOM, datas, formatação e texto.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ESC[c]);
export const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-5);
export const pad = n => String(n).padStart(2, '0');
export const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Datas sempre locais, no formato AAAA-MM-DD
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
export const parseISO = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
export const diffDays = (a, b) => Math.round((parseISO(a) - parseISO(b)) / 864e5);
export const isoOf = ts => iso(new Date(ts));
export const tsAt = (s, h = 9, m = 0) => { const d = parseISO(s); d.setHours(h, m, 0, 0); return d.getTime(); };
export const weekStart = s => { const d = parseISO(s); const k = (d.getDay() + 6) % 7; return addDays(s, -k); }; // segunda-feira

export const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export const WDS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const MO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const MOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function fmtDay(s) {
  if (!s) return '';
  const n = diffDays(s, today());
  if (n === 0) return 'Hoje';
  if (n === 1) return 'Amanhã';
  if (n === -1) return 'Ontem';
  const d = parseISO(s);
  if (n > 1 && n < 7) return cap(WD[d.getDay()]);
  return `${d.getDate()} ${MOS[d.getMonth()]}`;
}
export const fmtLong = s => { const d = parseISO(s); return `${cap(WD[d.getDay()])}, ${d.getDate()} de ${MO[d.getMonth()]}`; };
export const fmtTime = ts => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export function relTime(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  const day = isoOf(ts);
  if (day === today()) return `hoje, ${fmtTime(ts)}`;
  if (diffDays(today(), day) === 1) return `ontem, ${fmtTime(ts)}`;
  const d = parseISO(day);
  return `${d.getDate()} ${MOS[d.getMonth()]}, ${fmtTime(ts)}`;
}
export const fmtMin = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
export const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
export const fmtNum = (n, unit) => {
  const s = Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  if (unit === 'R$') return `R$ ${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  if (unit === '%') return `${s}%`;
  return unit ? `${s} ${unit}` : s;
};
export const fmtSize = b => b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;

// Markdown mínimo, sempre sobre texto já escapado
const inl = s => s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
export function md(t) {
  let out = '', ul = false;
  for (const l of esc(t).split('\n')) {
    const b = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
    if (b) { if (!ul) { out += '<ul>'; ul = true; } out += `<li>${inl(b[1])}</li>`; continue; }
    if (ul) { out += '</ul>'; ul = false; }
    const h = l.match(/^#{1,4}\s+(.*)/);
    if (h) { out += `<h4>${inl(h[1])}</h4>`; continue; }
    if (l.trim()) out += `<p>${inl(l)}</p>`;
  }
  if (ul) out += '</ul>';
  return out;
}

export const initials = name => (name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
