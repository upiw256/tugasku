import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Kelompok, Member, Teacher, TeacherClassAssignment, Tugas } from '@/models';
import { requireTenantContext } from '@/lib/tenant-context';
import { getGuruList, getJadwalGuru, parseJadwalItem } from '@/lib/jadwal-api';
import TeacherScheduleTabs from '@/components/admin/TeacherScheduleTabs';
import SiswaTable from '@/components/admin/SiswaTable';
import KelasFilter from '@/components/admin/KelasFilter';
import DragDropGroupList from '@/components/ui/DragDropGroupList';
import CreateGroupForm from '@/components/ui/CreateGroupForm';
import TugasTable from '@/components/admin/TugasTable';
import Pagination from '@/components/ui/Pagination';
import CreateTaskForm from '@/components/ui/CreateTaskForm';
import EditTaskForm from '@/components/forms/EditTaskForm';
import { teacherCanManageTask } from '@/lib/teacher-access';
import type { Types } from 'mongoose';

type TeacherAssignment = {
  classroom_id: { _id: Types.ObjectId; nama: string } | null;
  mata_pelajaran?: string;
};

type TaskSummary = {
  _id: Types.ObjectId;
  judul: string;
  mata_pelajaran?: string;
  kelas: string | string[];
  deadline?: Date | string;
};

