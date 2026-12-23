import React, { useEffect } from 'react';
import { Exam, Language } from '../types';
import { byDate, calendarState, nextToAdd, type CalendarEntry, type CalendarLog } from '../utils/gcalProgress';
import { translations, fill, formatDate } from '../utils/i18n';
import { GoogleCalendarLink } from './GoogleCalendarLink';

interface Props {
  exams: Exam[];
  log: CalendarLog;
  language: Language;
  onOpened: (exam: Exam) => void;
  onUndo: (exam: Exam) => void;
  onDownload: () => void;
  onClose: () => void;
}

const IMPORT_URL = 'https://calendar.google.com/calendar/r/settings/export';
const NEW_CALENDAR_URL = 'https://calendar.google.com/calendar/r/settings/createcalendar';

/** Adds the selected exams to Google Calendar one by one, keeping track of what is left; the .ics import is the alternative. */
export const GoogleCalendarModal: React.FC<Props> = ({ exams, log, language, onOpened, onUndo, onDownload, onClose }) => {
  const t = translations[language];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const list = byDate(exams);
  const next = nextToAdd(log, list);
  const done = list.filter(e => calendarState(log, e).state === 'added').length;
  const when = (e: Pick<CalendarEntry, 'date' | 'time'>) => `${formatDate(e.date, t.locale)} ${e.time}`;

  const step = (n: number, text: string, action: React.ReactNode) => (
    <li className="flex gap-3">
      <span className="shrink-0 w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">{n}</span>
      <div className="flex-1">
        <p className="text-sm text-slate-700 dark:text-slate-200">{text}</p>
        <div className="mt-2">{action}</div>
      </div>
    </li>
  );
  const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold rounded-lg';

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs print:hidden" role="dialog" aria-modal="true" aria-label={t.gcalTitle}>
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 dark:border-slate-700 max-h-[90dvh] flex flex-col">
        <div className="p-5 pb-4 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-start justify-between gap-3 mb-1">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t.gcalTitle}</h3>
            <span className="shrink-0 text-sm font-semibold text-slate-600 dark:text-slate-300 mt-0.5" data-testid="gcal-progress">{fill(t.gcalProgress, { n: done, total: list.length })}</span>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">{t.gcalIntro}</p>
          {next ? (
            <GoogleCalendarLink exam={next} onOpened={onOpened} className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-center">
              <span className="line-clamp-2">{fill(t.gcalNext, { name: next.name })}</span><span aria-hidden="true">↗</span>
            </GoogleCalendarLink>
          ) : (
            <p className="px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 text-emerald-800 dark:text-emerald-200 text-sm font-semibold text-center">{t.gcalAllDone}</p>
          )}
        </div>

        <div className="overflow-auto p-5 pt-2">
          <ul className="divide-y divide-slate-100 dark:divide-slate-700/60 mb-4">
            {list.map(e => {
              const { state, old } = calendarState(log, e);
              const action = 'shrink-0 px-2 py-2 -mr-2 text-sm font-semibold';
              return (
                <li key={e.id} data-state={state} className="flex items-center gap-3 py-2">
                  <span aria-hidden="true" className={`w-4 text-center font-bold ${state === 'added' ? 'text-emerald-600 dark:text-emerald-400' : state === 'changed' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-300 dark:text-slate-600'}`}>
                    {state === 'added' ? '✓' : state === 'changed' ? '!' : '○'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{e.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{when(e)} · {e.room}{e.code ? ` · ${e.code}` : ''}</p>
                    {old && (
                      <p className="text-xs text-amber-800 dark:text-amber-300">
                        {fill(state === 'changed' ? t.gcalChanged : t.gcalDeleteOld, { old: `${when(old)}, ${old.room}` })}
                      </p>
                    )}
                  </div>
                  {state === 'added' ? (
                    <button onClick={() => onUndo(e)} className={`${action} text-slate-500 dark:text-slate-400`}>{t.gcalUndo}</button>
                  ) : (
                    <GoogleCalendarLink exam={e} onOpened={onOpened} className={`${action} text-indigo-600 dark:text-indigo-400`}>{t.gcalOpen} ↗</GoogleCalendarLink>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">{t.gcalReminderNote}</p>

          <details className="rounded-lg border border-slate-200 dark:border-slate-700 mb-4">
            <summary className="cursor-pointer px-3 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200">{t.gcalIcsTitle}</summary>
            <div className="p-3 pt-1">
              <ol className="space-y-4 mb-3">
                {step(1, fill(t.gcalStep1, { n: list.length }),
                  <button onClick={onDownload} className={`${btn} bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900`}>{t.downloadICS}</button>)}
                {step(2, t.gcalStep2,
                  <a href={NEW_CALENDAR_URL} target="_blank" rel="noreferrer" className={`${btn} bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200`}>{t.gcalCreateCalendar} ↗</a>)}
                {step(3, t.gcalStep3,
                  <a href={IMPORT_URL} target="_blank" rel="noreferrer" className={`${btn} bg-indigo-600 text-white`}>{t.gcalOpenImport} ↗</a>)}
              </ol>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.gcalOtherApps}</p>
            </div>
          </details>
          <button onClick={onClose} className="w-full px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold rounded-xl hover:bg-slate-200 dark:hover:bg-slate-600">{t.close}</button>
        </div>
      </div>
    </div>
  );
};
