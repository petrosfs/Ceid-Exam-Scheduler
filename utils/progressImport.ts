// Reads the file that Progress gives with "Export" on the "Ακαδημαϊκό Έργο" page and finds the student's
// courses in the exam schedule. The file is read only in the browser; nothing from it is stored except
// which exams end up selected and which courses of the schedule matched (for the "From Progress" filter). Despite its .xls name it is tab-separated text in windows-1253.
import { Exam } from '../types';
import { codeTokens, courseKeys, normalizeCode } from './schedule';

export interface ProgressCourse { code: string; title: string; year: string; period: string; passed: boolean }

function decode(data: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1253').decode(data);
  }
}

/** Every course row of the export (the first line, with the student's personal details, is skipped). */
export function parseProgressExport(data: ArrayBuffer): ProgressCourse[] {
  const rows = decode(data).split(/\r?\n/).map(l => l.split('\t').map(c => c.trim()));
  const h = rows.findIndex(r => r.includes('Κωδικός'));
  if (h < 0) return [];
  const col = (name: string) => rows[h].indexOf(name);
  const [code, title, grade, year, period] = ['Κωδικός', 'Τίτλος', 'Βαθμός', 'Ακ. έτος', 'Περίοδος'].map(col);
  const cell = (r: string[], i: number) => (i >= 0 ? r[i] ?? '' : '');
  return rows.slice(h + 1)
    .filter(r => cell(r, code))
    .map(r => {
      const g = parseFloat(cell(r, grade).replace(',', '.'));
      return {
        code: cell(r, code).replace(/^CEID_/i, ''),
        title: cell(r, title),
        year: cell(r, year),
        period: cell(r, period),
        passed: Number.isFinite(g) && g >= 5,
      };
    });
}

/** Courses of the latest academic year in the file that are not passed yet: the ones the student will sit. */
export function pendingCourses(list: ProgressCourse[]): ProgressCourse[] {
  const latest = list.map(c => c.year).filter(Boolean).sort().pop();
  const seen = new Set<string>();
  return list.filter(c => {
    const key = normalizeCode(c.code);
    if (c.year !== latest || c.passed || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
const STOP = new Set(['ΣΤΗ', 'ΣΤΗΝ', 'ΣΤΟ', 'ΣΤΟΝ', 'ΣΤΑ', 'ΣΤΙΣ', 'ΣΤΟΥΣ', 'ΓΙΑ', 'ΚΑΙ', 'ΤΗΣ', 'ΤΟΥ', 'ΤΩΝ', 'ΜΕ', 'ΣΕ', 'ΤΟ', 'ΤΗ', 'ΤΗΝ', 'ΑΠΟ']);
const CODE_IN_TEXT = /[A-Za-zΑ-Ωα-ω]{0,4}\d{2,}[A-Za-zΑ-Ω0-9]*/gu;

/** Codes in the exam's code field plus codes written in its name, e.g. "Γραμμική Άλγεβρα (ΝΥ110 & Υ110)". */
const examCodes = (e: Exam) => new Set([...codeTokens(e), ...(e.name.match(CODE_IN_TEXT) ?? []).map(normalizeCode)]);

/**
 * True when every word of an abbreviated Progress title ("ΕΙΣ ΣΤΗ ΔΙΟΙΚ & ΟΡΓ ΕΠΙΧ") is the start of a word of the
 * exam's name or other names; "ΠΡΟΓΡ/ΤΙΣΜΟΥ" means a word that starts with ΠΡΟΓΡ and ends with ΤΙΣΜΟΥ.
 */
function titleMatches(title: string, exam: Exam): boolean {
  const words = fold(title).split(/[^\p{L}/]+/u).filter(w => w.replace('/', '').length >= 3 && !STOP.has(w));
  // A one-word title ("ΡΟΜΠΟΤΙΚΗ") only matches an exam with exactly that name.
  if (words.length === 1) return [exam.name, ...(exam.aliases ?? [])].some(n => fold(n).trim() === words[0]);
  if (words.length < 2) return false;
  const examWords = [exam.name, ...(exam.aliases ?? [])].flatMap(n => fold(n).split(/[^\p{L}]+/u)).filter(Boolean);
  return words.every(w => {
    const [head, tail] = w.split('/');
    return examWords.some(x => x.startsWith(head) && (!tail || x.endsWith(tail)));
  });
}

/** Finds the exams of each course: by code first, then by title. */
export function matchCourses(courses: ProgressCourse[], exams: Exam[]): { matched: Map<string, string[]>; unmatched: ProgressCourse[] } {
  const matched = new Map<string, string[]>();
  const unmatched: ProgressCourse[] = [];
  const codes = new Map(exams.map(e => [e.id, examCodes(e)]));
  for (const c of courses) {
    const key = normalizeCode(c.code);
    let ids = exams.filter(e => codes.get(e.id)!.has(key)).map(e => e.id);
    if (!ids.length) ids = exams.filter(e => titleMatches(c.title, e)).map(e => e.id);
    if (ids.length) matched.set(c.code, ids);
    else unmatched.push(c);
  }
  return { matched, unmatched };
}

/**
 * Course keys of the matched exams, saved for the "From Progress" filter; they also recognise the courses in a newer PDF.
 * The name counts only without a code: ΝΥ381 and 24Υ381 are different courses with the same name.
 */
export function progressKeys(matched: Map<string, string[]>, exams: Exam[]): string[] {
  const ids = new Set([...matched.values()].flat());
  return [...new Set(exams.filter(e => ids.has(e.id)).flatMap(e => {
    const keys = courseKeys(e);
    const codes = keys.filter(k => k.startsWith('code:'));
    return codes.length ? codes : keys;
  }))];
}
