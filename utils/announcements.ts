// Reads the "Ανακοινώσεις – Αρχείο Αλλαγών" page that opens every CEID exam PDF:
// the numbered announcements, the room abbreviations, full course names, and exams that appear only there.
import { CourseCategory, Exam } from '../types';
import type { PageData } from './scheduleParser';
import { normalizeCode } from './schedule';

export interface Announcements {
  items: string[];                 // numbered announcements, in order
  rooms: Record<string, string>;   // room abbreviation -> full name ("ΑΦΕ" -> "Αμφιθέατρο Φοιτητικής Εστίας")
  aliases: Record<string, string>; // normalized course code -> full course name
}

export interface PageLine { x: number; text: string }

export const emptyAnnouncements = (): Announcements => ({ items: [], rooms: {}, aliases: {} });

/** Rebuilds the page text line by line; pdf.js may split a word into touching pieces ("202" + "6."). */
export function pageLines(page: PageData | undefined): PageLine[] {
  if (!page) return [];
  const items = [...page.items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: (PageLine & { y: number; end: number })[] = [];
  for (const t of items) {
    const cur = lines[lines.length - 1];
    if (cur && Math.abs(cur.y - t.y) < 2) {
      cur.text += (t.x - cur.end < 1 ? '' : ' ') + t.str;
      cur.end = t.x + t.w;
    } else {
      lines.push({ x: t.x, y: t.y, text: t.str, end: t.x + t.w });
    }
  }
  return lines.map(({ x, text }) => ({ x, text: text.replace(/\s+/g, ' ').trim() }));
}

export const isAnnouncementsPage = (page: PageData | undefined): boolean =>
  pageLines(page).slice(0, 3).some(l => /^Ανακοινώσεις/u.test(l.text));

const DAY = '(?:Δευτέρα|Τρίτη|Τετάρτη|Πέμπτη|Παρασκευή|Σάββατο|Κυριακή)';
// "Το μάθημα ΝΣΜ04-Ρομποτική εξετάζεται την Τρίτη 27/01/2026, 08-11 στην αίθουσα ΑΠ1."
const COURSE_EXAM = new RegExp(
  `μάθημα\\s+([A-Za-zΑ-Ωα-ω0-9_]+)\\s*[-–]\\s*(.+?)\\s+εξετάζεται\\s+(?:την|το)\\s+${DAY}\\s+` +
  `(\\d{1,2})\\/(\\d{1,2})(?:\\/\\d{2,5})?,?\\s*(\\d{1,2})\\s*-\\s*(\\d{1,2})\\s+στην\\s+αίθουσα\\s+([^\\s.,]+)`, 'u');
// A row of the table of other departments' exams: "Ρομποτική Τετάρτη 10/9, 8-11 ΑΠ1, ΑΠ5, ΑΠ6"
const TABLE_ROW = new RegExp(`^(.+?)\\s+${DAY}\\s+(\\d{1,2})\\/(\\d{1,2}),?\\s*(\\d{1,2})\\s*-\\s*(\\d{1,2})\\s+(.+)$`, 'u');
// "Για το μάθημα Ε9ΟΕ «Εισαγωγή στην Οργάνωση ...»"
const ALIAS = /μάθημα\s+([A-Za-zΑ-Ωα-ω0-9_]+)\s+«([^»]+)»/gu;

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * @param yearFor the year an exam on the given month falls in; announcements are not trusted for the year
 *                (e.g. the January 2027 PDF says "14/01/2026").
 */
export function parseAnnouncements(page: PageData | undefined, yearFor: (month: number) => number):
  { announcements: Announcements; extraExams: Exam[] } {
  const announcements = emptyAnnouncements();
  const extraExams: Exam[] = [];
  if (!isAnnouncementsPage(page)) return { announcements, extraExams };

  const lines = pageLines(page);
  const roomsAt = lines.findIndex(l => /^Διευκρινήσεις/u.test(l.text));
  const body = roomsAt >= 0 ? lines.slice(0, roomsAt) : lines;

  const tableRows: string[] = [];
  let itemX = 0;
  for (const line of body) {
    const numbered = line.text.match(/^\d+\.\s+(.*)$/u);
    if (numbered) {
      announcements.items.push(numbered[1]);
      itemX = line.x;
    } else if (announcements.items.length) {
      const last = announcements.items.length - 1;
      if (line.x > itemX + 30) {
        tableRows.push(line.text);
        announcements.items[last] += '\n' + line.text;
      } else {
        announcements.items[last] += ' ' + line.text;
      }
    }
  }

  if (roomsAt >= 0) {
    for (const line of lines.slice(roomsAt + 1)) {
      const m = line.text.match(/^([^\s:]{1,8}):\s+(.+)$/u);
      if (m) announcements.rooms[m[1]] = m[2];
    }
  }

  const exam = (name: string, code: string | undefined, day: number, month: number, from: number, to: number, room: string): Exam => ({
    id: `ann-${extraExams.length}`,
    name: name.trim(),
    code,
    semester: '',
    room: room.trim(),
    date: `${yearFor(month)}-${pad(month)}-${pad(day)}`,
    time: `${pad(from)}:00`,
    duration: Math.max(60, (to - from) * 60),
    category: CourseCategory.EPILOGIS,
    fromAnnouncement: true,
  });

  for (const item of announcements.items) {
    const flat = item.replace(/\n/g, ' ');
    for (const m of flat.matchAll(ALIAS)) announcements.aliases[normalizeCode(m[1])] = m[2].trim();
    const c = flat.match(COURSE_EXAM);
    if (c) extraExams.push(exam(c[2], c[1], +c[3], +c[4], +c[5], +c[6], c[7]));
  }
  for (const row of tableRows) {
    const r = row.match(TABLE_ROW);
    if (r) extraExams.push(exam(r[1], undefined, +r[2], +r[3], +r[4], +r[5], r[6]));
  }
  return { announcements, extraExams };
}
