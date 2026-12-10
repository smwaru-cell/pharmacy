import { Establishment, GenderType, Member, SystemDatabase, TradeType } from '../types';
import {
  formatEstablishmentName,
  getRankName,
  isCourseEstablishment,
  normalizeRankCode,
  parseCsvLine,
  sortMembersByRank,
} from './calculations';
import { AppLang } from './i18n';

export interface ParsedMemberRow {
  rowNum: number;
  member: Member;
  rawRank: string;
  rawPlace: string;
  matchedEstName: string;
  exactEstMatch: boolean;
  existsInDb: boolean;
  existingArmyNo?: string;
  missingPostDate: boolean;
  missingEnlistDate: boolean;
  warnings: string[];
}

export interface BulkImportParseResult {
  rows: ParsedMemberRow[];
  skippedHeaders: number;
  duplicateArmyNos: string[];
  unmatchedPlaces: string[];
  fixedDateTypos: string[];
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  sept: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

const PLACE_ALIAS_KEYWORDS: Array<{ patterns: string[]; targetTokens: string[] }> = [
  { patterns: ['ah cbo - outdoor', 'cp - ah cbo', 'ah cbo5 odd', 'outdoor pharmacy'], targetTokens: ['ah cbo5 odd'] },
  { patterns: ['ah cbo - indoor', 'ah cbo5 idd', 'indoor pharmacy'], targetTokens: ['ah cbo5 idd'] },
  { patterns: ['ah cbo - instrument', 'ah cbo5 ins'], targetTokens: ['ah cbo5 ins'] },
  { patterns: ['ah cbo - lp', 'ah cbo5 lp', 'local purchase'], targetTokens: ['ah cbo5 lp sec'] },
  { patterns: ['damps - bmd - receiving', 'receiving bay', 'receving bay'], targetTokens: ['receving bay', 'receiving bay'] },
  { patterns: ['damps - bmd - ledger', 'ledger sec', 'stock control'], targetTokens: ['ledger sec', 'stock control'] },
  { patterns: ['damps - procurement', 'med proc'], targetTokens: ['med proc sec'] },
  { patterns: ['damps - instrument', 'med ins sec'], targetTokens: ['med ins sec'] },
  { patterns: ['cp - bmd', 'damps - bmd - stores', 'damps - bmd - medical gas', 'bmd'], targetTokens: ['(bmd)'] },
  { patterns: ['abh - panagoda', 'panagoda', 'abh png'], targetTokens: ['abh png'] },
  { patterns: ['ah anp', 'ah - anp', 'anuradhapura', 'abh anp'], targetTokens: ['abh anp'] },
  { patterns: ['abh - palaly', 'palaly', 'abh ply'], targetTokens: ['abh ply'] },
  { patterns: ['abh - diyathalawa', 'diyatalawa', 'abh dla'], targetTokens: ['abh dla'] },
  { patterns: ['abh - kandy', 'kandy', 'abh kdy'], targetTokens: ['abh kdy'] },
  { patterns: ['abh - minnariya', 'abh - minneriya', 'minnariya', 'minneriya', 'abh min'], targetTokens: ['abh min'] },
  { patterns: ['abh - kilinochchi', 'kilinochchi', 'afh kili'], targetTokens: ['afh kili'] },
  { patterns: ['1 slamc - medical', '1 slamc ms'], targetTokens: ['1 slamc ms'] },
  { patterns: ['2 slamc - medical', '2 slamc ms'], targetTokens: ['2 slamc ms'] },
  { patterns: ['3 slamc - medical', '3 slamc ms'], targetTokens: ['3 slamc ms'] },
  { patterns: ['4 slamc - medical', '4 slamc ms'], targetTokens: ['4 slamc ms'] },
  { patterns: ['5 slamc - medical', '5 slamc ms'], targetTokens: ['5 slamc ms'] },
  { patterns: ['field hospital - bussa', 'bussa', 'afh gall', 'galle'], targetTokens: ['afh gall'] },
  { patterns: ['field hospital - wawnia', 'field hospital - vavuniya', 'wawnia', 'vavuniya', 'afh vvn'], targetTokens: ['afh vvn'] },
  { patterns: ['field hospital - mullative', 'mullative', 'mullaitivu', 'afh mlt'], targetTokens: ['afh mlt'] },
  { patterns: ['field hospital - ampara', 'ampara', 'afh amp'], targetTokens: ['afh amp'] },
  { patterns: ['22div - trinco', 'trinco', 'afh trin'], targetTokens: ['afh trin'] },
  { patterns: ['mrs - kurunegala', 'kurunegala', 'afh kuru'], targetTokens: ['afh kuru'] },
  { patterns: ['mannar', 'afh mnr'], targetTokens: ['afh mnr'] },
  { patterns: ['rvs - ragama', 'ragama', '(rvs)'], targetTokens: ['(rvs)'] },
  { patterns: ['abimansala 1', 'abhimansala 1'], targetTokens: ['abimansala 1'] },
  { patterns: ['abimansala 2', 'abhimansala 2'], targetTokens: ['abimansala 2'] },
  { patterns: ['abimansala 3', 'abhimansala 3'], targetTokens: ['abimansala 3'] },
  { patterns: ['msm'], targetTokens: ['msm'] },
  { patterns: ['rhq slamc'], targetTokens: ['rhq slamc'] },
  { patterns: ['course - kdu', 'kdu'], targetTokens: ['(kdu', 'kdu'] },
  { patterns: ['haiti', 'haity', 'gsf haity'], targetTokens: ['gsf haity'] },
  { patterns: ['un mission', 'sudan', 'unmiss'], targetTokens: ['unmiss'] },
];

export function parseFlexibleDate(raw?: string): { iso: string; fixedTypo?: string } {
  const s = (raw || '').trim();
  if (!s) return { iso: '' };

  // 1. YYYY.MM.DD / YYYY-MM-DD / YYYY/MM/DD (also catches 3-digit year typo like 210.12.27 -> 2010-12-27)
  const ymdMatch = s.match(/^(\d{3,4})[./-](\d{1,2})[./-](\d{1,2})$/);
  if (ymdMatch) {
    let yearStr = ymdMatch[1];
    let fixedTypo: string | undefined;
    if (yearStr.length === 3 && yearStr.startsWith('2')) {
      yearStr = `20${yearStr.slice(1)}`;
      fixedTypo = `${s} → ${yearStr}-${ymdMatch[2].padStart(2, '0')}-${ymdMatch[3].padStart(2, '0')}`;
    } else if (yearStr.length === 3 && yearStr.startsWith('19')) {
      yearStr = `${yearStr}0`;
    }
    const y = Number(yearStr);
    const m = Number(ymdMatch[2]);
    const d = Number(ymdMatch[3]);
    if (y >= 1970 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return {
        iso: `${String(y)}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        fixedTypo,
      };
    }
  }

  // 2. D-MMM-YYYY or DD MMM YYYY (e.g., 25-Apr-2024, 1-Apr-2026)
  const dMonYMatch = s.match(/^(\d{1,2})[\s./-]+([a-zA-Z]{3,4})[\s./-]+(\d{2,4})$/);
  if (dMonYMatch) {
    const day = Number(dMonYMatch[1]);
    const mon = MONTH_MAP[dMonYMatch[2].toLowerCase()];
    let year = Number(dMonYMatch[3]);
    if (year < 100) year += 2000;
    if (mon && day >= 1 && day <= 31 && year >= 1970 && year <= 2100) {
      return { iso: `${year}-${mon}-${String(day).padStart(2, '0')}` };
    }
  }

  // 3. DD/MM/YYYY or DD.MM.YYYY
  const dmyMatch = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (y >= 1970 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return {
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      };
    }
  }

  return { iso: '' };
}

export function normalizeServiceNo(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\s+/g, '');
  if (!trimmed) return '';
  if (/^s\d+$/i.test(trimmed)) {
    return `S/${trimmed.slice(1)}`;
  }
  if (/^sl\d+$/i.test(trimmed)) {
    return `S/L${trimmed.slice(2)}`;
  }
  return trimmed.toUpperCase();
}

export function extractServiceDigitsKey(armyNo?: string): string {
  const raw = (armyNo || '').trim().toUpperCase();
  const digitsMatch = raw.match(/(L?\d+)$/);
  return digitsMatch ? digitsMatch[1] : raw.replace(/[^A-Z0-9]/g, '');
}

export function normalizePhoneInput(raw?: string): string {
  const cleaned = (raw || '').trim();
  if (!cleaned || cleaned === '0' || cleaned === '-') return '';
  const parts = cleaned
    .split(/[,/|]+/)
    .map((p) => p.trim().replace(/\s+/g, ''))
    .filter((p) => p && p !== '0')
    .map((p) => (/^7\d{8}$/.test(p) ? `0${p}` : p));
  return parts.join(' / ');
}

export function matchEstablishment(
  establishments: Establishment[],
  rawPlace: string | undefined,
  lang: AppLang
): { id: string; matchedName: string; exact: boolean } {
  const fallback = establishments[0];
  const place = (rawPlace || '').trim().toLowerCase();
  if (!place || establishments.length === 0) {
    return {
      id: fallback?.id || '',
      matchedName: fallback ? formatEstablishmentName(fallback.name, lang) : '-',
      exact: false,
    };
  }

  // 1. Direct ID or substring match
  const direct = establishments.find(
    (e) =>
      e.id.toLowerCase() === place ||
      e.name.toLowerCase() === place ||
      formatEstablishmentName(e.name, 'en').toLowerCase() === place ||
      formatEstablishmentName(e.name, 'si').toLowerCase() === place
  );
  if (direct) {
    return { id: direct.id, matchedName: formatEstablishmentName(direct.name, lang), exact: true };
  }

  // 2. Alias dictionary match
  for (const rule of PLACE_ALIAS_KEYWORDS) {
    if (rule.patterns.some((p) => place.includes(p))) {
      const target = establishments.find((e) => {
        const lowerName = e.name.toLowerCase();
        return rule.targetTokens.some((tok) => lowerName.includes(tok));
      });
      if (target) {
        return {
          id: target.id,
          matchedName: formatEstablishmentName(target.name, lang),
          exact: true,
        };
      }
    }
  }

  // 3. Fuzzy token overlap against English/Sinhala establishment name
  const placeWords = place
    .replace(/[()\-_/]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  let bestEst: Establishment | null = null;
  let bestScore = 0;
  for (const e of establishments) {
    const nameLower = e.name.toLowerCase();
    let score = 0;
    for (const w of placeWords) {
      if (nameLower.includes(w)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestEst = e;
    }
  }

  if (bestEst && bestScore > 0) {
    return {
      id: bestEst.id,
      matchedName: formatEstablishmentName(bestEst.name, lang),
      exact: true,
    };
  }

  return {
    id: fallback?.id || '',
    matchedName: fallback ? formatEstablishmentName(fallback.name, lang) : '-',
    exact: false,
  };
}

function splitImportLine(line: string): string[] {
  if (line.includes('\t')) {
    return line.split('\t').map((c) => c.trim());
  }
  return parseCsvLine(line);
}

export function parseBulkMembersInput(
  db: SystemDatabase,
  rawText: string,
  lang: AppLang,
  defaultPassword = '123'
): BulkImportParseResult {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  const rows: ParsedMemberRow[] = [];
  let skippedHeaders = 0;
  const seenInInput = new Map<string, number>();
  const duplicateSet = new Set<string>();
  const unmatchedSet = new Set<string>();
  const fixedDateTypos: string[] = [];

  // Index existing DB members by canonical key + numeric digits key
  const existingMap = new Map<string, Member>();
  db.members.forEach((m) => {
    existingMap.set(m.armyNo.trim().toLowerCase(), m);
    const digitsKey = extractServiceDigitsKey(m.armyNo);
    if (digitsKey) existingMap.set(`num:${digitsKey}`, m);
  });

  for (let i = 0; i < lines.length; i++) {
    const cols = splitImportLine(lines[i]);
    const joinedLower = cols.join(' ').toLowerCase();

    // Skip Excel header rows (row 1 or sub-header row "PLACE / ON DATE")
    if (
      joinedLower.includes('service no') ||
      joinedLower.includes('enlistment date') ||
      (joinedLower.includes('place') && joinedLower.includes('on date')) ||
      cols.filter(Boolean).length <= 2
    ) {
      skippedHeaders++;
      continue;
    }

    // Detect whether col 0 is SR NO (numeric) or SERVICE NO directly
    let colOffset = 0;
    if (/^\d+$/.test(cols[0] || '') && (cols[1] || '').length >= 4) {
      colOffset = 1;
    }

    const rawServiceNo = cols[colOffset] || '';
    const armyNo = normalizeServiceNo(rawServiceNo);
    if (!armyNo) continue;

    const rawRank = (cols[colOffset + 1] || '').trim();
    const name = (cols[colOffset + 2] || '').trim();
    if (!name) continue;

    const rawGender = (cols[colOffset + 3] || '').trim().toUpperCase();
    // colOffset + 4 is parent UNIT (e.g., 4 SLAMC)
    const rawEnlist = (cols[colOffset + 5] || '').trim();
    const rawTrade = (cols[colOffset + 6] || '').trim().toUpperCase();
    const rawPlace = (cols[colOffset + 7] || '').trim();
    const rawOnDate = (cols[colOffset + 8] || '').trim();
    const rawPhone = (cols[colOffset + 9] || '').trim();

    const rank = normalizeRankCode(rawRank) || '9-Pte';
    const gender: GenderType = rawGender.startsWith('F') ? 'Female' : 'Male';

    const enlistParsed = parseFlexibleDate(rawEnlist);
    if (enlistParsed.fixedTypo) fixedDateTypos.push(`${armyNo}: ${enlistParsed.fixedTypo}`);

    const postParsed = parseFlexibleDate(rawOnDate);
    if (postParsed.fixedTypo) fixedDateTypos.push(`${armyNo}: ${postParsed.fixedTypo}`);

    const phone = normalizePhoneInput(rawPhone);
    const estMatch = matchEstablishment(db.establishments, rawPlace, lang);
    if (!estMatch.exact && rawPlace) unmatchedSet.add(rawPlace);

    const matchedEst = db.establishments.find((e) => e.id === estMatch.id);
    const trade: TradeType =
      isCourseEstablishment(matchedEst) || rawTrade.includes('STUDENT')
        ? 'Student'
        : rawTrade.includes('DISP')
          ? 'Dispenser'
          : 'Pharmacist';

    const key = armyNo.toLowerCase();
    const existing =
      existingMap.get(key) || existingMap.get(`num:${extractServiceDigitsKey(armyNo)}`);

    const rowWarnings: string[] = [];
    if (seenInInput.has(key)) {
      duplicateSet.add(armyNo);
      rowWarnings.push(
        lang === 'si' ? `දත්ත ලැයිස්තුවේ දෙවරක් ඇත (${armyNo})` : `Duplicate Service No in input`
      );
    }
    seenInInput.set(key, (seenInInput.get(key) || 0) + 1);

    if (!postParsed.iso) {
      rowWarnings.push(lang === 'si' ? 'පැමිණි දිනය (ON DATE) හිස්ය' : 'Missing Posted Date');
    }
    if (!estMatch.exact && rawPlace) {
      rowWarnings.push(
        lang === 'si' ? `ස්ථානය අනුමාන කරන ලදී (${rawPlace})` : `Fallback station (${rawPlace})`
      );
    }

    const member: Member = {
      armyNo,
      rank,
      name,
      trade,
      gender,
      phone,
      enlistDate: enlistParsed.iso,
      unitId: estMatch.id,
      postDate: postParsed.iso,
      district: '',
      permAddress: '',
      tempAddress: '',
      nearestCity: '',
      nearestUnitId: estMatch.id,
      maritalStatus: 'Married',
      spouseOccupation: '',
      isSpouseInSystem: false,
      spouseArmyNo: '',
      husbandCoversWife: false,
      children: [],
      maternityLeaveStart: '',
      maternityLeaveEnd: '',
      password: defaultPassword || '123',
      verified: false,
      stationHistory: [],
    };

    rows.push({
      rowNum: rows.length + 1,
      member,
      rawRank,
      rawPlace,
      matchedEstName: estMatch.matchedName,
      exactEstMatch: estMatch.exact,
      existsInDb: !!existing,
      existingArmyNo: existing?.armyNo,
      missingPostDate: !postParsed.iso,
      missingEnlistDate: !enlistParsed.iso,
      warnings: rowWarnings,
    });
  }

  return {
    rows,
    skippedHeaders,
    duplicateArmyNos: Array.from(duplicateSet),
    unmatchedPlaces: Array.from(unmatchedSet),
    fixedDateTypos,
  };
}

export function exportMembersCsv(db: SystemDatabase, lang: AppLang): void {
  const headers = [
    'Service No',
    'Rank',
    'Name',
    'Trade',
    'Gender',
    'Current Station',
    'Posted Date',
    'Enlistment Date',
    'Phone',
    'District',
    'Nearest City',
    'Verified',
  ];
  let csv = '\uFEFF' + headers.join(',') + '\r\n';
  sortMembersByRank(db.members).forEach((m) => {
    const est = db.establishments.find((e) => e.id === m.unitId);
    const estName = est ? formatEstablishmentName(est.name, lang) : '';
    const row = [
      m.armyNo,
      getRankName(m.rank),
      m.name,
      m.trade,
      m.gender,
      estName,
      m.postDate,
      m.enlistDate || '',
      m.phone || '',
      m.district || '',
      m.nearestCity || '',
      m.verified ? 'Yes' : 'No',
    ];
    csv += row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',') + '\r\n';
  });

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `PHARMA_AND_DISPEN_Members_${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
}
