import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseProgressExport, pendingCourses, matchCourses, progressKeys } from '../utils/progressImport';
import { isMyCourse } from '../utils/schedule';
import { parseSchedule, type PageData } from '../utils/scheduleParser';

// Synthetic file in the format of Progress → Ακαδημαϊκό Έργο → Export (tab-separated text, windows-1253).
const sample = () => {
  const b = fs.readFileSync(path.resolve(__dirname, 'fixtures/progress-sample.xls'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const feb2027 = parseSchedule(JSON.parse(fs.readFileSync(path.resolve(__dirname, 'fixtures/feb2027.pages.json'), 'utf8')) as PageData[]).exams;

describe('parseProgressExport', () => {
  it('reads code, title, year, period and pass state, skipping the student line', () => {
    const list = parseProgressExport(sample());
    expect(list).toHaveLength(8);
    expect(list[0]).toEqual({ code: 'NY110', title: 'ΓΡΑΜΜΙΚΗ ΑΛΓΕΒΡΑ', year: '2026-27', period: 'Χειμερινό Εξάμηνο', passed: false });
    expect(list.find(c => c.code === 'ΝΥ343')?.passed).toBe(true);
    expect(list.find(c => c.code === 'ΝΥ132')?.passed).toBe(false);
  });
  it('also reads a UTF-8 copy of the file', () => {
    const text = new TextDecoder('windows-1253').decode(sample());
    expect(parseProgressExport(new TextEncoder().encode(text).buffer)).toHaveLength(8);
  });
  it('returns nothing for a file without the Κωδικός column', () => {
    expect(parseProgressExport(new TextEncoder().encode('a\tb\nc\td').buffer)).toEqual([]);
  });
});

describe('pendingCourses', () => {
  it('keeps the latest academic year courses that are not passed', () => {
    expect(pendingCourses(parseProgressExport(sample())).map(c => c.code)).toEqual(['NY110', 'ΝΕ9ΔΕ', 'ΝΥ381', 'ΝΥ132', 'ΝΕ594']);
  });
});

describe('matchCourses', () => {
  const result = matchCourses(pendingCourses(parseProgressExport(sample())), feb2027);
  const codesOf = (progressCode: string) =>
    (result.matched.get(progressCode) ?? []).map(id => feb2027.find(e => e.id === id)!.code);

  it('matches a code written inside the course name', () => {
    expect(codesOf('NY110')).toEqual(['22Y102']);
  });
  it('matches by abbreviated title when the codes differ, using the announcement name', () => {
    expect(codesOf('ΝΕ9ΔΕ')).toEqual(['Ε9ΟΕ']);
  });
  it('matches every session of a course', () => {
    expect(codesOf('ΝΥ381')).toHaveLength(4);
  });
  it('matches a plain code', () => {
    expect(codesOf('ΝΥ132')).toEqual(['ΝΥ132']);
  });
  it('lists courses with no exam in the schedule', () => {
    expect(result.unmatched.map(c => c.code)).toEqual(['ΝΕ594']);
  });
});

describe('matchCourses with one-word titles', () => {
  const robotics = { id: 'r', name: 'Ρομποτική', semester: '', room: 'ΑΠ1', date: '2025-09-10', time: '08:00', duration: 180, category: 'Επιλογής' as any, fromAnnouncement: true };
  it('matches a one-word Progress title to an exam with exactly that name', () => {
    const r = matchCourses([{ code: 'ΝΣΜ04', title: 'ΡΟΜΠΟΤΙΚΗ', year: '2025-26', period: 'Εαρινό Εξάμηνο', passed: false }], [robotics]);
    expect(r.matched.get('ΝΣΜ04')).toEqual(['r']);
  });
  it('does not match a one-word title to a longer name', () => {
    const r = matchCourses([{ code: 'X1', title: 'ΣΥΣΤΗΜΑΤΑ', year: '2025-26', period: '', passed: false }], [{ ...robotics, name: 'Λειτουργικά Συστήματα' }]);
    expect(r.unmatched).toHaveLength(1);
  });
});

describe('progressKeys (the "From Progress" filter)', () => {
  const e = (id: string, code: string, name: string) => ({ id, code, name, semester: '', room: 'ΑΠ1', date: '2027-01-20', time: '08:00', duration: 180, category: 'Επιλογής' as any });
  it('finds the same courses in the current and in a newer schedule', () => {
    const exams = [e('1', '22Y102', 'Γραμμική Άλγεβρα'), e('2', '22Y301', 'Δίκτυα')];
    const keys = new Set(progressKeys(new Map([['ΝΥ110', ['1']]]), exams));
    expect(exams.filter(x => isMyCourse(x, keys)).map(x => x.id)).toEqual(['1']);
    expect(isMyCourse(e('9', '22Υ102', 'Γραμμική Άλγεβρα'), keys)).toBe(true);
  });
  it('tells apart two courses with the same name but different codes', () => {
    const exams = [e('1', 'ΝΥ381', 'Ψηφιακή Επεξεργασία Σημάτων'), e('2', '24Υ381', 'Ψηφιακή Επεξεργασία Σημάτων')];
    const keys = new Set(progressKeys(new Map([['ΝΥ381', ['1']]]), exams));
    expect(exams.filter(x => isMyCourse(x, keys)).map(x => x.id)).toEqual(['1']);
  });
  it('is empty when nothing matched', () => expect(progressKeys(new Map(), [])).toEqual([]));
});
