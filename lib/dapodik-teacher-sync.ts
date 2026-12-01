import mongoose from 'mongoose';
import { Classroom, DapodikRecord, Teacher, TeacherClassAssignment, User } from '@/models';
import { normalizeClassroomKey } from '@/lib/tenant-data';

type DapodikRombel = {
  nama?: string;
  ptk_id?: string;
  wali_kelas?: string;
  semester_id?: string | number;
  semester?: string;
};

type DapodikPembelajaran = {
  semester_id?: string | number;
  ptk_id?: string;
  mata_pelajaran?: string;
  jam_mengajar_per_minggu?: string | number;
};

function findClassroom(rombelName: string, classrooms: any[]) {
  return classrooms
    .filter((item) => normalizeClassroomKey(rombelName).startsWith(normalizeClassroomKey(item.nama)))
    .sort((a, b) => normalizeClassroomKey(b.nama).length - normalizeClassroomKey(a.nama).length)[0] as any;
}

function getClassroomFromRombel(rombel: DapodikRombel) {
  const match = String(rombel.nama || '').trim().match(/^(XII|XI|X)\s*-\s*(\d+|SMATER)(?=$|\s)/i);
  if (!match) return null;

  const tingkat = match[1].toUpperCase() as 'X' | 'XI' | 'XII';
  const nama = `${tingkat} - ${match[2].toUpperCase()}`;
  return { nama, key: normalizeClassroomKey(nama), tingkat, waliKelas: String(rombel.wali_kelas || '').trim() };
}

function normalizeSubject(subject: string) {
  return subject.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
}

function extractRombelSubject(rombelName: string, classroomName: string) {
  const classLength = normalizeClassroomKey(classroomName).length;
  let normalizedLength = 0;
  for (let index = 0; index < rombelName.length; index++) {
    if (/[\p{L}\p{N}]/u.test(rombelName[index])) normalizedLength++;
    if (normalizedLength === classLength) {
      return rombelName.slice(index + 1).replace(/^[\s\p{Dash_Punctuation}:]+/u, '').trim();
    }
  }
  return '';
}

