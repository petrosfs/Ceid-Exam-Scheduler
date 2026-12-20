export enum CourseCategory {
  NEO_PPS = 'Νέο ΠΠΣ',
  PPS = 'ΠΠΣ',
  EPI_DIPLOMATI = 'Επί Διπλώματι',
  EPILOGIS = 'Επιλογής',
  UNKNOWN = 'Άγνωστο'
}

export interface Exam {
  id: string;
  name: string;
  code?: string;
  semester: string;
  room: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  duration: number; // in minutes
  category: CourseCategory; // Was 'type'
  format?: string; // e.g., "Written", "Multiple Choice"
  aliases?: string[]; // other names of the course, e.g. the full title from the announcements page
  fromAnnouncement?: boolean;
  unnamed?: boolean; // a cell with a room and time but no course name in the PDF // taken from the announcements page, not the grid: the student should verify it
  rawDate?: string;
}

export interface ExamWithSelection extends Exam {
  selected: boolean;
  reminders: number[]; // Array of reminder minutes
}

export type UploadStatus = 'idle' | 'parsing' | 'confirming' | 'success' | 'error';

export interface ParseResult {
  exams: Exam[];
  totalFound: number;
}

export type Language = 'el' | 'en';

export type Theme = 'light' | 'dark';