import { STATUSES, NO_STATUS, getState, setStatus, findMark, groupDigits, el, personName } from './api.js';

const $ = (id) => document.getElementById(id);
let cardNumber = '';
let saving = 0;

function showCard({ number, holder }) {
  cardNumber = number;
  $('number').textContent = number ? groupDigits(number) : 'Номер ще не додано. Марян скоро впише.';
  $('number').classList.toggle('empty', !number);
  $('holder').textContent = number ? holder : '';
  $('copy').hidden = !number;
}

function copyFallback(text) {
  const area = el('textarea', { value: text, readOnly: true });
  area.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}

$('copy').addEventListener('click', async () => {
  let ok = true;
  try {
    await navigator.clipboard.writeText(cardNumber);
  } catch {
    ok = copyFallback(cardNumber);
  }
  $('copy').textContent = ok ? 'Скопійовано' : 'Не вийшло. Затисни номер і скопіюй';
  $('copy').focus();
  setTimeout(() => { $('copy').textContent = 'Скопіювати номер'; }, 2500);
});

function statusSelect(state, person, check, note) {
  const select = el('select', {}, new Option(NO_STATUS, ''),
    ...Object.entries(STATUSES).map(([value, label]) => new Option(label, value)));
  let saved = findMark(state, person.id, check.id)?.status ?? '';
  const show = (value) => { select.value = value; select.dataset.status = value; };
  show(saved);
  select.setAttribute('aria-label', `${person.name}, чек ${check.id} на ${check.amount}`);

  select.addEventListener('change', async () => {
    const next = select.value;
    show(next);
    select.disabled = true;
    saving += 1;
    note.className = 'note';
    note.textContent = 'Зберігаю…';
    try {
      await setStatus(person.id, check.id, next || null);
      saved = next;
      note.textContent = `Чек ${check.id} збережено: ${STATUSES[next] ?? NO_STATUS}`;
    } catch {
      show(saved);
      note.className = 'note bad';
      note.textContent = `Чек ${check.id} не зберігся. Перевір інтернет і обери ще раз.`;
    }
    saving -= 1;
    select.disabled = false;
    if (document.activeElement === document.body) select.focus({ preventScroll: true });
  });
  return select;
}

function personRow(state, person) {
  const note = el('p', { className: 'note' });
  note.setAttribute('role', 'status');
  const pair = el('div', { className: 'pair' }, ...state.checks.map((check) =>
    el('label', {},
      el('span', { className: 'cap' }, `Чек ${check.id}`, el('b', {}, String(check.amount))),
      statusSelect(state, person, check, note))));
  return el('li', {}, personName(person), pair, note);
}

function showError() {
  const retry = el('button', { className: 'btn', type: 'button', onclick: load }, 'Спробувати ще раз');
  $('receipt').replaceChildren(el('div', { className: 'message' },
    el('p', { className: 'bad' }, 'Список не завантажився. Перевір інтернет.'), retry));
  $('number').textContent = 'Номер не завантажився.';
}

async function load() {
  $('receipt').setAttribute('aria-busy', 'true');
  try {
    const state = await getState();
    showCard(state.card);
    $('receipt').replaceChildren(el('ul', { className: 'people' }, ...state.people.map((p) => personRow(state, p))));
  } catch {
    showError();
  }
  $('receipt').removeAttribute('aria-busy');
}

// Повернувся на вкладку: підтягнути, що відмітили інші.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !saving && document.activeElement?.tagName !== 'SELECT') load();
});

load();
