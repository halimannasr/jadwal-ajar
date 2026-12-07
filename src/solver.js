/**
 * Mesin penyusun jadwal mengajar.
 *
 * Data:
 *   settings: { days: ['sat','sun',...], periods: 5 }
 *   teachers: [{ id, name }]
 *   classes:  [{ id, name }]
 *   subjects: [{ id, name, color }]
 *   lessons:  [{ id, teacherId, subjectId, classId, count }]   // count = pertemuan per minggu
 *   blocks:   [{ teacherId, day, period, label }]               // jam tetap, mis. "ساعة البحث"
 *   placements: [{ lessonId, day, period, locked }]
 *
 * day = indeks ke settings.days, period = 0..periods-1.
 */

/** Pseudo-random deterministik (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const slotKey = (day, period) => `${day}:${period}`;

/**
 * Cari semua bentrok dan masalah pada jadwal.
 * @returns {{type:string, day?:number, period?:number, ids:string[], message:string}[]}
 */
export function findConflicts(data) {
  const { lessons, blocks = [], placements = [] } = data;
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const issues = [];
  const teacherAt = new Map();
  const classAt = new Map();
  const blocked = new Set(blocks.map((b) => `${b.teacherId}@${slotKey(b.day, b.period)}`));
  const placedCount = new Map();

  for (const p of placements) {
    const l = lessonById.get(p.lessonId);
    if (!l) {
      issues.push({ type: 'orphan', ids: [p.lessonId], day: p.day, period: p.period, message: 'placement for unknown lesson' });
      continue;
    }
    placedCount.set(l.id, (placedCount.get(l.id) || 0) + 1);
    const tk = `${l.teacherId}@${slotKey(p.day, p.period)}`;
    const ck = `${l.classId}@${slotKey(p.day, p.period)}`;
    if (blocked.has(tk)) {
      issues.push({ type: 'blocked', ids: [l.id], day: p.day, period: p.period, teacherId: l.teacherId });
    }
    if (teacherAt.has(tk)) {
      issues.push({ type: 'teacher', ids: [teacherAt.get(tk), l.id], day: p.day, period: p.period, teacherId: l.teacherId });
    } else teacherAt.set(tk, l.id);
    if (l.classId) {
      if (classAt.has(ck)) {
        issues.push({ type: 'class', ids: [classAt.get(ck), l.id], day: p.day, period: p.period, classId: l.classId });
      } else classAt.set(ck, l.id);
    }
  }
  for (const l of lessons) {
    const n = placedCount.get(l.id) || 0;
    if (n > l.count) issues.push({ type: 'over', ids: [l.id], placed: n, count: l.count });
    else if (n < l.count) issues.push({ type: 'under', ids: [l.id], placed: n, count: l.count });
  }
  return issues;
}

/**
 * Susun jadwal otomatis.
 *
 * Aturan wajib: dosen dan kelas tidak boleh bentrok; jam tetap dosen tidak diisi;
 * satu penugasan paling banyak `maxPerDay` pertemuan per hari.
 * Preferensi: pertemuan satu penugasan disebar ke hari berbeda, beban harian rata.
 * Penempatan yang dikunci (`locked`) dipertahankan.
 *
 * @param {object} data
 * @param {{seed?:number, maxPerDay?:number, timeLimitMs?:number, keep?:'locked'|'all'|'none'}} [options]
 * @returns {{placements:object[], unplaced:{lessonId:string, missing:number}[], complete:boolean, stats:object}}
 */
