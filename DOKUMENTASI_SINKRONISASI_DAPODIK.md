# Sinkronisasi Dapodik

Halaman admin tersedia di **Sinkronisasi Dapodik** pada sidebar. Setiap aksi hanya meminta satu endpoint; endpoint lain tidak berjalan otomatis. Endpoint daftar tidak mengirim parameter `page` atau `limit`, mengikuti `API_DOCS.md` agar API mengembalikan semua data dalam satu respons. PTK, peserta didik, dan rombel disinkronkan melalui endpoint daftar massal. Pembelajaran tidak memiliki endpoint daftar global: sinkronkan rombel terlebih dahulu, lalu pilih **Semua pembelajaran**. Sistem mengambil ID rombel yang tersimpan dan meminta pembelajaran tiap rombel secara otomatis.

## Konfigurasi server

Atur variabel ini pada environment server Next.js:

```env
DAPODIK_API_BASE_URL=http://app.sman1margaasih.sch.id:8080
DAPODIK_API_KEY=isi_dengan_API_KEY_dari_server_Dapodik
```

`DAPODIK_API_BASE_URL` dapat dihilangkan jika alamat default sesuai. `API_KEY` juga dibaca sebagai fallback untuk deployment yang sudah menggunakannya. Kunci hanya digunakan di server dan tidak dikirim ke browser.

## Penyimpanan

- Respons endpoint disimpan sebagai dokumen di koleksi `dapodik_records`, dengan identitas endpoint, parameter ID bila endpoint memerlukan ID, dan ID data sumber.
- Log progres dan hasil disimpan di koleksi `dapodik_sync_logs`.
- Endpoint daftar peserta didik juga mencocokkan/memperbarui `Member` berdasarkan ID Dapodik atau NIS TugasKu. Field NIS TugasKu diisi dari NIPD, lalu NISN bila NIPD kosong; nama, kelas, dan jenis kelamin disesuaikan dari respons Dapodik.
- Proses tidak membuat akun `User` atau password. Data yang tidak memiliki model khusus TugasKu tetap tersedia dalam dokumen endpoint di `dapodik_records`.

Sinkronisasi tidak memakai hierarki wilayah atau daftar sekolah. Detail sekolah diminta melalui `/api/sekolah/detail`; longitudinal, jurusan, dan ruang sekolah juga diambil tanpa UUID sekolah. Endpoint lain yang memang terikat pada data tertentu tetap meminta ID sesuai kebutuhan, seperti ID rombel untuk pembelajaran. Endpoint pembelajaran yang tersedia adalah `/api/rombel/{rombongan_belajar_id}/pembelajaran`; `/api/pembelajaran` tidak tersedia. API membatasi 100 request per menit; aplikasi membatasi sinkronisasi pada 100 request per menit dan memberi jeda antar rombel.
