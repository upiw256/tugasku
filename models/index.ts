import mongoose, { Schema, model, models } from 'mongoose';

// 1. Schema untuk Data Siswa (Members)
const ClassroomSchema = new Schema({
  nama: { type: String, required: true, trim: true },
  key: { type: String, required: true, trim: true },
  tingkat: { type: String, enum: ['X', 'XI', 'XII', 'other'], default: 'other' },
  wali_kelas: { type: String, trim: true, default: '' },
  nama_lama: { type: [String], default: [] },
  created_at: { type: Date, default: Date.now },
}, { timestamps: false });
ClassroomSchema.index({ key: 1 }, { unique: true });

const TeacherSchema = new Schema({
  user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  nama: { type: String, required: true, trim: true },
  kode_guru: { type: String, trim: true },
  dapodik_ptk_id: { type: String, trim: true },
  created_at: { type: Date, default: Date.now },
}, { timestamps: false });
TeacherSchema.index(
  { dapodik_ptk_id: 1 },
  { unique: true, partialFilterExpression: { dapodik_ptk_id: { $type: 'string' } } },
);

const TeacherClassAssignmentSchema = new Schema({
  teacher_user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  classroom_id: { type: Schema.Types.ObjectId, ref: 'Classroom', required: true, index: true },
  mata_pelajaran: { type: String, trim: true, default: '' },
  jam_mengajar_per_minggu: { type: Number, min: 0, default: 0 },
  source: { type: String, enum: ['manual', 'dapodik'], default: 'manual' },
  valid_from: { type: Date, default: Date.now },
  valid_until: { type: Date, default: null },
  is_active: { type: Boolean, default: true, index: true },
}, { timestamps: false });
TeacherClassAssignmentSchema.index(
  { teacher_user_id: 1, classroom_id: 1, mata_pelajaran: 1 },
  { unique: true },
);

const MemberSchema = new Schema({
  nis: { type: String, required: true, unique: true },
  dapodik_id: { type: String, unique: true, sparse: true },
  nama_lengkap: { type: String, required: true },
  kelas: { type: String, required: true },
  classroom_id: { type: Schema.Types.ObjectId, ref: 'Classroom', index: true },
  jenis_kelamin: { type: String, enum: ['L', 'P'] },
  poin_keaktifan: { type: Number, default: 0 },
}, { timestamps: false });

// 2. Schema untuk Login (Users)
const UserSchema = new Schema({
  user: { type: String, required: true, unique: true }, // Email/Username
  password: { type: String, required: true }, // Password MD5
  role: { type: String, enum: ['admin', 'guru', 'siswa'], default: 'siswa' },
  member_id: { type: Schema.Types.ObjectId, ref: 'Member' }, // Nyambung ke Member
}, { timestamps: false });

const ExpoPushTokenSchema = new Schema({
  token: { type: String, required: true, unique: true, index: true },
  user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  platform: { type: String, enum: ['android', 'ios'], required: true },
  is_active: { type: Boolean, default: true, index: true },
  updated_at: { type: Date, default: Date.now },
}, { timestamps: false });

// 3. Schema untuk Tugas
const TugasSchema = new Schema({
  judul: { type: String, required: true },
  mata_pelajaran: { type: String, trim: true, default: '' },
  deskripsi: String,
  deadline: { type: Date, required: true },
  kelas: { type: Schema.Types.Mixed, required: true },
  classroom_ids: [{ type: Schema.Types.ObjectId, ref: 'Classroom' }],
  is_active: { type: Boolean, default: true }, // Kolom gembok
  tipe_pengumpulan: { 
    type: String, 
    enum: ['online', 'offline'], 
    default: 'online' 
  },
  tipe_tugas: {
    type: String,
    enum: ['individu', 'kelompok'],
    default: 'individu'
  },
  dibuat_pada: { type: Date, default: Date.now }
}, { 
  timestamps: false,
  strict: false // Biar aman kalau ada kolom tambahan mendadak
});

// 4. Schema untuk Nilai (Pengumpulan Tugas)
const NilaiSchema = new Schema({
  member_id: { type: Schema.Types.ObjectId, ref: 'Member', required: true },
  tugas_id: { type: Schema.Types.ObjectId, ref: 'Tugas', required: true },
  nilai: { type: Number, default: 0 },
  tanggal_mengumpulkan: { type: Date, default: Date.now },
  // 👇 TAMBAHKAN DUA BARIS INI 👇
  file_url: { type: String },
  catatan_siswa: { type: String },
  tanggal_dinilai: { type: Date },
}, { timestamps: false });

const AbsensiSchema = new mongoose.Schema({
  member_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true },
  tanggal: { type: Date, required: true }, // Disimpan format YYYY-MM-DD (jam 00:00) untuk mencegah dobel
  waktu: { type: Date, default: Date.now }, // Jam spesifik saat klik (contoh: 07:15)
  status: { type: String, default: 'Hadir' }, // Hadir, Izin, Sakit (Nanti bisa dikembangkan)
}, { timestamps: true });

