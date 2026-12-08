# Rencana Proyek — API Client Desktop

**Status:** MVP diimplementasikan; verifikasi rilis lintas platform masih berjalan · **Target rilis pertama:** `v0.1.0`

## 1. Project Overview

API Client adalah aplikasi desktop open-source untuk menyusun, mengirim, dan memeriksa satu HTTP request dalam satu waktu. Alur utamanya: masukkan URL, atur request, klik **Send**, baca respons, lalu simpan request yang akan dipakai lagi.

Target pengguna: developer backend dan frontend, QA yang melakukan pengujian manual, serta pelajar yang ingin memahami HTTP dan REST. Aplikasi mendukung endpoint publik, `localhost`, dan jaringan privat yang dapat dijangkau pengguna.

**Local-first:** aplikasi dapat dibuka dan pustaka request dapat dibaca atau diedit tanpa internet. Koneksi jaringan digunakan saat pengguna mengirim request. Tidak ada akun, telemetri, layanan backend aplikasi, atau biaya cloud untuk menjalankan aplikasi.

**Target awal yang akan diuji:** Windows 11 x64, macOS Apple Silicon, dan Ubuntu 24.04 x64. Minimum versi macOS ditetapkan setelah uji paket pada mesin target. Dukungan OS atau arsitektur lain hanya diklaim setelah diuji.

## 2. Feature Planning

| Prioritas | Fitur | Cakupan |
| --- | --- | --- |
| **P0 — MVP** | Request builder | `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`; URL HTTP(S); baris query dan header yang dapat diaktifkan/nonaktifkan; body `None`, `JSON`, atau `Text`. `GET` dan `HEAD` tanpa body. |
| **P0 — MVP** | Response viewer | Status HTTP, durasi, jumlah byte body yang dibaca, tab Body/Headers, tampilan JSON terformat dan raw text, serta indikator respons kosong, biner, atau terpotong. |
| **P0 — MVP** | Pustaka lokal | Daftar datar request bernama: buat, buka, ubah, ganti nama, dan hapus. Simpan eksplisit; request baru bisa dikirim sebelum disimpan. |
| **P0 — MVP** | Credentials per sesi | Bearer token, cookie, atau API key dapat dikirim lewat header. Header sensitif diisi ulang setelah membuka ulang request; tidak ada penyimpanan kredensial otomatis. |
| **P1 — Setelah MVP** | Kenyamanan | Cancel request, pencarian pustaka, folder satu tingkat, impor/ekspor format sendiri, serta keychain OS jika kebutuhan menyimpan kredensial terbukti. Prioritaskan satu per satu. |
| **P2 — Jika ada kebutuhan** | HTTP lanjutan | Multipart/upload, profil environment, atau riwayat lokal dengan kebijakan redaksi dan retensi. |
| **Di luar cakupan** | Fitur platform | Cloud sync, workspace kolaboratif, runner/batch, scripting, mock server, monitoring, plugin, UI khusus GraphQL/gRPC/WebSocket, dan kompatibilitas penuh Postman. |

## 3. Technology Stack

| Bagian | Rekomendasi | Alasan |
| --- | --- | --- |
| Desktop/backend | **Rust stable + Tauri 2 stable** | Rust menangani HTTP dan data lokal; Tauri mengemas frontend ke aplikasi desktop yang menggunakan WebView sistem. |
| Frontend | **React + TypeScript + Vite**, npm dan Node.js LTS | Bentuk aplikasi cukup satu halaman; TypeScript membuat kontrak UI–Rust eksplisit. Vite menyediakan dev server dan build aset statis. Tidak perlu router atau SSR. |
| HTTP client | **`reqwest` async**, satu `Client` yang dipakai ulang | Satu tempat untuk kebijakan TLS, timeout, redirect, dan pembacaan body bertahap. Pilih konfigurasi TLS stable yang berhasil dibangun dan memverifikasi sertifikat pada ketiga target; pertahankan validasi sertifikat dan hostname. |
| State UI | **`useState` + `useReducer` React** | State komponen untuk tab/fokus; reducer di level workspace untuk draft, status kirim, hasil, dan status penyimpanan. Tambahkan Context hanya jika state perlu dibagikan lebih luas. |
| Data lokal dan IPC | **SQLite via `rusqlite` (`bundled`) + Serde/`serde_json`** | Satu berkas DB dan satu tabel utama. Transaksi SQLite menangani penulisan atomik tanpa ORM; SQLite disertakan saat build. Serde dipakai untuk struktur IPC dan data JSON terstruktur. |
| UI | **Radix Primitives** untuk dialog dan tabs; elemen HTML bawaan, CSS biasa, dan CSS variables untuk sisanya | Perilaku fokus dan keyboard untuk komponen kompleks, dengan kontrol visual langsung. Textarea native cukup untuk MVP. |
| Pengujian | **Rust test harness + Vitest** | Uji kontrak bisnis di Rust dan transisi reducer/formatter di frontend. Jalur desktop diuji dengan smoke test manual agar tidak perlu harness GUI lintas OS. |

