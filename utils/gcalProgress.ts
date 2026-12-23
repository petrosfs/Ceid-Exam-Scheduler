// Which exams the student has already opened in Google Calendar, one by one. The app can only know that the
// pre-filled event was opened, not that "Save" was pressed, so every entry can be undone. Kept on the device only.
import { Exam } from '../types';
import { courseGroupKey, startMinutes } from './schedule';

export interface CalendarEntry { date: string; time: string; duration: number; room: string; previous?: CalendarEntry }
export type CalendarLog = Record<string, CalendarEntry>;
/** `old` is an event with outdated details that the student has to delete from the calendar. */
export interface CalendarStatus { state: 'todo' | 'added' | 'changed'; old?: CalendarEntry }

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
  if (!same(entry, e)) return { state: 'changed', old: entry };
  return entry.previous ? { state: 'added', old: entry.previous } : { state: 'added' };
}

export function markOpened(log: CalendarLog, e: Exam): CalendarLog {
  const current = entryFor(log, e);
  if (current && same(current, e)) return log;
  const entry: CalendarEntry = { date: e.date, time: e.time, duration: e.duration, room: e.room };
  if (current) {
    const { previous, ...old } = current;
    entry.previous = old;
  }
  return { ...log, [entryKey(e)]: entry };
}

/** Back to "not added", or to the outdated event when there was one. */
export function undoOpened(log: CalendarLog, e: Exam): CalendarLog {
  const { [entryKey(e)]: entry, ...rest } = log;
  return entry?.previous ? { ...rest, [entryKey(e)]: entry.previous } : rest;
}

export const byDate = <T extends Exam>(exams: T[]): T[] => [...exams].sort((a, b) => startMinutes(a) - startMinutes(b));

/** The earliest exam that still has to be added (or added again after a change). */
export const nextToAdd = <T extends Exam>(log: CalendarLog, exams: T[]): T | undefined =>
  byDate(exams).find(e => calendarState(log, e).state !== 'added');

const isEntry = (v: any): v is CalendarEntry =>
  !!v && typeof v === 'object' && typeof v.date === 'string' && typeof v.time === 'string'
  && typeof v.duration === 'number' && typeof v.room === 'string' && (v.previous === undefined || isEntry(v.previous));

/** Saved log from localStorage, without malformed entries. */
export function restoreCalendarLog(raw: unknown): CalendarLog {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => isEntry(v)));
}
