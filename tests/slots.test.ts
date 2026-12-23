import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { chooseSession, isCourseOn, pickOneIds, setSelection, updateMyCourses } from '../utils/schedule';
import { parseSchedule, type PageData } from '../utils/scheduleParser';
import { restoreExams } from '../utils/restore';
import { ExamWithSelection } from '../types';

const load = (name: string): ExamWithSelection[] =>
  parseSchedule(JSON.parse(fs.readFileSync(path.resolve(__dirname, `fixtures/${name}.pages.json`), 'utf8')) as PageData[])
    .exams.map(e => ({ ...e, selected: true, reminders: [60] }));
const of = (list: ExamWithSelection[], code: string) => list.filter(e => e.code === code);
const all = () => true;

describe('pickOneIds', () => {
  it('covers oral exams held in several groups, labelled or not', () => {
    const list = load('feb2027');
    const ids = pickOneIds(list);
    expect(new Set(list.filter(e => ids.has(e.id)).map(e => e.code))).toEqual(new Set(['23Υ207 - ΝΥ282', '23Υ211', '24Y381', 'NΥ381']));
    const feb25 = load('feb2025');
    expect(of(feb25, 'ΝΕ574').every(e => pickOneIds(feb25).has(e.id))).toBe(true);
  });
  it('covers a lab exam held on two days in the same room at the same time', () => {
    const list = load('feb2027');
    expect(of(list, '23Υ211')).toHaveLength(2);
    expect(of(list, '23Υ211').every(e => pickOneIds(list).has(e.id))).toBe(true);
  });
  it('leaves out a course with two different parts, which a student may need to sit both', () => {
    const list = load('feb2027');
    expect(of(list, '25Υ401')).toHaveLength(2);
    expect(of(list, '25Υ401').some(e => pickOneIds(list).has(e.id))).toBe(false);
  });
});

describe('one group per oral exam', () => {
  it('selecting everything picks no group for the student, but remembers one is needed', () => {
    const list = setSelection(load('feb2027'), all);
    const oral = of(list, '24Y381');
    expect(oral.some(e => e.selected)).toBe(false);
    expect(oral.every(e => e.awaitingSlot)).toBe(true);
    expect(of(list, '25Υ401').every(e => e.selected)).toBe(true);
  });
  it('choosing a group replaces the previous one', () => {
    let list = setSelection(load('feb2027'), all);
    const [a, b] = of(list, '24Y381');
    list = chooseSession(chooseSession(list, a.id), b.id);
    expect(of(list, '24Y381').filter(e => e.selected).map(e => e.id)).toEqual([b.id]);
    expect(of(list, '24Y381').some(e => e.awaitingSlot)).toBe(false);
    expect(of(list, 'NΥ381').every(e => e.awaitingSlot)).toBe(true);
  });
  it('keeps the chosen group when everything is selected again', () => {
    let list = setSelection(load('feb2027'), all);
    const a = of(list, '24Y381')[2];
    list = setSelection(chooseSession(list, a.id), all);
    expect(of(list, '24Y381').filter(e => e.selected).map(e => e.id)).toEqual([a.id]);
  });
  it('unticking the chosen group or the course removes the course', () => {
    let list = setSelection(load('feb2027'), all);
    const a = of(list, '24Y381')[0];
    list = chooseSession(chooseSession(list, a.id), a.id);
    expect(isCourseOn(of(list, '24Y381'))).toBe(false);
    list = setSelection(list, () => false);
    expect(list.some(e => e.selected || e.awaitingSlot)).toBe(false);
  });
  it('still toggles ordinary exams one by one', () => {
    let list = setSelection(load('feb2027'), all);
    const [a, b] = of(list, '25Υ401');
    list = chooseSession(list, a.id);
    expect(of(list, '25Υ401').map(e => e.selected)).toEqual([false, true]);
    expect(b.id).not.toBe(a.id);
  });
  it('remembers a course without a chosen group as one of my courses', () => {
    const list = setSelection(load('feb2027'), e => e.code === '24Y381');
    expect(updateMyCourses(new Set(), list).size).toBeGreaterThan(0);
  });
});

describe('restoreExams with oral groups', () => {
  it('asks for a group when an older version saved several', () => {
    const list = restoreExams(JSON.parse(JSON.stringify(load('feb2027'))), [60]);
    expect(of(list, '24Y381').some(e => e.selected)).toBe(false);
    expect(of(list, '24Y381').every(e => e.awaitingSlot)).toBe(true);
  });
  it('keeps the chosen group and the pending state after a reload', () => {
    let list = setSelection(load('feb2027'), all);
    list = chooseSession(list, of(list, '24Y381')[1].id);
    const again = restoreExams(JSON.parse(JSON.stringify(list)), [60]);
    expect(of(again, '24Y381').map(e => e.selected)).toEqual(of(list, '24Y381').map(e => e.selected));
    expect(of(again, 'NΥ381').every(e => e.awaitingSlot)).toBe(true);
  });
});
