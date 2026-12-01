import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Materi, User, Member } from '@/models';
import { redisConnection } from '@/lib/redis';
import { pusherServer } from '@/lib/pusher';
import { requireTenantContext } from '@/lib/tenant-context';

// TTL presence: 35 detik (sedikit lebih dari interval heartbeat 28 detik)
const PRESENCE_TTL_SEC = 350; // key Redis bertahan 350 detik

// GET /api/presence?room=materi-abc123
// → Ambil daftar user yang sedang online di room tertentu
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const tenant = await requireTenantContext();
  const { searchParams } = new URL(request.url);
  const room = searchParams.get('room');

  if (!room) {
    return NextResponse.json({ error: 'room diperlukan' }, { status: 400 });
  }
  const roomMatch = room.match(/^materi-([a-f\d]{24})$/i);
  if (!roomMatch) return NextResponse.json({ error: 'Room tidak valid' }, { status: 400 });

  try {
    await connectDB();
    const materi = await Materi.findOne({ _id: roomMatch[1], tenant_id: tenant.tenantId }).select('kelas').lean();
    if (!materi) return NextResponse.json({ error: 'Materi tidak ditemukan' }, { status: 404 });
    if (tenant.role === 'siswa') {
      const student = tenant.memberId
        ? await Member.findOne({ _id: tenant.memberId, tenant_id: tenant.tenantId }).select('kelas').lean()
        : null;
      const classes = Array.isArray(materi.kelas) ? materi.kelas : [materi.kelas];
      if (!student || !classes.includes(student.kelas)) return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
    }
    // Cleanup expired dulu
    const scopedRoom = `${tenant.tenantId}:${room}`;
    const key = `presence:${scopedRoom}`;
    const expireKey = `presence-expire:${scopedRoom}`;
    await cleanupExpiredMembers(key, expireKey);

    const members = await redisConnection.hgetall(key);
    const users = Object.values(members || {})
      .map((v) => { try { return JSON.parse(v); } catch { return null; } })
      .filter(Boolean);

    return NextResponse.json({ users });
  } catch (err: any) {
    console.error('[presence GET error]', err.message);
    return NextResponse.json({ users: [] });
  }
}

// POST /api/presence
// Body: { room, action: 'join' | 'leave' | 'heartbeat' }
export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { room, action } = body;

    if (!room || !action) {
      return NextResponse.json({ error: 'room dan action diperlukan' }, { status: 400 });
    }
    if (!['join', 'leave', 'heartbeat'].includes(action)) {
      return NextResponse.json({ error: 'Action tidak valid' }, { status: 400 });
    }
    const roomMatch = String(room).match(/^materi-([a-f\d]{24})$/i);
    if (!roomMatch) return NextResponse.json({ error: 'Room tidak valid' }, { status: 400 });
    const tenant = await requireTenantContext();
    await connectDB();
    const materi = await Materi.findOne({ _id: roomMatch[1], tenant_id: tenant.tenantId }).select('kelas').lean();
    if (!materi) return NextResponse.json({ error: 'Materi tidak ditemukan' }, { status: 404 });

    // Gunakan email/id sebagai userId (selalu ada, unik)
    const userId = tenant.userId;
    let userName = session.user.name;
    const userRole = tenant.role;
    const dbUser = await User.findOne({ _id: tenant.userId, tenant_id: tenant.tenantId });
    if (!dbUser) return NextResponse.json({ error: 'Akun tidak ditemukan' }, { status: 403 });

    if (userRole === 'siswa') {
      const student = tenant.memberId
        ? await Member.findOne({ _id: tenant.memberId, tenant_id: tenant.tenantId }).lean()
        : null;
      const classes = Array.isArray(materi.kelas) ? materi.kelas : [materi.kelas];
      if (!student || !classes.includes(student.kelas)) return NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
      userName = student.nama_lengkap;
    } else if (!userName || userName === 'admin' || userName === 'guru' || userName === session.user.email) {
      userName = userRole === 'admin' ? 'Admin' : 'Guru';
    }

    if (!userName) {
      userName = userRole === 'admin' ? 'Admin' : (session.user.email || 'Pengguna');
    }

    console.log(`[presence] action=${action} user=${userName} role=${userRole} room=${room}`);

    const scopedRoom = `${tenant.tenantId}:${room}`;
    const key = `presence:${scopedRoom}`;
    const expireKey = `presence-expire:${scopedRoom}`;
    const pusherChannel = `room-${room}`;

    if (action === 'join' || action === 'heartbeat') {
      const userData = JSON.stringify({
        id: userId,
        nama: userName,
        role: userRole,
        joinedAt: Date.now(),
      });

      // Simpan di Redis hash
      await redisConnection.hset(key, userId, userData);
      await redisConnection.expire(key, PRESENCE_TTL_SEC);

      // Update sorted set untuk tracking TTL per-user
      const expireAt = Date.now() + 35_000; // 35 detik dari sekarang
      await redisConnection.zadd(expireKey, expireAt, userId);
      await redisConnection.expire(expireKey, PRESENCE_TTL_SEC);

      // Cleanup expired, ambil list terbaru, broadcast
      await cleanupExpiredMembers(key, expireKey);
      const members = await redisConnection.hgetall(key);
      const users = Object.values(members || {})
        .map((v) => { try { return JSON.parse(v); } catch { return null; } })
        .filter(Boolean);

      await pusherServer.trigger(pusherChannel, 'presence-update', { users });

    } else if (action === 'leave') {
      await redisConnection.hdel(key, userId);
      await redisConnection.zrem(expireKey, userId);

      const members = await redisConnection.hgetall(key);
      const users = Object.values(members || {})
        .map((v) => { try { return JSON.parse(v); } catch { return null; } })
        .filter(Boolean);

      await pusherServer.trigger(pusherChannel, 'presence-update', { users });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[presence POST error]', err.message);
    return NextResponse.json({ error: 'Internal error' }, { status: 500 });
  }
}

// Helper: hapus member yang TTL-nya sudah lewat
async function cleanupExpiredMembers(key: string, expireKey: string) {
  try {
    const now = Date.now();
    const expired = await redisConnection.zrangebyscore(expireKey, '-inf', now);
    if (expired.length > 0) {
      await redisConnection.hdel(key, ...expired);
      await redisConnection.zremrangebyscore(expireKey, '-inf', now);
    }
  } catch {
    // Abaikan jika redis kosong
  }
}
