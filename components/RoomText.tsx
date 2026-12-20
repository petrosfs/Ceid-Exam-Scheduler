import React, { useEffect, useId, useRef, useState } from 'react';
import { roomParts } from '../utils/schedule';
import { findRoom, mapsUrl } from '../data/rooms';
import { translations } from '../utils/i18n';
import { Language } from '../types';

/** A room list; each room with a known location opens a small card with its building and a map link. */
export const RoomText: React.FC<{ room: string; rooms: Record<string, string>; language?: Language }> = ({ room, rooms, language = 'el' }) => {
  const t = translations[language];
  const [open, setOpen] = useState<string | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const id = useId();

  // Close on Escape or a click/tap outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    const onDown = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(null); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [open]);

  return (
    <span ref={root} className="relative">
      {roomParts(room, rooms).map((p, i) => {
        const info = findRoom(p.code);
        const sep = i > 0 ? ', ' : '';
        if (!info) {
          return <React.Fragment key={p.code + i}>{sep}{p.title
            ? <abbr title={p.title} className="cursor-help underline decoration-dotted underline-offset-2">{p.code}</abbr>
            : p.code}</React.Fragment>;
        }
        const url = mapsUrl(info);
        return (
          <React.Fragment key={p.code + i}>
            {sep}
            <button type="button" onClick={() => setOpen(open === p.code ? null : p.code)} aria-expanded={open === p.code} aria-controls={`${id}-${i}`}
              className="underline decoration-dotted underline-offset-2 text-indigo-700 dark:text-indigo-300">
              {p.code}
            </button>
            {open === p.code && (
              <span id={`${id}-${i}`} className="absolute left-0 top-6 z-30 w-64 p-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 shadow-lg text-xs font-normal text-slate-700 dark:text-slate-200 block">
                <span className="block font-semibold text-sm text-slate-900 dark:text-white">{p.title ?? info.name}</span>
                <span className="block mt-0.5">{info.building}{info.floor ? ` · ${info.floor}` : ''}</span>
                <span className="flex flex-wrap gap-3 mt-2">
                  {url && <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-indigo-600 dark:text-indigo-400 underline">{info.lat === undefined ? t.roomSearchMap : t.roomOpenMap}</a>}
                  {info.floorPlanUrl && <a href={info.floorPlanUrl} target="_blank" rel="noreferrer" className="font-semibold text-indigo-600 dark:text-indigo-400 underline">{t.roomFloorPlan}</a>}
                </span>
                {!url && <span className="block mt-2 text-slate-500">{t.roomNoLocation}</span>}
              </span>
            )}
          </React.Fragment>
        );
      })}
    </span>
  );
};
