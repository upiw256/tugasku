'use client'

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import GivePointButton from '@/components/admin/GivePointButton';
import DeleteStudentButton from '@/components/ui/DeleteStudentButton';
import ResetPasswordButton from '@/components/ui/ResetPasswordButton';
import { MascotEmptyState } from '@/components/ui/Mascot';
import { getStudentsPageAction } from '@/actions/admin-actions';

const PAGE_SIZE = 10;

interface Student {
  _id: string;
  nis: string;
  nama_lengkap: string;
  kelas: string;
  jenis_kelamin?: string;
  poin_keaktifan: number;
}

export default function SiswaTable({
  students: initialStudents,
  query,
  kelas,
  totalPages,
  hideEditDelete = false,
}: {
  students: Student[];
  query: string;
  kelas: string;
  totalPages: number;
  hideEditDelete?: boolean;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [students, setStudents] = useState(initialStudents);
  const [loadedPages, setLoadedPages] = useState(initialStudents.length ? 1 : 0);
  const [currentPage, setCurrentPage] = useState(initialStudents.length ? 1 : 0);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setStudents(initialStudents);
    setLoadedPages(initialStudents.length ? 1 : 0);
    setCurrentPage(initialStudents.length ? 1 : 0);
  }, [initialStudents, query, kelas]);

  const loadMore = useCallback(async () => {
    if (isLoading || loadedPages >= totalPages) return;
    setIsLoading(true);
    const nextPage = loadedPages + 1;
    try {
      const result = await getStudentsPageAction(query, kelas, nextPage);
      if (result.success && result.students.length) {
        setStudents((current) => [...current, ...result.students]);
        setLoadedPages(nextPage);
      }
    } finally {
      setIsLoading(false);
    }
  }, [isLoading, loadedPages, totalPages, query, kelas]);

  useEffect(() => {
    const markers = document.querySelectorAll<HTMLElement>('[data-student-page]');
    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .map((entry) => Number((entry.target as HTMLElement).dataset.studentPage));
      if (visible.length) setCurrentPage(Math.max(...visible));
    }, { rootMargin: '-20% 0px -70% 0px' });
    markers.forEach((marker) => observer.observe(marker));
    return () => observer.disconnect();
  }, [students.length]);

  useEffect(() => {
    const sentinel = document.getElementById('students-load-more');
    if (!sentinel || loadedPages >= totalPages) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) void loadMore();
    }, { rootMargin: '300px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, loadedPages, totalPages]);

  const toggleExpand = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
  };

  return (
    <div className="bg-surface rounded-xl shadow border border-border-custom max-h-[calc(100dvh-320px)] md:max-h-[calc(100dvh-230px)] overflow-auto">
      <table className="w-full text-sm text-left border-collapse">
        <thead className="sticky top-0 z-10 bg-surface text-foreground/70 uppercase font-bold border-b border-border-custom">
          <tr>
            <th className="px-6 py-4 hidden md:table-cell">NIS</th>
            <th className="px-6 py-4">Nama Siswa</th>
            <th className="px-6 py-4 hidden md:table-cell">L/P</th>
            <th className="px-6 py-4 hidden md:table-cell">Kelas</th>
            <th className="px-6 py-4 text-center hidden md:table-cell">Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border-custom">
          {students.map((s, index) => (
            <React.Fragment key={s._id}>
              {index % PAGE_SIZE === 0 && (
                <tr aria-hidden="true" className="h-px border-0">
                  <td colSpan={5} className="p-0 border-0"><span data-student-page={Math.floor(index / PAGE_SIZE) + 1} className="block h-px" /></td>
                </tr>
              )}
              {/* Main Row */}
              <tr 
                className={`transition-colors cursor-pointer md:cursor-default ${expandedId === s._id ? 'bg-blue-500/5' : 'hover:bg-foreground/5'}`}
                onClick={() => toggleExpand(s._id)}
              >
                <td className="px-6 py-4 font-mono text-foreground/40 hidden md:table-cell">
                  {s.nis}
                </td>
                <td className="px-6 py-4 font-medium text-foreground">
                  <div className="flex items-center justify-between">
                    <div className="flex flex-col">
                      <span className="text-sm md:text-base">{s.nama_lengkap}</span>
                      <span className="text-[10px] text-amber-500 font-bold flex items-center gap-0.5 mt-0.5">
                        ⭐ {s.poin_keaktifan || 0} Poin Aktif
                      </span>
                      {/* Mobile Only Info */}
                      <div className="flex gap-2 mt-1 md:hidden">
                         <span className="bg-blue-500/10 text-blue-500 text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider">
                            {s.kelas}
                         </span>
                         <span className={`${s.jenis_kelamin === 'P' ? 'bg-pink-500/10 text-pink-500' : s.jenis_kelamin === 'L' ? 'bg-blue-500/10 text-blue-500' : 'bg-gray-500/10 text-gray-500'} text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider`}>
                            {s.jenis_kelamin || '-'}
                         </span>
                         <span className="text-[10px] text-foreground/30 font-mono">
                            {s.nis}
                         </span>
                      </div>
                    </div>
                    {/* Mobile Expand Indicator */}
                    <div className="md:hidden text-foreground/20">
                        {expandedId === s._id ? (
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 15l7-7 7 7"></path></svg>
                        ) : (
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
                        )}
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4 hidden md:table-cell">
                  <span className={`text-xs px-2.5 py-1 rounded font-bold uppercase tracking-widest leading-none border ${s.jenis_kelamin === 'P' ? 'bg-pink-500/10 text-pink-500 border-pink-500/20' : s.jenis_kelamin === 'L' ? 'bg-blue-500/10 text-blue-500 border-blue-500/20' : 'bg-gray-500/10 text-gray-500 border-gray-500/20'}`}>
                    {s.jenis_kelamin || '-'}
                  </span>
                </td>
                <td className="px-6 py-4 hidden md:table-cell">
                  <span className="bg-blue-500/10 text-blue-500 text-xs px-2.5 py-1 rounded font-bold border border-blue-500/20 uppercase tracking-widest leading-none">
                    {s.kelas}
                  </span>
                </td>
                {/* Desktop Actions */}
                <td className="px-6 py-4 hidden md:table-cell">
                   <div className="flex justify-center gap-3 items-center">
                      <GivePointButton memberId={s._id} />
                      <div className="w-[1px] h-4 bg-border-custom mx-1"></div>
                      <Link 
                        href={`/admin/siswa/${s._id}/nilai`} 
                        className="bg-orange-500/10 text-orange-500 border border-orange-500/20 hover:bg-orange-500/20 text-[10px] px-2 py-1.5 rounded font-bold transition flex items-center gap-1 uppercase"
                      >
                        📊 Nilai
                      </Link>
                      {!hideEditDelete && <Link
                        href={`/admin/siswa/${s._id}`}
                        className="text-blue-500 hover:text-blue-400 font-bold text-xs uppercase"
                      >
                        Edit
                      </Link>}

                      {!hideEditDelete && <DeleteStudentButton
                        id={s._id}
                        nama={s.nama_lengkap}
                      />}

                      <ResetPasswordButton
                        memberId={s._id}
                        nama={s.nama_lengkap}
                      />
                   </div>
                </td>
              </tr>

              {/* Mobile Expanded Menu */}
              {expandedId === s._id && (
                <tr className="md:hidden bg-foreground/[0.02] animate-in fade-in slide-in-from-top-2 duration-200">
                  <td colSpan={2} className="px-6 py-6 border-b border-border-custom">
                     <div className="space-y-6">
                        {/* Poin Section */}
                        <div>
                           <p className="text-[10px] font-black uppercase text-foreground/30 mb-2 tracking-widest">Manajemen Poin</p>
                           <GivePointButton memberId={s._id} />
                        </div>

                        {/* Action Buttons Grid */}
                        <div className="grid grid-cols-2 gap-3">
                           <Link 
                              href={`/admin/siswa/${s._id}/nilai`} 
                              className="flex items-center justify-center gap-2 bg-orange-500/10 text-orange-500 border border-orange-500/20 p-3 rounded-xl font-bold text-xs"
                           >
                              📊 Lihat Nilai
                           </Link>
                           {!hideEditDelete && <Link
                              href={`/admin/siswa/${s._id}`}
                              className="flex items-center justify-center gap-2 bg-blue-500/10 text-blue-500 border border-blue-500/20 p-3 rounded-xl font-bold text-xs"
                           >
                              ✏️ Edit Profil
                           </Link>}
                           <div className="flex">
                              <ResetPasswordButton
                                 memberId={s._id}
                                 nama={s.nama_lengkap}
                                 className="w-full h-full flex items-center justify-center gap-2 bg-slate-500/10 text-slate-500 border border-slate-500/20 p-3 rounded-xl font-bold text-xs"
                              />
                           </div>
                           {!hideEditDelete && <div className="flex">
                              <DeleteStudentButton
                                 id={s._id}
                                 nama={s.nama_lengkap}
                                 className="w-full h-full flex items-center justify-center gap-2 bg-red-500/10 text-red-500 border border-red-500/20 p-3 rounded-xl font-bold text-xs"
                              />
                           </div>}
                        </div>
                     </div>
                  </td>
                </tr>
              )}
            </React.Fragment>
          ))}
          {students.length === 0 && (
            <tr>
              <td colSpan={5} className="px-2 py-1">
                <MascotEmptyState title="Tidak ada data siswa ditemukan." className="py-1" />
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 p-4 text-sm text-foreground/70" aria-live="polite">
          <span>Halaman {currentPage || 1} dari {totalPages}</span>
          {loadedPages < totalPages && <span id="students-load-more" className="text-foreground/40">{isLoading ? 'Memuat...' : ''}</span>}
        </div>
      )}
    </div>
  );
}

import React from 'react';
