import React from 'react';
import { Exam } from '../types';
import { getGoogleCalendarLink } from '../utils/ics';

interface Props {
  exam: Exam;
  onOpened: (exam: Exam) => void;
  className?: string;
  title?: string;
  children: React.ReactNode;
}

/** Opens Google Calendar with one exam filled in and records that it was opened. */
export const GoogleCalendarLink: React.FC<Props> = ({ exam, onOpened, className, title, children }) => (
  <a href={getGoogleCalendarLink(exam)} target="_blank" rel="noreferrer" className={className} title={title} aria-label={title} onClick={() => onOpened(exam)}>
    {children}
  </a>
);

/** The small calendar icon on the cards; a tick when the exam has already been opened. */
export const CalendarIcon: React.FC<{ added: boolean; className: string }> = ({ added, className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className={`${className} ${added ? 'text-emerald-600 dark:text-emerald-400' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={`M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z${added ? 'M9 16l2 2 4-4' : ''}`} />
  </svg>
);
