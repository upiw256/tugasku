'use client';

import { FormEvent, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { assignTeacherClassAction, createTeacherAction, importTeachersFromDapodikAction, removeTeacherAssignmentAction } from '@/actions/teacher-actions';

type TeacherOption = { id: string; name: string; username: string };
type StudentOption = { id: string; name: string };
type ClassroomOption = { id: string; name: string; waliKelas: string; totalJamMengajar: number; students: StudentOption[] };
type AssignmentRow = { id: string; classroomId: string; teacher: string; username: string; classroom: string; subject: string; jamMengajar: number };
const CLASSROOMS_PER_PAGE = 10;

export default function TeacherManager({ teachers, classrooms, assignments }: {
  teachers: TeacherOption[];
  classrooms: ClassroomOption[];
  assignments: AssignmentRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(false);
  const [credentials, setCredentials] = useState<{ name: string; username: string; password: string }[]>([]);
  const [assignmentSearch, setAssignmentSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [detailClassroom, setDetailClassroom] = useState<{ classroom: ClassroomOption; assignments: AssignmentRow[] } | null>(null);
  const [rosterClassroom, setRosterClassroom] = useState<ClassroomOption | null>(null);
  const detailDialogRef = useRef<HTMLDialogElement>(null);
  const rosterDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = detailDialogRef.current;
    if (!dialog) return;
    if (detailClassroom && !dialog.open) dialog.showModal();
    if (!detailClassroom && dialog.open) dialog.close();
  }, [detailClassroom]);

  useEffect(() => {
    const dialog = rosterDialogRef.current;
    if (!dialog) return;
    if (rosterClassroom && !dialog.open) dialog.showModal();
    if (!rosterClassroom && dialog.open) dialog.close();
  }, [rosterClassroom]);

  const importFromDapodik = () => startTransition(async () => {
    setCredentials([]);
    const result = await importTeachersFromDapodikAction();
    setMessage(result.message);
    setMessageIsError(!result.success);
    if (result.success) {
      setCredentials(result.credentials);
      setMessage(`${result.message} Semester: ${result.semester}. Penugasan cocok: ${result.matchedAssignments}; tidak cocok: ${result.unmatched}; konflik akun: ${result.collisions}; PTK tanpa NIP valid: ${result.missingNip}.`);
      router.refresh();
    }
  });

  const downloadCredentials = () => {
    const csvCell = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const csv = ['Nama Guru,Username,Password Awal', ...credentials.map((row) => [row.name, row.username, row.password].map(csvCell).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'kredensial-guru-dapodik.csv';
    anchor.click();
    URL.revokeObjectURL(url);
    setCredentials([]);
  };

  const submit = (action: (data: FormData) => Promise<{ success: boolean; message: string }>) => async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      const result = await action(data);
      setMessage(result.message);
      setMessageIsError(!result.success);
      if (result.success) {
        form.reset();
        router.refresh();
      }
    });
  };

  const removeAssignment = (id: string) => startTransition(async () => {
    const result = await removeTeacherAssignmentAction(id);
    setMessage(result.message);
    setMessageIsError(!result.success);
    if (result.success) {
      setDetailClassroom((current) => {
        if (!current) return current;
        const removedAssignment = current.assignments.find((assignment) => assignment.id === id);
        return {
          ...current,
          classroom: {
            ...current.classroom,
            totalJamMengajar: Math.max(0, current.classroom.totalJamMengajar - (removedAssignment?.jamMengajar || 0)),
          },
          assignments: current.assignments.filter((assignment) => assignment.id !== id),
        };
      });
      router.refresh();
    }
  });

  const normalizedSearch = assignmentSearch.trim().toLocaleLowerCase('id-ID');
  const assignmentsByClassroom = new Map<string, AssignmentRow[]>();
  assignments.forEach((assignment) => {
    const group = assignmentsByClassroom.get(assignment.classroomId) || [];
    group.push(assignment);
    assignmentsByClassroom.set(assignment.classroomId, group);
  });
  const filteredClassrooms = classrooms.flatMap((classroom) => {
    const classAssignments = assignmentsByClassroom.get(classroom.id) || [];
    const classNameMatches = classroom.name.toLocaleLowerCase('id-ID').includes(normalizedSearch);
    const visibleAssignments = normalizedSearch && !classNameMatches
      ? classAssignments.filter((assignment) =>
        [assignment.teacher, assignment.username, assignment.subject]
          .some((value) => value.toLocaleLowerCase('id-ID').includes(normalizedSearch)),
      )
      : classAssignments;
    return !normalizedSearch || classNameMatches || visibleAssignments.length
      ? [{ classroom, assignments: classAssignments }]
      : [];
  });
  const pageCount = Math.ceil(filteredClassrooms.length / CLASSROOMS_PER_PAGE);
  const activePage = Math.min(currentPage, Math.max(pageCount, 1));
  const pageClassrooms = filteredClassrooms.slice((activePage - 1) * CLASSROOMS_PER_PAGE, activePage * CLASSROOMS_PER_PAGE);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Akun Guru & Penugasan Kelas</h1>
        <p className="mt-1 text-sm text-foreground/60">Buat akun guru, lalu tentukan kelas dan mata pelajaran yang menjadi tanggung jawabnya.</p>
      </div>

      {message && <p role="status" aria-live="polite" className={`rounded-lg border px-4 py-3 text-sm ${messageIsError ? 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'}`}>{message}</p>}

      <section className="rounded-xl border border-border-custom bg-surface p-5">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-semibold text-foreground">Impor dari Dapodik</h2>
            <p className="mt-1 max-w-3xl text-sm text-foreground/60">Profil guru dibuat dari data PTK. Penugasan kelas dan mata pelajaran diambil dari seluruh data pembelajaran pada semester yang sedang disinkronkan.</p>
          </div>
          <button type="button" onClick={importFromDapodik} disabled={pending} className="shrink-0 cursor-pointer rounded-lg border border-primary-500/40 px-4 py-2 font-semibold text-primary-600 hover:bg-primary-500/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60">
            {pending ? 'Mengimpor…' : 'Impor PTK & penugasan'}
          </button>
        </div>
        {credentials.length > 0 && <div className="mt-4 flex flex-col items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-foreground">Ada {credentials.length} akun baru. Password awal hanya tersedia sekarang; unduh daftar ini dan bagikan secara aman.</p>
          <button type="button" onClick={downloadCredentials} className="cursor-pointer rounded-lg bg-amber-600 px-4 py-2 font-semibold text-white hover:bg-amber-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600">Unduh kredensial CSV</button>
        </div>}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-xl border border-border-custom bg-surface p-5">
          <h2 className="text-lg font-semibold text-foreground">Tambah akun guru</h2>
          <form onSubmit={submit(createTeacherAction)} className="mt-4 space-y-4">
            <div>
              <label htmlFor="teacher-name" className="mb-1 block text-sm font-medium text-foreground">Nama lengkap</label>
              <input id="teacher-name" name="nama" autoComplete="name" required className="w-full rounded-lg border border-border-custom bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" />
            </div>
            <div>
              <label htmlFor="teacher-code" className="mb-1 block text-sm font-medium text-foreground">Kode guru <span className="font-normal text-foreground/50">(opsional)</span></label>
              <input id="teacher-code" name="kode_guru" className="w-full rounded-lg border border-border-custom bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" />
            </div>
            <div>
              <label htmlFor="teacher-username" className="mb-1 block text-sm font-medium text-foreground">Username</label>
              <input id="teacher-username" name="username" autoComplete="username" required className="w-full rounded-lg border border-border-custom bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" />
              <p className="mt-1 text-xs text-foreground/50">Username harus unik di seluruh aplikasi.</p>
            </div>
            <div>
              <label htmlFor="teacher-password" className="mb-1 block text-sm font-medium text-foreground">Password awal</label>
              <input id="teacher-password" name="password" type="password" autoComplete="new-password" minLength={8} required className="w-full rounded-lg border border-border-custom bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" />
            </div>
            <button disabled={pending} className="rounded-lg bg-primary-600 px-4 py-2 font-semibold text-white hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60">
              {pending ? 'Menyimpan…' : 'Buat akun guru'}
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-border-custom bg-surface p-5">
          <h2 className="text-lg font-semibold text-foreground">Tetapkan kelas ajar</h2>
          {teachers.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-border-custom p-4 text-sm text-foreground/60">Belum ada akun guru. Buat akun guru terlebih dahulu.</p>
          ) : classrooms.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-border-custom p-4 text-sm text-foreground/60">Belum ada kelas di sekolah ini.</p>
          ) : (
            <form onSubmit={submit(assignTeacherClassAction)} className="mt-4 space-y-4">
              <div>
                <label htmlFor="assignment-teacher" className="mb-1 block text-sm font-medium text-foreground">Guru</label>
                <select id="assignment-teacher" name="teacher_user_id" required defaultValue="" className="w-full rounded-lg border border-border-custom bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
                  <option value="" disabled>Pilih guru</option>
                  {teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name} · {teacher.username}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="assignment-class" className="mb-1 block text-sm font-medium text-foreground">Kelas</label>
                <select id="assignment-class" name="classroom_id" required defaultValue="" className="w-full rounded-lg border border-border-custom bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
                  <option value="" disabled>Pilih kelas</option>
                  {classrooms.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="assignment-subject" className="mb-1 block text-sm font-medium text-foreground">Mata pelajaran <span className="font-normal text-foreground/50">(opsional)</span></label>
                <input id="assignment-subject" name="mata_pelajaran" className="w-full rounded-lg border border-border-custom bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" />
              </div>
              <button disabled={pending} className="rounded-lg bg-primary-600 px-4 py-2 font-semibold text-white hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60">
                {pending ? 'Menyimpan…' : 'Simpan penugasan'}
              </button>
            </form>
          )}
        </section>
      </div>

      <section aria-labelledby="assignment-list-title" className="overflow-hidden rounded-2xl border border-border-custom bg-surface shadow-sm">
        <div className="flex flex-col gap-4 border-b border-border-custom p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 id="assignment-list-title" className="font-semibold text-foreground">Daftar kelas</h2>
            <p className="mt-1 text-sm text-foreground/55">Menampilkan {filteredClassrooms.length} dari {classrooms.length} kelas</p>
          </div>
          <label className="relative block w-full sm:max-w-xs">
            <span className="sr-only">Cari kelas, guru, username, atau mata pelajaran</span>
            <svg aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/40" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <circle cx="11" cy="11" r="7" strokeWidth="2" />
              <path d="m16 16 4 4" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <input type="search" value={assignmentSearch} onChange={(event) => { setAssignmentSearch(event.target.value); setCurrentPage(1); }} placeholder="Cari kelas atau guru..." className="w-full rounded-xl border border-border-custom bg-background py-2.5 pl-9 pr-3 text-sm text-foreground placeholder:text-foreground/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500" />
          </label>
        </div>
        {classrooms.length === 0 ? (
          <p className="p-6 text-sm text-foreground/60">Belum ada kelas. Sinkronkan rombel Dapodik untuk memuat daftar kelas.</p>
        ) : filteredClassrooms.length === 0 ? (
          <p className="p-6 text-sm text-foreground/60">Tidak ada kelas atau guru yang cocok dengan “{assignmentSearch}”.</p>
        ) : (
          <ul className="divide-y divide-border-custom">
            {pageClassrooms.map(({ classroom, assignments: classAssignments }) => {
              const teacherCount = new Set(classAssignments.map((assignment) => assignment.username)).size;
              return (
                <li key={classroom.id}>
                  <div className="flex flex-col items-start justify-between gap-3 px-4 py-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
                      <span className="min-w-0">
                        <span className="block font-semibold text-foreground">{classroom.name}</span>
                        <span className="mt-1 block text-sm text-foreground/55">
                          {classAssignments.length
                            ? `${teacherCount} guru · ${classAssignments.length} penugasan mata pelajaran`
                            : 'Belum ada guru yang ditugaskan'}
                        </span>
                      </span>
                      <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:shrink-0">
                        <button type="button" onClick={() => setDetailClassroom({ classroom, assignments: classAssignments })} className="min-h-10 flex-1 cursor-pointer rounded-lg border border-primary-500/35 px-4 py-2 text-sm font-semibold text-primary-600 transition-colors hover:bg-primary-500/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 sm:flex-none">
                          Detail
                        </button>
                        <button type="button" onClick={() => setRosterClassroom(classroom)} className="min-h-10 flex-1 cursor-pointer rounded-lg border border-border-custom px-4 py-2 text-sm font-semibold text-foreground/80 transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 sm:flex-none">
                          Anggota rombel
                        </button>
                      </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {pageCount > 1 && (
          <nav aria-label="Pagination daftar kelas" className="flex flex-col items-center justify-between gap-3 border-t border-border-custom px-4 py-3 sm:flex-row sm:px-5">
            <p aria-live="polite" className="text-sm text-foreground/60">Halaman {activePage} dari {pageCount}</p>
            <div className="flex gap-2">
              <button type="button" disabled={activePage <= 1} onClick={() => setCurrentPage(activePage - 1)} className="min-h-10 cursor-pointer rounded-lg border border-border-custom px-3 py-2 text-sm font-medium text-foreground hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50">
                Sebelumnya
              </button>
              <button type="button" disabled={activePage >= pageCount} onClick={() => setCurrentPage(activePage + 1)} className="min-h-10 cursor-pointer rounded-lg border border-border-custom px-3 py-2 text-sm font-medium text-foreground hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50">
                Berikutnya
              </button>
            </div>
          </nav>
        )}
      </section>

      <dialog
        ref={detailDialogRef}
        aria-labelledby="class-detail-title"
        onClose={() => setDetailClassroom(null)}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="m-auto max-h-[85vh] w-[min(42rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border-custom bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/65"
      >
        {detailClassroom && (
          <div className="flex max-h-[85vh] flex-col">
            <header className="flex items-start justify-between gap-4 border-b border-border-custom px-5 py-4">
              <div>
                <p className="text-sm text-foreground/55">Detail kelas</p>
                <h2 id="class-detail-title" className="mt-1 text-xl font-semibold">{detailClassroom.classroom.name}</h2>
                <p className="mt-1 text-sm text-foreground/65">Guru dan mata pelajaran yang mengajar di kelas ini.</p>
              </div>
              <button autoFocus type="button" onClick={() => detailDialogRef.current?.close()} className="min-h-10 shrink-0 cursor-pointer rounded-lg border border-border-custom px-3 py-2 text-sm font-medium text-foreground/75 hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
                Tutup
              </button>
            </header>
            <dl className="grid gap-3 border-b border-border-custom px-5 py-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-foreground/50">Wali kelas</dt>
                <dd className="mt-1 text-sm font-medium">{detailClassroom.classroom.waliKelas || 'Belum ada data wali kelas'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-foreground/50">Jumlah jam mengajar per minggu</dt>
                <dd className="mt-1 text-sm font-medium">{detailClassroom.classroom.totalJamMengajar.toLocaleString('id-ID')} jam</dd>
              </div>
            </dl>
            <div className="overflow-y-auto px-5 py-2">
              {detailClassroom.assignments.length === 0 ? (
                <p className="py-5 text-sm text-foreground/60">Belum ada guru yang ditugaskan ke kelas ini.</p>
              ) : (
                <ul className="divide-y divide-border-custom">
                  {detailClassroom.assignments.map((assignment) => (
                    <li key={assignment.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-medium">{assignment.teacher}</p>
                        <p className="mt-0.5 text-xs text-foreground/55">{assignment.username}</p>
                        <p className="mt-1 text-sm text-foreground/75">{assignment.subject || 'Semua mata pelajaran'} · {assignment.jamMengajar.toLocaleString('id-ID')} jam/minggu</p>
                      </div>
                      <button type="button" disabled={pending} onClick={() => removeAssignment(assignment.id)} className="min-h-10 cursor-pointer self-start rounded-lg border border-red-500/25 px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-500/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 disabled:cursor-not-allowed disabled:opacity-60 sm:self-center">
                        Hapus penugasan
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </dialog>

      <dialog
        ref={rosterDialogRef}
        aria-labelledby="class-roster-title"
        onClose={() => setRosterClassroom(null)}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="m-auto max-h-[85vh] w-[min(42rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border-custom bg-surface p-0 text-foreground shadow-2xl backdrop:bg-black/65"
      >
        {rosterClassroom && (
          <div className="flex max-h-[85vh] flex-col">
            <header className="flex items-start justify-between gap-4 border-b border-border-custom px-5 py-4">
              <div>
                <p className="text-sm text-foreground/55">Anggota rombel</p>
                <h2 id="class-roster-title" className="mt-1 text-xl font-semibold">{rosterClassroom.name}</h2>
                <p className="mt-1 text-sm text-foreground/65">{rosterClassroom.students.length.toLocaleString('id-ID')} siswa</p>
              </div>
              <button autoFocus type="button" onClick={() => rosterDialogRef.current?.close()} className="min-h-10 shrink-0 cursor-pointer rounded-lg border border-border-custom px-3 py-2 text-sm font-medium text-foreground/75 hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500">
                Tutup
              </button>
            </header>
            <div className="overflow-y-auto px-5 py-2">
              {rosterClassroom.students.length === 0 ? (
                <p className="py-5 text-sm text-foreground/60">Belum ada siswa di rombel ini.</p>
              ) : (
                <ol className="divide-y divide-border-custom">
                  {rosterClassroom.students.map((student, index) => (
                    <li key={student.id} className="flex items-center gap-3 py-3">
                      <span aria-hidden="true" className="w-8 shrink-0 text-right text-xs tabular-nums text-foreground/45">{index + 1}.</span>
                      <span className="text-sm font-medium text-foreground">{student.name}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
