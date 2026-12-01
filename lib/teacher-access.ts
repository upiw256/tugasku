import { Classroom, TeacherClassAssignment } from '@/models';
import { normalizeClassroomKey } from '@/lib/tenant-data';

function getTaskClassNames(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value : [value])
    .flatMap((name) => String(name || '').split(','))
    .map((name) => name.trim())
    .filter(Boolean);
}

export async function getTeacherClassroomIds(tenantId: string, teacherUserId: string) {
  const now = new Date();
  const assignments = await TeacherClassAssignment.find({
    tenant_id: tenantId,
    teacher_user_id: teacherUserId,
    is_active: true,
    valid_from: { $lte: now },
    $or: [{ valid_until: null }, { valid_until: { $gt: now } }],
  }).select('classroom_id').lean();

  const ids = [...new Set(assignments.map((item: any) => item.classroom_id.toString()))];
  if (!ids.length) return new Set<string>();

  const classrooms = await Classroom.find({ tenant_id: tenantId, _id: { $in: ids } })
    .select('_id').lean();
  return new Set(classrooms.map((item: any) => item._id.toString()));
}

export function teacherCanAccessTaskClass(
  assignedClassroomIds: Set<string>,
  member: { classroom_id?: unknown; kelas?: string },
  task: { classroom_ids?: unknown[]; kelas?: string | string[] },
) {
  const classroomId = member.classroom_id ? String(member.classroom_id) : '';
  if (!classroomId || !assignedClassroomIds.has(classroomId)) return false;

  const taskClassIds = (task.classroom_ids || []).map((id) => id?.toString());
  if (taskClassIds.length && !taskClassIds.includes(classroomId)) return false;

  return Boolean(member.kelas && getTaskClassNames(task.kelas).includes(member.kelas));
}

export async function teacherCanAccessTask(
  tenantId: string,
  teacherUserId: string,
  task: { classroom_ids?: unknown[]; kelas?: string | string[] },
) {
  const assigned = await getTeacherClassroomIds(tenantId, teacherUserId);
  const taskClassIds = (task.classroom_ids || []).map((id) => id?.toString());
  if (taskClassIds.length) return taskClassIds.some((id) => assigned.has(id));

  const taskClassKeys = getTaskClassNames(task.kelas).map(normalizeClassroomKey);
  const classrooms = await Classroom.find({ tenant_id: tenantId, key: { $in: taskClassKeys } })
    .select('_id').lean();
  return classrooms.some((item: any) => assigned.has(item._id.toString()));
}

export async function getTeacherTaskManagementScope(tenantId: string, teacherUserId: string) {
  const now = new Date();
  const assignments = await TeacherClassAssignment.find({
    tenant_id: tenantId,
    teacher_user_id: teacherUserId,
    is_active: true,
    valid_from: { $lte: now },
    $or: [{ valid_until: null }, { valid_until: { $gt: now } }],
  }).populate({ path: 'classroom_id', match: { tenant_id: tenantId }, select: 'nama' }).lean();

  return assignments.flatMap((assignment: any) => assignment.classroom_id
    ? [{ classId: assignment.classroom_id._id.toString(), className: assignment.classroom_id.nama as string, subject: String(assignment.mata_pelajaran || '').trim() }]
    : []);
}

export function teacherCanManageTask(
  scope: Array<{ classId: string; className: string; subject: string }>,
  task: { kelas?: string | string[]; classroom_ids?: unknown[]; mata_pelajaran?: string },
) {
  const taskClasses = getTaskClassNames(task.kelas);
  const taskClassIds = (task.classroom_ids || []).map((id) => id?.toString());
  const taskSubject = String(task.mata_pelajaran || '').trim().toLocaleLowerCase('id-ID');
  const classTargets = taskClassIds.length ? taskClassIds : taskClasses;
  return classTargets.length > 0 && classTargets.every((classTarget) => scope.some((assignment) => {
    const matchesClass = taskClassIds.length
      ? assignment.classId === classTarget
      : assignment.className === classTarget;
    return matchesClass && (!taskSubject || assignment.subject.toLocaleLowerCase('id-ID') === taskSubject);
  }));
}

export function teacherCanCreateTask(
  scope: Array<{ classId: string; className: string; subject: string }>,
  classNames: string[],
  subject: string,
) {
  const normalizedSubject = subject.trim().toLocaleLowerCase('id-ID');
  return Boolean(normalizedSubject) && classNames.length > 0 && classNames.every((className) =>
    scope.some((assignment) => assignment.className === className && assignment.subject.toLocaleLowerCase('id-ID') === normalizedSubject),
  );
}
