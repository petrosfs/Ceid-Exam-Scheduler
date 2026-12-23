import { describe, expect, it } from 'vitest';
import { groupSessions } from '../utils/schedule';
import { CourseCategory, ExamWithSelection } from '../types';

const ex = (id: string, code: string, name: string, semester: string, date: string, time = '09:00'): ExamWithSelection => ({
  id, code, name, semester, date, time, room: 'ΑΣ', duration: 300, category: CourseCategory.NEO_PPS, selected: true, reminders: [60],
});

describe('groupSessions', () => {
  it('puts the sessions of one course in one group, in time order', () => {
    const list = [
      ex('c', '24Y381', 'Ψηφιακή Επεξεργασία Σημάτων', '5', '2027-01-28', '14:00'),
      ex('a', '24Y381', 'Ψηφιακή Επεξεργασία Σημάτων', '5', '2027-01-27', '09:00'),
      ex('b', '24Y381', 'Ψηφιακή Επεξεργασία Σημάτων', '5', '2027-01-27', '14:00'),
    ];
    const groups = groupSessions(list);
    expect(groups).toHaveLength(1);
    expect(groups[0].sessions.map(s => s.id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps different courses apart, in the order they first appear', () => {
    const groups = groupSessions([ex('1', 'ΝΥ240', 'Αριθμητική Ανάλυση', '4', '2027-02-03'), ex('2', 'ΝΥ132', 'Αρχές Γλωσσών', '6', '2027-01-25')]);
    expect(groups.map(g => g.sessions[0].id)).toEqual(['1', '2']);
  });

  it('puts the same course on two semester pages in one group: it is sat once', () => {
    const groups = groupSessions([ex('1', 'NΥ381', 'Ψηφιακή Επεξεργασία Σημάτων', '6', '2027-02-11'), ex('2', 'ΝΥ381', 'Ψηφιακή Επεξεργασία Σημάτων', '5', '2027-01-27')]);
    expect(groups).toHaveLength(1);
  });

  it('treats Greek and Latin look-alike letters in codes as the same course', () => {
    const groups = groupSessions([ex('1', 'NΥ381', 'Ψηφιακή Επεξεργασία Σημάτων', '6', '2027-02-11'), ex('2', 'ΝΥ381', 'Ψηφιακή Επεξεργασία Σημάτων', '6', '2027-02-12')]);
    expect(groups).toHaveLength(1);
  });
});

describe('groupSessions and cells without a course name', () => {
  it('never merges unnamed cells, even when they share the placeholder name', () => {
    const a = { ...ex('u1', '', 'Άγνωστο μάθημα', 'Επιλογής Χειμερινό', '2026-02-05'), code: undefined, unnamed: true };
    const b = { ...ex('u2', '', 'Άγνωστο μάθημα', 'Επιλογής Χειμερινό', '2026-02-06'), code: undefined, unnamed: true };
    expect(groupSessions([a, b])).toHaveLength(2);
  });
});