Saat bootstrap, gunakan rilis stabil yang kompatibel, catat versi toolchain yang benar-benar dipakai di CI, dan commit `Cargo.lock` serta `package-lock.json`. Nomor patch dependency dipilih saat implementasi supaya rencana tidak cepat kedaluwarsa. Target build frontend disesuaikan dengan WebView tertua yang benar-benar didukung.

## 4. Application Architecture

### Struktur yang diusulkan

Struktur berikut adalah target saat development; file ditambahkan saat milestone membutuhkannya.

```text
/
├── PLAN.md
├── README.md
├── LICENSE
├── CHANGELOG.md
├── docs/
│   └── release-checklist.md
├── src/
│   ├── App.tsx
│   ├── features/
│   │   ├── requests/          # editor dan pustaka
│   │   └── response/          # body, header, dan metadata respons
│   ├── ipc.ts                 # pembungkus invoke
│   ├── types.ts               # kontrak IPC
│   └── styles.css
├── src-tauri/
│   ├── Cargo.toml
│   ├── build.rs
│   ├── tauri.conf.json
│   ├── capabilities/
│   │   └── main.json
│   ├── src/
│   │   ├── main.rs
│   │   ├── lib.rs             # setup window, state, dan command
│   │   ├── commands.rs        # batas IPC
│   │   ├── http.rs            # validasi dan eksekusi HTTP
│   │   ├── storage.rs         # schema dan operasi SQLite
│   │   └── models.rs          # bentuk data dan error IPC
│   └── tests/                 # integrasi HTTP lokal
└── .github/
    └── workflows/
        ├── ci.yml
        └── release.yml
```

### Pembagian tanggung jawab dan IPC

- **React:** draft, validasi awal, status UI, dan render hasil. Rust tetap memvalidasi ulang seluruh input IPC. Frontend tidak mengakses DB atau mengirim request API langsung.
- **Rust:** kontrak IPC, validasi final, client HTTP, batas resource, sanitasi error, dan persistence. Command tipis memanggil modul HTTP atau storage; satu crate aplikasi cukup.
- **Tauri:** satu window lokal `main`. Frontend memanggil command melalui `invoke` di `ipc.ts`. Gunakan JSON dengan penamaan konsisten (`camelCase`) dan uji kontrak Rust–TypeScript pada contoh input, output, dan error. Tidak diperlukan event bus.

| Command usulan | Kontrak |
| --- | --- |
| `send_request` | Snapshot draft lengkap, termasuk header per sesi → status, header sebagai daftar pasangan, durasi ms, jumlah byte yang dibaca, jenis body, preview, dan flag terpotong; atau error terstruktur. |
| `list_requests`, `get_request` | Ringkasan ID/nama/metode untuk sidebar; detail template untuk editor. |
| `save_request`, `delete_request` | Simpan buat/ubah berdasarkan ID atau hapus berdasarkan ID. Buat baru tanpa ID dan kembalikan ID yang dibuat; perubahan pada ID yang sudah tidak ada menghasilkan error. |

### Alur pengiriman HTTP

