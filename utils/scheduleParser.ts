// Parses CEID exam schedules (exported from aSc Timetables) from plain page data.
// No AI and no server: the grid is reconstructed from the text positions and the drawn lines.
import { Exam, CourseCategory } from '../types';
import { Announcements, emptyAnnouncements, isAnnouncementsPage, pageLines, parseAnnouncements } from './announcements';
import { codeTokens, normalizeCode } from './schedule';

export interface TextItem { str: string; x: number; y: number; w: number; size: number }
export interface HSeg { x0: number; x1: number; y: number }
/** One PDF page: size, text pieces and horizontal lines, in PDF user space (y grows upwards). */
export interface PageData { width: number; height: number; items: TextItem[]; segs: HSeg[] }

export interface ParseOutput {
  exams: Exam[];       // exams with a course name
  unnamed: Exam[];     // cells that have a room/time but no course name in the PDF
  announcements: Announcements; // the PDF's first page (empty when it has none)
}

const DAYS = ['Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο'];
const TONOS = /[άέήίόύώΐΰΆΈΉΊΌΎΏ]/;
// Short Greek words that are never the tail of a word broken across lines.
const STANDALONE = new Set(['και', 'σε', 'με', 'στη', 'στην', 'στο', 'στον', 'στους', 'στις', 'στα',
  'των', 'του', 'της', 'τη', 'την', 'το', 'τον', 'τα', 'οι', 'η', 'ο', 'για', 'από', 'ή']);

// ---------- text helpers ----------

/** Joins the wrapped lines of a cell, re-gluing words that the PDF broke mid-word. */
// Words of CEID course titles, used to re-join words the PDF broke across lines.
const KNOWN_WORDS = 'Άλγεβρα Έννοιες Έργων Όραση Αγγλικά Αγγλική Αισθητήρων Αλγορίθμων Αλγοριθμικές Αλγοριθμική Αλγόριθμοι Αλγόριθμος Αλγόριθμους Ανάκτηση Ανάλυση Ανάπτυξη Αποφάσεων Αριθμητική Αριθμητικής Αρχές Αρχιτεκτονική Αρχιτεκτονικής Ασφάλεια Ασφάλειας Ασύρματα Αυτόματα Βάσεις Βάσεων Βασικά Βασικές Βελτιστοποίηση Βιντεοπαιχνιδιών Βιοπληροφορική Γενικά Γλωσσών Γλώσσα Γλώσσες Γραμμική Γραφημάτων Γραφικά Γραφική Δίκτυα Δεδομένων Δημόσιας Διαδραστικές Διακριτά Διασύνδεση Διαχείριση Διαχείρισης Δικτύου Δικτύων Δομές Ειδικού Εισαγωγή Εκτίμησης Ενσωματωμένα Ενσωματωμένων Εξόρυξη Επίδοσης Επεξεργασία Επικοινωνίας Επικοινωνίες Επικοινωνιών Επιστήμη Επιστήμης Επιστημονικός Επιχειρείν Ευέλικτες Ευρυζωνικές Ευφυή Ευφυείς Εφαρμογές Εφαρμοσμένα Εφαρμοσμένη Ηλεκτροακουστική Ηλεκτρονικά Ηλεκτρονική Θέματα Θεμελιώσεις Θεωρία Θεωρητική Ιστό Κατανεμημένα Κατανεμημένων Κοινωνικές Κρυπτογραφία Κυβερνοασφάλεια Κυκλώματα Λειτουργίας Λειτουργικά Λογική Λογισμικού Λογισμικό Μάθηση Μάθησης Μέθοδοι Μαθηματικά Μεγάλων Μεθόδους Μεταγλωττιστές Μεταφραστών Μηχανική Μηχανικής Μικροεπεξεργαστές Μικροϋπολογιστές Μικροϋπολογιστών Νοημοσύνη Νοημοσύνης Νομικές Οπτικά Οπτικές Οργάνωσης Παγκόσμιο Παιγνίων Παράλληλη Παράλληλοι Παράλληλων Περιβάλλοντα Πιθανοτήτων Πιθανότητες Πλευρές Πληροφορίας Πληροφοριακά Πληροφορική Πληροφορικής Πολυπλοκότητα Προγραμματισμού Προγραμματισμό Προγραμματισμός Προηγμένα Προηγμένες Προηγμένοι Προφορική Ρομποτική Σήματα Σημάτων Σημασιολογία Σκοπού Στατιστικές Στατιστική Στατιστικής Συνδυαστική Συστήματα Συστημάτων Σχεδίαση Σχεδιασμός Σύγχρονα Τεχνητή Τεχνητής Τεχνικές Τεχνολογία Τεχνολογίας Τεχνολογίες Τηλεπικοινωνίες Τυπικές Υλικό Υλοποίησης Υπολογισμού Υπολογισμός Υπολογιστική Υπολογιστικό Υπολογιστικών Υπολογιστών Υψηλής Χρήσης Ψηφιακές Ψηφιακή Ψηφιακό';

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Words that appear whole somewhere in the document (not at the edge of a wrapped line). */
function buildVocabulary(pages: TextItem[][]): Set<string> {
  const vocab = new Set<string>(KNOWN_WORDS.split(' ').map(norm));
  for (const items of pages) for (const it of items) {
    const toks = it.str.split(' ');
    for (let i = 1; i < toks.length - 1; i++) { const n = norm(toks[i]); if (n) vocab.add(n); }
  }
  return vocab;
}

