import {
  ADMIN_PASS_KEY,
  ADMIN_PASS_TS_KEY,
  DEFAULT_DEMO_ENLIST_DATES,
  DEFAULT_RANK_CADRE,
  INITIAL_DATA,
  RANK_LIST,
} from '../data/initialData';
import {
  ChildEntry,
  CoupleProximity,
  DurationInfo,
  Establishment,
  FullServiceRecord,
  Member,
  RetirementInfo,
  StationCategory,
  StationHistoryEntry,
  SystemDatabase,
} from '../types';
import { AppLang } from './i18n';
import { safeStorageGet, safeStorageSet } from './portableHtml';

export function getRankName(rankCode: string): string {
  const parts = rankCode.split('-');
  return parts.length > 1 ? parts[1] : rankCode;
}

export function getRankWeight(rankCode: string): number {
  const parts = rankCode.split('-');
  return parseInt(parts[0], 10) || 99;
}

export function compareMembersByRank(a: Member, b: Member): number {
  const wa = getRankWeight(a.rank);
  const wb = getRankWeight(b.rank);
  if (wa !== wb) return wa - wb;

  const ea = a.enlistDate || '';
  const eb = b.enlistDate || '';
  if (ea && eb && ea !== eb) return ea.localeCompare(eb);
  if (ea && !eb) return -1;
  if (!ea && eb) return 1;

  return (a.armyNo || '').localeCompare(b.armyNo || '', undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

export function sortMembersByRank(members: Member[]): Member[] {
  return [...members].sort(compareMembersByRank);
}

export function sortStationHistoryChronologically(
  history: StationHistoryEntry[] = []
): StationHistoryEntry[] {
  return [...history].sort((a, b) => {
    const fa = a.fromDate || '';
    const fb = b.fromDate || '';
    if (fa !== fb) {
      if (!fa) return -1;
      if (!fb) return 1;
      return fa.localeCompare(fb);
    }
    const ta = a.toDate || '';
    const tb = b.toDate || '';
    if (ta !== tb) {
      if (!ta) return -1;
      if (!tb) return 1;
      return ta.localeCompare(tb);
    }
    return (a.stationName || '').localeCompare(b.stationName || '');
  });
}

export function formatEstablishmentName(
  rawName?: string | null,
  lang: AppLang = 'si'
): string {
  const raw = (rawName || '').trim();
  if (!raw) return lang === 'si' ? 'නොදන්නා ආයතනයක්' : 'Unknown Establishment';

  const firstParenIdx = raw.indexOf('(');
  if (firstParenIdx === -1) {
    return raw;
  }

  const siPart = raw.slice(0, firstParenIdx).trim();
  const enMatches = Array.from(raw.matchAll(/\(([^)]+)\)/g))
    .map((m) => m[1].trim())
    .filter(Boolean);
  const enPart = enMatches.join(' / ');

  if (lang === 'en') {
    return enPart || siPart || raw;
  }
  return siPart || enPart || raw;
}

export function inferEstablishmentCategory(rawName?: string | null): StationCategory | null {
  const s = (rawName || '').trim().toLowerCase();
  if (!s) return null;
  if (/unmiss|gsf\s*hait[iy]|haiti|overseas|විදේශ/i.test(s)) {
    return 'Overseas';
  }
  if (/rhq\s*slamc|\bkdu\b|course|පාඨමාලා/i.test(s)) {
    return 'Course';
  }
  return null;
}

export function isCourseEstablishment(
  est?: Pick<Establishment, 'name' | 'category'> | null
): boolean {
  if (!est) return false;
  return est.category === 'Course' || inferEstablishmentCategory(est.name) === 'Course';
}

export function getEstablishment(
  db: SystemDatabase,
  id?: string,
  lang: AppLang = 'si'
): Establishment {
  const found = db.establishments.find((e) => e.id === id);
  if (found) {
    const inferred = inferEstablishmentCategory(found.name);
    return {
      ...found,
      category: inferred || found.category,
      name: formatEstablishmentName(found.name, lang),
    };
  }
  return {
    id: '',
    name: lang === 'si' ? 'නොදන්නා ආයතනයක්' : 'Unknown Establishment',
    category: 'Normal',
    cadreP: 0,
    cadreD: 0,
  };
}

export function getMember(db: SystemDatabase, armyNo?: string): Member | null {
  if (!armyNo) return null;
  return db.members.find((m) => m.armyNo.toLowerCase() === armyNo.toLowerCase()) || null;
}

export function calcDuration(
  startDateStr?: string,
  endDateStr?: string | null,
  lang: AppLang = 'si'
): DurationInfo {
  if (!startDateStr) return { years: 0, months: 0, totalMonths: 0, text: '-' };
  const start = new Date(startDateStr);
  const now = endDateStr ? new Date(endDateStr) : new Date();
  if (isNaN(start.getTime()) || isNaN(now.getTime())) {
    return { years: 0, months: 0, totalMonths: 0, text: '-' };
  }

  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  if (now.getDate() < start.getDate()) {
    months--;
  }
  if (months < 0) {
    years--;
    months += 12;
  }
  const totalMonths = years * 12 + months;
  const yrUnit = lang === 'si' ? 'වසර' : years === 1 ? 'yr' : 'yrs';
  const moUnit = lang === 'si' ? 'මාස' : months === 1 ? 'mo' : 'mos';
  return {
    years,
    months,
    totalMonths,
    text: `${years > 0 ? `${years} ${yrUnit} ` : ''}${months} ${moUnit}`,
  };
}

export function calcRetirementInfo(member: Member): RetirementInfo {
  const yearsRequired = member.gender === 'Female' ? 20 : 22;
  if (!member.enlistDate) {
    return {
      hasDate: false,
      yearsRequired,
      retireDate: null,
      retireDateStr: '-',
      retireYear: null,
      pensionLeaveStart: null,
      pensionLeaveStartStr: '-',
    };
  }
  const parts = member.enlistDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    return {
      hasDate: false,
      yearsRequired,
      retireDate: null,
      retireDateStr: '-',
      retireYear: null,
      pensionLeaveStart: null,
      pensionLeaveStartStr: '-',
    };
  }
  const [y, m, d] = parts;
  const retireYear = y + yearsRequired;
  const maxDay = new Date(retireYear, m, 0).getDate();
  const safeDay = Math.min(d, maxDay);
  const retireDate = new Date(retireYear, m - 1, safeDay);
  const pad = (n: number) => String(n).padStart(2, '0');
  const retireDateStr = `${retireYear}-${pad(m)}-${pad(safeDay)}`;

  const preMonthTotal = retireYear * 12 + (m - 1) - 6;
  const preYear = Math.floor(preMonthTotal / 12);
  const preMonthZeroIdx = preMonthTotal % 12;
  const preMaxDay = new Date(preYear, preMonthZeroIdx + 1, 0).getDate();
  const preSafeDay = Math.min(d, preMaxDay);
  const pensionLeaveStart = new Date(preYear, preMonthZeroIdx, preSafeDay);
  const pensionLeaveStartStr = `${preYear}-${pad(preMonthZeroIdx + 1)}-${pad(preSafeDay)}`;

  return {
    hasDate: true,
    yearsRequired,
    retireDate,
    retireDateStr,
    retireYear,
    pensionLeaveStart,
    pensionLeaveStartStr,
  };
}

