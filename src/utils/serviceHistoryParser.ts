import {
  CapacityType,
  Establishment,
  Member,
  StationCategory,
  StationHistoryEntry,
  SystemDatabase,
  TradeType,
} from '../types';
import {
  formatEstablishmentName,
  inferEstablishmentCategory,
  normalizeRankCode,
  sortStationHistoryChronologically,
} from './calculations';
import { AppLang } from './i18n';
import {
  extractServiceDigitsKey,
  normalizeServiceNo,
  parseFlexibleDate,
} from './memberBulkImport';

export interface ParsedHistoryItem {
  tempId: string;
  lineNum: number;
  rawLine: string;
  rawStation: string;
  stationName: string;
  matchedEstId: string;
  matchedEstExact: boolean;
  category: StationCategory;
  capacity: CapacityType;
  fromDate: string;
  toDate: string;
  remarks: string;
  isCurrentStation: boolean;
  isDuplicate: boolean;
  selected: boolean;
}

export interface ServiceHistoryParseResult {
  detectedArmyNo: string;
  detectedRank: string | null;
  detectedName: string;
  detectedUnit: string;
  inferredTrade: TradeType | null;
  matchedMember: Member | null;
  pastEntries: ParsedHistoryItem[];
  currentEntry: ParsedHistoryItem | null;
  earliestDate: string;
  unparsedLines: string[];
}

const DATE_PART =
  '(?:\\d{3,4}[./-]\\d{1,2}[./-]\\d{1,2}|\\d{1,2}\\s+[A-Za-z]{3,4}\\s+\\d{2,4}|\\d{1,2}[./-]\\d{1,2}[./-]\\d{4})';

const RANGE_LINE_REGEX = new RegExp(
  `^(${DATE_PART})\\s*(?:-|–|—|\\bto\\b)\\s*(${DATE_PART})(?:\\s*[-–—:.]*\\s*(.*))?$`,
  'i'
);

const PRESENT_KEYWORDS =
  '(?:up\\s*to\\s*date|uptodate|to\\s*date|todate|present|current(?:ly)?|onwards|till\\s*date|now|සිට\\s*මේ\\s*දක්වා|වර්තමානය(?:\\s*දක්වා)?)';

const PRESENT_LINE_REGEX = new RegExp(
  `^(${DATE_PART})\\s*(?:-|–|—|\\bto\\b)?\\s*${PRESENT_KEYWORDS}\\b(?:\\s*[-–—:.]*\\s*(.*))?$`,
  'i'
);

const PRESENT_END_REGEX = new RegExp(
  `^(${DATE_PART})\\s*[-–—:.]*\\s*(.+?)\\s*(?:-|–|—|\\()?\\s*${PRESENT_KEYWORDS}\\s*\\)?\\.?$`,
  'i'
);

