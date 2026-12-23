import { describe, it, expect } from 'vitest';
import { calendarState, markOpened, undoOpened, nextToAdd, restoreCalendarLog, type CalendarLog } from '../utils/gcalProgress';
import { CourseCategory, ExamWithSelection } from '../types';

const exam = (o: Partial<ExamWithSelection> = {}): ExamWithSelection => ({
  id: 'a', name: 'Δίκτυα', code: '22Y301', semester: '5', room: 'ΑΠ1', date: '2027-01-20', time: '12:00',
  duration: 180, category: CourseCategory.PPS, selected: true, reminders: [60], ...o,
});

describe('one-by-one Google Calendar progress', () => {
  it('goes from todo to added, and undo goes back', () => {
    const e = exam();
    expect(calendarState({}, e).state).toBe('todo');
    const log = markOpened({}, e);
    expect(calendarState(log, e).state).toBe('added');
    expect(calendarState(undoOpened(log, e), e).state).toBe('todo');
  });

  it('recognises the same exam after a new import gives it another id', () => {
    expect(calendarState(markOpened({}, exam()), exam({ id: 'z' })).state).toBe('added');
  });

  it.each([{ time: '15:00' }, { room: 'ΑΠ2' }, { date: '2027-01-22' }, { duration: 120 }])('asks again after a change: %o', change => {
    const s = calendarState(markOpened({}, exam()), exam(change));
    expect(s.state).toBe('changed');
    expect(s.old).toMatchObject({ date: '2027-01-20', time: '12:00', room: 'ΑΠ1' });
  });

  it('remembers the outdated event after adding the new one, and undo restores it', () => {
    const moved = exam({ time: '15:00' });
    const log = markOpened(markOpened({}, exam()), moved);
    expect(calendarState(log, moved)).toMatchObject({ state: 'added', old: { time: '12:00' } });
    expect(calendarState(undoOpened(log, moved), moved).state).toBe('changed');
  });

  it('opening the same exam twice does not create an outdated event', () => {
    const log = markOpened(markOpened({}, exam()), exam());
    expect(calendarState(log, exam())).toEqual({ state: 'added' });
  });

  it('treats the same course in another exam period as new', () => {
    expect(calendarState(markOpened({}, exam()), exam({ date: '2027-06-20' })).state).toBe('todo');
  });

  it('keeps a separate lab exam and unnamed cells apart', () => {
    const log = markOpened({}, exam());
    expect(calendarState(log, exam({ name: 'Δίκτυα (Εργαστήριο)' })).state).toBe('todo');
    const u = exam({ name: 'Άγνωστο μάθημα', code: undefined, unnamed: true });
    expect(calendarState(markOpened({}, u), { ...u, room: 'ΑΠ2' }).state).toBe('todo');
  });

  it('suggests the earliest exam that is not added', () => {
    const later = exam({ id: 'b', code: '22Y302', name: 'Άλλο', date: '2027-01-25' });
    const list = [later, exam()];
    expect(nextToAdd({}, list)?.id).toBe('a');
    const log = markOpened({}, exam());
    expect(nextToAdd(log, list)?.id).toBe('b');
    expect(nextToAdd(markOpened(log, later), list)).toBeUndefined();
  });

  it('ignores malformed saved data', () => {
    expect(restoreCalendarLog(null)).toEqual({});
    expect(restoreCalendarLog(['x'])).toEqual({});
    const good: CalendarLog = markOpened({}, exam());
    expect(restoreCalendarLog({ ...good, bad: { date: 5 } })).toEqual(good);
  });
});