function joinLines(lines: { str: string; w: number }[], cellWidth: number, vocab: Set<string>): string {
  let out = '';
  lines.forEach((line, i) => {
    const t = line.str;
    if (!out) { out = t; return; }
    const prevWord = out.split(/[\s/]/).pop() || '';
    const nextWord = t.split(' ')[0];
    const a = out[out.length - 1];
    const c = t[0];
    let glue = false;
    const joined = norm(prevWord + nextWord);
    if (/\p{L}/u.test(a) && /\p{Ll}/u.test(c) && vocab.has(joined)) glue = true;
    else if (/\p{L}/u.test(a) && /\p{Ll}/u.test(c) && vocab.has(norm(prevWord)) && vocab.has(norm(nextWord))) glue = false;
    else if (/\p{L}/u.test(a) && /\p{Ll}/u.test(c)) {
      if (norm(prevWord).length <= 2) glue = false;
      else if (/[βγδζθκλμπτφχψ]$/u.test(prevWord)) glue = true;          // Greek words don't end like this
      else if (STANDALONE.has(nextWord.toLowerCase())) glue = false;
      else if (c === 'ς') glue = true;                                 // final sigma never starts a word
      else if (TONOS.test(prevWord) && TONOS.test(nextWord)) glue = false; // two accents = two words
      else if (!TONOS.test(prevWord) && prevWord.length > 2) glue = true;  // fragment without accent
      else if (lines[i - 1].w > cellWidth * 0.8) glue = true;          // previous line filled the cell
    } else if (/\d/.test(c) && /\d/.test(prevWord) && /[\dA-ZΑ-Ω]/u.test(a)) glue = true; // split course code
    else if (/[-/_]/.test(a) && prevWord.length > 1) glue = true;
    else if (a === ':' && /\d/.test(c)) glue = true;                     // times like 8:00
    out += (glue ? '' : ' ') + t;
  });
  return out.replace(/\s+/g, ' ').trim();
}

