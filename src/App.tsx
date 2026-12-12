import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Building2,
  ClipboardList,
  Cloud,
  Database,
  Download,
  Hospital,
  KeyRound,
  Languages,
  LogIn,
  LogOut,
  Menu,
  Pill,
  Stethoscope,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import {
  BackupTab,
  CadreTab,
  EstablishmentsTab,
  MembersTab,
  RankCadreTab,
  TransferBoardTab,
} from './components/AdminTabs';
import { LoginView, RegisterView } from './components/LoginRegisterViews';
import { MemberPortal } from './components/MemberPortal';
import {
  AdminPassModal,
  BoardModal,
  EditEstModal,
  EditMemberModal,
  FirebaseModal,
  HistoryModal,
  IcModal,
} from './components/Modals';
import { ADMIN_PASS_KEY, ADMIN_PASS_TS_KEY } from './data/initialData';
import {
  Establishment,
  Member,
  StationCategory,
  SystemDatabase,
  TransferRequest,
  UserSession,
} from './types';
import {
  getEstablishment,
  getRankName,
  inferEstablishmentCategory,
  isCourseEstablishment,
  parseCsvLine,
  sortMembersByRank,
  sortStationHistoryChronologically,
} from './utils/calculations';
import {
  CloudStatus,
  loadInitialLocalDb,
  persistDatabase,
  subscribeFirebaseSync,
} from './utils/firebaseSync';
import { useLanguage } from './utils/i18n';
import {
  exportPortableHtmlFile,
  isPortableMode,
  safeStorageGet,
  safeStorageSet,
} from './utils/portableHtml';
import { useFeedback } from './utils/uiFeedback';

type AdminTabKey =
  | 'analytics'
  | 'cadre'
  | 'rankPharma'
  | 'rankDisp'
  | 'board'
  | 'members'
  | 'establishments'
  | 'backup';

