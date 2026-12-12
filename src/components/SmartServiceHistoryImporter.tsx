import React, { useEffect, useState } from 'react';
import {
  CapacityType,
  GenderType,
  Member,
  StationCategory,
  SystemDatabase,
  TradeType,
} from '../types';
import {
  formatEstablishmentName,
  getRankName,
  isCourseEstablishment,
  sortMembersByRank,
} from '../utils/calculations';
import { useLanguage } from '../utils/i18n';
import {
  mergeStationHistoryEntries,
  ParsedHistoryItem,
  parseServiceHistoryText,
  ServiceHistoryParseResult,
} from '../utils/serviceHistoryParser';
import { useFeedback } from '../utils/uiFeedback';
import { RANK_LIST } from '../data/initialData';

interface SmartServiceHistoryImporterProps {
  db: SystemDatabase;
  targetMember?: Member | null;
  onUpdateMember: (updated: Member) => void;
  onAddMemberWithHistory?: (newMember: Member) => void;
  onDone?: () => void;
}

export const SmartServiceHistoryImporter: React.FC<SmartServiceHistoryImporterProps> = ({
  db,
  targetMember,
  onUpdateMember,
  onAddMemberWithHistory,
  onDone,
}) => {
  const { lang, bi } = useLanguage();
  const { notify, confirmAction } = useFeedback();

  const [rawText, setRawText] = useState('');
  const [parseResult, setParseResult] = useState<ServiceHistoryParseResult | null>(null);
  const [items, setItems] = useState<ParsedHistoryItem[]>([]);
  const [currentItem, setCurrentItem] = useState<ParsedHistoryItem | null>(null);

  // Target member resolution (when used in MembersTab without a fixed targetMember)
  const [selectedArmyNo, setSelectedArmyNo] = useState<string>(targetMember?.armyNo || '');
  const [createNewIfMissing, setCreateNewIfMissing] = useState(false);

  // Fields for creating a new member if not found in DB
  const [newArmyNo, setNewArmyNo] = useState('');
  const [newRank, setNewRank] = useState('6-Sgt');
  const [newName, setNewName] = useState('');
  const [newTrade, setNewTrade] = useState<TradeType>('Dispenser');
  const [newGender, setNewGender] = useState<GenderType>('Male');

  // Options for current station & enlistment date update
  const [applyCurrentStation, setApplyCurrentStation] = useState(true);
  const [currentUnitId, setCurrentUnitId] = useState(db.establishments[0]?.id || '');
  const [currentPostDate, setCurrentPostDate] = useState('');
  const [applyEnlistDate, setApplyEnlistDate] = useState(false);

  useEffect(() => {
    if (targetMember) {
      setSelectedArmyNo(targetMember.armyNo);
      setCreateNewIfMissing(false);
    }
  }, [targetMember]);

  const effectiveTargetMember =
    targetMember ||
    db.members.find((m) => m.armyNo.toLowerCase() === selectedArmyNo.toLowerCase()) ||
    null;

  const handleParse = () => {
    if (!rawText.trim()) {
      notify(
        bi(
          'කරුණාකර සේවා ඉතිහාස පෙළ (Text) මෙහි Paste කරන්න.',
          'Please paste the service history text first.'
        ),
        'error'
      );
      return;
    }

    const res = parseServiceHistoryText(db, rawText, lang, targetMember || undefined);
    if (res.pastEntries.length === 0 && !res.currentEntry) {
      notify(
        bi(
          'දින වකවානු සහිත සේවා ඉතිහාස පේළි හඳුනාගැනීමට නොහැකි විය. (උදා: 2009/02/20-2010/01/02 RHQ-SLAMC)',
          'No valid date-range service history lines detected (e.g., 2009/02/20-2010/01/02 RHQ-SLAMC).'
        ),
        'error'
      );
      setParseResult(null);
      setItems([]);
      setCurrentItem(null);
      return;
    }

    setParseResult(res);
    setItems(res.pastEntries);
    setCurrentItem(res.currentEntry);

    if (res.currentEntry) {
      setApplyCurrentStation(true);
      setCurrentUnitId(res.currentEntry.matchedEstId || db.establishments[0]?.id || '');
      setCurrentPostDate(res.currentEntry.fromDate || '');
    } else {
      setApplyCurrentStation(false);
    }

    if (!targetMember) {
      if (res.matchedMember) {
        setSelectedArmyNo(res.matchedMember.armyNo);
        setCreateNewIfMissing(false);
        setApplyEnlistDate(!res.matchedMember.enlistDate && !!res.earliestDate);
      } else {
        setSelectedArmyNo('');
        const canCreate = !!onAddMemberWithHistory && !!res.detectedArmyNo;
        setCreateNewIfMissing(canCreate);
        setNewArmyNo(res.detectedArmyNo || '');
        setNewRank(res.detectedRank || '6-Sgt');
        setNewName(res.detectedName || '');
        setNewTrade(res.inferredTrade || 'Dispenser');
        setNewGender('Male');
        setApplyEnlistDate(!!res.earliestDate);
      }
    } else {
      setApplyEnlistDate(!targetMember.enlistDate && !!res.earliestDate);
    }
  };

  const handleSelectExistingMember = (armyNo: string) => {
    setSelectedArmyNo(armyNo);
    setCreateNewIfMissing(false);
    const mem = db.members.find((m) => m.armyNo === armyNo) || null;
    if (mem && parseResult) {
      const reParsed = parseServiceHistoryText(db, rawText, lang, mem);
      setItems(reParsed.pastEntries);
      setApplyEnlistDate(!mem.enlistDate && !!reParsed.earliestDate);
    }
  };

  const updateItemField = <K extends keyof ParsedHistoryItem>(
    tempId: string,
    field: K,
    value: ParsedHistoryItem[K]
  ) => {
    setItems((prev) => prev.map((it) => (it.tempId === tempId ? { ...it, [field]: value } : it)));
  };

  const selectedPastCount = items.filter((it) => it.selected).length;

  const handleSave = async () => {
    if (!parseResult) return;

    // Case 1: Creating a new member in MembersTab when Service No isn't in DB yet
    if (!targetMember && createNewIfMissing && onAddMemberWithHistory) {
      const cleanNo = newArmyNo.trim();
      const cleanName = newName.trim();
      if (!cleanNo || !cleanName) {
        notify(
          bi(
            'නව සාමාජිකයා සඳහා Service No සහ නම අවශ්‍ය වේ.',
            'Service No and Name are required to create a new member.'
          ),
          'error'
        );
        return;
      }
      if (db.members.some((m) => m.armyNo.toLowerCase() === cleanNo.toLowerCase())) {
        notify(
          bi(
            'මෙම Service No දැනටමත් පද්ධතියේ ඇත. ඉහතින් එම සාමාජිකයා තෝරන්න.',
            'This Service No already exists. Select that member from the list above.'
          ),
          'error'
        );
        return;
      }

      const targetUnitId =
        applyCurrentStation && currentUnitId ? currentUnitId : db.establishments[0]?.id || '';
      const targetPostDate =
        applyCurrentStation && currentPostDate
          ? currentPostDate
          : items[items.length - 1]?.toDate || parseResult.earliestDate || '';
      const estObj = db.establishments.find((e) => e.id === targetUnitId);
      const mergedRes = mergeStationHistoryEntries([], items);

      const createdMember: Member = {
        armyNo: cleanNo,
        rank: newRank,
        name: cleanName,
        trade: isCourseEstablishment(estObj) ? 'Student' : newTrade,
        gender: newGender,
        phone: '',
        enlistDate: applyEnlistDate ? parseResult.earliestDate : '',
        unitId: targetUnitId,
        postDate: targetPostDate,
        district: '',
        permAddress: '',
        tempAddress: '',
        nearestCity: '',
        nearestUnitId: targetUnitId,
        maritalStatus: 'Single',
        spouseOccupation: '',
        isSpouseInSystem: false,
        spouseArmyNo: '',
        husbandCoversWife: false,
        children: [],
        maternityLeaveStart: '',
        maternityLeaveEnd: '',
        password: '123',
        verified: false,
        stationHistory: mergedRes.merged,
      };

      const msg =
        lang === 'si'
          ? `${cleanNo} (${getRankName(newRank)} ${cleanName}) නව සාමාජිකයා සාදා සේවා ඉතිහාස සටහන් ${mergedRes.addedCount} ක් ඇතුළත් කිරීමට තහවුරු කරන්නද?`
          : `Create new member ${cleanNo} (${getRankName(newRank)} ${cleanName}) with ${mergedRes.addedCount} history entries?`;
      if (!(await confirmAction(msg))) return;

      onAddMemberWithHistory(createdMember);
      setRawText('');
      setParseResult(null);
      setItems([]);
      setCurrentItem(null);
      notify(
        lang === 'si'
          ? `සාර්ථකයි! ${cleanNo} සාමාජිකයා සහ සේවා ඉතිහාස සටහන් ${mergedRes.addedCount} ක් ඇතුළත් කරන ලදී.`
          : `Created ${cleanNo} with ${mergedRes.addedCount} service history entries!`,
        'success'
      );
      onDone?.();
      return;
    }

    // Case 2: Updating an existing member
    if (!effectiveTargetMember) {
      notify(
        bi(
          'කරුණාකර මෙම සේවා ඉතිහාසය ඇතුළත් කළ යුතු සාමාජිකයා තෝරන්න.',
          'Please select the target member for this service history.'
        ),
        'error'
      );
      return;
    }

    if (
      parseResult.detectedArmyNo &&
      parseResult.detectedArmyNo.toLowerCase() !== effectiveTargetMember.armyNo.toLowerCase()
    ) {
      const mismatchOk = await confirmAction(
        lang === 'si'
          ? `පෙළෙහි ඇති Service No (${parseResult.detectedArmyNo}) සහ තෝරාගත් සාමාජිකයා (${effectiveTargetMember.armyNo}) වෙනස් වේ. එසේ වුවද ${effectiveTargetMember.armyNo} හි ඉතිහාසයට ඇතුළත් කරන්නද?`
          : `The pasted Service No (${parseResult.detectedArmyNo}) differs from selected member (${effectiveTargetMember.armyNo}). Import into ${effectiveTargetMember.armyNo} anyway?`
      );
      if (!mismatchOk) return;
    }

    const mergedRes = mergeStationHistoryEntries(effectiveTargetMember.stationHistory || [], items);
    const willUpdateCurrent = !!(applyCurrentStation && currentItem && currentUnitId && currentPostDate);
    const willUpdateEnlist = !!(applyEnlistDate && parseResult.earliestDate);

    if (mergedRes.addedCount === 0 && !willUpdateCurrent && !willUpdateEnlist) {
      notify(
        bi(
          'අලුතින් ඇතුළත් කිරීමට සටහන් නොමැත (සියලුම සටහන් දැනටමත් ඇත හෝ තෝරා නොමැත).',
          'No new entries selected to import (entries may already exist).'
        ),
        'info'
      );
      return;
    }

    const targetEst = willUpdateCurrent
      ? db.establishments.find((e) => e.id === currentUnitId)
      : undefined;

    const updatedMember: Member = {
      ...effectiveTargetMember,
      stationHistory: mergedRes.merged,
      ...(willUpdateCurrent
        ? {
            unitId: currentUnitId,
            postDate: currentPostDate,
            trade: isCourseEstablishment(targetEst) ? 'Student' : effectiveTargetMember.trade,
          }
        : {}),
      ...(willUpdateEnlist ? { enlistDate: parseResult.earliestDate } : {}),
    };

    onUpdateMember(updatedMember);
    setRawText('');
    setParseResult(null);
    setItems([]);
    setCurrentItem(null);

    notify(
      lang === 'si'
        ? `සාර්ථකයි! ${effectiveTargetMember.armyNo} සඳහා සේවා ඉතිහාස සටහන් ${mergedRes.addedCount} ක්${willUpdateCurrent ? ' සහ වත්මන් ස්ථානය' : ''} යාවත්කාලීන කරන ලදී.`
        : `Success! Added ${mergedRes.addedCount} history entries${willUpdateCurrent ? ' and updated current station' : ''} for ${effectiveTargetMember.armyNo}.`,
      'success'
    );
    onDone?.();
  };

  return (
    <div className="space-y-3 text-xs text-slate-800">
      <div className="text-[11px] text-slate-600 leading-relaxed">
        {bi(
          'පහත ආකාරයේ සේවා වාර්තා පෙළ කෙලින්ම Copy කර මෙහි Paste කරන්න. දිනයන්, පාඨමාලා (Course), දුෂ්කර ස්ථාන, සටහන් (Remarks) සහ "UP TO DATE" වත්මන් ස්ථානය ස්වයංක්‍රීයව හඳුනාගෙන වර්ෂ අනුව පිළිවෙලට සකස් කෙරේ.',
          'Paste multi-line military posting logs directly below. Dates, courses, difficult stations, remarks, and "UP TO DATE" current station are automatically detected and sorted chronologically.'
        )}
      </div>

      <textarea
        rows={6}
        value={rawText}
        onChange={(e) => setRawText(e.target.value)}
        placeholder={
          'S/651929\nSgt Nuwan Kumara LVI\n3SLAMC\n2009/02/20-2010/01/02 (Basic Course )RHQ-SLAMC.\n2010/01/03-2023/02/28 3SLAMC As Medical Assistant .\n2023/03/01-2024/03/01 Dispenser Course\n2024/03/02-2025/07/28 -AH-CBO\n2025/07/29-2026/02/15 4SLAMC-PLY\n2026/02/16 UP TO DATE - AH-ANP'
        }
        className="w-full p-2.5 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400"
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleParse}
          className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
        >
          🔍 {bi('විශ්ලේෂණය කර පරීක්ෂා කරන්න (Parse & Preview)', 'Parse & Preview History')}
        </button>
        {parseResult && (
          <button
            type="button"
            onClick={() => {
              setParseResult(null);
              setItems([]);
              setCurrentItem(null);
            }}
            className="min-h-[44px] w-full sm:w-auto px-3.5 py-2 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
          >
            {bi('පෙරදසුන හිස් කරන්න', 'Clear Preview')}
          </button>
        )}
      </div>

      {parseResult && (
        <div className="space-y-3 pt-2 border-t border-slate-200">
          {/* Detected Header / Target Member Banner */}
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-emerald-950">
                🧾 {bi('හඳුනාගත් සාමාජික තොරතුරු:', 'Detected Summary:')}
                {parseResult.detectedArmyNo ? ` ${parseResult.detectedArmyNo}` : ''}
                {parseResult.detectedRank ? ` · ${getRankName(parseResult.detectedRank)}` : ''}
                {parseResult.detectedName ? ` ${parseResult.detectedName}` : ''}
                {parseResult.detectedUnit ? ` (${parseResult.detectedUnit})` : ''}
              </div>
              <div className="text-[11px] font-semibold text-emerald-800">
                {bi(
                  `පෙර ස්ථාන ${items.length} ක් + වත්මන් ස්ථාන ${currentItem ? 1 : 0} ක්`,
                  `${items.length} Past Stations + ${currentItem ? 1 : 0} Current`
                )}
              </div>
            </div>

            {targetMember ? (
              parseResult.detectedArmyNo &&
              parseResult.detectedArmyNo.toLowerCase() !== targetMember.armyNo.toLowerCase() ? (
                <div className="p-2 rounded bg-amber-100 text-amber-950 text-[11px] font-semibold">
                  ⚠️{' '}
                  {bi(
                    `සැලකිලිමත් වන්න: පෙළෙහි ඇති අංකය (${parseResult.detectedArmyNo}) මෙම ගිණුමේ අංකය (${targetMember.armyNo}) සමඟ නොගැලපේ.`,
                    `Note: Service No in text (${parseResult.detectedArmyNo}) does not match current member (${targetMember.armyNo}).`
                  )}
                </div>
              ) : null
            ) : (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {bi('සේවා ඉතිහාසය එක් කළ යුතු සාමාජිකයා තෝරන්න:', 'Target Member:')}
                    </label>
                    <select
                      value={createNewIfMissing ? '__NEW__' : selectedArmyNo}
                      onChange={(e) => {
                        if (e.target.value === '__NEW__') {
                          setCreateNewIfMissing(true);
                          setSelectedArmyNo('');
                        } else {
                          handleSelectExistingMember(e.target.value);
                        }
                      }}
                      className="w-full min-h-[40px] px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-slate-900 text-xs"
                    >
                      <option value="">
                        {bi('-- පවතින සාමාජිකයෙකු තෝරන්න --', '-- Select Existing Member --')}
                      </option>
                      {onAddMemberWithHistory && (
                        <option value="__NEW__">
                          ➕ {bi('නව සාමාජිකයෙකු ලෙස අලුතින් සාදන්න', 'Create New Member from This Text')}
                        </option>
                      )}
                      {sortMembersByRank(db.members).map((m) => (
                        <option key={m.armyNo} value={m.armyNo}>
                          {m.armyNo} · {getRankName(m.rank)} {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!parseResult.matchedMember && parseResult.detectedArmyNo && (
                    <div className="p-2 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-950">
                      ⚠️{' '}
                      {bi(
                        `${parseResult.detectedArmyNo} දැනට පද්ධතියේ නොමැත. පවතින අයෙකු තෝරන්න හෝ නව සාමාජිකයෙකු ලෙස සාදන්න.`,
                        `${parseResult.detectedArmyNo} was not found in the system. Select an existing member or create new.`
                      )}
                    </div>
                  )}
                </div>

                {createNewIfMissing && onAddMemberWithHistory && (
                  <div className="p-3 rounded-lg bg-white border border-emerald-300 grid grid-cols-1 sm:grid-cols-5 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">Service No *</label>
                      <input
                        type="text"
                        value={newArmyNo}
                        onChange={(e) => setNewArmyNo(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-900 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">{bi('නිලය', 'Rank')}</label>
                      <select
                        value={newRank}
                        onChange={(e) => setNewRank(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-900 text-xs"
                      >
                        {RANK_LIST.map((r) => (
                          <option key={r.code} value={r.code}>{getRankName(r.code)}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">{bi('නම *', 'Name *')}</label>
                      <input
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-slate-900 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">Trade</label>
                        <select
                          value={newTrade}
                          onChange={(e) => setNewTrade(e.target.value as TradeType)}
                          className="w-full px-1.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900 text-xs"
                        >
                          <option value="Dispenser">Dispenser</option>
                          <option value="Pharmacist">Pharmacist</option>
                          <option value="Student">Student</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">{bi('ස්ත්‍රී/පුරුෂ', 'Sex')}</label>
                        <select
                          value={newGender}
                          onChange={(e) => setNewGender(e.target.value as GenderType)}
                          className="w-full px-1.5 py-1.5 border border-slate-300 rounded bg-white text-slate-900 text-xs"
                        >
                          <option value="Male">M</option>
                          <option value="Female">F</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Parsed Past Station Entries (Editable Preview) */}
          {items.length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-slate-800">
                📋 {bi('පෙර රාජකාරි ස්ථාන (සංස්කරණය කළ හැක):', 'Parsed Previous Stations (Editable Preview):')}
              </div>

              <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                {items.map((item) => (
                  <div
                    key={item.tempId}
                    className={`p-2.5 rounded-lg border space-y-2 ${
                      item.isDuplicate
                        ? 'bg-amber-50/70 border-amber-300'
                        : item.selected
                          ? 'bg-white border-slate-300'
                          : 'bg-slate-100 border-slate-200 opacity-70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 font-semibold text-slate-900 cursor-pointer min-h-[36px]">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(e) => updateItemField(item.tempId, 'selected', e.target.checked)}
                          className="w-4 h-4 accent-emerald-700"
                        />
                        <span className="tabular-nums">{item.fromDate} → {item.toDate}</span>
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        {item.matchedEstExact ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-semibold">
                            ✓ {bi('ආයතනය හඳුනාගත්තා', 'Matched')} ({item.rawStation})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                            {item.rawStation}
                          </span>
                        )}
                        {item.isDuplicate && (
                          <span className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 font-bold">
                            ⚠️ {bi('දැනටමත් ඇත', 'Already Exists')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">{bi('ස්ථානය', 'Station')}</label>
                        <input
                          type="text"
                          value={item.stationName}
                          onChange={(e) => updateItemField(item.tempId, 'stationName', e.target.value)}
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">{bi('කාණ්ඩය', 'Category')}</label>
                        <select
                          value={item.category}
                          onChange={(e) => updateItemField(item.tempId, 'category', e.target.value as StationCategory)}
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                        >
                          <option value="Difficult">{bi('දුෂ්කර', 'Difficult')}</option>
                          <option value="Normal">{bi('සාමාන්‍ය', 'Normal')}</option>
                          <option value="Course">{bi('පාඨමාලා', 'Course')}</option>
                          <option value="Overseas">{bi('විදේශ', 'Overseas')}</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">{bi('ධුරය', 'Capacity')}</label>
                        <select
                          value={item.capacity}
                          onChange={(e) => updateItemField(item.tempId, 'capacity', e.target.value as CapacityType)}
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                        >
                          <option value="Staff">Staff</option>
                          <option value="In-Charge">In-Charge</option>
                        </select>
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">{bi('සටහන්', 'Remarks')}</label>
                        <input
                          type="text"
                          value={item.remarks}
                          onChange={(e) => updateItemField(item.tempId, 'remarks', e.target.value)}
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Detected "UP TO DATE" Current Station */}
          {currentItem && (
            <div className="p-3 rounded-lg bg-cyan-50 border border-cyan-200 space-y-2">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={applyCurrentStation}
                  onChange={(e) => setApplyCurrentStation(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-cyan-700"
                />
                <span className="font-bold text-cyan-950">
                  📍 {bi(
                    `"UP TO DATE" වත්මන් ස්ථානය (${currentItem.rawStation || currentItem.stationName}, ${currentItem.fromDate} සිට) වත්මන් රාජකාරි ස්ථානය ලෙස යාවත්කාලීන කරන්න`,
                    `Update Current Duty Station from "UP TO DATE" line (${currentItem.rawStation || currentItem.stationName}, since ${currentItem.fromDate})`
                  )}
                </span>
              </label>

              {applyCurrentStation && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-6">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                      {bi('වත්මන් ආයතනය (Current Station)', 'Current Establishment')}
                    </label>
                    <select
                      value={currentUnitId}
                      onChange={(e) => setCurrentUnitId(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                    >
                      {db.establishments.map((e) => (
                        <option key={e.id} value={e.id}>
                          {formatEstablishmentName(e.name, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-700 mb-0.5">
                      {bi('පැමිණි දිනය (Posted Date)', 'Posted Date')}
                    </label>
                    <input
                      type="date"
                      value={currentPostDate}
                      onChange={(e) => setCurrentPostDate(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Optional Earliest Date -> Enlistment Date */}
          {parseResult.earliestDate && (
            <label className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={applyEnlistDate}
                onChange={(e) => setApplyEnlistDate(e.target.checked)}
                className="w-4 h-4 accent-emerald-700"
              />
              <span className="text-[11px] text-slate-800">
                🗓️{' '}
                {bi(
                  `පළමු දිනය (${parseResult.earliestDate}) බැඳුණු දිනය (Enlistment Date) ලෙස යාවත්කාලීන කරන්න`,
                  `Also set Enlistment Date to earliest detected date (${parseResult.earliestDate})`
                )}
              </span>
            </label>
          )}

          {parseResult.unparsedLines.length > 0 && (
            <div className="p-2 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
              ⚠️ {bi('හඳුනා නොගත් පේළි:', 'Ignored lines:')} {parseResult.unparsedLines.join(' | ')}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleSave()}
              className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
            >
              ✅{' '}
              {createNewIfMissing && !targetMember
                ? bi(
                    `නව සාමාජිකයා සාදා සටහන් ${selectedPastCount} ක් ඇතුළත් කරන්න`,
                    `Create Member & Import ${selectedPastCount} Entries`
                  )
                : bi(
                    `සේවා ඉතිහාස සටහන් ${selectedPastCount} ක් ඇතුළත් කර සුරකින්න`,
                    `Import ${selectedPastCount} History Entries & Save`
                  )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
