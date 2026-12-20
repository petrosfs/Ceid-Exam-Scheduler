import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseSchedule, type PageData } from '../utils/scheduleParser';

const dir = path.resolve(__dirname, 'fixtures');
const pages = (name: string) => JSON.parse(fs.readFileSync(path.join(dir, `${name}.pages.json`), 'utf8')) as PageData[];
const parse = (name: string) => parseSchedule(pages(name));
const byCode = (name: string, code: string) => parse(name).exams.filter(e => e.code?.includes(code));

describe('announcements page', () => {
  it('lists the numbered announcements, joining wrapped lines', () => {
    const { items } = parse('feb2027').announcements;
    expect(items).toHaveLength(4);
    expect(items[0]).toBe('Όσα μαθήματα δεν αναγράφονται στο πρόγραμμα εξετάσεων θα γίνουν έπειτα από συνεννόηση με τον διδάσκοντα.');
    expect(items[1]).toContain('βάσει του επιθέτου τους.');
  });

  it('reads the room abbreviations', () => {
    expect(parse('feb2027').announcements.rooms).toEqual({
      'ΑΣ': 'Αίθουσα Συνελεύσεων στο Νέο Κτίριο του Τμήματος ΜΗΥΠ',
      'ΥΚ': 'Υπολογιστικό Κέντρο στο Νέο Κτίριο του Τμήματος ΜΗΥΠ',
      'ΑΦΕ': 'Αμφιθέατρο Φοιτητικής Εστίας',
    });
  });

  it('gives an exam the full course name an announcement uses for its code', () => {
    const [e] = byCode('feb2027', 'Ε9ΟΕ');
    expect(e.aliases).toEqual(['Εισαγωγή στην Οργάνωση και Διοίκηση Επιχειρήσεων για Μηχανικούς και Επιστήμονες']);
  });

  it('adds an exam that only an announcement mentions, in the year of the exam period', () => {
    const extra = byCode('feb2027', 'ΝΣΜ04').filter(e => e.fromAnnouncement);
    expect(extra).toHaveLength(1);
    expect(extra[0]).toMatchObject({ name: 'Ρομποτική', date: '2027-01-14', time: '14:00', duration: 180, room: 'ΑΠ1' });
  });

  it('keeps both the grid exam and an announcement that gives another date', () => {
    const sessions = byCode('feb2026', 'ΝΣΜ04');
    expect(sessions.map(e => [e.date, e.time, !!e.fromAnnouncement])).toEqual([
      ['2026-01-20', '08:00', false],
      ['2026-01-27', '08:00', true],
    ]);
  });

  it('reads the table of exams of other departments', () => {
    const extra = parse('sep2025').exams.filter(e => e.fromAnnouncement);
    expect(extra.map(e => [e.name, e.date, e.time, e.duration, e.room])).toEqual([
      ['Διαδραστικές Τεχνολογίες', '2025-08-29', '15:00', 180, 'ΗΛ7'],
      ['Ασφάλεια Υπολογιστών και Δικτύων', '2025-09-02', '18:00', 180, 'ΗΛ7'],
      ['Ηλεκτροακουστική', '2025-09-03', '12:00', 180, 'ΗΛ5'],
      ['Ρομποτική', '2025-09-10', '08:00', 180, 'ΑΠ1, ΑΠ5, ΑΠ6'],
      ['Οπτικές Επικοινωνίες', '2025-09-19', '18:00', 180, 'ΗΛ4'],
    ]);
  });

  it('has no aliases or extra exams when the announcements mention none', () => {
    const r = parse('jun2025');
    expect(r.announcements.items).toHaveLength(2);
    expect(r.exams.some(e => e.fromAnnouncement || e.aliases)).toBe(false);
  });

  it('copes with a PDF that has no announcements page', () => {
    const r = parseSchedule(pages('jun2025').slice(1));
    expect(r.announcements).toEqual({ items: [], rooms: {}, aliases: {} });
    expect(r.exams.length).toBeGreaterThan(0);
  });
});
