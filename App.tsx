import React, { useRef, useState, useMemo, useEffect } from 'react';
import { downloadICS } from './utils/ics';
import { Exam, ExamWithSelection, UploadStatus, CourseCategory, Language, Theme } from './types';
import { ExamList } from './components/ExamList';
import { CalendarView } from './components/CalendarView';
import { PrintView } from './components/PrintView';
import { GoogleCalendarModal } from './components/GoogleCalendarModal';
import { translations, toGreekUpperCase, formatDate, fill } from './utils/i18n';
import { findConflicts, studyGaps, isMyCourse, updateMyCourses, diffSchedules, ExamChange, matchesSearch, matchesSemester, chooseSession, groupSessions, isCourseOn, setSelection } from './utils/schedule';
import { carryChoices } from './utils/carryChoices';
import { restoreExams as restoreSaved, restoreAnnouncements } from './utils/restore';
import { AnnouncementsPanel } from './components/AnnouncementsPanel';
import { emptyAnnouncements, type Announcements } from './utils/announcements';
import { ProgressImportModal } from './components/ProgressImportModal';
import { ProgressGuideModal } from './components/ProgressGuideModal';
import { parseProgressExport, pendingCourses, matchCourses, progressKeys, type ProgressCourse } from './utils/progressImport';
import { parseLatestJson, shouldOfferUpdate, sha256Hex, type LatestSchedule } from './utils/latestSchedule';
import { byDate, calendarState, markOpened, markSaved, undoOpened, restoreCalendarLog, type CalendarLog } from './utils/gcalProgress';
import { load, save, remove, KEYS } from './utils/storage';

type SortField = 'date' | 'name' | 'semester';
type SortOrder = 'asc' | 'desc';
type View = 'list' | 'calendar';

const DEFAULT_REMINDERS = [60]; // 1 hour by default
const LOW_COUNT_THRESHOLD = 20;

const initialLanguage = (): Language => (load<string>(KEYS.language) === 'en' ? 'en' : 'el');

interface ErrorBoundaryState { hasError: boolean; error: any }

// Catches render crashes (most likely corrupted saved data) and offers a reset.
class ErrorBoundary extends React.Component<{ children?: React.ReactNode }, ErrorBoundaryState> {
  declare props: { children?: React.ReactNode };
  public state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: any): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error', error, errorInfo);
  }

  handleReset = () => {
    remove(KEYS.exams);
    remove(KEYS.theme);
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children || null;
    const t = translations[initialLanguage()];
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-6 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-sans">
        <div className="bg-white dark:bg-slate-800 p-8 rounded-2xl shadow-xl max-w-md w-full text-center border border-slate-200 dark:border-slate-700">
          <h1 className="text-xl font-bold mb-2">{t.crashTitle}</h1>
          <p className="mb-6 text-sm text-slate-500 dark:text-slate-400">{t.crashDesc}</p>
          {this.state.error && (
            <div className="bg-slate-100 dark:bg-slate-900/50 p-3 rounded-lg text-xs font-mono text-left mb-6 overflow-auto max-h-32 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
              {this.state.error.message || String(this.state.error)}
            </div>
          )}
          <button onClick={this.handleReset} className="w-full px-4 py-3 bg-indigo-600 text-white font-semibold rounded-xl hover:bg-indigo-700 transition">
            {t.crashReset}
          </button>
        </div>
      </div>
    );
  }
}

const restoreExams = (raw: unknown) => restoreSaved(raw, DEFAULT_REMINDERS);

const stripSelection = (list: ExamWithSelection[]): Exam[] =>
  list.map(({ selected, awaitingSlot, reminders, ...e }) => e);

