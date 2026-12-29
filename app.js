'use strict';

const CONTACTS = 3;
const CARDS_PER_SHEET = 5;
const $ = (id) => document.getElementById(id);

let uiLang = ['fr', 'en', 'ar'].find((l) => (navigator.language || '').toLowerCase().startsWith(l)) || 'fr';
let blankSheet = false;
let printAnyway = false; // set after the first warning, so a wrong number needs a second press

/* ---------- Phone numbers ---------- */

// Digits expected after the country code. Only countries with one fixed length.
const LENGTHS = { 33: 9, 235: 8, 249: 9, 251: 9, 291: 7, 93: 9, 98: 10 };
// Countries where the leading 0 is dropped after the country code.
const DROPS_ZERO = new Set(['20', '31', '32', '33', '41', '44', '49', '90', '92', '93', '98', '212', '213',
  '234', '249', '251', '254', '256', '291', '961', '962', '963', '964', '967']);
const COUNTRY_CODE = /^(1|7|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]|[2-9]\d\d)/;

const inPairs = (d) => (d.length % 2 ? d[0] + ' ' + d.slice(1).replace(/(..)(?=.)/g, '$1 ') : d.replace(/(..)(?=.)/g, '$1 ')).trim();

function readPhone(raw, where) {
  let s = raw
    .replace(/[\u0660-\u0669]/g, (c) => c.charCodeAt(0) - 0x0660) // Arabic digits
    .replace(/[\u06F0-\u06F9]/g, (c) => c.charCodeAt(0) - 0x06F0) // Persian digits
    .replace(/\uFF0B/g, '+')
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim();
  if (!s) return { text: '' };
  if (/^(\+|00)/.test(s)) s = s.replace('(0)', '');
  s = s.replace(/[\s.\-\u2010-\u2015()/\u00A0\u202F]/g, '').replace(/^00/, '+');

  if (!/^\+?\d+$/.test(s)) return { text: raw.trim(), warn: ['chars'] };

  if (s[0] === '+' && s.length < 5) return { text: s, warn: ['short'] };

  const cc = s[0] === '+' ? (COUNTRY_CODE.exec(s.slice(1)) || [])[0] : undefined;
  if (!cc) {
    const fix = where === 'fr' && /^0[1-9]\d{8}$/.test(s) ? `+33 ${inPairs(s.slice(1))}` : undefined;
    return { text: s[0] === '+' ? s : inPairs(s), warn: ['noPlus'], fix };
  }

  const rest = s.slice(1 + cc.length);
  const text = `+${cc} ${inPairs(rest)}`.trim();
  if (rest[0] === '0' && DROPS_ZERO.has(cc)) {
    return { text, warn: ['zero', { cc }], fix: `+${cc} ${inPairs(rest.slice(1))}` };
  }
  if (LENGTHS[cc] && rest.length !== LENGTHS[cc]) {
    return { text, warn: ['count', { cc, n: LENGTHS[cc], m: rest.length }] };
  }
  const total = s.length - 1;
  if (total < 8) return { text, warn: ['short'] };
  if (total > 15) return { text, warn: ['long'] };
  return { text };
}

/* ---------- Small DOM helpers. Typed text only ever goes in as text. ---------- */

function el(tag, cls, ...children) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...children);
  return node;
}

const ICONS = {
  phone: ['M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z'],
  pin: ['M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z'],
  apart: ['M4.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM1 19v-4.5a3.5 3.5 0 0 1 7 0V19z',
    'M19.5 5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM16 19v-4.5a3.5 3.5 0 0 1 7 0V19z',
    'M10 12h1v1.6h-1zM13 12h1v1.6h-1z'],
  together: ['M8.5 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 21v-6.5a4.5 4.5 0 0 1 9 0V21z',
    'M17.5 9.5a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM14.4 21v-3.2a3.1 3.1 0 0 1 6.2 0V21z'],
};

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name]) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

const ltr = (cls, text) => {
  const node = el('bdi', cls, text);
  node.dir = 'ltr';
  return node;
};

/* ---------- The card ---------- */

function panel(lang, cls) {
  const node = el('div', `panel ${cls}`);
  node.lang = lang;
  node.dir = TEXTS[lang].dir;
  return node;
}

function makeCard({ familyLang, localLang, where, contacts, meeting }) {
  const mine = TEXTS[familyLang].card;
  const local = TEXTS[localLang].card;
  const redCross = RED_CROSS[where].lines;
  const byHand = contacts.length === 0;

  const family = panel(familyLang, 'family');
  family.append(el('p', 'head', icon('apart'), el('span', '', mine.lost)));

  const list = el('div', 'numbers');
  if (byHand) {
    for (let i = 0; i < CONTACTS; i++) list.append(el('div', 'line'));
  } else {
    for (const c of contacts) {
      const who = el('span', 'who', c.who || mine.family);
      who.dir = 'auto';
      list.append(el('div', 'number', who, ltr('tel', c.phone)));
    }
  }
  family.append(el('div', 'block', icon('phone'), list));

  if (meeting || byHand) {
    const place = meeting ? el('span', 'place', meeting) : el('span', 'line');
    if (meeting) place.dir = 'auto';
    family.append(el('div', 'block', icon('pin'), el('div', 'meet', el('span', 'label', mine.meet), place)));
  }
  family.append(el('p', 'foot', `${mine.redCross}: `, ltr('', redCross[0])));

  const helper = panel(localLang, 'helper');
  helper.append(
    el('p', 'head', icon('together'), el('span', '', local.help)),
    el('p', 'say', local.helpText),
    el('div', 'redcross', el('p', '', local.noAnswer), ...redCross.map((line) => ltr('rc-line', line))),
  );

  return el('div', 'card', family, helper);
}

