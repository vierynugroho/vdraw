# vdraw

Whiteboard gratis ala Excalidraw (pakai library open-source `@excalidraw/excalidraw`, MIT)
plus **workspace** dan **multi-page**. Semua data tersimpan di browser (IndexedDB), tanpa server/login.

## Jalankan

```bash
npm install        # otomatis copy font Excalidraw + worker PDF.js ke public/ (offline-ready)
npm run dev        # http://localhost:3000
npm run build && npm start
```

## Deploy & SEO

Di Vercel tidak perlu set apa-apa: domain production terbaca otomatis untuk canonical URL,
`sitemap.xml`, `robots.txt`, dan gambar share (Open Graph). Kalau pakai domain sendiri,
set env `NEXT_PUBLIC_SITE_URL=https://domainkamu.com`.

## Fitur

- UI board Excalidraw lengkap: semua tool, stroke/background, stroke width, pressure, font,
  opacity, zoom in/out, minimap, dark mode, library, export PNG/SVG, shortcut keyboard.
- **Workspace & page**: tombol nama workspace di kanan atas membuka sidebar
  (buat / rename (double-click) / hapus / duplikat / drag untuk urutkan page).
  Tab page di bagian bawah untuk pindah page cepat dan `+` untuk page baru.
- **Coret-coret**: pen (`P`) untuk menulis/menggambar bebas, lengkap dengan pressure.
- **Highlighter** (tombol stabilo di kiri atas atau tombol `M`): stabilo transparan
  dengan 5 warna, otomatis kembali ke pen normal saat ganti tool.
- **Search**:
  - `Cmd/Ctrl+F` (*Find on canvas*) cari teks di page yang sedang dibuka.
  - Kolom *Search all pages…* di sidebar mencari nama page, teks, dan nama frame di
    **semua workspace**; klik hasil untuk lompat ke page dan elemennya.
- **PDF**:
  - Buka PDF lewat *Open…* (`Cmd/Ctrl+O`), *Import PDF…*, atau drag & drop file ke canvas.
    PDF masuk sebagai page baru; tiap halaman PDF jadi gambar terkunci yang bisa
    dicoret, di-highlight, dan diberi teks/shape. Teks PDF ikut bisa di-search.
  - *Save as PDF…* memakai halaman PDF asli (teks tetap bisa diblok/di-copy, tajam,
    file kecil) dengan coretan ditempel di atasnya. PDF asli disimpan di browser dan ikut
    masuk ke file *Export workspace*. Page gambar biasa jadi 1 halaman PDF.
- **Mode stylus** (tombol pena di kiri atas, muncul di perangkat layar sentuh): hanya pen
  yang menggambar, jari/telapak untuk geser & zoom.
- **Install sebagai aplikasi** (tombol *Install* di kanan atas, atau menu ☰): bisa dibuka
  offline setelah pernah dimuat. Di iPhone/iPad: Share → Add to Home Screen.
- **Auto-save** tiap page ke IndexedDB (termasuk posisi zoom/scroll).
- **Export / Import** (menu ☰):
  - *Export workspace…* → file `.vdraw` (semua page di workspace aktif)
  - *Backup all workspaces* → satu file `.vdraw` berisi semua workspace
  - *Import workspace…* → terima `.vdraw` (workspace/backup) atau `.excalidraw` (jadi page baru)
  - *Open* / *Save to…* bawaan Excalidraw tetap ada untuk satu page.

## Kredit

Dibuat oleh [Viery Nugroho](https://www.linkedin.com/in/viery-nugroho/).
Dukung pengembangan lewat [Saweria](https://saweria.co/VieryNugroho).

## Struktur

- `src/components/Editor.tsx`: canvas, menu, footer tab, logika simpan & export/import
- `src/components/PagesPanel.tsx`: sidebar workspace & page
- `src/lib/store.ts`: model data + IndexedDB + format file `.vdraw`

## Lisensi

MIT (lihat `LICENSE`). Bebas dipakai, diubah, dan di-deploy gratis, termasuk komersial.
Komponen pihak ketiga (Excalidraw, font, dll.) dan lisensinya ada di `THIRD_PARTY_NOTICES.md`.
