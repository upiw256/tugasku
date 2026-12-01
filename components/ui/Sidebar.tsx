'use client'

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { signOut } from "next-auth/react";
import { JSX, useState } from "react";
import { clearAppCache } from "@/actions/cache-actions"
import { ThemeToggle } from "./ThemeToggle";

// Definisikan tipe untuk menu agar lebih rapi saat dikelompokkan
type MenuItem = {
  role: string;
  label: string;
  href: string;
  icon: JSX.Element;
};

export default function Sidebar({ user }: { user: { name?: string; role: string; isKetua?: boolean } }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOpen, setIsOpen] = useState(false); // Untuk mobile toggle
  const [isCollapsed, setIsCollapsed] = useState(false); // State baru untuk desktop collapse

  // --- DATA MENU ASLI ANDA (Tidak Diubah) ---
  const allMenus: MenuItem[] = [
    {
      role: 'admin',
      label: 'Dashboard',
      href: '/admin',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Data Siswa',
      href: '/admin/siswa',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Akun Guru & Kelas Ajar',
      href: '/admin/guru',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2m16 0v-2a4 4 0 00-3-3.87M12 7a4 4 0 11-8 0 4 4 0 018 0zm8 4a4 4 0 10-3-6.87"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Data kelompok',
      href: '/admin/tugas-kelompok',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Kelola Tugas',
      href: '/admin/tugas',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"></path></svg>)
    },
    {
        role: 'admin',
        label: 'Absensi',
        href: '/admin/absensi',
        icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Jadwal Pelajaran',
      href: '/admin/jadwal',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Materi Belajar',
      href: '/admin/materi',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Kelola Kuis PG',
      href: '/admin/kuis',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Leaderboard',
      href: '/admin/leaderboard',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Rekap Nilai',
      href: '/admin/nilai/rekap',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17v-2a4 4 0 014-4h4m10 10l-4-4m0 0l-4 4m4-4v12"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Rekap Absensi',
      href: '/admin/absensi/rekap',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"></path></svg>)
    },
    {
      role: 'admin',
      label: 'REST API Keys',
      href: '/admin/api-keys',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Sinkronisasi Dapodik',
      href: '/admin/sinkronisasi',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 7h11m0 0-3-3m3 3-3 3M20 17H9m0 0 3 3m-3-3 3-3"></path></svg>)
    },
    {
      role: 'guru',
      label: 'Dashboard',
      href: '/guru',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2-2v-2z"></path></svg>),
    },
    {
      role: 'guru',
      label: 'Siswa yang Diajar',
      href: '/guru?view=siswa',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a4 4 0 00-5-3.87M9 20H2v-2a4 4 0 017.75-1.3M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a3 3 0 10-2-5.2M3 10a3 3 0 112-5.2"></path></svg>),
    },
    {
      role: 'guru',
      label: 'Data kelompok',
      href: '/guru?view=kelompok',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"></path></svg>),
    },
    {
      role: 'guru',
      label: 'Kelola Tugas',
      href: '/guru?view=tugas',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"></path></svg>),
    },
    {
      role: 'siswa',
      label: 'Dashboard',
      href: '/siswa',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"></path></svg>)
    },
    {
      role: 'siswa',
      label: 'Jadwal Pelajaran',
      href: '/siswa/jadwal',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>)
    },
    {
      role: 'siswa',
      label: 'Materi Belajar',
      href: '/siswa/materi',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"></path></svg>)
    },
    {
      role: 'siswa',
      label: 'Kuis & Latihan',
      href: '/siswa/kuis',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>)
    },
    {
      role: 'siswa',
      label: 'Rekap Nilai',
      href: '/siswa/nilai',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path></svg>)
    },
    {
      role: 'siswa',
      label: 'Tugas Saya',
      href: '/siswa/tugas',
      icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
    },
    {
      role: 'siswa_ketua',
      label: 'Tugas Kelompok',
      href: '/siswa/tugas-kelompok',
      icon: <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
    },
    {
      role: 'siswa',
      label: 'Rank & Juara',
      href: '/siswa/leaderboard',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"></path></svg>)
    },
    {
      role: 'admin',
      label: 'Pengaturan',
      href: '/settings',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>)
    },
    {
      role: 'siswa',
      label: 'Pengaturan',
      href: '/settings',
      icon: (<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>)
    },
  ];
  const handleRefreshData = async () => {
    setIsRefreshing(true);
    try {
      const res = await clearAppCache(); // Memanggil revalidatePath('/', 'layout')
      if (res.success) {
        alert("Data aplikasi telah disegarkan!");
      }
    } finally {
      setIsRefreshing(false);
    }
  };
  // Filter menu berdasarkan role user (termasuk role khusus siswa_ketua)
  const filteredMenus = allMenus.filter(m => {
    if (m.role === user.role || (m.href === '/settings' && user.role === 'guru')) return true;
    // Tampilkan menu siswa_ketua hanya jika siswa DAN isKetua
    if (m.role === 'siswa_ketua' && user.role === 'siswa' && user.isKetua) return true;
    return false;
  }).filter((menu, index, menus) => menus.findIndex((candidate) => candidate.href === menu.href && candidate.label === menu.label) === index);

  // --- PENGELOMPOKAN MENU (Agar mirip desain referensi) ---
  // Kita pisahkan menu "Pengaturan" ke grup "Tools", sisanya "General"
  const menuGroups = [
    {
      title: "General",
      items: filteredMenus.filter(m => m.href !== '/settings')
    },
    {
      title: "Tools",
      items: filteredMenus.filter(m => m.href === '/settings')
    }
  ];
  const handleLogout = async () => {
    // 1. Hapus Session Storage & Local Storage
    // Ini penting agar data siswa sebelumnya tidak tersisa di perangkat sekolah
    window.localStorage.clear();
    window.sessionStorage.clear();

    // 2. Jalankan signOut dari NextAuth
    // Gunakan konfigurasi BASE_URL atau current origin agar redirect konsisten
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || window.location.origin;
    const callbackUrl = `${baseUrl}/login`;
    
    await signOut({ 
      redirect: true, 
      callbackUrl 
    });
  };

  // Fungsi helper untuk merender item menu agar tidak duplikasi kode
  const renderMenuItem = (menu: MenuItem) => {
    const menuView = new URLSearchParams(menu.href.split('?')[1] || '').get('view');
    const isActive = menuView
      ? pathname === '/guru' && searchParams.get('view') === menuView
      : menu.href === '/guru'
        ? pathname === '/guru' && !searchParams.has('view')
        : pathname === menu.href || pathname.startsWith(`${menu.href}/`);
    return (
      <Link
        key={menu.href}
        href={menu.href}
        onClick={() => setIsOpen(false)} // Tutup sidebar di mobile saat klik
        className={`group flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 mb-1
          ${isActive
            ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' // Style Aktif (Biru Terang)
            : 'text-slate-400 hover:bg-slate-800 hover:text-white'   // Style Tidak Aktif (Gelap)
          }
          ${isCollapsed ? 'justify-center px-2' : ''} // Pusatkan icon saat collapsed
        `}
        title={isCollapsed ? menu.label : ''} // Tooltip saat collapsed
      >
        <span className={`flex-shrink-0 ${isActive ? 'text-white' : 'text-slate-400 group-hover:text-white'}`}>
            {menu.icon}
        </span>
        
        {/* Label Menu - Disembunyikan saat collapsed */}
        {!isCollapsed && (
            <span className="truncate transition-opacity duration-300 opacity-100">
                {menu.label}
            </span>
        )}
        
        {/* Contoh Badge (Opsional - Bisa diaktifkan jika ada datanya) */}
        {/* {!isCollapsed && menu.label === 'Dashboard' && (
             <span className="ml-auto bg-blue-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">2</span>
        )} */}
      </Link>
    )
  };


  return (
    <>
      {/* --- MOBILE HEADER (Tema Adaptif) --- */}
      <div className="md:hidden fixed top-0 left-0 w-full bg-surface border-b border-border-custom z-30 px-4 py-3 flex justify-between items-center shadow-sm">
        <div className="flex items-center gap-2">
            <img src="/icon-192x192.png" alt="" className="w-7 h-7 rounded-md" />
            <span className="font-bold text-foreground text-lg">TugasKu</span>
        </div>
        <button onClick={() => setIsOpen(!isOpen)} className="p-2 text-foreground/70 hover:bg-foreground/5 rounded-md">
            {isOpen ? <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path></svg> : <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>}
        </button>
      </div>

      {/* --- SIDEBAR CONTAINER (Tema Gelap) --- */}
      <aside className={`
        fixed md:sticky md:top-0 inset-y-0 left-0 z-20 
        bg-slate-900 border-r border-slate-800
        transform transition-all duration-300 ease-in-out
        ${isOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0
        flex flex-col h-screen md:h-dvh min-h-0 shadow-xl
        ${isCollapsed ? 'w-20' : 'w-72'}
      `}>
        
        {/* 1. LOGO & COLLAPSE HEADER */}
        <div className={`h-16 flex items-center justify-between px-4 border-b border-slate-800 shrink-0 ${isCollapsed ? 'justify-center' : ''}`}>
          {!isCollapsed && (
            <div className="flex items-center gap-2 overflow-hidden">
                <img src="/icon-192x192.png" alt="" className="w-9 h-9 rounded-lg shadow-sm shadow-blue-500/20" />
                <span className="text-xl font-bold text-white tracking-tight truncate">TugasKu</span>
            </div>
          )}
          
          {/* Tombol Collapse/Expand (Hanya di Desktop) */}
          <button 
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="hidden md:flex p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            {isCollapsed ? (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 5l7 7-7 7M5 5l7 7-7 7"></path></svg> // Panah Kanan
            ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 19l-7-7 7-7m8 14l-7-7 7-7"></path></svg> // Panah Kiri
            )}
          </button>
        </div>

        {/* --- THEME TOGGLE (Di bawah Logo) --- */}
        <div className={`px-4 py-2 border-b border-slate-800 shrink-0 transition-all duration-300 ${isCollapsed ? 'opacity-0 h-0 overflow-hidden py-0 border-0' : 'opacity-100'}`}>
           <ThemeToggle />
        </div>

        {/* 2. USER PROFILE MINI (Gelap) */}
        <div className={`px-4 py-4 border-b border-slate-800 flex items-center gap-3 overflow-hidden ${isCollapsed ? 'justify-center' : ''}`}>
            <div className="w-10 h-10 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-blue-500 font-bold text-lg shrink-0">
                {user.name?.charAt(0).toUpperCase() || 'U'}
            </div>
            {!isCollapsed && (
                <div className="truncate transition-opacity duration-300">
                    <p className="text-sm font-bold text-white truncate">{user.name}</p>
                    <p className="text-xs text-slate-400 uppercase font-semibold mt-0.5">{user.role}</p>
                </div>
            )}
        </div>

        {/* 3. NAVIGATION LINKS (Scrollable) */}
        <nav className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-4 px-3 space-y-6 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent">
          {menuGroups.map((group, index) => (
            group.items.length > 0 && (
                <div key={index}>
                    {/* Judul Kategori (General/Tools) - Sembunyi saat collapsed */}
                    {!isCollapsed && (
                        <h3 className="px-3 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                            {group.title}
                        </h3>
                    )}
                    <div className="space-y-1">
                        {group.items.map(renderMenuItem)}
                    </div>
                </div>
            )
          ))}
        </nav>

        {/* 4. LOGOUT BUTTON (Gelap & Merah) */}
        <div className="p-4 border-t border-slate-800 shrink-0">
          <button 
            onClick={handleRefreshData}
            disabled={isRefreshing}
            className={`group flex items-center gap-3 px-3 py-2.5 w-full rounded-lg text-sm font-medium transition-all duration-200
                text-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-300
                ${isCollapsed ? 'justify-center' : ''}
                ${isRefreshing ? 'opacity-50' : ''}
            `}
            title={isCollapsed ? "Segarkan Data" : ""}
          >
            <svg 
              className={`w-5 h-5 flex-shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} 
              fill="none" stroke="currentColor" viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
            </svg>
            {!isCollapsed && <span className="truncate">{isRefreshing ? 'Menyegarkan...' : 'Segarkan Data'}</span>}
          </button>
          <button 
            onClick={handleLogout}
            className={`group flex items-center gap-3 px-3 py-2.5 w-full rounded-lg text-sm font-medium transition-all duration-200
                text-red-400 hover:bg-red-500/10 hover:text-red-300
                ${isCollapsed ? 'justify-center' : ''}
            `}
            title={isCollapsed ? "Keluar Aplikasi" : ""}
          >
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path></svg>
            {!isCollapsed && <span className="truncate">Keluar</span>}
          </button>
        </div>
      </aside>
      
      {/* Overlay Gelap untuk Mobile */}
      {isOpen && (
        <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-10 md:hidden transition-opacity"
            onClick={() => setIsOpen(false)}
        ></div>
      )}
    </>
  );
}