export async function syncDapodikTeacherAssignments() {
  const [ptkRecords, rombelRecords, pembelajaranRecords] = await Promise.all([
    DapodikRecord.collection.find({ endpoint_key: 'ptk' }, { projection: { payload: 1 } }).toArray(),
    DapodikRecord.collection.find({ endpoint_key: 'rombel' }, { projection: { payload: 1, external_id: 1 } }).toArray(),
    DapodikRecord.collection.find({ endpoint_key: 'pembelajaran' }, { projection: { payload: 1, scope_value: 1 } }).toArray(),
  ]);

  if (!rombelRecords.length) return { ready: false as const };

  const semesterId = Math.max(...(rombelRecords as any[]).map((row) => Number(row.payload?.semester_id) || 0));
  const latestRombels = (rombelRecords as any[]).filter((row) => Number(row.payload?.semester_id) === semesterId);
  const classroomsByKey = new Map<string, { nama: string; key: string; tingkat: 'X' | 'XI' | 'XII'; waliKelas: string }>();
  for (const row of latestRombels) {
    const classroom = getClassroomFromRombel(row.payload as DapodikRombel);
    if (classroom) {
      const existing = classroomsByKey.get(classroom.key);
      classroomsByKey.set(classroom.key, { ...classroom, waliKelas: classroom.waliKelas || existing?.waliKelas || '' });
    }
  }
  const classroomOperations = [...classroomsByKey.values()].map((classroom) => ({
    updateOne: {
      filter: { key: classroom.key },
      update: {
        $set: {
          nama: classroom.nama,
          tingkat: classroom.tingkat,
          ...(classroom.waliKelas ? { wali_kelas: classroom.waliKelas } : {}),
        },
        $setOnInsert: { key: classroom.key, created_at: new Date() },
      },
      upsert: true,
    },
  }));
  if (classroomOperations.length) await Classroom.bulkWrite(classroomOperations, { ordered: false });

  const classrooms = await Classroom.find().select('_id nama').lean();
  if (!ptkRecords.length || !pembelajaranRecords.length) return { ready: false as const };

  const ptkById = new Map<string, any>();
  for (const row of ptkRecords as any[]) {
    if (row.payload?.ptk_id) ptkById.set(String(row.payload.ptk_id), row.payload);
  }

  const rombelById = new Map<string, DapodikRombel>();
  for (const row of latestRombels as any[]) {
    const rombelId = String(row.payload?.rombongan_belajar_id || row.external_id || '');
    if (rombelId) rombelById.set(rombelId, row.payload as DapodikRombel);
  }

  const pairs = new Map<string, { ptkId: string; classroomId: mongoose.Types.ObjectId; subject: string; jamMengajar: number }>();
  let unmatchedPembelajaran = 0;
  const syncedClassroomIds = new Set<string>();

  for (const row of pembelajaranRecords as any[]) {
    const rombelId = String(row.scope_value || '');
    const rombel = rombelById.get(rombelId);
    const pembelajaran = (row.payload || {}) as DapodikPembelajaran;
    if (Number(pembelajaran.semester_id) !== semesterId) continue;
    const ptkId = String(pembelajaran.ptk_id || '');
    const subject = String(pembelajaran.mata_pelajaran || '').trim();
    const jamMengajar = Math.max(0, Number(pembelajaran.jam_mengajar_per_minggu) || 0);
    const classroom = rombel ? findClassroom(String(rombel.nama || ''), classrooms) : null;

    if (!rombel || !ptkById.has(ptkId) || !classroom || !subject) {
      unmatchedPembelajaran++;
      continue;
    }

    syncedClassroomIds.add(String(classroom._id));
    const key = `${ptkId}:${classroom._id}:${normalizeSubject(subject)}`;
    const current = pairs.get(key);
    pairs.set(key, { ptkId, classroomId: classroom._id, subject, jamMengajar: jamMengajar + (current?.jamMengajar || 0) });
  }

  if (!syncedClassroomIds.size) return { ready: false as const };

  const ptkIds = [...new Set([
    ...[...pairs.values()].map((pair) => pair.ptkId),
    ...latestRombels.map((row: any) => String(row.payload?.ptk_id || '')),
  ].filter(Boolean))];
  const profiles = await Teacher.find({ dapodik_ptk_id: { $in: ptkIds } })
    .select('dapodik_ptk_id user_id')
    .lean() as any[];
  const users = await User.find({
    _id: { $in: profiles.map((profile) => profile.user_id) },
    role: 'guru',
  }).select('_id').lean() as any[];
  const validUsers = new Set(users.map((user) => user._id.toString()));
  const userByPtkId = new Map<string, mongoose.Types.ObjectId>();
  for (const profile of profiles) {
    if (profile.dapodik_ptk_id && validUsers.has(profile.user_id.toString())) {
      userByPtkId.set(profile.dapodik_ptk_id, profile.user_id);
    }
  }

  let assignmentsSynced = 0;
  let legacyAssignmentsDeactivated = 0;
  const missingProfileIds = new Set<string>();
  const accuratePairKeys = new Set(pairs.keys());

  for (const pair of pairs.values()) {
    const teacherUserId = userByPtkId.get(pair.ptkId);
    if (!teacherUserId) {
      missingProfileIds.add(pair.ptkId);
      continue;
    }

    await TeacherClassAssignment.updateOne(
      {
        teacher_user_id: teacherUserId,
        classroom_id: pair.classroomId,
        mata_pelajaran: pair.subject,
      },
      {
        $set: { is_active: true, valid_until: null, source: 'dapodik', jam_mengajar_per_minggu: pair.jamMengajar },
        $setOnInsert: { valid_from: new Date() },
      },
      { upsert: true },
    );
    assignmentsSynced++;
  }

  // The previous importer treated a rombel's wali kelas as every subject teacher.
  // Retire those exact inferred rows when they do not match pembelajaran for the class.
  for (const row of latestRombels as any[]) {
    const rombel = (row.payload || {}) as DapodikRombel;
    const ptkId = String(rombel.ptk_id || '');
    const classroom = findClassroom(String(rombel.nama || ''), classrooms);
    if (!ptkId || !classroom) continue;
    if (!syncedClassroomIds.has(String(classroom._id))) continue;

    const legacySubject = extractRombelSubject(String(rombel.nama || ''), String(classroom.nama || ''));
    if (!legacySubject) continue;

    const key = `${ptkId}:${classroom._id}:${normalizeSubject(legacySubject)}`;
    if (accuratePairKeys.has(key)) continue;
    const teacherUserId = userByPtkId.get(ptkId);
    if (!teacherUserId) continue;

    const result = await TeacherClassAssignment.updateOne(
      {
        teacher_user_id: teacherUserId,
        classroom_id: classroom._id,
        mata_pelajaran: legacySubject,
        source: { $ne: 'manual' },
      },
      { $set: { is_active: false, valid_until: new Date(), source: 'dapodik' } },
    );
    legacyAssignmentsDeactivated += result.modifiedCount;
  }

  return {
    ready: true as const,
    semester: latestRombels[0]?.payload?.semester || String(semesterId),
    assignmentsSynced,
    legacyAssignmentsDeactivated,
    profilesNotFound: missingProfileIds.size,
    unmatchedPembelajaran,
  };
}
