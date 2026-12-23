import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { chooseSession, groupSessions, isCourseOn, setSelection, updateMyCourses } from '../utils/schedule';
import { parseSchedule, type PageData } from '../utils/scheduleParser';
import { restoreExams } from '../utils/restore';
import { ExamWithSelection } from '../types';

const load = (name: string): ExamWithSelection[] =>
  parseSchedule(JSON.parse(fs.readFileSync(path.resolve(__dirname, `fixtures/${name}.pages.json`), 'utf8')) as PageData[])
    .exams.map(e => ({ ...e, selected: true, reminders: [60] }));
const of = (list: ExamWithSelection[], code: string) => list.filter(e => e.code === code);
const all = () => true;

const labels = (list: ExamWithSelection[], code: string) =>
  groupSessions(list).filter(g => g.sessions[0].code === code).map(g => g.sessions.map(e => `${e.name} ${e.date}`));

describe('a course is one group, its lab exam another', () => {
  it('keeps the written and the lab exam of a course apart, and both can be selected', () => {
    const list = setSelection(load('feb2027'), all);
    expect(labels(list, '25Υ401')).toEqual([
      ['Προγραμματισμός Συστημάτων 2027-01-21'],
      ['Προγραμματισμός Συστημάτων (Εργαστήριο) 2027-02-02'],
    ]);
    expect(of(list, '25Υ401').every(e => e.selected)).toBe(true);
  });
  it('allows one of two dates with the same code and title, whatever the room, time or length', () => {
    const [a, b] = of(load('feb2027'), '25Υ401');
    const list = setSelection([a, { ...b, name: a.name }], all);
    expect(list.map(e => [e.selected, e.awaitingSlot])).toEqual([[false, true], [false, true]]);
    expect(chooseSession(list, b.id).map(e => e.selected)).toEqual([false, true]);
  });
  it('allows one day of a lab course held on two days', () => {
    const list = setSelection(load('feb2027'), all);
    expect(of(list, '23Υ211').map(e => e.awaitingSlot)).toEqual([true, true]);
  });
  it('treats a date from the announcements as another date of the same course', () => {
    const list = setSelection(load('feb2026'), all);
    expect(of(list, 'ΝΣΜ04').map(e => [!!e.fromAnnouncement, e.awaitingSlot])).toEqual([[false, true], [true, true]]);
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
  it('toggles the written exam without touching the lab exam', () => {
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