export function generate(data, options = {}) {
  const { seed = 1, maxPerDay = 2, timeLimitMs = 3000, keep = 'locked' } = options;
  const { settings, lessons, blocks = [] } = data;
  const nDays = settings.days.length;
  const nPer = settings.periods;
  const nSlots = nDays * nPer;
  const lessonById = new Map(lessons.map((l) => [l.id, l]));
  const t0 = Date.now();

  // Penempatan yang dipertahankan.
  const kept = (data.placements || []).filter((p) => {
    if (!lessonById.has(p.lessonId) || p.day >= nDays || p.period >= nPer) return false;
    return keep === 'all' || (keep === 'locked' && p.locked);
  });

  const teacherIds = [...new Set(lessons.map((l) => l.teacherId))];
  const classIds = [...new Set(lessons.map((l) => l.classId).filter(Boolean))];

  function baseState() {
    const tBusy = new Map(teacherIds.map((t) => [t, new Uint8Array(nSlots)]));
    const cBusy = new Map(classIds.map((c) => [c, new Uint8Array(nSlots)]));
    const lDay = new Map(lessons.map((l) => [l.id, new Uint8Array(nDays)]));
    const tDay = new Map(teacherIds.map((t) => [t, new Uint8Array(nDays)]));
    const cDay = new Map(classIds.map((c) => [c, new Uint8Array(nDays)]));
    for (const b of blocks) {
      if (tBusy.has(b.teacherId) && b.day < nDays && b.period < nPer) tBusy.get(b.teacherId)[b.day * nPer + b.period] = 2;
    }
    const placed = [];
    const remaining = new Map(lessons.map((l) => [l.id, l.count]));
    const st = { tBusy, cBusy, lDay, tDay, cDay, placed, remaining };
    for (const p of kept) {
      const l = lessonById.get(p.lessonId);
      const s = p.day * nPer + p.period;
      if (remaining.get(l.id) <= 0) continue;
      if (tBusy.get(l.teacherId)[s] || (l.classId && cBusy.get(l.classId)[s])) continue;
      place(st, l, s, !!p.locked);
    }
    return st;
  }

  function place(st, l, s, locked = false) {
    const d = Math.floor(s / nPer);
    st.tBusy.get(l.teacherId)[s] = 1;
    if (l.classId) st.cBusy.get(l.classId)[s] = 1;
    st.lDay.get(l.id)[d]++;
    st.tDay.get(l.teacherId)[d]++;
    if (l.classId) st.cDay.get(l.classId)[d]++;
    st.remaining.set(l.id, st.remaining.get(l.id) - 1);
    st.placed.push({ lessonId: l.id, day: d, period: s % nPer, locked, _s: s });
  }

  function unplace(st) {
    const p = st.placed.pop();
    const l = lessonById.get(p.lessonId);
    const s = p._s;
    st.tBusy.get(l.teacherId)[s] = 0;
    if (l.classId) st.cBusy.get(l.classId)[s] = 0;
    st.lDay.get(l.id)[p.day]--;
    st.tDay.get(l.teacherId)[p.day]--;
    if (l.classId) st.cDay.get(l.classId)[p.day]--;
    st.remaining.set(l.id, st.remaining.get(l.id) + 1);
  }

  function domain(st, l) {
    const out = [];
    const tb = st.tBusy.get(l.teacherId);
    const cb = l.classId ? st.cBusy.get(l.classId) : null;
    const ld = st.lDay.get(l.id);
    for (let s = 0; s < nSlots; s++) {
      if (tb[s] || (cb && cb[s])) continue;
      if (ld[Math.floor(s / nPer)] >= maxPerDay) continue;
      out.push(s);
    }
    return out;
  }

  function score(st, l, s, rand) {
    const d = Math.floor(s / nPer);
    let sc = st.lDay.get(l.id)[d] * 10; // sebar ke hari berbeda
    sc += st.tDay.get(l.teacherId)[d] * 1.5; // beban dosen merata
    if (l.classId) sc += st.cDay.get(l.classId)[d] * 1.5; // beban kelas merata
    return sc + rand() * 2;
  }

  function pickNext(st) {
    let best = null;
    let bestDom = null;
    for (const l of lessons) {
      if (st.remaining.get(l.id) <= 0) continue;
      const dom = domain(st, l);
      if (!best || dom.length < bestDom.length ||
          (dom.length === bestDom.length && st.remaining.get(l.id) > st.remaining.get(best.id))) {
        best = l;
        bestDom = dom;
        if (dom.length === 0) break;
      }
    }
    return best ? { l: best, dom: bestDom } : null;
  }

  let bestPartial = null;
  const totalNeeded = lessons.reduce((a, l) => a + l.count, 0);

  function record(st) {
    if (!bestPartial || st.placed.length > bestPartial.length) bestPartial = st.placed.map((p) => ({ ...p }));
  }

  let attempt = 0;
  let solved = null;
  while (Date.now() - t0 < timeLimitMs) {
    const rand = rng(seed + attempt * 7919);
    const st = baseState();
    let budget = 20000 + totalNeeded * 50;
    const dfs = () => {
      const next = pickNext(st);
      if (!next) return true;
      if (next.dom.length === 0) { record(st); return false; }
      if (--budget <= 0 || Date.now() - t0 > timeLimitMs) { record(st); return false; }
      const ordered = next.dom.map((s) => [s, score(st, next.l, s, rand)]).sort((a, b) => a[1] - b[1]);
      const tryN = Math.min(ordered.length, 4);
      for (let i = 0; i < tryN; i++) {
        place(st, next.l, ordered[i][0]);
        if (dfs()) return true;
        unplace(st);
        if (budget <= 0) return false;
      }
      return false;
    };
    if (dfs()) { solved = st.placed.map((p) => ({ ...p })); break; }
    attempt++;
  }

  let placements = solved || null;
  if (!placements) {
    // Tidak ada solusi lengkap: lengkapi hasil parsial terbaik secara rakus.
    const st = baseState();
    const keptCount = st.placed.length;
    const partial = (bestPartial || []).slice(keptCount);
    for (const p of partial) {
      const l = lessonById.get(p.lessonId);
      if (st.remaining.get(l.id) > 0 && !st.tBusy.get(l.teacherId)[p._s] && !(l.classId && st.cBusy.get(l.classId)[p._s])) {
        place(st, l, p._s);
      }
    }
    const rand = rng(seed);
    for (;;) {
      const next = pickNext(st);
      if (!next) break;
      if (next.dom.length === 0) {
        // tandai sebagai tidak bisa ditempatkan: kurangi sisa agar tidak dipilih lagi
        st.remaining.set(next.l.id, -st.remaining.get(next.l.id) - 1);
        continue;
      }
      const s = next.dom.map((x) => [x, score(st, next.l, x, rand)]).sort((a, b) => a[1] - b[1])[0][0];
      place(st, next.l, s);
    }
    placements = st.placed.map((p) => ({ ...p }));
  }

  for (const p of placements) delete p._s;
  const count = new Map();
  for (const p of placements) count.set(p.lessonId, (count.get(p.lessonId) || 0) + 1);
  const unplaced = lessons
    .filter((l) => (count.get(l.id) || 0) < l.count)
    .map((l) => ({ lessonId: l.id, missing: l.count - (count.get(l.id) || 0) }));

  return {
    placements,
    unplaced,
    complete: unplaced.length === 0,
    stats: { attempts: attempt + 1, ms: Date.now() - t0, placed: placements.length, needed: totalNeeded },
  };
}

