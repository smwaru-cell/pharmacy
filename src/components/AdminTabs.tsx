import React, { useState } from 'react';
import { DEFAULT_RANK_CADRE, INITIAL_DATA, RANK_LIST } from '../data/initialData';
import {
  ChildEntry,
  Establishment,
  FullServiceRecord,
  GenderType,
  Member,
  StationCategory,
  SystemDatabase,
  TradeType,
} from '../types';
import {
  calcDuration,
  calcFullServiceRecord,
  calcRetirementInfo,
  checkChildUnder3,
  checkCoupleProximity,
  compareMembersByRank,
  formatEstablishmentName,
  getCategoryLabel,
  getEstablishment,
  getMember,
  getMemberChildren,
  getRankName,
  getUnitInCharge,
  inferEstablishmentCategory,
  isCourseEstablishment,
  isDueForTransfer,
  isOnMaternityLeave,
  isOnPreRetirementLeave,
  normalizeDbData,
  normalizeRankCode,
  parseCsvLine,
  sortMembersByRank,
  sortStationHistoryChronologically,
} from '../utils/calculations';
import { useLanguage } from '../utils/i18n';
import {
  BulkImportParseResult,
  exportMembersCsv,
  extractServiceDigitsKey,
  parseBulkMembersInput,
} from '../utils/memberBulkImport';
import { useFeedback } from '../utils/uiFeedback';
import { reloadEmbeddedPortableSnapshot } from '../utils/firebaseSync';
import {
  exportPortableHtmlFile,
  getPortableExportTimestamp,
  isPortableMode,
} from '../utils/portableHtml';
import { SmartServiceHistoryImporter } from './SmartServiceHistoryImporter';

// --- Shared Badges ---
function StageStatusText({ srv }: { srv: FullServiceRecord }) {
  const { bi } = useLanguage();
  if (srv.coveredBySpouse) {
    return <span className="text-xs font-semibold text-purple-800">🛡️ {bi('ස්වාමිපුරුෂයා විසින් ආවරණයයි', 'Covered by Spouse')}</span>;
  }
  if (srv.stageStatus === 'both') {
    return <span className="text-xs font-semibold text-emerald-700">🏆 {bi('අදියර 2ම සම්පූර්ණයි (Staff + In-Charge)', 'Both Stages Complete (Staff + In-Charge)')}</span>;
  }
  if (srv.stageStatus === 'staff_only') {
    return <span className="text-xs font-semibold text-amber-700">⚠️ {bi('අංශ ප්‍රධානී දුෂ්කර සේවය ඉතිරිව ඇත', 'In-Charge Difficult Stage Pending')}</span>;
  }
  if (srv.stageStatus === 'ic_only') {
    return <span className="text-xs font-semibold text-amber-700">⚠️ {bi('කාර්ය මණ්ඩල දුෂ්කර සේවය ඉතිරිව ඇත', 'Staff Difficult Stage Pending')}</span>;
  }
  return <span className="text-xs font-semibold text-rose-700">❌ {bi('අදියර 2ම ඉතිරිව ඇත', 'Both Stages Pending')}</span>;
}

function CategoryText({ category, detailed = false }: { category: StationCategory; detailed?: boolean }) {
  const { bi } = useLanguage();
  if (category === 'Difficult') {
    return <span className="text-xs font-semibold text-rose-700">{detailed ? bi('දුෂ්කර (මාස 6)', 'Difficult (6 Mos)') : bi('දුෂ්කර', 'Difficult')}</span>;
  }
  if (category === 'Course') {
    return <span className="text-xs font-semibold text-blue-700">🎓 {bi('පාඨමාලා (Course)', 'Course')}</span>;
  }
  if (category === 'Overseas') {
    return <span className="text-xs font-semibold text-violet-700">✈️ {bi('විදේශ සේවා (Overseas)', 'Overseas')}</span>;
  }
  return <span className="text-xs font-semibold text-emerald-700">{detailed ? bi('සාමාන්‍ය (වසර 3)', 'Normal (3 Yrs)') : bi('සාමාන්‍ය', 'Normal')}</span>;
}

// --- 1. Cadre & In-Charge Tab ---
interface CadreTabProps {
  db: SystemDatabase;
  isGuest: boolean;
  onImportCsv: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onDownloadCsv: () => void;
}

