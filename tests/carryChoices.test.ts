import { describe, expect, it } from 'vitest';
import { carryChoices } from '../utils/carryChoices';
import { setSelection } from '../utils/schedule';
import { CourseCategory, Exam, ExamWithSelection } from '../types';

const exam = (code: string, name: string, date: string, time: string, more: Partial<Exam> = {}): Exam =>
  ({ id: `${code}-${date}-${time}`, code, name, date, time, semester: '5', room: 'ΑΣ', duration: 180, category: CourseCategory.PPS, ...more });
const fresh = (list: Exam[]): ExamWithSelection[] => list.map((e, i) => ({ ...e, id: `new-${i}`, selected: true, reminders: [60] }));
/** What the student had: only the listed ids selected, 1 day reminder. */
const had = (list: Exam[], ids: string[], change: (e: ExamWithSelection) => Partial<ExamWithSelection> = () => ({})) =>
  setSelection(list.map(e => ({ ...e, selected: ids.includes(e.id), reminders: [1440] })), e => ids.includes(e.id)).map(e => ({ ...e, ...change(e) }));
const on = (list: ExamWithSelection[]) => list.filter(e => e.selected).map(e => `${e.code} ${e.date} ${e.time}`);
const none = () => false;

const oral = [exam('24Y381', 'ΨΕΣ', '2027-01-27', '09:00'), exam('24Y381', 'ΨΕΣ', '2027-01-28', '09:00'), exam('24Y381', 'ΨΕΣ', '2027-01-29', '09:00')];
const oldOral = [exam('NΥ381', 'ΨΕΣ', '2027-02-11', '09:00'), exam('NΥ381', 'ΨΕΣ', '2027-02-12', '09:00')];
const algebra = exam('22Y102', 'Γραμμική Άλγεβρα', '2027-01-20', '12:00', { room: 'Γ' });
const base = [...oral, ...oldOral, algebra];

describe('carryChoices: a corrected PDF of the same exam period', () => {
  it('keeps the chosen group, the reminders and what was not selected', () => {
    const list = carryChoices(fresh(base), had(base, [oral[1].id]), base, none);
    expect(on(list)).toEqual(['24Y381 2027-01-28 09:00']);
    expect(list.some(e => e.awaitingSlot)).toBe(false);
    expect(list.find(e => e.selected)!.reminders).toEqual([1440]);
  });
  it('does not bring back a different course that has the same name', () => {
    const list = carryChoices(fresh(base), had(base, [oral[1].id]), base, e => e.name === 'ΨΕΣ');
    expect(list.filter(e => e.code === 'NΥ381').some(e => e.selected || e.awaitingSlot)).toBe(false);
  });
  it('keeps the chosen group when only its room changed', () => {
    const next = base.map(e => e.id === oral[1].id ? { ...e, room: 'Γ' } : e);
    expect(on(carryChoices(fresh(next), had(base, [oral[1].id]), base, none))).toEqual(['24Y381 2027-01-28 09:00']);
  });
  it('asks again when the chosen group no longer exists', () => {
    const next = base.map(e => e.id === oral[1].id ? { ...e, time: '14:00' } : e);
    const list = carryChoices(fresh(next), had(base, [oral[1].id]), base, none);
    expect(on(list)).toEqual([]);
    expect(list.filter(e => e.awaitingSlot).map(e => e.code)).toEqual(['24Y381', '24Y381', '24Y381']);
  });
  it('follows a course with a single date to its new day', () => {
    const next = [...oral, ...oldOral, { ...algebra, date: '2027-01-22' }];
    const list = carryChoices(fresh(next), had(base, [algebra.id]), base, none);
    expect(on(list)).toEqual(['22Y102 2027-01-22 12:00']);
    expect(list.find(e => e.selected)!.reminders).toEqual([1440]);
  });
  it('keeps a course still waiting for a group', () => {
    const previous = setSelection(base.map(e => ({ ...e, selected: false, reminders: [60] })), e => e.code === '24Y381');
    expect(carryChoices(fresh(base), previous, base, none).filter(e => e.awaitingSlot)).toHaveLength(3);
  });
  it('keeps a duration the student edited, unless the PDF changed it', () => {
    const previous = had(base, [algebra.id], e => e.id === algebra.id ? { duration: 120 } : {});
    expect(carryChoices(fresh(base), previous, base, none).find(e => e.code === '22Y102')!.duration).toBe(120);
    const next = base.map(e => e.id === algebra.id ? { ...e, duration: 150 } : e);
    expect(carryChoices(fresh(next), previous, base, none).find(e => e.code === '22Y102')!.duration).toBe(150);
  });
  it('takes the duration of the new PDF when the student had not edited it', () => {
    const next = base.map(e => e.id === algebra.id ? { ...e, duration: 150 } : e);
    expect(carryChoices(fresh(next), had(base, [algebra.id]), base, none).find(e => e.code === '22Y102')!.duration).toBe(150);
  });
  it('leaves the choice for a course that was not in the old PDF to the saved courses', () => {
    const added = exam('ΝΕ565', 'Βιντεοπαιχνίδια', '2027-02-01', '09:00');
    expect(on(carryChoices(fresh([...base, added]), had(base, []), base, e => e.code === 'ΝΕ565'))).toEqual(['ΝΕ565 2027-02-01 09:00']);
    expect(on(carryChoices(fresh([...base, added]), had(base, []), base, none))).toEqual([]);
  });
  it('keeps the written and the lab exam of a course apart', () => {
    const both = [exam('25Υ401', 'Προγραμματισμός Συστημάτων', '2027-01-21', '18:00'), exam('25Υ401', 'Προγραμματισμός Συστημάτων (Εργαστήριο)', '2027-02-02', '09:00')];
    expect(on(carryChoices(fresh(both), had(both, [both[1].id]), both, () => true))).toEqual(['25Υ401 2027-02-02 09:00']);
  });
});