/**
 * Ubah teks tempelan dari Excel/Sheets menjadi data.
 * Setiap baris: Dosen <TAB> Mata kuliah <TAB> Kelas <TAB> Jumlah pertemuan per minggu
 * (pemisah boleh TAB, titik koma, atau |). Baris judul dilewati jika kolom ke-4 bukan angka.
 */
export function parsePasted(text, existing = { teachers: [], classes: [], subjects: [], lessons: [] }, makeId = defaultId) {
  const out = {
    teachers: [...existing.teachers],
    classes: [...existing.classes],
    subjects: [...existing.subjects],
    lessons: [...existing.lessons],
  };
  const find = (list, name) => list.find((x) => x.name.trim() === name.trim());
  const ensure = (list, name, extra = {}) => {
    let x = find(list, name);
    if (!x) { x = { id: makeId(), name: name.trim(), ...extra }; list.push(x); }
    return x;
  };
  const errors = [];
  let added = 0;
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const cols = line.split(/\t|;|\|/).map((c) => c.trim());
    if (cols.length < 4) { errors.push({ line: i + 1, text: line }); return; }
    const n = Number(cols[3].replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) {
      if (i === 0) return; // baris judul
      errors.push({ line: i + 1, text: line });
      return;
    }
    const t = ensure(out.teachers, cols[0]);
    const s = ensure(out.subjects, cols[1], { color: PALETTE[out.subjects.length % PALETTE.length] });
    const c = ensure(out.classes, cols[2]);
    const same = out.lessons.find((l) => l.teacherId === t.id && l.subjectId === s.id && l.classId === c.id);
    if (same) same.count = Math.round(n);
    else out.lessons.push({ id: makeId(), teacherId: t.id, subjectId: s.id, classId: c.id, count: Math.round(n) });
    added++;
  });
  return { data: out, added, errors };
}

export const PALETTE = [
  '#FDE68A', '#BFDBFE', '#BBF7D0', '#FBCFE8', '#FED7AA', '#DDD6FE', '#A5F3FC', '#FECACA', '#D9F99D', '#E5E7EB',
];

let counter = 0;
export function defaultId() {
  counter++;
  return `x${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}
