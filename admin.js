import { STATUSES, NO_STATUS, adminGet, adminSetCard, findMark, groupDigits, el, personName } from './api.js';

const $ = (id) => document.getElementById(id);
const STORE = 'cheky-admin-key';
const REFRESH_MS = 10000;
const timeFormat = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const time = (iso) => timeFormat.format(new Date(iso));

// Ключ приходить після # (на сервер GitHub не йде), далі ховаємо його з адреси.
let key = decodeURIComponent(location.hash.slice(1)) || localStorage.getItem(STORE) || '';
if (location.hash) history.replaceState(null, '', location.pathname + location.search);
let cardLoaded = false;

const tag = (status) => {
  const node = el('span', { className: 'tag' }, STATUSES[status] ?? NO_STATUS);
  node.dataset.status = status ?? '';
  return node;
};

function showTable(state) {
  $('thead').replaceChildren(el('tr', {}, el('th', { scope: 'col' }, 'Нік'), ...state.checks.map((check) => {
    const done = state.people.filter((p) => findMark(state, p.id, check.id)?.status).length;
    return el('th', { scope: 'col' }, `Чек ${check.id} на ${check.amount}`,
      el('span', { className: 'time' }, `відмітились ${done} з ${state.people.length}`));
  })));
  $('tbody').replaceChildren(...state.people.map((person) =>
    el('tr', {}, el('th', { scope: 'row' }, personName(person)), ...state.checks.map((check) => {
      const mark = findMark(state, person.id, check.id);
      const cell = el('td', {}, tag(mark?.status));
      if (mark?.status) cell.append(el('span', { className: 'time' }, time(mark.at)));
      return cell;
    }))));
}

function showLog(state, log) {
  const people = new Map(state.people.map((p) => [p.id, p]));
  $('log').replaceChildren(...(log.length ? log.map((entry) =>
    el('li', {}, personName(people.get(entry.person)), ` чек ${entry.check}: `,
      tag(entry.old), ' змінено на ', tag(entry.new),
      el('span', { className: 'time' }, time(entry.at))))
    : [el('li', {}, 'Ще ніхто нічого не тикав. Скинь хлопцям посилання.')]));
}

function askKey(message) {
  $('status').textContent = message;
  $('panel').hidden = true;
  $('login').hidden = false;
}

async function refresh() {
  if (!key) return askKey('Відкрий адмінку за своїм посиланням або встав ключ.');
  try {
    const { state, log } = await adminGet(key);
    localStorage.setItem(STORE, key);
    showTable(state);
    showLog(state, log);
    if (!cardLoaded) {
      $('card-number').value = groupDigits(state.card.number);
      $('card-holder').value = state.card.holder;
      cardLoaded = true;
    }
    $('login').hidden = true;
    $('panel').hidden = false;
    $('status').textContent = 'Оновлюється само кожні 10 секунд.';
  } catch (error) {
    if (error.denied) {
      key = '';
      localStorage.removeItem(STORE);
      askKey('Ключ не підійшов.');
    } else {
      $('status').textContent = 'Не вдалося оновити. Перевір інтернет, спробую ще раз за 10 секунд.';
    }
  }
}

$('login-form').addEventListener('submit', (event) => {
  event.preventDefault();
  key = $('key').value.trim();
  $('key').value = '';
  refresh();
});

function luhnOk(number) {
  const sum = [...number].reverse().reduce((total, char, i) => {
    const digit = Number(char) * (i % 2 ? 2 : 1);
    return total + (digit > 9 ? digit - 9 : digit);
  }, 0);
  return sum % 10 === 0;
}

$('card-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const note = $('card-note');
  const number = $('card-number').value.replace(/[\s-]/g, '');
  const say = (text, bad) => { note.textContent = text; note.className = bad ? 'bad' : ''; };
  if (number && !/^\d{16}$/.test(number)) return say('У номері має бути 16 цифр.', true);
  if (number && !luhnOk(number)) return say('У номері помилка: перевір цифри.', true);
  const button = event.target.querySelector('button');
  button.disabled = true;
  say('Зберігаю…');
  try {
    await adminSetCard(key, number, $('card-holder').value.trim());
    $('card-number').value = groupDigits(number);
    say(number ? 'Картку збережено. Хлопці вже її бачать.' : 'Картку прибрано.');
  } catch {
    say('Картка не збереглась. Спробуй ще раз.', true);
  }
  button.disabled = false;
});

refresh();
setInterval(() => { if (key && !document.hidden) refresh(); }, REFRESH_MS);