/* ---------- The form ---------- */

const rows = [];

function buildRows() {
  for (let i = 0; i < CONTACTS; i++) {
    const who = el('input');
    who.type = 'text';
    who.maxLength = 24;
    who.dir = 'auto';
    const phone = el('input');
    phone.type = 'tel';
    phone.dir = 'ltr';
    phone.maxLength = 32;
    phone.setAttribute('aria-describedby', `numbersHint note${i}`);
    const whoText = el('span');
    whoText.dataset.t = 'who';
    const phoneText = el('span');
    phoneText.dataset.t = 'phone';
    const note = el('div', 'note');
    note.id = `note${i}`;
    note.hidden = true;
    const group = el('div', 'contact', el('label', 'field', whoText, who), el('label', 'field', phoneText, phone), note);
    group.setAttribute('role', 'group');
    $('contacts').append(group);

    const row = { who, phone, note, group, touched: false };
    phone.addEventListener('blur', () => {
      row.touched = true;
      if (phone.value.trim()) phone.value = readPhone(phone.value, $('where').value).text;
      update();
    });
    who.addEventListener('blur', () => { if (who.value.trim() && phone.value.trim()) row.touched = true; update(); });
    rows.push(row);
  }
}

const say = (key, params = {}) => TEXTS[uiLang].ui[key].replace(/\{(\w+)\}/g, (_, k) => params[k]);

function check(row) {
  const result = readPhone(row.phone.value, $('where').value);
  if (!result.text && row.who.value.trim()) result.warn = ['missing'];
  return result;
}

function showNote(row) {
  const { warn, fix } = check(row);
  row.note.replaceChildren();
  row.note.hidden = !(warn && row.touched);
  if (row.note.hidden) return;
  row.note.append(el('span', '', say(...warn)));
  if (fix) {
    const button = el('button', '', say('use', { num: fix }));
    button.type = 'button';
    button.addEventListener('click', () => { row.phone.value = fix; update(); row.phone.focus(); });
    row.note.append(button);
  }
}

function readForm() {
  return {
    familyLang: $('familyLang').value,
    localLang: $('localLang').value,
    where: $('where').value,
    meeting: $('meeting').value.trim(),
    contacts: rows
      .map((row) => ({ who: row.who.value.trim(), phone: check(row).text }))
      .filter((c) => c.phone),
  };
}

const copies = () => Math.min(50, Math.max(1, Math.round(Number($('copies').value)) || CARDS_PER_SHEET));

function update() {
  const data = readForm();
  rows.forEach(showNote);
  $('preview').replaceChildren(makeCard(data));

  const printed = blankSheet ? { ...data, contacts: [], meeting: '' } : data;
  const count = blankSheet ? CARDS_PER_SHEET : copies();
  $('sheet').replaceChildren(...Array.from({ length: count }, () => makeCard(printed)));

  const doubtful = rows.some((row) => row.touched && check(row).warn);
  if (doubtful) problem('toCheck');
  else if (data.contacts.length) problem('');
  if (!doubtful) printAnyway = false;
  $('print').textContent = say(printAnyway ? 'printAnyway' : 'print');
}

let problemKey = '';
function problem(key) {
  problemKey = key;
  $('problem').hidden = !key;
  $('problem').textContent = key ? say(key) : '';
}

function setUiLang(lang) {
  uiLang = lang;
  const { dir, ui } = TEXTS[lang];
  document.documentElement.lang = lang;
  document.documentElement.dir = dir;
  document.title = ui.title;
  document.querySelectorAll('[data-t]').forEach((n) => { n.textContent = ui[n.dataset.t]; });
  document.querySelectorAll('[data-t-label]').forEach((n) => n.setAttribute('aria-label', ui[n.dataset.tLabel]));
  document.querySelectorAll('[data-ui]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ui === lang)));
  rows.forEach((row, i) => row.group.setAttribute('aria-label', say('contact', { n: i + 1 })));
  problem(problemKey);
  update();
}

function printCards(blank) {
  blankSheet = blank;
  update();
  window.print();
}

buildRows();
$('form').reset(); // some browsers bring old values back on reload
setUiLang(uiLang);

$('form').addEventListener('input', () => { blankSheet = false; printAnyway = false; update(); });
$('form').addEventListener('submit', (event) => {
  event.preventDefault();
  rows.forEach((row) => { row.touched = true; });
  update();
  if (!readForm().contacts.length) {
    problem('needOne');
    rows[0].phone.focus();
    return;
  }
  const wrong = rows.find((row) => check(row).warn);
  if (wrong && !printAnyway) {
    printAnyway = true;
    update();
    wrong.phone.focus();
    return;
  }
  printCards(false);
});
$('blank').addEventListener('click', () => printCards(true));

function wipe() {
  rows.forEach((row) => { row.who.value = ''; row.phone.value = ''; row.touched = false; });
  $('meeting').value = '';
  blankSheet = false;
  printAnyway = false;
  problem('');
  update();
}
$('clear').addEventListener('click', () => { if (window.confirm(say('clearAsk'))) { wipe(); rows[0].who.focus(); } });
window.addEventListener('pagehide', wipe); // also covers the browser's Back button
document.querySelectorAll('[data-ui]').forEach((b) => b.addEventListener('click', () => setUiLang(b.dataset.ui)));

if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(() => { $('offline').hidden = false; });
}
