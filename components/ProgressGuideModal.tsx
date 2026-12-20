import React, { useEffect } from 'react';
import { translations } from '../utils/i18n';
import { Language } from '../types';

interface Props {
  language: Language;
  onFile: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onClose: () => void;
}

/** Step-by-step help for getting the export out of Progress, with the file picker right there for those who have it. */
export const ProgressGuideModal: React.FC<Props> = ({ language, onFile, onClose }) => {
  const t = translations[language];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="progress-guide-title" onClick={e => e.stopPropagation()}
        className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 mb-1">
          <h3 id="progress-guide-title" className="text-lg font-bold text-slate-900 dark:text-white">{t.progressGuideTitle}</h3>
          <button onClick={onClose} aria-label={t.cancel} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-xl leading-none">×</button>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">{t.progressGuideIntro}</p>

        <ol className="list-decimal pl-5 space-y-2 text-sm text-slate-700 dark:text-slate-200 mb-4">
          <li>
            {t.progressStep1}{' '}
            <a href="https://progress.upatras.gr/" target="_blank" rel="noreferrer" className="font-semibold text-indigo-600 dark:text-indigo-400 underline">
              {t.progressOpen} ↗
            </a>
          </li>
          <li>{t.progressStep2}</li>
          <li>{t.progressStep3}</li>
          <li>{t.progressStep4}</li>
          <li>{t.progressStep5}</li>
        </ol>

        <label className="relative flex items-center justify-center w-full px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl cursor-pointer">
          {t.progressChooseFile}
          <input type="file" accept=".xls,.tsv,.txt,text/plain,text/tab-separated-values,application/vnd.ms-excel"
            onChange={onFile} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
        </label>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">{t.progressPrivacy}</p>
      </div>
    </div>
  );
};
