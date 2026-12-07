import { generate, findConflicts, parsePasted, defaultId, PALETTE } from './solver.js';
import { t as tr, dayName, LANGS, DAY_KEYS } from './i18n.js';
import { sampleData } from './sample.js';

const STORE_KEY = 'jadwal-ajar:v1';
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function emptyData() {
  return {
    settings: {
      institution: '', subtitle: '', title: '',
      days: ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'], periods: 5, maxPerDay: 2,
      signRightTitle: '', signRightName: '', signLeftTitle: '', signLeftName: '', placeDate: '',
    },
    teachers: [], classes: [], subjects: [], lessons: [], blocks: [], placements: [],
  };
}

// ---------- state ----------
let D = emptyData();
let lang = 'ar';
let tab = 'data';
let schedView = 'teacher';
let query = '';
let keepLocked = true;
let started = false;
const history = [];

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  if (saved?.data) { D = { ...emptyData(), ...saved.data, settings: { ...emptyData().settings, ...saved.data.settings } }; started = true; }
  if (saved?.lang && LANGS[saved.lang]) lang = saved.lang;
  if (saved?.tab) tab = saved.tab;
} catch { /* penyimpanan tidak tersedia */ }

const t = (k, v) => tr(lang, k, v);

function persist() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ data: D, lang, tab })); } catch { /* abaikan */ }
}

function commit(mutator) {
  history.push(JSON.stringify(D));
  if (history.length > 50) history.shift();
  mutator();
  persist();
  render();
}

function undo() {
  const prev = history.pop();
  if (!prev) return;
  D = JSON.parse(prev);
  persist();
  render();
}

// ---------- helpers ----------
const isValid = (l) => l.teacherId && l.subjectId && l.classId && l.count > 0;
const validData = () => ({ ...D, lessons: D.lessons.filter(isValid) });
const byId = (list) => new Map(list.map((x) => [x.id, x]));
function lookups() {
  return { T: byId(D.teachers), C: byId(D.classes), S: byId(D.subjects), L: byId(D.lessons) };
}

function ensureEntity(listName, name) {
  name = name.trim();
  if (!name) return null;
  const list = D[listName];
  let x = list.find((e) => e.name === name);
  if (!x) {
    x = { id: defaultId(), name };
    if (listName === 'subjects') x.color = PALETTE[list.length % PALETTE.length];
    list.push(x);
  }
  return x;
}

function cleanupOrphans() {
  const used = (key) => new Set(D.lessons.map((l) => l[key]));
  const tUsed = used('teacherId'); const cUsed = used('classId'); const sUsed = used('subjectId');
  const blockT = new Set(D.blocks.map((b) => b.teacherId));
  D.teachers = D.teachers.filter((x) => tUsed.has(x.id) || blockT.has(x.id) || x.keep);
  D.classes = D.classes.filter((x) => cUsed.has(x.id) || x.keep);
  D.subjects = D.subjects.filter((x) => sUsed.has(x.id) || x.keep);
  const lIds = new Set(D.lessons.map((l) => l.id));
  D.placements = D.placements.filter((p) => lIds.has(p.lessonId));
}

let toastTimer;
function toast(msg, kind = 'info') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 4000);
}

