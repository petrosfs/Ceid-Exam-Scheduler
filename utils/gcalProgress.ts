// Which exams the student has already put in Google Calendar, one by one. The app cannot see the calendar: it only
// knows that the pre-filled event was opened, so it asks "did you save it?" and counts only a yes. Kept on the device only.
import { Exam } from '../types';
import { courseGroupKey, startMinutes } from './schedule';

export interface CalendarEntry { date: string; time: string; duration: number; room: string; saved?: boolean; previous?: CalendarEntry }
export type CalendarLog = Record<string, CalendarEntry>;
/** `opened`: waiting for the student to say if it was saved. `old` is an event with outdated details that the student has to delete from the calendar. */
export interface CalendarStatus { state: 'todo' | 'opened' | 'added' | 'changed'; old?: CalendarEntry }

/** Entries further away than this belong to another exam period, not to a rescheduled exam. */
const SAME_PERIOD_MINUTES = 45 * 1440;

const entryKey = (e: Exam): string => (e.unnamed ? `unnamed|${e.date}|${e.time}|${e.room}` : courseGroupKey(e));
const same = (a: CalendarEntry, e: Exam) => a.date === e.date && a.time === e.time && a.duration === e.duration && a.room === e.room;

function entryFor(log: CalendarLog, e: Exam): CalendarEntry | undefined {
  const entry = log[entryKey(e)];
  return entry && Math.abs(startMinutes(entry) - startMinutes(e)) <= SAME_PERIOD_MINUTES ? entry : undefined;
}

export function calendarState(log: CalendarLog, e: Exam): CalendarStatus {
  const entry = entryFor(log, e);
  if (!entry) return { state: 'todo' };
  if (!same(entry, e)) {
    const old = entry.saved ? entry : entry.previous;
    return old ? { state: 'changed', old } : { state: 'todo' };
  }
  const state = entry.saved ? 'added' : 'opened';
  return entry.previous ? { state, old: entry.previous } : { state };
}

/** The pre-filled event was opened; not counted as added until markSaved. */
export function markOpened(log: CalendarLog, e: Exam): CalendarLog {
  const current = entryFor(log, e);
  if (current && same(current, e)) return log;
  const entry: CalendarEntry = { date: e.date, time: e.time, duration: e.duration, room: e.room };
  if (current?.saved) {
    const { previous, ...old } = current;
    entry.previous = old;
  } else if (current?.previous) {
    entry.previous = current.previous;
  }
  return { ...log, [entryKey(e)]: entry };
}

/** The student says the exam is in the calendar. */
export function markSaved(log: CalendarLog, e: Exam): CalendarLog {
  const next = markOpened(log, e);
  return { ...next, [entryKey(e)]: { ...next[entryKey(e)], saved: true } };
}

/** Back to "not added", or to the outdated event when there was one. */
export function undoOpened(log: CalendarLog, e: Exam): CalendarLog {
  const { [entryKey(e)]: entry, ...rest } = log;
  return entry?.previous ? { ...rest, [entryKey(e)]: entry.previous } : rest;
}

export const byDate = <T extends Exam>(exams: T[]): T[] => [...exams].sort((a, b) => startMinutes(a) - startMinutes(b));

/** The earliest exam that still has to be added (or added again after a change). */
export const nextToAdd = <T extends Exam>(log: CalendarLog, exams: T[]): T | undefined =>
  byDate(exams).find(e => ['todo', 'changed'].includes(calendarState(log, e).state));

const isEntry = (v: any): v is CalendarEntry =>
  !!v && typeof v === 'object' && typeof v.date === 'string' && typeof v.time === 'string'
  && typeof v.duration === 'number' && typeof v.room === 'string' && (v.saved === undefined || typeof v.saved === 'boolean')
  && (v.previous === undefined || isEntry(v.previous));

/** Saved log from localStorage, without malformed entries. */
export function restoreCalendarLog(raw: unknown): CalendarLog {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => isEntry(v)));
}
