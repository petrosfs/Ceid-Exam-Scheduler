import React from 'react';
import { Exam, Language } from '../types';
import type { ProgressCourse } from '../utils/progressImport';
import { translations, fill, formatDate } from '../utils/i18n';

interface Props {
  language: Language;
  courses: ProgressCourse[];
  matched: Map<string, string[]>;
  unmatched: ProgressCourse[];
  examById: (id: string) => Exam | undefined;
  onApply: () => void;
  onCancel: () => void;
}

/** Shows which Progress courses were found in the schedule before selecting them. */
export const ProgressImportModal: React.FC<Props> = ({ language, courses, matched, unmatched, examById, onApply, onCancel }) => {
  const t = translations[language];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl max-w-lg w-full p-6 max-h-[85vh] overflow-y-auto">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">{t.progressTitle}</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
          {fill(t.progressSummary, { total: courses.length, found: matched.size })}
        </p>
        {matched.size > 0 && (
          <ul className="text-sm space-y-1 mb-4">
            {courses.filter(c => matched.has(c.code)).map(c => {
              const ids = matched.get(c.code)!;
              const first = examById(ids[0]);
              return (
                <li key={c.code} className="flex gap-2">
                  <span className="text-emerald-600">✓</span>
                  <span>
                    <span className="font-medium text-slate-800 dark:text-slate-100">{first?.name ?? c.title}</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {' · '}{first ? `${formatDate(first.date, t.locale)} ${first.time}` : ''}
                      {ids.length > 1 ? ` (${fill(t.sessionsCount, { n: ids.length })})` : ''}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {unmatched.length > 0 && (
          <>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{t.progressNotFound}</p>
            <ul className="text-sm space-y-1 mb-4 text-slate-500 dark:text-slate-400">
              {unmatched.map(c => <li key={c.code}>– {c.title} ({c.code})</li>)}
            </ul>
          </>
        )}
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">{t.progressApplyNote}</p>
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold rounded-xl">{t.cancel}</button>
          <button onClick={onApply} disabled={!matched.size} className="flex-1 px-4 py-2 bg-indigo-600 disabled:opacity-50 text-white font-semibold rounded-xl">{t.progressApply}</button>
        </div>
      </div>
    </div>
  );
};
