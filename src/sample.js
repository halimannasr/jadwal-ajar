// Data contoh fiktif (nama dosen rekaan) untuk mencoba aplikasi.
import { PALETTE } from './solver.js';

export function sampleData() {
  const classes = ['أ/1', 'ب/1', 'ج/1', 'أ/3', 'ب/3', 'ج/3', 'أ/5', 'ب/5', 'أ/7', 'ب/7'];
  const subjects = ['العقيدة', 'النحو', 'الصرف', 'الفقه', 'الحديث', 'التفسير', 'البلاغة', 'أصول الفقه', 'السيرة', 'التربية', 'الإنجليزية', 'علم النفس'];
  const load = [
    ['أ. أحمد', 'العقيدة', ['أ/1', 'ب/1', 'أ/3', 'أ/5'], 3],
    ['د. خالد', 'النحو', ['أ/1', 'ب/1', 'ج/1'], 4],
    ['أ. محمود', 'الصرف', ['أ/3', 'ب/3', 'ج/3'], 3],
    ['د. يوسف', 'الفقه', ['أ/5', 'ب/5', 'أ/7'], 3],
    ['أ. عمر', 'الحديث', ['ج/1', 'ب/3', 'ب/7'], 3],
    ['أة. فاطمة', 'التفسير', ['أ/1', 'أ/3', 'ج/3', 'ب/5'], 3],
    ['أ. سالم', 'البلاغة', ['ب/3', 'ج/3', 'أ/5'], 3],
    ['د. إبراهيم', 'أصول الفقه', ['أ/5', 'ب/5', 'أ/7', 'ب/7'], 2],
    ['أة. مريم', 'السيرة', ['ب/1', 'ج/1', 'أ/3'], 2],
    ['أ. حسن', 'التربية', ['أ/1', 'ج/1', 'أ/7'], 3],
    ['أة. نور', 'الإنجليزية', ['ب/5', 'أ/7', 'ب/7'], 3],
    ['د. علي', 'علم النفس', ['أ/5', 'ب/7', 'ج/3'], 2],
  ];
  let n = 0;
  const id = (p) => `${p}${++n}`;
  const S = subjects.map((name, i) => ({ id: id('s'), name, color: PALETTE[i % PALETTE.length] }));
  const C = classes.map((name) => ({ id: id('c'), name }));
  const T = [];
  const lessons = [];
  const blocks = [];
  load.forEach(([tn, sn, cls, count], i) => {
    const tch = { id: id('t'), name: tn };
    T.push(tch);
    const sub = S.find((s) => s.name === sn);
    for (const cn of cls) lessons.push({ id: id('l'), teacherId: tch.id, subjectId: sub.id, classId: C.find((c) => c.name === cn).id, count });
    // dua jam penelitian berurutan per dosen
    blocks.push({ teacherId: tch.id, day: i % 6, period: 0, label: 'ساعة البحث' }, { teacherId: tch.id, day: i % 6, period: 1, label: 'ساعة البحث' });
  });
  return {
    settings: {
      institution: 'معهد المثال للدراسات الإسلامية',
      subtitle: 'مثال — بيانات تجريبية',
      title: 'جدول التدريس للفصل الدراسي الأول 2026 - 2027 م',
      days: ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'],
      periods: 5,
      maxPerDay: 2,
      signRightTitle: 'رئيس قسم التعليم', signRightName: '',
      signLeftTitle: 'مدير الجامعة', signLeftName: '',
      placeDate: '',
    },
    teachers: T, classes: C, subjects: S, lessons, blocks, placements: [],
  };
}