const CODE_TOKEN = /^\(?[A-ZΑ-Ω]*\d+[A-ZΑ-Ω0-9]*\)?$/u;
// One or more room codes: capitals and digits, comma-separated ("ΑΦΕ,Γ,Β", "Δ1", "ΠΑΜ17", "TBA").
const ROOM_TEXT = /^[A-ZΑ-Ω][A-ZΑ-Ω0-9]{0,6}(\s*,\s*[A-ZΑ-Ω][A-ZΑ-Ω0-9]{0,6})*,?$/u;
// Rooms written in full words in older PDFs ("Αίθουσα Συνελεύσεων", "Υπολογιστικό Κέντρο").
const ROOM_WORDS = /^(Αίθουσα|Συνελεύσεων|Υπολογιστικό|Κέντρο|Αμφιθέατρο)(\s+(Αίθουσα|Συνελεύσεων|Υπολογιστικό|Κέντρο|Αμφιθέατρο|[A-ZΑ-Ω0-9]{1,6}))*$/u;

/** "24Y351 - NY451 Τεχνητή Νοημοσύνη" -> code "24Y351 - NY451", name "Τεχνητή Νοημοσύνη" */
function splitCode(text: string): { code: string; name: string } {
  const underscore = text.match(/^([A-ZΑ-Ω]+\d+)_(.+)$/u);
  if (underscore) return { code: underscore[1], name: underscore[2].trim() };
  const tokens = text.split(' ');
  const code: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    const parts = tok.split(/[-/&]/).filter(Boolean);
    if (parts.length && parts.every(p => CODE_TOKEN.test(p))) { code.push(tok); i++; continue; }
    if (/^[-/&]$/.test(tok) && code.length && i + 1 < tokens.length && CODE_TOKEN.test(tokens[i + 1])) {
      code.push(tok); i++; continue;
    }
    break;
  }
  const name = tokens.slice(i).join(' ').replace(/^[-–]\s*/, '').trim();
  return { code: code.join(' ').replace(/\s*-\s*/g, ' - ').replace(/\s*\/\s*/g, '/').trim(), name };
}

function categoryOf(title: string): CourseCategory {
  if (/Επιλογής/i.test(title)) return CourseCategory.EPILOGIS;
  if (/Επί\s*Διπλώματι/i.test(title)) return CourseCategory.EPI_DIPLOMATI;
  if (/Νέο\s*ΠΠΣ/i.test(title)) return CourseCategory.NEO_PPS;
  if (/ΠΠΣ/i.test(title)) return CourseCategory.PPS;
  return CourseCategory.UNKNOWN;
}

function semesterOf(title: string): string {
  const m = title.match(/(\d+)\s*ο\s*Εξάμηνο/u);
  if (m) return m[1];
  const e = title.match(/Επιλογής\s+(\S+)/u);
  return e ? `Επιλογής ${e[1]}` : title;
}

// ---------- year detection ----------

interface YearInfo { year?: number; startsInJanuary?: boolean; createdYear?: number }

function detectYear(pages: PageData[]): YearInfo {
  const info: YearInfo = {};
  const text = pageLines(pages[0]).map(l => l.text).join(' ');
  // e.g. "εξεταστική Ιανουαρίου-Φεβρουαρίου 2026", "εξεταστική Σεπτεμβρίου 2025"
  const m = text.match(/εξεταστικ[ήη]ς?\s+([^\d]{0,60}?)((?:19|20)\d{2})/iu);
  if (m) {
    info.year = Number(m[2]);
    info.startsInJanuary = /^\s*Ιανουαρ/iu.test(m[1]);
  }
  // Fallback: the footer "Δημιουργία Προγράμματος: d/m/yyyy" (day/month order is not consistent, so only the year is used).
  for (const page of pages.slice(1, 3)) {
    if (info.createdYear) break;
    for (const it of page.items) {
      const c = it.str.match(/Δημιουργία\s+Προγράμματος:?\s*\d{1,2}\/\d{1,2}\/(\d{4})/u);
      if (c) { info.createdYear = Number(c[1]); break; }
    }
  }
  return info;
}

