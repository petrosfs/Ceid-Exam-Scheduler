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
        selected: e.selected !== false,
        reminders,
      };
    });
}
