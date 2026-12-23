import React, { useEffect, useRef } from 'react';
import { ExamGroup, isCourseOn } from '../utils/schedule';
import { getGoogleCalendarLink } from '../utils/ics';
import { translations, toGreekUpperCase, formatDate, fill } from '../utils/i18n';
import { Language } from '../types';
import { RoomText } from './RoomText';

interface Props {
  group: ExamGroup;
  pickOne: boolean; // an oral exam: only one session can be selected
  language: Language;
  conflicts: Map<string, string[]>;
  changedIds: Set<string>;
  nameOf: (id: string) => string;
  rooms: Record<string, string>;
  onToggleSelect: (id: string) => void;
  onSetSelected: (ids: string[], selected: boolean) => void;
  onUpdateReminders: (id: string, reminders: number[]) => void;
  onUpdateDuration: (id: string, duration: number) => void;
  gaps: Map<string, number>;
  reminderLabel: (minutes: number) => string;
  reminderOptions: { value: number; label: string }[];
}

/** One card for a course with several exam sessions: one choice for oral exams, any number for the rest. */
export const SessionGroupCard: React.FC<Props> = ({
  group, pickOne, language, conflicts, changedIds, nameOf, rooms: roomNames, onToggleSelect, onSetSelected, onUpdateReminders, onUpdateDuration, gaps, reminderLabel, reminderOptions,
}) => {
  const t = translations[language];
  const { sessions } = group;
  const first = sessions[0];
  const selectedCount = sessions.filter(s => s.selected).length;
  const awaiting = pickOne && sessions.some(s => s.awaitingSlot);
  const allOn = pickOne ? isCourseOn(sessions) : selectedCount === sessions.length;
  const partly = pickOne ? awaiting : selectedCount > 0 && selectedCount < sessions.length;
  const anyConflict = sessions.some(s => s.selected && conflicts.has(s.id));
  const rooms = [...new Set(sessions.map(s => s.room))];
  const allBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (allBox.current) allBox.current.indeterminate = partly;
  }, [partly]);

  const ids = sessions.map(s => s.id);
  const reminders = first.reminders;
  const setReminders = (next: number[]) => ids.forEach(id => onUpdateReminders(id, next));

  return (
    <div className={`relative p-5 rounded-xl border transition-all duration-200 flex flex-col h-full ${
      anyConflict ? 'border-red-500 bg-red-50/40 dark:bg-red-900/20 shadow-md'
        : awaiting ? 'border-amber-400 dark:border-amber-600 bg-amber-50/40 dark:bg-amber-900/10 shadow-md'
        : selectedCount ? 'border-indigo-500 bg-indigo-50/30 dark:bg-indigo-900/20 shadow-md shadow-indigo-100 dark:shadow-none'
        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'}`}>
      <div className="flex items-center gap-3 mb-3">
        <input
          ref={allBox}
          type="checkbox"
          checked={allOn && !partly}
          onChange={() => onSetSelected(ids, !allOn)}
          aria-label={first.name}
          className="w-5 h-5 text-indigo-600 rounded-sm border-slate-300 dark:border-slate-600 cursor-pointer"
        />
        <div className="flex flex-wrap gap-1.5">
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full tracking-wider uppercase bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
            {toGreekUpperCase(first.category === 'Άγνωστο' ? t.noCategory : first.category)}
          </span>
          {first.fromAnnouncement && (
            <span title={t.fromAnnouncementHint} className="text-[10px] font-bold px-2 py-0.5 rounded-full tracking-wider uppercase bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-300">
              {toGreekUpperCase(t.fromAnnouncement)}
            </span>
          )}
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full tracking-wider uppercase bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
            {toGreekUpperCase(fill(t.sessionsCount, { n: sessions.length }))}
          </span>
          {first.code && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full tracking-wider uppercase bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-600">
              {first.code}
            </span>
          )}
        </div>
      </div>

      <h3 className="font-bold text-slate-800 dark:text-slate-100 text-lg leading-tight mb-1">{first.name}</h3>
      {first.aliases?.map(alias => <p key={alias} className="text-xs text-slate-500 dark:text-slate-400 mb-1">{alias}</p>)}
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
        {t.room}: <span className="font-semibold text-slate-700 dark:text-slate-300">{rooms.map((r, i) => <React.Fragment key={r}>{i > 0 && ' / '}<RoomText room={r} rooms={roomNames} language={language} /></React.Fragment>)}</span>
        {first.format ? ` · ${first.format}` : ''} · {t.semester}: {first.semester} · {pickOne ? t.oralHint : t.sessionsHint}
      </p>
      {awaiting && <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-2">{t.oralAwaiting}</p>}

      <ul className="space-y-1.5 grow" role={pickOne ? 'radiogroup' : undefined} aria-label={pickOne ? first.name : undefined}>
        {sessions.map(s => {
          const overlaps = s.selected ? conflicts.get(s.id) : undefined;
          return (
            <li key={s.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-sm rounded-lg px-2 py-1 ${overlaps ? 'bg-red-100/70 dark:bg-red-900/30' : ''}`}>
              <input
                type={pickOne ? 'radio' : 'checkbox'} name={pickOne ? group.key : undefined}
                checked={s.selected} onChange={() => onToggleSelect(s.id)}
                aria-label={`${formatDate(s.date, t.locale)} ${s.time}`}
                className={`w-4 h-4 text-indigo-600 cursor-pointer ${pickOne ? '' : 'rounded-sm'}`}
              />
              <span className="font-medium text-slate-900 dark:text-slate-200 capitalize">{formatDate(s.date, t.locale)}</span>
              <span className="text-slate-600 dark:text-slate-400">{s.time} ·</span>
              <input
                type="number" min="1" max="1440" value={s.duration}
                onChange={e => onUpdateDuration(s.id, Number(e.target.value))}
                aria-label={t.duration}
                className="w-12 bg-slate-100 dark:bg-slate-700/50 rounded text-center text-xs font-bold text-slate-700 dark:text-slate-300"
              />
              <span className="text-xs text-slate-500">{t.minutes}</span>
              {s.selected && gaps.get(s.id) !== undefined && (
                <span className="text-[10px] text-emerald-700 dark:text-emerald-400">
                  {(() => { const g = gaps.get(s.id)!; return g === 0 ? t.studyNone : g === 1 ? t.studyDay : fill(t.studyDays, { n: g }); })()}
                </span>
              )}
              {rooms.length > 1 && <span className="text-slate-500">· <RoomText room={s.room} rooms={roomNames} language={language} /></span>}
              {changedIds.has(s.id) && <span className="text-[10px] font-bold px-1.5 rounded-full bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300">{toGreekUpperCase(t.changed)}</span>}
              {overlaps && <span title={fill(t.conflictWith, { names: overlaps.map(nameOf).join(', ') })} className="text-[10px] font-bold px-1.5 rounded-full bg-red-600 text-white">{toGreekUpperCase(t.conflict)}</span>}
              <a href={getGoogleCalendarLink(s)} target="_blank" rel="noreferrer" className="ml-auto text-slate-400 hover:text-indigo-600" title={t.addOneToGCal} aria-label={t.addOneToGCal}>
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
              </a>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700/50 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t.reminders} ({t.remindersAllSessions}):</span>
        {reminders.map(m => (
          <span key={m} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
            {reminderLabel(m)}
            <button onClick={() => setReminders(reminders.filter(x => x !== m))} className="hover:text-red-500" aria-label="×">×</button>
          </span>
        ))}
        <select
          value={0}
          onChange={e => { const m = Number(e.target.value); if (m && !reminders.includes(m)) setReminders([...reminders, m].sort((a, b) => a - b)); }}
          className="bg-transparent text-xs text-indigo-600 dark:text-indigo-400 font-medium cursor-pointer"
        >
          <option value={0} disabled>{t.addReminder}</option>
          {reminderOptions.filter(o => !reminders.includes(o.value)).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    </div>
  );
};