/** Picks the year for a day/month that has no year printed next to it. */
function resolveYear(month: number, y: YearInfo): number {
  if (y.year) return month === 12 && y.startsInJanuary ? y.year - 1 : y.year;
  if (y.createdYear) return y.createdYear;
  return new Date().getFullYear();
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---------- page parsing ----------

function parsePage(page: PageData, pageNo: number, years: YearInfo, vocab: Set<string>): Exam[] {
  const { width: W, height: H, items, segs } = page;

  const titleItems = items.filter(t => t.y > H * 0.88);
  const title = [...titleItems].sort((a, b) => a.x - b.x).map(t => t.str).join(' ').trim();
  if (/^Εβδομάδα/u.test(title)) return []; // weekly overview pages repeat the same exams

  const days = items.filter(t => DAYS.includes(t.str)).sort((a, b) => a.x - b.x);
  const hours = items.filter(t => t.x < W * 0.15 && /^\d{1,2}-\d{1,2}$/.test(t.str)).sort((a, b) => b.y - a.y);
  const weeks = items.filter(t => /^\d{1,2}(\/\d{1,2})?\s*-\s*\d{1,2}\/\d{1,2}$/.test(t.str));
  if (days.length < 2 || hours.length < 2 || !weeks.length) return [];

  const centerX = (t: TextItem) => t.x + t.w / 2;
  const centerY = (t: TextItem) => t.y + t.size * 0.35;

  const rowCenters = hours.map(centerY);
  const rowH = (rowCenters[0] - rowCenters[rowCenters.length - 1]) / (rowCenters.length - 1);
  const gridTop = rowCenters[0] + rowH / 2;
  const gridBottom = rowCenters[rowCenters.length - 1] - rowH / 2;
  const hourOfRow = hours.map(h => Number(h.str.split('-')[0]));
  const rowIndexAt = (y: number) => {
    let best = 0;
    rowCenters.forEach((c, i) => { if (Math.abs(c - y) < Math.abs(rowCenters[best] - y)) best = i; });
    return best;
  };

  // Week label -> Monday of that week
  const weekStarts = weeks.map(w => {
    const m = w.str.match(/(\d{1,2})\/(\d{1,2})$/)!;
    const day = Number(m[1]), month = Number(m[2]);
    const end = new Date(resolveYear(month, years), month - 1, day);
    const monday = new Date(end);
    monday.setDate(end.getDate() - ((end.getDay() + 6) % 7));
    return { cx: centerX(w), monday };
  });

  const colCenters = days.map(centerX);
  const category = categoryOf(title);
  const semester = semesterOf(title);
  const exams: Exam[] = [];

  days.forEach((dayItem, i) => {
    const cx = colCenters[i];
    const left = i > 0 ? (colCenters[i - 1] + cx) / 2 : cx - (colCenters[1] - colCenters[0]) / 2;
    const right = i < days.length - 1 ? (colCenters[i + 1] + cx) / 2 : cx + (cx - colCenters[i - 1]) / 2;

    const week = weekStarts.reduce((a, b) => (Math.abs(b.cx - cx) < Math.abs(a.cx - cx) ? b : a));
    const date = new Date(week.monday);
    date.setDate(date.getDate() + DAYS.indexOf(dayItem.str));

    // Row boundaries that are actually drawn in this column; merged cells have none inside.
    const ys = segs
      .filter(s => s.x0 <= cx && s.x1 >= cx && s.y <= gridTop + 3 && s.y >= gridBottom - 3)
      .map(s => s.y)
      .sort((a, b) => b - a);
    const bounds: number[] = [];
    for (const y of ys) if (!bounds.length || bounds[bounds.length - 1] - y > 3) bounds.push(y);

    for (let b = 0; b + 1 < bounds.length; b++) {
      const top = bounds[b], bottom = bounds[b + 1];
      const cell = items
        .filter(t => centerX(t) > left && centerX(t) < right && centerY(t) < top && centerY(t) > bottom)
        .sort((a, b2) => b2.y - a.y || a.x - b2.x);
      if (!cell.length) continue;

      const startRow = rowIndexAt(top - rowH / 2);
      const rows = Math.max(1, Math.round((top - bottom) / rowH));
      const roomZone = bottom + rowH * 0.6;
      // Rooms are short capital codes ("Ε1", "Δ1,Δ2", "ΑΦΕ,Γ") at the bottom of the cell; in short cells the end of
      // a long course name can reach that area too, so only room-like text there counts as the room.
      const bottomLines = cell.filter(t => t.y < roomZone);
      const oralWord = bottomLines.some(t => /^προφορικ/iu.test(t.str));
      const isRoomText = (t: TextItem) => ROOM_TEXT.test(t.str) || ROOM_WORDS.test(t.str)
        || /^προφορικ\S*$/iu.test(t.str) || (oralWord && /^[ήη]$/u.test(t.str));
      const roomLines = bottomLines.filter(isRoomText);
      const nameLines = cell.filter(t => t.y >= roomZone || !isRoomText(t));

      const text = joinLines(nameLines.map(t => ({ str: t.str, w: t.w })), right - left, vocab);
      const { code, name } = splitCode(text);
      // "Προφορική" is sometimes written where the room goes, split into pieces ("Προφορικ" + "ή").
      const oralInRoom = /προφορικ/iu.test(roomLines.map(t => t.str).join(''));
      const roomParts = oralInRoom ? roomLines.filter(t => !/^(προφορικ\S*|[ήη])$/iu.test(t.str)) : roomLines;
      const room = roomParts.map(t => t.str).join(',').replace(/,{2,}/g, ',').replace(/^,|,$/g, '')
        .replace(/(Αίθουσα|Υπολογιστικό|Αμφιθέατρο),/gu, '$1 ');
      const format = oralInRoom || /προφορικ/iu.test(name) ? 'Προφορική' : undefined;

      // Notes such as "(η εξέταση ξεκινά στις 8:00)" override the grid's start time.
      let startMin = hourOfRow[startRow] * 60;
      let duration = rows * 60;
      const note = name.match(/ξεκιν[άα]\s+στις\s+(\d{1,2})[:.](\d{2})/iu);
      if (note) {
        const noted = Number(note[1]) * 60 + Number(note[2]);
        duration += startMin - noted;
        startMin = noted;
      }

      exams.push({
        id: `p${pageNo}-c${i}-r${startRow}`,
        name,
        code: code || undefined,
        semester,
        room: room || 'TBA',
        date: iso(date),
        time: `${String(Math.floor(startMin / 60)).padStart(2, '0')}:${String(startMin % 60).padStart(2, '0')}`,
        duration,
        category,
        format,
      });
    }
  });
  return exams;
}

export function parseSchedule(pages: PageData[]): ParseOutput {
  const years = detectYear(pages);
  const vocab = buildVocabulary(pages.map(p => p.items));
  const all: Exam[] = pages.flatMap((page, i) => parsePage(page, i + 1, years, vocab));
  // The same exam can appear on several pages (e.g. old and new curriculum); keep the first.
  const seen = new Set<string>();
  const unique = all.filter(e => {
    const key = `${e.code || e.name}|${e.date}|${e.time}|${e.room}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const { announcements, extraExams } = isAnnouncementsPage(pages[0])
    ? parseAnnouncements(pages[0], month => resolveYear(month, years))
    : { announcements: emptyAnnouncements(), extraExams: [] as Exam[] };

  const named = unique.filter(e => e.name || e.code).map(e => {
    const aliases = [...new Set(codeTokens(e).map(c => announcements.aliases[c]).filter(Boolean))];
    return aliases.length ? { ...e, aliases } : e;
  });
  // Announcement exams already in the grid on the same day and time are left out.
  const sameName = (a: Exam, b: Exam) => normalizeCode(a.name) === normalizeCode(b.name);
  const extras = extraExams.filter(x => !named.some(e =>
    e.date === x.date && e.time === x.time &&
    (codeTokens(x).some(c => codeTokens(e).includes(c)) || sameName(e, x))));

  return {
    exams: [...named, ...extras],
    unnamed: unique.filter(e => !e.name && !e.code),
    announcements,
  };
}
