import React, { useState } from 'react';
import { Eye, EyeOff, Lock, UserPlus, Cloud, ArrowLeft } from 'lucide-react';
import { RANK_LIST } from '../data/initialData';
import { ChildEntry, GenderType, MaritalStatusType, Member, SystemDatabase, TradeType } from '../types';
import { formatEstablishmentName, getCategoryLabel, getMember, getRankName, isCourseEstablishment } from '../utils/calculations';
import { useLanguage } from '../utils/i18n';
import { getPortableExportTimestamp, isPortableMode, safeStorageGet } from '../utils/portableHtml';
import { useFeedback } from '../utils/uiFeedback';

interface LoginViewProps {
  db: SystemDatabase;
  onLoginAdmin: () => void;
  onLoginMember: (armyNo: string) => void;
  onEnterGuest: () => void;
  onGoRegister: () => void;
  onOpenFirebaseModal: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  db,
  onLoginAdmin,
  onLoginMember,
  onEnterGuest,
  onGoRegister,
  onOpenFirebaseModal,
}) => {
  const { bi } = useLanguage();
  const [uName, setUName] = useState('');
  const [uPass, setUPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleLogin = () => {
    setErrorMsg('');
    const u = uName.trim();
    const p = uPass.trim();
    if (!u || !p) {
      setErrorMsg(bi('කරුණාකර Service No / Username සහ Password ඇතුළත් කරන්න.', 'Please enter your Service No / Username and Password.'));
      return;
    }

    const expectedAdminPass = db.adminPassword || safeStorageGet('PHARMA_DISP_ADMIN_PASS') || '123';
    if (u.toLowerCase() === 'admin' && p === expectedAdminPass) {
      setUPass('');
      onLoginAdmin();
      return;
    }

    if (u.toLowerCase() === 'guest' && (p === 'guest' || p === '123')) {
      setUPass('');
      onEnterGuest();
      return;
    }

    const mem = getMember(db, u);
    if (mem && p === (mem.password || '123')) {
      setUPass('');
      onLoginMember(mem.armyNo);
      return;
    }

    setErrorMsg(bi('වැරදි Service No හෝ Password! නැවත උත්සාහ කරන්න.', 'Invalid Service No or Password! Please try again.'));
  };

  return (
    <div className="max-w-4xl mx-auto my-2 sm:my-8 px-1 sm:px-4">
      <div className="grid grid-cols-1 md:grid-cols-12 bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
        {/* Left Informational Panel (shown second on mobile so login is immediate) */}
        <div className="order-2 md:order-1 md:col-span-6 hero-gradient-panel p-5 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="text-xs font-semibold text-amber-300 tracking-wide mb-2">
              PHARMA AND DISPEN · Management System
            </div>
            <h2 className="text-xl sm:text-2xl font-bold leading-snug text-white">
              {bi('ඖෂධවේදී සහ ඖෂධ සංයෝජක ස්ථාන මාරු කළමනාකරණ පද්ධතිය', 'Pharmacist & Dispenser Transfer Management System')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-200 mt-3 leading-relaxed">
              {bi(
                'සාමාජික තොරතුරු, ආයතනික සංස්ථා, සේවා ඉතිහාසය, දුෂ්කර සේවා අදියර 2, විශ්‍රාම පුරෝකථනය සහ වාර්ෂික ස්ථාන මාරු මණ්ඩල කටයුතු පහසුවෙන් හා සජීවීව කළමනාකරණය කරන්න.',
                'Manage staff records, station cadre, service history, 2-stage difficult postings, retirement forecasts, and annual transfer board operations in real time.'
              )}
            </p>
          </div>

          <div className="my-5 sm:my-6 grid grid-cols-2 gap-3 text-xs tabular-nums">
            <div className="p-3.5 rounded-xl bg-white/10 border border-white/15">
              <div className="text-slate-200">{bi('මුළු සාමාජිකයින්', 'Total Members')}</div>
              <div className="text-2xl font-bold text-white mt-1">{db.members.length}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-white/10 border border-white/15">
              <div className="text-slate-200">{bi('ස්ථාපිත ආයතන', 'Establishments')}</div>
              <div className="text-2xl font-bold text-amber-300 mt-1">{db.establishments.length}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onEnterGuest}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-white/10 hover:bg-white/20 text-amber-300 border border-amber-300/35 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
          >
            <Eye className="w-4 h-4 shrink-0" />
            {bi('ආගන්තුක නැරඹුම් මාදිලිය (Read-Only) නරඹන්න', 'Open Guest Preview Mode (Read-Only)')}
          </button>
        </div>

        {/* Right Login Form (shown first on mobile) */}
        <div className="order-1 md:order-2 md:col-span-6 p-5 sm:p-8 flex flex-col justify-center bg-[#f7faf8] sm:bg-white text-slate-900">
          <div className="mb-5 sm:mb-6">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h3 className="text-xl font-bold text-slate-900">{bi('පද්ධතියට පිවිසෙන්න', 'Sign In to System')}</h3>
            <p className="text-xs text-slate-600 mt-1">
              {bi('ඔබගේ Service No හෝ Admin Username භාවිතා කරන්න', 'Use your Service No or Admin username')}
            </p>
          </div>

          {isPortableMode() && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs space-y-0.5">
              <div className="font-bold">
                📦 {bi('ස්වාධීන Portable HTML ගොනුව සූදානම්!', 'Portable HTML File Ready!')}
              </div>
              <div className="text-[11px] text-emerald-900">
                {bi(
                  `සාමාජිකයින් ${db.members.length} දෙනෙකුගේ දත්ත හා මුරපද ඇතුළත්ව ඇත${getPortableExportTimestamp() ? ` (${new Date(getPortableExportTimestamp()).toLocaleDateString()})` : ''}. ඔබගේ සුපුරුදු මුරපදයෙන් පිවිස ඉදිරියට වැඩ කරගෙන යන්න.`,
                  `Loaded ${db.members.length} members and saved passwords${getPortableExportTimestamp() ? ` (${new Date(getPortableExportTimestamp()).toLocaleDateString()})` : ''}. Sign in with your usual password to continue.`
                )}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Service No / Username</label>
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                value={uName}
                onChange={(e) => setUName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                placeholder={bi('admin හෝ Service No (උදා: S/1001)', 'admin or Service No (e.g. S/1001)')}
                className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={uPass}
                  onChange={(e) => setUPass(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
                  placeholder={bi('Password ඇතුළත් කරන්න', 'Enter password')}
                  className="w-full min-h-[44px] px-3.5 py-2.5 pr-12 text-sm rounded-lg border border-slate-300 focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-0 top-0 bottom-0 w-11 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
                  title={bi('මුරපදය පෙන්වන්න/සඟවන්න', 'Show/Hide Password')}
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogin}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-lg bg-[#1b4332] hover:bg-[#133224] text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              {bi('ඇතුළු වන්න (Login)', 'Login')}
            </button>
          </div>

          <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
            <div className="flex-1 h-px bg-slate-200" />
            <span>{bi('නැතහොත්', 'OR')}</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onGoRegister}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {bi('නව සාමාජිකයෙකු ලෙස ලියාපදිංචි වන්න (Register)', 'Register as New Member')}
            </button>

            <button
              type="button"
              onClick={onOpenFirebaseModal}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs transition-colors cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              {bi('Firebase Cloud Database සකසන්න', 'Configure Firebase Cloud Database')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface RegisterViewProps {
  db: SystemDatabase;
  onRegisterMember: (newMember: Member) => void;
  onBackLogin: () => void;
}

export const RegisterView: React.FC<RegisterViewProps> = ({
  db,
  onRegisterMember,
  onBackLogin,
}) => {
  const { lang, bi } = useLanguage();
  const { notify } = useFeedback();
  const defaultUnitId = db.establishments[0]?.id || '';
  const [armyNo, setArmyNo] = useState('');
  const [rank, setRank] = useState('1-Capt');
  const [name, setName] = useState('');
  const [trade, setTrade] = useState<TradeType>(() =>
    isCourseEstablishment(db.establishments[0]) ? 'Student' : 'Pharmacist'
  );
  const [gender, setGender] = useState<GenderType>('Male');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [nearestCity, setNearestCity] = useState('');
  const [permAddress, setPermAddress] = useState('');
  const [tempAddress, setTempAddress] = useState('');
  const [nearestUnitId, setNearestUnitId] = useState(defaultUnitId);
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatusType>('Married');
  const [spouseOccupation, setSpouseOccupation] = useState('');
  const [isSpouseInSystem, setIsSpouseInSystem] = useState(false);
  const [spouseArmyNo, setSpouseArmyNo] = useState('');
  const [husbandCoversWife, setHusbandCoversWife] = useState(false);
  const [maternityStart, setMaternityStart] = useState('');
  const [maternityEnd, setMaternityEnd] = useState('');
  const [children, setChildren] = useState<ChildEntry[]>([]);
  const [unitId, setUnitId] = useState(defaultUnitId);
  const [postDate, setPostDate] = useState('');
  const [enlistDate, setEnlistDate] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const addChild = () => {
    setChildren((prev) => [...prev, { name: `${bi('දරුවා', 'Child')} ${prev.length + 1}`, dob: '' }]);
  };

  const handleSubmit = () => {
    setErrorMsg('');
    const no = armyNo.trim();
    const nm = name.trim();
    if (!no || !nm || !postDate || !enlistDate || !password || !permAddress.trim() || !nearestCity.trim()) {
      setErrorMsg(
        bi(
          'කරුණාකර අනිවාර්ය තොරතුරු (Service No, Name, Post Date, Enlist Date, Password, ස්ථීර ලිපිනය, ආසන්නතම නගරය) සියල්ල සම්පූර්ණ කරන්න.',
          'Please complete all required fields (Service No, Name, Post Date, Enlist Date, Password, Permanent Address, Nearest City).'
        )
      );
      return;
    }
    if (getMember(db, no)) {
      setErrorMsg(bi('මෙම Service No සහිත සාමාජිකයෙකු දැනටමත් ලියාපදිංචි වී ඇත.', 'A member with this Service No is already registered.'));
      return;
    }
    if (password.length < 3) {
      setErrorMsg(bi('මුරපදය අවම වශයෙන් අකුරු/ඉලක්කම් 3කින් සමන්විත විය යුතුය.', 'Password must be at least 3 characters.'));
      return;
    }
    if (password !== confirmPass) {
      setErrorMsg(bi('ඇතුළත් කළ මුරපද දෙක එකිනෙකට නොගැලපේ.', 'Passwords do not match.'));
      return;
    }

    const cleanChildren = gender === 'Female' ? children.filter((c) => c.name.trim() || c.dob) : [];
    const newMember: Member = {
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
      tempAddress: tempAddress.trim(),
      nearestCity: nearestCity.trim(),
      nearestUnitId,
      maritalStatus,
      spouseOccupation: maritalStatus === 'Married' ? spouseOccupation.trim() : '',
      isSpouseInSystem: maritalStatus === 'Married' && isSpouseInSystem,
      spouseArmyNo: maritalStatus === 'Married' && isSpouseInSystem ? spouseArmyNo.trim() : '',
      husbandCoversWife: gender === 'Male' && maritalStatus === 'Married' && isSpouseInSystem ? husbandCoversWife : false,
      hasChildUnder3: gender === 'Female' && cleanChildren.some((c) => !!c.dob),
      childDob: gender === 'Female' ? cleanChildren.find((c) => c.dob)?.dob || '' : '',
      children: cleanChildren,
      maternityLeaveStart: gender === 'Female' ? maternityStart : '',
      maternityLeaveEnd: gender === 'Female' ? maternityEnd : '',
      password,
      verified: false,
      stationHistory: [],
    };

    notify(
      bi(
        `ලියාපදිංචිය සාර්ථකයි! සාදරයෙන් පිළිගනිමු, ${getRankName(rank)} ${nm}.`,
        `Registration successful! Welcome, ${getRankName(rank)} ${nm}.`
      ),
      'success'
    );
    onRegisterMember(newMember);
  };

  return (
    <div className="max-w-2xl mx-auto my-2 sm:my-8 px-1 sm:px-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-4 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4 mb-4">
          <h3 className="text-base sm:text-lg font-bold text-slate-900">
            {bi('📝 නව සාමාජික ලියාපදිංචිය', '📝 New Member Registration')}
          </h3>
          <button
            type="button"
            onClick={onBackLogin}
            className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {bi('Login පිටුවට', 'Back to Login')}
          </button>
        </div>

        <p className="text-xs text-slate-600 mb-4">
          {bi(
            'ඔබගේ සේවා සහ පෞද්ගලික තොරතුරු නිවැරදිව ඇතුළත් කර පද්ධතියට ගිණුමක් සාදාගන්න.',
            'Enter your accurate service and personal details to create your account.'
          )}
        </p>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Service No *</label>
            <input type="text" value={armyNo} onChange={(e) => setArmyNo(e.target.value)} placeholder={bi('උදා: S/1008', 'e.g. S/1008')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('නිලය (Rank) *', 'Rank *')}</label>
            <select value={rank} onChange={(e) => setRank(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg">
              {RANK_LIST.map((r) => (
                <option key={r.code} value={r.code}>{lang === 'si' ? r.label : getRankName(r.code)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('සම්පූර්ණ නම *', 'Full Name *')}</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={bi('උදා: ඒ.බී. පෙරේරා', 'e.g. A.B. Perera')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Trade *</label>
            <select value={trade} onChange={(e) => setTrade(e.target.value as TradeType)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg">
              <option value="Pharmacist">{bi('Pharmacist (ඖෂධවේදී)', 'Pharmacist')}</option>
              <option value="Dispenser">{bi('Dispenser (ඖෂධ සංයෝජක)', 'Dispenser')}</option>
              <option value="Student">{bi('Student (ශිෂ්‍ය / පාඨමාලා)', 'Student')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('ස්ත්‍රී/පුරුෂ භාවය *', 'Gender *')}</label>
            <select value={gender} onChange={(e) => setGender(e.target.value as GenderType)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg">
              <option value="Male">{bi('Male (පුරුෂ)', 'Male')}</option>
              <option value="Female">{bi('Female (ස්ත්‍රී)', 'Female')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('දුරකථන අංකය', 'Phone Number')}</label>
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712345678" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('පදිංචි දිස්ත්‍රික්කය *', 'Home District *')}</label>
            <input type="text" value={district} onChange={(e) => setDistrict(e.target.value)} placeholder={bi('කොළඹ, ගම්පහ', 'Colombo, Gampaha')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('ආසන්නතම නගරය *', 'Nearest City *')}</label>
            <input type="text" value={nearestCity} onChange={(e) => setNearestCity(e.target.value)} placeholder={bi('පානදුර, හෝමාගම', 'Panadura, Homagama')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('ස්ථීර ලිපිනය *', 'Permanent Address *')}</label>
            <input type="text" value={permAddress} onChange={(e) => setPermAddress(e.target.value)} placeholder={bi('නො. 12, ගාලු පාර...', 'No. 12, Galle Rd...')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('තාවකාලික ලිපිනය', 'Temporary Address')}</label>
            <input type="text" value={tempAddress} onChange={(e) => setTempAddress(e.target.value)} placeholder={bi('තාවකාලික නවාතැන් ලිපිනය', 'Temporary residence')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('පදිංචියට ආසන්නතම ආයතනය *', 'Nearest Establishment to Home *')}</label>
            <select value={nearestUnitId} onChange={(e) => setNearestUnitId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg">
              {db.establishments.map((est) => (
                <option key={est.id} value={est.id}>{formatEstablishmentName(est.name, lang)} ({getCategoryLabel(est.category, lang)})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('විවාහක තත්ත්වය', 'Marital Status')}</label>
            <select value={maritalStatus} onChange={(e) => setMaritalStatus(e.target.value as MaritalStatusType)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg">
              <option value="Married">{bi('විවාහක (Married)', 'Married')}</option>
              <option value="Single">{bi('අවිවාහක (Single)', 'Single')}</option>
            </select>
          </div>
          {maritalStatus === 'Married' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('සහකරුගේ රැකියාව', 'Spouse Occupation')}</label>
                <input type="text" value={spouseOccupation} onChange={(e) => setSpouseOccupation(e.target.value)} placeholder={bi('රජයේ / පෞද්ගලික', 'Govt / Private')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('සහකරු මෙම පද්ධතියේ සාමාජිකයෙක්ද?', 'Is Spouse in System?')}</label>
                <select value={isSpouseInSystem ? 'Yes' : 'No'} onChange={(e) => setIsSpouseInSystem(e.target.value === 'Yes')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg">
                  <option value="No">{bi('නැත (No)', 'No')}</option>
                  <option value="Yes">{bi('ඔව් (Yes - Pharma/Dispenser)', 'Yes (Pharma/Dispenser)')}</option>
                </select>
              </div>
              {isSpouseInSystem && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('සහකරුගේ Service No', 'Spouse Service No')}</label>
                  <input type="text" value={spouseArmyNo} onChange={(e) => setSpouseArmyNo(e.target.value)} placeholder={bi('උදා: S/1003', 'e.g. S/1003')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
              )}
              {gender === 'Male' && isSpouseInSystem && (
                <div className="sm:col-span-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={husbandCoversWife} onChange={(e) => setHusbandCoversWife(e.target.checked)} />
                    <span><b>{bi('බිරිඳ වෙනුවෙන් දුෂ්කර සේවය මා විසින් ආවරණය කරමි', 'I cover the Difficult Station requirement on behalf of my wife')}</b></span>
                  </label>
                </div>
              )}
            </>
          )}

          {gender === 'Female' && (
            <div className="sm:col-span-2 p-3.5 rounded-lg bg-pink-50 border border-pink-200 space-y-3">
              <div className="text-xs font-bold text-pink-900">
                {bi('🤱 කාන්තා සාමාජිකාවන් සඳහා ප්‍රසූත නිවාඩු සහ දරුවන්ගේ විස්තර', '🤱 Maternity Leave & Children Details')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('ප්‍රසූත නිවාඩු ආරම්භක දිනය', 'Maternity Leave Start')}</label>
                  <input type="date" value={maternityStart} onChange={(e) => setMaternityStart(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('ප්‍රසූත නිවාඩු අවසන් දිනය', 'Maternity Leave End')}</label>
                  <input type="date" value={maternityEnd} onChange={(e) => setMaternityEnd(e.target.value)} className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white" />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-700">{bi('👶 දරුවන්ගේ විස්තර', '👶 Children Details')}</span>
                  <button type="button" onClick={addChild} className="px-2.5 py-1 rounded bg-cyan-700 text-white text-xs font-semibold cursor-pointer">
                    {bi('+ දරුවෙකු එක් කරන්න', '+ Add Child')}
                  </button>
                </div>
                {children.map((c, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 mt-1.5">
                    <input
                      type="text"
                      value={c.name}
                      onChange={(e) => setChildren((prev) => prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it)))}
                      placeholder={bi('දරුවාගේ නම', 'Child Name')}
                      className="col-span-6 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    />
                    <input
                      type="date"
                      value={c.dob}
                      onChange={(e) => setChildren((prev) => prev.map((it, i) => (i === idx ? { ...it, dob: e.target.value } : it)))}
                      className="col-span-4 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setChildren((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-2 rounded bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      ✖
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('වත්මන් ආයතනය *', 'Current Station *')}</label>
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
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              {db.establishments.map((est) => (
                <option key={est.id} value={est.id}>{formatEstablishmentName(est.name, lang)} ({getCategoryLabel(est.category, lang)})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('ස්ථානයට පැමිණි දිනය *', 'Posted Date *')}</label>
            <input type="date" value={postDate} onChange={(e) => setPostDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('සේවයට බැඳුණු දිනය *', 'Enlistment Date *')}</label>
            <input type="date" value={enlistDate} onChange={(e) => setEnlistDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="hidden sm:block" />
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('මුරපදය (Password) *', 'Password *')}</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={bi('අවම අකුරු 3ක්', 'Min 3 characters')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{bi('මුරපදය තහවුරු කරන්න *', 'Confirm Password *')}</label>
            <input type="password" value={confirmPass} onChange={(e) => setConfirmPass(e.target.value)} placeholder={bi('නැවත ඇතුළත් කරන්න', 'Re-enter password')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        </div>

        <button
          type="button"
          onClick={handleSubmit}
          className="w-full min-h-[48px] mt-5 py-3 px-4 rounded-lg bg-[#1b4332] hover:bg-[#133224] text-white font-semibold text-sm transition-colors cursor-pointer"
        >
          {bi('✅ ලියාපදිංචි වී ඇතුළු වන්න (Register & Login)', '✅ Register & Login')}
        </button>
      </div>
    </div>
  );
};