function AppContent() {
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const [status, setStatus] = useState<UploadStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exams, setExams] = useState<ExamWithSelection[]>([]);
  const [pendingExams, setPendingExams] = useState<ExamWithSelection[]>([]);
  const [unnamedExams, setUnnamedExams] = useState<ExamWithSelection[]>([]);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showUnnamedModal, setShowUnnamedModal] = useState(false);
  const [showGcal, setShowGcal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilters, setActiveFilters] = useState<CourseCategory[]>([]);
  const [semesterFilter, setSemesterFilter] = useState('');
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [progressCourses, setProgressCourses] = useState<Set<string>>(() => {
    const saved = load<string[]>(KEYS.progressCourses);
    return new Set(Array.isArray(saved) ? saved : []);
  });
  const [showProgressOnly, setShowProgressOnly] = useState(false);
  const [showProgressMissing, setShowProgressMissing] = useState(false);
  const [gcalLog, setGcalLog] = useState<CalendarLog>(() => restoreCalendarLog(load(KEYS.gcalLog)));
  const [view, setView] = useState<View>('list');
  const [foundCount, setFoundCount] = useState(0);
  const [globalReminder, setGlobalReminder] = useState<number>(60);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  const [myCourses, setMyCourses] = useState<Set<string>>(() => new Set(load<string[]>(KEYS.myCourses) ?? []));
  const [autoSelected, setAutoSelected] = useState(0);
  const [changes, setChanges] = useState<ExamChange[] | null>(null);
  const [announcements, setAnnouncements] = useState<Announcements>(() => restoreAnnouncements(load(KEYS.announcements)));
  const [latest, setLatest] = useState<LatestSchedule | null>(null);
  const pendingMeta = useRef<{ announcements: Announcements; sha: string | null } | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [showProgressGuide, setShowProgressGuide] = useState(false);
  const [progressImport, setProgressImport] = useState<{ courses: ProgressCourse[]; matched: Map<string, string[]>; unmatched: ProgressCourse[] } | null>(null);
  const [loadedSha, setLoadedSha] = useState<string | null>(() => load<string>(KEYS.lastScheduleSha));

  // The newest schedule published on ceid.upatras.gr (copied to schedules/ by a GitHub Action). Optional.
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}schedules/latest.json`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => setLatest(parseLatestJson(j)))
      .catch(() => setLatest(null));
  }, []);
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = load<string>(KEYS.theme);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const t = translations[language];

  // Theme
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    save(KEYS.theme, theme);
  }, [theme]);

  // Language
  useEffect(() => {
    document.documentElement.lang = language;
    save(KEYS.language, language);
  }, [language]);

  // Restore the last schedule once on start
  useEffect(() => {
    const restored = restoreExams(load(KEYS.exams));
    if (restored.length) {
      setExams(restored);
      setStatus('success');
      // A phone may have closed the page while the calendar was open: ask again if the exam was saved.
      if (restored.some(e => calendarState(gcalLog, e).state === 'opened')) setShowGcal(true);
    }
  }, []);

  // Persist the schedule and "my courses" whenever the selection changes
  useEffect(() => {
    if (status === 'success' && exams.length > 0) {
      save(KEYS.exams, exams);
      save(KEYS.choices, exams);
      setMyCourses(prev => {
        const next = updateMyCourses(prev, exams);
        save(KEYS.myCourses, [...next]);
        return next;
      });
    } else if (status === 'idle') {
      remove(KEYS.exams);
    }
  }, [exams, status]);

  // ---------- derived data ----------

  const semesters = useMemo(
    () => [...new Set<string>(exams.map(e => e.semester).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'el', { numeric: true })),
    [exams],
  );
  const hasUnknownCategory = exams.some(e => e.category === CourseCategory.UNKNOWN);
  const categoryChips = Object.values(CourseCategory).filter(c => c !== CourseCategory.UNKNOWN || hasUnknownCategory);

  // The "From Progress" filter needs courses of this schedule that came from a Progress import; without them it explains why.
  const hasProgressCourses = useMemo(() => exams.some(e => isMyCourse(e, progressCourses)), [exams, progressCourses]);
  const progressOnly = showProgressOnly && hasProgressCourses;

  const filteredExams = useMemo(() => {
    const filtered = exams.filter(exam => {
      return matchesSearch(exam, searchQuery)
        && (activeFilters.length === 0 || activeFilters.includes(exam.category))
        && matchesSemester(exam, semesterFilter)
        && (!showSelectedOnly || exam.selected || exam.awaitingSlot)
        && (!progressOnly || isMyCourse(exam, progressCourses));
    });
    return filtered.sort((a, b) => {
      let c = 0;
      if (sortField === 'date') c = (a.date + a.time).localeCompare(b.date + b.time);
      else if (sortField === 'name') c = a.name.localeCompare(b.name, language === 'el' ? 'el' : 'en');
      else c = a.semester.localeCompare(b.semester, undefined, { numeric: true });
      return sortOrder === 'asc' ? c : -c;
    });
  }, [exams, searchQuery, activeFilters, semesterFilter, showSelectedOnly, progressOnly, progressCourses, sortField, sortOrder, language]);

  const selectedExams = useMemo(() => exams.filter(e => e.selected), [exams]);
  const selectedCount = selectedExams.length;
  const inCalendarCount = selectedExams.filter(e => calendarState(gcalLog, e).state === 'added').length;
  const awaitingNames = useMemo(
    () => groupSessions(exams.filter(e => e.awaitingSlot)).map(({ sessions: [e] }) => e.code ? `${e.name} (${e.code})` : e.name),
    [exams]);
  const askingExam = useMemo(() => byDate(exams).find(e => calendarState(gcalLog, e).state === 'opened'), [exams, gcalLog]);
  const conflicts = useMemo(() => findConflicts(exams), [exams]);
  const gaps = useMemo(() => studyGaps(exams), [exams]);
  const nameById = useMemo(() => new Map(exams.map(e => [e.id, e.name])), [exams]);

  // Exams in the current list that were changed or added since the previous PDF
  const changedIds = useMemo(() => {
    const ids = new Set<string>();
    if (!changes) return ids;
    for (const c of changes) {
      if (!c.after) continue;
      const match = exams.find(e => e.date === c.after!.date && e.time === c.after!.time && e.name === c.after!.name);
      if (match) ids.add(match.id);
    }
    return ids;
  }, [changes, exams]);

  // ---------- import ----------

  const toSelectable = (list: Exam[]): ExamWithSelection[] =>
    list.map(e => ({ ...e, selected: true, reminders: DEFAULT_REMINDERS, category: e.category || CourseCategory.UNKNOWN }));

  // Applies "my courses", compares with the previous PDF and shows the result.
  const commitImport = (list: ExamWithSelection[]) => {
    if (pendingMeta.current) {
      const { announcements: a, sha } = pendingMeta.current;
      setAnnouncements(a);
      save(KEYS.announcements, a);
      setLoadedSha(sha);
      if (sha) save(KEYS.lastScheduleSha, sha); else remove(KEYS.lastScheduleSha);
      pendingMeta.current = null;
    }
    const previous = load<{ exams: Exam[] }>(KEYS.lastImport);
    const diff = previous?.exams?.length ? diffSchedules(previous.exams, stripSelection(list)) : null;
    setChanges(diff);
    save(KEYS.lastImport, { savedAt: new Date().toISOString(), exams: stripSelection(list) });

    // Pre-select the courses chosen in earlier schedules; if none match (or all do), keep everything selected.
    const matches = myCourses.size ? list.filter(e => isMyCourse(e, myCourses)).length : 0;
    const useMine = matches > 0 && matches < list.length;
    const wanted = (e: ExamWithSelection) => !useMine || isMyCourse(e, myCourses);
    // Another version of the same exam period (diff is null otherwise): keep everything the student had set.
    const choices = diff ? restoreExams(load(KEYS.choices)) : [];
    const finalList = choices.length ? carryChoices(list, choices, previous!.exams, wanted) : setSelection(list, wanted);
    const courses = groupSessions(finalList);
    const kept = courses.filter(g => isCourseOn(g.sessions)).length;
    setAutoSelected(kept < courses.length ? kept : 0);
    setExams(finalList);
    setSearchQuery('');
    setSemesterFilter('');
    setActiveFilters([]);
    setStatus('success');
  };

  // Last check before showing: warn when suspiciously few exams were found.
  const finishImport = (list: ExamWithSelection[]) => {
    setFoundCount(list.length);
    setPendingExams(list);
    if (list.length < LOW_COUNT_THRESHOLD) {
      setStatus('confirming');
      setShowConfirmModal(true);
    } else {
      commitImport(list);
    }
  };

  /** Reads a schedule PDF locally (nothing is uploaded) and starts the import. */
  const importPdfData = async (getData: () => Promise<ArrayBuffer>, knownSha?: string) => {
    setStatus('parsing');
    setAnalysisProgress(0);
    setErrorMessage(null);

    try {
      // pdf.js is only downloaded at this point (dynamic import).
      const [{ parseSchedulePdf }, data] = await Promise.all([import('./utils/importPdf'), getData()]);
      const sha = knownSha ?? await sha256Hex(data);
      const result = await parseSchedulePdf(data, f => setAnalysisProgress(f * 100));

      if (result.exams.length === 0 && result.unnamed.length === 0) throw new Error(t.noExamsInFile);
      // Kept aside until the student confirms the import (commitImport).
      pendingMeta.current = { announcements: result.announcements, sha };

      const named = toSelectable(result.exams);
      if (result.unnamed.length > 0) {
        setPendingExams(named);
        setUnnamedExams(toSelectable(result.unnamed.map(e => ({ ...e, name: t.unknownCourse, unnamed: true }))));
        setStatus('confirming');
        setShowUnnamedModal(true);
      } else {
        finishImport(named);
      }
    } catch (error: any) {
      console.error(error);
      setStatus('error');
      setErrorMessage(error?.message || 'Unknown error occurred');
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) importPdfData(() => file.arrayBuffer());
  };

  // Progress → Ακαδημαϊκό Έργο → Export: read locally, select the student's pending courses.
  const handleProgressFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setShowProgressGuide(false);
    try {
      const all = parseProgressExport(await file.arrayBuffer());
      if (!all.length) {
        setProgressError(t.progressWrongFile);
        return;
      }
      setProgressError(null);
      const courses = pendingCourses(all);
      const { matched, unmatched } = matchCourses(courses, exams);
      setProgressImport({ courses, matched, unmatched });
    } catch {
      setProgressError(t.progressWrongFile);
    }
  };

  const applyProgressImport = () => {
    if (!progressImport) return;
    const ids = new Set([...progressImport.matched.values()].flat());
    setExams(prev => setSelection(prev, e => ids.has(e.id)));
    const keys = progressKeys(progressImport.matched, exams);
    setProgressCourses(new Set(keys));
    save(KEYS.progressCourses, keys);
    setProgressImport(null);
  };

  const loadLatest = () => {
    if (!latest) return;
    importPdfData(async () => {
      const res = await fetch(`${import.meta.env.BASE_URL}schedules/${latest.file}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(t.latestLoadFailed);
      return res.arrayBuffer();
    }, latest.sha256);
  };

  const handleUnnamedChoice = (include: boolean) => {
    setShowUnnamedModal(false);
    const list = include ? [...pendingExams, ...unnamedExams] : pendingExams;
    setUnnamedExams([]);
    finishImport(list);
  };

  const handleConfirmCount = (confirmed: boolean) => {
    setShowConfirmModal(false);
    if (confirmed) commitImport(pendingExams);
    else {
      pendingMeta.current = null;
      setStatus('idle');
    }
    setPendingExams([]);
  };

  const clearData = () => {
    setStatus('idle');
    setExams([]);
    setPendingExams([]);
    setErrorMessage(null);
    setSearchQuery('');
    setFoundCount(0);
    setChanges(null);
    setAutoSelected(0);
    setAnnouncements(emptyAnnouncements());
    remove(KEYS.exams);
    remove(KEYS.announcements);
  };

  // ---------- edits ----------

  const toggleSelect = (id: string) => setExams(prev => chooseSession(prev, id));
  const setSelected = (ids: string[], selected: boolean) => {
    const set = new Set(ids);
    setExams(prev => setSelection(prev, e => set.has(e.id) ? selected : e.selected || !!e.awaitingSlot));
  };
  const updateExamDuration = (id: string, duration: number) => setExams(prev => prev.map(e => e.id === id ? { ...e, duration } : e));
  const updateExamReminders = (id: string, reminders: number[]) => setExams(prev => prev.map(e => e.id === id ? { ...e, reminders } : e));

  const handleGlobalReminderChange = (minutes: number) => {
    setGlobalReminder(minutes);
    setExams(prev => prev.map(e => ({ ...e, reminders: minutes === 0 ? [] : [minutes] })));
  };

  // A course counts as selected with one date chosen (or still to be chosen).
  const allShownSelected = filteredExams.length > 0
    && groupSessions(filteredExams).every(g => isCourseOn(g.sessions));
  const toggleSelectAll = () => {
    setSelected(filteredExams.map(e => e.id), !allShownSelected);
  };

  const selectEverything = () => {
    setExams(prev => setSelection(prev, () => true));
    setAutoSelected(0);
  };

  // Forget the remembered courses and go back to the default (everything selected).
  const forgetMyCourses = () => {
    setMyCourses(new Set());
    save(KEYS.myCourses, []);
    setProgressCourses(new Set());
    remove(KEYS.progressCourses);
    selectEverything();
  };

  const toggleFilter = (category: CourseCategory) =>
    setActiveFilters(prev => prev.includes(category) ? prev.filter(c => c !== category) : [...prev, category]);

  // Saved at once (a phone may switch to the calendar app right away), but shown only after the browser has followed
  // the link: re-rendering during the click would point the "Next" link to the following exam.
  const handleCalendarOpened = (exam: Exam) => {
    const next = markOpened(gcalLog, exam);
    save(KEYS.gcalLog, next);
    setTimeout(() => {
      setGcalLog(next);
      if (calendarState(next, exam).state === 'opened') setShowGcal(true); // the question is waiting when the student comes back
    }, 0);
  };
  const handleCalendarSaved = (list: Exam[]) => {
    const next = list.reduce(markSaved, gcalLog);
    save(KEYS.gcalLog, next);
    setGcalLog(next);
  };
  const handleCalendarUndo = (exam: Exam) => {
    const next = undoOpened(gcalLog, exam);
    save(KEYS.gcalLog, next);
    setGcalLog(next);
  };

  const handleExport = () => downloadICS(selectedExams);

  // ---------- render ----------

  const renderUpload = () => (
    <div className="max-w-xl mx-auto mt-20 text-center px-4">
      <div className="bg-white dark:bg-slate-800 p-10 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-700 transition-colors">
        <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-indigo-600 dark:text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white mb-2">{t.uploadTitle}</h2>
        <p className="text-slate-500 dark:text-slate-400 mb-8 whitespace-pre-line">{t.uploadDesc}</p>

        {latest && (
          <div className="mb-6 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 text-left">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">{t.latestAvailable}</p>
            <p className="font-semibold text-slate-800 dark:text-white mt-1">{latest.title}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {fill(t.latestMeta, { date: formatDate(latest.postDate, t.locale), n: latest.examCount })} ·{' '}
              <a href={latest.postUrl} target="_blank" rel="noreferrer" className="underline">{t.latestSource}</a>
            </p>
            <button onClick={loadLatest} className="mt-3 px-5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm">
              {t.latestLoad}
            </button>
          </div>
        )}
        {latest && <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">{t.latestOrUpload}</p>}

        <label className="relative inline-flex items-center justify-center px-8 py-4 font-semibold text-white transition-all duration-200 bg-indigo-600 rounded-full hover:bg-indigo-700 hover:shadow-lg hover:-translate-y-0.5 cursor-pointer overflow-hidden dark:bg-indigo-500 dark:hover:bg-indigo-600">
          <span className="relative z-10 flex items-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
            </svg>
            {t.selectFile}
          </span>
          <input type="file" accept="application/pdf" onChange={handleFileUpload} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
        </label>

        {status === 'error' && (
          <div className="mt-6 p-4 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 rounded-lg text-sm border border-red-100 dark:border-red-900/30">
            <p className="font-semibold mb-1">{t.error}</p>
            {errorMessage && <p className="opacity-80 text-xs font-mono wrap-break-word">{errorMessage}</p>}
          </div>
        )}
      </div>
      <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">{t.version} {__APP_VERSION__}</p>
    </div>
  );

  const renderLoading = () => (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
      <div className="relative w-24 h-24 mb-6 flex items-center justify-center">
        <div className="absolute top-0 left-0 w-full h-full border-4 border-indigo-100 dark:border-slate-700 rounded-full"></div>
        <div className="absolute top-0 left-0 w-full h-full border-4 border-indigo-600 dark:border-indigo-400 rounded-full border-t-transparent animate-spin"></div>
        <div className="text-indigo-600 dark:text-indigo-400 font-bold text-lg">{Math.round(analysisProgress)}%</div>
      </div>
      <h3 className="text-xl font-semibold text-slate-800 dark:text-white">{t.analyzingTitle}</h3>
      <p className="text-slate-500 dark:text-slate-400 mt-2">{t.analyzingDesc}</p>
    </div>
  );

  const changeLabel = (c: ExamChange) => ({
    moved: t.changeMoved, room: t.changeRoom, duration: t.changeDuration, added: t.changeAdded, removed: t.changeRemoved,
  })[c.kind];
  const describe = (e?: Exam) => e ? `${formatDate(e.date, t.locale)} ${e.time} · ${e.room}` : '';

  const offerUpdate = shouldOfferUpdate(latest, loadedSha, exams.map(e => e.date));

  const renderNotices = () => {
    const conflictCount = [...conflicts.keys()].length;
    return (
      <div className="space-y-3 mb-6">
        {progressError && (
          <div role="alert" className="p-3 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/20 text-sm text-red-800 dark:text-red-200 flex items-start gap-3">
            <span className="grow">{progressError}</span>
            <button onClick={() => setProgressError(null)} aria-label="×" className="font-bold">×</button>
          </div>
        )}
        {offerUpdate && latest && (
          <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-900/20 text-sm text-emerald-900 dark:text-emerald-100 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>{fill(t.latestNewer, { title: latest.title })}</span>
            <button onClick={loadLatest} className="font-semibold underline">{t.latestLoad}</button>
          </div>
        )}
        {showProgressMissing && !hasProgressCourses && (
          <div role="status" className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50 dark:bg-indigo-900/20 text-sm text-indigo-900 dark:text-indigo-100 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="flex-1 min-w-48">{progressCourses.size ? t.progressNoneHere : t.progressNoFile}</span>
            <button onClick={() => { setShowProgressMissing(false); setShowProgressGuide(true); }} className="font-semibold underline">{t.progressButton}</button>
            <button onClick={() => setShowProgressMissing(false)} className="opacity-70" aria-label={t.hide}>✕</button>
          </div>
        )}
        {awaitingNames.length > 0 && (
          <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 text-sm text-amber-900 dark:text-amber-100">
            {fill(t.oralAwaitingBanner, { names: awaitingNames.join(', ') })}
          </div>
        )}
        {conflictCount > 0 && (
          <div className="p-3 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/20 text-sm text-red-800 dark:text-red-200">
            {fill(t.conflictsBanner, { n: conflictCount })}
          </div>
        )}
        {autoSelected > 0 && (
          <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50 dark:bg-indigo-900/20 text-sm text-indigo-900 dark:text-indigo-100 flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="flex-1 min-w-48">{fill(t.myCoursesApplied, { n: autoSelected })}</span>
            <button onClick={selectEverything} className="font-semibold underline">{t.myCoursesSelectAll}</button>
            <button onClick={forgetMyCourses} className="font-semibold underline">{t.myCoursesForget}</button>
            <button onClick={() => setAutoSelected(0)} className="opacity-70" aria-label={t.hide}>✕</button>
          </div>
        )}
        {changes && (
          <div className="p-3 rounded-xl border border-orange-200 dark:border-orange-900/50 bg-orange-50 dark:bg-orange-900/20 text-sm text-orange-900 dark:text-orange-100">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="font-semibold">{changes.length ? t.changesTitle : t.changesNone}</span>
              <button onClick={() => setChanges(null)} className="opacity-70" aria-label={t.hide}>✕</button>
            </div>
            {changes.length > 0 && (
              <ul className="space-y-1 max-h-48 overflow-auto">
                {changes.map((c, i) => (
                  <li key={i}>
                    <span className="font-semibold">{changeLabel(c)}:</span> {(c.after ?? c.before)!.name}
                    {' — '}
                    {c.before && c.after ? <>{describe(c.before)} → {describe(c.after)}</> : describe(c.after ?? c.before)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    );
  };

  const chipClass = (active: boolean, color = 'indigo') => `px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${active
    ? (color === 'blue' ? 'bg-blue-600 text-white shadow-md dark:bg-blue-500' : 'bg-indigo-600 text-white shadow-md dark:bg-indigo-500')
    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'}`;

  const renderDashboard = () => (
    <div className="pb-28">
      <div className="md:sticky top-0 z-30 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-xs py-4 mb-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row gap-4 items-center justify-between">
            <div className="relative w-full lg:w-80">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-slate-400 dark:text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <input
                type="text"
                placeholder={t.searchPlaceholder}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="block w-full pl-10 pr-3 py-2.5 border border-slate-200 dark:border-slate-700 rounded-lg leading-5 bg-slate-50 dark:bg-slate-800 placeholder-slate-400 dark:placeholder-slate-500 text-slate-900 dark:text-white focus:outline-hidden focus:bg-white dark:focus:bg-slate-800 focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex flex-wrap gap-2 justify-center items-center">
              <button onClick={() => setShowSelectedOnly(!showSelectedOnly)} className={`${chipClass(showSelectedOnly, 'blue')} flex items-center gap-2`}>
                <span className={`w-2 h-2 rounded-full ${showSelectedOnly ? 'bg-white' : 'bg-slate-300 dark:bg-slate-600'}`}></span>
                {t.filterSelected}
              </button>
              <button
                onClick={() => { if (hasProgressCourses) setShowProgressOnly(!progressOnly); else setShowProgressMissing(true); }}
                aria-pressed={progressOnly}
                className={`${chipClass(progressOnly, 'blue')} flex items-center gap-2`}
              >
                <span className={`w-2 h-2 rounded-full ${progressOnly ? 'bg-white' : 'bg-slate-300 dark:bg-slate-600'}`}></span>
                {t.filterProgress}
              </button>
              <div className="w-px h-8 bg-slate-200 dark:bg-slate-700 mx-1 hidden md:block"></div>
              {categoryChips.map(category => (
                <button key={category} onClick={() => toggleFilter(category)} className={chipClass(activeFilters.includes(category))}>
                  {toGreekUpperCase(category === CourseCategory.UNKNOWN ? t.noCategory : category)}
                </button>
              ))}
              <select
                value={semesterFilter}
                onChange={e => setSemesterFilter(e.target.value)}
                aria-label={t.semester}
                className="px-3 py-1.5 rounded-lg text-sm font-medium bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
              >
                <option value="">{t.allSemesters}</option>
                {semesters.map(s => <option key={s} value={s}>{/^\d+$/.test(s) ? `${s}ο ${t.semester}` : s}</option>)}
              </select>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between mt-4 text-sm text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3 gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <button onClick={toggleSelectAll} className="font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800">
                {allShownSelected ? t.deselectAll : t.selectAll}
              </button>
              <span className="text-slate-300 dark:text-slate-600">|</span>
              <button onClick={() => setShowProgressGuide(true)} className="font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-800">
                {t.progressButton}
              </button>
              <span className="text-slate-300 dark:text-slate-600">|</span>
              <span>{filteredExams.length} {t.examsShown}</span>
              <span className="text-slate-300 dark:text-slate-600">|</span>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                {(['list', 'calendar'] as View[]).map(v => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    className={`px-3 py-1 text-xs font-semibold ${view === v ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                  >
                    {v === 'list' ? t.viewList : t.viewCalendar}
                  </button>
                ))}
              </div>
              <button onClick={() => window.print()} className="px-3 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300" disabled={selectedCount === 0}>
                {t.print}
              </button>
              <span className="text-[10px] text-slate-500 dark:text-slate-400" title={`${t.version} ${__APP_VERSION__}`}>v{__APP_VERSION__}</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
              <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider hidden sm:inline">{t.sortBy}</label>
                <select value={sortField} onChange={e => setSortField(e.target.value as SortField)} className="bg-transparent text-slate-700 dark:text-slate-200 font-medium text-sm focus:outline-hidden cursor-pointer">
                  <option value="date" className="dark:bg-slate-800">{t.sortDate}</option>
                  <option value="name" className="dark:bg-slate-800">{t.sortName}</option>
                  <option value="semester" className="dark:bg-slate-800">{t.sortSemester}</option>
                </select>
                <button onClick={() => setSortOrder(o => o === 'asc' ? 'desc' : 'asc')} className="p-1 rounded-sm text-slate-500 hover:text-indigo-600" aria-label={t.sortBy}>
                  {sortOrder === 'asc' ? '↑' : '↓'}
                </button>
              </div>
              <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider hidden sm:inline">{t.setAllReminders}</label>
                <select value={globalReminder} onChange={e => handleGlobalReminderChange(Number(e.target.value))} className="bg-transparent text-slate-700 dark:text-slate-200 font-medium text-sm focus:outline-hidden cursor-pointer">
                  <option value={0} className="dark:bg-slate-800">{t.reminderNone}</option>
                  <option value={15} className="dark:bg-slate-800">{t.reminder15m}</option>
                  <option value={30} className="dark:bg-slate-800">{t.reminder30m}</option>
                  <option value={60} className="dark:bg-slate-800">{t.reminder1h}</option>
                  <option value={120} className="dark:bg-slate-800">{t.reminder2h}</option>
                  <option value={1440} className="dark:bg-slate-800">{t.reminder1d}</option>
                  <option value={2880} className="dark:bg-slate-800">{t.reminder2d}</option>
                </select>
              </div>
              <div className="font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 px-3 py-1.5 rounded-md hidden md:block">
                {selectedCount} {t.selected}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {renderNotices()}
        <AnnouncementsPanel announcements={announcements} language={language} />
        {view === 'list' ? (
          <ExamList
            exams={filteredExams}
            onToggleSelect={toggleSelect}
            onSetSelected={setSelected}
            onUpdateDuration={updateExamDuration}
            onUpdateReminders={updateExamReminders}
            language={language}
            conflicts={conflicts}
            changedIds={changedIds}
            gaps={gaps}
            nameOf={id => nameById.get(id) ?? ''}
            isInCalendar={e => calendarState(gcalLog, e).state === 'added'}
            onCalendarOpened={handleCalendarOpened}
            rooms={announcements.rooms}
          />
        ) : (
          <CalendarView exams={selectedExams} conflicts={conflicts} gaps={gaps} language={language} />
        )}
      </div>

      {selectedCount > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 w-full px-4 md:w-auto">
          <div className="flex flex-row gap-2 bg-white/10 backdrop-blur-md p-1.5 rounded-3xl shadow-2xl border border-white/20">
            <button onClick={handleExport} className="flex-1 flex items-center justify-center gap-2 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 sm:px-6 py-3 rounded-2xl hover:scale-[1.02] transition-all">
              <span className="font-semibold whitespace-nowrap text-sm sm:text-base">{t.downloadICS}</span>
              <span className="bg-white/20 dark:bg-slate-900/10 text-[10px] px-1.5 py-0.5 rounded-full">{selectedCount}</span>
            </button>
            <button onClick={() => setShowGcal(true)} className="flex-1 flex items-center justify-center gap-2 bg-indigo-600 dark:bg-indigo-500 text-white px-3 sm:px-6 py-3 rounded-2xl hover:scale-[1.02] transition-all">
              <svg xmlns="http://www.w3.org/2000/svg" className={`h-5 w-5 ${inCalendarCount > 0 ? 'hidden sm:block' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <span className="font-semibold whitespace-nowrap text-sm sm:text-base">{t.addToGCal}</span>
              {inCalendarCount > 0 && <span className="bg-white/20 text-[10px] px-1.5 py-0.5 rounded-full">{inCalendarCount}/{selectedCount}</span>}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="min-h-screen bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 transition-colors font-sans print:hidden">
        <nav className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between gap-2 h-16">
              <button onClick={clearData} className="flex items-center gap-2 sm:gap-3 min-w-0 hover:opacity-80 transition-opacity cursor-pointer group" aria-label="Home">
                <div className="shrink-0 p-2 bg-indigo-600 dark:bg-indigo-500 rounded-lg text-white shadow-lg shadow-indigo-200 dark:shadow-none group-hover:scale-105 transition-transform">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
                <div className="text-left min-w-0">
                  <h1 className="text-base sm:text-xl font-bold truncate bg-clip-text text-transparent bg-linear-to-r from-indigo-600 to-violet-600 dark:from-indigo-400 dark:to-violet-400">{t.appTitle}</h1>
                  <p className="text-[9px] sm:text-[10px] text-slate-500 dark:text-slate-400 uppercase sm:tracking-widest font-semibold truncate">{toGreekUpperCase(t.university)}</p>
                </div>
              </button>
              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                <button onClick={() => setTheme(p => p === 'light' ? 'dark' : 'light')} className="p-2 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg" title={t.toggleTheme} aria-label={t.toggleTheme}>
                  {theme === 'light' ? (
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" /></svg>
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
                  )}
                </button>
                <button onClick={() => setLanguage(l => l === 'el' ? 'en' : 'el')} className="px-3 py-1 text-sm font-semibold rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700">
                  {language === 'el' ? 'EN' : 'EL'}
                </button>
                {(status === 'success' || status === 'confirming') && (
                  <button onClick={clearData} className="px-3 py-1 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg font-medium">
                    {t.uploadNewShort}
                  </button>
                )}
              </div>
            </div>
          </div>
        </nav>

        <main>
          {(status === 'idle' || status === 'error') && renderUpload()}
          {status === 'parsing' && renderLoading()}

          {status === 'confirming' && showConfirmModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
              <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-700 text-center">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">{t.lowCountTitle}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 whitespace-pre-line">{fill(t.lowCountDesc, { count: foundCount })}</p>
                <div className="flex gap-3">
                  <button onClick={() => handleConfirmCount(false)} className="flex-1 px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold rounded-xl">{t.tryAgain}</button>
                  <button onClick={() => handleConfirmCount(true)} className="flex-1 px-4 py-2 bg-indigo-600 text-white font-semibold rounded-xl">{t.continue}</button>
                </div>
              </div>
            </div>
          )}

          {showProgressGuide && (
            <ProgressGuideModal language={language} onFile={handleProgressFile} onClose={() => setShowProgressGuide(false)} />
          )}
          {progressImport && (
            <ProgressImportModal
              language={language}
              courses={progressImport.courses}
              matched={progressImport.matched}
              unmatched={progressImport.unmatched}
              examById={id => exams.find(e => e.id === id)}
              onApply={applyProgressImport}
              onCancel={() => setProgressImport(null)}
            />
          )}
          {status === 'confirming' && showUnnamedModal && (
            <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
              <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-700 text-center">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">{t.unnamedTitle}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-4 whitespace-pre-line">{fill(t.unnamedDesc, { count: unnamedExams.length })}</p>
                <ul className="text-xs text-left text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-700/50 p-3 rounded-lg border border-slate-200 dark:border-slate-700 mb-6 max-h-40 overflow-auto space-y-1">
                  {unnamedExams.map(e => <li key={e.id}>{formatDate(e.date, t.locale)} · {e.time} · {e.room} · {e.semester}</li>)}
                </ul>
                <div className="flex gap-3">
                  <button onClick={() => handleUnnamedChoice(false)} className="flex-1 px-4 py-2 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold rounded-xl">{t.unnamedSkip}</button>
                  <button onClick={() => handleUnnamedChoice(true)} className="flex-1 px-4 py-2 bg-indigo-600 text-white font-semibold rounded-xl">{t.unnamedInclude}</button>
                </div>
              </div>
            </div>
          )}

          {status === 'success' && renderDashboard()}
        </main>
      </div>

      {status === 'success' && <PrintView exams={selectedExams} language={language} />}
      {showGcal && (
        <GoogleCalendarModal exams={selectedExams} asking={askingExam} log={gcalLog} language={language} onOpened={handleCalendarOpened} onSaved={handleCalendarSaved} onUndo={handleCalendarUndo} onDownload={list => downloadICS(exams.filter(e => list.some(x => x.id === e.id)))} onClose={() => setShowGcal(false)} />
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