export const CadreTab: React.FC<CadreTabProps> = ({ db, isGuest, onImportCsv, onDownloadCsv }) => {
  const { lang, bi } = useLanguage();
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900">🏥 {bi('ආයතන අනුව අනුමත සංස්ථාව සහ වත්මන් In-Charge', 'Establishment Approved Cadre & Current In-Charge')}</h3>
          <p className="text-xs text-slate-600 mt-1">
            {bi(
              'සෑම රෝහලකම / ආයතනයකම පවතින අනුමත ඖෂධවේදීන් හා ඖෂධ සංයෝජක සංස්ථාව (Cadre), සේවයේ නියුතු ගණන සහ ස්වයංක්‍රීය ජ්‍යෙෂ්ඨතා අනුපිළිවෙල අනුව තෝරාගත් වත්මන් In-Charge මෙහි දැක්වේ.',
              'Displays the approved Pharmacist and Dispenser cadre, active posted strength, and seniority-ranked In-Charge for each hospital/establishment.'
            )}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full sm:w-auto">
          <button type="button" onClick={onDownloadCsv} className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-semibold cursor-pointer">
            📥 {bi('Cadre Excel/CSV බාගන්න', 'Download Cadre CSV')}
          </button>
          {!isGuest && (
            <label className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-[#1b4332] hover:bg-[#133224] text-white text-xs font-semibold cursor-pointer">
              📤 {bi('Excel/CSV මඟින් Update කරන්න', 'Update via CSV')}
              <input type="file" accept=".csv" className="hidden" onChange={onImportCsv} />
            </label>
          )}
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5 tabular-nums">
        {db.establishments.map((est) => {
          const pharms = db.members.filter((m) => m.unitId === est.id && m.trade === 'Pharmacist');
          const disps = db.members.filter((m) => m.unitId === est.id && m.trade === 'Dispenser');
          const students = db.members.filter((m) => m.unitId === est.id && m.trade === 'Student');
          const ic = getUnitInCharge(db, est.id);

          const statusBadge = (curr: number, cadre: number) => {
            if (curr === cadre) return <span className="text-emerald-700 font-semibold">· {bi('සම්පූර්ණයි', 'Filled')}</span>;
            if (curr > cadre) return <span className="text-amber-700 font-semibold">· {bi('අතිරික්ත', 'Excess')} (+{curr - cadre})</span>;
            return <span className="text-rose-700 font-semibold">· {bi('හිඟයි', 'Vacancy')} (-{cadre - curr})</span>;
          };

          return (
            <div key={est.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900 leading-snug">{formatEstablishmentName(est.name, lang)}</div>
                  {est.location && <div className="text-[11px] text-slate-500 mt-0.5">📍 {est.location}</div>}
                </div>
                <div className="shrink-0"><CategoryText category={est.category} detailed /></div>
              </div>
              {(students.length > 0 || isCourseEstablishment(est)) && (
                <div className="text-[11px] text-blue-700 font-semibold">
                  🎓 {bi('පාඨමාලා ශිෂ්‍ය (Students):', 'Course Students:')} {students.length}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-200/80">
                <div>
                  <div className="text-[11px] text-slate-500">Pharmacists</div>
                  <div className="font-semibold text-slate-900">
                    <b>{est.cadreP}</b> / <b>{pharms.length}</b> {statusBadge(pharms.length, est.cadreP)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Dispensers</div>
                  <div className="font-semibold text-slate-900">
                    <b>{est.cadreD}</b> / <b>{disps.length}</b> {statusBadge(disps.length, est.cadreD)}
                  </div>
                </div>
              </div>
              <div className="text-xs pt-1 border-t border-slate-200/80">
                <span className="text-slate-500">{bi('වත්මන් In-Charge:', 'Current In-Charge:')} </span>
                {ic ? (
                  <span className="text-slate-900">
                    <b>{getRankName(ic.rank)} {ic.name}</b> <span className="text-slate-500">({ic.armyNo})</span>
                  </span>
                ) : (
                  <span className="text-slate-400">({bi('පත් කර නොමැත', 'Not Assigned')})</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-xs border-collapse border border-slate-200">
          <thead>
            <tr className="bg-[#1b4332] text-white">
              <th className="p-2.5 text-left border border-slate-200">{bi('ආයතනය සහ පිහිටීම', 'Establishment & Location')}</th>
              <th className="p-2.5 text-left border border-slate-200">{bi('කාණ්ඩය', 'Category')}</th>
              <th className="p-2.5 text-left border border-slate-200">{bi('Pharmacists (අනුමත / සිටින / තත්ත්වය)', 'Pharmacists (Approved / Active / Status)')}</th>
              <th className="p-2.5 text-left border border-slate-200">{bi('Dispensers (අනුමත / සිටින / තත්ත්වය)', 'Dispensers (Approved / Active / Status)')}</th>
              <th className="p-2.5 text-left border border-slate-200">{bi('වත්මන් In-Charge (ස්වයංක්‍රීය)', 'Current In-Charge (Auto)')}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {db.establishments.map((est) => {
              const pharms = db.members.filter((m) => m.unitId === est.id && m.trade === 'Pharmacist');
              const disps = db.members.filter((m) => m.unitId === est.id && m.trade === 'Dispenser');
              const students = db.members.filter((m) => m.unitId === est.id && m.trade === 'Student');
              const ic = getUnitInCharge(db, est.id);

              const statusBadge = (curr: number, cadre: number) => {
                if (curr === cadre) return <span className="text-emerald-700 font-semibold">· {bi('සම්පූර්ණයි', 'Filled')}</span>;
                if (curr > cadre) return <span className="text-amber-700 font-semibold">· {bi('අතිරික්ත', 'Excess')} (+{curr - cadre})</span>;
                return <span className="text-rose-700 font-semibold">· {bi('හිඟයි', 'Vacancy')} (-{cadre - curr})</span>;
              };

              return (
                <tr key={est.id} className="hover:bg-slate-50">
                  <td className="p-2.5 border border-slate-200">
                    <div className="font-semibold text-slate-900">{formatEstablishmentName(est.name, lang)}</div>
                    {est.location && <div className="text-[11px] text-slate-500">📍 {est.location}</div>}
                    {(students.length > 0 || isCourseEstablishment(est)) && (
                      <div className="text-[11px] text-blue-700 font-semibold mt-0.5">
                        🎓 {bi('පාඨමාලා ශිෂ්‍ය (Students):', 'Course Students:')} {students.length}
                      </div>
                    )}
                  </td>
                  <td className="p-2.5 border border-slate-200"><CategoryText category={est.category} detailed /></td>
                  <td className="p-2.5 border border-slate-200">
                    <b>{est.cadreP}</b> / <b>{pharms.length}</b> {statusBadge(pharms.length, est.cadreP)}
                  </td>
                  <td className="p-2.5 border border-slate-200">
                    <b>{est.cadreD}</b> / <b>{disps.length}</b> {statusBadge(disps.length, est.cadreD)}
                  </td>
                  <td className="p-2.5 border border-slate-200">
                    {ic ? (
                      <span>
                        <b>{getRankName(ic.rank)} {ic.name}</b> <span className="text-slate-500">({ic.armyNo} · {ic.trade})</span>
                      </span>
                    ) : (
                      <span className="text-slate-400">({bi('පත් කර නොමැත', 'Not Assigned')})</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- 2. Rank Cadre Tab (Pharmacist / Dispenser) ---
interface RankCadreTabProps {
  db: SystemDatabase;
  trade: 'Pharmacist' | 'Dispenser';
  isGuest: boolean;
  onUpdateDb: (next: SystemDatabase) => void;
}

export const RankCadreTab: React.FC<RankCadreTabProps> = ({ db, trade, isGuest, onUpdateDb }) => {
  const { lang, bi } = useLanguage();
  const { notify } = useFeedback();
  const tradeCadre = (db.rankCadre && db.rankCadre[trade]) || {};
  const [draftCounts, setDraftCounts] = useState<Record<string, number>>(() => ({ ...tradeCadre }));

  React.useEffect(() => {
    setDraftCounts({ ...((db.rankCadre && db.rankCadre[trade]) || {}) });
  }, [db.rankCadre, trade]);

  const rows = RANK_LIST.map((r) => {
    const approved = Number(draftCounts[r.code]) || 0;
    const rankMembers = sortMembersByRank(
      (db.members || []).filter((m) => m.trade === trade && m.rank === r.code)
    );
    const actual = rankMembers.length;
    return { r, approved, actual, rankMembers };
  });

  const totalApproved = rows.reduce((s, r) => s + r.approved, 0);
  const totalActual = rows.reduce((s, r) => s + r.actual, 0);
  const totalVacancy = totalApproved - totalActual;

  const handleSaveManual = () => {
    const nextRankCadre = JSON.parse(JSON.stringify(db.rankCadre || DEFAULT_RANK_CADRE));
    nextRankCadre[trade] = { ...draftCounts };
    onUpdateDb({ ...db, rankCadre: nextRankCadre });
    notify(
      lang === 'si'
        ? `${trade} නිල සංස්ථා සංඛ්‍යා සාර්ථකව සුරකින ලදී!`
        : `${trade} rank cadre figures saved successfully!`,
      'success'
    );
  };

  const handleDownloadCsv = () => {
    const headers = [
      'Rank Code',
      'Rank',
      `${trade} Approved Cadre`,
      'Current Strength',
      'Vacancy',
    ];
    let csv = '\uFEFF' + headers.map((h) => `"${h}"`).join(',') + '\r\n';
    rows.forEach((row) => {
      const vacancy = row.approved - row.actual;
      csv += [row.r.code, lang === 'si' ? row.r.label : getRankName(row.r.code), row.approved, row.actual, vacancy]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',') + '\r\n';
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `PHARMA_AND_DISPEN_${trade}_Rank_Cadre_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  const handleUploadCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = String(evt.target?.result || '');
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length <= 1) {
          notify(bi('CSV ගොනුවේ දත්ත පේළි හමු නොවීය.', 'No data rows found in the CSV file.'), 'error');
          return;
        }
        const nextRankCadre = JSON.parse(JSON.stringify(db.rankCadre || DEFAULT_RANK_CADRE));
        const headerCols = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
        const pharmaColIdx = headerCols.findIndex((h) => h.includes('pharma') || h.includes('ඖෂධවේදී'));
        const dispColIdx = headerCols.findIndex((h) => h.includes('disp') || h.includes('සංයෝජක'));
        const approvedColIdx = headerCols.findIndex((h) => h.includes('approved') || h.includes('cadre') || h.includes('අනුමත'));

        let updatedRows = 0;
        for (let i = 1; i < lines.length; i++) {
          const cols = parseCsvLine(lines[i]);
          if (cols.length < 2) continue;
          const rankCode = normalizeRankCode(cols[0]) || normalizeRankCode(cols[1]);
          if (!rankCode) continue;

          if (pharmaColIdx !== -1 && dispColIdx !== -1) {
            const pVal = parseInt(cols[pharmaColIdx], 10);
            const dVal = parseInt(cols[dispColIdx], 10);
            if (!isNaN(pVal)) nextRankCadre.Pharmacist[rankCode] = Math.max(0, pVal);
            if (!isNaN(dVal)) nextRankCadre.Dispenser[rankCode] = Math.max(0, dVal);
            updatedRows++;
          } else {
            const targetIdx = approvedColIdx !== -1 ? approvedColIdx : cols.length >= 3 && !isNaN(parseInt(cols[2], 10)) ? 2 : 1;
            const val = parseInt(cols[targetIdx], 10);
            if (!isNaN(val)) {
              nextRankCadre[trade][rankCode] = Math.max(0, val);
              updatedRows++;
            }
          }
        }
        onUpdateDb({ ...db, rankCadre: nextRankCadre });
        notify(
          lang === 'si'
            ? `සාර්ථකයි! නිලයන් ${updatedRows} ක අනුමත සංස්ථා සංඛ්‍යා CSV ගොනුවෙන් ඇතුළත් කරන ලදී.`
            : `Success! Imported approved cadre figures for ${updatedRows} ranks from CSV.`,
          'success'
        );
      } catch {
        notify(bi('CSV ගොනුව කියවීමේදී දෝෂයක් සිදුවිය.', 'Error reading the CSV file.'), 'error');
      }
      e.target.value = '';
    };
    reader.readAsText(file, 'UTF-8');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              {trade === 'Pharmacist'
                ? bi('💊 ඖෂධවේදී (Pharmacist) නිල සංස්ථාව හා පුරප්පාඩු', '💊 Pharmacist Rank Cadre & Vacancies')
                : bi('🩺 ඖෂධ සංයෝජක (Dispenser) නිල සංස්ථාව හා පුරප්පාඩු', '🩺 Dispenser Rank Cadre & Vacancies')}
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              {bi(
                'නිල අනුව අනුමත සංස්ථා (Rank Cadre) Excel/CSV ගොනුව Upload කිරීමෙන් හෝ පහත වගුවේ සංඛ්‍යා වෙනස් කිරීමෙන් පුරප්පාඩු ස්වයංක්‍රීයව ගණනය වේ.',
                'Upload an approved Rank Cadre CSV file or edit numbers below to automatically calculate vacancies.'
              )}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full sm:w-auto">
            <button type="button" onClick={handleDownloadCsv} className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-cyan-700 text-white text-xs font-semibold cursor-pointer">
              📥 {bi('Excel/CSV බාගන්න', 'Download CSV')}
            </button>
            {!isGuest && (
              <>
                <label className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-[#1b4332] text-white text-xs font-semibold cursor-pointer">
                  📤 {bi('Excel/CSV Upload කරන්න', 'Upload CSV')}
                  <input type="file" accept=".csv" className="hidden" onChange={handleUploadCsv} />
                </label>
                <button type="button" onClick={handleSaveManual} className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
                  💾 {bi('සංස්ථා සුරකින්න', 'Save Cadre')}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 tabular-nums">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-center">
            <div className="text-xs text-slate-600">{bi('මුළු අනුමත සංස්ථාව (Approved)', 'Total Approved Cadre')}</div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{totalApproved}</div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-center">
            <div className="text-xs text-slate-600">{bi('දැනට සිටින ගණන (Actual)', 'Current Strength (Actual)')}</div>
            <div className="text-2xl font-bold text-cyan-800 mt-1">{totalActual}</div>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-center">
            <div className="text-xs text-slate-600">{bi('පුරප්පාඩු / තත්ත්වය (Vacancies)', 'Vacancies / Status')}</div>
            <div className={`text-2xl font-bold mt-1 ${totalVacancy > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
              {totalVacancy > 0 ? totalVacancy : totalVacancy === 0 ? '0' : `+${Math.abs(totalVacancy)}`}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5 tabular-nums">
        {rows.map(({ r, approved, actual, rankMembers }) => {
          const diff = approved - actual;
          return (
            <div key={r.code} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="font-bold text-sm text-slate-900">{lang === 'si' ? r.label : getRankName(r.code)}</div>
                <div className="text-xs font-semibold shrink-0">
                  {diff === 0 ? (
                    <span className="text-emerald-700">✅ {bi('සම්පූර්ණයි (0)', 'Filled (0)')}</span>
                  ) : diff > 0 ? (
                    <span className="text-rose-700">⚠️ {bi('පුරප්පාඩු', 'Vacancies')} {diff}</span>
                  ) : (
                    <span className="text-amber-700">➕ {bi('අතිරික්ත', 'Excess')} +{Math.abs(diff)}</span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 items-center pt-1 border-t border-slate-100 text-xs">
                <div>
                  <span className="block text-[11px] text-slate-500 mb-1">{bi('අනුමත සංස්ථාව', 'Approved Cadre')}</span>
                  {isGuest ? (
                    <b className="text-base text-slate-900">{approved}</b>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      value={approved}
                      onChange={(e) => setDraftCounts((prev) => ({ ...prev, [r.code]: Math.max(0, parseInt(e.target.value, 10) || 0) }))}
                      className="w-24 min-h-[44px] px-2.5 py-1.5 text-center font-bold border border-slate-300 rounded-lg"
                    />
                  )}
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500 mb-1">{bi('දැනට සිටින ගණන', 'Current Strength')}</span>
                  <span className="text-lg font-bold text-slate-900">{actual}</span>
                </div>
              </div>
              {rankMembers.length > 0 && (
                <div className="text-xs text-slate-600 pt-1.5 border-t border-slate-100 leading-relaxed">
                  <span className="text-slate-500">{bi('සාමාජිකයින්:', 'Personnel:')} </span>
                  {rankMembers.map((m) => `${m.armyNo} (${m.name})`).join(' · ')}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs border-collapse border border-slate-200">
          <thead>
            <tr className="bg-[#1b4332] text-white">
              <th className="p-2.5 text-left border border-slate-200">{bi('නිලය (Rank)', 'Rank')}</th>
              <th className="p-2.5 text-center border border-slate-200">{bi('අනුමත සංස්ථාව', 'Approved Cadre')}</th>
              <th className="p-2.5 text-center border border-slate-200">{bi('දැනට සිටින ගණන', 'Current Strength')}</th>
              <th className="p-2.5 text-center border border-slate-200">{bi('පුරප්පාඩු / තත්ත්වය', 'Vacancies / Status')}</th>
              <th className="p-2.5 text-left border border-slate-200">{bi('දැනට සිටින සාමාජිකයින්', 'Current Personnel')}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map(({ r, approved, actual, rankMembers }) => {
              const diff = approved - actual;
              return (
                <tr key={r.code} className="hover:bg-slate-50">
                  <td className="p-2.5 border border-slate-200 font-semibold">{lang === 'si' ? r.label : getRankName(r.code)}</td>
                  <td className="p-2.5 border border-slate-200 text-center">
                    {isGuest ? (
                      <b>{approved}</b>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        value={approved}
                        onChange={(e) => setDraftCounts((prev) => ({ ...prev, [r.code]: Math.max(0, parseInt(e.target.value, 10) || 0) }))}
                        className="w-20 px-2 py-1 text-center font-bold border border-slate-300 rounded"
                      />
                    )}
                  </td>
                  <td className="p-2.5 border border-slate-200 text-center font-bold text-slate-900">{actual}</td>
                  <td className="p-2.5 border border-slate-200 text-center font-semibold">
                    {diff === 0 ? (
                      <span className="text-emerald-700">✅ {bi('සම්පූර්ණයි (0)', 'Filled (0)')}</span>
                    ) : diff > 0 ? (
                      <span className="text-rose-700">⚠️ {bi('පුරප්පාඩු', 'Vacancies')} {diff}</span>
                    ) : (
                      <span className="text-amber-700">➕ {bi('අතිරික්ත', 'Excess')} +{Math.abs(diff)}</span>
                    )}
                  </td>
                  <td className="p-2.5 border border-slate-200">
                    {rankMembers.length > 0 ? (
                      <span className="text-slate-700">
                        {rankMembers.map((m) => `${m.armyNo} (${m.name})`).join(' · ')}
                      </span>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-slate-100 font-bold">
              <td className="p-2.5 border border-slate-200">{bi('මුළු එකතුව (Total', 'Total')} - {trade}{bi(')', '')}</td>
              <td className="p-2.5 border border-slate-200 text-center">{totalApproved}</td>
              <td className="p-2.5 border border-slate-200 text-center">{totalActual}</td>
              <td className="p-2.5 border border-slate-200 text-center">
                {totalVacancy === 0
                  ? bi('සම්පූර්ණයි (0)', 'Filled (0)')
                  : totalVacancy > 0
                    ? `${bi('මුළු පුරප්පාඩු:', 'Total Vacancies:')} ${totalVacancy}`
                    : `${bi('මුළු අතිරික්තය:', 'Total Excess:')} +${Math.abs(totalVacancy)}`}
              </td>
              <td className="p-2.5 border border-slate-200">-</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- 3. Transfer Board Tab ---
interface TransferBoardTabProps {
  db: SystemDatabase;
  isGuest: boolean;
  onTogglePublish: () => void;
  onOpenHistory: (armyNo: string) => void;
  onOpenBoardModal: (reqId: string) => void;
}

export const TransferBoardTab: React.FC<TransferBoardTabProps> = ({
  db,
  isGuest,
  onTogglePublish,
  onOpenHistory,
  onOpenBoardModal,
}) => {
  const { lang, bi } = useLanguage();
  const dueList = sortMembersByRank(db.members.filter((m) => isDueForTransfer(db, m)));
  const sortedRequests = [...db.requests].sort((a, b) => {
    const ma = getMember(db, a.armyNo);
    const mb = getMember(db, b.armyNo);
    if (ma && mb) return compareMembersByRank(ma, mb);
    if (ma) return -1;
    if (mb) return 1;
    return 0;
  });

  const doExport = () => {
    let csv = '\uFEFF';
    csv += 'Service No,Rank,Name,Trade,Current Station,Nearest Station,Nearest City,Permanent Address,Difficult 2-Stage Status,Couple Status,Spouse Service No,Preference 1,Preference 2,Preference 3,Reason,In-Charge Recommendation,Board Status,Allocated Station,Remarks,Past Stations Details\n';
    sortedRequests.forEach((req) => {
      const m = getMember(db, req.armyNo);
      if (!m) return;
      const curEst = getEstablishment(db, m.unitId, lang).name.replace(/,/g, ' ');
      const srv = calcFullServiceRecord(db, m, lang);
      const nearestEst = getEstablishment(db, m.nearestUnitId, lang).name.replace(/,/g, ' ');
      const couple = checkCoupleProximity(db, m, lang);
      const p1 = getEstablishment(db, req.pref1, lang).name.replace(/,/g, ' ');
      const p2 = getEstablishment(db, req.pref2, lang).name.replace(/,/g, ' ');
      const p3 = getEstablishment(db, req.pref3, lang).name.replace(/,/g, ' ');
      const alloc = req.allocatedUnitId ? getEstablishment(db, req.allocatedUnitId, lang).name.replace(/,/g, ' ') : '-';
      const pastSummary = sortStationHistoryChronologically(m.stationHistory || [])
        .map((h) => `${h.stationName} [${h.category}|${h.capacity || 'Staff'}]: ${h.fromDate} to ${h.toDate}`)
        .join('; ');
      const row = [
        m.armyNo, getRankName(m.rank), m.name, m.trade, curEst, nearestEst,
        m.nearestCity || '', m.permAddress || '', srv.stageStatus,
        couple.isCouple ? 'Couple' : 'Single', m.spouseArmyNo || '',
        p1, p2, p3, req.reason || '', req.icRecommended || 'Pending',
        req.boardStatus || 'Pending', alloc, req.boardRemarks || '', pastSummary,
      ];
      csv += row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',') + '\n';
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `PHARMA_AND_DISPEN_Transfers_${new Date().toISOString().slice(0, 10)}.csv`);
    link.click();
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900">📋 {bi('වාර්ෂික ස්ථාන මාරු මණ්ඩලය (Transfer Board)', 'Annual Transfer Board')}</h3>
          <p className="text-xs text-slate-600 mt-0.5">{bi('සේවා කාල සුදුසුකම් සහ ස්ථාන මාරු ඉල්ලුම්පත් පරීක්ෂා කිරීම', 'Review transfer eligibility and member transfer applications')}</p>
        </div>
        <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full sm:w-auto">
          {!isGuest && (
            <button
              type="button"
              onClick={onTogglePublish}
              className={`min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer ${db.isPublished ? 'bg-slate-600' : 'bg-emerald-700'}`}
            >
              {db.isPublished
                ? bi('🔄 Publish අවලංගු කරන්න', '🔄 Unpublish List')
                : bi('📢 අවසන් ලැයිස්තුව Publish කරන්න', '📢 Publish Final List')}
            </button>
          )}
          <button type="button" onClick={doExport} className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-cyan-700 text-white text-xs font-semibold cursor-pointer">
            📥 {bi('Excel බාගන්න', 'Export CSV')}
          </button>
        </div>
      </div>

      {db.isPublished && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          ✅ {bi('අවසන් ස්ථාන මාරු ලැයිස්තුව ප්‍රකාශයට පත් කර ඇත! (සියලුම සාමාජිකයින්ට ප්‍රතිඵල දර්ශනය වේ)', 'Final transfer list is published! (Results are visible to all members)')}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3">
        <h4 className="font-bold text-slate-900 text-sm">1. {bi('සේවා කාලය සම්පූර්ණ වූවන් (සාමාන්‍ය වසර 3 / දුෂ්කර මාස 6)', 'Due for Transfer (Normal 3 Yrs / Difficult 6 Mos)')}</h4>

        {/* Mobile Cards for Due List */}
        <div className="md:hidden space-y-2.5 tabular-nums">
          {dueList.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500 border border-slate-200 rounded-lg">
              {bi('සේවා කාලය සම්පූර්ණ කළ සාමාජිකයින් නොමැත.', 'No personnel currently due for transfer.')}
            </div>
          ) : (
            dueList.map((m) => {
              const est = getEstablishment(db, m.unitId, lang);
              const dur = calcDuration(m.postDate, undefined, lang);
              const isMotherUnder3 = checkChildUnder3(m);
              const srv = calcFullServiceRecord(db, m, lang);
              const nearestEstName = getEstablishment(db, m.nearestUnitId, lang).name;
              const couple = checkCoupleProximity(db, m, lang);

              return (
                <div key={m.armyNo} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900">{getRankName(m.rank)} {m.name}</div>
                      <div className="text-[11px] text-slate-500">{m.armyNo} · {m.trade}</div>
                    </div>
                    <span className="font-bold text-amber-800 shrink-0">{dur.text}</span>
                  </div>
                  <div className="space-y-1 text-slate-700 pt-1 border-t border-slate-200/80">
                    <div><span className="text-slate-500">{bi('වත්මන් ස්ථානය:', 'Current:')}</span> <b>{est.name}</b></div>
                    <div><span className="text-slate-500">{bi('නිවසට ආසන්න:', 'Nearest:')}</span> <b>{nearestEstName}</b> ({m.nearestCity || m.district || '-'})</div>
                    <div><StageStatusText srv={srv} /></div>
                    <div className="flex flex-wrap gap-2 items-center">
                      {isMotherUnder3
                        ? <span className="text-pink-700 font-semibold">⚠️ {bi('මවක් (<3)', 'Mother (<3y)')}</span>
                        : srv.coveredBySpouse
                          ? <span className="text-purple-700 font-semibold">🛡️ {bi('සහකරු ආවරණය', 'Spouse Covered')}</span>
                          : <span className="text-emerald-700">{bi('සාමාන්‍ය', 'Standard')}</span>}
                      {couple.isCouple && couple.spouse && <span className="text-blue-700">· 👫 {couple.spouse.armyNo}</span>}
                    </div>
                  </div>
                  <button type="button" onClick={() => onOpenHistory(m.armyNo)} className="w-full min-h-[44px] rounded-lg bg-cyan-700 text-white text-xs font-semibold cursor-pointer">
                    📜 {bi('ඉතිහාසය බලන්න', 'View History')}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table for Due List */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-slate-200">
            <thead>
              <tr className="bg-[#1b4332] text-white">
                <th className="p-2 text-left border border-slate-200">Service No & Rank</th>
                <th className="p-2 text-left border border-slate-200">{bi('නම', 'Name')}</th>
                <th className="p-2 text-left border border-slate-200">Trade</th>
                <th className="p-2 text-left border border-slate-200">{bi('වත්මන් ස්ථානය', 'Current Station')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('වත්මන් කාලය', 'Tenure')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('දුෂ්කර අදියර තත්ත්වය', '2-Stage Status')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('නිවසට ආසන්න ස්ථානය', 'Nearest to Home')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('විශේෂ තත්ත්වය', 'Special Status')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('ක්‍රියාමාර්ග', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {dueList.length === 0 ? (
                <tr><td colSpan={9} className="p-4 text-center text-slate-500">{bi('සේවා කාලය සම්පූර්ණ කළ සාමාජිකයින් නොමැත.', 'No personnel currently due for transfer.')}</td></tr>
              ) : (
                dueList.map((m) => {
                  const est = getEstablishment(db, m.unitId, lang);
                  const dur = calcDuration(m.postDate, undefined, lang);
                  const isMotherUnder3 = checkChildUnder3(m);
                  const srv = calcFullServiceRecord(db, m, lang);
                  const nearestEstName = getEstablishment(db, m.nearestUnitId, lang).name;
                  const couple = checkCoupleProximity(db, m, lang);

                  return (
                    <tr key={m.armyNo} className="hover:bg-slate-50">
                      <td className="p-2 border border-slate-200"><b>{m.armyNo}</b> ({getRankName(m.rank)})</td>
                      <td className="p-2 border border-slate-200">{m.name}</td>
                      <td className="p-2 border border-slate-200">{m.trade}</td>
                      <td className="p-2 border border-slate-200">{est.name}</td>
                      <td className="p-2 border border-slate-200 font-bold">{dur.text}</td>
                      <td className="p-2 border border-slate-200"><StageStatusText srv={srv} /></td>
                      <td className="p-2 border border-slate-200">
                        <b>{nearestEstName}</b><br /><span className="text-slate-500">{m.nearestCity || m.district || '-'}</span>
                      </td>
                      <td className="p-2 border border-slate-200">
                        {isMotherUnder3
                          ? <span className="text-pink-700 font-semibold">⚠️ {bi('මවක් (<3)', 'Mother (<3y)')}</span>
                          : srv.coveredBySpouse
                            ? <span className="text-purple-700 font-semibold">🛡️ {bi('සහකරු ආවරණය', 'Spouse Covered')}</span>
                            : <span className="text-emerald-700">{bi('සාමාන්‍ය', 'Standard')}</span>}
                        {couple.isCouple && couple.spouse && <div className="text-blue-700 text-[11px]">👫 {bi('යුවලක්', 'Couple')} ({couple.spouse.armyNo})</div>}
                      </td>
                      <td className="p-2 border border-slate-200">
                        <button type="button" onClick={() => onOpenHistory(m.armyNo)} className="px-2.5 py-1 rounded bg-cyan-700 text-white text-[11px] font-semibold cursor-pointer">📜 {bi('ඉතිහාසය', 'History')}</button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3">
        <h4 className="font-bold text-slate-900 text-sm">2. {bi('ස්ථාන මාරු ඉල්ලුම්පත් (Transfer Requests)', 'Transfer Requests')}</h4>

        {/* Mobile Cards for Transfer Requests */}
        <div className="md:hidden space-y-3 tabular-nums">
          {sortedRequests.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500 border border-slate-200 rounded-lg">
              {bi('ස්ථාන මාරු ඉල්ලුම්පත් කිසිවක් ඉදිරිපත් කර නොමැත.', 'No transfer requests have been submitted yet.')}
            </div>
          ) : (
            sortedRequests.map((req) => {
              const m = getMember(db, req.armyNo);
              if (!m) return null;
              const curEst = getEstablishment(db, m.unitId, lang);
              const p1 = getEstablishment(db, req.pref1, lang).name;
              const p2 = getEstablishment(db, req.pref2, lang).name;
              const p3 = getEstablishment(db, req.pref3, lang).name;
              const srv = calcFullServiceRecord(db, m, lang);
              const nearestEst = getEstablishment(db, m.nearestUnitId, lang);
              const couple = checkCoupleProximity(db, m, lang);

              return (
                <div key={req.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-900">{getRankName(m.rank)} {m.name}</div>
                      <div className="text-[11px] text-slate-500">{m.armyNo} · {m.trade} · {curEst.name}</div>
                    </div>
                  </div>
                  <div className="space-y-1 text-slate-700 pt-1 border-t border-slate-200/80">
                    <div>1. <b>{p1}</b> {req.pref1 === m.nearestUnitId && <span className="text-emerald-700 font-semibold">⭐</span>}</div>
                    <div>2. {p2}</div>
                    <div>3. {p3}</div>
                    <div><span className="text-slate-500">{bi('ආසන්නතම:', 'Nearest:')}</span> <b>{nearestEst.name}</b> ({m.nearestCity || '-'})</div>
                    {couple.isCouple && couple.spouse && (
                      <div className="text-[11px] text-blue-700">
                        👫 {couple.spouse.armyNo} · {couple.eitherAtNearest ? bi('ආසන්නයේ සිටී', 'One near home') : bi('දෙදෙනාම ඈතයි', 'Both far')}
                      </div>
                    )}
                    <div><StageStatusText srv={srv} /></div>
                    <div>
                      <span className="text-slate-500">{bi('හේතුව:', 'Reason:')}</span> <b>{req.reason}</b>
                      {req.remarks && <span className="text-slate-500"> · {req.remarks}</span>}
                    </div>
                    <div className="text-[11px]">
                      In-Charge: {req.icRecommended === 'Recommended'
                        ? `✅ ${bi('නිර්දේශිතයි', 'Recommended')}`
                        : req.icRecommended === 'Not Recommended'
                          ? `❌ ${bi('නිර්දේශ නොවේ', 'Not Recommended')}`
                          : bi('අපේක්ෂිතයි', 'Pending')}
                    </div>
                    <div className="pt-1">
                      {req.boardStatus === 'Approved' ? (
                        <span className="text-emerald-800 font-bold">{bi('අනුමතයි', 'Approved')} → {getEstablishment(db, req.allocatedUnitId, lang).name}</span>
                      ) : req.boardStatus === 'Rejected' ? (
                        <span className="text-rose-700 font-bold">{bi('ප්‍රතික්ෂේපයි', 'Rejected')}</span>
                      ) : req.boardStatus === 'Deferred' ? (
                        <span className="text-amber-700 font-bold">{bi('කල් තබන ලදී', 'Deferred')}</span>
                      ) : (
                        <span className="text-slate-500">{bi('තීරණයක් ගෙන නැත', 'Pending Decision')}</span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button type="button" onClick={() => onOpenHistory(m.armyNo)} className="min-h-[44px] rounded-lg bg-cyan-700 text-white text-xs font-semibold cursor-pointer">
                      📜 {bi('ඉතිහාසය', 'History')}
                    </button>
                    <button type="button" onClick={() => onOpenBoardModal(req.id)} className={`min-h-[44px] rounded-lg text-white text-xs font-semibold cursor-pointer ${isGuest ? 'bg-slate-700' : 'bg-amber-600'}`}>
                      {isGuest ? `👁️ ${bi('විස්තර', 'View')}` : bi('මණ්ඩල තීරණය', 'Board Decision')}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table for Transfer Requests */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-slate-200">
            <thead>
              <tr className="bg-[#1b4332] text-white">
                <th className="p-2 text-left border border-slate-200">{bi('අයදුම්කරු', 'Applicant')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('වත්මන් ස්ථානය', 'Current Station')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('මනාපයන් (1, 2, 3)', 'Preferences (1, 2, 3)')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('පදිංචිය & ආසන්නතම', 'Home & Nearest')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('දුෂ්කර අදියර 2', '2-Stage Difficult')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('හේතුව & In-Charge', 'Reason & In-Charge')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('මණ්ඩල තීරණය', 'Board Decision')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('ක්‍රියාමාර්ග', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {sortedRequests.length === 0 ? (
                <tr><td colSpan={8} className="p-4 text-center text-slate-500">{bi('ස්ථාන මාරු ඉල්ලුම්පත් කිසිවක් ඉදිරිපත් කර නොමැත.', 'No transfer requests have been submitted yet.')}</td></tr>
              ) : (
                sortedRequests.map((req) => {
                  const m = getMember(db, req.armyNo);
                  if (!m) return null;
                  const curEst = getEstablishment(db, m.unitId, lang);
                  const p1 = getEstablishment(db, req.pref1, lang).name;
                  const p2 = getEstablishment(db, req.pref2, lang).name;
                  const p3 = getEstablishment(db, req.pref3, lang).name;
                  const srv = calcFullServiceRecord(db, m, lang);
                  const nearestEst = getEstablishment(db, m.nearestUnitId, lang);
                  const couple = checkCoupleProximity(db, m, lang);

                  return (
                    <tr key={req.id} className="hover:bg-slate-50">
                      <td className="p-2 border border-slate-200">
                        <b>{m.armyNo}</b> · {getRankName(m.rank)} {m.name}<br />
                        <span className="text-slate-500">{m.trade}</span>
                      </td>
                      <td className="p-2 border border-slate-200">{curEst.name}</td>
                      <td className="p-2 border border-slate-200">
                        1. {p1} {req.pref1 === m.nearestUnitId && <span className="text-emerald-700 font-semibold">⭐</span>}<br />
                        2. {p2}<br />
                        3. {p3}
                      </td>
                      <td className="p-2 border border-slate-200">
                        <b>{nearestEst.name}</b><br />
                        <span className="text-slate-500">{bi('නගරය:', 'City:')} {m.nearestCity || '-'}</span>
                        {couple.isCouple && couple.spouse && (
                          <div className="text-[11px] text-blue-700 mt-0.5">
                            👫 {couple.spouse.armyNo} · {couple.eitherAtNearest ? bi('ආසන්නයේ සිටී', 'One near home') : bi('දෙදෙනාම ඈතයි', 'Both far')}
                          </div>
                        )}
                      </td>
                      <td className="p-2 border border-slate-200">
                        <StageStatusText srv={srv} /><br />
                        <button type="button" onClick={() => onOpenHistory(m.armyNo)} className="mt-1 px-2 py-0.5 rounded bg-cyan-700 text-white text-[11px] cursor-pointer">📜 {bi('විස්තර', 'History')}</button>
                      </td>
                      <td className="p-2 border border-slate-200">
                        <b>{req.reason}</b><br />
                        <span className="text-slate-500">{req.remarks || ''}</span><br />
                        <span className="text-[11px]">
                          In-Charge: {req.icRecommended === 'Recommended'
                            ? `✅ ${bi('නිර්දේශිතයි', 'Recommended')}`
                            : req.icRecommended === 'Not Recommended'
                              ? `❌ ${bi('නිර්දේශ නොවේ', 'Not Recommended')}`
                              : bi('අපේක්ෂිතයි', 'Pending')}
                        </span>
                      </td>
                      <td className="p-2 border border-slate-200">
                        {req.boardStatus === 'Approved' ? (
                          <span className="text-emerald-800 font-bold">{bi('අනුමතයි', 'Approved')} → {getEstablishment(db, req.allocatedUnitId, lang).name}</span>
                        ) : req.boardStatus === 'Rejected' ? (
                          <span className="text-rose-700 font-bold">{bi('ප්‍රතික්ෂේපයි', 'Rejected')}</span>
                        ) : req.boardStatus === 'Deferred' ? (
                          <span className="text-amber-700 font-bold">{bi('කල් තබන ලදී', 'Deferred')}</span>
                        ) : (
                          <span className="text-slate-500">{bi('තීරණයක් ගෙන නැත', 'Pending Decision')}</span>
                        )}
                      </td>
                      <td className="p-2 border border-slate-200">
                        <button type="button" onClick={() => onOpenBoardModal(req.id)} className={`px-2.5 py-1.5 rounded text-white text-[11px] font-semibold cursor-pointer ${isGuest ? 'bg-cyan-700' : 'bg-amber-600'}`}>
                          {isGuest ? `👁️ ${bi('විස්තර', 'View')}` : bi('මණ්ඩල තීරණය', 'Board Decision')}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// --- 4. Members Tab ---
interface MembersTabProps {
  db: SystemDatabase;
  isGuest: boolean;
  onAddMember: (m: Member) => void;
  onDeleteMember: (armyNo: string) => void;
  onOpenEditMember: (armyNo: string) => void;
  onOpenHistory: (armyNo: string) => void;
  onUpdateDb: (next: SystemDatabase) => void;
}

export const MembersTab: React.FC<MembersTabProps> = ({
  db,
  isGuest,
  onAddMember,
  onDeleteMember,
  onOpenEditMember,
  onOpenHistory,
  onUpdateDb,
}) => {
  const { lang, bi } = useLanguage();
  const { notify, confirmAction } = useFeedback();
  const defaultUnitId = db.establishments[0]?.id || '';
  const [armyNo, setArmyNo] = useState('');
  const [rank, setRank] = useState('1-Capt');
  const [name, setName] = useState('');
  const [trade, setTrade] = useState<TradeType>(() =>
    isCourseEstablishment(db.establishments[0]) ? 'Student' : 'Pharmacist'
  );
  const [gender, setGender] = useState<GenderType>('Male');
  const [unitId, setUnitId] = useState(defaultUnitId);
  const [postDate, setPostDate] = useState('');
  const [enlistDate, setEnlistDate] = useState('');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [nearestCity, setNearestCity] = useState('');
  const [nearestUnitId, setNearestUnitId] = useState(defaultUnitId);
  const [permAddress, setPermAddress] = useState('');
  const [matStart, setMatStart] = useState('');
  const [matEnd, setMatEnd] = useState('');
  const [children, setChildren] = useState<ChildEntry[]>([]);

  const [search, setSearch] = useState('');
  const [filterTrade, setFilterTrade] = useState('');
  const [filterUnit, setFilterUnit] = useState('');

  // Bulk Excel/CSV import state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkPassword, setBulkPassword] = useState('123');
  const [mergeMode, setMergeMode] = useState<'fill_missing' | 'skip_existing' | 'overwrite_station'>('fill_missing');
  const [parsedResult, setParsedResult] = useState<BulkImportParseResult | null>(null);
  const [historyPasteOpen, setHistoryPasteOpen] = useState(false);

  const handlePreviewBulk = (textOverride?: string) => {
    const src = typeof textOverride === 'string' ? textOverride : bulkText;
    if (!src.trim()) {
      notify(bi('කරුණාකර Excel වගුව Paste කරන්න හෝ CSV ගොනුවක් තෝරන්න.', 'Please paste Excel rows or choose a CSV file.'), 'error');
      return;
    }
    const result = parseBulkMembersInput(db, src, lang, bulkPassword.trim() || '123');
    if (result.rows.length === 0) {
      notify(bi('වලංගු සාමාජික දත්ත පේළි හමු නොවීය.', 'No valid member rows found in the input.'), 'error');
      setParsedResult(null);
      return;
    }
    setParsedResult(result);
  };

  const handleBulkFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = String(evt.target?.result || '');
      setBulkText(content);
      handlePreviewBulk(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleCommitBulkImport = async () => {
    if (!parsedResult || parsedResult.rows.length === 0 || isGuest) return;
    const msg =
      lang === 'si'
        ? `සාමාජික පේළි ${parsedResult.rows.length} ක් පද්ධතියට ඇතුළත් කර Cloud වෙත සුරැකීමට තහවුරු කරන්නද?`
        : `Import ${parsedResult.rows.length} member records and sync to Cloud?`;
    if (!(await confirmAction(msg))) return;

    const nextMembers = [...db.members];
    const findExistingIndex = (armyNo: string) => {
      const lower = armyNo.trim().toLowerCase();
      const digits = extractServiceDigitsKey(armyNo);
      return nextMembers.findIndex(
        (m) =>
          m.armyNo.trim().toLowerCase() === lower ||
          (digits && extractServiceDigitsKey(m.armyNo) === digits)
      );
    };

    let added = 0;
    let updated = 0;
    let skipped = 0;
    const seenBatch = new Set<string>();

    for (const row of parsedResult.rows) {
      const batchKey = extractServiceDigitsKey(row.member.armyNo) || row.member.armyNo.toLowerCase();
      if (seenBatch.has(batchKey)) {
        skipped++;
        continue;
      }
      seenBatch.add(batchKey);

      const idx = findExistingIndex(row.member.armyNo);
      if (idx === -1) {
        nextMembers.push(row.member);
        added++;
      } else if (mergeMode === 'skip_existing') {
        skipped++;
      } else if (mergeMode === 'fill_missing') {
        const cur = nextMembers[idx];
        const nextUnitId = cur.unitId || row.member.unitId;
        const targetEst = db.establishments.find((e) => e.id === nextUnitId);
        nextMembers[idx] = {
          ...cur,
          rank: cur.rank || row.member.rank,
          name: cur.name || row.member.name,
          trade: isCourseEstablishment(targetEst) ? 'Student' : cur.trade,
          phone: cur.phone || row.member.phone,
          enlistDate: cur.enlistDate || row.member.enlistDate,
          postDate: cur.postDate || row.member.postDate,
          unitId: nextUnitId,
        };
        updated++;
      } else {
        const cur = nextMembers[idx];
        nextMembers[idx] = {
          ...cur,
          rank: row.member.rank,
          name: row.member.name || cur.name,
          trade: row.member.trade,
          gender: row.member.gender,
          unitId: row.member.unitId,
          postDate: row.member.postDate || cur.postDate,
          enlistDate: row.member.enlistDate || cur.enlistDate,
          phone: row.member.phone || cur.phone,
        };
        updated++;
      }
    }

    onUpdateDb({ ...db, members: sortMembersByRank(nextMembers) });
    setParsedResult(null);
    setBulkText('');
    setBulkOpen(false);
    notify(
      lang === 'si'
        ? `සාර්ථකයි! අලුතින් එක් කළ: ${added}, යාවත්කාලීන: ${updated}, මඟහැරි: ${skipped}`
        : `Import complete! Added: ${added}, Updated: ${updated}, Skipped: ${skipped}`,
      'success'
    );
  };

  const handleCreate = () => {
    const no = armyNo.trim();
    const nm = name.trim();
    if (!no || !nm || !postDate || !enlistDate) {
      notify(bi('කරුණාකර අනිවාර්ය තොරතුරු (Service No, Name, Post Date, Enlist Date) ඇතුළත් කරන්න.', 'Please enter all required fields (Service No, Name, Post Date, Enlist Date).'), 'error');
      return;
    }
    if (getMember(db, no)) {
      notify(bi('මෙම Service No සහිත සාමාජිකයෙකු දැනටමත් පද්ධතියේ ලියාපදිංචිව ඇත.', 'A member with this Service No is already registered.'), 'error');
      return;
    }
    const cleanChildren = gender === 'Female' ? children.filter((c) => c.name.trim() || c.dob) : [];
    const newMem: Member = {
      armyNo: no,
      rank,
      name: nm,
      trade,
      gender,
      phone: phone.trim(),
      enlistDate,
      unitId,
      postDate,
      district: district.trim(),
      permAddress: permAddress.trim(),
      tempAddress: '',
      nearestCity: nearestCity.trim(),
      nearestUnitId,
      maritalStatus: 'Single',
      spouseOccupation: '',
      isSpouseInSystem: false,
      spouseArmyNo: '',
      husbandCoversWife: false,
      hasChildUnder3: gender === 'Female' && cleanChildren.some((c) => !!c.dob),
      childDob: gender === 'Female' ? cleanChildren.find((c) => c.dob)?.dob || '' : '',
      children: cleanChildren,
      maternityLeaveStart: gender === 'Female' ? matStart : '',
      maternityLeaveEnd: gender === 'Female' ? matEnd : '',
      verified: false,
      stationHistory: [],
    };
    onAddMember(newMem);
    setArmyNo('');
    setName('');
    setPostDate('');
    setEnlistDate('');
    setPhone('');
    setDistrict('');
    setNearestCity('');
    setPermAddress('');
    setMatStart('');
    setMatEnd('');
    setChildren([]);
    notify(bi('නව සාමාජිකයා සාර්ථකව පද්ධතියට ඇතුළත් කරන ලදී!', 'New member added successfully!'), 'success');
  };

  const filtered = sortMembersByRank(
    db.members.filter((m) => {
      if (filterTrade && m.trade !== filterTrade) return false;
      if (filterUnit && m.unitId !== filterUnit) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const rawEst = db.establishments.find((e) => e.id === m.unitId)?.name || '';
        const rawNearestEst = db.establishments.find((e) => e.id === m.nearestUnitId)?.name || '';
        const est = getEstablishment(db, m.unitId, lang);
        const nearestEst = getEstablishment(db, m.nearestUnitId, lang);
        const hay = `${m.armyNo} ${m.name} ${m.phone || ''} ${m.district || ''} ${m.nearestCity || ''} ${m.permAddress || ''} ${m.trade} ${getRankName(m.rank)} ${rawEst} ${rawNearestEst} ${est.name} ${nearestEst.name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
  );

  return (
    <div className="space-y-5">
      {/* Bulk Excel/CSV Import & Export Panel */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900">📊 {bi('Excel / CSV මඟින් සාමාජිකයින් එකවර ඇතුළත් කිරීම (Bulk Import)', 'Bulk Import & Export Members (Excel / CSV)')}</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {bi(
                'ඔබගේ Excel වගුව (SR NO, SERVICE NO, RANK, NAME, M/F, UNIT, ENLISTMENT DATE, TRADE, PLACE, ON DATE, TP Number) කෙලින්ම Copy-Paste කර හෝ CSV ගොනුවක් Upload කර සියලු දෙනාම එකවර ඇතුළත් කළ හැක.',
                'Copy-paste rows directly from Excel or upload a CSV file to import members and automatically match stations, ranks, and dates.'
              )}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => exportMembersCsv(db, lang)}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-semibold cursor-pointer"
            >
              📥 {bi('සාමාජික CSV බාගන්න', 'Export Members CSV')}
            </button>
            {!isGuest && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setHistoryPasteOpen((p) => !p);
                    if (!historyPasteOpen) setBulkOpen(false);
                  }}
                  className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                >
                  {historyPasteOpen
                    ? bi('▲ සේවා ඉතිහාස Paste වසන්න', '▲ Close History Paste')
                    : bi('📋 සේවා ඉතිහාස පෙළ (Paste History)', '📋 Paste Member Service History')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkOpen((p) => !p);
                    if (!bulkOpen) setHistoryPasteOpen(false);
                  }}
                  className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-[#1b4332] hover:bg-[#133224] text-white text-xs font-semibold cursor-pointer"
                >
                  {bulkOpen ? bi('▲ Bulk Import වසන්න', '▲ Close Bulk Import') : bi('📤 Excel / CSV Bulk Import විවෘත කරන්න', '📤 Open Excel / CSV Bulk Import')}
                </button>
              </>
            )}
          </div>
        </div>

        {!isGuest && historyPasteOpen && (
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <div className="font-bold text-xs text-emerald-950">
              📋 {bi('සාමාජික සේවා ඉතිහාස පෙළ කෙලින්ම ඇතුළත් කිරීම (Service History Text Import)', 'Quick Paste Member Service History Text')}
            </div>
            <SmartServiceHistoryImporter
              db={db}
              onUpdateMember={(updated) => {
                onUpdateDb({
                  ...db,
                  members: sortMembersByRank(
                    db.members.map((mem) => (mem.armyNo === updated.armyNo ? updated : mem))
                  ),
                });
              }}
              onAddMemberWithHistory={(newMember) => {
                onAddMember(newMember);
              }}
              onDone={() => setHistoryPasteOpen(false)}
            />
          </div>
        )}

        {!isGuest && bulkOpen && (
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{bi('CSV / Text ගොනුවක් තෝරන්න', 'Or Upload CSV / TSV File')}</label>
                <label className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-semibold cursor-pointer">
                  📁 {bi('ගොනුව තෝරන්න (.csv/.tsv)', 'Choose File (.csv/.tsv)')}
                  <input type="file" accept=".csv,.tsv,.txt" className="hidden" onChange={handleBulkFileUpload} />
                </label>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{bi('පවතින සාමාජිකයින් සඳහා ක්‍රියාව', 'If Member Already Exists')}</label>
                <select
                  value={mergeMode}
                  onChange={(e) => setMergeMode(e.target.value as 'fill_missing' | 'skip_existing' | 'overwrite_station')}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="fill_missing">{bi('හිස් දත්ත පමණක් පුරවන්න (ආරක්ෂිත)', 'Fill Missing Fields Only (Safe)')}</option>
                  <option value="skip_existing">{bi('පවතින අය මඟහරින්න (නව අය පමණක්)', 'Skip Existing (Add New Only)')}</option>
                  <option value="overwrite_station">{bi('නව ස්ථාන/නිලයන් යාවත්කාලීන කරන්න', 'Update Rank, Station & Dates')}</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">{bi('නව අය සඳහා මූලික මුරපදය', 'Default Password for New Members')}</label>
                <input
                  type="text"
                  value={bulkPassword}
                  onChange={(e) => setBulkPassword(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {bi('Excel වෙතින් Copy කළ දත්ත මෙහි Paste කරන්න:', 'Paste copied Excel rows (Tab-separated or CSV) below:')}
              </label>
              <textarea
                rows={5}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'SR NO\tSERVICE NO\tRANK\tNAME\tMALE / FEMALE\tUNIT\tENLISTMENT DATE\tTRADE\tPLACE\tON DATE\tTP Number\n1\tS/651463\tWO I\tKG DAMMIKA\tM\t4 SLAMC\t2006.07.18\tPHARMACIST\tCP - AH CBO\t\t071...'}
                className="w-full p-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handlePreviewBulk()}
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
              >
                🔍 {bi('දත්ත පරීක්ෂා කර Preview බලන්න', 'Parse & Preview Data')}
              </button>
              {parsedResult && (
                <button
                  type="button"
                  onClick={() => void handleCommitBulkImport()}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                >
                  ✅ {bi(`සාමාජිකයින් ${parsedResult.rows.length} ක් පද්ධතියට ඇතුළත් කරන්න`, `Import ${parsedResult.rows.length} Records & Sync to Cloud`)}
                </button>
              )}
            </div>

            {parsedResult && (
              <div className="space-y-2.5 pt-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <div className="text-slate-600">{bi('හඳුනාගත් මුළු පේළි', 'Parsed Rows')}</div>
                    <div className="text-base font-bold text-emerald-900">{parsedResult.rows.length}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200">
                    <div className="text-slate-600">{bi('අලුතින් එක්වන සාමාජිකයින්', 'New Members')}</div>
                    <div className="text-base font-bold text-blue-900">{parsedResult.rows.filter((r) => !r.existsInDb).length}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                    <div className="text-slate-600">{bi('දැනටමත් පද්ධතියේ ඇති', 'Already in System')}</div>
                    <div className="text-base font-bold text-amber-900">{parsedResult.rows.filter((r) => r.existsInDb).length}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-slate-600">{bi('ON DATE හිස් පේළි', 'Blank Posted Date')}</div>
                    <div className="text-base font-bold text-slate-800">{parsedResult.rows.filter((r) => r.missingPostDate).length}</div>
                  </div>
                </div>

                {(parsedResult.duplicateArmyNos.length > 0 || parsedResult.fixedDateTypos.length > 0 || parsedResult.unmatchedPlaces.length > 0) && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs space-y-1 text-amber-950">
                    {parsedResult.duplicateArmyNos.length > 0 && (
                      <div>⚠️ <b>{bi('දෙවරක් ඇති Service No:', 'Duplicate Service No in input:')}</b> {parsedResult.duplicateArmyNos.join(', ')}</div>
                    )}
                    {parsedResult.fixedDateTypos.length > 0 && (
                      <div>🔧 <b>{bi('ස්වයංක්‍රීයව නිවැරදි කළ දින:', 'Auto-corrected dates:')}</b> {parsedResult.fixedDateTypos.join(', ')}</div>
                    )}
                    {parsedResult.unmatchedPlaces.length > 0 && (
                      <div>🏥 <b>{bi('පෙරනිමි ස්ථානයට යොමු කළ නම්:', 'Places mapped to fallback:')}</b> {parsedResult.unmatchedPlaces.join(', ')}</div>
                    )}
                  </div>
                )}

                <div className="max-h-72 overflow-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-[11px] border-collapse">
                    <thead className="bg-slate-100 sticky top-0">
                      <tr>
                        <th className="p-2 text-left border-b border-slate-200">#</th>
                        <th className="p-2 text-left border-b border-slate-200">Service No</th>
                        <th className="p-2 text-left border-b border-slate-200">Rank & Name</th>
                        <th className="p-2 text-left border-b border-slate-200">Trade / Sex</th>
                        <th className="p-2 text-left border-b border-slate-200">Mapped Establishment</th>
                        <th className="p-2 text-left border-b border-slate-200">Enlist / On Date</th>
                        <th className="p-2 text-left border-b border-slate-200">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {parsedResult.rows.map((r) => (
                        <tr key={`${r.rowNum}-${r.member.armyNo}`} className={r.existsInDb ? 'bg-amber-50/40' : ''}>
                          <td className="p-1.5 text-slate-500">{r.rowNum}</td>
                          <td className="p-1.5 font-bold">{r.member.armyNo}</td>
                          <td className="p-1.5">{getRankName(r.member.rank)} {r.member.name}</td>
                          <td className="p-1.5">{r.member.trade} · {r.member.gender === 'Female' ? 'F' : 'M'}</td>
                          <td className="p-1.5">
                            <span className={r.exactEstMatch ? 'text-emerald-800 font-medium' : 'text-rose-700 font-medium'}>
                              {r.matchedEstName}
                            </span>
                            {r.rawPlace && <div className="text-[10px] text-slate-400">{r.rawPlace}</div>}
                          </td>
                          <td className="p-1.5">
                            <div>E: {r.member.enlistDate || '-'}</div>
                            <div>P: {r.member.postDate || '-'}</div>
                          </td>
                          <td className="p-1.5">
                            {r.existsInDb ? (
                              <span className="text-amber-700 font-semibold">{bi('පවතී', 'Exists')} ({r.existingArmyNo})</span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">{bi('නව', 'New')}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {!isGuest && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h3 className="font-bold text-slate-900">➕ {bi('නව සාමාජිකයෙකු ඇතුළත් කරන්න', 'Add New Member')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label className="block text-xs font-semibold mb-1">Service No *</label><input type="text" value={armyNo} onChange={(e) => setArmyNo(e.target.value)} placeholder="S/1007" className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('නිලය (Rank) *', 'Rank *')}</label><select value={rank} onChange={(e) => setRank(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">{RANK_LIST.map((r) => <option key={r.code} value={r.code}>{lang === 'si' ? r.label : getRankName(r.code)}</option>)}</select></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('නම *', 'Name *')}</label><input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={bi('ඩබ්.එම්. පෙරේරා', 'W.M. Perera')} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">Trade *</label><select value={trade} onChange={(e) => setTrade(e.target.value as TradeType)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"><option value="Pharmacist">Pharmacist</option><option value="Dispenser">Dispenser</option><option value="Student">{bi('Student (ශිෂ්‍ය / පාඨමාලා)', 'Student')}</option></select></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('ස්ත්‍රී/පුරුෂ භාවය', 'Gender')}</label><select value={gender} onChange={(e) => setGender(e.target.value as GenderType)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"><option value="Male">{bi('පුරුෂ (Male)', 'Male')}</option><option value="Female">{bi('ස්ත්‍රී (Female)', 'Female')}</option></select></div>
            <div>
              <label className="block text-xs font-semibold mb-1">{bi('වත්මන් ස්ථානය', 'Current Station')}</label>
              <select
                value={unitId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setUnitId(nextId);
                  const selectedEst = db.establishments.find((est) => est.id === nextId);
                  if (isCourseEstablishment(selectedEst)) {
                    setTrade('Student');
                  }
                }}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              >
                {db.establishments.map((est) => <option key={est.id} value={est.id}>{formatEstablishmentName(est.name, lang)}</option>)}
              </select>
            </div>
            <div><label className="block text-xs font-semibold mb-1">{bi('පැමිණි දිනය *', 'Posted Date *')}</label><input type="date" value={postDate} onChange={(e) => setPostDate(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('බැඳුණු දිනය *', 'Enlistment Date *')}</label><input type="date" value={enlistDate} onChange={(e) => setEnlistDate(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('දුරකථන අංකය', 'Phone Number')}</label><input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712345678" className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('පදිංචි දිස්ත්‍රික්කය', 'District')}</label><input type="text" value={district} onChange={(e) => setDistrict(e.target.value)} placeholder={bi('කොළඹ', 'Colombo')} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('ආසන්නතම නගරය', 'Nearest City')}</label><input type="text" value={nearestCity} onChange={(e) => setNearestCity(e.target.value)} placeholder={bi('හෝමාගම', 'Homagama')} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('නිවසට ආසන්නතම ආයතනය', 'Nearest Station to Home')}</label><select value={nearestUnitId} onChange={(e) => setNearestUnitId(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">{db.establishments.map((est) => <option key={est.id} value={est.id}>{formatEstablishmentName(est.name, lang)}</option>)}</select></div>
            <div className="sm:col-span-3"><label className="block text-xs font-semibold mb-1">{bi('ස්ථීර ලිපිනය', 'Permanent Address')}</label><input type="text" value={permAddress} onChange={(e) => setPermAddress(e.target.value)} placeholder={bi('නො. 10, ගාලු පාර...', 'No. 10, Galle Road...')} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            {gender === 'Female' && (
              <div className="sm:col-span-3 p-3 rounded-lg bg-pink-50 border border-pink-200 space-y-2">
                <div className="text-xs font-bold text-pink-900">🤱 {bi('ප්‍රසූත නිවාඩු සහ දරුවන්', 'Maternity Leave & Children')}</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div><label className="block text-[11px] font-semibold mb-1">{bi('නිවාඩු ආරම්භය', 'Leave Start')}</label><input type="date" value={matStart} onChange={(e) => setMatStart(e.target.value)} className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded bg-white" /></div>
                  <div><label className="block text-[11px] font-semibold mb-1">{bi('නිවාඩු අවසානය', 'Leave End')}</label><input type="date" value={matEnd} onChange={(e) => setMatEnd(e.target.value)} className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded bg-white" /></div>
                </div>
                <button type="button" onClick={() => setChildren((p) => [...p, { name: `${bi('දරුවා', 'Child')} ${p.length + 1}`, dob: '' }])} className="px-2.5 py-1 rounded bg-cyan-700 text-white text-xs font-semibold cursor-pointer">+ {bi('දරුවෙකු එක් කරන්න', 'Add Child')}</button>
                {children.map((c, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input type="text" value={c.name} onChange={(e) => setChildren((p) => p.map((it, i) => i === idx ? { ...it, name: e.target.value } : it))} className="col-span-6 px-2 py-1 text-xs border border-slate-300 rounded bg-white" />
                    <input type="date" value={c.dob} onChange={(e) => setChildren((p) => p.map((it, i) => i === idx ? { ...it, dob: e.target.value } : it))} className="col-span-4 px-2 py-1 text-xs border border-slate-300 rounded bg-white" />
                    <button type="button" onClick={() => setChildren((p) => p.filter((_, i) => i !== idx))} className="col-span-2 rounded bg-rose-600 text-white text-xs cursor-pointer">✖</button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button type="button" onClick={handleCreate} className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">+ {bi('සාමාජිකයා ඇතුළත් කරන්න', 'Add Member')}</button>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-slate-900">🔍 {bi('සාමාජිකයින් සෙවීම සහ පෙරීම', 'Search & Filter Members')}</span>
          <button type="button" onClick={() => { setSearch(''); setFilterTrade(''); setFilterUnit(''); }} className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer">{bi('පෙරහන් ඉවත් කරන්න', 'Reset Filters')}</button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={bi('Service No / නම / දුරකථන / නගරය...', 'Service No / Name / Phone / City...')} className="px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          <select value={filterTrade} onChange={(e) => setFilterTrade(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg">
            <option value="">{bi('සියලුම Trade (All)', 'All Trades')}</option>
            <option value="Pharmacist">{bi('Pharmacist (ඖෂධවේදී)', 'Pharmacist')}</option>
            <option value="Dispenser">{bi('Dispenser (ඖෂධ සංයෝජක)', 'Dispenser')}</option>
            <option value="Student">{bi('Student (ශිෂ්‍ය / පාඨමාලා)', 'Student')}</option>
          </select>
          <select value={filterUnit} onChange={(e) => setFilterUnit(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-lg">
            <option value="">{bi('සියලුම ස්ථාන (All Stations)', 'All Stations')}</option>
            {db.establishments.map((est) => <option key={est.id} value={est.id}>{formatEstablishmentName(est.name, lang)}</option>)}
          </select>
        </div>
        <div className="text-xs text-slate-500 tabular-nums">
          {lang === 'si'
            ? `සාමාජිකයින් ${filtered.length} දෙනෙකු සොයාගන්නා ලදී (මුළු ${db.members.length} න්)`
            : `Showing ${filtered.length} of ${db.members.length} members`}
        </div>
      </div>

      {/* Mobile Member Cards */}
      <div className="md:hidden space-y-3 tabular-nums">
        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
            {bi('සාමාජිකයින් හමු නොවීය.', 'No matching members found.')}
          </div>
        ) : (
          filtered.map((m) => {
            const est = getEstablishment(db, m.unitId, lang);
            const nearestEst = getEstablishment(db, m.nearestUnitId, lang);
            const srv = calcFullServiceRecord(db, m, lang);
            const couple = checkCoupleProximity(db, m, lang);
            const rInfo = calcRetirementInfo(m);
            const memChildren = getMemberChildren(m);

            return (
              <div key={m.armyNo} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 leading-snug">{getRankName(m.rank)} {m.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{m.armyNo} · {m.trade}</div>
                  </div>
                  <div className="font-semibold shrink-0">
                    {m.verified
                      ? <span className="text-emerald-700">✅ {bi('තහවුරුයි', 'Verified')}</span>
                      : <span className="text-amber-700">⏳ {bi('අපේක්ෂිතයි', 'Pending')}</span>}
                  </div>
                </div>

                <div className="space-y-1 text-slate-700 pt-1.5 border-t border-slate-100">
                  <div><span className="text-slate-500">{bi('වත්මන් ස්ථානය:', 'Current:')}</span> <b>{est.name}</b></div>
                  <div><span className="text-slate-500">{bi('නිවසට ආසන්න:', 'Nearest:')}</span> <b>{nearestEst.name}</b> ({m.nearestCity || m.district || '-'})</div>
                  {m.phone && (
                    <div>
                      <span className="text-slate-500">{bi('දුරකථන:', 'Phone:')}</span>{' '}
                      <a href={`tel:${m.phone}`} className="text-blue-700 font-semibold underline">{m.phone}</a>
                    </div>
                  )}
                  <div><StageStatusText srv={srv} /></div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                    {rInfo.hasDate && <span className="text-slate-500">{bi('විශ්‍රාම:', 'Retire:')} {rInfo.retireYear}</span>}
                    {couple.isCouple && couple.spouse && <span className="text-blue-700">👫 {couple.spouse.armyNo}</span>}
                    {memChildren.length > 0 && <span className="text-pink-800">👶 {bi('දරුවන්:', 'Children:')} {memChildren.length}</span>}
                    {isOnMaternityLeave(m) && <span className="text-pink-700 font-semibold">🤱 {bi('ප්‍රසූත නිවාඩු', 'Maternity Leave')}</span>}
                    {isOnPreRetirementLeave(m) && <span className="text-amber-700 font-semibold">🏖️ {bi('විශ්‍රාම පූර්ව නිවාඩු', 'Pre-Retirement')}</span>}
                  </div>
                </div>

                <div className={`grid gap-2 pt-1 ${isGuest ? 'grid-cols-1' : 'grid-cols-3'}`}>
                  {!isGuest && (
                    <button type="button" onClick={() => onOpenEditMember(m.armyNo)} className="min-h-[44px] rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer">
                      ✏️ {bi('සංස්කරණය', 'Edit')}
                    </button>
                  )}
                  <button type="button" onClick={() => onOpenHistory(m.armyNo)} className="min-h-[44px] rounded-lg bg-cyan-700 text-white text-xs font-semibold cursor-pointer">
                    📜 {bi('ඉතිහාසය', 'History')}
                  </button>
                  {!isGuest && (
                    <button type="button" onClick={() => onDeleteMember(m.armyNo)} className="min-h-[44px] rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer">
                      {bi('ඉවත් කරන්න', 'Delete')}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Members Table */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs border-collapse border border-slate-200">
          <thead>
            <tr className="bg-[#1b4332] text-white">
              <th className="p-2 text-left border border-slate-200">Service No</th>
              <th className="p-2 text-left border border-slate-200">{bi('නිලය, නම සහ දුරකථන', 'Rank, Name & Contact')}</th>
              <th className="p-2 text-left border border-slate-200">Trade</th>
              <th className="p-2 text-left border border-slate-200">{bi('වත්මන් ස්ථානය', 'Current Station')}</th>
              <th className="p-2 text-left border border-slate-200">{bi('නිවසට ආසන්නතම', 'Nearest to Home')}</th>
              <th className="p-2 text-left border border-slate-200">{bi('දුෂ්කර අදියර 2', '2-Stage Difficult')}</th>
              <th className="p-2 text-left border border-slate-200">{bi('යුවල තත්ත්වය', 'Couple Status')}</th>
              <th className="p-2 text-left border border-slate-200">{bi('තහවුරු තත්ත්වය', 'Verification')}</th>
              <th className="p-2 text-left border border-slate-200">{bi('ක්‍රියාමාර්ග', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {filtered.length === 0 ? (
              <tr><td colSpan={9} className="p-6 text-center text-slate-500">{bi('සාමාජිකයින් හමු නොවීය.', 'No matching members found.')}</td></tr>
            ) : (
              filtered.map((m) => {
                const est = getEstablishment(db, m.unitId, lang);
                const nearestEst = getEstablishment(db, m.nearestUnitId, lang);
                const srv = calcFullServiceRecord(db, m, lang);
                const couple = checkCoupleProximity(db, m, lang);
                const rInfo = calcRetirementInfo(m);
                const memChildren = getMemberChildren(m);

                return (
                  <tr key={m.armyNo} className="hover:bg-slate-50">
                    <td className="p-2 border border-slate-200">
                      <b>{m.armyNo}</b>
                      {rInfo.hasDate && <div className="text-[11px] text-slate-500">{bi('විශ්‍රාම:', 'Retire:')} {rInfo.retireYear}</div>}
                      {isOnMaternityLeave(m) && <div className="text-[11px] text-pink-700 font-semibold">🤱 {bi('ප්‍රසූත නිවාඩු', 'Maternity Leave')}</div>}
                      {isOnPreRetirementLeave(m) && <div className="text-[11px] text-amber-700 font-semibold">🏖️ {bi('විශ්‍රාම පූර්ව නිවාඩු', 'Pre-Retirement')}</div>}
                    </td>
                    <td className="p-2 border border-slate-200">
                      <b>{getRankName(m.rank)} {m.name}</b>
                      <div className="text-[11px] text-blue-800">{m.phone || `(${bi('දුරකථන නොමැත', 'No Phone')})`}</div>
                      {memChildren.length > 0 && <div className="text-[11px] text-pink-800">👶 {bi('දරුවන්:', 'Children:')} {memChildren.length}</div>}
                    </td>
                    <td className="p-2 border border-slate-200">{m.trade}</td>
                    <td className="p-2 border border-slate-200">{est.name}</td>
                    <td className="p-2 border border-slate-200">
                      <b>{nearestEst.name}</b><br /><span className="text-slate-500">{m.nearestCity || m.district || '-'}</span>
                    </td>
                    <td className="p-2 border border-slate-200"><StageStatusText srv={srv} /></td>
                    <td className="p-2 border border-slate-200">{couple.isCouple && couple.spouse ? `👫 ${couple.spouse.armyNo}` : bi('තනි', 'Single')}</td>
                    <td className="p-2 border border-slate-200 font-semibold">{m.verified ? <span className="text-emerald-700">{bi('තහවුරුයි', 'Verified')}</span> : <span className="text-amber-700">{bi('අපේක්ෂිතයි', 'Pending')}</span>}</td>
                    <td className="p-2 border border-slate-200 whitespace-nowrap space-x-1">
                      {!isGuest && <button type="button" onClick={() => onOpenEditMember(m.armyNo)} className="px-2 py-1 rounded bg-amber-600 text-white text-[11px] cursor-pointer">✏️ {bi('සංස්කරණය', 'Edit')}</button>}
                      <button type="button" onClick={() => onOpenHistory(m.armyNo)} className="px-2 py-1 rounded bg-cyan-700 text-white text-[11px] cursor-pointer">📜 {bi('ඉතිහාසය', 'History')}</button>
                      {!isGuest && <button type="button" onClick={() => onDeleteMember(m.armyNo)} className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] cursor-pointer">{bi('ඉවත් කරන්න', 'Delete')}</button>}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- 5. Establishments Tab ---
interface EstablishmentsTabProps {
  db: SystemDatabase;
  isGuest: boolean;
  onAddEst: (est: Establishment) => void;
  onDeleteEst: (id: string) => void;
  onOpenEditEst: (id: string) => void;
  onDownloadCsv: () => void;
  onImportCsv: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const EstablishmentsTab: React.FC<EstablishmentsTabProps> = ({
  db,
  isGuest,
  onAddEst,
  onDeleteEst,
  onOpenEditEst,
  onDownloadCsv,
  onImportCsv,
}) => {
  const { lang, bi } = useLanguage();
  const { notify } = useFeedback();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<StationCategory>('Normal');
  const [location, setLocation] = useState('');
  const [cadreP, setCadreP] = useState(2);
  const [cadreD, setCadreD] = useState(4);
  const [remarks, setRemarks] = useState('');

  const handleAdd = () => {
    if (!name.trim()) {
      notify(bi('කරුණාකර ආයතනයේ නම ඇතුළත් කරන්න.', 'Please enter the establishment name.'), 'error');
      return;
    }
    onAddEst({
      id: 'est_' + Date.now(),
      name: name.trim(),
      category,
      location: location.trim(),
      cadreP,
      cadreD,
      remarks: remarks.trim(),
    });
    setName('');
    setLocation('');
    setRemarks('');
    notify(bi('නව ආයතනය සාර්ථකව එකතු කරන ලදී!', 'New establishment added successfully!'), 'success');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-bold text-slate-900">📊 {bi('Excel / CSV මඟින් ආයතන හා අනුමත සංඛ්‍යාවන් ඇතුළත් කිරීම', 'Bulk Import Establishments & Cadre via CSV')}</h4>
          <p className="text-xs text-slate-600 mt-0.5">{bi('Microsoft Excel මඟින් ආයතන හා අනුමත සංස්ථා සකසා Import කළ හැක.', 'Prepare establishment records and approved cadre figures in Excel and import as CSV.')}</p>
        </div>
        <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full sm:w-auto">
          <button type="button" onClick={onDownloadCsv} className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-cyan-700 text-white text-xs font-semibold cursor-pointer">📥 {bi('Excel/CSV Template බාගන්න', 'Download CSV Template')}</button>
          {!isGuest && (
            <label className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-lg bg-[#1b4332] text-white text-xs font-semibold cursor-pointer">
              📤 {bi('Excel/CSV Upload (Import)', 'Upload CSV')}
              <input type="file" accept=".csv" className="hidden" onChange={onImportCsv} />
            </label>
          )}
        </div>
      </div>

      {!isGuest && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h4 className="font-bold text-slate-900">➕ {bi('නව රෝහලක් / ගබඩාවක් ඇතුළත් කරන්න', 'Add New Hospital / Dispensary')}</h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{bi('ආයතනයේ නම *', 'Establishment Name *')}</label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  const val = e.target.value;
                  setName(val);
                  const inferred = inferEstablishmentCategory(val);
                  if (inferred) {
                    setCategory(inferred);
                  }
                }}
                placeholder={bi('මූලික රෝහල - කිලිනොච්චිය', 'Base Hospital - Kilinochchi')}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div><label className="block text-xs font-semibold mb-1">{bi('කාණ්ඩය', 'Category')}</label><select value={category} onChange={(e) => setCategory(e.target.value as StationCategory)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"><option value="Normal">{bi('සාමාන්‍ය (වසර 3)', 'Normal (3 Years)')}</option><option value="Difficult">{bi('දුෂ්කර (මාස 6)', 'Difficult (6 Months)')}</option><option value="Course">{bi('පාඨමාලා (Course)', 'Course')}</option><option value="Overseas">{bi('විදේශ සේවා (Overseas)', 'Overseas')}</option></select></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('පිහිටි නගරය', 'Location / City')}</label><input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder={bi('කිලිනොච්චිය', 'Kilinochchi')} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('අනුමත Pharmacists', 'Approved Pharmacists')}</label><input type="number" min={0} value={cadreP} onChange={(e) => setCadreP(parseInt(e.target.value, 10) || 0)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('අනුමත Dispensers', 'Approved Dispensers')}</label><input type="number" min={0} value={cadreD} onChange={(e) => setCadreD(parseInt(e.target.value, 10) || 0)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            <div><label className="block text-xs font-semibold mb-1">{bi('විශේෂ සටහන්', 'Remarks')}</label><input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder={bi('සටහන්...', 'Remarks...')} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
          </div>
          <button type="button" onClick={handleAdd} className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">+ {bi('ආයතනය එක් කරන්න', 'Add Establishment')}</button>
        </div>
      )}

      {/* Mobile Establishment Cards */}
      <div className="md:hidden space-y-2.5 tabular-nums">
        {db.establishments.map((est) => (
          <div key={est.id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-sm text-slate-900 leading-snug">{formatEstablishmentName(est.name, lang)}</div>
                {est.location && <div className="text-[11px] text-slate-500 mt-0.5">📍 {est.location}</div>}
              </div>
              <div className="shrink-0"><CategoryText category={est.category} detailed /></div>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-slate-100 text-center">
              <div className="p-2 rounded-lg bg-slate-50">
                <div className="text-[10px] text-slate-500">Cadre P</div>
                <div className="font-bold text-sm text-slate-900">{est.cadreP}</div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50">
                <div className="text-[10px] text-slate-500">Cadre D</div>
                <div className="font-bold text-sm text-slate-900">{est.cadreD}</div>
              </div>
              <div className="p-2 rounded-lg bg-emerald-50">
                <div className="text-[10px] text-emerald-700">{bi('මුළු', 'Total')}</div>
                <div className="font-bold text-sm text-emerald-900">{(Number(est.cadreP) || 0) + (Number(est.cadreD) || 0)}</div>
              </div>
            </div>
            {est.remarks && <div className="text-slate-600">{est.remarks}</div>}
            {!isGuest && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button type="button" onClick={() => onOpenEditEst(est.id)} className="min-h-[44px] rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer">✏️ {bi('සංස්කරණය', 'Edit')}</button>
                <button type="button" onClick={() => onDeleteEst(est.id)} className="min-h-[44px] rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer">{bi('ඉවත් කරන්න', 'Delete')}</button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Desktop Establishments Table */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 p-5 overflow-x-auto">
        <table className="w-full text-xs border-collapse border border-slate-200">
          <thead>
            <tr className="bg-[#1b4332] text-white">
              <th className="p-2 text-left border border-slate-200">{bi('ආයතනය සහ පිහිටීම', 'Establishment & Location')}</th>
              <th className="p-2 text-left border border-slate-200">{bi('කාණ්ඩය', 'Category')}</th>
              <th className="p-2 text-left border border-slate-200">Cadre P</th>
              <th className="p-2 text-left border border-slate-200">Cadre D</th>
              <th className="p-2 text-left border border-slate-200">{bi('මුළු (Total)', 'Total')}</th>
              <th className="p-2 text-left border border-slate-200">{bi('සටහන්', 'Remarks')}</th>
              <th className="p-2 text-left border border-slate-200">{bi('ක්‍රියාමාර්ග', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {db.establishments.map((est) => (
              <tr key={est.id} className="hover:bg-slate-50">
                <td className="p-2 border border-slate-200">
                  <b>{formatEstablishmentName(est.name, lang)}</b>
                  {est.location && <div className="text-[11px] text-slate-500">📍 {est.location}</div>}
                </td>
                <td className="p-2 border border-slate-200"><CategoryText category={est.category} detailed /></td>
                <td className="p-2 border border-slate-200 font-bold">{est.cadreP}</td>
                <td className="p-2 border border-slate-200 font-bold">{est.cadreD}</td>
                <td className="p-2 border border-slate-200 font-bold text-emerald-800">{(Number(est.cadreP) || 0) + (Number(est.cadreD) || 0)}</td>
                <td className="p-2 border border-slate-200 text-slate-600">{est.remarks || '-'}</td>
                <td className="p-2 border border-slate-200 whitespace-nowrap space-x-1">
                  {isGuest ? (
                    <span className="text-slate-400">{bi('නැරඹීම පමණයි', 'Read-Only')}</span>
                  ) : (
                    <>
                      <button type="button" onClick={() => onOpenEditEst(est.id)} className="px-2 py-1 rounded bg-amber-600 text-white text-[11px] cursor-pointer">✏️ {bi('සංස්කරණය', 'Edit')}</button>
                      <button type="button" onClick={() => onDeleteEst(est.id)} className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] cursor-pointer">{bi('ඉවත් කරන්න', 'Delete')}</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- 6. Backup & Cloud Tab ---
interface BackupTabProps {
  db: SystemDatabase;
  onChangeAdminPass: (cur: string, next: string, conf: string) => boolean;
  onOpenFirebaseModal: () => void;
  onUpdateDb: (next: SystemDatabase) => void;
}

export const BackupTab: React.FC<BackupTabProps> = ({
  db,
  onChangeAdminPass,
  onOpenFirebaseModal,
  onUpdateDb,
}) => {
  const { lang, bi } = useLanguage();
  const { notify, confirmAction } = useFeedback();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [conf, setConf] = useState('');
  const [downloadingHtml, setDownloadingHtml] = useState(false);

  const handlePass = () => {
    if (onChangeAdminPass(cur, next, conf)) {
      setCur('');
      setNext('');
      setConf('');
    }
  };

  const downloadBackup = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `PHARMA_AND_DISPEN_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const portableActive = isPortableMode();
  const portableTs = getPortableExportTimestamp();

  const handleDownloadPortableHtml = async (asIndexHtml = false) => {
    setDownloadingHtml(true);
    try {
      const res = await exportPortableHtmlFile(db, asIndexHtml ? 'index.html' : undefined);
      notify(
        lang === 'si'
          ? `සියලු දත්ත සහ මුරපද ඇතුළත් Portable HTML ගොනුව (${res.filename}) බාගත විය! මෙය වෙනත් පරිගණකයකින් හෝ ජංගම දුරකථනයකින් විවෘත කර එම මුරපදයෙන්ම පිවිස ඉදිරියට වැඩ කරගෙන යා හැක.`
          : `Portable HTML file (${res.filename}) with all data & passwords downloaded! Open it on any computer or phone, log in with your password, and continue working.`,
        'success'
      );
    } catch {
      notify(
        bi('Portable HTML ගොනුව සැකසීමේ දෝෂයක් සිදුවිය. කරුණාකර නැවත උත්සාහ කරන්න.', 'Failed to create Portable HTML file. Please try again.'),
        'error'
      );
    } finally {
      setDownloadingHtml(false);
    }
  };

  const handleReloadPortableSnapshot = async () => {
    if (
      !(await confirmAction(
        bi(
          'මෙම බ්‍රවුසරයේ දැනට ඇති තාවකාලික වෙනස්කම් ඉවත් කර HTML ගොනුවේ මුල් Portable දත්ත නැවත පූරණය කරන්නද?',
          'Discard local browser edits and reload the embedded snapshot from this Portable HTML file?'
        )
      ))
    ) {
      return;
    }
    const reloaded = reloadEmbeddedPortableSnapshot();
    if (reloaded) {
      onUpdateDb(reloaded);
      notify(
        bi('HTML ගොනුවේ මුල් දත්ත සාර්ථකව නැවත පූරණය කරන ලදී!', 'Reloaded embedded snapshot from Portable HTML file!'),
        'success'
      );
    }
  };

  const restoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.target?.result || '{}'));
        if (parsed.establishments && parsed.members) {
          onUpdateDb(normalizeDbData(parsed));
          notify(bi('දත්ත සාර්ථකව Restore කරන ලදී!', 'Database restored successfully!'), 'success');
        } else {
          notify(bi('වලංගු නොවන Backup ගොනුවකි.', 'Invalid backup JSON file.'), 'error');
        }
      } catch {
        notify(bi('ගොනුව කියවීමේ දෝෂයක් සිදුවිය.', 'Error reading backup file.'), 'error');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  const resetDemo = async () => {
    if (!(await confirmAction(bi('පද්ධතියේ සියලු දත්ත මකා මුල් Demo තත්ත්වයට පත් කිරීමට අවශ්‍ය බව සහතිකද?', 'Erase all current data and reset to initial demo data?')))) return;
    const nextDb = JSON.parse(JSON.stringify(INITIAL_DATA)) as SystemDatabase;
    nextDb.adminPassword = db.adminPassword;
    nextDb.adminPassUpdatedAt = db.adminPassUpdatedAt;
    onUpdateDb(nextDb);
    notify(bi('පද්ධතිය සාර්ථකව Reset කරන ලදී!', 'System reset to demo data!'), 'success');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <h4 className="font-bold text-slate-900">🔐 {bi('Admin ගිණුමේ මුරපදය වෙනස් කිරීම', 'Change Admin Account Password')}</h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div><label className="block text-xs font-semibold mb-1">{bi('වත්මන් මුරපදය', 'Current Password')}</label><input type="password" value={cur} onChange={(e) => setCur(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" /></div>
          <div><label className="block text-xs font-semibold mb-1">{bi('නව මුරපදය', 'New Password')}</label><input type="password" value={next} onChange={(e) => setNext(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" /></div>
          <div><label className="block text-xs font-semibold mb-1">{bi('තහවුරු කරන්න', 'Confirm Password')}</label><input type="password" value={conf} onChange={(e) => setConf(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900" /></div>
        </div>
        <button type="button" onClick={handlePass} className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer">🔒 {bi('Admin මුරපදය යාවත්කාලීන කරන්න', 'Update Admin Password')}</button>
      </div>

      {!portableActive && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h4 className="font-bold text-slate-900">🌐 {bi('Google Firebase Cloud Database සැකසුම්', 'Google Firebase Cloud Database Settings')}</h4>
          <p className="text-xs text-slate-600">{bi('සියලුම සාමාජිකයින් අතර Real-time Cloud Sync සඳහා Firebase සම්බන්ධ කරන්න.', 'Connect Firebase for real-time cloud synchronization across all devices.')}</p>
          <button type="button" onClick={onOpenFirebaseModal} className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-lg bg-[#1b4332] text-white text-xs font-semibold cursor-pointer">⚙️ {bi('Firebase Cloud Database සකසන්න', 'Configure Firebase Cloud Database')}</button>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <h4 className="font-bold text-slate-900">📦 {bi('ස්වාධීන Portable HTML ගොනුව සහ දත්ත Backup (Export)', 'Portable HTML Export & Data Backup')}</h4>

        {portableActive && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-2">
            <div className="font-bold">
              📦 {bi('ඔබ දැනට ස්වාධීන Portable HTML මාදිලියෙන් වැඩ කරමින් සිටී', 'Running inside Self-Contained Portable HTML Mode')}
            </div>
            <div className="text-[11px] text-emerald-900 leading-relaxed">
              {portableTs > 0 && (
                <span>
                  {bi('මෙම ගොනුව සුරකින ලද වේලාව:', 'File exported at:')}{' '}
                  <b>{new Date(portableTs).toLocaleString()}</b> ·{' '}
                </span>
              )}
              {bi(
                'ඔබ සිදු කරන සියලුම වෙනස්කම් මෙම උපාංගයේ ස්වයංක්‍රීයව සුරැකෙන අතර, අවසන් වූ පසු පහත බොත්තමෙන් නව Portable HTML ගොනුවක් ලෙස බාගත කර වෙනත් පරිගණකයකට හෝ දුරකථනයකට ගෙන යා හැක.',
                'Your edits are automatically kept on this device. When finished, download a fresh Portable HTML file below to carry your updated data and passwords to another PC or phone.'
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleReloadPortableSnapshot()}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 text-[11px] font-semibold cursor-pointer"
            >
              🔄 {bi('ගොනුවේ මුල් දත්ත නැවත පූරණය කරන්න', 'Reload Original File Snapshot')}
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row flex-wrap gap-2">
          <button
            type="button"
            disabled={downloadingHtml}
            onClick={() => void handleDownloadPortableHtml(false)}
            className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
          >
            📦 {downloadingHtml ? bi('සකසමින් පවතී...', 'Preparing HTML...') : bi('නව Portable HTML ගොනුවක් ලෙස සුරකින්න', 'Save Portable HTML (With All Data & Passwords)')}
          </button>
          <button
            type="button"
            disabled={downloadingHtml}
            onClick={() => void handleDownloadPortableHtml(true)}
            className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-slate-700 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
          >
            🌐 {bi('index.html ලෙස බාගන්න (Netlify / Web)', 'Download as index.html')}
          </button>
          <button type="button" onClick={downloadBackup} className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-[#1b4332] text-white text-xs font-semibold cursor-pointer">📥 {bi('JSON Backup බාගන්න', 'Download Backup (JSON)')}</button>
          <label className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-cyan-700 text-white text-xs font-semibold cursor-pointer">
            📤 {bi('JSON Backup Restore කරන්න', 'Restore Backup (JSON)')}
            <input type="file" accept=".json" className="hidden" onChange={restoreBackup} />
          </label>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          {bi(
            '💡 මෙම Portable HTML ගොනුව තුළ සියලුම සාමාජික දත්ත, සේවා ඉතිහාස, ආයතනික සංස්ථා, සහ Admin / සාමාජික මුරපද සියල්ල අඩංගු වේ. වෙනත් පරිගණකයකින් හෝ ජංගම දුරකථනයකින් විවෘත කර, එම මුරපදයෙන්ම පිවිස, නතර කළ තැන සිට ඉදිරියට වැඩ කර නැවත අලුත් HTML ගොනුවක් ලෙස සුරැකිය හැක.',
            '💡 This Portable HTML file contains all member records, service histories, cadre settings, and all Admin/Member passwords. Open it on any computer or mobile phone, sign in with the same password, continue working, and save a fresh HTML file anytime — even offline.'
          )}
        </p>
        <hr className="border-slate-200" />
        <div>
          <h5 className="font-bold text-rose-700 text-sm mb-1">⚠️ {bi('පද්ධතිය මුල් තත්ත්වයට පත් කිරීම (Reset)', 'Reset System Data')}</h5>
          <button type="button" onClick={() => void resetDemo()} className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer">🔄 {bi('මුල් දත්ත වලට යන්න (Reset Demo Data)', 'Reset to Demo Data')}</button>
        </div>
      </div>
    </div>
  );
};
