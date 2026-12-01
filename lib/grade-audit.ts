import { GradeAudit } from '@/models';

type GradeAuditSource = 'server_action' | 'api' | 'offline_import';

export async function recordGradeAudit(input: {
  tenantId: string;
  actorUserId: string;
  actorRole: 'admin' | 'guru';
  taskId: string;
  memberId: string;
  before: number | null;
  after: number | null;
  source: GradeAuditSource;
}) {
  await GradeAudit.create({
    tenant_id: input.tenantId,
    actor_user_id: input.actorUserId,
    actor_role: input.actorRole,
    tugas_id: input.taskId,
    member_id: input.memberId,
    nilai_sebelum: input.before,
    nilai_sesudah: input.after,
    sumber: input.source,
    waktu: new Date(),
  });
}
