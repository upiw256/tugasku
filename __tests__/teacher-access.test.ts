import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { Classroom, TeacherClassAssignment } from '@/models';
import { getTeacherClassroomIds, teacherCanAccessTaskClass } from '@/lib/teacher-access';

jest.mock('@/lib/db', () => ({ connectDB: jest.fn() }));

describe('Teacher class assignment authorization', () => {
  let mongoServer: MongoMemoryServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  afterEach(async () => {
    await TeacherClassAssignment.deleteMany({});
    await Classroom.deleteMany({});
  });

  it('returns only active, current assignments whose classroom belongs to the same tenant', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const otherTenantId = new mongoose.Types.ObjectId();
    const teacherId = new mongoose.Types.ObjectId();
    const otherTeacherId = new mongoose.Types.ObjectId();
    const classroom = await Classroom.create({ tenant_id: tenantId, nama: 'X 1', key: 'x1' });
    const otherTenantClass = await Classroom.create({ tenant_id: otherTenantId, nama: 'X 1', key: 'x1' });

    await TeacherClassAssignment.create([
      { tenant_id: tenantId, teacher_user_id: teacherId, classroom_id: classroom._id, is_active: true },
      { tenant_id: tenantId, teacher_user_id: teacherId, classroom_id: classroom._id, mata_pelajaran: 'Fisika', is_active: false },
      { tenant_id: tenantId, teacher_user_id: teacherId, classroom_id: classroom._id, mata_pelajaran: 'Kimia', valid_until: new Date(Date.now() - 1000) },
      { tenant_id: tenantId, teacher_user_id: otherTeacherId, classroom_id: classroom._id },
      { tenant_id: tenantId, teacher_user_id: teacherId, classroom_id: otherTenantClass._id },
    ]);

    const assigned = await getTeacherClassroomIds(tenantId.toString(), teacherId.toString());
    expect([...assigned]).toEqual([classroom._id.toString()]);
  });

  it('requires the student and task to belong to an assigned classroom', () => {
    const assigned = new Set(['class-a']);
    expect(teacherCanAccessTaskClass(
      assigned,
      { classroom_id: 'class-a', kelas: 'X 1' },
      { classroom_ids: ['class-a'], kelas: ['X 1', 'X 2'] },
    )).toBe(true);
    expect(teacherCanAccessTaskClass(
      assigned,
      { classroom_id: 'class-b', kelas: 'X 2' },
      { classroom_ids: ['class-b'], kelas: ['X 2'] },
    )).toBe(false);
    expect(teacherCanAccessTaskClass(
      assigned,
      { classroom_id: 'class-a', kelas: 'X 1' },
      { classroom_ids: ['class-b'], kelas: ['X 1'] },
    )).toBe(false);
  });
});
