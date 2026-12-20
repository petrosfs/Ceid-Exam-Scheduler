import { describe, expect, it } from 'vitest';
import { matchesSearch } from '../utils/schedule';
import { restoreExams } from '../utils/restore';
import { CourseCategory, Exam } from '../types';

const exam: Exam = {
  id: 'x', name: 'Εισ. στην Οικον. Επιστ. για Μηχ. & Επιστ.', code: 'Ε9ΟΕ', semester: 'Επιλογής Χειμερινό',
  room: 'ΠΑΜ17', date: '2027-01-21', time: '18:00', duration: 180, category: CourseCategory.EPILOGIS,
  aliases: ['Εισαγωγή στην Οργάνωση και Διοίκηση Επιχειρήσεων για Μηχανικούς και Επιστήμονες'],
};

describe('matchesSearch', () => {
  it('finds an exam by the full name from the announcements', () => {
    expect(matchesSearch(exam, 'Διοίκηση')).toBe(true);
  });
  it('ignores accents and case', () => {
    expect(matchesSearch(exam, 'ΔΙΟΙΚΗΣΗ επιχειρησεων')).toBe(true);
  });
  it('matches every word of the query, in any order', () => {
    expect(matchesSearch(exam, 'παμ17 διοικηση')).toBe(true);
    expect(matchesSearch(exam, 'διοικηση ΑΦΕ')).toBe(false);
  });
  it('matches everything for an empty query', () => {
    expect(matchesSearch(exam, '  ')).toBe(true);
  });
});

describe('restoreExams', () => {
  it('keeps aliases and the announcement flag', () => {
    const [e] = restoreExams([{ ...exam, fromAnnouncement: true, selected: true, reminders: [60] }], [60]);
    expect(e.aliases).toEqual(exam.aliases);
    expect(e.fromAnnouncement).toBe(true);
  });
  it('loads exams saved by older versions, without the new fields', () => {
    const [e] = restoreExams([{ id: 'a', name: 'Λογική Σχεδίαση Ι', type: 'ΠΠΣ', date: '2026-02-09', time: '09:00', reminderMinutes: 30 }], [60]);
    expect(e).toMatchObject({ name: 'Λογική Σχεδίαση Ι', category: CourseCategory.PPS, reminders: [30], selected: true });
    expect(e.aliases).toBeUndefined();
    expect(e.fromAnnouncement).toBeUndefined();
  });
  it('drops alias values that are not strings', () => {
    const [e] = restoreExams([{ id: 'a', name: 'X', aliases: ['ok', 3, null] }], [60]);
    expect(e.aliases).toEqual(['ok']);
  });
});

import { matchesSemester } from '../utils/schedule';

describe('matchesSemester', () => {
  it('keeps exams from the announcements, which have no semester, under any semester filter', () => {
    expect(matchesSemester({ ...exam, semester: '', fromAnnouncement: true }, '5ο Εξάμηνο (Νέο ΠΠΣ)')).toBe(true);
  });
  it('filters ordinary exams by their semester page', () => {
    expect(matchesSemester(exam, 'Επιλογής Χειμερινό')).toBe(true);
    expect(matchesSemester(exam, '5ο Εξάμηνο (Νέο ΠΠΣ)')).toBe(false);
    expect(matchesSemester(exam, '')).toBe(true);
  });
});
