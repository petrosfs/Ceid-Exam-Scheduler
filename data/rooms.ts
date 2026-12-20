// Where the exam rooms are. Only rooms with an official source are listed (the source URL is kept with each entry):
// - my.upatras.gr/en/classes/ (University of Patras room directory, with map coordinates)
// - CEID building page and floor plan (www.ceid.upatras.gr/department-ent/infrastructure)
// - the room notes printed in the exam PDFs ("ΑΣ: Αίθουσα Συνελεύσεων στο Νέο Κτίριο του Τμήματος ΜΗΥΠ")
import { normalizeCode } from '../utils/schedule';

export interface RoomInfo {
  code: string;          // as written in the exam PDFs
  name: string;
  building: string;
  floor?: string;
  lat?: number;
  lng?: number;
  floorPlanUrl?: string;
  mapsQuery?: string;    // a map search for rooms without published coordinates
  source: string;
}

const CEID = 'Κτίριο Μηχανικών Η/Υ & Πληροφορικής';
const CEID_PLAN = 'https://www.ceid.upatras.gr/wp-content/uploads/2021/10/building-map_0.pdf';
const CEID_PAGE = 'https://www.ceid.upatras.gr/department-ent/infrastructure';
// The department page's map link is a view centre ~150 m west of the building, so rooms the directory does not list
// (ΑΣ, ΥΚ) are placed at the centre of the CEID rooms it does list (Γ, Β, Δ1, Δ2, Ε1, Ε2).
const CEID_LAT = 38.29061, CEID_LNG = 21.79513;
const ENG = 'Αμφιθεατρικά Συγκροτήματα Πολυτεχνικής Σχολής';
const MY = (slug: string) => `https://my.upatras.gr/en/class/${slug}/`;

export const ROOMS: RoomInfo[] = [
  { code: 'Γ', name: 'Αμφιθέατρο Γ', building: CEID, floor: 'Ισόγειο', lat: 38.2902762, lng: 21.7947593, floorPlanUrl: CEID_PLAN, source: MY('lecture-hall-c') },
  { code: 'Β', name: 'Αίθουσα Β', building: CEID, floor: 'Υπόγειο', lat: 38.2906783, lng: 21.7947191, floorPlanUrl: CEID_PLAN, source: MY('classroom-b') },
  { code: 'Δ1', name: 'Αίθουσα Δ1', building: CEID, floor: 'Ισόγειο', lat: 38.290872, lng: 21.795462, floorPlanUrl: CEID_PLAN, source: MY('d1') },
  { code: 'Δ2', name: 'Αίθουσα Δ2', building: CEID, floor: 'Ισόγειο', lat: 38.2908636, lng: 21.7952716, floorPlanUrl: CEID_PLAN, source: MY('d2') },
  { code: 'Ε1', name: 'Αίθουσα Ε1 (Ε0.1)', building: CEID, floor: 'Ισόγειο', lat: 38.2904236, lng: 21.7954379, floorPlanUrl: CEID_PLAN, source: MY('e1') },
  { code: 'Ε2', name: 'Αίθουσα Ε2 (Ε0.2)', building: CEID, floor: 'Ισόγειο', lat: 38.2905268, lng: 21.7954379, floorPlanUrl: CEID_PLAN, source: MY('e2') },
  { code: 'ΑΣ', name: 'Αίθουσα Συνελεύσεων', building: CEID, lat: CEID_LAT, lng: CEID_LNG, floorPlanUrl: CEID_PLAN, source: CEID_PAGE },
  { code: 'ΥΚ', name: 'Υπολογιστικό Κέντρο', building: CEID, floor: '2ος όροφος', lat: CEID_LAT, lng: CEID_LNG, floorPlanUrl: CEID_PLAN, source: CEID_PLAN },
  { code: 'ΑΦΕ', name: 'Αμφιθέατρο Φοιτητικής Εστίας', building: 'Φοιτητική Εστία', mapsQuery: 'Φοιτητική Εστία Πανεπιστημίου Πατρών', source: 'https://www.ceid.upatras.gr/assets/2026/12/Exams_Winter_27.pdf' },
  { code: 'ΗΛ4', name: 'Αίθουσα ΗΛ4', building: 'Επέκταση Ηλεκτρολόγων', floor: 'Ισόγειο', lat: 38.288025, lng: 21.78988, source: MY('hl4') },
  { code: 'ΗΛ5', name: 'Αίθουσα ΗΛ5', building: 'Επέκταση Ηλεκτρολόγων', floor: 'Ισόγειο', lat: 38.288021, lng: 21.789891, source: MY('hl5') },
  { code: 'ΗΛ6', name: 'Αίθουσα ΗΛ6', building: 'Κτίριο Ηλεκτρολόγων Μηχανικών & Τεχνολογίας Υπολογιστών', floor: 'Ισόγειο', lat: 38.288627, lng: 21.78951, source: MY('hl6') },
  { code: 'ΗΛ7', name: 'Αίθουσα ΗΛ7', building: 'Κτίριο Ηλεκτρολόγων Μηχανικών & Τεχνολογίας Υπολογιστών', floor: 'Ισόγειο', lat: 38.288425, lng: 21.789526, source: MY('el7') },
  { code: 'ΑΠ1', name: 'Αμφιθέατρο ΑΠ1', building: ENG, lat: 38.2887703, lng: 21.7888069, source: MY('ap1') },
  { code: 'ΑΠ5', name: 'Αμφιθέατρο ΑΠ5', building: ENG, lat: 38.288665, lng: 21.7887533, source: MY('ap5') },
  { code: 'ΑΠ6', name: 'Αμφιθέατρο ΑΠ6', building: ENG, lat: 38.2887324, lng: 21.7886835, source: MY('ap6') },
  { code: 'ΠΑΜ17', name: 'Αίθουσα ΠΑΜ17', building: 'ΠΑΜ', floor: 'Ισόγειο', lat: 38.287629, lng: 21.783357, source: MY('pam17') },
  { code: 'ΒΑ', name: 'Αμφιθέατρο ΒΑ', building: 'Κτίριο Β', floor: 'Ισόγειο', lat: 38.284864, lng: 21.787971, source: MY('amphitheater-ba') },
  { code: 'Β3', name: 'Αίθουσα Β3', building: 'Κτίριο Β', floor: 'Ισόγειο', lat: 38.284587, lng: 21.7884849, source: MY('room-b3') },
  { code: 'Β4', name: 'Αίθουσα Β4', building: 'Κτίριο Β', floor: 'Ισόγειο', lat: 38.284288, lng: 21.7886485, source: MY('room-b4') },
];

const byCode = new Map(ROOMS.map(r => [normalizeCode(r.code), r]));

/** The room with this code as printed in a PDF (Greek or Latin look-alike letters), if its location is known. */
export const findRoom = (code: string): RoomInfo | undefined => byCode.get(normalizeCode(code));

export const mapsUrl = (r: RoomInfo): string | undefined =>
  r.lat !== undefined && r.lng !== undefined
    ? `https://www.google.com/maps/search/?api=1&query=${r.lat.toFixed(6)},${r.lng.toFixed(6)}`
    : r.mapsQuery ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.mapsQuery)}` : undefined;
