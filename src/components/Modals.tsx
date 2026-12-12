import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { FIREBASE_CONFIG_KEY, RANK_LIST } from '../data/initialData';
import {
  CapacityType,
  ChildEntry,
  Establishment,
  GenderType,
  MaritalStatusType,
  Member,
  StationCategory,
  StationHistoryEntry,
  SystemDatabase,
  TradeType,
} from '../types';
import {
  calcDuration,
  calcFullServiceRecord,
  checkChildUnder3,
  checkCoupleProximity,
  formatEstablishmentName,
  getCategoryLabel,
  getEstablishment,
  getMember,
  getMemberChildren,
  getRankName,
  inferEstablishmentCategory,
  isCourseEstablishment,
  isUserInCharge,
  sortStationHistoryChronologically,
} from '../utils/calculations';
import { useLanguage } from '../utils/i18n';
import { useFeedback } from '../utils/uiFeedback';
import { SmartServiceHistoryImporter } from './SmartServiceHistoryImporter';

// --- 1. Firebase Setup Modal ---
interface FirebaseModalProps {
  open: boolean;
  onClose: () => void;
}

export const FirebaseModal: React.FC<FirebaseModalProps> = ({ open, onClose }) => {
  const { bi } = useLanguage();
  const { notify, confirmAction } = useFeedback();
  const [raw, setRaw] = useState('');

  useEffect(() => {
    if (open) {
      setRaw(localStorage.getItem(FIREBASE_CONFIG_KEY) || '');
    }
  }, [open]);

  if (!open) return null;

  const handleSave = () => {
    const trimmed = raw.trim();
    if (!trimmed) {
      notify(bi('කරුණාකර Firebase Config විස්තර ඇතුළත් කරන්න.', 'Please enter your Firebase Config details.'), 'error');
      return;
    }
    try {
      let configObj: Record<string, string> | null = null;
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        configObj = JSON.parse(trimmed);
      } else {
        const apiKeyMatch = trimmed.match(/apiKey:\s*["']([^"']+)["']/);
        const projectIdMatch = trimmed.match(/projectId:\s*["']([^"']+)["']/);
        const authDomainMatch = trimmed.match(/authDomain:\s*["']([^"']+)["']/);
        const storageBucketMatch = trimmed.match(/storageBucket:\s*["']([^"']+)["']/);
        const appIdMatch = trimmed.match(/appId:\s*["']([^"']+)["']/);
        if (apiKeyMatch && projectIdMatch) {
          configObj = {
            apiKey: apiKeyMatch[1],
            projectId: projectIdMatch[1],
            authDomain: authDomainMatch ? authDomainMatch[1] : `${projectIdMatch[1]}.firebaseapp.com`,
            storageBucket: storageBucketMatch ? storageBucketMatch[1] : `${projectIdMatch[1]}.appspot.com`,
            appId: appIdMatch ? appIdMatch[1] : '',
          };
        } else {
          throw new Error('Invalid config format');
        }
      }
      localStorage.setItem(FIREBASE_CONFIG_KEY, JSON.stringify(configObj));
      onClose();
      notify(bi('Firebase Configuration සුරකින ලදී! පද්ධතිය දැන් Cloud සමඟ සම්බන්ධ වේ...', 'Firebase configuration saved! Connecting to Cloud...'), 'success');
      window.location.reload();
    } catch {
      notify(bi('Firebase Config කියවීමේ දෝෂයකි. කරුණාකර නිවැරදි JSON හෝ Config Snippet එක Paste කරන්න.', 'Error parsing Firebase Config. Please paste a valid JSON or Config snippet.'), 'error');
    }
  };

  const handleDisconnect = async () => {
    if (!(await confirmAction(bi('Firebase Cloud ඉවත් කර Local Storage Mode වෙත මාරු වීමට අවශ්‍ය බව තහවුරු කරන්න?', 'Disconnect Firebase Cloud and switch to Local Storage Mode?')))) return;
    localStorage.removeItem(FIREBASE_CONFIG_KEY);
    onClose();
    notify(bi('Cloud සම්බන්ධතාවය ඉවත් කරන ලදී.', 'Cloud connection disconnected.'), 'info');
    window.location.reload();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl max-w-xl w-full p-4 sm:p-6 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-3">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base">🌐 {bi('Google Firebase Cloud Database සැකසුම්', 'Google Firebase Cloud Database Settings')}</h3>
          <button type="button" onClick={onClose} className="min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 text-slate-500 hover:text-slate-800 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-xs text-slate-600 mb-3 leading-relaxed">
          {bi(
            'Google Firebase Project එකෙහි Config විස්තර මෙහි Paste කරන්න. ඉන්පසු සියලුම සාමාජිකයින්ගේ දත්ත Real-time සමමුහුර්ත (Live Sync) වේ.',
            'Paste your Google Firebase Project Config below. All member data will synchronize in real time across devices.'
          )}
        </p>
        <textarea
          rows={6}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder='{"apiKey":"...","authDomain":"...","projectId":"..."}'
          className="w-full p-3 text-xs font-mono border border-slate-300 rounded-lg mb-4"
        />
        <div className="flex flex-col sm:flex-row sm:justify-between gap-2">
          <button type="button" onClick={() => void handleDisconnect()} className="min-h-[44px] px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer">
            {bi('Cloud ඉවත් කර Local Mode වෙත යන්න', 'Disconnect Cloud (Use Local Mode)')}
          </button>
          <div className="grid grid-cols-2 sm:flex gap-2">
            <button type="button" onClick={onClose} className="min-h-[44px] px-3 py-2 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer">{bi('අවලංගු කරන්න', 'Cancel')}</button>
            <button type="button" onClick={handleSave} className="min-h-[44px] px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">{bi('සම්බන්ධ කර සුරකින්න', 'Connect & Save')}</button>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- 2. Station History Modal ---
interface HistoryModalProps {
  db: SystemDatabase;
  armyNo: string | null;
  isGuest: boolean;
  onClose: () => void;
  onUpdateMember: (updated: Member) => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({
  db,
  armyNo,
  isGuest,
  onClose,
  onUpdateMember,
}) => {
  const { lang, bi } = useLanguage();
  const { notify, confirmAction } = useFeedback();
  const m = armyNo ? getMember(db, armyNo) : null;
  const [stationName, setStationName] = useState('');
  const [category, setCategory] = useState<StationCategory>('Difficult');
  const [capacity, setCapacity] = useState<CapacityType>('Staff');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [remarks, setRemarks] = useState('');
  const [smartPasteOpen, setSmartPasteOpen] = useState(false);

  if (!m) return null;

  const srv = calcFullServiceRecord(db, m, lang);
  const curEst = getEstablishment(db, m.unitId, lang);
  const curDur = calcDuration(m.postDate, undefined, lang);
  const isIc = isUserInCharge(db, m.armyNo);

  const handleAdd = () => {
    if (!stationName.trim() || !fromDate || !toDate) {
      notify(bi('කරුණාකර රාජකාරි ස්ථානය, ආරම්භ කළ දිනය සහ අවසන් කළ දිනය ඇතුළත් කරන්න.', 'Please enter the station name, start date, and end date.'), 'error');
      return;
    }
    if (new Date(fromDate) > new Date(toDate)) {
      notify(bi('ආරම්භ කළ දිනය, අවසන් වූ දිනයට වඩා පෙර දිනයක් විය යුතුය.', 'Start date must be earlier than the end date.'), 'error');
      return;
    }
    const newEntry: StationHistoryEntry = {
      id: 'sh_' + Date.now(),
      stationName: stationName.trim(),
      category,
      capacity,
      fromDate,
      toDate,
      remarks: remarks.trim(),
    };
    onUpdateMember({
      ...m,
      stationHistory: sortStationHistoryChronologically([...(m.stationHistory || []), newEntry]),
    });
    setStationName('');
    setFromDate('');
    setToDate('');
    setRemarks('');
    notify(bi('රාජකාරි ස්ථානය සාර්ථකව සේවා ඉතිහාසයට එකතු කරන ලදී!', 'Station added to service history successfully!'), 'success');
  };

  const handleDelete = async (entryId: string) => {
    if (!(await confirmAction(bi('මෙම සේවා ස්ථාන සටහන ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්න?', 'Delete this service history entry?')))) return;
    onUpdateMember({
      ...m,
      stationHistory: (m.stationHistory || []).filter((h) => h.id !== entryId),
    });
    notify(bi('සේවා ඉතිහාස සටහන ඉවත් කරන ලදී.', 'Service history entry removed.'), 'info');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl max-w-3xl w-full p-4 sm:p-6 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base">
            📜 {bi('රාජකාරි ස්ථාන ඉතිහාසය:', 'Station Service History:')} {m.armyNo} ({getRankName(m.rank)} {m.name})
          </h3>
          <button type="button" onClick={onClose} className="min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 text-slate-500 hover:text-slate-800 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5 mb-4 tabular-nums">
          <div>🏢 <b>{bi('වත්මන් ස්ථානය:', 'Current Station:')}</b> {curEst.name} ({getCategoryLabel(curEst.category, lang)}) · <b>{curDur.text}</b> ({bi('සිට', 'since')} {m.postDate})</div>
          <div>
            🏔️ <b>{bi('මුළු දුෂ්කර සේවා කාලය:', 'Total Difficult Service:')}</b> <b className="text-rose-700">{srv.diffText}</b> ({srv.diffStationsCount} {bi('වතාවක්', 'times')}) ·{' '}
            🏥 <b>{bi('සාමාන්‍ය:', 'Normal:')}</b> <b className="text-blue-700">{srv.normText}</b> ·{' '}
            ⏳ <b>{bi('මුළු කාලය:', 'Total Service:')}</b> <b>{srv.totalText}</b>
          </div>
          <div>
            🛡️ <b>{bi('අදියර 2 තත්ත්වය:', '2-Stage Status:')}</b>{' '}
            {srv.coveredBySpouse
              ? bi('ස්වාමිපුරුෂයා විසින් ආවරණය කර ඇත', 'Covered by Spouse')
              : srv.stageStatus === 'both'
                ? bi('අදියර 2ම සම්පූර්ණයි (Staff + In-Charge)', 'Both Stages Complete (Staff + In-Charge)')
                : srv.stageStatus === 'staff_only'
                  ? bi('කාර්ය මණ්ඩල පමණි (In-Charge අදියර ඉතිරි)', 'Staff Stage Only (In-Charge Pending)')
                  : srv.stageStatus === 'ic_only'
                    ? bi('In-Charge පමණි (Staff අදියර ඉතිරි)', 'In-Charge Only (Staff Stage Pending)')
                    : bi('අදියර 2ම ඉතිරිව ඇත', 'Both Stages Pending')}
          </div>
        </div>

        {/* Mobile Timeline Cards */}
        <div className="md:hidden space-y-2.5 mb-4 tabular-nums text-xs">
          {sortStationHistoryChronologically(m.stationHistory || []).map((h) => (
            <div key={h.id} className="p-3 rounded-xl border border-slate-200 bg-white space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="font-bold text-slate-900">{formatEstablishmentName(h.stationName, lang)}</div>
                <span className="font-semibold text-slate-700 shrink-0">{calcDuration(h.fromDate, h.toDate, lang).text}</span>
              </div>
              <div className="text-[11px] text-slate-600">
                {h.fromDate} → {h.toDate} · {getCategoryLabel(h.category, lang)} · {h.capacity === 'In-Charge' ? bi('අංශ ප්‍රධානී', 'In-Charge') : bi('කාර්ය මණ්ඩල', 'Staff')}
              </div>
              {h.remarks && <div className="text-[11px] text-slate-500">{h.remarks}</div>}
              {!isGuest && (
                <button type="button" onClick={() => void handleDelete(h.id)} className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer">
                  {bi('සටහන ඉවත් කරන්න', 'Delete Entry')}
                </button>
              )}
            </div>
          ))}
          <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="font-bold text-slate-900">{curEst.name} ({bi('වත්මන්', 'Current')})</div>
              <span className="font-bold text-emerald-800 shrink-0">{curDur.text}</span>
            </div>
            <div className="text-[11px] text-slate-700">
              {m.postDate} → {bi('වර්තමානය දක්වා', 'Present')} · {getCategoryLabel(curEst.category, lang)} · {isIc ? bi('අංශ ප්‍රධානී (In-Charge)', 'In-Charge') : bi('කාර්ය මණ්ඩල (Staff)', 'Staff')}
            </div>
          </div>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto mb-4">
          <table className="w-full text-xs border-collapse border border-slate-200">
            <thead>
              <tr className="bg-[#1b4332] text-white">
                <th className="p-2 text-left border border-slate-200">{bi('ස්ථානය', 'Station')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('කාණ්ඩය', 'Category')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('ධුරය', 'Capacity')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('සිට', 'From')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('දක්වා', 'To')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('කාලය', 'Duration')}</th>
                <th className="p-2 text-left border border-slate-200">{bi('සටහන්', 'Remarks')}</th>
                {!isGuest && <th className="p-2 text-left border border-slate-200">{bi('ක්‍රියාමාර්ග', 'Actions')}</th>}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {sortStationHistoryChronologically(m.stationHistory || []).map((h) => (
                <tr key={h.id}>
                  <td className="p-2 border border-slate-200 font-semibold">{formatEstablishmentName(h.stationName, lang)}</td>
                  <td className="p-2 border border-slate-200">{getCategoryLabel(h.category, lang)}</td>
                  <td className="p-2 border border-slate-200">{h.capacity === 'In-Charge' ? bi('අංශ ප්‍රධානී', 'In-Charge') : bi('කාර්ය මණ්ඩල', 'Staff')}</td>
                  <td className="p-2 border border-slate-200">{h.fromDate}</td>
                  <td className="p-2 border border-slate-200">{h.toDate}</td>
                  <td className="p-2 border border-slate-200">{calcDuration(h.fromDate, h.toDate, lang).text}</td>
                  <td className="p-2 border border-slate-200">{h.remarks || '-'}</td>
                  {!isGuest && (
                    <td className="p-2 border border-slate-200">
                      <button type="button" onClick={() => void handleDelete(h.id)} className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-semibold cursor-pointer">{bi('ඉවත් කරන්න', 'Delete')}</button>
                    </td>
                  )}
                </tr>
              ))}
              <tr className="bg-emerald-50/60">
                <td className="p-2 border border-slate-200 font-semibold">{curEst.name} ({bi('වත්මන්', 'Current')})</td>
                <td className="p-2 border border-slate-200">{getCategoryLabel(curEst.category, lang)}</td>
                <td className="p-2 border border-slate-200">{isIc ? bi('අංශ ප්‍රධානී (In-Charge)', 'In-Charge') : bi('කාර්ය මණ්ඩල (Staff)', 'Staff')}</td>
                <td className="p-2 border border-slate-200">{m.postDate}</td>
                <td className="p-2 border border-slate-200 italic">{bi('වර්තමානය දක්වා', 'Present')}</td>
                <td className="p-2 border border-slate-200 font-bold">{curDur.text}</td>
                <td className="p-2 border border-slate-200">{bi('වත්මන් රාජකාරි ස්ථානය', 'Current Duty Station')}</td>
                {!isGuest && <td className="p-2 border border-slate-200">-</td>}
              </tr>
            </tbody>
          </table>
        </div>

        {!isGuest && (
          <div className="space-y-3 mb-4">
            <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-emerald-950">
                  📋 {bi('සේවා ඉතිහාස පෙළ Paste කර එකවර ඇතුළත් කරන්න (Smart Paste)', 'Paste Full Service History Text (Auto-Parse)')}
                </div>
                <button
                  type="button"
                  onClick={() => setSmartPasteOpen((prev) => !prev)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                >
                  {smartPasteOpen
                    ? bi('▲ හකුළන්න', '▲ Hide')
                    : bi('📋 Text Paste කර ඇතුළත් කරන්න', '📋 Open Smart Paste')}
                </button>
              </div>
              {smartPasteOpen && (
                <SmartServiceHistoryImporter
                  db={db}
                  targetMember={m}
                  onUpdateMember={onUpdateMember}
                  onDone={() => setSmartPasteOpen(false)}
                />
              )}
            </div>

            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-bold text-slate-800">➕ {bi('පෙර සේවය කළ ස්ථානයක් තනිව ඇතුළත් කරන්න', 'Add Single Previous Duty Station')}</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">{bi('රාජකාරි ස්ථානය *', 'Duty Station *')}</label>
                  <input
                    type="text"
                    list="dlEstModalNames"
                    value={stationName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setStationName(val);
                      const matchedEst = db.establishments.find(
                        (est) =>
                          est.name.toLowerCase() === val.trim().toLowerCase() ||
                          formatEstablishmentName(est.name, lang).toLowerCase() === val.trim().toLowerCase()
                      );
                      const inferred = inferEstablishmentCategory(val);
                      if (inferred) {
                        setCategory(inferred);
                      } else if (matchedEst) {
                        setCategory(matchedEst.category);
                      }
                    }}
                    placeholder={bi('උදා: මූලික රෝහල - පලාලි', 'e.g., Base Hospital - Palaly')}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                  />
                  <datalist id="dlEstModalNames">
                    {db.establishments.map((est) => <option key={est.id} value={formatEstablishmentName(est.name, lang)} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">{bi('කාණ්ඩය *', 'Category *')}</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value as StationCategory)} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900">
                    <option value="Difficult">{bi('දුෂ්කර (Difficult)', 'Difficult')}</option>
                    <option value="Normal">{bi('සාමාන්‍ය (Normal)', 'Normal')}</option>
                    <option value="Course">{bi('පාඨමාලා (Course)', 'Course')}</option>
                    <option value="Overseas">{bi('විදේශ සේවා (Overseas)', 'Overseas')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">{bi('ධුරය *', 'Capacity *')}</label>
                  <select value={capacity} onChange={(e) => setCapacity(e.target.value as CapacityType)} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900">
                    <option value="Staff">{bi('කාර්ය මණ්ඩල සාමාජික (Staff)', 'Staff Member')}</option>
                    <option value="In-Charge">{bi('අංශ ප්‍රධානී / In-Charge', 'In-Charge')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">{bi('සේවයට ගිය දිනය *', 'Start Date *')}</label>
                  <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">{bi('අවසන් වූ දිනය *', 'End Date *')}</label>
                  <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">{bi('විශේෂ සටහන්', 'Remarks')}</label>
                  <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder={bi('විස්තර...', 'Details...')} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900" />
                </div>
              </div>
              <button type="button" onClick={handleAdd} className="w-full sm:w-auto min-h-[44px] px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
                + {bi('ස්ථානය ඉතිහාසයට එක් කරන්න', 'Add Station to History')}
              </button>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer">{bi('වසන්න', 'Close')}</button>
        </div>
      </div>
    </div>
  );
};

// --- 3. Transfer Board Decision Modal ---
interface BoardModalProps {
  db: SystemDatabase;
  reqId: string | null;
  isGuest: boolean;
  onClose: () => void;
  onSaveDecision: (reqId: string, status: 'Approved' | 'Rejected' | 'Deferred', unitId: string, remarks: string) => void;
}

export const BoardModal: React.FC<BoardModalProps> = ({
  db,
  reqId,
  isGuest,
  onClose,
  onSaveDecision,
}) => {
  const { lang, bi } = useLanguage();
  const req = db.requests.find((r) => r.id === reqId);
  const m = req ? getMember(db, req.armyNo) : null;

  const [status, setStatus] = useState<'Approved' | 'Rejected' | 'Deferred'>('Approved');
  const [unitId, setUnitId] = useState('');
  const [remarks, setRemarks] = useState('');

  useEffect(() => {
    if (req) {
      setStatus(req.boardStatus === 'Pending' ? 'Approved' : req.boardStatus);
      setUnitId(req.allocatedUnitId || req.pref1 || db.establishments[0]?.id || '');
      setRemarks(req.boardRemarks || '');
    }
  }, [req, db.establishments]);

  if (!req || !m) return null;

  const srv = calcFullServiceRecord(db, m, lang);
  const nearestEst = getEstablishment(db, m.nearestUnitId, lang);
  const couple = checkCoupleProximity(db, m, lang);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl max-w-2xl w-full p-4 sm:p-6 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base">{bi('වාර්ෂික ස්ථාන මාරු මණ්ඩලයේ තීරණය', 'Annual Transfer Board Decision')}</h3>
          <button type="button" onClick={onClose} className="min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 text-slate-500 hover:text-slate-800 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>

        <div className="text-xs font-semibold text-slate-800">
          {bi('අයදුම්කරු:', 'Applicant:')} {m.armyNo} - {getRankName(m.rank)} {m.name} ({m.trade})
        </div>

        <div className="p-3.5 rounded-lg bg-cyan-50 border border-cyan-200 text-xs space-y-1">
          <div>📍 <b>{bi('ස්ථීර පදිංචි ලිපිනය:', 'Permanent Address:')}</b> {m.permAddress || m.district || '-'}</div>
          <div>🏙️ <b>{bi('ආසන්නතම නගරය:', 'Nearest City:')}</b> {m.nearestCity || '-'}</div>
          <div className="flex flex-wrap items-center gap-2">
            <span>🏥 <b>{bi('නිවසට ආසන්නතම ආයතනය:', 'Nearest Station to Home:')}</b> {nearestEst.name}</span>
            {!isGuest && m.nearestUnitId && (
              <button
                type="button"
                onClick={() => setUnitId(m.nearestUnitId!)}
                className="px-2.5 py-1 rounded bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
              >
                {bi('නිවසට ආසන්න ආයතනය තෝරන්න', 'Select Home-Nearest Station')}
              </button>
            )}
          </div>
          {couple.isCouple && couple.spouse && (
            <div className="mt-2 p-2.5 rounded bg-white border border-blue-200">
              👫 <b>{bi('යුවලක්:', 'Couple:')}</b> {couple.spouse.armyNo} - {couple.spouse.name} ({getEstablishment(db, couple.spouse.unitId, lang).name}) ·{' '}
              <span className={couple.eitherAtNearest ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                {couple.eitherAtNearest ? bi('එක් අයෙකු ආසන්නයේ සිටී', 'One spouse near home') : bi('දෙදෙනාම ඈතින් සේවය කරයි', 'Both stationed far from home')}
              </span>
            </div>
          )}
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
          <div>• <b>{bi('කාර්ය මණ්ඩල අදියර:', 'Staff Stage:')}</b> {srv.hasStaffDifficult ? `✅ ${bi('සම්පූර්ණයි', 'Complete')}` : `❌ ${bi('ඉතිරිව ඇත', 'Pending')}`} | <b>{bi('In-Charge අදියර:', 'In-Charge Stage:')}</b> {srv.hasInChargeDifficult ? `✅ ${bi('සම්පූර්ණයි', 'Complete')}` : `❌ ${bi('ඉතිරිව ඇත', 'Pending')}`}</div>
          <div>• <b>{bi('දුෂ්කර සේවා කාලය:', 'Difficult Service:')}</b> {srv.diffText} | <b>{bi('සාමාන්‍ය:', 'Normal:')}</b> {srv.normText}</div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('මණ්ඩල තීරණය *', 'Board Decision *')}</label>
            <select
              disabled={isGuest}
              value={status}
              onChange={(e) => setStatus(e.target.value as 'Approved' | 'Rejected' | 'Deferred')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              <option value="Approved">{bi('අනුමතයි (Approved)', 'Approved')}</option>
              <option value="Rejected">{bi('ප්‍රතික්ෂේපයි (Rejected)', 'Rejected')}</option>
              <option value="Deferred">{bi('කල් තබන ලදී (Deferred)', 'Deferred')}</option>
            </select>
          </div>
          {status === 'Approved' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('අනුයුක්ත කරන නව ආයතනය *', 'Allocated New Station *')}</label>
              <select
                disabled={isGuest}
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                {db.establishments.map((est) => (
                  <option key={est.id} value={est.id}>{formatEstablishmentName(est.name, lang)} ({getCategoryLabel(est.category, lang)})</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('මණ්ඩලයේ විශේෂ සටහන්', 'Board Remarks')}</label>
            <textarea
              disabled={isGuest}
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full p-2.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer">{bi('වසන්න', 'Close')}</button>
          {!isGuest && (
            <button
              type="button"
              onClick={() => onSaveDecision(req.id, status, status === 'Approved' ? unitId : '', remarks.trim())}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              {bi('තීරණය සුරකින්න', 'Save Decision')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// --- 4. In-Charge Recommendation Modal ---
interface IcModalProps {
  db: SystemDatabase;
  reqId: string | null;
  onClose: () => void;
  onSaveIc: (reqId: string, rec: 'Recommended' | 'Not Recommended', remarks: string) => void;
}

export const IcModal: React.FC<IcModalProps> = ({ db, reqId, onClose, onSaveIc }) => {
  const { bi } = useLanguage();
  const req = db.requests.find((r) => r.id === reqId);
  const m = req ? getMember(db, req.armyNo) : null;
  const [rec, setRec] = useState<'Recommended' | 'Not Recommended'>('Recommended');
  const [remarks, setRemarks] = useState('');

  useEffect(() => {
    if (req) {
      setRec(req.icRecommended === 'Not Recommended' ? 'Not Recommended' : 'Recommended');
      setRemarks(req.icRemarks || '');
    }
  }, [req]);

  if (!req || !m) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl max-w-lg w-full p-4 sm:p-6 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base">{bi('In-Charge නිර්දේශය ඇතුළත් කරන්න', 'Submit In-Charge Recommendation')}</h3>
          <button type="button" onClick={onClose} className="min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 text-slate-500 hover:text-slate-800 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <div className="text-xs font-semibold text-slate-700">
          {bi('අයදුම්කරු:', 'Applicant:')} {m.armyNo} - {getRankName(m.rank)} {m.name}
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('නිර්දේශය *', 'Recommendation *')}</label>
          <select value={rec} onChange={(e) => setRec(e.target.value as 'Recommended' | 'Not Recommended')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg">
            <option value="Recommended">{bi('නිර්දේශ කරමි (Recommended)', 'Recommended')}</option>
            <option value="Not Recommended">{bi('නිර්දේශ නොකරමි (Not Recommended)', 'Not Recommended')}</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('In-Charge සටහන', 'In-Charge Remarks')}</label>
          <textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
        </div>
        <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer">{bi('අවලංගු කරන්න', 'Cancel')}</button>
          <button type="button" onClick={() => onSaveIc(req.id, rec, remarks.trim())} className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">{bi('සුරකින්න', 'Save')}</button>
        </div>
      </div>
    </div>
  );
};

// --- 5. Admin Password Modal ---
interface AdminPassModalProps {
  open: boolean;
  onClose: () => void;
  onChangePass: (cur: string, next: string, conf: string) => boolean;
}

export const AdminPassModal: React.FC<AdminPassModalProps> = ({ open, onClose, onChangePass }) => {
  const { bi } = useLanguage();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [conf, setConf] = useState('');

  if (!open) return null;

  const submit = () => {
    if (onChangePass(cur, next, conf)) {
      setCur('');
      setNext('');
      setConf('');
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl max-w-md w-full p-4 sm:p-6 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base">🔑 {bi('Admin මුරපදය වෙනස් කිරීම', 'Change Admin Password')}</h3>
          <button type="button" onClick={onClose} className="min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 text-slate-500 hover:text-slate-800 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('වත්මන් මුරපදය *', 'Current Password *')}</label>
            <input type="password" value={cur} onChange={(e) => setCur(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('නව මුරපදය *', 'New Password *')}</label>
            <input type="password" value={next} onChange={(e) => setNext(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('නව මුරපදය තහවුරු කරන්න *', 'Confirm New Password *')}</label>
            <input type="password" value={conf} onChange={(e) => setConf(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer">{bi('අවලංගු කරන්න', 'Cancel')}</button>
          <button type="button" onClick={submit} className="min-h-[44px] px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer">{bi('මුරපදය සුරකින්න', 'Save Password')}</button>
        </div>
      </div>
    </div>
  );
};

// --- 6. Edit Member Modal ---
interface EditMemberModalProps {
  db: SystemDatabase;
  armyNo: string | null;
  onClose: () => void;
  onSaveMember: (updated: Member) => void;
}

export const EditMemberModal: React.FC<EditMemberModalProps> = ({
  db,
  armyNo,
  onClose,
  onSaveMember,
}) => {
  const { lang, bi } = useLanguage();
  const { notify } = useFeedback();
  const m = armyNo ? getMember(db, armyNo) : null;
  const [form, setForm] = useState<Member | null>(null);
  const [newPass, setNewPass] = useState('');

  useEffect(() => {
    if (m) {
      setForm({
        ...m,
        children: getMemberChildren(m),
      });
      setNewPass('');
    } else {
      setForm(null);
    }
  }, [m]);

  if (!form) return null;

  const handleSave = () => {
    if (!form.name.trim()) {
      notify(bi('කරුණාකර සාමාජිකයාගේ නම ඇතුළත් කරන්න.', 'Please enter the member name.'), 'error');
      return;
    }
    if (newPass && newPass.length < 3) {
      notify(bi('නව මුරපදය අවම වශයෙන් අකුරු/ඉලක්කම් 3කින් සමන්විත විය යුතුය.', 'New password must be at least 3 characters long.'), 'error');
      return;
    }

    const cleanChildren: ChildEntry[] =
      form.gender === 'Female'
        ? (form.children || []).filter((c) => c.name.trim() || c.dob)
        : [];
    const updated: Member = {
      ...form,
      name: form.name.trim(),
      children: cleanChildren,
      childDob: form.gender === 'Female' ? cleanChildren.find((c) => c.dob)?.dob || '' : '',
      maternityLeaveStart: form.gender === 'Female' ? form.maternityLeaveStart : '',
      maternityLeaveEnd: form.gender === 'Female' ? form.maternityLeaveEnd : '',
      password: newPass || form.password,
    };
    updated.hasChildUnder3 = checkChildUnder3(updated);

    onSaveMember(updated);
    onClose();
    notify(
      lang === 'si'
        ? `${updated.armyNo} (${updated.name}) ගේ තොරතුරු සාර්ථකව යාවත්කාලීන කරන ලදී!`
        : `${updated.armyNo} (${updated.name}) updated successfully!`,
      'success'
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl max-w-3xl w-full p-4 sm:p-6 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base">✏️ {bi('සාමාජික තොරතුරු සංස්කරණය', 'Edit Member Details')} ({form.armyNo})</h3>
          <button type="button" onClick={onClose} className="min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 text-slate-500 hover:text-slate-800 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Service No</label>
            <input type="text" disabled value={form.armyNo} className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-slate-100" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('නිලය (Rank)', 'Rank')}</label>
            <select value={form.rank} onChange={(e) => setForm({ ...form, rank: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
              {RANK_LIST.map((r) => <option key={r.code} value={r.code}>{lang === 'si' ? r.label : getRankName(r.code)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('නම *', 'Name *')}</label>
            <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Trade</label>
            <select value={form.trade} onChange={(e) => setForm({ ...form, trade: e.target.value as TradeType })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
              <option value="Pharmacist">Pharmacist</option>
              <option value="Dispenser">Dispenser</option>
              <option value="Student">{bi('Student (ශිෂ්‍ය / පාඨමාලා)', 'Student')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('ස්ත්‍රී/පුරුෂ භාවය', 'Gender')}</label>
            <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as GenderType })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
              <option value="Male">{bi('පුරුෂ (Male)', 'Male')}</option>
              <option value="Female">{bi('ස්ත්‍රී (Female)', 'Female')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('දුරකථන අංකය', 'Phone Number')}</label>
            <input type="tel" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('වත්මන් ස්ථානය', 'Current Station')}</label>
            <select
              value={form.unitId}
              onChange={(e) => {
                const nextUnitId = e.target.value;
                const selectedEst = db.establishments.find((est) => est.id === nextUnitId);
                setForm({
                  ...form,
                  unitId: nextUnitId,
                  trade: isCourseEstablishment(selectedEst) ? 'Student' : form.trade,
                });
              }}
              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            >
              {db.establishments.map((est) => <option key={est.id} value={est.id}>{formatEstablishmentName(est.name, lang)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('පැමිණි දිනය *', 'Posted Date *')}</label>
            <input type="date" value={form.postDate} onChange={(e) => setForm({ ...form, postDate: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('බැඳුණු දිනය', 'Enlistment Date')}</label>
            <input type="date" value={form.enlistDate || ''} onChange={(e) => setForm({ ...form, enlistDate: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('දිස්ත්‍රික්කය', 'District')}</label>
            <input type="text" value={form.district || ''} onChange={(e) => setForm({ ...form, district: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('ආසන්නතම නගරය', 'Nearest City')}</label>
            <input type="text" value={form.nearestCity || ''} onChange={(e) => setForm({ ...form, nearestCity: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('නිවසට ආසන්නතම ආයතනය', 'Nearest Station to Home')}</label>
            <select value={form.nearestUnitId || ''} onChange={(e) => setForm({ ...form, nearestUnitId: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
              {db.establishments.map((est) => <option key={est.id} value={est.id}>{formatEstablishmentName(est.name, lang)}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('ස්ථීර ලිපිනය', 'Permanent Address')}</label>
            <input type="text" value={form.permAddress || ''} onChange={(e) => setForm({ ...form, permAddress: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('තාවකාලික ලිපිනය', 'Temporary Address')}</label>
            <input type="text" value={form.tempAddress || ''} onChange={(e) => setForm({ ...form, tempAddress: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('විවාහක තත්ත්වය', 'Marital Status')}</label>
            <select value={form.maritalStatus || 'Single'} onChange={(e) => setForm({ ...form, maritalStatus: e.target.value as MaritalStatusType })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
              <option value="Married">{bi('විවාහක (Married)', 'Married')}</option>
              <option value="Single">{bi('අවිවාහක (Single)', 'Single')}</option>
            </select>
          </div>
          {form.maritalStatus === 'Married' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('සහකරුගේ රැකියාව', 'Spouse Occupation')}</label>
                <input type="text" value={form.spouseOccupation || ''} onChange={(e) => setForm({ ...form, spouseOccupation: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('සහකරු පද්ධතියේ සාමාජිකයෙක්ද?', 'Is Spouse in System?')}</label>
                <select value={form.isSpouseInSystem ? 'Yes' : 'No'} onChange={(e) => setForm({ ...form, isSpouseInSystem: e.target.value === 'Yes' })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
                  <option value="No">{bi('නැත', 'No')}</option>
                  <option value="Yes">{bi('ඔව්', 'Yes')}</option>
                </select>
              </div>
            </>
          )}
        </div>

        {form.maritalStatus === 'Married' && form.isSpouseInSystem && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('සහකරුගේ Service No', 'Spouse Service No')}</label>
              <input type="text" value={form.spouseArmyNo || ''} onChange={(e) => setForm({ ...form, spouseArmyNo: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
            </div>
            {form.gender === 'Male' && (
              <label className="flex items-center gap-2 text-xs p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer">
                <input type="checkbox" checked={!!form.husbandCoversWife} onChange={(e) => setForm({ ...form, husbandCoversWife: e.target.checked })} />
                <span>{bi('බිරිඳ වෙනුවෙන් දුෂ්කර සේවය ආවරණය කරයි', 'Covers difficult service on behalf of spouse')}</span>
              </label>
            )}
          </div>
        )}

        {form.gender === 'Female' && (
          <div className="p-3.5 rounded-lg bg-pink-50 border border-pink-200 space-y-2.5">
            <div className="text-xs font-bold text-pink-900">🤱 {bi('ප්‍රසූත නිවාඩු සහ දරුවන්ගේ විස්තර', 'Maternity Leave & Children Details')}</div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">{bi('ප්‍රසූත නිවාඩු ආරම්භය', 'Maternity Leave Start')}</label>
                <input type="date" value={form.maternityLeaveStart || ''} onChange={(e) => setForm({ ...form, maternityLeaveStart: e.target.value })} className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded bg-white" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">{bi('ප්‍රසූත නිවාඩු අවසානය', 'Maternity Leave End')}</label>
                <input type="date" value={form.maternityLeaveEnd || ''} onChange={(e) => setForm({ ...form, maternityLeaveEnd: e.target.value })} className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded bg-white" />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">👶 {bi('දරුවන්', 'Children')}</span>
              <button
                type="button"
                onClick={() => setForm({ ...form, children: [...(form.children || []), { name: `${bi('දරුවා', 'Child')} ${(form.children || []).length + 1}`, dob: '' }] })}
                className="px-2.5 py-1 rounded bg-cyan-700 text-white text-[11px] font-semibold cursor-pointer"
              >
                + {bi('දරුවෙකු එක් කරන්න', 'Add Child')}
              </button>
            </div>
            {(form.children || []).map((c, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  value={c.name}
                  onChange={(e) => setForm({ ...form, children: (form.children || []).map((it, i) => i === idx ? { ...it, name: e.target.value } : it) })}
                  className="col-span-6 px-2.5 py-1 text-xs border border-slate-300 rounded bg-white"
                />
                <input
                  type="date"
                  value={c.dob}
                  onChange={(e) => setForm({ ...form, children: (form.children || []).map((it, i) => i === idx ? { ...it, dob: e.target.value } : it) })}
                  className="col-span-4 px-2.5 py-1 text-xs border border-slate-300 rounded bg-white"
                />
                <button
                  type="button"
                  onClick={() => setForm({ ...form, children: (form.children || []).filter((_, i) => i !== idx) })}
                  className="col-span-2 rounded bg-rose-600 text-white text-xs cursor-pointer"
                >
                  ✖
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 items-center">
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" checked={form.verified} onChange={(e) => setForm({ ...form, verified: e.target.checked })} />
            <span>✅ {bi('තහවුරු කළ සාමාජිකයෙකි (Verified)', 'Verified Member')}</span>
          </label>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">{bi('නව මුරපදය (වෙනස් කිරීමට පමණක්)', 'New Password (only to change)')}</label>
            <input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder={bi('හිස්ව තබන්න', 'Leave blank')} className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white" />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer">{bi('අවලංගු කරන්න', 'Cancel')}</button>
          <button type="button" onClick={handleSave} className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">{bi('වෙනස්කම් සුරකින්න', 'Save Changes')}</button>
        </div>
      </div>
    </div>
  );
};

// --- 7. Edit Establishment Modal ---
interface EditEstModalProps {
  db: SystemDatabase;
  estId: string | null;
  onClose: () => void;
  onSaveEst: (updated: Establishment) => void;
}

export const EditEstModal: React.FC<EditEstModalProps> = ({
  db,
  estId,
  onClose,
  onSaveEst,
}) => {
  const { bi } = useLanguage();
  const { notify } = useFeedback();
  const est = db.establishments.find((e) => e.id === estId);
  const [form, setForm] = useState<Establishment | null>(null);

  useEffect(() => {
    setForm(est ? { ...est } : null);
  }, [est]);

  if (!form) return null;

  const handleSave = () => {
    if (!form.name.trim()) {
      notify(bi('කරුණාකර ආයතනයේ නම ඇතුළත් කරන්න.', 'Please enter the establishment name.'), 'error');
      return;
    }
    onSaveEst({ ...form, name: form.name.trim() });
    onClose();
    notify(bi('ආයතනයේ තොරතුරු සාර්ථකව යාවත්කාලීන කරන ලදී!', 'Establishment details updated successfully!'), 'success');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl max-w-lg w-full p-4 sm:p-6 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base">✏️ {bi('ආයතන තොරතුරු සංස්කරණය', 'Edit Establishment Details')}</h3>
          <button type="button" onClick={onClose} className="min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 text-slate-500 hover:text-slate-800 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('ආයතනයේ නම *', 'Establishment Name *')}</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => {
                const nextName = e.target.value;
                const inferred = inferEstablishmentCategory(nextName);
                setForm({
                  ...form,
                  name: nextName,
                  category: inferred || form.category,
                });
              }}
              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
            <p className="text-[10px] text-slate-500 mt-1">{bi('ආකෘතිය: සිංහල නම (English Name)', 'Format: Sinhala Name (English Name)')}</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('කාණ්ඩය *', 'Category *')}</label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as StationCategory })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
              <option value="Normal">{bi('සාමාන්‍ය (වසර 3)', 'Normal (3 Years)')}</option>
              <option value="Difficult">{bi('දුෂ්කර (මාස 6)', 'Difficult (6 Months)')}</option>
              <option value="Course">{bi('පාඨමාලා (Course)', 'Course')}</option>
              <option value="Overseas">{bi('විදේශ සේවා (Overseas)', 'Overseas')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('පිහිටි නගරය', 'Location / City')}</label>
            <input type="text" value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('විශේෂ සටහන්', 'Remarks')}</label>
            <input type="text" value={form.remarks || ''} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('අනුමත Pharmacists', 'Approved Pharmacists')}</label>
            <input type="number" min={0} value={form.cadreP} onChange={(e) => setForm({ ...form, cadreP: parseInt(e.target.value, 10) || 0 })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('අනුමත Dispensers', 'Approved Dispensers')}</label>
            <input type="number" min={0} value={form.cadreD} onChange={(e) => setForm({ ...form, cadreD: parseInt(e.target.value, 10) || 0 })} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-[44px] px-4 py-2 rounded-lg bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer">{bi('අවලංගු කරන්න', 'Cancel')}</button>
          <button type="button" onClick={handleSave} className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">{bi('වෙනස්කම් සුරකින්න', 'Save Changes')}</button>
        </div>
      </div>
    </div>
  );
};
