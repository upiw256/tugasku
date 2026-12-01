import { Classroom } from '@/models';

export function normalizeClassroomKey(value: unknown) {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase('id-ID')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export async function findTenantClassroom(tenantId: string, className: unknown) {
  const key = normalizeClassroomKey(className);
  if (!key) return null;
  return Classroom.findOne({ tenant_id: tenantId, key }).select('_id nama key tingkat').lean();
}

export function extractClassroomNames(value: unknown): string[] {
  const values = Array.isArray(value) ? value.flat(Infinity) : [value];
  return values.flatMap((item) => typeof item === 'string'
    ? item.split(',').map((name) => name.trim()).filter(Boolean)
    : []);
}

export async function findTenantClassrooms(tenantId: string, value: unknown) {
  const names = [...new Set(extractClassroomNames(value))];
  const classrooms = await Promise.all(names.map((name) => findTenantClassroom(tenantId, name)));
  if (classrooms.some((classroom) => !classroom)) return null;
  return classrooms.filter((classroom): classroom is NonNullable<typeof classroom> => Boolean(classroom));
}
