import { redirect } from 'next/navigation';
import { connectDB } from '@/lib/db';
import { Classroom, Member, Teacher, TeacherClassAssignment, User } from '@/models';
import { requireTenantContext } from '@/lib/tenant-context';
import { normalizeClassroomKey } from '@/lib/tenant-data';
import TeacherManager from '@/components/admin/TeacherManager';

export const dynamic = 'force-dynamic';

export default async function AdminGuruPage() {
  const tenant = await requireTenantContext();
  if (tenant.role !== 'admin') redirect('/login');
  await connectDB();

  const [teacherProfiles, classroomRows, assignmentRows, memberRows] = await Promise.all([
    Teacher.find().select('user_id nama').lean(),
    Classroom.find().select('nama key wali_kelas').sort({ nama: 1 }).lean(),
    TeacherClassAssignment.find({ is_active: { $ne: false } }).select('teacher_user_id classroom_id mata_pelajaran jam_mengajar_per_minggu').lean(),
    Member.find({ kelas: { $exists: true, $ne: '' } }).select('nama_lengkap kelas').sort({ nama_lengkap: 1 }).lean(),
  ]);

  const teacherIds = teacherProfiles.map((teacher: any) => teacher.user_id);
  const classroomIds = assignmentRows.map((assignment: any) => assignment.classroom_id);
  const [userRows, assignedClassrooms] = await Promise.all([
    User.find({ _id: { $in: teacherIds }, role: 'guru' }).select('user').lean(),
    Classroom.find({ _id: { $in: classroomIds } }).select('nama').lean(),
  ]);

  const usersById = new Map(userRows.map((user: any) => [user._id.toString(), user.user]));
  const classroomById = new Map(assignedClassrooms.map((classroom: any) => [classroom._id.toString(), classroom.nama]));
  const nameByUserId = new Map(teacherProfiles.map((teacher: any) => [teacher.user_id.toString(), teacher.nama]));
  const hoursByClassroomId = new Map<string, number>();
  assignmentRows.forEach((assignment: any) => {
    const classroomId = assignment.classroom_id.toString();
    hoursByClassroomId.set(classroomId, (hoursByClassroomId.get(classroomId) || 0) + (Number(assignment.jam_mengajar_per_minggu) || 0));
  });
  const studentsByClassKey = new Map<string, { id: string; name: string }[]>();
  memberRows.forEach((member: any) => {
    const key = normalizeClassroomKey(member.kelas);
    if (!key) return;
    const students = studentsByClassKey.get(key) || [];
    students.push({ id: member._id.toString(), name: member.nama_lengkap });
    studentsByClassKey.set(key, students);
  });
  const teachers = teacherProfiles
    .filter((teacher: any) => usersById.has(teacher.user_id.toString()))
    .map((teacher: any) => ({ id: teacher.user_id.toString(), name: teacher.nama, username: usersById.get(teacher.user_id.toString()) as string }));
  const classrooms = classroomRows.map((classroom: any) => ({
    id: classroom._id.toString(),
    name: classroom.nama,
    waliKelas: classroom.wali_kelas || '',
    totalJamMengajar: hoursByClassroomId.get(classroom._id.toString()) || 0,
    students: studentsByClassKey.get(classroom.key) || [],
  }));
  const assignments = assignmentRows
    .filter((assignment: any) => usersById.has(assignment.teacher_user_id.toString()) && classroomById.has(assignment.classroom_id.toString()))
    .map((assignment: any) => ({
      id: assignment._id.toString(),
      classroomId: assignment.classroom_id.toString(),
      teacher: nameByUserId.get(assignment.teacher_user_id.toString()) as string,
      username: usersById.get(assignment.teacher_user_id.toString()) as string,
      classroom: classroomById.get(assignment.classroom_id.toString()) as string,
      subject: assignment.mata_pelajaran || '',
      jamMengajar: Number(assignment.jam_mengajar_per_minggu) || 0,
    }));

  return <TeacherManager teachers={teachers} classrooms={classrooms} assignments={assignments} />;
}