1. **Send** mengambil snapshot draft. Hanya satu request aktif per proses; UI menonaktifkan Send selama loading dan Rust juga menolak pengiriman kedua. Hasil ditampilkan bersama metode dan URL snapshot, bukan nilai editor yang mungkin berubah.
2. Rust memvalidasi URL absolut `http`/`https`, metode, query, header, dan mode body. Tolak URL dengan userinfo atau fragmen. Query yang sudah ada di URL dipertahankan; baris aktif ditambahkan dengan encoding dan urutan yang benar, termasuk key duplikat. JSON divalidasi sebelum dikirim; `Content-Type` bawaan mengikuti mode body bila pengguna tidak mengaturnya.
3. Client mengirim request dengan batas koneksi **5 detik** dan batas total **30 detik**, termasuk membaca body. Redirect tidak diikuti; respons `3xx` ditampilkan sebagaimana diterima. Tidak ada retry otomatis, proxy otomatis, atau cookie jar pada MVP.
4. Rust membaca body per bagian dan menahan paling banyak **1 MiB** untuk preview. Jika ada byte tambahan, hentikan pembacaan dan tandai terpotong. Batas diterapkan pada byte yang dibaca untuk preview, bukan berdasarkan `Content-Length`. Ukuran body lokal dibatasi **1 MiB** juga untuk input. Durasi mencakup pengiriman hingga preview selesai dibaca; angka ukuran adalah byte yang dibaca untuk preview, bukan ukuran transfer total.
5. `4xx` dan `5xx` adalah respons HTTP normal. UI memformat JSON hanya jika preview utuh dan dapat diparse; jika gagal, tampilkan raw text UTF-8. `HEAD`/`204` atau body kosong mendapat empty state; body biner atau encoding yang tidak didukung mendapat metadata tanpa render. Hasil hanya disimpan di memori workspace.

### Struktur penyimpanan

- SQLite berada di `app_local_data_dir` yang diresolusikan backend, dengan identifier aplikasi yang stabil. Satu tabel `saved_requests` berisi ID, nama, metode, URL, daftar query dan header yang boleh disimpan, mode dan isi body, serta waktu perubahan. Daftar baris disimpan sebagai JSON untuk menjaga urutan dan key duplikat; belum perlu tabel terpisah.
- Pisahkan model **draft pengiriman** dari **template tersimpan**. Backend menyusun record dari field yang diperbolehkan. Draft, hasil respons, dan riwayat eksekusi tidak ditulis otomatis. Detail template berisi nama header per sesi yang perlu diisi ulang, tanpa nilainya.
- Versi schema dimulai dari `1`. Inisialisasi dan migrasi dijalankan dalam transaksi; schema yang lebih baru atau DB yang rusak menghasilkan pesan yang bisa ditindaklanjuti, tanpa reset otomatis. Operasi DB singkat dijalankan di luar thread UI. Kegagalan simpan tidak menutup editor atau menghilangkan draft.

## 5. UI/UX Planning

