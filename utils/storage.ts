// Small wrapper around localStorage: data stays on this device only; failures (private mode, full storage) are ignored.
export const KEYS = {
  exams: 'ceid_scheduler_last_exams',
  choices: 'ceid_scheduler_choices', // the last schedule with the student's choices; survives "New", unlike exams
  lastImport: 'ceid_scheduler_last_import',
  myCourses: 'ceid_scheduler_my_courses',
  progressCourses: 'ceid_scheduler_progress_courses',
  gcalLog: 'ceid_scheduler_gcal_log',
  announcements: 'ceid_scheduler_announcements',
  lastScheduleSha: 'ceid_scheduler_last_schedule_sha',
  language: 'ceid_scheduler_language',
  theme: 'theme',
} as const;

export function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    try { return JSON.parse(raw) as T; } catch { return raw as unknown as T; }
  } catch {
    return null;
  }
}

export function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

export function remove(key: string): void {
  try { localStorage.removeItem(key); } catch { /* storage unavailable */ }
}
