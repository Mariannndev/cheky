import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const STATUSES = { cash: 'дам налом', gave: 'вже дав', card: 'скинув на карту' };
export const NO_STATUS = 'не відмічено';

const useMock = location.hostname === 'localhost' && new URLSearchParams(location.search).has('mock');

async function rpc(name, args = {}) {
  if (useMock) return (await import('./mock.js')).rpc(name, args);
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  if (!res.ok) {
    const error = new Error(`${name}: ${res.status}`);
    error.denied = text.includes('wrong admin key');
    throw error;
  }
  return text ? JSON.parse(text) : null;
}

export const getState = () => rpc('get_state');
export const setStatus = (person, check, status) =>
  rpc('set_status', { p_person: person, p_check: check, p_status: status });
export const adminGet = (key) => rpc('admin_get', { p_key: key });
export const adminSetCard = (key, number, holder) =>
  rpc('admin_set_card', { p_key: key, p_number: number, p_holder: holder });

export const findMark = (state, person, check) =>
  state.marks.find((m) => m.person === person && m.check === check);

export const groupDigits = (number) => number.replace(/(\d{4})(?=\d)/g, '$1 ');

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export function personName(person) {
  const node = el('span', { className: 'name' }, person.name);
  if (person.hint) node.append(el('span', { className: 'hint' }, ` (${person.hint})`));
  return node;
}
