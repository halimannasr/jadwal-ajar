import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, findConflicts, parsePasted } from '../src/solver.js';

const DAYS = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'];

/** Contoh menyerupai jadwal pesantren: banyak dosen, kelas, 6 hari x 5 jam. */
function sample({ teachers = 20, classes = 9, perTeacher = 4, count = 3, seed = 3 } = {}) {
  let s = seed;
  const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const T = Array.from({ length: teachers }, (_, i) => ({ id: `t${i}`, name: `Dosen ${i}` }));
  const C = Array.from({ length: classes }, (_, i) => ({ id: `c${i}`, name: `Kelas ${i}` }));
  const S = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: `Mapel ${i}`, color: '#eee' }));
  const lessons = [];
  const classLoad = new Map();
  T.forEach((t, ti) => {
    for (let k = 0; k < perTeacher; k++) {
      let c;
      for (let tries = 0; tries < 50; tries++) {
        c = C[Math.floor(r() * C.length)];
        if ((classLoad.get(c.id) || 0) + count <= 24) break;
      }
      classLoad.set(c.id, (classLoad.get(c.id) || 0) + count);
      lessons.push({ id: `l${ti}_${k}`, teacherId: t.id, subjectId: S[(ti + k) % S.length].id, classId: c.id, count });
    }
  });
  // Jam tetap "ساعة البحث": 2 jam per dosen pada hari tertentu
  const blocks = T.flatMap((t, i) => [0, 1].map((p) => ({ teacherId: t.id, day: i % 6, period: p, label: 'ساعة البحث' })));
  return { settings: { days: DAYS, periods: 5 }, teachers: T, classes: C, subjects: S, lessons, blocks, placements: [] };
}

const hard = (issues) => issues.filter((i) => ['teacher', 'class', 'blocked', 'over'].includes(i.type));

test('menyusun jadwal lengkap tanpa bentrok', () => {
  const data = sample();
  const res = generate(data, { seed: 42 });
  assert.equal(res.complete, true, `tidak lengkap: ${JSON.stringify(res.unplaced)}`);
  const issues = findConflicts({ ...data, placements: res.placements });
  assert.deepEqual(hard(issues), []);
  assert.equal(issues.filter((i) => i.type === 'under').length, 0);
});

test('jam tetap (ساعة البحث) tidak pernah diisi', () => {
  const data = sample();
  const res = generate(data);
  const blocked = new Set(data.blocks.map((b) => `${b.teacherId}:${b.day}:${b.period}`));
  const byId = new Map(data.lessons.map((l) => [l.id, l]));
  for (const p of res.placements) {
    assert.ok(!blocked.has(`${byId.get(p.lessonId).teacherId}:${p.day}:${p.period}`));
  }
});

test('pertemuan satu penugasan disebar ke hari berbeda', () => {
  const data = sample();
  const res = generate(data, { maxPerDay: 2 });
  const perDay = new Map();
  for (const p of res.placements) {
    const k = `${p.lessonId}:${p.day}`;
    perDay.set(k, (perDay.get(k) || 0) + 1);
  }
  assert.ok([...perDay.values()].every((v) => v <= 2));
  // mayoritas tersebar penuh (1 per hari)
  const spread = [...perDay.values()].filter((v) => v === 1).length / perDay.size;
  assert.ok(spread > 0.8, `sebaran ${spread}`);
});

test('penempatan terkunci dipertahankan', () => {
  const data = sample();
  data.placements = [{ lessonId: 'l0_0', day: 5, period: 4, locked: true }];
  const res = generate(data);
  assert.ok(res.placements.some((p) => p.lessonId === 'l0_0' && p.day === 5 && p.period === 4 && p.locked));
  assert.deepEqual(hard(findConflicts({ ...data, placements: res.placements })), []);
});

test('kasus mustahil dilaporkan, bukan dipaksa bentrok', () => {
  const data = {
    settings: { days: ['sat'], periods: 2 },
    teachers: [{ id: 't', name: 'A' }],
    classes: [{ id: 'c', name: 'K' }],
    subjects: [{ id: 's', name: 'S' }],
    lessons: [{ id: 'l1', teacherId: 't', subjectId: 's', classId: 'c', count: 2 },
              { id: 'l2', teacherId: 't', subjectId: 's', classId: 'c', count: 2 }],
    blocks: [],
  };
  const res = generate(data, { timeLimitMs: 300 });
  assert.equal(res.complete, false);
  assert.equal(res.placements.length, 2);
  assert.equal(res.unplaced.reduce((a, u) => a + u.missing, 0), 2);
  assert.deepEqual(hard(findConflicts({ ...data, placements: res.placements })), []);
});

test('findConflicts mendeteksi bentrok dosen, kelas, dan jam tetap', () => {
  const data = {
    lessons: [{ id: 'a', teacherId: 't1', classId: 'c1', count: 1 },
              { id: 'b', teacherId: 't1', classId: 'c2', count: 1 },
              { id: 'c', teacherId: 't2', classId: 'c1', count: 1 }],
    blocks: [{ teacherId: 't2', day: 0, period: 0 }],
    placements: [{ lessonId: 'a', day: 0, period: 0 }, { lessonId: 'b', day: 0, period: 0 }, { lessonId: 'c', day: 0, period: 0 }],
  };
  const types = findConflicts(data).map((i) => i.type).sort();
  assert.deepEqual(types, ['blocked', 'class', 'teacher']);
});

test('skala besar (50 dosen, 25 kelas) selesai cepat', () => {
  const data = sample({ teachers: 50, classes: 25, perTeacher: 3, count: 3 });
  const res = generate(data, { timeLimitMs: 4000 });
  assert.deepEqual(hard(findConflicts({ ...data, placements: res.placements })), []);
  assert.ok(res.stats.ms < 5000);
  assert.equal(res.complete, true, `${res.placements.length}/${res.stats.needed}`);
});

test('tempel dari Excel membuat dosen, mapel, kelas, dan penugasan', () => {
  let n = 0;
  const id = () => `id${++n}`;
  const text = 'Dosen\tMata kuliah\tKelas\tJam\nأ. منير أحمد\tالعقيدة\tأ/1\t3\nأ. منير أحمد\tالعقيدة\tب/5\t2\nد. جمال\tالتفسير\tأ/1\t4\nbaris salah';
  const { data, added, errors } = parsePasted(text, undefined, id);
  assert.equal(added, 3);
  assert.equal(data.teachers.length, 2);
  assert.equal(data.subjects.length, 2);
  assert.equal(data.classes.length, 2);
  assert.equal(data.lessons.length, 3);
  assert.equal(errors.length, 1);
});