const STATION_ALIAS_RULES: Array<{ patterns: RegExp[]; tokens: string[]; defaultCategory?: StationCategory }> = [
  { patterns: [/\bah[\s-]*cbo\b/i, /\bcbo5?\b/i, /\bcolombo\b/i], tokens: ['ah cbo5', 'nh - colombo', 'colombo'], defaultCategory: 'Normal' },
  { patterns: [/\bah[\s-]*anp\b/i, /\babh[\s-]*anp\b/i, /\banp\b/i, /\banuradhapura\b/i], tokens: ['abh anp', 'bh - anuradhapura', 'anuradhapura'], defaultCategory: 'Difficult' },
  { patterns: [/\bply\b/i, /\bpalaly\b/i], tokens: ['abh ply', 'bh - palaly', 'palaly'], defaultCategory: 'Difficult' },
  { patterns: [/\bpng\b/i, /\bpanagoda\b/i], tokens: ['abh png', 'bh - panagoda', 'panagoda'], defaultCategory: 'Normal' },
  { patterns: [/\bdla\b/i, /\bdiyat[h]?alawa\b/i], tokens: ['abh dla', 'bh - diyatalawa', 'diyatalawa'], defaultCategory: 'Normal' },
  { patterns: [/\bkdy\b/i, /\bkandy\b/i], tokens: ['abh kdy', 'kandy'], defaultCategory: 'Normal' },
  { patterns: [/\bmin\b/i, /\bminneriya\b/i, /\bminnariya\b/i], tokens: ['abh min', 'minneriya', 'minnariya'], defaultCategory: 'Normal' },
  { patterns: [/\bkili\b/i, /\bkilinochchi\b/i], tokens: ['afh kili', 'kilinochchi'], defaultCategory: 'Difficult' },
  { patterns: [/\bvvn\b/i, /\bwvn\b/i, /\bvavuniya\b/i, /\bwawnia\b/i], tokens: ['afh vvn', 'vavuniya', 'wawnia'], defaultCategory: 'Difficult' },
  { patterns: [/\bmlt\b/i, /\bmullaitivu\b/i, /\bmullative\b/i], tokens: ['afh mlt', 'mullaitivu', 'mullative'], defaultCategory: 'Difficult' },
  { patterns: [/\bamp\b/i, /\bampara\b/i], tokens: ['afh amp', 'ampara'], defaultCategory: 'Normal' },
  { patterns: [/\btrin\b/i, /\btrinco\b/i, /\btrincomalee\b/i], tokens: ['afh trin', 'trinco'], defaultCategory: 'Normal' },
  { patterns: [/\bkuru\b/i, /\bkurunegala\b/i], tokens: ['afh kuru', 'kurunegala'], defaultCategory: 'Normal' },
  { patterns: [/\bmnr\b/i, /\bmannar\b/i], tokens: ['afh mnr', 'mannar'], defaultCategory: 'Difficult' },
  { patterns: [/\bgall[e]?\b/i, /\bbussa\b/i], tokens: ['afh gall', 'galle', 'bussa'], defaultCategory: 'Normal' },
  { patterns: [/\brvs\b/i, /\bragama\b/i], tokens: ['(rvs)', 'ragama'], defaultCategory: 'Normal' },
  { patterns: [/\bcms\b/i, /\bbmd\b/i], tokens: ['(cms)', '(bmd)', 'cms'], defaultCategory: 'Normal' },
  { patterns: [/\bunmiss\b/i, /\bhait[iy]\b/i, /\boverseas\b/i], tokens: ['unmiss', 'gsf haity', 'overseas'], defaultCategory: 'Overseas' },
];

const RANK_PREFIX_REGEX =
  /^(Capt|Lt|WO\s*II|WO\s*I|WO2|WO1|S\s*\/\s*Sgt|S\s*Sgt|SSgt|Sgt|L\s*\/\s*Cpl|L\s*Cpl|LCpl|Cpl|Pte)\.?\s+(.+)$/i;

function extractRankAndName(line: string): { rank: string | null; name: string } {
  const cleaned = line.trim().replace(/\s+/g, ' ');
  const m = cleaned.match(RANK_PREFIX_REGEX);
  if (m) {
    return {
      rank: normalizeRankCode(m[1]),
      name: m[2].trim(),
    };
  }
  return { rank: null, name: '' };
}