export function getTodayDateStr(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isOnPreRetirementLeave(member: Member): boolean {
  const rInfo = calcRetirementInfo(member);
  if (!rInfo.hasDate) return false;
  const todayStr = getTodayDateStr();
  return todayStr >= rInfo.pensionLeaveStartStr && todayStr <= rInfo.retireDateStr;
}

export function isOnMaternityLeave(member: Member): boolean {
  if (!member || member.gender !== 'Female' || !member.maternityLeaveStart) return false;
  const todayStr = getTodayDateStr();
  if (member.maternityLeaveEnd) {
    return todayStr >= member.maternityLeaveStart && todayStr <= member.maternityLeaveEnd;
  }
  return todayStr >= member.maternityLeaveStart;
}

export function getCategoryLabel(category: StationCategory, lang: AppLang = 'si'): string {
  if (category === 'Difficult') return lang === 'si' ? 'දුෂ්කර' : 'Difficult';
  if (category === 'Course') return lang === 'si' ? 'පාඨමාලා (Course)' : 'Course';
  if (category === 'Overseas') return lang === 'si' ? 'විදේශ සේවා (Overseas)' : 'Overseas';
  return lang === 'si' ? 'සාමාන්‍ය' : 'Normal';
}

export function getMemberChildren(member?: Member | null): ChildEntry[] {
  if (!member) return [];
  if (Array.isArray(member.children) && member.children.length > 0) return member.children;
  if (member.childDob) return [{ name: 'දරුවා 1', dob: member.childDob }];
  return [];
}

export function checkChildUnder3(member: Member): boolean {
  if (member.gender !== 'Female') return false;
  const children = getMemberChildren(member);
  const now = new Date();
  for (const c of children) {
    if (!c.dob) continue;
    const dob = new Date(c.dob);
    if (isNaN(dob.getTime())) continue;
    const diffMonths = (now.getFullYear() - dob.getFullYear()) * 12 + (now.getMonth() - dob.getMonth());
    if (diffMonths < 36) return true;
  }
  return children.length === 0 ? !!member.hasChildUnder3 : false;
}

export function getUnitInCharge(db: SystemDatabase, unitId: string): Member | null {
  const membersInUnit = db.members.filter((m) => m.unitId === unitId);
  if (membersInUnit.length === 0) return null;

  membersInUnit.sort((a, b) => {
    const wa = getRankWeight(a.rank);
    const wb = getRankWeight(b.rank);
    if (wa !== wb) return wa - wb;
    if (a.trade === 'Pharmacist' && b.trade !== 'Pharmacist') return -1;
    if (b.trade === 'Pharmacist' && a.trade !== 'Pharmacist') return 1;
    const ta = a.postDate ? new Date(a.postDate).getTime() : Number.MAX_SAFE_INTEGER;
    const tb = b.postDate ? new Date(b.postDate).getTime() : Number.MAX_SAFE_INTEGER;
    return (
      (Number.isNaN(ta) ? Number.MAX_SAFE_INTEGER : ta) -
      (Number.isNaN(tb) ? Number.MAX_SAFE_INTEGER : tb)
    );
  });

  return membersInUnit[0];
}

export function isUserInCharge(db: SystemDatabase, armyNo: string): boolean {
  const m = getMember(db, armyNo);
  if (!m) return false;
  const ic = getUnitInCharge(db, m.unitId);
  return !!(ic && ic.armyNo.toLowerCase() === armyNo.toLowerCase());
}

export function calcFullServiceRecord(
  db: SystemDatabase,
  member: Member,
  lang: AppLang = 'si'
): FullServiceRecord {
  let diffMonths = 0;
  let normMonths = 0;
  let diffStationsCount = 0;
  let normStationsCount = 0;

  let hasStaffDifficult = false;
  let hasInChargeDifficult = false;

  const history = member.stationHistory || [];
  history.forEach((h) => {
    const dur = calcDuration(h.fromDate, h.toDate, lang);
    if (h.category === 'Difficult') {
      diffMonths += dur.totalMonths;
      diffStationsCount++;
      if (h.capacity === 'In-Charge') hasInChargeDifficult = true;
      else hasStaffDifficult = true;
    } else {
      normMonths += dur.totalMonths;
      normStationsCount++;
    }
  });

  const curEst = getEstablishment(db, member.unitId, lang);
  const curDur = calcDuration(member.postDate, null, lang);
  const isIc = isUserInCharge(db, member.armyNo);

  if (curEst.category === 'Difficult') {
    diffMonths += curDur.totalMonths;
    diffStationsCount++;
    if (isIc) hasInChargeDifficult = true;
    else hasStaffDifficult = true;
  } else {
    normMonths += curDur.totalMonths;
    normStationsCount++;
  }

  let coveredBySpouse = false;
  if (member.gender === 'Female' && member.isSpouseInSystem && member.spouseArmyNo) {
    const husband = getMember(db, member.spouseArmyNo);
    if (husband && husband.husbandCoversWife) {
      coveredBySpouse = true;
    }
  }

  const formatMonths = (m: number) => {
    const y = Math.floor(m / 12);
    const remM = m % 12;
    const yrUnit = lang === 'si' ? 'වසර' : y === 1 ? 'yr' : 'yrs';
    const moUnit = lang === 'si' ? 'මාස' : remM === 1 ? 'mo' : 'mos';
    return `${y > 0 ? `${y} ${yrUnit} ` : ''}${remM} ${moUnit}`;
  };

  const totalMonths = diffMonths + normMonths;

  let stageStatus: FullServiceRecord['stageStatus'] = 'none';
  if (coveredBySpouse) stageStatus = 'covered';
  else if (hasStaffDifficult && hasInChargeDifficult) stageStatus = 'both';
  else if (hasStaffDifficult) stageStatus = 'staff_only';
  else if (hasInChargeDifficult) stageStatus = 'ic_only';

  return {
    diffMonths,
    normMonths,
    totalMonths,
    diffText: formatMonths(diffMonths),
    normText: formatMonths(normMonths),
    totalText: formatMonths(totalMonths),
    diffStationsCount,
    normStationsCount,
    totalStationsCount: history.length + 1,
    hasStaffDifficult,
    hasInChargeDifficult,
    coveredBySpouse,
    stageStatus,
  };
}

export function isDueForTransfer(db: SystemDatabase, member: Member): boolean {
  const dur = calcDuration(member.postDate);
  const est = getEstablishment(db, member.unitId);
  if (est.category === 'Course' || est.category === 'Overseas') {
    return false;
  }
  if (est.category === 'Difficult') {
    return dur.totalMonths >= 6;
  }
  return dur.totalMonths >= 36;
}

export function checkCoupleProximity(
  db: SystemDatabase,
  member: Member,
  lang: AppLang = 'si'
): CoupleProximity {
  if (!member.isSpouseInSystem || !member.spouseArmyNo) {
    return { isCouple: false };
  }
  const spouse = getMember(db, member.spouseArmyNo);
  if (!spouse) return { isCouple: false };

  const memberNearStationId = member.nearestUnitId || '';
  const isMemberAtNearest = member.unitId === memberNearStationId;
  const isSpouseAtNearest = spouse.unitId === (spouse.nearestUnitId || memberNearStationId);
  const eitherAtNearest = isMemberAtNearest || isSpouseAtNearest;

  return {
    isCouple: true,
    spouse,
    isMemberAtNearest,
    isSpouseAtNearest,
    eitherAtNearest,
    coupleNearStationName: getEstablishment(db, memberNearStationId, lang).name,
  };
}

export function normalizeDbData(raw: Partial<SystemDatabase>): SystemDatabase {
  const parsed = JSON.parse(JSON.stringify(raw || {})) as SystemDatabase;

  const localPass = safeStorageGet(ADMIN_PASS_KEY);
  const localTs = Number(safeStorageGet(ADMIN_PASS_TS_KEY) || 0);
  const cloudPass = parsed.adminPassword ? String(parsed.adminPassword) : '';
  const cloudTs = Number(parsed.adminPassUpdatedAt || 0);

  if (cloudPass && cloudTs >= localTs) {
    parsed.adminPassword = cloudPass;
    parsed.adminPassUpdatedAt = cloudTs;
    safeStorageSet(ADMIN_PASS_KEY, cloudPass);
    safeStorageSet(ADMIN_PASS_TS_KEY, String(cloudTs));
  } else if (localPass) {
    parsed.adminPassword = localPass;
    parsed.adminPassUpdatedAt = localTs;
  } else {
    parsed.adminPassword = cloudPass || '123';
    parsed.adminPassUpdatedAt = cloudTs || 0;
  }

  if (!parsed.rankCadre) {
    parsed.rankCadre = JSON.parse(JSON.stringify(DEFAULT_RANK_CADRE));
  } else {
    (['Pharmacist', 'Dispenser'] as const).forEach((t) => {
      if (!parsed.rankCadre[t]) {
        parsed.rankCadre[t] = JSON.parse(JSON.stringify(DEFAULT_RANK_CADRE[t]));
      }
    });
  }

  parsed.establishments = (parsed.establishments || INITIAL_DATA.establishments).map((est) => {
    const inferred = inferEstablishmentCategory(est.name);
    return {
      ...est,
      category: inferred || est.category,
      location: est.location || est.name.split('-')[1]?.trim() || '',
      remarks: est.remarks || '',
    };
  });

  const estMap = new Map(parsed.establishments.map((e) => [e.id, e]));

  parsed.members = sortMembersByRank(
    (parsed.members || INITIAL_DATA.members).map((m) => {
      const currentEst = estMap.get(m.unitId);
      const inCourse = isCourseEstablishment(currentEst);
      const normalizedHistory = Array.isArray(m.stationHistory)
        ? sortStationHistoryChronologically(
            m.stationHistory.map((h) => {
              const inferredHist = inferEstablishmentCategory(h.stationName);
              return inferredHist ? { ...h, category: inferredHist } : h;
            })
          )
        : [];

      return {
        ...m,
        trade: inCourse ? 'Student' : m.trade,
        phone: typeof m.phone === 'undefined' ? '' : m.phone,
        enlistDate: m.enlistDate || DEFAULT_DEMO_ENLIST_DATES[m.armyNo] || '',
        children: Array.isArray(m.children) && m.children.length > 0
          ? m.children
          : m.childDob
            ? [{ name: 'දරුවා 1', dob: m.childDob }]
            : [],
        maternityLeaveStart: m.maternityLeaveStart || '',
        maternityLeaveEnd: m.maternityLeaveEnd || '',
        stationHistory: normalizedHistory,
      };
    })
  );

  parsed.requests = Array.isArray(parsed.requests) ? parsed.requests : [];
  parsed.isPublished = !!parsed.isPublished;

  return parsed;
}

export function normalizeRankCode(raw?: string): string | null {
  if (!raw) return null;
  const s = String(raw).trim().toLowerCase();
  for (const r of RANK_LIST) {
    const shortName = getRankName(r.code).toLowerCase();
    const compactShort = shortName.replace(/[\s/.-]/g, '');
    const compactInput = s.replace(/[\s/.-]/g, '');
    if (
      s === r.code.toLowerCase() ||
      s === shortName ||
      compactInput === compactShort ||
      s.includes(shortName + ' ') ||
      s.includes('(' + shortName)
    ) {
      return r.code;
    }
  }
  if (s.includes('capt') || s.includes('කැප්ටන්')) return '1-Capt';
  if (s.includes('lt') && !s.includes('s/sgt')) return '2-Lt';
  if (s.includes('wo ii') || s.includes('wo2') || s.includes('wo-ii') || s.includes('නිලධාරී 2')) return '4-WO II';
  if (s.includes('wo i') || s.includes('wo1') || s.includes('wo-i') || s.includes('නිලධාරී 1')) return '3-WO I';
  if (s.includes('s/sgt') || s.includes('ssgt') || s.includes('මාණ්ඩලික')) return '5-S/Sgt';
  if (s.includes('sgt') || s.includes('සැරයන්')) return '6-Sgt';
  if (s.includes('l/cpl') || s.includes('lcpl') || s.includes('ලාන්ස්')) return '8-L/Cpl';
  if (s.includes('cpl') || s.includes('කෝප්‍රල්')) return '7-Cpl';
  if (s.includes('pte') || s.includes('සෙබල')) return '9-Pte';
  return null;
}

export function parseCsvLine(text: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === ',' && !inQuotes) {
      result.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  result.push(cur);
  return result;
}
