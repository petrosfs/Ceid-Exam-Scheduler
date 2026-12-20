// Validates exams restored from localStorage (older versions stored slightly different shapes).
import { CourseCategory, ExamWithSelection } from '../types';

export function restoreExams(raw: unknown, defaultReminders: number[]): ExamWithSelection[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e: any) => e && typeof e === 'object')
    .map((e: any) => {
      let cat = e.category || e.type;
      if (!Object.values(CourseCategory).includes(cat)) cat = CourseCategory.UNKNOWN;
      let reminders = e.reminders;
      if (!Array.isArray(reminders)) {
        reminders = typeof e.reminderMinutes === 'number' && e.reminderMinutes > 0 ? [e.reminderMinutes] : defaultReminders;
      }
      const aliases = Array.isArray(e.aliases) ? e.aliases.filter((a: unknown) => typeof a === 'string') : [];
      return {
        id: String(e.id || `restored-${Math.random()}`),
        name: String(e.name || ''),
        code: e.code ? String(e.code) : undefined,
        semester: String(e.semester || ''),
        room: String(e.room || ''),
        date: String(e.date || ''),
        time: String(e.time || ''),
        duration: Number(e.duration) || 120,
        category: cat,
        format: e.format ? String(e.format) : undefined,
        aliases: aliases.length ? aliases : undefined,
        fromAnnouncement: e.fromAnnouncement === true ? true : undefined,
        unnamed: e.unnamed === true ? true : undefined,
        selected: e.selected !== false,
        reminders,
      };
    });
}

import type { Announcements } from './announcements';

const stringRecord = (v: unknown): Record<string, string> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === 'string')) as Record<string, string>
    : {};

/** Saved announcements from localStorage, or empty ones when missing or malformed. */
export function restoreAnnouncements(raw: unknown): Announcements {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    items: Array.isArray(r.items) ? r.items.filter((x): x is string => typeof x === 'string') : [],
    rooms: stringRecord(r.rooms),
    aliases: stringRecord(r.aliases),
  };
}