function download(name, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- modal ----------
function openModal(html, onMount) {
  const root = $('#modal');
  root.innerHTML = `<div class="modal-backdrop" data-close></div><div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  root.hidden = false;
  root.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeModal));
  onMount?.(root.querySelector('.modal'));
  root.querySelector('input, textarea, button:not([data-close])')?.focus();
}
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; }
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#modal').hidden) closeModal();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    e.preventDefault(); undo();
  }
});

// ---------- render ----------
function render() {
  document.documentElement.lang = lang;
  document.documentElement.dir = LANGS[lang].dir;
  document.title = `${t('appName')}${D.settings.institution ? ' · ' + D.settings.institution : ''}`;

  $('#app').innerHTML = `
    <header class="topbar no-print">
      <div class="brand"><span class="logo" aria-hidden="true">▦</span><div><b>${t('appName')}</b><small>${t('tagline')}</small></div></div>
      <nav class="tabs" role="tablist">
        ${['data', 'schedule', 'settings'].map((k) => `<button role="tab" class="tab ${tab === k ? 'active' : ''}" data-tab="${k}" aria-selected="${tab === k}">${t('tab' + k[0].toUpperCase() + k.slice(1))}</button>`).join('')}
      </nav>
      <div class="top-actions">
        <button class="ghost" data-act="undo" title="Ctrl+Z" ${history.length ? '' : 'disabled'}>↶ ${t('undo')}</button>
        <select class="lang" aria-label="Language">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === lang ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
      </div>
    </header>
    <main id="main">${tab === 'data' ? viewData() : tab === 'schedule' ? viewSchedule() : viewSettings()}</main>
    <footer class="foot no-print">${t('savedLocal')} · ${t('footer')}</footer>
    <div id="toast" class="toast" role="status" aria-live="polite"></div>
    <div id="modal" hidden></div>`;
  bind();
}

// ----- Data tab -----
function viewData() {
  if (!started && !D.lessons.length) {
    return `<section class="welcome card">
      <h1>${t('welcomeTitle')}</h1><p>${t('welcomeText')}</p>
      <div class="welcome-actions">
        <button class="primary" data-act="sample">✨ ${t('trySample')}</button>
        <button data-act="paste">📋 ${t('pasteExcel')}</button>
        <button class="ghost" data-act="start">${t('startEmpty')}</button>
      </div></section>`;
  }
  const { T, C, S } = lookups();
  const total = D.lessons.reduce((a, l) => a + (+l.count || 0), 0);
  const cap = D.settings.days.length * D.settings.periods;
  const rows = D.lessons.map((l) => `
    <tr data-lesson="${l.id}">
      <td><input list="dl-teachers" data-field="teacher" value="${esc(T.get(l.teacherId)?.name)}" aria-label="${t('teacher')}"></td>
      <td><span class="swatch" style="background:${esc(S.get(l.subjectId)?.color || '#eee')}"></span><input list="dl-subjects" data-field="subject" value="${esc(S.get(l.subjectId)?.name)}" aria-label="${t('subject')}"></td>
      <td><input list="dl-classes" data-field="class" value="${esc(C.get(l.classId)?.name)}" aria-label="${t('klass')}" class="short"></td>
      <td><input type="number" min="1" max="20" data-field="count" value="${l.count}" class="num" aria-label="${t('perWeek')}"></td>
      <td><button class="icon danger" data-act="del-lesson" title="${t('del')}" aria-label="${t('del')}">✕</button></td>
    </tr>`).join('');

  const teacherLoad = new Map();
  for (const l of D.lessons) teacherLoad.set(l.teacherId, (teacherLoad.get(l.teacherId) || 0) + (+l.count || 0));
  const blockCount = new Map();
  for (const b of D.blocks) blockCount.set(b.teacherId, (blockCount.get(b.teacherId) || 0) + 1);

  return `
  <div class="data-grid">
    <section class="card">
      <div class="card-head">
        <div><h2>${t('workload')}</h2><p class="hint">${t('workloadHint')}</p></div>
        <div class="row-actions"><button data-act="paste">📋 ${t('pasteExcel')}</button></div>
      </div>
      <div class="table-wrap"><table class="load">
        <thead><tr><th>${t('teacher')}</th><th>${t('subject')}</th><th>${t('klass')}</th><th>${t('perWeek')}</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><td colspan="5"><button class="ghost add" data-act="add-lesson">${t('addRow')}</button>
          <span class="totals">${t('totalSessions')}: <b>${total}</b></span></td></tr></tfoot>
      </table></div>
      <datalist id="dl-teachers">${D.teachers.map((x) => `<option value="${esc(x.name)}">`).join('')}</datalist>
      <datalist id="dl-subjects">${D.subjects.map((x) => `<option value="${esc(x.name)}">`).join('')}</datalist>
      <datalist id="dl-classes">${D.classes.map((x) => `<option value="${esc(x.name)}">`).join('')}</datalist>
      <div class="cta"><button class="primary big" data-act="generate-go">⚡ ${t('generate')}</button></div>
    </section>

    <aside class="side">
      <section class="card">
        <h3>${t('teachers')} <span class="count">${D.teachers.length}</span></h3>
        <ul class="entity">${D.teachers.map((x) => `<li>
          <input data-rename="teachers" data-id="${x.id}" value="${esc(x.name)}" aria-label="${t('name')}">
          <span class="meta ${teacherLoad.get(x.id) > cap - (blockCount.get(x.id) || 0) ? 'bad' : ''}">${teacherLoad.get(x.id) || 0}/${cap - (blockCount.get(x.id) || 0)}</span>
          <button class="chip-btn" data-act="fixed" data-id="${x.id}" title="${t('fixedHours')}">⏸ ${blockCount.get(x.id) || 0}</button>
        </li>`).join('') || `<li class="muted">${t('empty')}</li>`}</ul>
      </section>
      <section class="card">
        <h3>${t('subjects')} <span class="count">${D.subjects.length}</span></h3>
        <ul class="entity">${D.subjects.map((x) => `<li>
          <input type="color" data-color="${x.id}" value="${esc(toHex(x.color))}" aria-label="${t('color')}">
          <input data-rename="subjects" data-id="${x.id}" value="${esc(x.name)}" aria-label="${t('name')}">
        </li>`).join('') || `<li class="muted">${t('empty')}</li>`}</ul>
      </section>
      <section class="card">
        <h3>${t('classes')} <span class="count">${D.classes.length}</span></h3>
        <ul class="entity">${D.classes.map((x) => `<li><input data-rename="classes" data-id="${x.id}" value="${esc(x.name)}" aria-label="${t('name')}"></li>`).join('') || `<li class="muted">${t('empty')}</li>`}</ul>
      </section>
    </aside>
  </div>`;
}

function toHex(c) { return /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#e5e7eb'; }

// ----- Schedule tab -----
function viewSchedule() {
  const s = D.settings;
  const { T, C, S, L } = lookups();
  const issues = findConflicts(validData());
  const hardIssues = issues.filter((i) => ['teacher', 'class', 'blocked', 'over'].includes(i.type));
  const bad = new Set();
  for (const i of hardIssues) for (const id of i.ids) bad.add(`${id}@${i.day}:${i.period}`);
  const under = issues.filter((i) => i.type === 'under');

  const rows = schedView === 'teacher' ? D.teachers : D.classes;
  const q = query.trim().toLowerCase();
  const visible = rows.filter((r) => !q || r.name.toLowerCase().includes(q) ||
    D.lessons.some((l) => (schedView === 'teacher' ? l.teacherId : l.classId) === r.id &&
      (S.get(l.subjectId)?.name || '').toLowerCase().includes(q)));

  // indeks penempatan per baris dan slot
  const cell = new Map();
  D.placements.forEach((p, idx) => {
    const l = L.get(p.lessonId);
    if (!l) return;
    const rowId = schedView === 'teacher' ? l.teacherId : l.classId;
    const k = `${rowId}@${p.day}:${p.period}`;
    if (!cell.has(k)) cell.set(k, []);
    cell.get(k).push(idx);
  });
  const blockAt = new Map(D.blocks.map((b) => [`${b.teacherId}@${b.day}:${b.period}`, b]));

  const head1 = s.days.map((d, di) => `<th colspan="${s.periods}" class="day ${di % 2 ? 'alt' : ''}">${dayName(lang, d)}</th>`).join('');
  const head2 = s.days.map((d, di) => Array.from({ length: s.periods }, (_, p) => `<th class="per ${di % 2 ? 'alt' : ''} ${p === 0 ? 'day-start' : ''}">${p + 1}</th>`).join('')).join('');

  const body = visible.map((r) => {
    const tds = s.days.map((d, di) => Array.from({ length: s.periods }, (_, p) => {
      const k = `${r.id}@${di}:${p}`;
      const idxs = cell.get(k) || [];
      const blk = schedView === 'teacher' ? blockAt.get(k) : null;
      const cls = `slot ${p === 0 ? 'day-start' : ''} ${di % 2 ? 'alt' : ''}`;
      const data = `data-row="${r.id}" data-day="${di}" data-period="${p}"`;
      if (!idxs.length && blk) return `<td class="${cls} fixed" ${data}><span>${esc(blk.label)}</span></td>`;
      if (!idxs.length) return `<td class="${cls} empty" ${data}></td>`;
      const inner = idxs.map((idx) => {
        const pl = D.placements[idx];
        const l = L.get(pl.lessonId);
        const sub = S.get(l.subjectId);
        const second = schedView === 'teacher' ? C.get(l.classId)?.name : T.get(l.teacherId)?.name;
        const isBad = bad.has(`${l.id}@${di}:${p}`);
        return `<div class="lesson ${isBad ? 'bad' : ''} ${pl.locked ? 'locked' : ''}" draggable="true" data-pidx="${idx}" style="--c:${esc(sub?.color || '#eee')}">
          <span class="sub">${esc(sub?.name)}</span><span class="sec">${esc(second)}</span>${pl.locked ? '<i class="lk">🔒</i>' : ''}</div>`;
      }).join('');
      return `<td class="${cls} filled" ${data}>${inner}</td>`;
    }).join('')).join('');
    return `<tr><th class="name" scope="row">${esc(r.name)}</th>${tds}</tr>`;
  }).join('');

  const unplacedChips = under.map((i) => {
    const l = L.get(i.ids[0]);
    const sub = S.get(l.subjectId);
    return `<span class="chip" draggable="true" data-lesson="${l.id}" style="--c:${esc(sub?.color || '#eee')}" title="${esc(T.get(l.teacherId)?.name)}">
      <b>${esc(sub?.name)}</b> ${esc(C.get(l.classId)?.name)} · ${esc(T.get(l.teacherId)?.name)} <em>×${i.count - i.placed}</em></span>`;
  }).join('');

  const conflictList = hardIssues.slice(0, 30).map((i) => {
    const label = { teacher: t('cTeacher'), class: t('cClass'), blocked: t('cBlocked'), over: t('cOver') }[i.type];
    const who = i.type === 'teacher' || i.type === 'blocked' ? T.get(i.teacherId)?.name : i.type === 'class' ? C.get(i.classId)?.name : S.get(L.get(i.ids[0])?.subjectId)?.name;
    const when = i.day != null ? `${dayName(lang, s.days[i.day])} ${i.period + 1}` : '';
    return `<li><b>${label}</b> ${esc(who)} ${when}</li>`;
  }).join('');

  if (!D.lessons.some(isValid)) {
    return `<section class="card welcome"><h2>${t('empty')}</h2><button class="primary" data-tab="data">${t('tabData')}</button></section>`;
  }

  return `
  <section class="toolbar no-print">
    <div class="tb-left">
      <button class="primary" data-act="generate">⚡ ${D.placements.length ? t('regenerate') : t('generate')}</button>
      <label class="check"><input type="checkbox" data-act="keep" ${keepLocked ? 'checked' : ''}> ${t('keepLocked')}</label>
      <div class="seg" role="group">
        <button class="${schedView === 'teacher' ? 'on' : ''}" data-view="teacher">${t('byTeacher')}</button>
        <button class="${schedView === 'class' ? 'on' : ''}" data-view="class">${t('byClass')}</button>
      </div>
      <input class="search" type="search" placeholder="${t('search')}" value="${esc(query)}" data-act="search">
    </div>
    <div class="tb-right">
      <span class="badge ${hardIssues.length ? 'bad' : 'ok'}">${hardIssues.length ? `⚠ ${hardIssues.length} ${t('conflicts')}` : `✓ ${t('noConflicts')}`}</span>
      <button data-act="print">🖨 ${t('print')}</button>
      <button class="ghost" data-act="csv">${t('exportCsv')}</button>
    </div>
  </section>

  ${under.length ? `<section class="tray no-print"><b>${t('unplaced')}:</b> ${unplacedChips}</section>`
    : D.placements.length ? `<p class="hint no-print">✓ ${t('allPlaced')}. ${t('dragHint')}</p>` : `<p class="hint no-print">${t('dragHint')}</p>`}
  ${hardIssues.length ? `<details class="conflicts no-print"><summary>${t('conflicts')} (${hardIssues.length})</summary><ul>${conflictList}</ul></details>` : ''}

  <section class="sheet">
    <div class="print-head">
      ${s.institution ? `<div class="inst">${esc(s.institution)}</div>` : ''}
      ${s.subtitle ? `<div class="subt">${esc(s.subtitle)}</div>` : ''}
      ${s.title ? `<h1 class="ttl">${esc(s.title)}</h1>` : ''}
    </div>
    <div class="grid-wrap">
      <table class="grid ${schedView}">
        <thead><tr><th rowspan="2" class="corner">${schedView === 'teacher' ? t('teachers') : t('classes')}</th>${head1}</tr><tr>${head2}</tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>
    ${(s.signRightTitle || s.signLeftTitle || s.placeDate) ? `<div class="signs">
      <div><div>${esc(s.signRightTitle)}</div><div class="sig-space"></div><b>${esc(s.signRightName)}</b></div>
      <div class="pd">${esc(s.placeDate)}</div>
      <div><div>${esc(s.signLeftTitle)}</div><div class="sig-space"></div><b>${esc(s.signLeftName)}</b></div>
    </div>` : ''}
  </section>`;
}

// ----- Settings tab -----
function viewSettings() {
  const s = D.settings;
  const f = (key, label, extra = '') => `<label class="field"><span>${label}</span><input data-set="${key}" value="${esc(s[key])}" ${extra}></label>`;
  return `
  <div class="settings">
    <section class="card">
      <h2>${t('tabSettings')}</h2>
      ${f('institution', t('institution'))}
      ${f('subtitle', t('subtitle'))}
      ${f('title', t('title'))}
      <fieldset class="field"><legend>${t('daysUsed')}</legend><div class="days">
        ${DAY_KEYS.map((d) => `<label class="check"><input type="checkbox" data-day="${d}" ${s.days.includes(d) ? 'checked' : ''}> ${dayName(lang, d)}</label>`).join('')}
      </div></fieldset>
      <div class="two">
        <label class="field"><span>${t('periods')}</span><input type="number" min="1" max="14" data-set="periods" value="${s.periods}"></label>
        <label class="field"><span>${t('maxPerDay')}</span><input type="number" min="1" max="6" data-set="maxPerDay" value="${s.maxPerDay}"></label>
      </div>
    </section>
    <section class="card">
      <h3>${t('signRight')}</h3>
      <div class="two">${f('signRightTitle', t('signTitle'))}${f('signRightName', t('signName'))}</div>
      <h3>${t('signLeft')}</h3>
      <div class="two">${f('signLeftTitle', t('signTitle'))}${f('signLeftName', t('signName'))}</div>
      ${f('placeDate', t('placeDate'))}
    </section>
    <section class="card">
      <div class="row-actions wrap">
        <button data-act="save-file">💾 ${t('saveFile')}</button>
        <label class="btn">📂 ${t('openFile')}<input type="file" accept=".json,application/json" data-act="open-file" hidden></label>
        <button class="ghost" data-act="sample">✨ ${t('trySample')}</button>
        <button class="danger" data-act="reset">${t('reset')}</button>
      </div>
    </section>
  </div>`;
}

// ---------- dialogs ----------
function pasteDialog() {
  openModal(`
    <h2>${t('pasteTitle')}</h2>
    <p class="hint">${t('pasteHint')}</p>
    <textarea rows="10" class="paste" placeholder="أ. أحمد\tالعقيدة\tأ/1\t3"></textarea>
    <div class="modal-actions"><button class="ghost" data-close>${t('cancel')}</button><button class="primary" data-ok>${t('import')}</button></div>`,
  (m) => {
    m.querySelector('[data-ok]').addEventListener('click', () => {
      const text = m.querySelector('textarea').value;
      const { data, added, errors } = parsePasted(text, D);
      commit(() => { Object.assign(D, data); started = true; });
      closeModal();
      toast(t('pasteResult', { n: added }) + (errors.length ? ' · ' + t('pasteErrors', { n: errors.length }) : ''), errors.length ? 'warn' : 'ok');
    });
  });
}

function fixedDialog(teacherId) {
  const s = D.settings;
  const teacher = D.teachers.find((x) => x.id === teacherId);
  const has = (d, p) => D.blocks.some((b) => b.teacherId === teacherId && b.day === d && b.period === p);
  const lastLabel = D.blocks.find((b) => b.teacherId === teacherId)?.label || t('defaultFixedLabel');
  openModal(`
    <h2>${t('fixedTitle')} ${esc(teacher?.name)}</h2>
    <p class="hint">${t('fixedHint')}</p>
    <label class="field"><span>${t('fixedLabel')}</span><input class="fx-label" value="${esc(lastLabel)}"></label>
    <div class="table-wrap"><table class="mini"><thead><tr><th></th>${Array.from({ length: s.periods }, (_, p) => `<th>${p + 1}</th>`).join('')}</tr></thead>
    <tbody>${s.days.map((d, di) => `<tr><th>${dayName(lang, d)}</th>${Array.from({ length: s.periods }, (_, p) =>
      `<td><button class="mini-slot ${has(di, p) ? 'on' : ''}" data-d="${di}" data-p="${p}" aria-pressed="${has(di, p)}"></button></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="modal-actions"><button class="primary" data-close>${t('close')}</button></div>`,
  (m) => {
    m.querySelectorAll('.mini-slot').forEach((b) => b.addEventListener('click', () => {
      const d = +b.dataset.d; const p = +b.dataset.p;
      const label = m.querySelector('.fx-label').value.trim() || t('defaultFixedLabel');
      history.push(JSON.stringify(D));
      const i = D.blocks.findIndex((x) => x.teacherId === teacherId && x.day === d && x.period === p);
      if (i >= 0) D.blocks.splice(i, 1); else D.blocks.push({ teacherId, day: d, period: p, label });
      b.classList.toggle('on', i < 0);
      b.setAttribute('aria-pressed', String(i < 0));
      persist();
    }));
    m.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', render));
  });
}

function cellDialog(td) {
  const rowId = td.dataset.row; const day = +td.dataset.day; const period = +td.dataset.period;
  const { T, C, S, L } = lookups();
  const s = D.settings;
  const at = D.placements.map((p, i) => [p, i]).filter(([p]) => {
    const l = L.get(p.lessonId);
    return l && p.day === day && p.period === period && (schedView === 'teacher' ? l.teacherId : l.classId) === rowId;
  });
  const placedCount = new Map();
  for (const p of D.placements) placedCount.set(p.lessonId, (placedCount.get(p.lessonId) || 0) + 1);
  const candidates = D.lessons.filter((l) => (schedView === 'teacher' ? l.teacherId : l.classId) === rowId && (placedCount.get(l.id) || 0) < l.count);
  const blk = schedView === 'teacher' && D.blocks.find((b) => b.teacherId === rowId && b.day === day && b.period === period);
  const rowName = (schedView === 'teacher' ? T : C).get(rowId)?.name;

  openModal(`
    <h2>${esc(rowName)} · ${dayName(lang, s.days[day])} ${period + 1}</h2>
    ${at.map(([p, i]) => {
      const l = L.get(p.lessonId);
      return `<div class="placed-item" style="--c:${esc(S.get(l.subjectId)?.color)}">
        <div><b>${esc(S.get(l.subjectId)?.name)}</b> · ${esc(C.get(l.classId)?.name)} · ${esc(T.get(l.teacherId)?.name)}</div>
        <div class="row-actions"><button data-lock="${i}">${p.locked ? '🔓 ' + t('unlock') : '🔒 ' + t('lock')}</button><button class="danger" data-remove="${i}">${t('remove')}</button></div>
      </div>`;
    }).join('')}
    ${candidates.length ? `<h3>${t('place')}</h3><div class="cands">${candidates.map((l) =>
      `<button class="cand" data-place="${l.id}" style="--c:${esc(S.get(l.subjectId)?.color)}"><b>${esc(S.get(l.subjectId)?.name)}</b>
       ${esc(schedView === 'teacher' ? C.get(l.classId)?.name : T.get(l.teacherId)?.name)} <em>${t('remaining')} ${l.count - (placedCount.get(l.id) || 0)}</em></button>`).join('')}</div>` : ''}
    ${schedView === 'teacher' ? `<div class="modal-actions"><button class="ghost" data-fixed>${blk ? t('clearFixed') : t('markFixed')}</button><button class="primary" data-close>${t('close')}</button></div>`
      : `<div class="modal-actions"><button class="primary" data-close>${t('close')}</button></div>`}`,
  (m) => {
    m.querySelectorAll('[data-lock]').forEach((b) => b.addEventListener('click', () => { closeModal(); commit(() => { const p = D.placements[+b.dataset.lock]; p.locked = !p.locked; }); }));
    m.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => { closeModal(); commit(() => { D.placements.splice(+b.dataset.remove, 1); }); }));
    m.querySelectorAll('[data-place]').forEach((b) => b.addEventListener('click', () => {
      closeModal(); commit(() => { D.placements.push({ lessonId: b.dataset.place, day, period, locked: true }); });
    }));
    m.querySelector('[data-fixed]')?.addEventListener('click', () => {
      closeModal();
      commit(() => {
        const i = D.blocks.findIndex((x) => x.teacherId === rowId && x.day === day && x.period === period);
        if (i >= 0) D.blocks.splice(i, 1);
        else D.blocks.push({ teacherId: rowId, day, period, label: D.blocks.find((x) => x.teacherId === rowId)?.label || t('defaultFixedLabel') });
      });
    });
  });
}

// ---------- actions ----------
function runGenerate() {
  const s = D.settings;
  const res = generate(validData(), { seed: Math.floor(Math.random() * 1e9), maxPerDay: +s.maxPerDay || 2, keep: keepLocked ? 'locked' : 'none', timeLimitMs: 4000 });
  commit(() => { D.placements = res.placements; });
  if (res.complete) toast('✓ ' + t('generated', { ms: res.stats.ms }), 'ok');
  else toast(t('incomplete', { n: res.unplaced.reduce((a, u) => a + u.missing, 0) }), 'warn');
}

function exportCsv() {
  const { T, C, S, L } = lookups();
  const s = D.settings;
  const lines = [[t('teacher'), t('daysUsed'), '#', t('subject'), t('klass')].join(',')];
  const sorted = [...D.placements].sort((a, b) => a.day - b.day || a.period - b.period);
  for (const p of sorted) {
    const l = L.get(p.lessonId);
    if (!l) continue;
    lines.push([T.get(l.teacherId)?.name, dayName(lang, s.days[p.day]), p.period + 1, S.get(l.subjectId)?.name, C.get(l.classId)?.name]
      .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  }
  download('jadwal.csv', '﻿' + lines.join('\n'), 'text/csv;charset=utf-8');
}

function moveTo(pidx, rowId, day, period) {
  const { L } = lookups();
  const p = D.placements[pidx];
  const l = L.get(p.lessonId);
  const own = schedView === 'teacher' ? l.teacherId : l.classId;
  if (own !== rowId) { toast(schedView === 'teacher' ? t('cTeacher') : t('cClass'), 'warn'); return; }
  if (p.day === day && p.period === period) return;
  commit(() => {
    const other = D.placements.findIndex((q, i) => i !== pidx && q.day === day && q.period === period &&
      (schedView === 'teacher' ? L.get(q.lessonId)?.teacherId : L.get(q.lessonId)?.classId) === rowId);
    if (other >= 0) { D.placements[other].day = p.day; D.placements[other].period = p.period; }
    p.day = day; p.period = period; p.locked = true;
  });
}

// ---------- bindings ----------
function bind() {
  const app = $('#app');
  app.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; persist(); render(); window.scrollTo(0, 0); }));
  app.querySelector('.lang')?.addEventListener('change', (e) => { lang = e.target.value; persist(); render(); });

  // tabel beban mengajar
  app.querySelectorAll('tr[data-lesson] input').forEach((inp) => inp.addEventListener('change', () => {
    const id = inp.closest('tr').dataset.lesson;
    const field = inp.dataset.field;
    commit(() => {
      const l = D.lessons.find((x) => x.id === id);
      if (field === 'count') l.count = Math.max(1, Math.min(20, Math.round(+inp.value || 1)));
      else {
        const list = { teacher: 'teachers', subject: 'subjects', class: 'classes' }[field];
        const ent = ensureEntity(list, inp.value);
        l[{ teacher: 'teacherId', subject: 'subjectId', class: 'classId' }[field]] = ent?.id || '';
      }
      cleanupOrphans();
    });
  }));
  app.querySelectorAll('[data-rename]').forEach((inp) => inp.addEventListener('change', () => commit(() => {
    const x = D[inp.dataset.rename].find((e) => e.id === inp.dataset.id);
    if (x && inp.value.trim()) x.name = inp.value.trim();
  })));
  app.querySelectorAll('[data-color]').forEach((inp) => inp.addEventListener('change', () => commit(() => {
    const x = D.subjects.find((e) => e.id === inp.dataset.color);
    if (x) x.color = inp.value;
  })));

  // pengaturan
  app.querySelectorAll('[data-set]').forEach((inp) => inp.addEventListener('change', () => commit(() => {
    const k = inp.dataset.set;
    if (k === 'periods') {
      D.settings.periods = Math.max(1, Math.min(14, Math.round(+inp.value || 5)));
      D.placements = D.placements.filter((p) => p.period < D.settings.periods);
      D.blocks = D.blocks.filter((b) => b.period < D.settings.periods);
    } else if (k === 'maxPerDay') D.settings.maxPerDay = Math.max(1, Math.min(6, Math.round(+inp.value || 2)));
    else D.settings[k] = inp.value;
  })));
  app.querySelectorAll('[data-day]').forEach((inp) => inp.addEventListener('change', () => commit(() => {
    const old = D.settings.days;
    const next = DAY_KEYS.filter((d) => (d === inp.dataset.day ? inp.checked : old.includes(d)));
    if (!next.length) return;
    const map = (di) => next.indexOf(old[di]);
    D.placements = D.placements.map((p) => ({ ...p, day: map(p.day) })).filter((p) => p.day >= 0);
    D.blocks = D.blocks.map((b) => ({ ...b, day: map(b.day) })).filter((b) => b.day >= 0);
    D.settings.days = next;
  })));
  app.querySelector('[data-act="open-file"]')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.lessons)) throw new Error('format');
      commit(() => { D = { ...emptyData(), ...data, settings: { ...emptyData().settings, ...data.settings } }; });
      started = true; toast('✓ ' + file.name, 'ok');
    } catch { toast('✕ ' + file.name, 'warn'); }
  });

  // jadwal
  app.querySelector('[data-act="keep"]')?.addEventListener('change', (e) => { keepLocked = e.target.checked; });
  const search = app.querySelector('[data-act="search"]');
  search?.addEventListener('input', () => {
    query = search.value;
    const pos = search.selectionStart;
    render();
    const s2 = $('#app [data-act="search"]'); s2.focus(); s2.setSelectionRange(pos, pos);
  });
  app.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { schedView = b.dataset.view; render(); }));

  const grid = app.querySelector('.grid');
  if (grid) {
    grid.addEventListener('click', (e) => { const td = e.target.closest('td.slot'); if (td) cellDialog(td); });
    grid.addEventListener('dragstart', (e) => {
      const el = e.target.closest('.lesson');
      if (!el) return;
      e.dataTransfer.setData('text/plain', 'p:' + el.dataset.pidx);
      e.dataTransfer.effectAllowed = 'move';
      el.classList.add('dragging');
    });
    grid.addEventListener('dragover', (e) => { const td = e.target.closest('td.slot'); if (td) { e.preventDefault(); td.classList.add('over'); } });
    grid.addEventListener('dragleave', (e) => { e.target.closest('td.slot')?.classList.remove('over'); });
    grid.addEventListener('drop', (e) => {
      const td = e.target.closest('td.slot');
      if (!td) return;
      e.preventDefault();
      const v = e.dataTransfer.getData('text/plain');
      const day = +td.dataset.day; const period = +td.dataset.period; const rowId = td.dataset.row;
      if (v.startsWith('p:')) moveTo(+v.slice(2), rowId, day, period);
      else if (v.startsWith('l:')) {
        const l = D.lessons.find((x) => x.id === v.slice(2));
        const own = schedView === 'teacher' ? l?.teacherId : l?.classId;
        if (own !== rowId) { toast(schedView === 'teacher' ? t('cTeacher') : t('cClass'), 'warn'); return; }
        commit(() => { D.placements.push({ lessonId: l.id, day, period, locked: true }); });
      }
    });
  }
  app.querySelectorAll('.chip[data-lesson]').forEach((c) => c.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', 'l:' + c.dataset.lesson);
  }));
}

$('#app').addEventListener('click', (e) => {
  const app = $('#app');
    const b = e.target.closest('[data-act]');
    if (!b || b.tagName === 'INPUT') return;
    const act = b.dataset.act;
    if (act === 'undo') undo();
    else if (act === 'sample') { history.push(JSON.stringify(D)); D = sampleData(); started = true; tab = 'data'; persist(); render(); toast('✓ ' + t('trySample'), 'ok'); }
    else if (act === 'paste') pasteDialog();
    else if (act === 'start') { started = true; commit(() => { D.lessons.push({ id: defaultId(), teacherId: '', subjectId: '', classId: '', count: 2 }); }); }
    else if (act === 'add-lesson') {
      commit(() => {
        const last = D.lessons[D.lessons.length - 1];
        D.lessons.push({ id: defaultId(), teacherId: last?.teacherId || '', subjectId: last?.subjectId || '', classId: '', count: last?.count || 2 });
      });
      app.querySelector('tbody tr:last-child [data-field="class"]')?.focus();
    }
    else if (act === 'del-lesson') commit(() => { const id = b.closest('tr').dataset.lesson; D.lessons = D.lessons.filter((l) => l.id !== id); cleanupOrphans(); });
    else if (act === 'fixed') fixedDialog(b.dataset.id);
    else if (act === 'generate-go') { tab = 'schedule'; runGenerate(); window.scrollTo(0, 0); }
    else if (act === 'generate') runGenerate();
    else if (act === 'print') window.print();
    else if (act === 'csv') exportCsv();
    else if (act === 'save-file') download(`jadwal-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(D, null, 2), 'application/json');
    else if (act === 'reset') { if (confirm(t('resetConfirm'))) { commit(() => { D = emptyData(); }); started = false; render(); } }
  });


render();
