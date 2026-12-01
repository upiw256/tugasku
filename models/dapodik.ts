import { Schema, model, models } from 'mongoose';

const DapodikRecordSchema = new Schema(
  {
    endpoint_key: { type: String, required: true },
    scope_value: { type: String, default: '' },
    external_id: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    synced_at: { type: Date, default: Date.now },
  },
  { collection: 'dapodik_records', timestamps: false }
);

DapodikRecordSchema.index(
  { endpoint_key: 1, scope_value: 1, external_id: 1 },
  { unique: true }
);

const DapodikSyncLogSchema = new Schema(
  {
    endpoint_key: { type: String, required: true },
    endpoint_label: { type: String, required: true },
    scope_value: { type: String, default: '' },
    status: { type: String, enum: ['running', 'success', 'error'], required: true },
    phase: { type: String, default: '' },
    progress: { type: Number, default: 0 },
    imported: { type: Number, default: 0 },
    message: { type: String, default: '' },
    started_at: { type: Date, default: Date.now },
    finished_at: { type: Date, default: null },
  },
  { collection: 'dapodik_sync_logs', timestamps: false }
);

DapodikSyncLogSchema.index(
  { status: 1 },
  { unique: true, partialFilterExpression: { status: 'running' } }
);

export const DapodikRecord =
  models.DapodikRecord || model('DapodikRecord', DapodikRecordSchema);
export const DapodikSyncLog =
  models.DapodikSyncLog || model('DapodikSyncLog', DapodikSyncLogSchema);
