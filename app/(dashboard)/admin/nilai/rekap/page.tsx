import { auth } from '@/lib/auth';
import { connectDB } from '@/lib/db';
import { Member, Tugas, Nilai } from '@/models';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import AnimatedNumber from '@/components/ui/AnimatedNumber';
import { MascotEmptyState } from '@/components/ui/Mascot';
import { requireTenantContext } from '@/lib/tenant-context';

export default async function RekapNilaiPage({ 
  searchParams 
}: { 
  searchParams: Promise<{ kelas?: string }> 
}) {
  const session = await auth();
  if (session?.user?.role !== 'admin') redirect('/login');

  await connectDB();
  const tenant = await requireTenantContext();
  const params = await searchParams;
  const selectedKelas = params.kelas || '';

  // 1. Ambil List Kelas
  const distinctClasses = await Member.distinct('kelas', { tenant_id: tenant.tenantId });
  const sortedClasses = distinctClasses.sort();

  // 2. Logic Data Table
  let students: any[] = [];
  let tasks: any[] = [];
  let gradeMap: Record<string, number> = {}; // Key: "studentID_taskID" -> Value: Nilai

  if (selectedKelas) {
    // A. Ambil Siswa
    students = await Member.find({ tenant_id: tenant.tenantId, kelas: selectedKelas }).sort({ nama_lengkap: 1 }).lean();

    // B. Ambil Tugas Kelas Ini
    tasks = await Tugas.find({
        tenant_id: tenant.tenantId,
        $or: [
          { kelas: selectedKelas },
          { kelas: { $in: [selectedKelas] } }
        ]
    }).sort({ createdAt: 1 }).lean();

    // C. Ambil Semua Nilai Siswa Tersebut
    const studentIds = students.map((s: any) => s._id);
    const grades = await Nilai.find({ tenant_id: tenant.tenantId, member_id: { $in: studentIds } }).lean();

    // D. Mapping Nilai biar gampang akses di Table
    grades.forEach((g: any) => {
      const key = `${g.member_id.toString()}_${g.tugas_id.toString()}`;
      gradeMap[key] = g.nilai;
    });
  }

  // URL Download
  const downloadUrl = `/api/nilai/download?kelas=${selectedKelas}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
           <div className="flex items-center gap-2 mb-1">
            <Link href="/admin/tugas" className="text-foreground/40 hover:text-foreground transition text-sm">← Daftar Tugas</Link>
            <span className="text-foreground/20">/</span>
          </div>
          <h1 className="text-2xl font-bold text-foreground">Rekapitulasi Nilai</h1>
          <p className="text-foreground/60">Laporan nilai siswa per mata pelajaran/tugas</p>
        </div>
      </div>

      {/* Filter Area */}
      <div className="bg-surface p-4 rounded-xl shadow-sm border border-border-custom">
        <form className="flex flex-col md:flex-row gap-4 items-end">
          
          <div className="w-full md:w-auto">
            <label className="block text-xs font-bold text-foreground/60 mb-1">Pilih Kelas</label>
            <select 
              name="kelas" 
              defaultValue={selectedKelas} 
              className="w-full md:w-60 border border-border-custom p-2 rounded text-sm bg-surface text-foreground outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">-- Pilih Kelas --</option>
              {sortedClasses.map((cls: string) => (
                <option key={cls} value={cls}>{cls}</option>
              ))}
            </select>
          </div>

          <button type="submit" className="bg-blue-600 text-white px-6 py-2 rounded text-sm font-bold hover:bg-blue-700 h-[38px] transition-colors">
            Tampilkan Data
          </button>

          {/* Tombol Download */}
          {selectedKelas && students.length > 0 && (
            <a 
              href={downloadUrl}
              target="_blank"
              className="bg-green-600 text-white px-6 py-2 rounded text-sm font-bold hover:bg-green-700 h-[38px] flex items-center gap-2 transition-colors"
            >
              <span>📥</span> Download Excel
            </a>
          )}
        </form>
      </div>

      {/* Tabel Preview */}
      <div className="bg-surface rounded-xl shadow border border-border-custom overflow-hidden overflow-x-auto">
        {!selectedKelas ? (
            <div className="p-10 text-center text-foreground/40">Silakan pilih kelas terlebih dahulu.</div>
        ) : students.length === 0 ? (
            <MascotEmptyState title="Tidak ada siswa di kelas ini." className="rounded-xl border border-dashed border-border-custom bg-surface" />
        ) : (
            <table className="w-full text-sm text-left whitespace-nowrap">
                <thead className="bg-foreground/5 text-foreground/70 uppercase font-bold border-b border-border-custom">
                    <tr>
                        <th className="px-6 py-3 border-r border-border-custom">NIS</th>
                        <th className="px-6 py-3 border-r border-border-custom min-w-[200px]">Nama Siswa</th>
                        {/* Header Judul Tugas */}
                        {tasks.map((t: any) => (
                            <th key={t._id} className="px-4 py-3 text-center border-r border-border-custom min-w-[100px]">
                                <div className="truncate max-w-[150px]" title={t.judul}>{t.judul}</div>
                            </th>
                        ))}
                        <th className="px-6 py-3 text-center bg-foreground/10">Rata-rata</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-border-custom">
                    {students.map((student: any) => {
                        let total = 0;
                        
                        return (
                            <tr key={student._id} className="hover:bg-foreground/5 transition-colors">
                                <td className="px-6 py-4 border-r border-border-custom font-mono text-foreground/40">{student.nis}</td>
                                <td className="px-6 py-4 border-r border-border-custom font-medium text-foreground">{student.nama_lengkap}</td>
                                
                                {/* Loop Kolom Nilai */}
                                {tasks.map((t: any) => {
                                    const key = `${student._id.toString()}_${t._id.toString()}`;
                                    const nilai = gradeMap[key];
                                    if(nilai !== undefined) total += nilai;

                                    return (
                                        <td key={t._id} className="px-4 py-4 text-center border-r border-border-custom">
                                            {nilai !== undefined ? (
                                                <AnimatedNumber 
                                                    value={nilai} 
                                                    className={`font-bold ${nilai < 75 ? 'text-red-500' : 'text-green-500'}`} 
                                                />
                                            ) : (
                                                <span className="text-foreground/20">-</span>
                                            )}
                                        </td>
                                    )
                                })}

                                {/* Kolom Rata-rata */}
                                <td className="px-6 py-4 text-center font-bold bg-foreground/5">
                                    <AnimatedNumber 
                                        value={tasks.length > 0 ? (total / tasks.length) : 0} 
                                        decimals={1}
                                    />
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        )}
      </div>
    </div>
  );
}
