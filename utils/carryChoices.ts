// A corrected PDF of the same exam period must not undo what the student already set: courses, oral group, reminders, durations.
import { Exam, ExamWithSelection } from '../types';
import { courseGroupKey, isCourseOn, setSelection } from './schedule';

/** Cells without a course name share a placeholder, so they are recognised by place and time instead. */
const keyOf = (e: Exam): string => (e.unnamed ? `unnamed|${e.date}|${e.time}|${e.room}` : courseGroupKey(e));

function byKey<T extends Exam>(list: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const e of list) map.set(keyOf(e), [...(map.get(keyOf(e)) ?? []), e]);
  return map;
}

/** The same session in the other version: same day and time, or the only date of a course that has just one in both. */
const counterpart = <T extends Exam>(e: Exam, others: T[], dates: number): T | undefined =>
  others.find(o => o.date === e.date && o.time === e.time) ?? (others.length === 1 && dates === 1 ? others[0] : undefined);

/**
 * @param list     exams of the new PDF
 * @param previous the student's exams, with their choices and edits
 * @param original the previous PDF as it was read, to tell the student's edits from the PDF's values
 * @param wanted   whether to select a course that was not in the previous PDF
 */
export function carryChoices(
  list: ExamWithSelection[], previous: ExamWithSelection[], original: Exam[], wanted: (e: ExamWithSelection) => boolean,
): ExamWithSelection[] {
  const before = byKey(previous), source = byKey(original), now = byKey(list);

  const carried = list.map(e => {
    const olds = before.get(keyOf(e));
    if (!olds) return e;
    const dates = now.get(keyOf(e))!.length;
    const old = counterpart(e, olds, dates);
    const read = counterpart(e, source.get(keyOf(e)) ?? [], dates);
    const edited = old && read && old.duration !== read.duration && e.duration === read.duration;
    return {
      ...e,
      selected: !!old?.selected,
      reminders: (old ?? olds[0]).reminders,
      duration: edited ? old.duration : e.duration,
    };
  });
  // setSelection keeps the one date marked above; a course whose chosen date is gone is marked as awaiting a new choice.
  return setSelection(carried, e => {
    const olds = before.get(keyOf(e));
    return olds ? isCourseOn(olds) : wanted(e);
  });
}