export default function App() {
  const { lang, setLang, bi } = useLanguage();
  const { notify, confirmAction } = useFeedback();
  const [db, setDb] = useState<SystemDatabase>(() => loadInitialLocalDb());
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>('checking');
  const [authScreen, setAuthScreen] = useState<'app' | 'login' | 'register'>('login');
  const [session, setSession] = useState<UserSession>({ type: 'guest', username: 'guest' });
  const [adminTab, setAdminTab] = useState<AdminTabKey>('cadre');
  const [refreshTick, setRefreshTick] = useState(0);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  // Modal states
  const [firebaseModalOpen, setFirebaseModalOpen] = useState(false);
  const [adminPassModalOpen, setAdminPassModalOpen] = useState(false);
  const [historyArmyNo, setHistoryArmyNo] = useState<string | null>(null);
  const [boardReqId, setBoardReqId] = useState<string | null>(null);
  const [icReqId, setIcReqId] = useState<string | null>(null);
  const [editMemberArmyNo, setEditMemberArmyNo] = useState<string | null>(null);
  const [editEstId, setEditEstId] = useState<string | null>(null);

  useEffect(() => {
    const initial = loadInitialLocalDb();
    const unsubscribe = subscribeFirebaseSync(
      (syncedDb) => {
        setDb(syncedDb);
      },
      (status) => {
        setCloudStatus(status);
      },
      initial
    );
    return () => unsubscribe();
  }, []);

  const isGuest = session.type === 'guest';
  const isAdmin = session.type === 'admin';
  const isMember = session.type === 'member';

  useEffect(() => {
    if (isGuest && adminTab !== 'analytics') {
      setAdminTab('analytics');
    }
  }, [isGuest, adminTab]);

  const updateAndSaveDb = async (nextDb: SystemDatabase) => {
    setDb(nextDb);
    await persistDatabase(nextDb, cloudStatus === 'connected');
  };

  // --- Member Mutations ---
  const normalizeMemberForSave = (member: Member): Member => {
    const est = db.establishments.find((e) => e.id === member.unitId);
    return {
      ...member,
      trade: isCourseEstablishment(est) ? 'Student' : member.trade,
      stationHistory: sortStationHistoryChronologically(member.stationHistory || []),
    };
  };

  const handleUpdateMember = (updated: Member) => {
    if (isGuest) return;
    const normalized = normalizeMemberForSave(updated);
    const nextMembers = sortMembersByRank(
      db.members.map((m) => (m.armyNo === normalized.armyNo ? normalized : m))
    );
    void updateAndSaveDb({ ...db, members: nextMembers });
  };

  const handleAddMember = (newMember: Member) => {
    if (isGuest) return;
    const normalized = normalizeMemberForSave(newMember);
    void updateAndSaveDb({ ...db, members: sortMembersByRank([...db.members, normalized]) });
  };

  const handleDeleteMember = async (armyNo: string) => {
    if (isGuest) return;
    if (!(await confirmAction(bi('මෙම සාමාජිකයා පද්ධතියෙන් ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්න?', 'Remove this member from the system?')))) return;
    void updateAndSaveDb({
      ...db,
      members: db.members.filter((m) => m.armyNo !== armyNo),
      requests: db.requests.filter((r) => r.armyNo !== armyNo),
    });
    notify(bi('සාමාජිකයා පද්ධතියෙන් ඉවත් කරන ලදී.', 'Member removed from the system.'), 'info');
  };

  // --- Establishment Mutations & CSV ---
  const handleAddEst = (est: Establishment) => {
    if (isGuest) return;
    const inferred = inferEstablishmentCategory(est.name);
    const normalizedEst = inferred ? { ...est, category: inferred } : est;
    void updateAndSaveDb({ ...db, establishments: [...db.establishments, normalizedEst] });
  };

  const handleSaveEst = (updated: Establishment) => {
    if (isGuest) return;
    const inferred = inferEstablishmentCategory(updated.name);
    const normalizedEst = inferred ? { ...updated, category: inferred } : updated;
    const nextEsts = db.establishments.map((e) => (e.id === normalizedEst.id ? normalizedEst : e));
    const nextMembers = isCourseEstablishment(normalizedEst)
      ? db.members.map((m) => (m.unitId === normalizedEst.id ? { ...m, trade: 'Student' as const } : m))
      : db.members;
    void updateAndSaveDb({
      ...db,
      establishments: nextEsts,
      members: nextMembers,
    });
  };

  const handleDeleteEst = async (id: string) => {
    if (isGuest) return;
    const activeMembers = db.members.filter((m) => m.unitId === id).length;
    if (activeMembers > 0) {
      notify(
        lang === 'si'
          ? `මෙම ආයතනයේ දැනට සාමාජිකයින් ${activeMembers} දෙනෙකු සේවය කරන බැවින් මකා දැමිය නොහැක!`
          : `Cannot delete this establishment because ${activeMembers} active members are currently posted here!`,
        'error'
      );
      return;
    }
    if (!(await confirmAction(bi('මෙම ආයතනය ඉවත් කිරීමට අවශ්‍ය බව තහවුරු කරන්න?', 'Delete this establishment?')))) return;
    void updateAndSaveDb({
      ...db,
      establishments: db.establishments.filter((e) => e.id !== id),
    });
    notify(bi('ආයතනය ඉවත් කරන ලදී.', 'Establishment deleted.'), 'info');
  };

  const handleDownloadCadreCsv = () => {
    let csv = '\uFEFF';
    csv += 'ID,ආයතනය (Establishment Name),කාණ්ඩය (Category),පිහිටි නගරය (Location),අනුමත Pharmacists (Cadre P),අනුමත Dispensers (Cadre D),සටහන් (Remarks)\n';
    db.establishments.forEach((e) => {
      const row = [
        e.id,
        e.name,
        e.category,
        e.location || '',
        e.cadreP || 0,
        e.cadreD || 0,
        e.remarks || '',
      ];
      csv += row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',') + '\n';
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `PHARMA_AND_DISPEN_Cadre_${new Date().toISOString().slice(0, 10)}.csv`);
    link.click();
  };

  const handleImportCadreCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isGuest) return;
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
        const nextEsts = [...db.establishments];
        let updatedCount = 0;
        let addedCount = 0;

        for (let i = 1; i < lines.length; i++) {
          const cols = parseCsvLine(lines[i]);
          if (cols.length < 2) continue;
          const id = (cols[0] || '').trim();
          const name = (cols[1] || '').trim();
          const rawCat = (cols[2] || 'Normal').trim().toLowerCase();
          let category: StationCategory = 'Normal';
          if (rawCat.includes('diff') || rawCat.includes('දුෂ්කර')) category = 'Difficult';
          else if (rawCat.includes('course') || rawCat.includes('පාඨමාලා')) category = 'Course';
          else if (rawCat.includes('overseas') || rawCat.includes('විදේශ')) category = 'Overseas';
          const inferredCat = inferEstablishmentCategory(name);
          if (inferredCat) category = inferredCat;

          const location = (cols[3] || '').trim();
          const cadreP = Math.max(0, parseInt(cols[4], 10) || 0);
          const cadreD = Math.max(0, parseInt(cols[5], 10) || 0);
          const remarks = (cols[6] || '').trim();

          if (!name) continue;

          const existingIdx = nextEsts.findIndex(
            (est) => (id && est.id === id) || est.name.toLowerCase() === name.toLowerCase()
          );
          if (existingIdx !== -1) {
            nextEsts[existingIdx] = {
              ...nextEsts[existingIdx],
              name,
              category,
              location,
              cadreP,
              cadreD,
              remarks,
            };
            updatedCount++;
          } else {
            nextEsts.push({
              id: id || 'est_' + Date.now() + '_' + i,
              name,
              category,
              location,
              cadreP,
              cadreD,
              remarks,
            });
            addedCount++;
          }
        }
        void updateAndSaveDb({ ...db, establishments: nextEsts });
        notify(
          lang === 'si'
            ? `CSV ආයාත කිරීම සාර්ථකයි! යාවත්කාලීන: ${updatedCount}, අලුතින් එක් කළ: ${addedCount}`
            : `CSV import complete! Updated: ${updatedCount}, Added: ${addedCount}`,
          'success'
        );
      } catch {
        notify(bi('CSV ගොනුව කියවීමේදී දෝෂයක් ඇතිවිය.', 'Error reading the CSV file.'), 'error');
      }
      e.target.value = '';
    };
    reader.readAsText(file, 'UTF-8');
  };

  // --- Transfer Request Mutations ---
  const handleSubmitRequest = (req: TransferRequest) => {
    if (isGuest) return;
    const exists = db.requests.some((r) => r.id === req.id || r.armyNo === req.armyNo);
    const nextRequests = exists
      ? db.requests.map((r) => (r.id === req.id || r.armyNo === req.armyNo ? req : r))
      : [...db.requests, req];
    void updateAndSaveDb({ ...db, requests: nextRequests });
  };

  const handleTogglePublish = async () => {
    if (!isAdmin) return;
    const nextPublished = !db.isPublished;
    if (
      !(await confirmAction(
        nextPublished
          ? bi('අවසන් ස්ථාන මාරු ලැයිස්තුව ප්‍රකාශයට පත් (Publish) කිරීමට අවශ්‍ය බව තහවුරු කරන්න?', 'Publish the final transfer list to all members?')
          : bi('ප්‍රකාශයට පත් කළ ලැයිස්තුව අවලංගු (Unpublish) කිරීමට අවශ්‍යද?', 'Unpublish the final transfer list?')
      ))
    ) {
      return;
    }
    void updateAndSaveDb({ ...db, isPublished: nextPublished });
    notify(
      nextPublished
        ? bi('අවසන් ලැයිස්තුව ප්‍රකාශයට පත් කරන ලදී!', 'Final transfer list published!')
        : bi('Publish අවලංගු කරන ලදී.', 'Transfer list unpublished.'),
      'success'
    );
  };

  const handleSaveBoardDecision = (
    reqId: string,
    status: 'Approved' | 'Rejected' | 'Deferred',
    unitId: string,
    remarks: string
  ) => {
    if (!isAdmin) return;
    const nextRequests = db.requests.map((r) =>
      r.id === reqId
        ? { ...r, boardStatus: status, allocatedUnitId: unitId, boardRemarks: remarks }
        : r
    );
    void updateAndSaveDb({ ...db, requests: nextRequests });
    setBoardReqId(null);
    notify(bi('මණ්ඩල තීරණය සාර්ථකව සුරකින ලදී!', 'Transfer board decision saved!'), 'success');
  };

  const handleSaveIcRecommendation = (
    reqId: string,
    rec: 'Recommended' | 'Not Recommended',
    remarks: string
  ) => {
    const nextRequests = db.requests.map((r) =>
      r.id === reqId ? { ...r, icRecommended: rec, icRemarks: remarks } : r
    );
    void updateAndSaveDb({ ...db, requests: nextRequests });
    setIcReqId(null);
    notify(bi('In-Charge නිර්දේශය සුරකින ලදී!', 'In-Charge recommendation saved!'), 'success');
  };

  // --- Admin Password Change ---
  const handleChangeAdminPass = (cur: string, next: string, conf: string): boolean => {
    const expected = db.adminPassword || safeStorageGet(ADMIN_PASS_KEY) || '123';
    if (cur !== expected) {
      notify(bi('වත්මන් මුරපදය වැරදිය!', 'Current password is incorrect!'), 'error');
      return false;
    }
    if (!next || next.length < 3) {
      notify(bi('නව මුරපදය අවම වශයෙන් අකුරු/ඉලක්කම් 3කින් සමන්විත විය යුතුය.', 'New password must be at least 3 characters long.'), 'error');
      return false;
    }
    if (next !== conf) {
      notify(bi('ඇතුළත් කළ නව මුරපද දෙක නොගැලපේ.', 'New passwords do not match.'), 'error');
      return false;
    }
    const ts = Date.now();
    safeStorageSet(ADMIN_PASS_KEY, next);
    safeStorageSet(ADMIN_PASS_TS_KEY, String(ts));
    void updateAndSaveDb({ ...db, adminPassword: next, adminPassUpdatedAt: ts });
    notify(bi('Admin මුරපදය සාර්ථකව වෙනස් කරන ලදී!', 'Admin password updated successfully!'), 'success');
    return true;
  };

  const portableActive = isPortableMode();
  const handleQuickSavePortableHtml = async () => {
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
  };

  // --- Session Navigation ---
  const currentMember = isMember ? db.members.find((m) => m.armyNo === session.armyNo) : null;

  const navTabs: { key: AdminTabKey; label: string; icon: React.ReactNode; show: boolean }[] = [
    { key: 'analytics', label: bi('සංඛ්‍යාලේඛන හා ප්‍රස්ථාර', 'Analytics & Charts'), icon: <BarChart3 className="w-3.5 h-3.5" />, show: isAdmin },
    { key: 'cadre', label: bi('සංස්ථාව සහ In-Charge', 'Cadre & In-Charge'), icon: <Hospital className="w-3.5 h-3.5" />, show: isAdmin },
    { key: 'rankPharma', label: bi('Pharmacist නිල සංස්ථාව', 'Pharmacist Rank Cadre'), icon: <Pill className="w-3.5 h-3.5" />, show: isAdmin },
    { key: 'rankDisp', label: bi('Dispenser නිල සංස්ථාව', 'Dispenser Rank Cadre'), icon: <Stethoscope className="w-3.5 h-3.5" />, show: isAdmin },
    { key: 'board', label: bi('ස්ථාන මාරු මණ්ඩලය', 'Transfer Board'), icon: <ClipboardList className="w-3.5 h-3.5" />, show: isAdmin },
    { key: 'members', label: bi('සාමාජික නාමලේඛනය', 'Members Directory'), icon: <Users className="w-3.5 h-3.5" />, show: isAdmin },
    { key: 'establishments', label: bi('රෝහල් හා ආයතන', 'Establishments'), icon: <Building2 className="w-3.5 h-3.5" />, show: isAdmin },
    { key: 'backup', label: bi('Backup හා සැකසුම්', 'Backup & Settings'), icon: <Database className="w-3.5 h-3.5" />, show: isAdmin },
  ];

  const cloudIndicator = portableActive ? (
    <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-300 whitespace-nowrap shrink-0">
      <span className="w-2 h-2 rounded-full bg-amber-300" />
      {bi('Portable HTML', 'Portable HTML')}
    </span>
  ) : cloudStatus === 'connected' ? (
    <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300 whitespace-nowrap shrink-0">
      <span className="w-2 h-2 rounded-full bg-emerald-400" />
      {bi('Cloud Live', 'Cloud Live')}
    </span>
  ) : cloudStatus === 'checking' ? (
    <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-300 whitespace-nowrap shrink-0">
      <span className="w-2 h-2 rounded-full bg-amber-300" />
      {bi('සම්බන්ධ වෙමින්...', 'Syncing...')}
    </span>
  ) : (
    <span className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-300 whitespace-nowrap shrink-0">
      <span className="w-2 h-2 rounded-full bg-slate-400" />
      {bi('Local Mode', 'Local Mode')}
    </span>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#e8eeea] text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#061423] text-white border-b border-white/10">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setMobileMoreOpen(false);
                if (authScreen !== 'app') {
                  setAuthScreen('login');
                  return;
                }
                if (isMember) return;
                setAdminTab('analytics');
              }}
              className="flex items-center gap-2 sm:gap-2.5 text-left cursor-pointer min-w-0 min-h-[40px]"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-emerald-700 flex items-center justify-center shrink-0 font-bold text-amber-300 text-xs sm:text-sm border border-emerald-500/40">
                P&amp;D
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-base font-bold tracking-tight text-white truncate">
                  PHARMA AND DISPEN <span className="hidden sm:inline text-amber-300 font-semibold">· Management System</span>
                </div>
                <div className="text-[11px] text-slate-300 truncate hidden sm:block">
                  {bi(
                    'ඖෂධවේදී හා ඖෂධ සංයෝජක ස්ථාන මාරු කළමනාකරණ පද්ධතිය',
                    'Pharmacist & Dispenser Transfer and Cadre Management System'
                  )}
                </div>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {cloudIndicator}

            {/* Sinhala / English Language Switcher */}
            <div
              role="group"
              aria-label={bi('භාෂාව තෝරන්න', 'Select Language')}
              className="inline-flex items-center rounded-lg bg-white/10 p-0.5 border border-white/15 shrink-0"
            >
              <Languages className="w-3.5 h-3.5 text-amber-300 mx-1.5 hidden sm:block shrink-0" />
              <button
                type="button"
                onClick={() => setLang('si')}
                className={`min-h-[34px] px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'si' ? 'bg-amber-400 text-slate-950' : 'text-slate-200 hover:text-white'
                }`}
              >
                සිංහල
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[34px] px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  lang === 'en' ? 'bg-amber-400 text-slate-950' : 'text-slate-200 hover:text-white'
                }`}
              >
                English
              </button>
            </div>

            {authScreen === 'app' && isGuest && (
              <>
                <button
                  type="button"
                  onClick={() => setAuthScreen('login')}
                  className="min-h-[36px] inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {bi('පිවිසෙන්න', 'Login')}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthScreen('register')}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {bi('ලියාපදිංචි වන්න', 'Register')}
                </button>
              </>
            )}

            {authScreen === 'app' && isAdmin && (
              <>
                <span className="hidden xl:inline text-xs text-emerald-200 font-semibold whitespace-nowrap">
                  🛡️ {bi('Admin මණ්ඩලය', 'Admin Board')}
                </span>
                {portableActive && (
                  <button
                    type="button"
                    onClick={() => void handleQuickSavePortableHtml()}
                    className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    title={bi('නව Portable HTML ගොනුවක් ලෙස සුරකින්න', 'Save updated Portable HTML file')}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{bi('HTML සුරකින්න', 'Save HTML')}</span>
                  </button>
                )}
                {!portableActive && (
                  <button
                    type="button"
                    onClick={() => setFirebaseModalOpen(true)}
                    className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    <span>Cloud</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAdminPassModalOpen(true)}
                  className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{bi('මුරපදය', 'Password')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    setSession({ type: 'guest', username: 'guest' });
                    setAdminTab('cadre');
                    setAuthScreen('login');
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline sm:inline">{bi('ඉවත් වන්න', 'Logout')}</span>
                </button>
              </>
            )}

            {authScreen === 'app' && isMember && currentMember && (
              <>
                <span className="hidden xl:inline text-xs text-emerald-200 font-semibold whitespace-nowrap">
                  👤 {currentMember.armyNo} · {getRankName(currentMember.rank)} {currentMember.name} ({getEstablishment(db, currentMember.unitId, lang).name})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSession({ type: 'guest', username: 'guest' });
                    setAdminTab('cadre');
                    setAuthScreen('login');
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {bi('ඉවත් වන්න', 'Logout')}
                </button>
              </>
            )}

            {authScreen === 'register' && (
              <button
                type="button"
                onClick={() => setAuthScreen('login')}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{bi('පිවිසෙන්න', 'Login')}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className={`flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 py-4 sm:py-5 ${authScreen === 'app' && !isGuest ? 'pb-24 md:pb-6' : 'pb-8'}`}>
        {authScreen === 'login' && (
          <LoginView
            db={db}
            onLoginAdmin={() => {
              setSession({ type: 'admin', username: 'admin' });
              setAdminTab('analytics');
              setAuthScreen('app');
            }}
            onLoginMember={(armyNo) => {
              setSession({ type: 'member', armyNo });
              setAuthScreen('app');
            }}
            onEnterGuest={() => {
              setSession({ type: 'guest', username: 'guest' });
              setAdminTab('analytics');
              setAuthScreen('app');
            }}
            onGoRegister={() => setAuthScreen('register')}
            onOpenFirebaseModal={() => setFirebaseModalOpen(true)}
          />
        )}

        {authScreen === 'register' && (
          <RegisterView
            db={db}
            onRegisterMember={(newMem) => {
              const normalized = normalizeMemberForSave(newMem);
              void updateAndSaveDb({ ...db, members: sortMembersByRank([...db.members, normalized]) });
              setSession({ type: 'member', armyNo: normalized.armyNo });
              setAuthScreen('app');
            }}
            onBackLogin={() => setAuthScreen('login')}
          />
        )}

        {authScreen === 'app' && isMember && (
          <MemberPortal
            db={db}
            armyNo={session.armyNo}
            onUpdateMember={handleUpdateMember}
            onSubmitRequest={handleSubmitRequest}
            onOpenHistory={(no) => setHistoryArmyNo(no)}
            onOpenIcModal={(reqId) => setIcReqId(reqId)}
          />
        )}

        {authScreen === 'app' && !isMember && (
          <div className="space-y-5">
            {isGuest && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-700">
                <span>
                  👁️ <b>{bi('ආගන්තුක නැරඹුම් මාදිලිය (Read-Only):', 'Guest Preview Mode (Read-Only):')}</b>{' '}
                  {bi(
                    'සියලුම සංඛ්‍යාලේඛන දත්ත (ප්‍රස්ථාර රහිතව) මෙහි Read-Only ආකාරයෙන් නැරඹිය හැක. සංස්ථා, සාමාජික නාමලේඛන හා ස්ථාන මාරු මණ්ඩල තොරතුරු බැලීමට Login වන්න.',
                    'Explore all workforce statistics (without charts) in Read-Only mode. Login to view cadre, member directory, or transfer board details.'
                  )}
                </span>
                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setAuthScreen('login')}
                    className="flex-1 sm:flex-none min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#1b4332] text-white font-semibold cursor-pointer"
                  >
                    🔐 {bi('පිවිසෙන්න', 'Login')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthScreen('register')}
                    className="flex-1 sm:flex-none min-h-[40px] px-3.5 py-1.5 rounded-lg bg-amber-600 text-white font-semibold cursor-pointer"
                  >
                    📝 {bi('ලියාපදිංචිය', 'Register')}
                  </button>
                </div>
              </div>
            )}

            {/* Desktop Navigation Tabs (Admin Only) */}
            {isAdmin && (
              <nav className="hidden md:flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200">
                {navTabs
                  .filter((t) => t.show)
                  .map((t) => {
                    const active = adminTab === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setAdminTab(t.key)}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-t-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1b4332] text-white'
                            : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 border-b-0'
                        }`}
                      >
                        {t.icon}
                        {t.label}
                      </button>
                    );
                  })}
              </nav>
            )}

            {/* Mobile Active Section Title Strip (Admin Only) */}
            {isAdmin && (
              <div className="md:hidden flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#1b4332] text-white text-xs font-bold">
                <span className="inline-flex items-center gap-2 truncate">
                  {navTabs.find((t) => t.key === adminTab)?.icon}
                  <span className="truncate">{navTabs.find((t) => t.key === adminTab)?.label}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMoreOpen(true)}
                  className="px-2.5 py-1 rounded-md bg-white/15 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {bi('අංශ මාරු කරන්න', 'Switch Tab')}
                </button>
              </div>
            )}

            {(isGuest || adminTab === 'analytics') && (
              <AnalyticsDashboard
                key={refreshTick}
                db={db}
                isPublicPreview={isGuest}
                onRefresh={() => {
                  setDb(loadInitialLocalDb());
                  setRefreshTick((t) => t + 1);
                }}
              />
            )}

            {isAdmin && adminTab === 'cadre' && (
              <CadreTab
                db={db}
                isGuest={false}
                onDownloadCsv={handleDownloadCadreCsv}
                onImportCsv={handleImportCadreCsv}
              />
            )}

            {isAdmin && adminTab === 'rankPharma' && (
              <RankCadreTab
                db={db}
                trade="Pharmacist"
                isGuest={false}
                onUpdateDb={(next) => void updateAndSaveDb(next)}
              />
            )}

            {isAdmin && adminTab === 'rankDisp' && (
              <RankCadreTab
                db={db}
                trade="Dispenser"
                isGuest={false}
                onUpdateDb={(next) => void updateAndSaveDb(next)}
              />
            )}

            {isAdmin && adminTab === 'board' && (
              <TransferBoardTab
                db={db}
                isGuest={false}
                onTogglePublish={() => void handleTogglePublish()}
                onOpenHistory={(no) => setHistoryArmyNo(no)}
                onOpenBoardModal={(id) => setBoardReqId(id)}
              />
            )}

            {isAdmin && adminTab === 'members' && (
              <MembersTab
                db={db}
                isGuest={false}
                onAddMember={handleAddMember}
                onDeleteMember={(no) => void handleDeleteMember(no)}
                onOpenEditMember={(no) => setEditMemberArmyNo(no)}
                onOpenHistory={(no) => setHistoryArmyNo(no)}
                onUpdateDb={(next) => void updateAndSaveDb(next)}
              />
            )}

            {isAdmin && adminTab === 'establishments' && (
              <EstablishmentsTab
                db={db}
                isGuest={false}
                onAddEst={handleAddEst}
                onDeleteEst={(id) => void handleDeleteEst(id)}
                onOpenEditEst={(id) => setEditEstId(id)}
                onDownloadCsv={handleDownloadCadreCsv}
                onImportCsv={handleImportCadreCsv}
              />
            )}

            {isAdmin && adminTab === 'backup' && (
              <BackupTab
                db={db}
                onChangeAdminPass={handleChangeAdminPass}
                onOpenFirebaseModal={() => setFirebaseModalOpen(true)}
                onUpdateDb={(next) => void updateAndSaveDb(next)}
              />
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 px-4 text-center text-xs text-slate-500">
        PHARMA AND DISPEN · Management System &copy; 2026 WA SHASHIKA MADUSANKA WARUSAPPERUMA
      </footer>

      {/* Mobile Fixed Bottom Navigation Bar (Admin Only) */}
      {authScreen === 'app' && isAdmin && (
        <nav
          aria-label={bi('ජංගම ප්‍රධාන මෙනුව', 'Mobile Navigation')}
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#f7faf8] border-t border-slate-300 shadow-lg pb-safe"
        >
          <div className="grid grid-cols-4 h-15">
            <button
              type="button"
              onClick={() => {
                setAdminTab('analytics');
                setMobileMoreOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer ${
                adminTab === 'analytics' && !mobileMoreOpen ? 'text-[#1b4332]' : 'text-slate-700'
              }`}
            >
              <BarChart3 className="w-5 h-5" />
              <span className="truncate max-w-full px-1">{bi('ප්‍රස්ථාර', 'Charts')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminTab('members');
                setMobileMoreOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer ${
                adminTab === 'members' && !mobileMoreOpen ? 'text-[#1b4332]' : 'text-slate-700'
              }`}
            >
              <Users className="w-5 h-5" />
              <span className="truncate max-w-full px-1">{bi('සාමාජික', 'Members')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdminTab('board');
                setMobileMoreOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer ${
                adminTab === 'board' && !mobileMoreOpen ? 'text-[#1b4332]' : 'text-slate-700'
              }`}
            >
              <ClipboardList className="w-5 h-5" />
              <span className="truncate max-w-full px-1">{bi('මාරු මණ්ඩල', 'Board')}</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMoreOpen((o) => !o)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer ${
                mobileMoreOpen || !['analytics', 'members', 'board'].includes(adminTab)
                  ? 'text-[#1b4332]'
                  : 'text-slate-700'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span className="truncate max-w-full px-1">{bi('වෙනත්', 'More')}</span>
            </button>
          </div>
        </nav>
      )}

      {/* Mobile More Bottom Sheet (Admin Only) */}
      {authScreen === 'app' && isAdmin && mobileMoreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-3xl p-4 pb-safe shadow-2xl max-h-[85vh] overflow-y-auto space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-2" />
            <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-200">
              <div>
                <div className="text-sm font-bold text-slate-900">{bi('පද්ධති අංශ (Menu)', 'System Sections')}</div>
                <div className="text-[11px] text-slate-500">
                  {cloudStatus === 'connected'
                    ? bi('Cloud Database සමඟ සම්බන්ධයි', 'Connected to Cloud Database')
                    : cloudStatus === 'checking'
                      ? bi('Cloud සමඟ සම්බන්ධ වෙමින්...', 'Syncing with Cloud...')
                      : bi('Local Storage මාදිලිය', 'Local Storage Mode')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              {navTabs
                .filter((t) => t.show)
                .map((t) => {
                  const active = adminTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => {
                        setAdminTab(t.key);
                        setMobileMoreOpen(false);
                      }}
                      className={`w-full min-h-[46px] flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-left cursor-pointer ${
                        active
                          ? 'bg-[#1b4332] text-white'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200'
                      }`}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  );
                })}
            </div>

            {isAdmin && (
              <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-2">
                {portableActive ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      void handleQuickSavePortableHtml();
                    }}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs font-bold cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>{bi('HTML සුරකින්න', 'Save HTML')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      setFirebaseModalOpen(true);
                    }}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-900 text-xs font-bold cursor-pointer"
                  >
                    <Cloud className="w-4 h-4" />
                    <span>{bi('Cloud සැකසුම්', 'Cloud Setup')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    setAdminPassModalOpen(true);
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{bi('Admin මුරපදය', 'Admin Password')}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <FirebaseModal open={firebaseModalOpen} onClose={() => setFirebaseModalOpen(false)} />
      <AdminPassModal
        open={adminPassModalOpen}
        onClose={() => setAdminPassModalOpen(false)}
        onChangePass={handleChangeAdminPass}
      />
      <HistoryModal
        db={db}
        armyNo={historyArmyNo}
        isGuest={isGuest}
        onClose={() => setHistoryArmyNo(null)}
        onUpdateMember={handleUpdateMember}
      />
      <BoardModal
        db={db}
        reqId={boardReqId}
        isGuest={isGuest}
        onClose={() => setBoardReqId(null)}
        onSaveDecision={handleSaveBoardDecision}
      />
      <IcModal
        db={db}
        reqId={icReqId}
        onClose={() => setIcReqId(null)}
        onSaveIc={handleSaveIcRecommendation}
      />
      <EditMemberModal
        db={db}
        armyNo={editMemberArmyNo}
        onClose={() => setEditMemberArmyNo(null)}
        onSaveMember={handleUpdateMember}
      />
      <EditEstModal
        db={db}
        estId={editEstId}
        onClose={() => setEditEstId(null)}
        onSaveEst={handleSaveEst}
      />
    </div>
  );
}
