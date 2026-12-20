import React from 'react';
import type { Announcements } from '../utils/announcements';
import { translations } from '../utils/i18n';
import { Language } from '../types';

/** The announcements printed on the first page of the PDF, collapsed by default. */
export const AnnouncementsPanel: React.FC<{ announcements: Announcements; language: Language }> = ({ announcements, language }) => {
  const t = translations[language];
  const rooms = Object.entries(announcements.rooms);
  if (!announcements.items.length && !rooms.length) return null;
  return (
    <details className="mb-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-900/20 px-4 py-3 text-sm text-slate-700 dark:text-slate-200">
      <summary className="cursor-pointer font-semibold text-amber-800 dark:text-amber-300">
        {t.announcements} ({announcements.items.length})
      </summary>
      <ol className="list-decimal pl-5 mt-3 space-y-2">
        {announcements.items.map((item, i) => <li key={i} className="whitespace-pre-line">{item}</li>)}
      </ol>
      {rooms.length > 0 && (
        <>
          <p className="mt-3 font-semibold">{t.roomNotes}</p>
          <ul className="mt-1 space-y-0.5">
            {rooms.map(([code, name]) => <li key={code}><span className="font-semibold">{code}</span>: {name}</li>)}
          </ul>
        </>
      )}
    </details>
  );
};