| Area | Isi dan perilaku |
| --- | --- |
| Sidebar | Tombol **New Request**, daftar nama dengan badge metode, aksi rename/delete. Gunakan dialog konfirmasi untuk hapus. |
| Workspace atas | Pemilih metode, input URL, dan **Send**; tab **Params**, **Headers**, **Body**; nama, indikator perubahan, dan tombol **Save**. |
| Workspace bawah | Ringkasan status/durasi/ukuran, tab **Body** dan **Headers**, pilihan **Pretty**/**Raw** saat relevan, serta empty/loading/error state. |

Alur utama: **New → isi request → Send → inspeksi hasil → Save → buka ulang**. Saat berpindah draft yang belum disimpan, tawarkan **Simpan**, **Buang**, atau **Batal**. Nama dan header biasa dapat disunting lewat keyboard; nilai header per sesi disamarkan secara default dan dapat diungkap secara eksplisit. Mulai dengan satu tema netral, satu warna aksen, font sistem, dan monospace untuk payload. Status selalu menyertakan teks, bukan warna saja. Target smoke test layout: **1024 × 768** pada tiap OS; editor dan area respons boleh scroll tanpa membuat tombol Send tidak terjangkau.

## 6. Development Roadmap

Mulai setelah rencana disetujui. Kerjakan satu task per PR. Task dengan dependensi yang sama dapat dikerjakan mandiri menggunakan kontrak yang disepakati; UI dapat menggunakan fixture untuk sementara. Centang task setelah acceptance criteria terpenuhi dan cantumkan cara verifikasi di PR. Perubahan cakupan P0 perlu dicatat di rencana sebelum implementasi.

### M1 — Fondasi

- [x] **M1.1 — Bootstrap desktop.** **AC:** clone bersih dengan toolchain terdokumentasi dapat memasang dependency dari lockfile, membuka satu window dev, dan menghasilkan build frontend; kedua lockfile ada.
- [x] **M1.2 — Tetapkan batas IPC dan security.** Setelah M1.1. **AC:** satu panggilan uji dari window `main` berhasil round-trip; fixture mencakup nilai sukses dan bentuk error; custom command dibatasi oleh manifest dan capability; build produksi memuat UI lokal dengan CSP aktif.
- [ ] **M1.3 — Tambahkan CI dasar.** Setelah M1.1. **AC:** PR menjalankan quality gates dan build pada matriks Linux, macOS, dan Windows; kegagalan satu platform terlihat jelas.

### M2 — Kirim dan baca request

- [x] **M2.1 — Editor request.** Setelah M1.2. **AC:** semua metode P0 dapat dipilih, baris nonaktif tidak dikirim, query duplikat dipertahankan, dan body `GET`/`HEAD` tidak terkirim. Data editor dapat diuji dengan IPC fixture.
- [x] **M2.2 — Validasi dan eksekusi HTTP Rust.** Setelah M1.2. **AC:** server pengujian lokal menerima request JSON dengan payload sesuai draft; URL tidak valid dan header yang dilarang tidak menyentuh jaringan; `302`, `404`, dan `500` dikembalikan sebagai respons; timeout dan batas preview teruji.
- [x] **M2.3 — Viewer respons.** Setelah M1.2. **AC:** fixture mencakup JSON valid/tidak valid, teks, body kosong, biner dan terpotong; status, durasi dan header berulang terlihat; markup respons tampil sebagai teks biasa.
- [x] **M2.4 — Integrasi Send.** Setelah M2.1–M2.3. **AC:** dari window desktop pengguna dapat mengirim POST ke server lokal dan membaca hasil; UI tetap responsif saat menunggu, klik ganda hanya mengirim sekali, dan Send kembali tersedia setelah sukses/error/timeout.

### M3 — Pustaka dan data sensitif

- [x] **M3.1 — Storage SQLite dan CRUD.** Setelah M1.2. **AC:** database baru dibuat di lokasi app data; daftar, buka, ubah dan hapus bertahan setelah restart; versi schema tidak dikenal, database rusak dan write failure ditangani tanpa menimpa data atau menghapus draft.
- [x] **M3.2 — Pembatasan penyimpanan credentials.** Setelah M2.2 dan M3.1. **AC:** header sensitif bawaan serta header kustom per sesi terkirim ke endpoint uji, tetapi nilai marker uji tidak ditemukan pada record tersimpan, berkas pendamping SQLite, atau log aplikasi; nilai harus diisi ulang ketika template dibuka kembali.
- [x] **M3.3 — Hubungkan pustaka ke UI.** Setelah M2.1 dan M3.1–M3.2. **AC:** pengguna dapat membuat, membuka, mengganti nama, memperbarui dan menghapus lewat sidebar/editor; batal hapus tidak mengubah DB; perubahan draft dapat disimpan, dibuang, atau dipertahankan saat membatalkan perpindahan.

### M4 — Kandidat rilis

- [ ] **M4.1 — Hardening dan verifikasi UX.** Setelah M2.4 dan M3.3. **AC:** skenario pada §7 lulus; alur inti dapat dijalankan dengan keyboard dan area penting tetap terlihat di ukuran minimum pada ketiga OS.
- [ ] **M4.2 — Siapkan dokumentasi dan paket.** Setelah M1.3; finalisasi setelah M4.1. **AC:** workflow kandidat menghasilkan paket Windows, macOS, dan Linux dari commit yang sama; README, changelog, lisensi dan instruksi pemasangan tersedia, termasuk kondisi signing.
- [ ] **M4.3 — Uji paket dan terbitkan.** Setelah M4.1–M4.2. **AC:** install–launch–send–save–restart lulus untuk setiap artefak target pada lingkungan bersih; hasil uji dicatat; tag `v0.1.0` dan GitHub Release memuat ketiga paket serta catatan rilis.

## 7. Testing and Security

### Pengujian dan error

| Lapisan | Verifikasi |
| --- | --- |
| Unit Rust/TS | Skema URL yang diizinkan, query berulang/encoding, validasi header dan JSON, kebijakan penyimpanan, reducer loading/error, dan pemilihan tampilan body. |
| Integrasi Rust | Server loopback pada port sementara, tanpa layanan publik: echo, redirect yang tidak diikuti, status `4xx`/`5xx`, timeout koneksi/total sesuai kasus yang dapat disimulasikan, dan respons bertahap di atas batas preview. Gunakan DB sementara untuk transaksi gagal, schema, dan pemeriksaan nilai rahasia. |
| Manual pada aplikasi paket | Ulangi alur pada M4.3; cek navigasi keyboard, body HTML sebagai teks, sertifikat tidak valid ditolak, kredensial tidak muncul lagi setelah restart, dan aplikasi dapat mengelola pustaka saat offline. |

IPC mengembalikan kode stabil seperti `INVALID_INPUT`, `BUSY`, `TIMEOUT`, `CONNECT_FAILED`, `TRANSPORT_FAILED`, dan `STORAGE_FAILED`, dengan pesan ringkas dan field terkait jika ada. Bedakan DNS/TLS bila penyebabnya dapat dikenali andal; gunakan error koneksi generik jika tidak. Jangan teruskan error mentah yang bisa menyertakan URL atau data pengguna. Timeout tidak membuktikan server batal memproses request; pengguna menentukan sendiri apakah aman mengirim ulang.

### Credentials dan batas keamanan

- Semua header kustom **per sesi secara default**. Pengguna dapat memilih menyimpan header biasa per baris. Rust selalu menolak penyimpanan nilai `Authorization`, `Proxy-Authorization`, `Cookie`, `Set-Cookie`, `X-API-Key`, dan header yang ditandai sensitif, tanpa membedakan kapitalisasi. Nilai per sesi hilang ketika draft ditutup atau aplikasi direstart. Kredensial tidak diletakkan di log, `localStorage`, atau crash reporting aplikasi.
- URL, query, dan body template adalah **plaintext**. Saat menyimpan, UI menjelaskan field mana yang akan masuk disk; pengguna perlu membuang rahasia yang disisipkan di field tersebut. Deteksi rahasia generik dan vault bukan jaminan MVP. Header respons sensitif seperti `Set-Cookie` disamarkan saat ditampilkan dan tidak dipersistenkan.
- Validasi sertifikat dan hostname tetap aktif. HTTP diizinkan untuk pengujian lokal; tampilkan peringatan sebelum mengirim header sensitif melalui HTTP. Tolak override header routing/framing yang dikelola client, seperti `Host`, `Content-Length`, dan `Transfer-Encoding`. Endpoint privat dan loopback sengaja diizinkan; pengiriman hanya dari tindakan eksplisit pengguna.
- Terapkan capability minimum pada window `main` dan daftarkan izin custom command secara eksplisit di app manifest. Hanya muat aset UI lokal di produksi, blokir navigasi remote dalam WebView, batasi CSP ke aset lokal dan IPC yang diperlukan, dan jangan beri akses shell atau filesystem generik pada frontend. Jangan render respons sebagai HTML, skrip, gambar remote, atau iframe.

## 8. GitHub Repository Planning

- **README:** ringkasan dan screenshot, fitur/cakupan, tautan unduh, target yang benar-benar diuji, setup per OS, cara menjalankan tes, serta cara data dan credentials disimpan. **PLAN.md** menyimpan keputusan dan roadmap; **`docs/release-checklist.md`** menyimpan langkah smoke test dan penerbitan; **`CHANGELOG.md`** mencatat perubahan pengguna dan migrasi. Pilih **MIT** untuk lisensi permisif yang ringkas; tambahkan pemegang hak cipta saat repository disiapkan.
- **CI:** pada PR dan push ke `main`, jalankan instalasi terkunci, type check, frontend lint/test/build, serta Rust format check, Clippy, dan test/build. Jalankan build dan tes lintas tiga OS; pemeriksaan format cukup sekali. Siapkan Microsoft C++ Build Tools/WebView2 di Windows, toolchain Xcode di macOS, dan dependensi WebKitGTK yang sesuai di Ubuntu. PR memakai izin baca; aksi pihak ketiga dipin ke commit yang ditinjau.
- **Release:** workflow terpisah dari commit kandidat atau tag, dengan matriks **NSIS `.exe` Windows x64**, **`.dmg` macOS ARM64**, dan **`.deb` Ubuntu x64**, mengikuti panduan distribusi Tauri. Publikasi GitHub Release hanya dari job tepercaya setelah semua paket lolos; hanya job publikasi yang butuh izin tulis. Verifikasi paket di mesin target, karena build hijau belum membuktikan aplikasi dapat dipasang.
- **Signing:** baseline tanpa layanan berbayar adalah Windows tanpa signature dan macOS ad-hoc tanpa notarization, **jika** artefak unduhan lolos smoke test pada pengaturan OS standar dengan alur pemasangan yang dapat didokumentasikan. Catat peringatan SmartScreen/Gatekeeper dan status signature secara eksplisit. Jika macOS terblokir dan tidak ada jalur pemasangan yang dapat didukung, platform itu menjadi blocker rilis lintas platform; putuskan signing/notarization sebelum mengklaimnya didukung.
- **Versioning:** gunakan SemVer dengan seri awal `0.x`, mulai dari `v0.1.0`; patch untuk perbaikan, minor untuk fitur atau perubahan kompatibilitas yang diumumkan selama `0.x`. Sinkronkan versi aplikasi dengan tag, dokumentasikan perubahan schema, dan sediakan pembaruan manual lewat GitHub Releases.

## 9. Definition of Done

- [ ] Semua fitur P0 dan acceptance criteria M1–M4 selesai.
- [ ] Pengguna dapat mengirim GET dan POST JSON, membedakan error koneksi dari `4xx`/`5xx`, serta membuka ulang request yang disimpan setelah restart.
- [ ] CI hijau pada tiga OS dan smoke test lulus dari paket unduhan target, tanpa akun atau layanan eksternal yang diperlukan aplikasi.
- [ ] Tidak ada isu terbuka yang memblokir instalasi, alur inti, atau integritas data; uji keamanan dan batas resource di §7 lulus.
- [ ] `v0.1.0` tersedia dengan artefak terverifikasi untuk tiga target, instruksi instalasi, status signing, lisensi, dan keterbatasan yang diketahui.

## Referensi Teknis

- Tauri: [crate stabil](https://crates.io/crates/tauri), [prasyarat desktop](https://v2.tauri.app/start/prerequisites/), [Vite](https://tauri.app/start/frontend/vite/), [commands](https://v2.tauri.app/develop/calling-rust/), [lokasi data](https://docs.rs/tauri/latest/tauri/path/struct.PathResolver.html#method.app_local_data_dir), [capabilities](https://v2.tauri.app/security/capabilities/), [CSP](https://v2.tauri.app/security/csp/).
- HTTP dan storage: [`reqwest` ClientBuilder](https://docs.rs/reqwest/latest/reqwest/struct.ClientBuilder.html), [Response](https://docs.rs/reqwest/latest/reqwest/struct.Response.html), [`rusqlite`](https://github.com/rusqlite/rusqlite), [transaksi SQLite](https://www.sqlite.org/lang_transaction.html), [Serde](https://serde.rs/).
- Frontend: [React reducer dan context](https://react.dev/learn/scaling-up-with-reducer-and-context), [Vite](https://vite.dev/guide/), [Radix Primitives](https://www.radix-ui.com/primitives/docs/overview/introduction), [Vitest](https://vitest.dev/guide/).
- Distribusi: [GitHub Actions matrix](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/run-job-variations), [pipeline Tauri](https://v2.tauri.app/distribute/pipelines/github/), [Windows](https://v2.tauri.app/distribute/windows-installer/), [macOS signing](https://v2.tauri.app/distribute/sign/macos/), [Debian](https://v2.tauri.app/distribute/debian/), [SemVer](https://semver.org/), [MIT](https://opensource.org/license/mit).