const announcementSchema = new mongoose.Schema({
  judul: { type: String, required: true },
  konten: { type: String, required: true },
  prioritas: { type: String, enum: ['Penting', 'Info', 'Libur'], default: 'Info' },
  dibuat_oleh: { type: String }, // Email admin
  tanggal: { type: Date, default: Date.now }
});

const tugasSchema = new mongoose.Schema({
  judul: { type: String, required: true },
  mata_pelajaran: { type: String, trim: true, default: '' },
  deskripsi: { type: String },
  deadline: { type: Date, required: true },
  kelas: { type: mongoose.Schema.Types.Mixed, required: true },
  classroom_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Classroom' }],
  is_active: { type: Boolean, default: true },
  tipe_pengumpulan: { 
    type: String, 
    enum: ['online', 'offline'], 
    default: 'online' 
  },
  tipe_tugas: {
    type: String,
    enum: ['individu', 'kelompok'],
    default: 'individu'
  },
  dibuat_pada: { type: Date, default: Date.now }
},{ strict: false });

const logTugasSchema = new mongoose.Schema({
  admin_email: { type: String, required: true }, // Siapa yang ubah
  tugas_judul: { type: String, required: true }, // Judul tugas saat itu
  aksi: { 
    type: String, 
    enum: ['CREATE', 'UPDATE', 'DELETE'], 
    required: true 
  },
  perubahan: { type: String }, // Deskripsi text: "Mengubah deadline dari A ke B"
  waktu: { type: Date, default: Date.now }
});

// Model untuk Kelompok (digunakan pada Tugas Kelompok)
const KelompokSchema = new mongoose.Schema({
  tugas_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Tugas' },
  nama_kelompok: { type: String, required: true },
  kelas: { type: String, required: true },
  classroom_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Classroom', index: true },
  ketua: { type: mongoose.Schema.Types.ObjectId, ref: 'Member' },
  anggota: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Member' }]
}, { timestamps: true });

// Schema untuk Materi Belajar
const MateriSchema = new mongoose.Schema({
  judul: { type: String, required: true },
  deskripsi: { type: String },
  file_url: { type: String, required: true },
  kelas: { type: mongoose.Schema.Types.Mixed, required: true },
  classroom_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Classroom' }],
  diunggah_oleh: { type: String, required: true }, // Nama pengunggah (Admin / Guru)
  tanggal_upload: { type: Date, default: Date.now },
  downloads: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }] // Untuk track siapa yang download
});

// Schema untuk Komentar Materi (Diskusi Realtime)
const MateriCommentSchema = new mongoose.Schema({
  materi_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Materi', required: true },
  user_email: { type: String, required: true },
  user_id: { type: String },
  nama_pengirim: { type: String, required: true },
  role_pengirim: { type: String, required: true }, // 'admin' atau 'siswa'
  kelas_siswa: { type: String }, // Agar bisa filter per diskusi kelas jika dibutuhkan
  komentar: { type: String, required: true },
  dibuat_pada: { type: Date, default: Date.now }
});

// Schema untuk Kuis (Soal PG)
const SoalPGSchema = new mongoose.Schema({
  judul: { type: String, required: true },
  deskripsi: { type: String },
  kelas: { type: mongoose.Schema.Types.Mixed, required: true },
  classroom_ids: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Classroom' }],
  daftar_soal: [{
    id: { type: String },
    pertanyaan: { type: String, required: true },
    opsi: {
      A: { type: String, required: true },
      B: { type: String, required: true },
      C: { type: String, required: true },
      D: { type: String, required: true },
      E: { type: String, required: true }
    },
    jawaban_benar: { type: String, enum: ['A', 'B', 'C', 'D', 'E'], required: true },
    gambar_url: { type: String } // URL Opsional untuk kuis bergambar
  }],
  dibuat_oleh: { type: String, required: true }, // Nama pembuat (Admin / Guru)
  waktu_mulai: { type: Date, required: true },
  waktu_selesai: { type: Date, required: true },
  durasi: { type: Number, default: 60 }, // Durasi dalam menit
  status_manual: { type: String, enum: ['AUTO', 'OPEN', 'CLOSED'], default: 'AUTO' },
  tanggal_dibuat: { type: Date, default: Date.now }
});

// Schema untuk Auto-save Kuis Siswa
const PengerjaanKuisSchema = new mongoose.Schema({
  kuis_id: { type: mongoose.Schema.Types.ObjectId, ref: 'SoalPG', required: true },
  member_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true },
  jawaban: { type: mongoose.Schema.Types.Mixed, default: {} }, // map: soal_id -> opsi (contoh: { "soal_1": "B" })
  status: { type: String, enum: ['DRAFT', 'SUBMITTED'], default: 'DRAFT' },
  nilai: { type: Number, default: 0 },
  benar: { type: Number, default: 0 },
  salah: { type: Number, default: 0 },
  mulai_mengerjakan: { type: Date, default: Date.now },
  selesai_mengerjakan: { type: Date }
}, { timestamps: true });