export default async function GuruDashboardPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; kelas?: string; generate?: string; page?: string; new?: string; task?: string }> }) {
  const session = await auth();
  if (session?.user?.role !== 'guru') redirect('/login');

  await connectDB();
  const tenant = await requireTenantContext();
  const params = await searchParams;
  const showStudents = params.view === 'siswa';
  const showGroups = params.view === 'kelompok';
  const showTasks = params.view === 'tugas';
  const now = new Date();
  const teacher = await Teacher.findOne({ user_id: tenant.userId }).select('nama').lean() as { nama?: string } | null;
  const [rawSchedule, guruMap] = !showStudents && !showGroups && !showTasks && teacher?.nama
    ? await Promise.all([getJadwalGuru(teacher.nama), getGuruList()])
    : [null, {}];
  const schedule = (rawSchedule?.jadwal || [])
    .map((item) => parseJadwalItem(item, guruMap))
    .sort((a, b) => ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT'].indexOf(a.hari) - ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT'].indexOf(b.hari) || a.waktu.localeCompare(b.waktu));
  const assignments = (await TeacherClassAssignment.find({
    tenant_id: tenant.tenantId,
    teacher_user_id: tenant.userId,
    is_active: true,
    valid_from: { $lte: now },
    $or: [{ valid_until: null }, { valid_until: { $gt: now } }],
  }).populate({ path: 'classroom_id', match: { tenant_id: tenant.tenantId }, select: 'nama key tingkat' }).lean()) as unknown as TeacherAssignment[];

  const teachingAssignments = assignments.filter(
    (assignment): assignment is TeacherAssignment & { classroom_id: NonNullable<TeacherAssignment['classroom_id']> } => assignment.classroom_id !== null,
  );
  const classrooms = teachingAssignments.map((assignment) => assignment.classroom_id);
  const classroomIds = [...new Set(classrooms.map((classroom) => classroom._id.toString()))];
  const classroomObjectIds = [...new Map(classrooms.map((classroom) => [classroom._id.toString(), classroom._id])).values()];
  const classroomNames = [...new Set(classrooms.map((classroom) => classroom.nama))];
  const subjects = [...new Set(teachingAssignments.map((assignment) => String(assignment.mata_pelajaran || '').trim()).filter(Boolean))];
  const taskConditions = teachingAssignments.map((assignment) => {
    const classroom = assignment.classroom_id;
    const subject = String(assignment.mata_pelajaran || '').trim();
    return { $and: [
      { $or: [{ classroom_ids: classroom._id }, { kelas: classroom.nama }] },
      subject
        ? { $or: [{ mata_pelajaran: subject }, { mata_pelajaran: { $exists: false } }, { mata_pelajaran: '' }] }
        : { $or: [{ mata_pelajaran: { $exists: false } }, { mata_pelajaran: '' }] },
    ] };
  });
  const totalSiswa = classroomIds.length
    ? await Member.countDocuments({
        tenant_id: tenant.tenantId,
        $or: [
          { classroom_id: { $in: classroomObjectIds } },
          { kelas: { $in: classroomNames } },
        ],
      })
    : 0;

  if (showStudents) {
    const query = params.q?.trim() || '';
    const selectedClass = params.kelas && classroomNames.includes(params.kelas) ? params.kelas : '';
    const students = classroomIds.length
      ? await Member.find({
          $and: [
            { tenant_id: tenant.tenantId },
            { $or: [{ classroom_id: { $in: classroomObjectIds } }, { kelas: { $in: classroomNames } }] },
            ...(selectedClass ? [{ kelas: selectedClass }] : []),
            ...(query ? [{ $or: [{ nama_lengkap: { $regex: query, $options: 'i' } }, { nis: { $regex: query, $options: 'i' } }] }] : []),
          ],
        }).select('nis nama_lengkap kelas jenis_kelamin poin_keaktifan').sort({ kelas: 1, nama_lengkap: 1 }).lean()
      : [];

    return (
      <div className="space-y-6">
        <header>
          <h1 className="text-2xl font-bold text-foreground">Siswa yang Diajar</h1>
          <p className="mt-1 text-sm text-foreground/60">Daftar siswa dari kelas yang sedang ditugaskan kepada Anda.</p>
        </header>
        <section className="rounded-xl border border-border-custom bg-surface p-4">
          <form className="flex flex-col gap-3 sm:flex-row">
            <label className="flex-1 text-sm font-medium text-foreground/70">Cari nama atau NIS
              <input name="q" defaultValue={query} placeholder="Nama atau NIS" className="mt-1 w-full rounded-lg border border-border-custom bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" />
            </label>
            <input type="hidden" name="view" value="siswa" />
            <KelasFilter sortedClasses={classroomNames} defaultValue={selectedClass} />
            <button type="submit" className="self-end rounded-lg bg-primary-600 px-4 py-2 font-semibold text-white hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600">Cari</button>
          </form>
        </section>
        <p className="text-sm text-foreground/60">{students.length} siswa</p>
        <SiswaTable
          students={students.map((student) => ({
            _id: student._id.toString(),
            nis: student.nis,
            nama_lengkap: student.nama_lengkap,
            kelas: student.kelas,
            jenis_kelamin: student.jenis_kelamin,
            poin_keaktifan: student.poin_keaktifan || 0,
          }))}
          query={query}
          kelas={selectedClass}
          totalPages={1}
          hideEditDelete
        />
      </div>
    );
  }

  if (showTasks) {
    const query = params.q?.trim() || '';
    const page = Math.max(1, Number(params.page) || 1);
    const limit = 10;
    const taskScope = teachingAssignments.map((assignment) => ({
      classId: assignment.classroom_id._id.toString(),
      className: assignment.classroom_id.nama,
      subject: String(assignment.mata_pelajaran || '').trim(),
    }));

    if (params.new === '1') {
      return <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center gap-4"><Link href="/guru?view=tugas" className="text-foreground/50 hover:text-foreground">← Kembali</Link><h1 className="text-2xl font-bold text-foreground">Buat Tugas Baru</h1></div>
        <div className="rounded-xl border border-border-custom bg-surface p-6 md:p-8"><CreateTaskForm availableClasses={classroomNames} redirectTo="/guru?view=tugas" /></div>
      </div>;
    }

    if (params.task) {
      const task = await Tugas.findOne({ _id: params.task, tenant_id: tenant.tenantId }).lean();
      if (!task || !teacherCanManageTask(taskScope, task)) redirect('/guru?view=tugas');
      return <div className="mx-auto max-w-2xl rounded-xl border border-border-custom bg-surface p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-4"><Link href="/guru?view=tugas" className="text-foreground/50 hover:text-foreground">← Kembali</Link><h1 className="text-xl font-bold text-foreground">Edit Tugas</h1></div>
        <EditTaskForm initialData={JSON.parse(JSON.stringify(task))} classOptions={classroomNames} redirectTo="/guru?view=tugas" />
      </div>;
    }

    const filter = taskConditions.length
      ? { tenant_id: tenant.tenantId, $and: [{ $or: taskConditions }, ...(query ? [{ judul: { $regex: query, $options: 'i' } }] : [])] }
      : { tenant_id: tenant.tenantId, _id: { $exists: false } };
    const matchingTasks = (await Tugas.find(filter).sort({ deadline: 1 }).lean())
      .filter((task) => teacherCanManageTask(taskScope, task));
    const totalTasks = matchingTasks.length;
    const tasks = matchingTasks.slice((page - 1) * limit, page * limit);
    const totalPages = Math.ceil(totalTasks / limit);

    return <div className="space-y-8">
      <div className="rounded-2xl border border-border-custom bg-surface p-6 shadow-sm">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div><h1 className="text-3xl font-black tracking-tight text-foreground">Kelola Tugas</h1><p className="text-sm font-medium text-foreground/50">Total {totalTasks} tugas sesuai kelas dan mapel ajar Anda</p></div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <form className="flex gap-2"><input name="q" defaultValue={query} placeholder="Cari judul tugas..." className="min-w-[150px] flex-1 rounded-xl border border-border-custom bg-foreground/5 px-4 py-2.5 text-sm text-foreground"/><input type="hidden" name="view" value="tugas"/><input type="hidden" name="page" value="1"/><button className="rounded-xl bg-foreground px-6 py-2.5 text-sm font-black text-background">Cari</button></form>
            <Link href="/guru?view=tugas&new=1" className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-black text-white hover:bg-blue-700"><span className="text-lg">+</span> Tugas Baru</Link>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-2 border-t border-border-custom pt-6">
          <Link href="/guru?view=kelompok" className="rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-4 py-2 text-xs font-black text-indigo-500">Data Kelompok</Link>
          <Link href="/guru?view=siswa" className="rounded-lg border border-orange-500/20 bg-orange-500/10 px-4 py-2 text-xs font-black text-orange-500">Siswa yang Diajar</Link>
        </div>
      </div>
      <TugasTable tasks={tasks.map((task: any) => ({ _id: task._id.toString(), judul: task.judul, deskripsi: task.deskripsi, kelas: task.kelas, tipe_pengumpulan: task.tipe_pengumpulan, tipe_tugas: task.tipe_tugas, deadline: task.deadline?.toISOString() || '', is_active: task.is_active ?? true }))} managementBase="/guru" />
      {totalPages > 1 && <Pagination totalPages={totalPages} />}
    </div>;
  }

  if (showGroups) {
    if (params.generate === '1') {
      return (
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="flex items-center gap-4">
            <Link href="/guru?view=kelompok" className="rounded-lg border border-border-custom bg-foreground/5 p-2 text-foreground/60 transition hover:text-foreground">← Kembali</Link>
            <h1 className="text-2xl font-bold text-foreground">👥 Bentuk Data Kelompok</h1>
          </div>
          <div className="rounded-xl border border-border-custom bg-surface p-6 md:p-8">
            <CreateGroupForm availableClasses={classroomNames} redirectTo="/guru?view=kelompok" />
          </div>
        </div>
      );
    }

    const selectedClass = params.kelas && classroomNames.includes(params.kelas) ? params.kelas : '';
    const groups = selectedClass
      ? await Kelompok.find({ kelas: selectedClass, tenant_id: tenant.tenantId })
          .populate({ path: 'anggota', match: { tenant_id: tenant.tenantId, kelas: selectedClass } })
          .sort({ kelas: 1, nama_kelompok: 1 })
          .lean()
      : [];

    return (
      <div className="space-y-6">
        <header className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Daftar Data Kelompok</h1>
            <p className="mt-1 text-sm text-foreground/60">Kelompok belajar pada kelas yang ditugaskan kepada Anda.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <KelasFilter sortedClasses={classroomNames} defaultValue={selectedClass} />
            <Link href="/guru?view=kelompok&generate=1" className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-lg hover:bg-indigo-700">
              <span>👥</span> Generate Kelompok
            </Link>
          </div>
        </header>
        {selectedClass ? (
          <DragDropGroupList initialList={JSON.parse(JSON.stringify(groups))} />
        ) : (
          <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 py-12 text-center">
            <p className="font-medium text-blue-500">Pilih kelas ajar untuk melihat data kelompok.</p>
          </div>
        )}
      </div>
    );
  }

  const taskFilter = taskConditions.length
    ? { tenant_id: tenant.tenantId, $or: taskConditions }
    : null;
  const [totalTugas, taskRows] = taskFilter
    ? await Promise.all([
        Tugas.countDocuments(taskFilter),
        Tugas.find(taskFilter).sort({ deadline: 1 }).limit(8).lean(),
      ])
    : [0, []];
  const tasks = taskRows as unknown as TaskSummary[];

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-2 rounded-xl border border-border-custom bg-surface p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Dashboard Guru</h1>
          <p className="mt-1 text-sm text-foreground/60">Ringkasan siswa, kelas, dan tugas sesuai penugasan mengajar Anda.</p>
        </div>
        <p className="text-sm font-medium text-blue-500">{new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
      </header>

      <section aria-label="Ringkasan mengajar" className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <article className="rounded-xl border border-border-custom border-l-4 border-l-blue-500 bg-surface p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-foreground/50">Siswa yang diajar</p>
          <p className="mt-2 text-4xl font-bold text-foreground">{totalSiswa}</p>
          <p className="mt-1 text-sm text-foreground/60">Dari {classroomIds.length} kelas aktif</p>
        </article>
        <article className="rounded-xl border border-border-custom border-l-4 border-l-emerald-500 bg-surface p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-foreground/50">Mata pelajaran</p>
          <p className="mt-2 text-4xl font-bold text-foreground">{subjects.length}</p>
          <p className="mt-1 text-sm text-foreground/60">Sesuai penugasan aktif</p>
        </article>
        <article className="rounded-xl border border-border-custom border-l-4 border-l-orange-500 bg-surface p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-foreground/50">Tugas untuk kelas ajar</p>
          <p className="mt-2 text-4xl font-bold text-foreground">{totalTugas}</p>
          <p className="mt-1 text-sm text-foreground/60">Mapel mengikuti penugasan Anda</p>
        </article>
      </section>

      <section className="rounded-xl border border-border-custom bg-surface p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-bold text-foreground">Jadwal Mengajar</h2>
            <p className="mt-1 text-sm text-foreground/60">Jadwal pelajaran Anda per hari, jam, dan kelas.</p>
          </div>
          <Link href="/admin/jadwal" className="text-sm font-semibold text-primary-600 hover:underline">Lihat jadwal</Link>
        </div>
        {schedule.length ? (
          <TeacherScheduleTabs schedule={schedule.map((item) => ({ day: item.hari, time: item.waktu, className: item.kelas, subject: item.label }))} />
        ) : <p className="mt-4 rounded-lg bg-foreground/5 p-4 text-sm text-foreground/60">Jadwal mengajar belum tersedia untuk akun ini.</p>}
      </section>

      <section className="rounded-xl border border-border-custom bg-surface p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-bold text-foreground">Tugas sesuai Mapel</h2>
            <p className="mt-1 text-sm text-foreground/60">Tugas dibatasi ke kelas yang Anda ajar dan mapel yang ditugaskan.</p>
          </div>
          <span className="text-xs font-semibold text-foreground/50">{totalTugas} tugas</span>
        </div>
        {tasks.length ? (
          <ul className="mt-3 divide-y divide-border-custom">
            {tasks.map((task) => (
              <li key={task._id.toString()} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{task.judul}</p>
                  <div className="mt-1 flex flex-wrap gap-2 text-xs text-foreground/60">
                    <span className="rounded bg-primary-500/10 px-2 py-1 text-primary-600">{task.mata_pelajaran || 'Tugas kelas'}</span>
                    <span className="px-1 py-1">Kelas: {Array.isArray(task.kelas) ? task.kelas.join(', ') : task.kelas}</span>
                    {task.deadline && <span className="px-1 py-1">Batas: {new Date(task.deadline).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
                  </div>
                </div>
                <Link className="rounded-lg bg-primary-600 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600" href={`/admin/tugas/${task._id.toString()}/pengumpulan`}>
                  Lihat pengumpulan
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 rounded-lg bg-foreground/5 p-4 text-sm text-foreground/60">Belum ada tugas untuk kelas dan mapel yang ditugaskan.</p>}
      </section>
    </div>
  );
}
