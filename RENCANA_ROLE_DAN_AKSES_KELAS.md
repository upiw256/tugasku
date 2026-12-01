# Rencana Role dan Akses Kelas

## Tujuan

Aplikasi memakai tepat tiga role: `admin`, `guru`, dan `siswa`. Aplikasi hanya mengelola satu sekolah; tidak ada tenant, pemilihan sekolah, atau pemisahan data antar sekolah.

Guru hanya melihat dan mengelola data kelas yang tercantum dalam penugasannya yang aktif. Contoh: jika guru ditugaskan ke XI-1, X-2, dan X-3, hanya tiga kelas itu yang tersedia di halaman dan API guru.

## Aturan akses

| Role | Cakupan akses |
| --- | --- |
| `admin` | Semua kelas dan data sekolah; mengelola akun, kelas, siswa, guru, penugasan, tugas, nilai, absensi, materi, dan kuis. |
| `guru` | Kelas aktif yang ditugaskan kepadanya. Dapat melihat data kelas tersebut dan menjalankan tindakan guru yang diizinkan, seperti mengelola materi atau memberi nilai. |
| `siswa` | Kelas miliknya sendiri dan data yang memang ditujukan untuk kelas atau akun tersebut. Tidak dapat memilih kelas lain untuk memperluas akses. |

Role ditentukan dari akun di database. Setiap Server Action dan API memeriksa role serta cakupan kelas di server; menyembunyikan kelas di antarmuka saja tidak cukup.

## Aturan penugasan guru

- Penugasan menghubungkan satu akun guru, satu kelas, dan mata pelajaran.
- Penugasan berlaku jika `is_active` bernilai benar, tanggal mulai sudah tercapai, dan tanggal akhir belum lewat atau kosong.
- Admin dapat membuat, mengubah, menonaktifkan, dan melihat penugasan.
- Guru tidak dapat mengubah penugasannya sendiri.
- Daftar kelas guru berasal dari penugasan aktif. Kelas tanpa penugasan aktif tidak muncul.
- Jika sinkronisasi Dapodik dipakai, penugasan diambil dari data pembelajaran per semester. Admin tetap dapat memperbaiki penugasan secara manual.
- Akun guru hasil impor Dapodik memakai NIP sebagai username dan enam digit terakhir NIP sebagai password awal. PTK tanpa NIP numerik minimal enam digit dilewati; konflik NIP dengan akun non-guru dilaporkan sebagai konflik akun.

## Perilaku halaman dan data

- Dashboard guru menampilkan hanya kelas yang ditugaskan.
- Filter kelas pada tugas, materi, kuis, absensi, nilai, dan rekap guru hanya berisi kelas yang ditugaskan.
- Detail atau URL langsung untuk kelas yang tidak ditugaskan harus ditolak di server.
- Jika suatu tugas atau kuis menargetkan beberapa kelas, guru dapat membukanya hanya jika setidaknya satu kelas target termasuk penugasannya. Aksi terhadap siswa tetap dibatasi ke kelas siswa yang ditugaskan.
- Guru tanpa penugasan aktif melihat keadaan kosong dengan arahan untuk menghubungi admin.
- Admin tetap dapat memilih semua kelas.
- Siswa hanya menerima data untuk kelasnya; operasi yang menyasar siswa memverifikasi bahwa siswa tersebut adalah akun yang sedang masuk.

## Rencana perubahan teknis

### 1. Hapus konsep tenant

- Hapus model dan koleksi `Tenant`, field `tenant_id`, konfigurasi slug tenant, konteks tenant, serta filter tenant dari query dan API.
- Ganti helper `requireTenantContext` dengan pemeriksaan sesi dan role yang tidak membawa `tenantId`.
- Hapus rencana, skrip migrasi, dan konfigurasi provisioning khusus tenant.
- Jadikan indeks unik relevan bersifat global, misalnya username akun serta pasangan guru-kelas-mapel.

### 2. Pertahankan tiga role dan autentikasi

- Validasi role hanya menerima `admin`, `guru`, atau `siswa`.
- Session dan JWT hanya membawa identitas akun, role, dan `member_id` bila akun siswa.
- Seed admin membuat akun tanpa membutuhkan tenant atau dokumen sekolah.
- Profil siswa tetap diverifikasi melalui relasi akun ke data siswa.

### 3. Tetapkan sumber data kelas dan penugasan

- Kelas menjadi data global sekolah dengan nama/key unik.
- Penugasan guru merujuk langsung ke `teacher_user_id` dan `classroom_id`, tanpa `tenant_id`.
- Data siswa merujuk ke kelas melalui `classroom_id`; nama kelas lama dapat dipakai sementara untuk kompatibilitas saat transisi.
- Semua data akademik menggunakan referensi kelas atau siswa yang sudah ada, tanpa atribut tenant.

### 4. Terapkan pemeriksaan akses guru terpusat

