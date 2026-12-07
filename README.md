# جدول التدريس · Jadwal Ajar

**Penyusun jadwal mengajar otomatis tanpa bentrok** untuk pesantren, ma'had, dan perguruan tinggi. Antarmuka dalam **bahasa Arab (kanan-ke-kiri), Indonesia, dan Inggris**. Berjalan langsung di browser, tanpa instalasi dan tanpa server.

> **[Buka aplikasinya →](https://halimannasr.github.io/jadwal-ajar/)**

[English below](#english) · [العربية](#العربية)

![Tampilan jadwal per dosen](docs/jadwal-ar.png)

## Fitur

- **Susun otomatis** dalam hitungan detik: dosen dan kelas tidak pernah bentrok, pertemuan satu mata kuliah disebar ke hari berbeda, beban harian dibuat merata.
- **Jam tetap** per dosen, misalnya *ساعة البحث* (jam penelitian), yang tidak akan diisi jadwal.
- **Edit manual dengan seret-lepas**: pindahkan atau tukar pertemuan; klik slot kosong untuk menambah. Pertemuan yang diubah manual otomatis **dikunci**, sehingga tetap di tempatnya saat jadwal disusun ulang.
- **Deteksi bentrok** langsung terlihat (merah) dan daftar **pertemuan yang belum terjadwal** yang bisa diseret ke tabel.
- **Tempel dari Excel/Google Sheets**: salin empat kolom (Dosen | Mata kuliah | Kelas | Jumlah pertemuan), selesai.
- Dua tampilan: **per dosen** (seperti jadwal resmi) dan **per kelas**.
- **Cetak / PDF** A4 lanskap lengkap dengan kop lembaga, judul, dan kolom tanda tangan.
- Hari belajar dan jumlah jam per hari bisa diatur (default Sabtu–Kamis, 5 jam).
- Data tersimpan otomatis di browser; bisa **disimpan/dibuka sebagai file** dan **diekspor ke CSV**.
- Tombol **Urungkan** (Ctrl+Z).

## Cara pakai

1. Buka aplikasinya, pilih **Coba dengan data contoh** untuk melihat cara kerjanya, atau **Tempel dari Excel** untuk data Anda.
2. Di tab **Data**, periksa beban mengajar. Klik tombol ⏸ di samping nama dosen untuk mengatur **jam tetap**.
3. Tekan **⚡ Susun otomatis**.
4. Rapikan di tab **Jadwal** dengan seret-lepas, lalu **Cetak / PDF**.
5. Isi nama lembaga, judul, dan penanda tangan di tab **Pengaturan**.

## Privasi

Semua data tetap di komputer Anda (penyimpanan browser). Tidak ada yang dikirim ke server mana pun.

## Untuk pengembang

Tanpa *build step*: HTML, CSS, dan JavaScript modul biasa.

```
index.html
src/
  solver.js    # mesin penyusun (backtracking + heuristik MRV), deteksi bentrok, parser tempelan
  app.js       # antarmuka
  i18n.js      # teks Arab / Indonesia / Inggris
  sample.js    # data contoh fiktif
  styles.css
test/solver.test.js
```

```bash
npm test                 # menjalankan tes mesin penyusun
python3 -m http.server   # lalu buka http://localhost:8000
```

`solver.js` bisa dipakai terpisah:

```js
import { generate, findConflicts } from './src/solver.js';
const { placements, unplaced, complete } = generate(data, { maxPerDay: 2 });
```

## Kontribusi

Ide yang sedang dicari: ekspor ke Excel (.xlsx), batasan ruang kelas, preferensi waktu dosen (mis. tidak mengajar pagi), jadwal ujian, dan terjemahan bahasa lain. Kirim *issue* atau *pull request*.

## Lisensi

[MIT](LICENSE) · Dibuat oleh Halim Faqihuddin Annasr.

---

## العربية

**جدول التدريس**: أداة مفتوحة المصدر لإعداد جدول التدريس تلقائيًا بلا تعارض بين المدرسين أو الفصول، مع ساعات ثابتة (مثل ساعة البحث)، وتعديل بالسحب والإفلات، وطباعة الجدول بصيغة PDF. الواجهة بالعربية والإندونيسية والإنجليزية، وتعمل في المتصفح مباشرة دون تثبيت، وتبقى البيانات على جهازك.

## English

**Jadwal Ajar** is an open-source, browser-only teaching timetable builder for Islamic schools and universities. It generates clash-free timetables (teachers and classes), respects fixed hours such as research time, lets you adjust by drag and drop with locking, flags conflicts, imports from a spreadsheet paste, and prints a signed A4 PDF. UI in Arabic (RTL), Indonesian and English. No server; data stays in your browser.
