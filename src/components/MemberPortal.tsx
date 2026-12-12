import React, { useEffect, useState } from 'react';
import { CheckSquare, Send, User } from 'lucide-react';
import {
  ChildEntry,
  MaritalStatusType,
  Member,
  SystemDatabase,
  TransferRequest,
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
  isDueForTransfer,
  isOnMaternityLeave,
  isUserInCharge,
  sortMembersByRank,
} from '../utils/calculations';
import { useLanguage } from '../utils/i18n';
import { exportPortableHtmlFile, isPortableMode } from '../utils/portableHtml';
import { useFeedback } from '../utils/uiFeedback';
import { MemberServiceChart } from './MemberServiceChart';

interface MemberPortalProps {
  db: SystemDatabase;
  armyNo: string;
  onUpdateMember: (updated: Member) => void;
  onSubmitRequest: (req: TransferRequest) => void;
  onOpenHistory: (armyNo: string) => void;
  onOpenIcModal: (reqId: string) => void;
}

export const MemberPortal: React.FC<MemberPortalProps> = ({
  db,
  armyNo,
  onUpdateMember,
  onSubmitRequest,
  onOpenHistory,
  onOpenIcModal,
}) => {
  const { lang, bi } = useLanguage();
  const { notify, confirmAction } = useFeedback();
  const m = getMember(db, armyNo);
  const [activeTab, setActiveTab] = useState<'profile' | 'apply' | 'ic'>('profile');

  // Profile edit state
  const [phone, setPhone] = useState('');
  const [permAddress, setPermAddress] = useState('');
  const [tempAddress, setTempAddress] = useState('');
  const [district, setDistrict] = useState('');
  const [nearestCity, setNearestCity] = useState('');
  const [nearestUnitId, setNearestUnitId] = useState('');
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatusType>('Single');
  const [spouseOccupation, setSpouseOccupation] = useState('');
  const [isSpouseInSystem, setIsSpouseInSystem] = useState(false);
  const [spouseArmyNo, setSpouseArmyNo] = useState('');
  const [husbandCoversWife, setHusbandCoversWife] = useState(false);
  const [matStart, setMatStart] = useState('');
  const [matEnd, setMatEnd] = useState('');
  const [children, setChildren] = useState<ChildEntry[]>([]);

  // Password change state
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confPass, setConfPass] = useState('');

  // Transfer application state
  const [pref1, setPref1] = useState('');
  const [pref2, setPref2] = useState('');
  const [pref3, setPref3] = useState('');
  const [reason, setReason] = useState('සේවා කාලය සම්පූර්ණ වීම (Tenure Completed)');
  const [remarks, setRemarks] = useState('');

  useEffect(() => {
    if (!m) return;
    setPhone(m.phone || '');
    setPermAddress(m.permAddress || '');
    setTempAddress(m.tempAddress || '');
    setDistrict(m.district || '');
    setNearestCity(m.nearestCity || '');
    setNearestUnitId(m.nearestUnitId || db.establishments[0]?.id || '');
    setMaritalStatus(m.maritalStatus || 'Single');
    setSpouseOccupation(m.spouseOccupation || '');
    setIsSpouseInSystem(!!m.isSpouseInSystem);
    setSpouseArmyNo(m.spouseArmyNo || '');
    setHusbandCoversWife(!!m.husbandCoversWife);
    setMatStart(m.maternityLeaveStart || '');
    setMatEnd(m.maternityLeaveEnd || '');
    setChildren(getMemberChildren(m));

    const otherEsts = db.establishments.filter((e) => e.id !== m.unitId);
    setPref1(otherEsts[0]?.id || db.establishments[0]?.id || '');
    setPref2(db.establishments[1]?.id || db.establishments[0]?.id || '');
    setPref3(db.establishments[2]?.id || db.establishments[0]?.id || '');
  }, [m, db.establishments]);

  if (!m) return null;

  const est = getEstablishment(db, m.unitId, lang);
  const dur = calcDuration(m.postDate, null, lang);
  const isDue = isDueForTransfer(db, m);
  const isIc = isUserInCharge(db, m.armyNo);
  const srv = calcFullServiceRecord(db, m, lang);
  const couple = checkCoupleProximity(db, m, lang);
  const rInfo = calcRetirementInfo(m);
  const isMotherUnder3 = checkChildUnder3(m);
  const myReq = db.requests.find((r) => r.armyNo === m.armyNo);

  const handleSaveProfile = () => {
    const cleanChildren = m.gender === 'Female' ? children.filter((c) => c.name.trim() || c.dob) : [];
    const updated: Member = {
      ...m,
      phone: phone.trim(),
      permAddress: permAddress.trim(),
      tempAddress: tempAddress.trim(),
      district: district.trim(),
      nearestCity: nearestCity.trim(),
      nearestUnitId,
      maritalStatus,
      spouseOccupation: maritalStatus === 'Married' ? spouseOccupation.trim() : '',
      isSpouseInSystem: maritalStatus === 'Married' && isSpouseInSystem,
      spouseArmyNo: maritalStatus === 'Married' && isSpouseInSystem ? spouseArmyNo.trim() : '',
      husbandCoversWife: m.gender === 'Male' ? husbandCoversWife : m.husbandCoversWife,
      children: m.gender === 'Female' ? cleanChildren : m.children,
      childDob: m.gender === 'Female' ? cleanChildren.find((c) => c.dob)?.dob || '' : m.childDob,
      maternityLeaveStart: m.gender === 'Female' ? matStart : m.maternityLeaveStart,
      maternityLeaveEnd: m.gender === 'Female' ? matEnd : m.maternityLeaveEnd,
    };
    updated.hasChildUnder3 = checkChildUnder3(updated);
    onUpdateMember(updated);
    notify(bi('ඔබගේ තොරතුරු සාර්ථකව යාවත්කාලීන කරන ලදී!', 'Your profile has been updated successfully!'), 'success');
  };

  const handleChangePassword = () => {
    if (curPass !== (m.password || '123')) {
      notify(bi('වත්මන් මුරපදය වැරදිය.', 'Current password is incorrect.'), 'error');
      return;
    }
    if (!newPass || newPass.length < 3) {
      notify(bi('නව මුරපදය අවම අකුරු 3ක් විය යුතුය.', 'New password must be at least 3 characters.'), 'error');
      return;
    }
    if (newPass !== confPass) {
      notify(bi('මුරපද දෙක නොගැලපේ.', 'Passwords do not match.'), 'error');
      return;
    }
    onUpdateMember({ ...m, password: newPass });
    setCurPass('');
    setNewPass('');
    setConfPass('');
    notify(bi('ඔබගේ මුරපදය සාර්ථකව යාවත්කාලීන කරන ලදී!', 'Password updated successfully!'), 'success');
  };

  const handleApply = async () => {
    if (pref1 === pref2 || pref1 === pref3 || pref2 === pref3) {
      const ok = await confirmAction(
        bi('මනාපයන් කිහිපයකට එකම ආයතනය තෝරා ඇත. ඉදිරියට යන්නද?', 'The same station is selected for multiple preferences. Continue?')
      );
      if (!ok) return;
    }
    const req: TransferRequest = myReq
      ? {
          ...myReq,
          pref1,
          pref2,
          pref3,
          reason,
          remarks: remarks.trim(),
          submittedDate: new Date().toISOString().slice(0, 10),
        }
      : {
          id: 'req_' + Date.now(),
          armyNo: m.armyNo,
          pref1,
          pref2,
          pref3,
          reason,
          remarks: remarks.trim(),
          submittedDate: new Date().toISOString().slice(0, 10),
          icRecommended: 'Pending',
          icRemarks: '',
          boardStatus: 'Pending',
          allocatedUnitId: '',
          boardRemarks: '',
        };
    onSubmitRequest(req);
    notify(bi('ස්ථාන මාරු ඉල්ලුම්පත සාර්ථකව යොමු කරන ලදී!', 'Transfer application submitted successfully!'), 'success');
  };

  const unitMembers = sortMembersByRank(db.members.filter((mem) => mem.unitId === m.unitId));
  const unitRequests = db.requests
    .filter((r) => unitMembers.some((u) => u.armyNo === r.armyNo))
    .sort((a, b) => {
      const ma = getMember(db, a.armyNo);
      const mb = getMember(db, b.armyNo);
      if (ma && mb) return compareMembersByRank(ma, mb);
      if (ma) return -1;
      if (mb) return 1;
      return 0;
    });

  return (
    <div className="space-y-5">
      {db.isPublished && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          {bi('📢 වාර්ෂික ස්ථාන මාරු අවසන් ලැයිස්තුව ප්‍රකාශයට පත් කර ඇත!', '📢 The Final Annual Transfer List has been published!')}
        </div>
      )}

      {/* Desktop Tabs */}
      <div className="hidden md:flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${activeTab === 'profile' ? 'bg-[#1b4332] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
        >
          {bi('👤 මගේ තොරතුරු (My Profile)', '👤 My Profile')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('apply')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${activeTab === 'apply' ? 'bg-[#1b4332] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
        >
          {bi('📝 ස්ථාන මාරු ඉල්ලුම් කිරීම', '📝 Apply for Transfer')}
        </button>
        {isIc && (
          <button
            type="button"
            onClick={() => setActiveTab('ic')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${activeTab === 'ic' ? 'bg-[#1b4332] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            {bi('✅ ඒකකයේ දත්ත තහවුරු කිරීම (In-Charge)', '✅ Unit Verification (In-Charge)')}
          </button>
        )}
      </div>

      {/* Mobile Compact Member Identity Strip */}
      <div className="md:hidden flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#1b4332] text-white text-xs">
        <div className="min-w-0">
          <div className="font-bold truncate">{m.armyNo} · {getRankName(m.rank)} {m.name}</div>
          <div className="text-[11px] text-emerald-200 truncate">{est.name}</div>
        </div>
        <span className="px-2 py-0.5 rounded bg-white/15 text-[11px] font-semibold shrink-0">{m.trade}</span>
      </div>

      {activeTab === 'profile' && (
        <div className="space-y-5">
          <div className={`p-3.5 rounded-lg border text-xs font-medium ${m.verified ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
            {m.verified
              ? bi('✅ තහවුරු කරන ලද ගිණුමකි: ඔබගේ සේවා තොරතුරු ඒකක In-Charge විසින් තහවුරු කර ඇත.', '✅ Verified Account: Your service record is verified by your Unit In-Charge.')
              : bi('⚠️ තහවුරු නොකළ තොරතුරු: ඔබගේ දත්ත ඒකක In-Charge ගේ තහවුරු කිරීමට යටත් වේ.', '⚠️ Unverified Account: Your profile is pending verification by your Unit In-Charge.')}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h4 className="font-bold text-slate-900">{bi('🎖️ සේවා සහ පෞද්ගලික විස්තර', '🎖️ Service & Personal Summary')}</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
              <div><span className="text-slate-500">Service No & Rank</span><div className="font-bold text-slate-900 mt-0.5">{m.armyNo} ({getRankName(m.rank)})</div></div>
              <div><span className="text-slate-500">{bi('නම', 'Name')}</span><div className="font-bold text-slate-900 mt-0.5">{m.name}</div></div>
              <div><span className="text-slate-500">Trade</span><div className="font-bold text-slate-900 mt-0.5">{m.trade}</div></div>
              <div><span className="text-slate-500">{bi('වත්මන් ස්ථානය', 'Current Station')}</span><div className="font-bold text-slate-900 mt-0.5">{est.name} ({getCategoryLabel(est.category, lang)})</div></div>
              <div><span className="text-slate-500">{bi('පැමිණි දිනය / කාලය', 'Posted Date / Tenure')}</span><div className="font-bold text-slate-900 mt-0.5">{m.postDate} · {dur.text}</div></div>
              <div><span className="text-slate-500">{bi('නියමිත විශ්‍රාම දිනය', 'Scheduled Retirement')}</span><div className="font-bold text-slate-900 mt-0.5">{rInfo.hasDate ? `${rInfo.retireDateStr} (${bi('පූර්ව නිවාඩු', 'Pre-Leave')}: ${rInfo.pensionLeaveStartStr})` : '-'}</div></div>
            </div>
            <div className="pt-2 text-xs font-semibold">
              {bi('මාරුවීමට සුදුසුකම:', 'Transfer Eligibility:')}{' '}
              {isDue ? (
                <span className="text-emerald-700">{bi('✅ සේවා කාලය සම්පූර්ණයි (Due for Transfer)', '✅ Tenure Completed (Due for Transfer)')}</span>
              ) : (
                <span className="text-slate-500">{bi('⏳ සේවා කාලය සම්පූර්ණ වී නැත', '⏳ Tenure Not Yet Completed')}</span>
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-slate-900 text-sm sm:text-base">{bi('📜 මගේ රාජකාරි ස්ථාන ඉතිහාසය සහ දුෂ්කර සේවා අදියර 2', '📜 My Station History & 2-Stage Difficult Compliance')}</h4>
              <button type="button" onClick={() => onOpenHistory(m.armyNo)} className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#1b4332] text-white text-xs font-semibold cursor-pointer">
                {bi('+ පෙර ස්ථානයක් ඇතුළත් කරන්න', '+ Add Past Station')}
              </button>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1 tabular-nums">
              <div>
                🏔️ <b>{bi('මුළු දුෂ්කර සේවය', 'Total Difficult Service')}:</b> {srv.diffText} ({srv.diffStationsCount} {bi('වතාවක්', 'postings')}) · 🏥 <b>{bi('සාමාන්‍ය', 'Normal')}:</b> {srv.normText} · ⏳ <b>{bi('මුළු', 'Total')}:</b> {srv.totalText}
              </div>
              <div>
                • <b>{bi('අදියර 1 (Staff)', 'Stage 1 (Staff)')}:</b> {srv.hasStaffDifficult ? bi('✅ සම්පූර්ණයි', '✅ Completed') : bi('⏳ ඉතිරි', '⏳ Pending')} |{' '}
                <b>{bi('අදියර 2 (In-Charge)', 'Stage 2 (In-Charge)')}:</b> {srv.hasInChargeDifficult ? bi('✅ සම්පූර්ණයි', '✅ Completed') : bi('⏳ ඉතිරි', '⏳ Pending')}
              </div>
            </div>

            <MemberServiceChart db={db} member={m} onOpenHistory={onOpenHistory} />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h4 className="font-bold text-slate-900">{bi('🏡 නේවාසික, විවාහක තොරතුරු සහ ආසන්නතම ආයතනය', '🏡 Residence, Marital Details & Nearest Station')}</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className="block text-xs font-semibold mb-1">{bi('ස්ථීර ලිපිනය *', 'Permanent Address *')}</label><input type="text" value={permAddress} onChange={(e) => setPermAddress(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
              <div><label className="block text-xs font-semibold mb-1">{bi('තාවකාලික ලිපිනය', 'Temporary Address')}</label><input type="text" value={tempAddress} onChange={(e) => setTempAddress(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
              <div><label className="block text-xs font-semibold mb-1">{bi('දුරකථන අංකය', 'Phone Number')}</label><input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
              <div><label className="block text-xs font-semibold mb-1">{bi('පදිංචි දිස්ත්‍රික්කය', 'Home District')}</label><input type="text" value={district} onChange={(e) => setDistrict(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
              <div><label className="block text-xs font-semibold mb-1">{bi('ආසන්නතම නගරය *', 'Nearest City *')}</label><input type="text" value={nearestCity} onChange={(e) => setNearestCity(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
              <div><label className="block text-xs font-semibold mb-1">{bi('නිවසට ආසන්නතම ආයතනය *', 'Nearest Establishment *')}</label><select value={nearestUnitId} onChange={(e) => setNearestUnitId(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">{db.establishments.map((e) => <option key={e.id} value={e.id}>{formatEstablishmentName(e.name, lang)}</option>)}</select></div>
              <div><label className="block text-xs font-semibold mb-1">{bi('විවාහක තත්ත්වය', 'Marital Status')}</label><select value={maritalStatus} onChange={(e) => setMaritalStatus(e.target.value as MaritalStatusType)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"><option value="Married">{bi('විවාහක', 'Married')}</option><option value="Single">{bi('අවිවාහක', 'Single')}</option></select></div>
              {maritalStatus === 'Married' && (
                <>
                  <div><label className="block text-xs font-semibold mb-1">{bi('සහකරුගේ රැකියාව', 'Spouse Occupation')}</label><input type="text" value={spouseOccupation} onChange={(e) => setSpouseOccupation(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
                  <div><label className="block text-xs font-semibold mb-1">{bi('සහකරු පද්ධතියේ සාමාජිකයෙක්ද?', 'Spouse in System?')}</label><select value={isSpouseInSystem ? 'Yes' : 'No'} onChange={(e) => setIsSpouseInSystem(e.target.value === 'Yes')} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg"><option value="No">{bi('නැත', 'No')}</option><option value="Yes">{bi('ඔව්', 'Yes')}</option></select></div>
                  {isSpouseInSystem && <div><label className="block text-xs font-semibold mb-1">{bi('සහකරුගේ Service No', 'Spouse Service No')}</label><input type="text" value={spouseArmyNo} onChange={(e) => setSpouseArmyNo(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>}
                </>
              )}
            </div>

            {m.gender === 'Male' && maritalStatus === 'Married' && isSpouseInSystem && (
              <label className="flex items-center gap-2 text-xs p-3 rounded-lg bg-emerald-50 border border-emerald-200 cursor-pointer">
                <input type="checkbox" checked={husbandCoversWife} onChange={(e) => setHusbandCoversWife(e.target.checked)} />
                <span><b>{bi('බිරිඳ වෙනුවෙන් දුෂ්කර සේවය මා විසින් ආවරණය කරමි', 'I cover the Difficult Station requirement for my wife')}</b></span>
              </label>
            )}

            {srv.coveredBySpouse && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
                {bi(
                  `🛡️ ඔබගේ ස්වාමිපුරුෂයා (${m.spouseArmyNo}) විසින් දුෂ්කර සේවය ආවරණය කර ඇති බැවින් ඔබ දුෂ්කර සේවා මාරුවලින් නිදහස් කර ඇත.`,
                  `🛡️ Your husband (${m.spouseArmyNo}) covers your difficult-station obligation under the spouse policy.`
                )}
              </div>
            )}
            {couple.isCouple && couple.spouse && !srv.coveredBySpouse && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                {bi(
                  `👫 යුවල ප්‍රතිපත්තිය: ඔබගේ සහකරු (${couple.spouse.armyNo} - ${couple.spouse.name}) පද්ධතියේ සාමාජිකයෙකි.`,
                  `👫 Couple Policy: Your spouse (${couple.spouse.armyNo} - ${couple.spouse.name}) is also registered in the system.`
                )}
              </div>
            )}

            {m.gender === 'Female' && (
              <div className="p-3.5 rounded-lg bg-pink-50 border border-pink-200 space-y-2.5">
                <div className="text-xs font-bold text-pink-900">{bi('🤱 ප්‍රසූත නිවාඩු සහ දරුවන්ගේ විස්තර', '🤱 Maternity Leave & Children Details')}</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div><label className="block text-[11px] font-semibold mb-1">{bi('ප්‍රසූත නිවාඩු ආරම්භය', 'Maternity Start')}</label><input type="date" value={matStart} onChange={(e) => setMatStart(e.target.value)} className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded bg-white" /></div>
                  <div><label className="block text-[11px] font-semibold mb-1">{bi('ප්‍රසූත නිවාඩු අවසානය', 'Maternity End')}</label><input type="date" value={matEnd} onChange={(e) => setMatEnd(e.target.value)} className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded bg-white" /></div>
                </div>
                <button type="button" onClick={() => setChildren((p) => [...p, { name: `${bi('දරුවා', 'Child')} ${p.length + 1}`, dob: '' }])} className="px-2.5 py-1 rounded bg-cyan-700 text-white text-xs font-semibold cursor-pointer">
                  {bi('+ දරුවෙකු එක් කරන්න', '+ Add Child')}
                </button>
                {children.map((c, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input type="text" value={c.name} onChange={(e) => setChildren((p) => p.map((it, i) => i === idx ? { ...it, name: e.target.value } : it))} className="col-span-6 px-2 py-1 text-xs border border-slate-300 rounded bg-white" />
                    <input type="date" value={c.dob} onChange={(e) => setChildren((p) => p.map((it, i) => i === idx ? { ...it, dob: e.target.value } : it))} className="col-span-4 px-2 py-1 text-xs border border-slate-300 rounded bg-white" />
                    <button type="button" onClick={() => setChildren((p) => p.filter((_, i) => i !== idx))} className="col-span-2 rounded bg-rose-600 text-white text-xs cursor-pointer">✖</button>
                  </div>
                ))}
                {isOnMaternityLeave(m) && (
                  <div className="text-xs text-emerald-800 font-semibold">
                    {bi(`🤱 සක්‍රීය ප්‍රසූත නිවාඩු: ${m.maternityLeaveStart} සිට ${m.maternityLeaveEnd || 'දැනට'}`, `🤱 Active Maternity Leave: ${m.maternityLeaveStart} to ${m.maternityLeaveEnd || 'Ongoing'}`)}
                  </div>
                )}
                {isMotherUnder3 && (
                  <div className="text-xs text-pink-900 font-semibold">
                    {bi('👶 වයස අවුරුදු 3ට අඩු දරුවකු සිටින මවක් බැවින් දුෂ්කර සේවා මාරුවීම්වලින් නිදහස් වේ.', '👶 Exempt from difficult-station transfers (child under 3 years old).')}
                  </div>
                )}
              </div>
            )}

            <button type="button" onClick={handleSaveProfile} className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
              {bi('💾 මගේ තොරතුරු යාවත්කාලීන කරන්න', '💾 Save Profile Changes')}
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <h4 className="font-bold text-slate-900">{bi('🔑 මුරපදය වෙනස් කිරීම', '🔑 Change Password')}</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><label className="block text-xs font-semibold mb-1">{bi('වත්මන් මුරපදය', 'Current Password')}</label><input type="password" value={curPass} onChange={(e) => setCurPass(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
              <div><label className="block text-xs font-semibold mb-1">{bi('නව මුරපදය', 'New Password')}</label><input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
              <div><label className="block text-xs font-semibold mb-1">{bi('තහවුරු කරන්න', 'Confirm Password')}</label><input type="password" value={confPass} onChange={(e) => setConfPass(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg" /></div>
            </div>
            <button type="button" onClick={handleChangePassword} className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer">
              {bi('🔒 මුරපදය යාවත්කාලීන කරන්න', '🔒 Update Password')}
            </button>
          </div>

          {db.isPublished && myReq && (
            <div className="bg-emerald-50 rounded-xl border border-emerald-200 p-5 space-y-1 text-xs">
              <h4 className="font-bold text-emerald-900 text-sm">{bi('🎉 වාර්ෂික ස්ථාන මාරු මණ්ඩලයේ තීරණය', '🎉 Annual Transfer Board Decision')}</h4>
              <div>{bi('තත්ත්වය', 'Status')}: <b>{myReq.boardStatus}</b></div>
              {myReq.boardStatus === 'Approved' && <div>{bi('නව ආයතනය', 'Allocated Station')}: <b>{getEstablishment(db, myReq.allocatedUnitId, lang).name}</b></div>}
              <div>{bi('සටහන', 'Remarks')}: <i>{myReq.boardRemarks || '-'}</i></div>
            </div>
          )}

          {isPortableMode() && (
            <div className="bg-indigo-50 rounded-xl border border-indigo-200 p-4 sm:p-5 space-y-2.5 text-xs">
              <h4 className="font-bold text-indigo-950 text-sm">📦 {bi('යාවත්කාලීන කළ Portable HTML ගොනුවක් සුරැකීම', 'Save Updated Portable HTML File')}</h4>
              <p className="text-indigo-900 leading-relaxed">
                {bi(
                  'ඔබගේ තොරතුරු හෝ සේවා ඉතිහාසය යාවත්කාලීන කිරීමෙන් පසු, නවතම දත්ත සහිත අලුත් Portable HTML ගොනුවක් ලෙස බාගත කර ගත හැක.',
                  'After updating your profile or service history, save a fresh Portable HTML copy containing all updated data and passwords.'
                )}
              </p>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await exportPortableHtmlFile(db);
                    notify(
                      lang === 'si'
                        ? `නව Portable HTML ගොනුව (${res.filename}) සුරකින ලදී!`
                        : `Saved fresh Portable HTML file (${res.filename})!`,
                      'success'
                    );
                  } catch {
                    notify(bi('HTML ගොනුව සුරැකීමේ දෝෂයකි.', 'Failed to save Portable HTML file.'), 'error');
                  }
                }}
                className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold cursor-pointer"
              >
                💾 {bi('නව Portable HTML ගොනුවක් ලෙස සුරකින්න', 'Save New Portable HTML Copy')}
              </button>
            </div>
          )}
        </div>
      )}

      {activeTab === 'apply' && (
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h4 className="font-bold text-slate-900">{bi('📝 වාර්ෂික ස්ථාන මාරු ඉල්ලුම්පත්‍රය', '📝 Annual Transfer Application')}</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{bi('1 වන මනාපය *', '1st Preference *')}</label>
                <select value={pref1} onChange={(e) => setPref1(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
                  {db.establishments.filter((e) => e.id !== m.unitId).map((e) => (
                    <option key={e.id} value={e.id}>{formatEstablishmentName(e.name, lang)} {e.id === m.nearestUnitId ? '⭐' : ''}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{bi('2 වන මනාපය *', '2nd Preference *')}</label>
                <select value={pref2} onChange={(e) => setPref2(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
                  {db.establishments.map((e) => <option key={e.id} value={e.id}>{formatEstablishmentName(e.name, lang)} {e.id === m.nearestUnitId ? '⭐' : ''}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{bi('3 වන මනාපය *', '3rd Preference *')}</label>
                <select value={pref3} onChange={(e) => setPref3(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
                  {db.establishments.map((e) => <option key={e.id} value={e.id}>{formatEstablishmentName(e.name, lang)} {e.id === m.nearestUnitId ? '⭐' : ''}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{bi('ඉල්ලුම් කිරීමට ප්‍රධාන හේතුව *', 'Primary Reason *')}</label>
              <select value={reason} onChange={(e) => setReason(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg">
                <option value="සේවා කාලය සම්පූර්ණ වීම (Tenure Completed)">{bi('සේවා කාලය සම්පූර්ණ වීම (සාමාන්‍ය වසර 3 / දුෂ්කර මාස 6)', 'Tenure Completed (Normal 3 yrs / Difficult 6 mos)')}</option>
                <option value="පදිංචි නිවසට ආසන්න වීම (Closer to Home / Residence)">{bi('පදිංචි නිවසට ආසන්න වීම', 'Closer to Home / Residence')}</option>
                <option value="දෙදෙනාම පද්ධතියේ සාමාජිකයින් වන යුවලක් වීම (Pharma/Disp Couple)">{bi('යුවල ප්‍රතිපත්තිය', 'Couple Policy (Both in System)')}</option>
                <option value="වයස අවුරුදු 3ට අඩු බිළිඳකු සිටීම (Child < 3 yrs)">{bi('වයස අවුරුදු 3ට අඩු දරුවෙකු සිටීම', 'Child Under 3 Years')}</option>
                <option value="වෛද්‍ය හේතු (Medical Grounds)">{bi('වෛද්‍ය හේතු', 'Medical Grounds')}</option>
                <option value="වෙනත් විශේෂ හේතු (Other Grounds)">{bi('වෙනත් විශේෂ හේතු', 'Other Special Grounds')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{bi('විශේෂ සටහන්', 'Remarks')}</label>
              <textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
            </div>
            <button type="button" onClick={() => void handleApply()} className="w-full sm:w-auto min-h-[46px] px-4 py-2.5 rounded-lg bg-[#1b4332] text-white text-xs font-semibold cursor-pointer">
              {myReq
                ? bi('🔄 ඉල්ලුම්පත යාවත්කාලීන කරන්න', '🔄 Update Application')
                : bi('📤 ස්ථාන මාරු ඉල්ලුම්පත යොමු කරන්න', '📤 Submit Transfer Request')}
            </button>
          </div>

          {myReq && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 text-xs space-y-1.5">
              <h4 className="font-bold text-slate-900 text-sm">{bi('📄 මා විසින් ඉදිරිපත් කළ ඉල්ලුම්පත්‍රයේ තත්ත්වය', '📄 My Submitted Application Status')}</h4>
              <div><b>{bi('දිනය:', 'Submitted Date:')}</b> {myReq.submittedDate}</div>
              <div><b>{bi('මනාපයන්:', 'Preferences:')}</b> 1. {getEstablishment(db, myReq.pref1, lang).name} · 2. {getEstablishment(db, myReq.pref2, lang).name} · 3. {getEstablishment(db, myReq.pref3, lang).name}</div>
              <div><b>In-Charge:</b> {myReq.icRecommended} {myReq.icRemarks ? `(${myReq.icRemarks})` : ''}</div>
              <div><b>{bi('මණ්ඩල තත්ත්වය:', 'Board Status:')}</b> {db.isPublished ? myReq.boardStatus : bi('සමාලෝචනය වෙමින් පවතී', 'Under Review')}</div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'ic' && isIc && (
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
            <h4 className="font-bold text-slate-900 mb-3">{bi('👥 වත්මන් ඒකකයේ සාමාජික නාමලේඛනය', '👥 Current Unit Personnel Roster')}</h4>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-2.5">
              {unitMembers.map((mem) => (
                <div key={mem.armyNo} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">{getRankName(mem.rank)} {mem.name}</div>
                      <div className="text-slate-600 tabular-nums">{mem.armyNo} · {mem.trade}</div>
                    </div>
                    <span className={`font-semibold ${mem.verified ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {mem.verified ? bi('✅ තහවුරුයි', '✅ Verified') : bi('⏳ අපේක්ෂිතයි', '⏳ Pending')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {bi('පැමිණි දිනය:', 'Posted Date:')} {mem.postDate || '-'}
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateMember({ ...mem, verified: !mem.verified })}
                    className={`w-full min-h-[44px] px-3 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer ${mem.verified ? 'bg-slate-600' : 'bg-emerald-700'}`}
                  >
                    {mem.verified ? bi('තහවුරු කිරීම අවලංගු කරන්න', 'Revoke Verification') : bi('සාමාජිකයා තහවුරු කරන්න', 'Verify Member')}
                  </button>
                </div>
              ))}
            </div>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-slate-200">
                <thead>
                  <tr className="bg-[#1b4332] text-white">
                    <th className="p-2 text-left border border-slate-200">Service No</th>
                    <th className="p-2 text-left border border-slate-200">{bi('නම', 'Name')}</th>
                    <th className="p-2 text-left border border-slate-200">Trade</th>
                    <th className="p-2 text-left border border-slate-200">{bi('පැමිණි දිනය', 'Posted Date')}</th>
                    <th className="p-2 text-left border border-slate-200">{bi('තහවුරු කිරීම', 'Verification')}</th>
                    <th className="p-2 text-left border border-slate-200">{bi('ක්‍රියාමාර්ග', 'Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {unitMembers.map((mem) => (
                    <tr key={mem.armyNo}>
                      <td className="p-2 border border-slate-200"><b>{mem.armyNo}</b> ({getRankName(mem.rank)})</td>
                      <td className="p-2 border border-slate-200">{mem.name}</td>
                      <td className="p-2 border border-slate-200">{mem.trade}</td>
                      <td className="p-2 border border-slate-200">{mem.postDate}</td>
                      <td className="p-2 border border-slate-200">{mem.verified ? bi('✅ තහවුරුයි', '✅ Verified') : bi('⏳ අපේක්ෂිතයි', '⏳ Pending')}</td>
                      <td className="p-2 border border-slate-200">
                        <button
                          type="button"
                          onClick={() => onUpdateMember({ ...mem, verified: !mem.verified })}
                          className={`px-2.5 py-1 rounded text-white text-[11px] cursor-pointer ${mem.verified ? 'bg-slate-600' : 'bg-emerald-700'}`}
                        >
                          {mem.verified ? bi('අවලංගු කරන්න', 'Revoke') : bi('තහවුරු කරන්න', 'Verify')}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
            <h4 className="font-bold text-slate-900 mb-3">{bi('📝 ඒකක සාමාජිකයින්ගේ ස්ථාන මාරු ඉල්ලුම්පත්', '📝 Unit Transfer Requests')}</h4>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-2.5">
              {unitRequests.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">{bi('ඉල්ලුම්පත් නොමැත.', 'No transfer requests found.')}</div>
              ) : (
                unitRequests.map((req) => {
                  const appMem = getMember(db, req.armyNo);
                  if (!appMem) return null;
                  return (
                    <div key={req.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                      <div className="font-bold text-slate-900">{appMem.armyNo} · {getRankName(appMem.rank)} {appMem.name}</div>
                      <div className="text-slate-700"><b>1st Pref:</b> {getEstablishment(db, req.pref1, lang).name}</div>
                      <div className="text-slate-600">{req.reason}</div>
                      <div className="text-[11px] font-semibold text-slate-700">{bi('නිර්දේශය:', 'Recommendation:')} {req.icRecommended}</div>
                      <button
                        type="button"
                        onClick={() => onOpenIcModal(req.id)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        {bi('නිර්දේශය දෙන්න', 'Give Recommendation')}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-slate-200">
                <thead>
                  <tr className="bg-[#1b4332] text-white">
                    <th className="p-2 text-left border border-slate-200">{bi('අයදුම්කරු', 'Applicant')}</th>
                    <th className="p-2 text-left border border-slate-200">{bi('මනාපයන්', 'Preferences')}</th>
                    <th className="p-2 text-left border border-slate-200">{bi('හේතුව', 'Reason')}</th>
                    <th className="p-2 text-left border border-slate-200">{bi('නිර්දේශය', 'Recommendation')}</th>
                    <th className="p-2 text-left border border-slate-200">{bi('තීරණය', 'Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {unitRequests.length === 0 ? (
                    <tr><td colSpan={5} className="p-4 text-center text-slate-500">{bi('ඉල්ලුම්පත් නොමැත.', 'No transfer requests found.')}</td></tr>
                  ) : (
                    unitRequests.map((req) => {
                      const appMem = getMember(db, req.armyNo);
                      if (!appMem) return null;
                      return (
                        <tr key={req.id}>
                          <td className="p-2 border border-slate-200"><b>{appMem.armyNo}</b> · {appMem.name}</td>
                          <td className="p-2 border border-slate-200">1. {getEstablishment(db, req.pref1, lang).name}</td>
                          <td className="p-2 border border-slate-200">{req.reason}</td>
                          <td className="p-2 border border-slate-200">{req.icRecommended}</td>
                          <td className="p-2 border border-slate-200">
                            <button type="button" onClick={() => onOpenIcModal(req.id)} className="px-2.5 py-1 rounded bg-amber-600 text-white text-[11px] cursor-pointer">
                              {bi('නිර්දේශය දෙන්න', 'Give Recommendation')}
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
      )}

      {/* Mobile Fixed Bottom Thumb Navigation (Member Portal) */}
      <nav
        aria-label={bi('සාමාජික ජංගම මෙනුව', 'Member Mobile Navigation')}
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#f7faf8] border-t border-slate-300 shadow-lg pb-safe"
      >
        <div className={`grid h-15 ${isIc ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              activeTab === 'profile' ? 'text-[#1b4332]' : 'text-slate-700'
            }`}
          >
            <User className="w-5 h-5" />
            <span>{bi('මගේ තොරතුරු', 'My Profile')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('apply')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              activeTab === 'apply' ? 'text-[#1b4332]' : 'text-slate-700'
            }`}
          >
            <Send className="w-5 h-5" />
            <span>{bi('මාරු ඉල්ලුම්', 'Apply Transfer')}</span>
          </button>
          {isIc && (
            <button
              type="button"
              onClick={() => setActiveTab('ic')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${
                activeTab === 'ic' ? 'text-[#1b4332]' : 'text-slate-700'
              }`}
            >
              <CheckSquare className="w-5 h-5" />
              <span>{bi('In-Charge', 'In-Charge')}</span>
            </button>
          )}
        </div>
      </nav>
    </div>
  );
};
