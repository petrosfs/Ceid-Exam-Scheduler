import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseSchedule, type PageData } from '../utils/scheduleParser';

// Fixtures: text positions and lines extracted from real CEID exam PDFs (see scripts/make-fixtures.ts).
const dir = path.resolve(__dirname, 'fixtures');
const load = (name: string) => ({
  pages: JSON.parse(fs.readFileSync(path.join(dir, `${name}.pages.json`), 'utf8')) as PageData[],
  expected: JSON.parse(fs.readFileSync(path.join(dir, `${name}.expected.json`), 'utf8')),
});
const run = (name: string) => {
  const { pages } = load(name);
  const result = parseSchedule(pages);
  const strip = (list: typeof result.exams) => list.map(({ id, ...rest }) => rest);
  return { exams: strip(result.exams), unnamed: strip(result.unnamed) };
};
const find = (name: string, code: string) => run(name).exams.filter(e => e.code?.includes(code));

describe.each(['sep2022', 'feb2025', 'jun2025', 'sep2025', 'feb2026', 'jun2026', 'feb2027'])('%s schedule', name => {
  it('matches the reviewed output', () => {
    expect(run(name)).toEqual(load(name).expected);
  });
});

describe('details checked by hand against the PDFs', () => {
  // Counts include exams that appear only on the announcements page (fromAnnouncement).
  it('counts', () => {
    expect(run('feb2025').exams).toHaveLength(79);
    expect(run('jun2025').exams).toHaveLength(35);
    expect(run('sep2025').exams).toHaveLength(57);
    expect(run('feb2026').exams).toHaveLength(51);
    expect(run('feb2026').unnamed).toHaveLength(3);
    expect(run('jun2026').exams).toHaveLength(60);
    expect(run('jun2026').unnamed).toHaveLength(2);
    expect(run('feb2027').exams).toHaveLength(89);
    expect(run('sep2022').exams).toHaveLength(79);
  });

  it('takes the year from the announcements page (January exams of a schedule created in December)', () => {
    const years = new Set(run('feb2026').exams.map(e => e.date.slice(0, 4)));
    expect([...years]).toEqual(['2026']);
  });

  it('handles a partial first week (Thursday-Friday)', () => {
    expect(find('sep2025', '22Y102')[0]).toMatchObject({ date: '2025-08-28', time: '09:00', duration: 180 });
  });

  it('handles a week that spans two months', () => {
    expect(find('jun2025', 'ΝΥ451')[0]).toMatchObject({ date: '2025-07-01', time: '12:00' });
  });

  it('reads merged cells as longer exams and keeps multi-session exams', () => {
    const sessions = find('feb2025', 'ΝΕ574');
    expect(sessions.map(e => [e.date, e.time, e.duration])).toEqual([
      ['2025-02-05', '09:00', 300],
      ['2025-02-06', '16:00', 300],
    ]);
    expect(sessions[0].format).toBe('Προφορική');
  });

  it('applies "starts at 8:00" notes', () => {
    expect(find('feb2026', 'ΝΣΜ04')[0]).toMatchObject({ date: '2026-01-20', time: '08:00', duration: 180, room: 'ΑΠ1' });
  });

  it('re-joins words broken across lines and splits the course code', () => {
    expect(find('feb2026', 'ΝΕ5038')[0].name).toBe('Σημασιολογία στην Επιστήμη των Υπολογιστών');
    expect(find('feb2025', '22Y101')[0]).toMatchObject({ code: '22Y101 - ΝΝΥ101', name: 'Διακριτά Μαθηματικά' });
  });

  it('keeps an exam that appears on two curriculum pages only once', () => {
    expect(find('feb2025', '22Y101')).toHaveLength(1);
  });

  it('reads "Προφορική" written in the room area as the exam format, not as a room', () => {
    const e = find('feb2027', 'ΝΕ5577')[0];
    expect(e.format).toBe('Προφορική');
    expect(e.room).not.toMatch(/προφορ/iu);
  });

  it('keeps the end of a long course name out of the room in short cells', () => {
    expect(find('jun2026', 'ΝΕ5407')[0]).toMatchObject({ name: 'Λογισμικό & Προγραμματισμός Συστημάτων Υψηλής Επίδοσης', room: 'Ε1' });
    expect(find('jun2026', 'ΝΕ5237')[0]).toMatchObject({ name: 'Στατιστικές Μέθοδοι Μηχανικής Μάθησης', room: 'Δ1' });
  });

  it('reads rooms written in full words (2022 format)', () => {
    expect(run('sep2022').exams.filter(e => e.name.startsWith('Θεωρία Σημάτων'))[0].room).toBe('Αίθουσα Συνελεύσεων');
    expect(run('sep2022').exams.filter(e => e.room === 'TBA').length).toBeLessThanOrEqual(1);
  });

  it('does not take a lone "η" in the room area for a room unless it ends "Προφορική"', async () => {
    const { parseSchedule } = await import('../utils/scheduleParser');
    const pages = load('feb2027').pages.map(p => ({ ...p, items: p.items.map(t => (t.str === 'ή' ? { ...t, str: 'η' } : t)) }));
    const e = parseSchedule(pages).exams.find(x => x.code?.includes('ΝΕ5577'))!;
    expect(e.room).toBe('TBA');
    const noOral = load('feb2027').pages.map(p => ({ ...p, items: p.items.filter(t => t.str !== 'Προφορικ') }));
    expect(parseSchedule(noOral).exams.find(x => x.code?.includes('ΝΕ5577'))!.room).not.toMatch(/^[ηή]$/u);
  });
});