- Buat helper untuk mengambil ID kelas dari penugasan aktif seorang guru.
- Gunakan helper itu pada query daftar maupun pemeriksaan resource tunggal.
- Terapkan pembatasan pada Server Actions dan route API yang membaca atau mengubah tugas, nilai, absensi, materi, kuis, kelompok, siswa, dan ekspor.
- Untuk operasi penilaian dan absensi, pastikan siswa berada di kelas yang ditugaskan kepada guru.
- Batasi proses impor/sinkronisasi agar tidak membuat atau membuka penugasan yang tidak sesuai data sumber.

### 5. Perbarui antarmuka berdasarkan akses server

- Kirim hanya kelas yang boleh dipilih oleh role saat halaman dirender.
- Pada halaman guru, jangan tampilkan kelas tanpa penugasan aktif.
- Pertahankan pesan keadaan kosong saat guru belum ditugaskan.
- Jangan mengandalkan filter klien sebagai kontrol akses.

### 6. Migrasi dan pembersihan data

- Buat cadangan sebelum perubahan skema.
- Hapus field `tenant_id` dari dokumen yang masih memilikinya setelah aplikasi berhenti menggunakannya.
- Pastikan referensi siswa, guru, kelas, tugas, nilai, absensi, materi, dan kuis tetap terhubung.
- Jika database memang kosong, siapkan admin, kelas, guru, siswa, dan penugasan melalui alur aplikasi; tidak perlu membuat tenant.

## Kriteria penerimaan

- Tidak ada model, field, konfigurasi, halaman, API, dokumentasi, atau skrip tenant yang tersisa.
- Sistem hanya menerima tiga role: admin, guru, dan siswa.
- Guru dengan penugasan aktif ke XI-1, X-2, dan X-3 hanya melihat ketiga kelas tersebut di halaman dan endpoint terkait.
- Guru tidak dapat mengakses kelas lain dengan mengganti URL, ID, parameter, atau payload.
- Penugasan yang dinonaktifkan, belum berlaku, atau sudah kedaluwarsa tidak memberikan akses.
- Admin tetap dapat mengelola seluruh kelas dan penugasan.
- Siswa tetap terbatas pada kelas serta data akunnya.
- Seed admin dan login baru berjalan tanpa data tenant.

## Urutan pelaksanaan yang diusulkan

1. Hilangkan tenant dari autentikasi, session/JWT, model, dan seed.
2. Hilangkan filter tenant dari model, aksi, API, sinkronisasi, dan logging.
3. Pastikan model kelas serta penugasan guru bekerja tanpa tenant.
4. Terapkan dan audit batas kelas guru pada seluruh operasi baca/tulis.
5. Sesuaikan halaman, ekspor, dan endpoint berdasarkan kelas yang diizinkan.
6. Bersihkan dokumen database dan artefak perencanaan/provisioning tenant.
7. Verifikasi kriteria penerimaan, termasuk akses langsung ke kelas yang tidak ditugaskan.

## Daftar ceklis

### Perencanaan

- [ ] Tinjau dan setujui aturan akses untuk admin, guru, dan siswa.
- [ ] Tinjau alur penugasan manual dan sinkronisasi Dapodik.
- [ ] Tentukan tindakan guru yang diizinkan pada kelas tugasnya.
- [ ] Tentukan kebijakan untuk tugas atau kuis yang mencakup beberapa kelas.

### Implementasi

- [ ] Hapus tenant dari autentikasi, session/JWT, model, dan seed admin.
- [ ] Hapus field serta filter tenant dari aksi, route API, query, logging, dan sinkronisasi.
- [ ] Pastikan kelas dan penugasan guru tidak bergantung pada tenant.
- [ ] Terapkan pemeriksaan kelas aktif pada semua operasi guru.
- [ ] Batasi data siswa ke kelas dan akun siswa yang sedang masuk.
- [ ] Tampilkan kepada guru hanya kelas yang berasal dari penugasan aktif.
- [ ] Hapus dokumentasi, skrip, konfigurasi, dan artefak tenant yang tersisa.
- [ ] Bersihkan field tenant dari dokumen database setelah aplikasi tidak lagi memakainya.

### Verifikasi penerimaan

- [ ] Role yang diterima hanya `admin`, `guru`, dan `siswa`.
- [ ] Seed admin dan login bekerja tanpa dokumen tenant.
- [ ] Guru hanya melihat kelas dengan penugasan aktif.
- [ ] Guru ditolak saat membuka kelas di luar penugasannya melalui URL, ID, parameter, atau payload.
- [ ] Penugasan nonaktif, belum berlaku, atau kedaluwarsa tidak memberi akses.
- [ ] Admin dapat melihat dan mengelola semua kelas serta penugasan.
- [ ] Siswa hanya melihat kelas dan data yang terkait dengan akunnya.
- [ ] Tidak ada referensi tenant tersisa di kode, konfigurasi, dokumentasi, atau skrip.

## Catatan kondisi repo saat ini

Repo sudah memiliki model penugasan guru dan helper akses kelas. Implementasinya masih tercampur dengan `tenant_id` di banyak jalur aplikasi, sehingga penghapusan tenant dan audit akses perlu dilakukan sebagai satu perubahan lintas model, aksi, halaman, API, dan sinkronisasi. Dokumen ini hanya rencana; belum menerapkan perubahan teknis tersebut.
