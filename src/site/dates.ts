// Event times are stored as Canberra local time, e.g. 2026-10-26T15:00.
const parts = (s: string) => {
  const [d, t = '00:00'] = s.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = t.split(':').map(Number);
  return { y, m, day, hh, mm };
};
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

export function fmtDate(s: string): string {
  const { y, m, day } = parts(s);
  const dow = new Date(Date.UTC(y, m - 1, day)).getUTCDay();
  return `${DAYS[dow]} ${day} ${MONTHS[m - 1]} ${y}`;
}
export function fmtTime(s: string): string {
  const { hh, mm } = parts(s);
  if (hh === 0 && mm === 0) return '';
  const h12 = ((hh + 11) % 12) + 1;
  return `${h12}${mm ? ':' + String(mm).padStart(2, '0') : ''}${hh < 12 ? 'am' : 'pm'}`;
}
export function fmtRange(start: string, end?: string): string {
  const sd = start.slice(0, 10), ed = end?.slice(0, 10);
  if (end && ed !== sd) return `${fmtDate(start)} – ${fmtDate(end)}`;
  const a = fmtTime(start), b = end ? fmtTime(end) : '';
  return `${fmtDate(start)}${a ? ', ' + a : ''}${b ? '–' + b : ''}`;
}
export const shortMonth = (s: string) => MONTHS[parts(s).m - 1].slice(0, 3);
export const dayOf = (s: string) => parts(s).day;
export const yearOf = (s: string) => String(parts(s).y);
/** Sort key and "is it over" check, in Canberra time (UTC+10/11 — a day of slack is fine here). */
export const endKey = (start: string, end?: string) => (end || start).slice(0, 16);


/** Canberra-ish "now" in the same YYYY-MM-DDTHH:mm shape as event times. */
export const nowKey = () => new Date(Date.now() + 10 * 3600e3).toISOString().slice(0, 16);
