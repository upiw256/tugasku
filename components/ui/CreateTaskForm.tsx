'use client'

import { createTaskAction } from '@/actions/task-actions';
import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Mascot } from '@/components/ui/Mascot';

export default function CreateTaskForm({ availableClasses, redirectTo = '/admin/tugas' }: { availableClasses: string[]; redirectTo?: string }) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  
  // State data form
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  
  // State untuk kontrol dropdown
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Tutup dropdown jika klik di luar area
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [dropdownRef]);

  // Fungsi Toggle Kelas (Pilih/Hapus dari list)
  const toggleClass = (cls: string) => {
    if (selectedClasses.includes(cls)) {
      setSelectedClasses(selectedClasses.filter(c => c !== cls));
    } else {
      setSelectedClasses([...selectedClasses, cls]);
    }
  };

  // Fungsi Hapus Tag (tanda silang di badge)
  const removeTag = (cls: string, e: React.MouseEvent) => {
    e.stopPropagation(); // Agar dropdown tidak terbuka saat klik silang
    setSelectedClasses(selectedClasses.filter(c => c !== cls));
  };

  const handleSubmit = async (formData: FormData) => {
    setIsLoading(true);
    setError('');

    if (selectedClasses.length === 0) {
      setError('Harap pilih minimal satu kelas!');
      setIsLoading(false);
      return;
    }

    const res = await createTaskAction(formData);

    if (res.success) {
      router.push(redirectTo);
      router.refresh();
    } else {
      setError(res.message);
      setIsLoading(false);
    }
  };

  return (
    <form action={handleSubmit} className="space-y-5">
      
      {/* Judul */}
      <div>
        <label className="block text-sm font-bold text-foreground mb-1">Judul Tugas <span className="text-danger-500">*</span></label>
        <input 
          name="judul" 
          type="text" 
          required 
          placeholder="Contoh: Latihan Matematika"
          className="w-full px-4 py-2 border border-border-custom bg-surface rounded-lg focus:ring-2 focus:ring-primary-500 outline-none text-foreground placeholder:text-foreground/30"
        />
      </div>

      <div>
        <label className="mb-1 block text-sm font-bold text-foreground">Mata Pelajaran</label>
        <input
          name="mata_pelajaran"
          type="text"
          placeholder="Kosongkan untuk tugas umum"
          className="w-full rounded-lg border border-border-custom bg-surface px-4 py-2 text-foreground outline-none placeholder:text-foreground/30 focus:ring-2 focus:ring-primary-500"
        />
      </div>

      {/* Deskripsi */}
      <div>
        <label className="block text-sm font-bold text-foreground mb-1">Deskripsi</label>
        <textarea 
          name="deskripsi" 
          rows={4}
          placeholder="Detail tugas..."
          className="w-full px-4 py-2 border border-border-custom bg-surface rounded-lg focus:ring-2 focus:ring-primary-500 outline-none resize-none text-foreground placeholder:text-foreground/30"
        ></textarea>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Deadline */}
        <div>
          <label className="block text-sm font-bold text-foreground mb-1">Deadline <span className="text-danger-500">*</span></label>
          <input 
            name="deadline" 
            type="date" 
            required 
            className="w-full px-4 py-2 border border-border-custom bg-surface rounded-lg focus:ring-2 focus:ring-primary-500 outline-none text-foreground"
          />
        </div>

        {/* CUSTOM MULTI-SELECT DROPDOWN */}
        <div ref={dropdownRef} className="relative">
          <label className="block text-sm font-bold text-foreground mb-1">Pilih Kelas <span className="text-danger-500">*</span></label>
          
          {/* Input Hidden untuk kirim data ke Server */}
          <input type="hidden" name="kelas" value={selectedClasses.join(', ')} />

          {/* Trigger Area (Kotak Input Palsu) */}
          <div 
            onClick={() => setIsOpen(!isOpen)}
            className={`w-full min-h-[42px] px-3 py-2 border rounded-lg cursor-pointer flex flex-wrap gap-2 items-center transition
              ${isOpen ? 'border-primary-500 ring-2 ring-primary-500/20' : 'border-border-custom hover:border-foreground/20'}
              bg-surface
            `}
          >
            {selectedClasses.length === 0 && (
              <span className="text-foreground/30 text-sm">-- Klik untuk pilih kelas --</span>
            )}

            {/* Tampilkan Tag Kelas yang Dipilih */}
            {selectedClasses.map((cls) => (
              <span key={cls} className="bg-primary-500/10 text-primary-500 text-xs font-bold px-2 py-1 rounded-md flex items-center gap-1 border border-primary-500/20">
                {cls}
                <button 
                  type="button"
                  onClick={(e) => removeTag(cls, e)}
                   className="hover:text-primary-400 hover:bg-primary-500/10 rounded-full w-4 h-4 flex items-center justify-center font-bold"
                >
                  &times;
                </button>
              </span>
            ))}
            
            {/* Panah Kecil di Kanan */}
            <div className="ml-auto text-foreground/40">
              <svg className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path></svg>
            </div>
          </div>

          {/* Dropdown Menu (Muncul saat isOpen = true) */}
          {isOpen && (
            <div className="absolute z-10 w-full mt-1 bg-surface border border-border-custom rounded-lg shadow-2xl max-h-60 overflow-y-auto">
              {availableClasses.length === 0 ? (
                <div className="flex items-center justify-center gap-2 p-3 text-sm text-foreground/50 text-center"><Mascot mood="empty" className="h-9 w-9" />Data kelas kosong.</div>
              ) : (
                availableClasses.map((cls) => {
                  const isSelected = selectedClasses.includes(cls);
                  return (
                    <div 
                      key={cls}
                      onClick={() => toggleClass(cls)}
                      className={`px-4 py-2 text-sm cursor-pointer flex justify-between items-center transition
                        ${isSelected ? 'bg-primary-500/10 text-primary-500 font-bold' : 'text-foreground/70 hover:bg-foreground/5'}
                      `}
                    >
                      <span>{cls}</span>
                      {isSelected && <span className="text-primary-500 font-bold">✓</span>}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
      <div className="mb-4">
        <label className="block text-sm font-bold text-foreground mb-2">Metode Pengumpulan</label>
        <div className="flex gap-4">
          <label className="flex items-center gap-2 cursor-pointer border border-border-custom p-3 rounded-lg bg-surface has-[:checked]:bg-primary-500/10 has-[:checked]:border-primary-500 transition-all group">
            <input type="radio" name="tipe_pengumpulan" value="online" defaultChecked className="w-4 h-4 text-primary-600 focus:ring-primary-500" />
            <div>
              <span className="block text-sm font-bold text-foreground group-has-[:checked]:text-primary-500">☁️ Upload File</span>
              <span className="block text-xs text-foreground/40">Siswa wajib upload bukti (Foto/PDF)</span>
            </div>
          </label>
          
          <label className="flex items-center gap-2 cursor-pointer border border-border-custom p-3 rounded-lg bg-surface has-[:checked]:bg-primary-500/10 has-[:checked]:border-primary-500 transition-all group">
            <input type="radio" name="tipe_pengumpulan" value="offline" className="w-4 h-4 text-primary-600 focus:ring-primary-500" />
            <div>
              <span className="block text-sm font-bold text-foreground group-has-[:checked]:text-primary-500">🏫 Offline / Langsung</span>
              <span className="block text-xs text-foreground/40">Dikumpulkan fisik di kelas</span>
            </div>
          </label>
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div className="p-3 bg-danger-500/10 text-danger-600 text-sm rounded-lg font-bold border border-danger-500/20 text-center animate-pulse">
          {error}
        </div>
      )}

      {/* Submit Button */}
      <div className="pt-4">
        <button 
          type="submit" 
          disabled={isLoading}
          className={`w-full py-3 rounded-lg text-white font-bold transition shadow-md
            ${isLoading ? 'bg-gray-400 cursor-not-allowed' : 'bg-primary-600 hover:bg-primary-700 hover:shadow-lg'}
          `}
        >
          {isLoading ? 'Menyimpan...' : 'Simpan Tugas'}
        </button>
      </div>

    </form>
  );
}
