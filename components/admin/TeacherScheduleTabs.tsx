'use client';

import { useState } from 'react';

type ScheduleEntry = {
  day: string;
  time: string;
  className: string;
  subject: string;
};

const DAYS = ['SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT'];
const DAY_COLORS: Record<string, string> = {
  SENIN: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  SELASA: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200',
  RABU: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  KAMIS: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  JUMAT: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200',
};

export default function TeacherScheduleTabs({ schedule }: { schedule: ScheduleEntry[] }) {
  const [activeDay, setActiveDay] = useState(DAYS.find((day) => schedule.some((item) => item.day === day)) || DAYS[0]);
  const classes = Object.entries(schedule.filter((item) => item.day === activeDay).reduce<Record<string, ScheduleEntry[]>>((groups, item) => {
    (groups[item.className] ||= []).push(item);
    return groups;
  }, {})).sort(([classA], [classB]) => classA.localeCompare(classB, 'id', { numeric: true }));

  return (
    <div className="mt-4">
      <div role="tablist" aria-label="Pilih hari jadwal mengajar" className="flex gap-2 overflow-x-auto border-b border-border-custom pb-2">
        {DAYS.map((day) => (
          <button
            key={day}
            id={`schedule-tab-${day}`}
            type="button"
            role="tab"
            aria-selected={activeDay === day}
            aria-controls="schedule-day-panel"
            onClick={() => setActiveDay(day)}
            className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${activeDay === day ? DAY_COLORS[day] : 'text-foreground/60 hover:bg-foreground/5'}`}
          >
            {day}
          </button>
        ))}
      </div>
      <div id="schedule-day-panel" role="tabpanel" aria-labelledby={`schedule-tab-${activeDay}`} className="pt-4">
        {classes.length ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {classes.map(([className, entries]) => (
              <article key={className} className="rounded-lg border border-border-custom p-4">
                <h3 className="mb-3 font-bold text-foreground">Kelas {className}</h3>
                <ul className="space-y-2">
                  {entries.map((item, index) => (
                    <li key={`${item.time}-${index}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                      <span className="font-medium text-foreground">{item.subject}</span>
                      <span className="text-xs text-foreground/60">{item.time}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        ) : (
          <p className="rounded-lg bg-foreground/5 p-4 text-sm text-foreground/60">Tidak ada jadwal mengajar pada hari {activeDay.toLowerCase()}.</p>
        )}
      </div>
    </div>
  );
}
