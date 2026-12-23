import { describe, it, expect } from 'vitest';
import { calendarState, markOpened, markSaved, undoOpened, nextToAdd, restoreCalendarLog, type CalendarLog } from '../utils/gcalProgress';
import { CourseCategory, ExamWithSelection } from '../types';

const exam = (o: Partial<ExamWithSelection> = {}): ExamWithSelection => ({
  id: 'a', name: 'Δίκτυα', code: '22Y301', semester: '5', room: 'ΑΠ1', date: '2027-01-20', time: '12:00',
  duration: 180, category: CourseCategory.PPS, selected: true, reminders: [60], ...o,
});

describe('one-by-one Google Calendar progress', () => {
  it('counts as added only after the student confirms it was saved', () => {
    const e = exam();
    expect(calendarState({}, e).state).toBe('todo');
    const opened = markOpened({}, e);
    expect(calendarState(opened, e).state).toBe('opened');
    expect(calendarState(markSaved(opened, e), e).state).toBe('added');
    expect(calendarState(undoOpened(opened, e), e).state).toBe('todo');
  });

  it('can be marked as added without opening it ("I already have it"), and undone', () => {
    const log = markSaved({}, exam());
    expect(calendarState(log, exam()).state).toBe('added');
    expect(calendarState(undoOpened(log, exam()), exam()).state).toBe('todo');
  });

  it('opening an added exam again keeps it added', () => {
    const log = markSaved({}, exam());
    expect(markOpened(log, exam())).toBe(log);
  });

  it('asks about exams that version 0.3.4 recorded when they were only opened', () => {
    const e = exam();
    const [key] = Object.keys(markSaved({}, e));
    const old = restoreCalendarLog({ [key]: { date: e.date, time: e.time, duration: e.duration, room: e.room } });
    expect(calendarState(old, e).state).toBe('opened');
  });

  it('an exam that was opened but never saved leaves no outdated event behind', () => {
    const moved = exam({ time: '15:00' });
    expect(calendarState(markOpened({}, exam()), moved)).toEqual({ state: 'todo' });
    expect(calendarState(markSaved(markOpened(markOpened({}, exam()), moved), moved), moved)).toEqual({ state: 'added' });
  });

  it('recognises the same exam after a new import gives it another id', () => {
    expect(calendarState(markSaved({}, exam()), exam({ id: 'z' })).state).toBe('added');
  });

  it.each([{ time: '15:00' }, { room: 'ΑΠ2' }, { date: '2027-01-22' }, { duration: 120 }])('asks again after a change: %o', change => {
    const s = calendarState(markSaved({}, exam()), exam(change));
    expect(s.state).toBe('changed');
    expect(s.old).toMatchObject({ date: '2027-01-20', time: '12:00', room: 'ΑΠ1' });
  });

  it('remembers the outdated event after adding the new one, and undo restores it', () => {
    const moved = exam({ time: '15:00' });
    const log = markSaved(markSaved({}, exam()), moved);
    expect(calendarState(log, moved)).toMatchObject({ state: 'added', old: { time: '12:00' } });
    expect(calendarState(undoOpened(log, moved), moved).state).toBe('changed');
    const reopened = markOpened(markSaved({}, exam()), moved);
    expect(calendarState(reopened, moved)).toMatchObject({ state: 'opened' });
    expect(calendarState(undoOpened(reopened, moved), moved).state).toBe('changed');
  });

  it('treats the same course in another exam period as new', () => {
    expect(calendarState(markSaved({}, exam()), exam({ date: '2027-06-20' })).state).toBe('todo');
  });

  it('keeps a separate lab exam and unnamed cells apart', () => {
    const log = markSaved({}, exam());
    expect(calendarState(log, exam({ name: 'Δίκτυα (Εργαστήριο)' })).state).toBe('todo');
    const u = exam({ name: 'Άγνωστο μάθημα', code: undefined, unnamed: true });
    expect(calendarState(markSaved({}, u), { ...u, room: 'ΑΠ2' }).state).toBe('todo');
  });

  it('suggests the earliest exam that is not added', () => {
    const later = exam({ id: 'b', code: '22Y302', name: 'Άλλο', date: '2027-01-25' });
    const list = [later, exam()];
    expect(nextToAdd({}, list)?.id).toBe('a');
    const log = markSaved({}, exam());
    expect(nextToAdd(log, list)?.id).toBe('b');
    expect(nextToAdd(markSaved(log, later), list)).toBeUndefined();
  });

  it('ignores malformed saved data', () => {
    expect(restoreCalendarLog(null)).toEqual({});
    expect(restoreCalendarLog(['x'])).toEqual({});
    const good: CalendarLog = markSaved({}, exam());
    expect(restoreCalendarLog({ ...good, bad: { date: 5 } })).toEqual(good);
  });
});