function cleanTrailingPunctuation(s: string): string {
  return s
    .replace(/^[\s\-–—:.,/]+/, '')
    .replace(/[\s\-–—:.,]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractStationAndRemarks(rawRest: string): {
  rawStation: string;
  remarks: string;
  capacity: CapacityType;
} {
  const trimmed = rawRest.trim();
  if (!trimmed) {
    return { rawStation: '', remarks: '', capacity: 'Staff' };
  }

  const parenNotes: string[] = [];
  let work = trimmed.replace(/\(([^)]+)\)/g, (_full, inner: string) => {
    const note = cleanTrailingPunctuation(inner);
    if (note) parenNotes.push(note);
    return ' ';
  });

  work = cleanTrailingPunctuation(work);

  if (!work && parenNotes.length > 0) {
    work = parenNotes.shift() || '';
  }

  const roleNotes: string[] = [];
  const asMatch = work.match(/^(.*?)\s+\bas\s+(.+)$/i);
  if (asMatch && cleanTrailingPunctuation(asMatch[1])) {
    work = cleanTrailingPunctuation(asMatch[1]);
    roleNotes.push(`As ${cleanTrailingPunctuation(asMatch[2])}`);
  }

  const combinedText = `${trimmed} ${parenNotes.join(' ')} ${roleNotes.join(' ')}`;
  const capacity: CapacityType = /\b(in-?charge|oic|i\/c|අංශ ප්‍රධානී)\b/i.test(combinedText)
    ? 'In-Charge'
    : 'Staff';

  const remarks = [...parenNotes, ...roleNotes].filter(Boolean).join(' · ');

  return {
    rawStation: work || cleanTrailingPunctuation(trimmed),
    remarks,
    capacity,
  };
}

function inferFallbackCategory(rawStation: string, remarks: string): StationCategory {
  const combined = `${rawStation} ${remarks}`.toLowerCase();
  const inferred = inferEstablishmentCategory(combined);
  if (inferred) return inferred;
  if (/\b(basic|dispenser|pharmacist|training|course|kdu|rhq[\s-]*slamc)\b/i.test(combined)) {
    return 'Course';
  }
  if (/\b(unmiss|hait[iy]|sudan|overseas|mission)\b/i.test(combined)) {
    return 'Overseas';
  }
  if (
    /\b(ply|palaly|anp|anuradhapura|kili|kilinochchi|mlt|mullaitivu|vvn|wvn|vavuniya|mnr|mannar|jaffna)\b/i.test(
      combined
    )
  ) {
    return 'Difficult';
  }
  return 'Normal';
}

function matchStationToEstablishment(
  establishments: Establishment[],
  rawStation: string,
  remarks: string,
  lang: AppLang
): {
  matchedEst: Establishment | null;
  stationName: string;
  category: StationCategory;
} {
  const clean = rawStation.trim();
  const lower = clean.toLowerCase();
  const isCourseLine = /\b(basic\s+course|dispenser\s+course|pharmacist\s+course|course)\b/i.test(
    `${clean} ${remarks}`
  );

  // 1. Direct establishment ID / exact name match
  const direct = establishments.find(
    (e) =>
      e.id.toLowerCase() === lower ||
      e.name.toLowerCase() === lower ||
      formatEstablishmentName(e.name, 'en').toLowerCase() === lower ||
      formatEstablishmentName(e.name, 'si').toLowerCase() === lower
  );
  if (direct) {
    const inferred = inferEstablishmentCategory(direct.name);
    return {
      matchedEst: direct,
      stationName: formatEstablishmentName(direct.name, lang),
      category: inferred || direct.category,
    };
  }

  // 2. If explicitly a Course line (e.g., "Basic Course RHQ-SLAMC", "Dispenser Course"),
  // keep the exact descriptive station text and set category = 'Course'.
  if (isCourseLine) {
    const courseEst = establishments.find((e) => e.category === 'Course') || null;
    return {
      matchedEst: courseEst,
      stationName: clean,
      category: 'Course',
    };
  }

  // 3. Specific hospital / camp alias match (e.g., AH-CBO, 4SLAMC-PLY, AH-ANP)
  for (const rule of STATION_ALIAS_RULES) {
    if (rule.patterns.some((p) => p.test(clean))) {
      const target = establishments.find((e) => {
        const estName = e.name.toLowerCase();
        return rule.tokens.some((tok) => estName.includes(tok));
      });
      if (target) {
        const inferred = inferEstablishmentCategory(target.name);
        return {
          matchedEst: target,
          stationName: formatEstablishmentName(target.name, lang),
          category: inferred || target.category,
        };
      }
      if (rule.defaultCategory) {
        return {
          matchedEst: null,
          stationName: clean,
          category: rule.defaultCategory,
        };
      }
    }
  }

  // 4. Exact SLAMC regiment match (only if DB actually has e.g. "3 SLAMC MS")
  const slamcMatch = clean.match(/^(\d)\s*slamc$/i);
  if (slamcMatch) {
    const num = slamcMatch[1];
    const target = establishments.find((e) =>
      new RegExp(`\\b${num}\\s*slamc\\b`, 'i').test(e.name)
    );
    if (target) {
      return {
        matchedEst: target,
        stationName: formatEstablishmentName(target.name, lang),
        category: inferEstablishmentCategory(target.name) || target.category,
      };
    }
  }

  // 5. Preserve raw station text cleanly (e.g., "3SLAMC") with inferred category
  return {
    matchedEst: null,
    stationName: clean,
    category: inferFallbackCategory(clean, remarks),
  };
}

function findMemberByArmyNo(db: SystemDatabase, armyNo: string): Member | null {
  if (!armyNo) return null;
  const lower = armyNo.trim().toLowerCase();
  const digitsKey = extractServiceDigitsKey(armyNo);
  return (
    db.members.find(
      (m) =>
        m.armyNo.trim().toLowerCase() === lower ||
        (digitsKey && extractServiceDigitsKey(m.armyNo) === digitsKey)
    ) || null
  );
}

function isDuplicateHistoryEntry(
  existingHistory: StationHistoryEntry[],
  fromDate: string,
  toDate: string,
  stationName: string
): boolean {
  const normStation = stationName.trim().toLowerCase();
  return existingHistory.some(
    (h) =>
      h.fromDate === fromDate &&
      h.toDate === toDate &&
      (h.stationName.trim().toLowerCase() === normStation || !normStation)
  );
}

export function parseServiceHistoryText(
  db: SystemDatabase,
  rawText: string,
  lang: AppLang,
  explicitTargetMember?: Member | null
): ServiceHistoryParseResult {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let detectedArmyNo = '';
  let detectedRank: string | null = null;
  let detectedName = '';
  let detectedUnit = '';
  let inferredTrade: TradeType | null = null;

  const rawParsedRows: Array<{
    lineNum: number;
    rawLine: string;
    fromDate: string;
    toDate: string;
    rest: string;
    isCurrentStation: boolean;
  }> = [];

  const unparsedLines: string[] = [];

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;

    if (/\bpharmacist\b/i.test(line)) {
      inferredTrade = 'Pharmacist';
    } else if (/\bdispenser\b/i.test(line) && !inferredTrade) {
      inferredTrade = 'Dispenser';
    }

    // 1. Check "FROM - TO Station"
    const rangeMatch = line.match(RANGE_LINE_REGEX);
    if (rangeMatch) {
      const fromParsed = parseFlexibleDate(rangeMatch[1]);
      const toParsed = parseFlexibleDate(rangeMatch[2]);
      if (fromParsed.iso && toParsed.iso) {
        rawParsedRows.push({
          lineNum,
          rawLine: line,
          fromDate: fromParsed.iso,
          toDate: toParsed.iso,
          rest: (rangeMatch[3] || '').trim(),
          isCurrentStation: false,
        });
        return;
      }
    }

    // 2. Check "FROM UP TO DATE - Station"
    const presentMatch = line.match(PRESENT_LINE_REGEX);
    if (presentMatch) {
      const fromParsed = parseFlexibleDate(presentMatch[1]);
      if (fromParsed.iso) {
        rawParsedRows.push({
          lineNum,
          rawLine: line,
          fromDate: fromParsed.iso,
          toDate: '',
          rest: (presentMatch[2] || '').trim(),
          isCurrentStation: true,
        });
        return;
      }
    }

    // 3. Check "FROM Station UP TO DATE"
    const presentEndMatch = line.match(PRESENT_END_REGEX);
    if (presentEndMatch) {
      const fromParsed = parseFlexibleDate(presentEndMatch[1]);
      if (fromParsed.iso) {
        rawParsedRows.push({
          lineNum,
          rawLine: line,
          fromDate: fromParsed.iso,
          toDate: '',
          rest: (presentEndMatch[2] || '').trim(),
          isCurrentStation: true,
        });
        return;
      }
    }

    // 4. Header / Metadata lines (before or around date entries)
    const serviceOnlyMatch = line.match(/^((?:o|s\/l|sl|s)\s*[-/]?\s*\d{3,}[a-z0-9]*)$/i);
    if (serviceOnlyMatch) {
      detectedArmyNo = normalizeServiceNo(serviceOnlyMatch[1]);
      return;
    }

    const servicePlusRestMatch = line.match(
      /^((?:o|s\/l|sl|s)\s*[-/]?\s*\d{3,}[a-z0-9]*)\s+(.+)$/i
    );
    if (servicePlusRestMatch) {
      detectedArmyNo = normalizeServiceNo(servicePlusRestMatch[1]);
      const rn = extractRankAndName(servicePlusRestMatch[2]);
      if (rn.rank) {
        detectedRank = rn.rank;
        detectedName = rn.name;
      } else if (!detectedName) {
        detectedName = servicePlusRestMatch[2].trim();
      }
      return;
    }

    const rn = extractRankAndName(line);
    if (rn.rank) {
      detectedRank = rn.rank;
      detectedName = rn.name;
      return;
    }

    if (
      !detectedUnit &&
      (/^\d+\s*slamc\b/i.test(line) || (/^[a-z0-9\s/-]{2,20}$/i.test(line) && !/\d{4}/.test(line)))
    ) {
      detectedUnit = line.trim();
      return;
    }

    unparsedLines.push(line);
  });

  const matchedMember =
    explicitTargetMember || (detectedArmyNo ? findMemberByArmyNo(db, detectedArmyNo) : null);
  const existingHistory = matchedMember?.stationHistory || [];

  const pastEntries: ParsedHistoryItem[] = [];
  let currentEntry: ParsedHistoryItem | null = null;
  let earliestDate = '';

  rawParsedRows.forEach((row, idx) => {
    if (!earliestDate || row.fromDate < earliestDate) {
      earliestDate = row.fromDate;
    }

    const extracted = extractStationAndRemarks(row.rest);
    const matched = matchStationToEstablishment(
      db.establishments,
      extracted.rawStation,
      extracted.remarks,
      lang
    );

    // If raw unit code like "4SLAMC-PLY" mapped to a cleaner Hospital name ("BH - Palaly"),
    // preserve the raw unit token inside remarks when remarks is empty so no unit context is lost.
    let finalRemarks = extracted.remarks;
    if (
      matched.matchedEst &&
      extracted.rawStation &&
      extracted.rawStation.toLowerCase() !== matched.stationName.toLowerCase() &&
      /\d\s*slamc/i.test(extracted.rawStation) &&
      !finalRemarks
    ) {
      finalRemarks = extracted.rawStation;
    }

    const isDup =
      !row.isCurrentStation &&
      isDuplicateHistoryEntry(existingHistory, row.fromDate, row.toDate, matched.stationName);

    const item: ParsedHistoryItem = {
      tempId: `ph_${Date.now()}_${idx}`,
      lineNum: row.lineNum,
      rawLine: row.rawLine,
      rawStation: extracted.rawStation,
      stationName: matched.stationName,
      matchedEstId: matched.matchedEst?.id || '',
      matchedEstExact: !!matched.matchedEst,
      category: matched.category,
      capacity: extracted.capacity,
      fromDate: row.fromDate,
      toDate: row.toDate,
      remarks: finalRemarks,
      isCurrentStation: row.isCurrentStation,
      isDuplicate: isDup,
      selected: row.isCurrentStation ? true : !isDup,
    };

    if (row.isCurrentStation) {
      currentEntry = item;
    } else {
      pastEntries.push(item);
    }
  });

  return {
    detectedArmyNo,
    detectedRank,
    detectedName,
    detectedUnit,
    inferredTrade,
    matchedMember,
    pastEntries,
    currentEntry,
    earliestDate,
    unparsedLines,
  };
}

export function mergeStationHistoryEntries(
  existing: StationHistoryEntry[] = [],
  incoming: ParsedHistoryItem[]
): {
  merged: StationHistoryEntry[];
  addedCount: number;
  skippedCount: number;
} {
  const next = [...existing];
  let addedCount = 0;
  let skippedCount = 0;

  incoming.forEach((item, idx) => {
    if (!item.selected || item.isCurrentStation) return;
    if (!item.stationName.trim() || !item.fromDate || !item.toDate) {
      skippedCount++;
      return;
    }
    if (isDuplicateHistoryEntry(next, item.fromDate, item.toDate, item.stationName)) {
      skippedCount++;
      return;
    }
    next.push({
      id: `sh_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      stationName: item.stationName.trim(),
      category: item.category,
      capacity: item.capacity,
      fromDate: item.fromDate,
      toDate: item.toDate,
      remarks: item.remarks.trim(),
    });
    addedCount++;
  });

  return {
    merged: sortStationHistoryChronologically(next),
    addedCount,
    skippedCount,
  };
}