// Schema untuk Log Aktivitas Kuis
const logKuisSchema = new mongoose.Schema({
  admin_email: { type: String, required: true },
  kuis_judul: { type: String, required: true },
  aksi: { 
    type: String, 
    enum: ['CREATE', 'UPDATE', 'DELETE', 'TOGGLE_STATUS'], 
    required: true 
  },
  keterangan: { type: String },
  waktu: { type: Date, default: Date.now }
});

// Schema untuk Log Aktivitas Siswa (Realtime Dashboard)
const LogAktivitasSiswaSchema = new mongoose.Schema({
  nama_siswa: { type: String, default: 'Sistem' },
  kelas: { type: String, default: 'Aplikasi' },
  kategori: { type: String, enum: ['Siswa', 'Sistem', 'Console', 'Client'], default: 'Siswa' },
  aksi: { type: String, required: true },
  tipe: { type: String, enum: ['success', 'warning', 'error'], default: 'success' },
  waktu: { type: Date, default: Date.now }
});

const GradeAuditSchema = new mongoose.Schema({
  actor_user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  actor_role: { type: String, enum: ['admin', 'guru'], required: true },
  tugas_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Tugas', required: true },
  member_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true },
  nilai_sebelum: { type: Number, default: null },
  nilai_sesudah: { type: Number, default: null },
  sumber: { type: String, enum: ['server_action', 'api', 'offline_import'], required: true },
  waktu: { type: Date, default: Date.now, index: true },
}, { timestamps: false });
GradeAuditSchema.index({ tugas_id: 1, member_id: 1, waktu: -1 });

// Export model menggunakan pola yang aman untuk Next.js (Hot Reload)
// Definisi model yang bersih untuk Next.js
export const Member = models.Member || model('Member', MemberSchema);
export const Classroom = models.Classroom || model('Classroom', ClassroomSchema);
export const Teacher = models.Teacher || model('Teacher', TeacherSchema);
export const TeacherClassAssignment = models.TeacherClassAssignment || model('TeacherClassAssignment', TeacherClassAssignmentSchema);
export const User = models.User || model('User', UserSchema);
if (!Classroom.schema.path('wali_kelas')) Classroom.schema.add({ wali_kelas: { type: String, trim: true, default: '' } });
if (!TeacherClassAssignment.schema.path('jam_mengajar_per_minggu')) {
  TeacherClassAssignment.schema.add({ jam_mengajar_per_minggu: { type: Number, min: 0, default: 0 } });
}
export const ExpoPushToken = models.ExpoPushToken || model('ExpoPushToken', ExpoPushTokenSchema);
export const Tugas = models.Tugas || model('Tugas', TugasSchema);
export const Nilai = models.Nilai || model('Nilai', NilaiSchema);
export const Absensi = models.Absensi || model('Absensi', AbsensiSchema);
export const Pengumuman = models.Pengumuman || model('Pengumuman', announcementSchema);
export const TugasExtended = models.TugasExtended || model('TugasExtended', tugasSchema);
export const LogTugas = models.LogTugas || model('LogTugas', logTugasSchema);
export const Kelompok = models.Kelompok || model('Kelompok', KelompokSchema);
export const Materi = models.Materi || model('Materi', MateriSchema);
export const SoalPG = models.SoalPG || model('SoalPG', SoalPGSchema);
export const PengerjaanKuis = models.PengerjaanKuis || model('PengerjaanKuis', PengerjaanKuisSchema);
export const LogKuis = models.LogKuis || model('LogKuis', logKuisSchema);
export const MateriComment = models.MateriComment || model('MateriComment', MateriCommentSchema);
export const LogAktivitasSiswa = models.LogAktivitasSiswa || model('LogAktivitasSiswa', LogAktivitasSiswaSchema);
export const GradeAudit = models.GradeAudit || model('GradeAudit', GradeAuditSchema);

// Schema untuk System Settings (Global Configs)
const SystemSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
  updated_at: { type: Date, default: Date.now }
});

export const SystemSetting = models.SystemSetting || model('SystemSetting', SystemSettingSchema);

export { DapodikRecord, DapodikSyncLog } from './dapodik';

// Schema untuk API Key (REST API Client Identification & Security)
const ApiKeySchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true },
  owner: { type: String, required: true },
  permissions: { type: [String], default: ['read', 'write'] }, // 'read', 'write', 'admin'
  rate_limit: { type: Number, default: 100 }, // requests per minute
  is_active: { type: Boolean, default: true, index: true },
  allowed_ips: { type: [String], default: ['*'] },
  created_at: { type: Date, default: Date.now },
  last_used_at: { type: Date },
  expires_at: { type: Date, default: null }
});

export const ApiKey = models.ApiKey || model('ApiKey', ApiKeySchema);
