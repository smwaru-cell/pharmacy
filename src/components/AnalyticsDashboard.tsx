import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  DoughnutController,
  PieController,
  ArcElement,
  Tooltip,
  Legend,
  ChartConfiguration,
} from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Users,
  Building2,
  ArrowRightLeft,
  ShieldCheck,
  Award,
  CalendarClock,
  Plane,
  HeartHandshake,
  AlertTriangle,
  CheckCircle2,
  GraduationCap,
  Info,
} from 'lucide-react';
import { StationCategory, SystemDatabase, TradeType } from '../types';
import {
  calcFullServiceRecord,
  calcRetirementInfo,
  checkChildUnder3,
  compareMembersByRank,
  formatEstablishmentName,
  getCategoryLabel,
  getEstablishment,
  getRankName,
  isCourseEstablishment,
  isDueForTransfer,
  isOnMaternityLeave,
  isOnPreRetirementLeave,
  sortMembersByRank,
} from '../utils/calculations';
import { useLanguage } from '../utils/i18n';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  DoughnutController,
  PieController,
  ArcElement,
  Tooltip,
  Legend,
  ChartDataLabels
);

interface AnalyticsDashboardProps {
  db: SystemDatabase;
  onRefresh?: () => void;
  isPublicPreview?: boolean;
}

const FONT_FAMILY = "'Plus Jakarta Sans', 'Noto Sans Sinhala', sans-serif";

function useChartInstance(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  buildConfig: () => ChartConfiguration | null,
  deps: unknown[],
  enabled = true
) {
  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const config = buildConfig();
    if (!config) return;

    const chart = new Chart(canvas, config);
    return () => {
      chart.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  db,
  onRefresh,
  isPublicPreview = false,
}) => {
  const { lang, bi } = useLanguage();
  const [tradeFilter, setTradeFilter] = useState<'All' | TradeType>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | StationCategory>('All');
  const [showGuide, setShowGuide] = useState(false);
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>(() => ({
    cadre: isPublicPreview,
    trade: isPublicPreview,
    diff: isPublicPreview,
    transfer: isPublicPreview,
    district: isPublicPreview,
    retire: isPublicPreview,
    leaves: isPublicPreview,
  }));

  const toggleDetail = (key: string) => {
    setExpandedDetails((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Filtered datasets
  const filteredMembers = useMemo(() => {
    return sortMembersByRank(
      (db.members || []).filter((m) => {
        if (tradeFilter !== 'All' && m.trade !== tradeFilter) return false;
        if (categoryFilter !== 'All') {
          const est = getEstablishment(db, m.unitId);
          if (est.category !== categoryFilter) return false;
        }
        return true;
      })
    );
  }, [db, tradeFilter, categoryFilter]);

  const filteredEstablishments = useMemo(() => {
    return (db.establishments || []).filter((e) => {
      if (categoryFilter !== 'All' && e.category !== categoryFilter) return false;
      return true;
    });
  }, [db.establishments, categoryFilter]);

  // Comprehensive computed analytics
  const analytics = useMemo(() => {
    const members = filteredMembers;
    const ests = filteredEstablishments;
    const allRequests = db.requests || [];
    const memberArmySet = new Set(members.map((m) => m.armyNo));
    const requests = allRequests.filter((r) => memberArmySet.has(r.armyNo));

    const totalMembers = members.length;
    const pharms = members.filter((m) => m.trade === 'Pharmacist');
    const disps = members.filter((m) => m.trade === 'Dispenser');
    const students = members.filter((m) => m.trade === 'Student');
    const pharmaMale = pharms.filter((m) => m.gender === 'Male').length;
    const pharmaFemale = pharms.filter((m) => m.gender === 'Female').length;
    const dispMale = disps.filter((m) => m.gender === 'Male').length;
    const dispFemale = disps.filter((m) => m.gender === 'Female').length;
    const studentMale = students.filter((m) => m.gender === 'Male').length;
    const studentFemale = students.filter((m) => m.gender === 'Female').length;
    const verifiedCount = members.filter((m) => m.verified).length;

    const pharmaPct = totalMembers > 0 ? Math.round((pharms.length / totalMembers) * 100) : 0;
    const dispPct = totalMembers > 0 ? Math.round((disps.length / totalMembers) * 100) : 0;
    const studentPct = totalMembers > 0 ? Math.round((students.length / totalMembers) * 100) : 0;

    // Station Cadre Breakdown
    const stationRows = ests.map((est) => {
      const unitMembers = members.filter((m) => m.unitId === est.id);
      const actualP = unitMembers.filter((m) => m.trade === 'Pharmacist').length;
      const actualD = unitMembers.filter((m) => m.trade === 'Dispenser').length;
      const actualS = unitMembers.filter((m) => m.trade === 'Student').length;
      const cadreP = tradeFilter === 'Dispenser' || tradeFilter === 'Student' ? 0 : Number(est.cadreP) || 0;
      const cadreD = tradeFilter === 'Pharmacist' || tradeFilter === 'Student' ? 0 : Number(est.cadreD) || 0;
      const totalCadre = cadreP + cadreD;
      const totalActual =
        tradeFilter === 'Pharmacist'
          ? actualP
          : tradeFilter === 'Dispenser'
            ? actualD
            : tradeFilter === 'Student'
              ? actualS
              : actualP + actualD + actualS;
      const diff = totalActual - totalCadre;
      const localizedName = formatEstablishmentName(est.name, lang);
      const shortName =
        lang === 'si'
          ? localizedName
              .replace('මූලික රෝහල - ', 'මූ.රෝ. ')
              .replace('මහ රෝහල - ', 'මහ.රෝ. ')
          : localizedName
              .replace('මූලික රෝහල - ', 'BH ')
              .replace('මහ රෝහල - ', 'GH ');

      return {
        est: { ...est, name: localizedName },
        shortName,
        cadreP,
        cadreD,
        actualP,
        actualD,
        actualS,
        totalCadre,
        totalActual,
        diff,
      };
    });

    const totalApprovedCadre = stationRows.reduce((s, r) => s + r.totalCadre, 0);
    const totalStationedStaff = stationRows.reduce((s, r) => s + r.totalActual, 0);
    const fillRatePct =
      totalApprovedCadre > 0 ? Math.round((totalStationedStaff / totalApprovedCadre) * 100) : 0;
    const shortageStations = stationRows.filter((r) => r.totalCadre > 0 && r.diff < 0);
    const surplusStations = stationRows.filter((r) => r.totalCadre > 0 && r.diff > 0);
    const balancedStations = stationRows.filter((r) => r.totalCadre > 0 && r.diff === 0);

    // Difficult Service 2-Stage Compliance
    let stageBoth = 0;
    let stageStaffOnly = 0;
    let stageIcOnly = 0;
    let stageNone = 0;
    let stageCovered = 0;

    members.forEach((m) => {
      const srv = calcFullServiceRecord(db, m);
      if (srv.coveredBySpouse) stageCovered++;
      else if (srv.stageStatus === 'both') stageBoth++;
      else if (srv.hasStaffDifficult) stageStaffOnly++;
      else if (srv.hasInChargeDifficult) stageIcOnly++;
      else stageNone++;
    });

    const compliantTotal = stageBoth + stageCovered;
    const diffPendingTotal = totalMembers - compliantTotal;
    const compliantPct = totalMembers > 0 ? Math.round((compliantTotal / totalMembers) * 100) : 0;

    // Transfer Due & Requests
    const dueMembers = members.filter((m) => isDueForTransfer(db, m));
    const notDueCount = totalMembers - dueMembers.length;
    const dueAppliedCount = dueMembers.filter((m) => requests.some((r) => r.armyNo === m.armyNo)).length;
    const dueNotAppliedCount = dueMembers.length - dueAppliedCount;
    const approvedReqCount = requests.filter((r) => r.boardStatus === 'Approved').length;
    const pendingReqCount = requests.filter((r) => r.boardStatus === 'Pending').length;
    const rejectedOrDefCount = requests.filter(
      (r) => r.boardStatus === 'Rejected' || r.boardStatus === 'Deferred'
    ).length;

    // Couples & Proximity
    const couplesCount = members.filter((m) => m.isSpouseInSystem && m.spouseArmyNo).length;
    const atNearestHomeCount = members.filter((m) => m.nearestUnitId && m.unitId === m.nearestUnitId).length;
    const awayFromHomeCount = totalMembers - atNearestHomeCount;

    // 5-Year Retirement Forecast
    const curYear = new Date().getFullYear();
    const retireYears = Array.from({ length: 6 }, (_, i) => curYear + i);
    const retireMaleByYear: Record<number, number> = {};
    const retireFemaleByYear: Record<number, number> = {};
    retireYears.forEach((y) => {
      retireMaleByYear[y] = 0;
      retireFemaleByYear[y] = 0;
    });

    const upcomingRetirees: Array<{
      member: (typeof members)[number];
      retireYear: number;
      retireDateStr: string;
      pensionLeaveStartStr: string;
      yearsRequired: number;
    }> = [];
    let missingEnlistCount = 0;

    members.forEach((m) => {
      const rInfo = calcRetirementInfo(m);
      if (!rInfo.hasDate || !rInfo.retireYear) {
        missingEnlistCount++;
        return;
      }
      if (rInfo.retireYear >= curYear && rInfo.retireYear <= curYear + 5) {
        if (m.gender === 'Female') retireFemaleByYear[rInfo.retireYear]++;
        else retireMaleByYear[rInfo.retireYear]++;
        upcomingRetirees.push({
          member: m,
          retireYear: rInfo.retireYear,
          retireDateStr: rInfo.retireDateStr,
          pensionLeaveStartStr: rInfo.pensionLeaveStartStr,
          yearsRequired: rInfo.yearsRequired,
        });
      }
    });
    upcomingRetirees.sort((a, b) => {
      const cmp = a.retireDateStr.localeCompare(b.retireDateStr);
      return cmp !== 0 ? cmp : compareMembersByRank(a.member, b.member);
    });

    let peakRetireYear = retireYears[0];
    let peakRetireCount = 0;
    retireYears.forEach((y) => {
      const c = (retireMaleByYear[y] || 0) + (retireFemaleByYear[y] || 0);
      if (c > peakRetireCount) {
        peakRetireCount = c;
        peakRetireYear = y;
      }
    });

    // Special Postings & Leaves
    const courseMembers = members.filter(
      (m) => getEstablishment(db, m.unitId).category === 'Course' || m.trade === 'Student'
    );
    const overseasMembers = members.filter((m) => getEstablishment(db, m.unitId).category === 'Overseas');
    const maternityMembers = members.filter((m) => isOnMaternityLeave(m));
    const pensionLeaveMembers = members.filter((m) => isOnPreRetirementLeave(m));
    const under3Mothers = members.filter((m) => checkChildUnder3(m));

    const specialDistinctSet = new Set([
      ...courseMembers.map((m) => m.armyNo),
      ...overseasMembers.map((m) => m.armyNo),
      ...maternityMembers.map((m) => m.armyNo),
      ...pensionLeaveMembers.map((m) => m.armyNo),
    ]);

    // District Distribution sorted descending
    const distCounts: Record<string, number> = {};
    members.forEach((m) => {
      const d = (m.district || m.nearestCity || (lang === 'si' ? 'වෙනත්' : 'Other')).trim();
      distCounts[d] = (distCounts[d] || 0) + 1;
    });
    const districtEntries = Object.entries(distCounts).sort((a, b) => b[1] - a[1]);

    // Establishment category counts
    const diffUnits = ests.filter((e) => e.category === 'Difficult').length;
    const normUnits = ests.filter((e) => e.category === 'Normal').length;
    const courseUnits = ests.filter((e) => e.category === 'Course').length;
    const overseasUnits = ests.filter((e) => e.category === 'Overseas').length;
    const specialUnits = courseUnits + overseasUnits;

    return {
      totalMembers,
      pharms,
      disps,
      students,
      pharmaMale,
      pharmaFemale,
      dispMale,
      dispFemale,
      studentMale,
      studentFemale,
      verifiedCount,
      pharmaPct,
      dispPct,
      studentPct,
      stationRows,
      totalApprovedCadre,
      totalStationedStaff,
      fillRatePct,
      shortageStations,
      surplusStations,
      balancedStations,
      stageBoth,
      stageStaffOnly,
      stageIcOnly,
      stageNone,
      stageCovered,
      compliantTotal,
      diffPendingTotal,
      compliantPct,
      dueMembers,
      notDueCount,
      dueAppliedCount,
      dueNotAppliedCount,
      requests,
      approvedReqCount,
      pendingReqCount,
      rejectedOrDefCount,
      couplesCount,
      atNearestHomeCount,
      awayFromHomeCount,
      curYear,
      retireYears,
      retireMaleByYear,
      retireFemaleByYear,
      upcomingRetirees,
      missingEnlistCount,
      peakRetireYear,
      peakRetireCount,
      courseMembers,
      overseasMembers,
      maternityMembers,
      pensionLeaveMembers,
      under3Mothers,
      specialDistinctCount: specialDistinctSet.size,
      districtEntries,
      totalUnits: ests.length,
      diffUnits,
      normUnits,
      courseUnits,
      overseasUnits,
      specialUnits,
    };
  }, [db, filteredMembers, filteredEstablishments, tradeFilter, lang]);

  // Canvas Refs
  const cadreCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tradeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const diffCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const transferCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const retireCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const leavesCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const districtCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // 1. Chart: Cadre vs Actual Staff
  useChartInstance(
    cadreCanvasRef,
    () => {
      const rows = analytics.stationRows;
      return {
        type: 'bar',
        data: {
          labels: rows.map((r) => r.shortName),
          datasets: [
            {
              label: bi('අනුමත සංස්ථාව (Approved Cadre)', 'Approved Cadre'),
              data: rows.map((r) => r.totalCadre),
              backgroundColor: 'rgba(27, 67, 50, 0.88)',
              borderColor: '#1b4332',
              borderWidth: 1,
              borderRadius: 6,
              barPercentage: 0.75,
              categoryPercentage: 0.72,
            },
            {
              label: bi('සේවයේ සිටින ගණන (Actual Staff)', 'Actual Staff'),
              data: rows.map((r) => r.totalActual),
              backgroundColor: 'rgba(217, 119, 6, 0.88)',
              borderColor: '#b45309',
              borderWidth: 1,
              borderRadius: 6,
              barPercentage: 0.75,
              categoryPercentage: 0.72,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 24, right: 8, left: 4, bottom: 4 } },
          plugins: {
            legend: {
              position: 'top',
              labels: { font: { family: FONT_FAMILY, size: 12, weight: 600 }, usePointStyle: true, boxWidth: 10 },
            },
            tooltip: {
              backgroundColor: '#0f172a',
              titleFont: { family: FONT_FAMILY, size: 13 },
              bodyFont: { family: FONT_FAMILY, size: 12 },
              padding: 10,
              callbacks: {
                afterBody: (items) => {
                  const idx = items[0]?.dataIndex ?? 0;
                  const row = rows[idx];
                  if (!row) return '';
                  const statusText =
                    row.diff === 0
                      ? bi('තත්ත්වය: සම්පූර්ණයි (0)', 'Status: Balanced (0)')
                      : row.diff > 0
                        ? bi(`තත්ත්වය: අතිරික්ත +${row.diff}`, `Status: Surplus +${row.diff}`)
                        : bi(`තත්ත්වය: පුරප්පාඩු / හිඟ ${Math.abs(row.diff)}`, `Status: Shortage -${Math.abs(row.diff)}`);
                  const lines = [
                    `${bi('ඖෂධවේදී', 'Pharmacists')}: ${row.actualP} / ${row.cadreP}`,
                    `${bi('ඖෂධ සංයෝජක', 'Dispensers')}: ${row.actualD} / ${row.cadreD}`,
                  ];
                  if (row.actualS > 0 || isCourseEstablishment(row.est)) {
                    lines.push(`${bi('ශිෂ්‍ය / පාඨමාලා (Students)', 'Students (Course)')}: ${row.actualS}`);
                  }
                  lines.push(statusText);
                  return lines;
                },
              },
            },
            datalabels: {
              anchor: 'end',
              align: 'top',
              offset: 2,
              color: '#1e293b',
              font: { family: FONT_FAMILY, size: 11, weight: 'bold' },
              formatter: (v: number) => (v > 0 ? v : '0'),
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { font: { family: FONT_FAMILY, size: 11 }, color: '#334155' },
            },
            y: {
              beginAtZero: true,
              suggestedMax: Math.max(...rows.map((r) => Math.max(r.totalCadre, r.totalActual)), 4) + 2,
              grid: { color: '#e2e8f0' },
              ticks: { precision: 0, font: { family: FONT_FAMILY, size: 11 }, color: '#475569' },
            },
          },
        },
      };
    },
    [analytics, lang],
    !isPublicPreview
  );

  // 2. Chart: Trade Distribution
  useChartInstance(
    tradeCanvasRef,
    () => ({
      type: 'doughnut',
      data: {
        labels: [
          bi('ඖෂධවේදීන් (Pharmacists)', 'Pharmacists'),
          bi('ඖෂධ සංයෝජක (Dispensers)', 'Dispensers'),
          bi('ශිෂ්‍ය / පාඨමාලා (Students)', 'Students (Course)'),
        ],
        datasets: [
          {
            data: [analytics.pharms.length, analytics.disps.length, analytics.students.length],
            backgroundColor: ['#0891b2', '#4f46e5', '#d97706'],
            borderColor: '#ffffff',
            borderWidth: 3,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        layout: { padding: 10 },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { font: { family: FONT_FAMILY, size: 12, weight: 600 }, usePointStyle: true, padding: 14 },
          },
          tooltip: {
            backgroundColor: '#0f172a',
            titleFont: { family: FONT_FAMILY, size: 13 },
            bodyFont: { family: FONT_FAMILY, size: 12 },
            padding: 10,
            callbacks: {
              label: (ctx) => {
                const val = Number(ctx.raw) || 0;
                const pct = analytics.totalMembers > 0 ? Math.round((val / analytics.totalMembers) * 100) : 0;
                return ` ${ctx.label}: ${val} ${bi('දෙනෙක්', 'staff')} (${pct}%)`;
              },
            },
          },
          datalabels: {
            color: '#ffffff',
            font: { family: FONT_FAMILY, size: 12, weight: 'bold' },
            textAlign: 'center',
            formatter: (val: number) => {
              if (val === 0) return '';
              const pct = analytics.totalMembers > 0 ? Math.round((val / analytics.totalMembers) * 100) : 0;
              return `${val}\n(${pct}%)`;
            },
          },
        },
      },
    }),
    [analytics, lang],
    !isPublicPreview
  );

  // 3. Chart: 2-Stage Difficult Service Compliance
  useChartInstance(
    diffCanvasRef,
    () => {
      const vals = [
        analytics.stageBoth,
        analytics.stageStaffOnly,
        analytics.stageIcOnly,
        analytics.stageNone,
        analytics.stageCovered,
      ];
      return {
        type: 'bar',
        data: {
          labels: [
            bi('අදියර 2ම සම්පූර්ණයි', 'Both Stages Completed'),
            bi('කාර්ය මණ්ඩල පමණි (IC ඉතිරි)', 'Staff Only (IC Pending)'),
            bi('In-Charge පමණි (Staff ඉතිරි)', 'In-Charge Only (Staff Pending)'),
            bi('අදියර 2ම ඉතිරිව ඇත', 'Both Stages Pending'),
            bi('සහකරු විසින් ආවරණයයි', 'Covered by Spouse'),
          ],
          datasets: [
            {
              label: bi('සාමාජික සංඛ්‍යාව', 'Member Count'),
              data: vals,
              backgroundColor: ['#059669', '#d97706', '#eab308', '#e11d48', '#0891b2'],
              borderRadius: 6,
              barThickness: 24,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 8, right: 48, left: 4, bottom: 4 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#0f172a',
              titleFont: { family: FONT_FAMILY, size: 13 },
              bodyFont: { family: FONT_FAMILY, size: 12 },
              padding: 10,
            },
            datalabels: {
              anchor: 'end',
              align: 'right',
              offset: 6,
              color: '#1e293b',
              font: { family: FONT_FAMILY, size: 11.5, weight: 'bold' },
              formatter: (val: number) => {
                const pct = analytics.totalMembers > 0 ? Math.round((val / analytics.totalMembers) * 100) : 0;
                return `${val} (${pct}%)`;
              },
            },
          },
          scales: {
            x: {
              beginAtZero: true,
              suggestedMax: Math.max(...vals, 2) + 2,
              grid: { color: '#e2e8f0' },
              ticks: { precision: 0, font: { family: FONT_FAMILY, size: 11 }, color: '#475569' },
            },
            y: {
              grid: { display: false },
              ticks: { font: { family: FONT_FAMILY, size: 11.5, weight: 600 }, color: '#1e293b' },
            },
          },
        },
      };
    },
    [analytics, lang],
    !isPublicPreview
  );

  // 4. Chart: Transfer Eligibility & Request Status
  useChartInstance(
    transferCanvasRef,
    () => {
      const vals = [
        analytics.dueMembers.length,
        analytics.notDueCount,
        analytics.requests.length,
        analytics.approvedReqCount,
        analytics.pendingReqCount,
      ];
      return {
        type: 'bar',
        data: {
          labels: [
            bi('මාරුවීමට සුදුසුයි (Due)', 'Due for Transfer'),
            bi('සේවා කාලය ඉතිරි (Not Due)', 'Tenure Remaining'),
            bi('යොමු කළ ඉල්ලුම්පත්', 'Applications Sent'),
            bi('මණ්ඩලය අනුමත කළ', 'Board Approved'),
            bi('තීරණ අපේක්ෂිත (Pending)', 'Board Pending'),
          ],
          datasets: [
            {
              label: bi('සාමාජික සංඛ්‍යාව', 'Member Count'),
              data: vals,
              backgroundColor: ['#d97706', '#16a34a', '#2563eb', '#059669', '#64748b'],
              borderRadius: 6,
              barPercentage: 0.65,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 24, right: 8, left: 4, bottom: 4 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#0f172a',
              titleFont: { family: FONT_FAMILY, size: 13 },
              bodyFont: { family: FONT_FAMILY, size: 12 },
              padding: 10,
            },
            datalabels: {
              anchor: 'end',
              align: 'top',
              offset: 2,
              color: '#1e293b',
              font: { family: FONT_FAMILY, size: 11.5, weight: 'bold' },
              formatter: (val: number) => val,
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { font: { family: FONT_FAMILY, size: 11 }, color: '#334155' },
            },
            y: {
              beginAtZero: true,
              suggestedMax: Math.max(...vals, 2) + 2,
              grid: { color: '#e2e8f0' },
              ticks: { precision: 0, font: { family: FONT_FAMILY, size: 11 }, color: '#475569' },
            },
          },
        },
      };
    },
    [analytics, lang],
    !isPublicPreview
  );

  // 5. Chart: 5-Year Retirement Forecast
  useChartInstance(
    retireCanvasRef,
    () => {
      const labels = analytics.retireYears.map((y, idx) =>
        idx === 0 ? `${y} (${bi('මෙම වසර', 'This Year')})` : String(y)
      );
      const maleData = analytics.retireYears.map((y) => analytics.retireMaleByYear[y] || 0);
      const femaleData = analytics.retireYears.map((y) => analytics.retireFemaleByYear[y] || 0);
      const maxStack = Math.max(...analytics.retireYears.map((y) => (analytics.retireMaleByYear[y] || 0) + (analytics.retireFemaleByYear[y] || 0)), 2);

      return {
        type: 'bar',
        data: {
          labels,
          datasets: [
            {
              label: bi('පිරිමි සාමාජිකයින් (වසර 22 සේවය)', 'Male Staff (22-Yr Service)'),
              data: maleData,
              backgroundColor: '#2563eb',
              borderRadius: 4,
              barPercentage: 0.6,
            },
            {
              label: bi('කාන්තා සාමාජිකාවන් (වසර 20 සේවය)', 'Female Staff (20-Yr Service)'),
              data: femaleData,
              backgroundColor: '#db2777',
              borderRadius: 4,
              barPercentage: 0.6,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 24, right: 12, left: 4, bottom: 4 } },
          plugins: {
            legend: {
              position: 'top',
              labels: { font: { family: FONT_FAMILY, size: 12, weight: 600 }, usePointStyle: true, boxWidth: 10 },
            },
            tooltip: {
              backgroundColor: '#0f172a',
              titleFont: { family: FONT_FAMILY, size: 13 },
              bodyFont: { family: FONT_FAMILY, size: 12 },
              padding: 10,
              callbacks: {
                footer: (items) => {
                  const total = items.reduce((acc, it) => acc + (it.parsed.y || 0), 0);
                  return `${bi('වසරේ මුළු විශ්‍රාම ගැනීම්', 'Total Retirements')}: ${total}`;
                },
              },
            },
            datalabels: {
              color: '#ffffff',
              font: { family: FONT_FAMILY, size: 11, weight: 'bold' },
              formatter: (val: number) => (val > 0 ? val : ''),
            },
          },
          scales: {
            x: {
              stacked: true,
              grid: { display: false },
              ticks: { font: { family: FONT_FAMILY, size: 12, weight: 600 }, color: '#334155' },
            },
            y: {
              stacked: true,
              beginAtZero: true,
              suggestedMax: maxStack + 1,
              grid: { color: '#e2e8f0' },
              ticks: { precision: 0, font: { family: FONT_FAMILY, size: 11 }, color: '#475569' },
            },
          },
        },
      };
    },
    [analytics, lang],
    !isPublicPreview
  );

  // 6. Chart: Special Postings & Leaves
  useChartInstance(
    leavesCanvasRef,
    () => {
      const vals = [
        analytics.courseMembers.length,
        analytics.overseasMembers.length,
        analytics.maternityMembers.length,
        analytics.pensionLeaveMembers.length,
        analytics.under3Mothers.length,
      ];
      return {
        type: 'bar',
        data: {
          labels: [
            bi('පාඨමාලා (Course)', 'Course / Training'),
            bi('විදේශ සේවා (Overseas)', 'Overseas Mission'),
            bi('ප්‍රසූත නිවාඩු (Maternity)', 'Maternity Leave'),
            bi('විශ්‍රාම පූර්ව නිවාඩු (මාස 6)', 'Pre-Retirement Leave (6m)'),
            bi('වයස < 3 දරුවන් සිටින මව්වරු', 'Mothers (Child < 3 yrs)'),
          ],
          datasets: [
            {
              label: bi('සාමාජික සංඛ්‍යාව', 'Member Count'),
              data: vals,
              backgroundColor: ['#2563eb', '#7c3aed', '#db2777', '#d97706', '#0d9488'],
              borderRadius: 6,
              barThickness: 26,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 8, right: 48, left: 4, bottom: 4 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#0f172a',
              titleFont: { family: FONT_FAMILY, size: 13 },
              bodyFont: { family: FONT_FAMILY, size: 12 },
              padding: 10,
            },
            datalabels: {
              anchor: 'end',
              align: 'right',
              offset: 6,
              color: '#1e293b',
              font: { family: FONT_FAMILY, size: 11.5, weight: 'bold' },
              formatter: (val: number) => `${val} ${bi('දෙනෙක්', 'staff')}`,
            },
          },
          scales: {
            x: {
              beginAtZero: true,
              suggestedMax: Math.max(...vals, 2) + 1,
              grid: { color: '#e2e8f0' },
              ticks: { precision: 0, font: { family: FONT_FAMILY, size: 11 }, color: '#475569' },
            },
            y: {
              grid: { display: false },
              ticks: { font: { family: FONT_FAMILY, size: 11.5, weight: 600 }, color: '#1e293b' },
            },
          },
        },
      };
    },
    [analytics, lang],
    !isPublicPreview
  );

  // 7. Chart: District Distribution
  useChartInstance(
    districtCanvasRef,
    () => {
      const entries = analytics.districtEntries;
      return {
        type: 'bar',
        data: {
          labels: entries.map(([name]) => name),
          datasets: [
            {
              label: bi('සාමාජිකයින් ගණන', 'Members Count'),
              data: entries.map(([, count]) => count),
              backgroundColor: '#0d9488',
              borderRadius: 6,
              barThickness: 22,
            },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 8, right: 56, left: 4, bottom: 4 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#0f172a',
              titleFont: { family: FONT_FAMILY, size: 13 },
              bodyFont: { family: FONT_FAMILY, size: 12 },
              padding: 10,
            },
            datalabels: {
              anchor: 'end',
              align: 'right',
              offset: 6,
              color: '#1e293b',
              font: { family: FONT_FAMILY, size: 11.5, weight: 'bold' },
              formatter: (val: number) => {
                const pct = analytics.totalMembers > 0 ? Math.round((val / analytics.totalMembers) * 100) : 0;
                return `${val} (${pct}%)`;
              },
            },
          },
          scales: {
            x: {
              beginAtZero: true,
              suggestedMax: Math.max(...entries.map(([, c]) => c), 2) + 1,
              grid: { color: '#e2e8f0' },
              ticks: { precision: 0, font: { family: FONT_FAMILY, size: 11 }, color: '#475569' },
            },
            y: {
              grid: { display: false },
              ticks: { font: { family: FONT_FAMILY, size: 12, weight: 600 }, color: '#1e293b' },
            },
          },
        },
      };
    },
    [analytics, lang],
    !isPublicPreview
  );

  return (
    <div className="space-y-6">
      {/* Header & Interactive Filter Bar */}
      <div className="rounded-xl bg-gradient-to-r from-[#091d32] via-[#153129] to-[#1b4332] text-white p-5 sm:p-6 border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-amber-300 tracking-wide mb-1">
              {isPublicPreview
                ? bi('පද්ධති සංඛ්‍යාලේඛන සාරාංශ පුවරුව · සජීවී දත්ත', 'Live System Statistics Overview · Real-time Data')
                : bi('පළමු පිටුව · සංඛ්‍යාලේඛන හා දත්ත විශ්ලේෂණ පුවරුව', 'Overview · Analytics & Workforce Insights')}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              {isPublicPreview
                ? bi('සංඛ්‍යාලේඛන සාරාංශය සහ විස්තරාත්මක විග්‍රහය', 'Statistics Summary & Workforce Insights')
                : bi('සංඛ්‍යාලේඛන ප්‍රස්ථාර සහ විස්තරාත්මක විග්‍රහය', 'Visual Analytics & Detailed Workforce Insights')}
            </h2>
            <p className="text-sm text-slate-200 mt-1 max-w-3xl leading-relaxed">
              {bi(
                'ඖෂධවේදීන් (Pharmacists) සහ ඖෂධ සංයෝජක (Dispensers) කාර්ය මණ්ඩලයේ සංස්ථා තත්ත්වය, දුෂ්කර සේවා අදියර 2 ප්‍රගතිය, ස්ථාන මාරු සුදුසුකම් සහ ඉදිරි වසර 5 විශ්‍රාම පුරෝකථනය පැහැදිලි විස්තර සහිතව පහතින් දැක්වේ.',
                'Detailed breakdown of Pharmacist & Dispenser cadre status, 2-stage difficult service compliance, transfer eligibility, and 5-year retirement forecast with clear insights.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4 text-amber-300" />
              {showGuide
                ? bi('මාර්ගෝපදේශය වසන්න', 'Hide Guide')
                : isPublicPreview
                  ? bi('ප්‍රතිපත්ති මාර්ගෝපදේශය', 'Policy Reading Guide')
                  : bi('ප්‍රස්ථාර කියවීමේ මාර්ගෝපදේශය', 'Chart Reading Guide')}
            </button>
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {bi('යාවත්කාලීන කරන්න', 'Refresh')}
              </button>
            )}
          </div>
        </div>

        {/* Interactive Filter Controls */}
        <div className="mt-5 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <div className="flex flex-wrap items-center gap-1.5 bg-black/25 p-1 rounded-lg">
              {(['All', 'Pharmacist', 'Dispenser', 'Student'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTradeFilter(t)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    tradeFilter === t
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {t === 'All'
                    ? bi('සියලුම වෘත්තීන්', 'All Trades')
                    : t === 'Pharmacist'
                      ? bi('ඖෂධවේදී (Pharmacist)', 'Pharmacist')
                      : t === 'Dispenser'
                        ? bi('ඖෂධ සංයෝජක (Dispenser)', 'Dispenser')
                        : bi('ශිෂ්‍ය / පාඨමාලා (Student)', 'Student')}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 bg-black/25 p-1 rounded-lg">
              {(['All', 'Normal', 'Difficult', 'Course', 'Overseas'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-amber-400 text-slate-950 shadow-sm'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {cat === 'All'
                    ? bi('සියලුම ආයතන', 'All Stations')
                    : cat === 'Normal'
                      ? bi('සාමාන්‍ය', 'Normal')
                      : cat === 'Difficult'
                        ? bi('දුෂ්කර', 'Difficult')
                        : cat === 'Course'
                          ? bi('පාඨමාලා (Course)', 'Course')
                          : bi('විදේශ සේවා (Overseas)', 'Overseas')}
                </button>
              ))}
            </div>
          </div>

          <div className="text-xs text-slate-200 tabular-nums">
            {bi('පෙරහන අනුව සාමාජිකයින්', 'Filtered Members')}: <span className="font-bold text-white">{analytics.totalMembers}</span> ·{' '}
            {bi('ආයතන', 'Stations')}: <span className="font-bold text-white">{analytics.totalUnits}</span>
          </div>
        </div>
      </div>

      {/* Collapsible Chart Reading Guide */}
      {showGuide && (
        <div className="rounded-xl bg-white border border-slate-200 p-5 text-sm text-slate-700 space-y-3">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-base">
            <Info className="w-5 h-5 text-teal-700" />
            {bi('පද්ධතියේ ප්‍රස්ථාර සහ ප්‍රතිපත්ති පැහැදිලි කර ගැනීමේ මාර්ගෝපදේශය', 'Chart & Policy Reading Guide')}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="font-bold text-slate-900 mb-1">
                {bi('1. සංස්ථා සැසඳුම (Cadre vs Staff)', '1. Cadre vs Actual Staff')}
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                {lang === 'si' ? (
                  <>සෑම රෝහලකටම අනුමත මුළු සංස්ථාව (කොළ පැහැති තීරුව) සහ දැනට සේවයේ සිටින ගණන (රන් පැහැති තීරුව) සසඳයි. සිටින ගණන අඩු නම් <b>පුරප්පාඩු (හිඟ)</b> ලෙසත්, වැඩි නම් <b>අතිරික්ත</b> ලෙසත් හඳුනාගනී.</>
                ) : (
                  <>Compares approved total cadre (emerald bar) against stationed staff (amber bar) per hospital. Lower actual counts highlight <b>vacancies/shortages</b>; higher counts indicate <b>surplus</b>.</>
                )}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="font-bold text-slate-900 mb-1">
                {bi('2. දුෂ්කර සේවා අදියර 2 ප්‍රතිපත්තිය', '2. 2-Stage Difficult Service Policy')}
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                {lang === 'si' ? (
                  <>සෑම සාමාජිකයෙකුම <b>1) කාර්ය මණ්ඩල සාමාජිකයෙකු ලෙස</b> සහ <b>2) අංශ ප්‍රධානී (In-Charge) ලෙස</b> දුෂ්කර සේවා ස්ථාන 2ක් සම්පූර්ණ කළ යුතුය (හෝ ස්වාමිපුරුෂයා විසින් බිරිඳ වෙනුවෙන් ආවරණය කර තිබිය යුතුය).</>
                ) : (
                  <>Each member must complete difficult-station service in <b>1) Staff capacity</b> and <b>2) In-Charge capacity</b>, unless covered by their husband under the couple policy.</>
                )}
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="font-bold text-slate-900 mb-1">
                {bi('3. මාරුවීම් හා විශ්‍රාම කාල සීමාවන්', '3. Transfer & Retirement Rules')}
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                {lang === 'si' ? (
                  <>සාමාන්‍ය ආයතනවල අවම සේවා කාලය <b>වසර 3</b> ක් වන අතර දුෂ්කර ආයතනවල <b>මාස 6</b> කි. විශ්‍රාම ගැනීම පිරිමි <b>වසර 22</b> සහ කාන්තා <b>වසර 20</b> මත ගණනය වන අතර <b>මාස 6 කට පෙර</b> විශ්‍රාම පූර්ව නිවාඩු හිමිවේ.</>
                ) : (
                  <>Standard tenure is <b>3 years</b> at Normal stations and <b>6 months</b> at Difficult stations. Retirement is calculated at <b>22 yrs (Male)</b> / <b>20 yrs (Female)</b> with <b>6-month pre-retirement leave</b>.</>
                )}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 12 Clean KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3.5">
        <KpiCard
          icon={<Users className="w-4 h-4 text-emerald-700" />}
          label={bi('මුළු සාමාජිකයින්', 'Total Members')}
          value={analytics.totalMembers}
          sub={bi(`තහවුරු කළ ${analytics.verifiedCount} / ${analytics.totalMembers}`, `Verified ${analytics.verifiedCount} / ${analytics.totalMembers}`)}
          accent="text-emerald-900"
        />
        <KpiCard
          icon={<ShieldCheck className="w-4 h-4 text-cyan-700" />}
          label={bi('ඖෂධවේදීන් (Pharma)', 'Pharmacists')}
          value={analytics.pharms.length}
          sub={bi(`මුළු පිරිසෙන් ${analytics.pharmaPct}% ක්`, `${analytics.pharmaPct}% of total staff`)}
          accent="text-cyan-800"
        />
        <KpiCard
          icon={<ShieldCheck className="w-4 h-4 text-indigo-700" />}
          label={bi('ඖෂධ සංයෝජක', 'Dispensers')}
          value={analytics.disps.length}
          sub={bi(`මුළු පිරිසෙන් ${analytics.dispPct}% ක්`, `${analytics.dispPct}% of total staff`)}
          accent="text-indigo-800"
        />
        <KpiCard
          icon={<GraduationCap className="w-4 h-4 text-amber-600" />}
          label={bi('ශිෂ්‍ය / පාඨමාලා', 'Students (Course)')}
          value={analytics.students.length}
          sub={bi(`RHQ SLAMC / KDU · ${analytics.studentPct}%`, `RHQ SLAMC / KDU · ${analytics.studentPct}%`)}
          accent="text-amber-700"
        />
        <KpiCard
          icon={<Building2 className="w-4 h-4 text-amber-700" />}
          label={bi('ස්ථාපිත ආයතන', 'Establishments')}
          value={analytics.totalUnits}
          sub={bi(
            `දුෂ්කර ${analytics.diffUnits} · සාමාන්‍ය ${analytics.normUnits} · විශේෂ ${analytics.specialUnits}`,
            `Diff ${analytics.diffUnits} · Norm ${analytics.normUnits} · Spec ${analytics.specialUnits}`
          )}
          accent="text-amber-800"
        />
        <KpiCard
          icon={<ArrowRightLeft className="w-4 h-4 text-orange-700" />}
          label={bi('මාරුවීමට සුදුස්සන්', 'Due for Transfer')}
          value={analytics.dueMembers.length}
          sub={bi(`ඉල්ලුම් කළ ${analytics.dueAppliedCount} / ${analytics.dueMembers.length}`, `Applied ${analytics.dueAppliedCount} / ${analytics.dueMembers.length}`)}
          accent="text-orange-700"
        />
        <KpiCard
          icon={<CheckCircle2 className="w-4 h-4 text-emerald-700" />}
          label={bi('දුෂ්කර අදියර 2 නිම කළ', '2-Stage Compliant')}
          value={analytics.compliantTotal}
          sub={bi(`${analytics.compliantPct}% සම්පූර්ණයි`, `${analytics.compliantPct}% completed`)}
          accent="text-emerald-700"
        />
        <KpiCard
          icon={<AlertTriangle className="w-4 h-4 text-rose-700" />}
          label={bi('දුෂ්කර සේවය ඉතිරි', 'Difficult Pending')}
          value={analytics.diffPendingTotal}
          sub={bi('අදියර 1ක් හෝ 2ම ඉතිරි', '1 or 2 stages remaining')}
          accent="text-rose-700"
        />
        <KpiCard
          icon={<HeartHandshake className="w-4 h-4 text-teal-700" />}
          label={bi('සාමාජික යුවලවල්', 'Staff Couples')}
          value={analytics.couplesCount}
          sub={bi('යුවල ප්‍රතිපත්තිය යටතේ', 'Under couple policy')}
          accent="text-teal-700"
        />
        <KpiCard
          icon={<Award className="w-4 h-4 text-pink-700" />}
          label={bi('ඉදිරි වසර 5 විශ්‍රාම', '5-Yr Retirements')}
          value={analytics.upcomingRetirees.length}
          sub={bi('පිරිමි 22 / කාන්තා 20 වසර', 'Male 22 / Female 20 yrs')}
          accent="text-pink-700"
        />
        <KpiCard
          icon={<Plane className="w-4 h-4 text-violet-700" />}
          label={bi('විදේශ සේවා (Overseas)', 'Overseas Missions')}
          value={analytics.overseasMembers.length}
          sub={bi('UNMISS / GSF HAITY', 'UNMISS / GSF HAITY')}
          accent="text-violet-700"
        />
        <KpiCard
          icon={<Plane className="w-4 h-4 text-blue-700" />}
          label={bi('පාඨමාලා / විදේශ / නිවාඩු', 'Course / Overseas / Leave')}
          value={analytics.specialDistinctCount}
          sub={bi(`පාඨමාලා ${analytics.courseMembers.length} · විදේශ ${analytics.overseasMembers.length}`, `Course ${analytics.courseMembers.length} · Overseas ${analytics.overseasMembers.length}`)}
          accent="text-blue-700"
        />
      </div>

      {/* Main Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* CHART 1: Cadre vs Actual Staff (Full Width for maximum clarity) */}
        <section className="xl:col-span-2 rounded-xl bg-white border border-slate-200 p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900">
                {bi(
                  '01. ආයතන අනුව අනුමත සංස්ථාව (Cadre) සහ සැබෑ සේවක සංඛ්‍යාව (Actual Staff)',
                  '01. Station-wise Approved Cadre vs. Actual Staff Strength'
                )}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                {bi(
                  'සෑම රෝහලකටම හා ගබඩාවකටම අනුමත කර ඇති මුළු නිල සංඛ්‍යාව සහ දැනට සේවයේ නියුතු සාමාජිකයින් ගණන අතර සෘජු සංසන්දනය.',
                  'Direct comparison between authorized cadre positions and currently posted personnel across every hospital and medical store.'
                )}
              </p>
            </div>
            <div className="text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-lg tabular-nums shrink-0">
              {bi('සමස්ත පිරවුම් අනුපාතය', 'Overall Fill Rate')}:{' '}
              <span className="text-emerald-800 font-bold">{analytics.fillRatePct}%</span> ({analytics.totalStationedStaff} / {analytics.totalApprovedCadre})
            </div>
          </div>

          {!isPublicPreview && (
            <div className="relative w-full h-72 sm:h-80">
              <canvas ref={cadreCanvasRef} />
            </div>
          )}

          {/* Detailed Explanation Box (Shown on Demand) */}
          <div className={isPublicPreview ? 'space-y-3' : 'mt-5 pt-4 border-t border-slate-200 space-y-3'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900">
                {bi('විස්තරාත්මක පැහැදිලි කිරීම (Cadre Analysis)', 'Detailed Cadre Analysis')}
              </h4>
              <button
                type="button"
                onClick={() => toggleDetail('cadre')}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-teal-900 transition-colors cursor-pointer"
              >
                {expandedDetails.cadre
                  ? bi('විස්තර සඟවන්න', 'Hide Details')
                  : bi('විස්තරාත්මක පැහැදිලි කිරීම හා වගුව බලන්න', 'Show Detailed Analysis & Table')}
                {expandedDetails.cadre ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>

            {expandedDetails.cadre && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs leading-relaxed">
                  <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200 text-slate-700">
                    <div className="font-bold text-rose-900 mb-1">
                      {bi(`පුරප්පාඩු (හිඟ) පවතින ආයතන (${analytics.shortageStations.length})`, `Stations with Vacancies (${analytics.shortageStations.length})`)}
                    </div>
                    {analytics.shortageStations.length > 0 ? (
                      <ul className="space-y-1 tabular-nums">
                        {analytics.shortageStations.map((r) => (
                          <li key={r.est.id}>
                            • <b>{r.est.name}</b>:{' '}
                            {lang === 'si' ? (
                              <>අනුමත {r.totalCadre} න් සිටින්නේ {r.totalActual} යි (හිඟය: <b className="text-rose-700">{Math.abs(r.diff)}</b>)</>
                            ) : (
                              <>{r.totalActual} of {r.totalCadre} filled (Shortage: <b className="text-rose-700">{Math.abs(r.diff)}</b>)</>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-600">{bi('දැනට කිසිදු ආයතනයක පුරප්පාඩු නොමැත.', 'No stations currently have cadre shortages.')}</p>
                    )}
                  </div>

                  <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 text-slate-700">
                    <div className="font-bold text-amber-900 mb-1">
                      {bi(`අතිරික්ත සේවකයින් සිටින ආයතන (${analytics.surplusStations.length})`, `Stations with Surplus (${analytics.surplusStations.length})`)}
                    </div>
                    {analytics.surplusStations.length > 0 ? (
                      <ul className="space-y-1 tabular-nums">
                        {analytics.surplusStations.map((r) => (
                          <li key={r.est.id}>
                            • <b>{r.est.name}</b>:{' '}
                            {bi(
                              `අනුමත ${r.totalCadre} ට වඩා +${r.diff} ක් වැඩියෙන් සේවය කරයි`,
                              `+${r.diff} above approved cadre of ${r.totalCadre}`
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-600">{bi('අතිරික්ත සේවකයින් සිටින ආයතන නොමැත.', 'No stations currently have surplus staff.')}</p>
                    )}
                  </div>

                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 text-slate-700">
                    <div className="font-bold text-emerald-900 mb-1">
                      {bi(`සංස්ථාව සම්පූර්ණ ආයතන (${analytics.balancedStations.length})`, `Balanced Stations (${analytics.balancedStations.length})`)}
                    </div>
                    {analytics.balancedStations.length > 0 ? (
                      <ul className="space-y-1 tabular-nums">
                        {analytics.balancedStations.map((r) => (
                          <li key={r.est.id}>
                            • <b>{r.est.name}</b>: {bi(`නිවැරදිව සම්පූර්ණයි (${r.totalActual}/${r.totalCadre})`, `Fully balanced (${r.totalActual}/${r.totalCadre})`)}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-600">
                        {bi(
                          'මෙම පෙරහන යටතේ සමබර ආයතන 0 කි. ස්ථාන මාරු මණ්ඩලයේදී හිඟ ආයතන සඳහා ප්‍රමුඛතාවය දිය යුතුය.',
                          '0 balanced stations under current filter. Transfer Board should prioritize shortage stations.'
                        )}
                      </p>
                    )}
                  </div>
                </div>

                {/* Mobile Cards for Chart 01 Table */}
                <div className="md:hidden space-y-2 pt-2 tabular-nums">
                  {analytics.stationRows.map((r) => (
                    <div key={r.est.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-slate-900">{r.est.name}</div>
                        <span className={`font-bold shrink-0 ${r.diff < 0 ? 'text-rose-700' : r.diff > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                          {r.diff === 0
                            ? bi('සම්පූර්ණ (0)', 'Balanced (0)')
                            : r.diff > 0
                              ? bi(`අතිරික්ත +${r.diff}`, `Surplus +${r.diff}`)
                              : bi(`හිඟ -${Math.abs(r.diff)}`, `Shortage -${Math.abs(r.diff)}`)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">{getCategoryLabel(r.est.category, lang)}</div>
                      <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/70 text-[11px]">
                        <div>Pharma: <b>{r.actualP}/{r.cadreP}</b></div>
                        <div>Disp: <b>{r.actualD}/{r.cadreD}</b></div>
                        <div>
                          {bi('මුළු:', 'Total:')} <b>{r.totalActual}/{r.totalCadre}</b>
                          {r.actualS > 0 && <span className="ml-1 text-amber-700">(🎓{r.actualS})</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table for Chart 01 */}
                <div className="hidden md:block overflow-x-auto pt-2">
                  <table className="w-full text-xs border-collapse border border-slate-200">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800">
                        <th className="p-2.5 text-left border border-slate-200">{bi('ආයතනය', 'Establishment')}</th>
                        <th className="p-2.5 text-left border border-slate-200">{bi('කාණ්ඩය', 'Category')}</th>
                        <th className="p-2.5 text-right border border-slate-200">{bi('Pharma (සිටින/අනුමත)', 'Pharma (Actual/Cadre)')}</th>
                        <th className="p-2.5 text-right border border-slate-200">{bi('Dispenser (සිටින/අනුමත)', 'Dispenser (Actual/Cadre)')}</th>
                        <th className="p-2.5 text-right border border-slate-200">{bi('මුළු (සිටින/අනුමත)', 'Total (Actual/Cadre)')}</th>
                        <th className="p-2.5 text-right border border-slate-200">{bi('වෙනස', 'Variance')}</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {analytics.stationRows.map((r) => (
                        <tr key={r.est.id} className="hover:bg-slate-50">
                          <td className="p-2.5 border border-slate-200 font-semibold text-slate-900">{r.est.name}</td>
                          <td className="p-2.5 border border-slate-200 text-slate-600">
                            {getCategoryLabel(r.est.category, lang)}
                          </td>
                          <td className="p-2.5 border border-slate-200 text-right">{r.actualP} / {r.cadreP}</td>
                          <td className="p-2.5 border border-slate-200 text-right">{r.actualD} / {r.cadreD}</td>
                          <td className="p-2.5 border border-slate-200 text-right font-bold">
                            {r.totalActual} / {r.totalCadre}
                            {r.actualS > 0 && (
                              <span className="ml-1 text-[10px] font-semibold text-amber-700">
                                (🎓{r.actualS})
                              </span>
                            )}
                          </td>
                          <td className={`p-2.5 border border-slate-200 text-right font-bold ${r.diff < 0 ? 'text-rose-700' : r.diff > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                            {r.diff === 0
                              ? bi('සම්පූර්ණ (0)', 'Balanced (0)')
                              : r.diff > 0
                                ? bi(`අතිරික්ත +${r.diff}`, `Surplus +${r.diff}`)
                                : bi(`හිඟ -${Math.abs(r.diff)}`, `Shortage -${Math.abs(r.diff)}`)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* CHART 2: Trade Distribution */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 sm:p-6 flex flex-col">
          <div className="mb-3">
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              {bi('02. කාර්ය මණ්ඩල වෘත්තීය ව්‍යාප්තිය (Trade Breakdown)', '02. Staff Distribution by Trade')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              {bi(
                'සමස්ත කාර්ය මණ්ඩලය ඖෂධවේදීන් (Pharmacists), ඖෂධ සංයෝජක (Dispensers) සහ පාඨමාලා හදාරන ශිෂ්‍යයින් (Students) අතර බෙදී ඇති අනුපාතය.',
                'Proportion of total personnel split across Pharmacists, Dispensers, and Students attending courses.'
              )}
            </p>
          </div>

          {!isPublicPreview && (
            <div className="relative w-full h-64 my-auto">
              <canvas ref={tradeCanvasRef} />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-8">
                <span className="text-[11px] font-medium text-slate-500">{bi('මුළු පිරිස', 'Total Staff')}</span>
                <span className="text-2xl font-bold text-slate-900 tabular-nums">{analytics.totalMembers}</span>
              </div>
            </div>
          )}

          <div className={`${isPublicPreview ? 'mt-1' : 'mt-4 pt-4 border-t border-slate-200'} text-xs text-slate-700 space-y-2.5 leading-relaxed`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900">{bi('විස්තරාත්මක පැහැදිලි කිරීම', 'Detailed Explanation')}</div>
              <button
                type="button"
                onClick={() => toggleDetail('trade')}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                {expandedDetails.trade ? bi('විස්තර සඟවන්න', 'Hide Details') : bi('විස්තර බලන්න', 'Show Details')}
                {expandedDetails.trade ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
            {expandedDetails.trade && (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 tabular-nums">
                  <div className="p-3 rounded-lg bg-cyan-50/60 border border-cyan-200">
                    <div className="font-bold text-cyan-900">
                      {bi('ඖෂධවේදීන් (Pharmacists)', 'Pharmacists')}: {analytics.pharms.length} ({analytics.pharmaPct}%)
                    </div>
                    <div className="text-slate-600 mt-1">
                      {bi('පිරිමි', 'Male')}: <b>{analytics.pharmaMale}</b> · {bi('කාන්තා', 'Female')}: <b>{analytics.pharmaFemale}</b>
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-indigo-50/60 border border-indigo-200">
                    <div className="font-bold text-indigo-900">
                      {bi('ඖෂධ සංයෝජක (Dispensers)', 'Dispensers')}: {analytics.disps.length} ({analytics.dispPct}%)
                    </div>
                    <div className="text-slate-600 mt-1">
                      {bi('පිරිමි', 'Male')}: <b>{analytics.dispMale}</b> · {bi('කාන්තා', 'Female')}: <b>{analytics.dispFemale}</b>
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200">
                    <div className="font-bold text-amber-900">
                      {bi('ශිෂ්‍ය / පාඨමාලා (Students)', 'Students (Course)')}: {analytics.students.length} ({analytics.studentPct}%)
                    </div>
                    <div className="text-slate-600 mt-1">
                      {bi('පිරිමි', 'Male')}: <b>{analytics.studentMale}</b> · {bi('කාන්තා', 'Female')}: <b>{analytics.studentFemale}</b>
                    </div>
                  </div>
                </div>
                <p className="text-slate-600">
                  {lang === 'si' ? (
                    <>• <b>RHQ SLAMC</b> සහ <b>KDU</b> ආයතනවල පාඨමාලා සඳහා සහභාගී වන සාමාජිකයින් ස්වයංක්‍රීයව <b>Student</b> යටතට ගණනය වේ. මුළු සාමාජිකයින්ගෙන් <b>{analytics.verifiedCount}</b> දෙනෙකුගේ දත්ත ඒකක In-Charge මඟින් තහවුරු කර ඇත.</>
                  ) : (
                    <>• Personnel attached to <b>RHQ SLAMC</b> or <b>KDU</b> courses are automatically classified under <b>Student</b>. Service records of <b>{analytics.verifiedCount}</b> members are currently verified by Unit In-Charge.</>
                  )}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* CHART 3: 2-Stage Difficult Service Compliance */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 sm:p-6 flex flex-col">
          <div className="mb-3">
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              {bi('03. දුෂ්කර සේවා අදියර 2 සම්පූර්ණ කිරීමේ ප්‍රගතිය', '03. 2-Stage Difficult Service Compliance')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              {bi(
                'සාමාජිකයින් කාර්ය මණ්ඩල අදියර සහ අංශ ප්‍රධානී (In-Charge) අදියර යන දුෂ්කර සේවා අවධි 2 සම්පූර්ණ කර ඇති ආකාරය.',
                'Progress across mandatory Staff and In-Charge difficult-station postings or spouse coverage.'
              )}
            </p>
          </div>

          {!isPublicPreview && (
            <div className="relative w-full h-64 my-auto">
              <canvas ref={diffCanvasRef} />
            </div>
          )}

          <div className={`${isPublicPreview ? 'mt-1' : 'mt-4 pt-4 border-t border-slate-200'} text-xs text-slate-700 space-y-2.5 leading-relaxed`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900">{bi('විස්තරාත්මක පැහැදිලි කිරීම', 'Detailed Explanation')}</div>
              <button
                type="button"
                onClick={() => toggleDetail('diff')}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                {expandedDetails.diff ? bi('විස්තර සඟවන්න', 'Hide Details') : bi('විස්තර බලන්න', 'Show Details')}
                {expandedDetails.diff ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
            {expandedDetails.diff && (
              <ul className="space-y-1.5 text-slate-600 tabular-nums">
                {lang === 'si' ? (
                  <>
                    <li>
                      • <b className="text-emerald-800">අදියර 2ම සම්පූර්ණ හෝ ආවරණයයි ({analytics.compliantTotal} දෙනෙක් - {analytics.compliantPct}%):</b> මෙම පිරිස අදියර 2ම නිම කර හෝ ස්වාමිපුරුෂයා මඟින් ආවරණය ලබා ඇති බැවින් සාමාන්‍ය ස්ථාන මාරු සඳහා සුදුසුකම් ලබයි.
                    </li>
                    <li>
                      • <b className="text-amber-800">අදියර 1ක් පමණක් සම්පූර්ණ ({analytics.stageStaffOnly + analytics.stageIcOnly} දෙනෙක්):</b> කාර්ය මණ්ඩල අදියර පමණක් නිම කළ <b>{analytics.stageStaffOnly}</b> දෙනෙකුට තවමත් <i>අංශ ප්‍රධානී (In-Charge) දුෂ්කර සේවය</i> ඉතිරිව ඇත.
                    </li>
                    <li>
                      • <b className="text-rose-800">අදියර 2ම ඉතිරි ({analytics.stageNone} දෙනෙක්):</b> ඉදිරි මාරු වටයේදී දුෂ්කර ප්‍රදේශ රෝහල්වල පුරප්පාඩු පිරවීම සඳහා මොවුන්ට ප්‍රමුඛතාවය හිමිවේ.
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      • <b className="text-emerald-800">Fully Compliant / Covered ({analytics.compliantTotal} staff - {analytics.compliantPct}%):</b> Completed both Staff &amp; In-Charge difficult stages or covered by husband; eligible for standard station transfers.
                    </li>
                    <li>
                      • <b className="text-amber-800">Single Stage Completed ({analytics.stageStaffOnly + analytics.stageIcOnly} staff):</b> <b>{analytics.stageStaffOnly}</b> members who completed Staff stage still owe their <i>In-Charge difficult posting</i>.
                    </li>
                    <li>
                      • <b className="text-rose-800">Both Stages Pending ({analytics.stageNone} staff):</b> Prioritized for filling upcoming vacancies at Difficult stations during the annual transfer cycle.
                    </li>
                  </>
                )}
              </ul>
            )}
          </div>
        </section>

        {/* CHART 4: Transfer Tenure Due & Applications */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 sm:p-6 flex flex-col">
          <div className="mb-3">
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              {bi('04. ස්ථාන මාරු සේවා කාල සුදුසුකම් සහ ඉල්ලුම්පත්', '04. Transfer Eligibility & Request Status')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              {bi(
                'සාමාන්‍ය ස්ථානවල වසර 3 සහ දුෂ්කර ස්ථානවල මාස 6 සම්පූර්ණ කළ පිරිස හා ඉල්ලුම්පත් තත්ත්වය.',
                'Personnel completing 3 yrs (Normal) or 6 mos (Difficult) alongside Transfer Board application decisions.'
              )}
            </p>
          </div>

          {!isPublicPreview && (
            <div className="relative w-full h-64 my-auto">
              <canvas ref={transferCanvasRef} />
            </div>
          )}

          <div className={`${isPublicPreview ? 'mt-1' : 'mt-4 pt-4 border-t border-slate-200'} text-xs text-slate-700 space-y-2.5 leading-relaxed`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900">{bi('විස්තරාත්මක පැහැදිලි කිරීම', 'Detailed Explanation')}</div>
              <button
                type="button"
                onClick={() => toggleDetail('transfer')}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                {expandedDetails.transfer ? bi('විස්තර සඟවන්න', 'Hide Details') : bi('විස්තර බලන්න', 'Show Details')}
                {expandedDetails.transfer ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
            {expandedDetails.transfer && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-slate-500">{bi('මාරුවීමට සුදුසු (Due):', 'Due for Transfer:')}</span>{' '}
                    <b className="text-amber-700">{analytics.dueMembers.length} {bi('දෙනෙක්', 'staff')}</b>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {bi(`ඉල්ලුම් කර ඇති: ${analytics.dueAppliedCount} · නොකළ: ${analytics.dueNotAppliedCount}`, `Applied: ${analytics.dueAppliedCount} · Not Applied: ${analytics.dueNotAppliedCount}`)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-slate-500">{bi('නිවසට ආසන්නතාව:', 'Home Proximity:')}</span>{' '}
                    <b className="text-teal-700">{analytics.atNearestHomeCount} {bi('දෙනෙක්', 'staff')}</b>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {bi(`නිවසට ආසන්න ස්ථානයේ සිටී (ඈතින්: ${analytics.awayFromHomeCount})`, `At nearest station (Away: ${analytics.awayFromHomeCount})`)}
                    </div>
                  </div>
                </div>
                <p className="text-slate-600 tabular-nums">
                  {lang === 'si' ? (
                    <>• ලැබී ඇති මුළු ඉල්ලුම්පත් <b>{analytics.requests.length}</b> න් <b>{analytics.approvedReqCount}</b> ක් මණ්ඩලය මඟින් අනුමත කර ඇති අතර, <b>{analytics.pendingReqCount}</b> ක් තීරණ අපේක්ෂිතව පවතී{analytics.rejectedOrDefCount > 0 ? ` (ප්‍රතික්ෂේප/කල් තැබූ: ${analytics.rejectedOrDefCount})` : ''}.</>
                  ) : (
                    <>• Out of <b>{analytics.requests.length}</b> transfer applications submitted, <b>{analytics.approvedReqCount}</b> have been approved by the board and <b>{analytics.pendingReqCount}</b> remain pending{analytics.rejectedOrDefCount > 0 ? ` (Rejected/Deferred: ${analytics.rejectedOrDefCount})` : ''}.</>
                  )}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* CHART 5: District Distribution */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 sm:p-6 flex flex-col">
          <div className="mb-3">
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              {bi('05. පදිංචි දිස්ත්‍රික්ක අනුව සාමාජික විසිරුම', '05. Member Distribution by Home District')}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              {bi(
                'සාමාජිකයින්ගේ ස්ථීර පදිංචි දිස්ත්‍රික්ක අනුව වැඩිම සිට අඩුම දක්වා ව්‍යාප්තිය.',
                'Geographic breakdown of permanent home districts ranked from highest to lowest.'
              )}
            </p>
          </div>

          {!isPublicPreview && (
            <div className="relative w-full h-64 my-auto">
              <canvas ref={districtCanvasRef} />
            </div>
          )}

          <div className={`${isPublicPreview ? 'mt-1' : 'mt-4 pt-4 border-t border-slate-200'} text-xs text-slate-700 space-y-2.5 leading-relaxed`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-slate-900">{bi('විස්තරාත්මක පැහැදිලි කිරීම', 'Detailed Explanation')}</div>
              <button
                type="button"
                onClick={() => toggleDetail('district')}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
              >
                {expandedDetails.district ? bi('විස්තර සඟවන්න', 'Hide Details') : bi('විස්තර බලන්න', 'Show Details')}
                {expandedDetails.district ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
            {expandedDetails.district && (
              <div className="space-y-2">
                <p className="text-slate-600 tabular-nums">
                  {lang === 'si' ? (
                    <>
                      • සාමාජිකයින් දිස්ත්‍රික්ක <b>{analytics.districtEntries.length}</b> ක පදිංචිව සිටී.{' '}
                      {analytics.districtEntries.length > 0 && (
                        <>
                          වැඩිම පිරිසක් පදිංචිව සිටින්නේ <b>{analytics.districtEntries[0][0]}</b> දිස්ත්‍රික්කයේ වන අතර එය{' '}
                          <b>{analytics.districtEntries[0][1]}</b> දෙනෙකි (
                          {analytics.totalMembers > 0
                            ? Math.round((analytics.districtEntries[0][1] / analytics.totalMembers) * 100)
                            : 0}
                          %).
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      • Staff reside across <b>{analytics.districtEntries.length}</b> districts.{' '}
                      {analytics.districtEntries.length > 0 && (
                        <>
                          The highest representation is from <b>{analytics.districtEntries[0][0]}</b> with{' '}
                          <b>{analytics.districtEntries[0][1]}</b> members (
                          {analytics.totalMembers > 0
                            ? Math.round((analytics.districtEntries[0][1] / analytics.totalMembers) * 100)
                            : 0}
                          %).
                        </>
                      )}
                    </>
                  )}
                </p>
                <p className="text-slate-600 tabular-nums">
                  {lang === 'si' ? (
                    <>• දැනට සාමාජිකයින් <b>{analytics.awayFromHomeCount}</b> දෙනෙකු තම පදිංචි නිවසට ආසන්නතම ආයතනයෙන් බැහැරව සේවය කරන බැවින් ස්ථාන මාරු මණ්ඩලයේදී ආසන්නතම රෝහල් සඳහා ඉල්ලීම් සලකා බලනු ලැබේ.</>
                  ) : (
                    <>• Currently <b>{analytics.awayFromHomeCount}</b> members serve away from their nearest home establishment and are eligible for home-proximity consideration.</>
                  )}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* CHART 6: 5-Year Retirement Forecast (Full Width) */}
        <section className="xl:col-span-2 rounded-xl bg-white border border-slate-200 p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-pink-700" />
                {bi('06. ඉදිරි වසර 5 තුළ විශ්‍රාම ගැනීමේ පුරෝකථනය (5-Year Retirement Forecast)', '06. 5-Year Retirement Forecast')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                {lang === 'si' ? (
                  <>සේවයට බැඳුණු දිනය මත පිරිමි සාමාජිකයින් <b>වසර 22</b> ක සහ කාන්තා සාමාජිකාවන් <b>වසර 20</b> ක සේවා කාලයකින් පසු විශ්‍රාම ගැනීමේ පදනම අනුව වාර්ෂික ගණනය.</>
                ) : (
                  <>Projected annual retirements from enlistment date based on <b>22 years (Male)</b> and <b>20 years (Female)</b> service rules.</>
                )}
              </p>
            </div>
            <div className="text-xs font-semibold text-slate-700 bg-pink-50 border border-pink-200 px-3 py-1.5 rounded-lg tabular-nums shrink-0">
              {bi('ඉදිරි වසර 5 මුළු විශ්‍රාම ගැනීම්', 'Total 5-Yr Retirements')}: <span className="text-pink-800 font-bold">{analytics.upcomingRetirees.length}</span>
            </div>
          </div>

          {!isPublicPreview && (
            <div className="relative w-full h-64 sm:h-72">
              <canvas ref={retireCanvasRef} />
            </div>
          )}

          <div className={isPublicPreview ? 'space-y-3' : 'mt-5 pt-4 border-t border-slate-200 space-y-3'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900">
                {bi('විස්තරාත්මක විශ්‍රාම විග්‍රහය සහ නාමලේඛනය', 'Detailed Retirement Analysis & Schedule')}
              </h4>
              <button
                type="button"
                onClick={() => toggleDetail('retire')}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-pink-900 transition-colors cursor-pointer"
              >
                {expandedDetails.retire
                  ? bi('විස්තර සඟවන්න', 'Hide Details')
                  : bi('විස්තර සහ නාමලේඛනය බලන්න', 'Show Analysis & Retirees List')}
                {expandedDetails.retire ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>

            {expandedDetails.retire && (
              <div className="space-y-3">
                <div className="text-xs text-slate-600 leading-relaxed tabular-nums space-y-1">
                  <p>
                    {lang === 'si' ? (
                      <>
                        • {analytics.curYear} සිට {analytics.curYear + 5} දක්වා කාලය තුළ සාමාජිකයින් <b>{analytics.upcomingRetirees.length}</b> දෙනෙකු විශ්‍රාම ගැනීමට නියමිතය.
                        {analytics.peakRetireCount > 0 && (
                          <> වැඩිම විශ්‍රාම ගැනීම් ප්‍රමාණයක් <b>{analytics.peakRetireYear}</b> වසරේදී (සාමාජිකයින් <b>{analytics.peakRetireCount}</b>) වාර්තා වේ.</>
                        )}
                      </>
                    ) : (
                      <>
                        • Between {analytics.curYear} and {analytics.curYear + 5}, <b>{analytics.upcomingRetirees.length}</b> members are scheduled to retire.
                        {analytics.peakRetireCount > 0 && (
                          <> Peak retirement year is <b>{analytics.peakRetireYear}</b> with <b>{analytics.peakRetireCount}</b> retirees.</>
                        )}
                      </>
                    )}
                  </p>
                  <p>
                    {lang === 'si' ? (
                      <>• සෑම විශ්‍රාමික සාමාජිකයෙකුටම නියමිත විශ්‍රාම දිනයට <b>මාස 06 කට පෙර</b> විශ්‍රාම පූර්ව නිවාඩු (Pre-Retirement Leave) හිමිවන බැවින් ආදේශක පත්වීම් කලින් සැලසුම් කිරීමට මෙය උපකාරී වේ.</>
                    ) : (
                      <>• Each retiree is eligible for <b>6 months of pre-retirement leave</b> prior to their final date, helping plan replacement postings in advance.</>
                    )}
                  </p>
                  {analytics.missingEnlistCount > 0 && (
                    <p className="text-amber-800 font-medium">
                      {bi(
                        `• සටහන: සේවයට බැඳුණු දිනය ඇතුළත් කර නොමැති සාමාජිකයින් ${analytics.missingEnlistCount} දෙනෙකු සිටී.`,
                        `• Note: ${analytics.missingEnlistCount} members do not yet have an enlistment date recorded.`
                      )}
                    </p>
                  )}
                </div>

                {analytics.upcomingRetirees.length > 0 && (
                  <>
                    {/* Mobile Cards for Retirees */}
                    <div className="md:hidden space-y-2 pt-1 tabular-nums">
                      {analytics.upcomingRetirees.map((item) => {
                        const m = item.member;
                        const est = getEstablishment(db, m.unitId, lang);
                        return (
                          <div key={m.armyNo} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-bold text-slate-900">{getRankName(m.rank)} {m.name}</div>
                                <div className="text-[11px] text-slate-500">{m.armyNo} · {m.trade} · {est.name}</div>
                              </div>
                              <span className="font-bold text-pink-800 shrink-0">{item.retireYear}</span>
                            </div>
                            <div className="text-[11px] text-slate-600">
                              {m.gender === 'Female' ? bi('කාන්තා (වසර 20)', 'Female (20 yrs)') : bi('පිරිමි (වසර 22)', 'Male (22 yrs)')}
                            </div>
                            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200/70 text-[11px]">
                              <div><span className="text-slate-500">{bi('පූර්ව නිවාඩු:', 'Pre-Leave:')}</span> <b className="text-amber-800">{item.pensionLeaveStartStr}</b></div>
                              <div><span className="text-slate-500">{bi('විශ්‍රාම දිනය:', 'Retire:')}</span> <b className="text-slate-900">{item.retireDateStr}</b></div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Table for Retirees */}
                    <div className="hidden md:block overflow-x-auto pt-1">
                      <table className="w-full text-xs border-collapse border border-slate-200">
                        <thead>
                          <tr className="bg-slate-100 text-slate-800">
                            <th className="p-2.5 text-left border border-slate-200">{bi('විශ්‍රාම වසර', 'Retire Year')}</th>
                            <th className="p-2.5 text-left border border-slate-200">{bi('Service No & නම', 'Service No & Name')}</th>
                            <th className="p-2.5 text-left border border-slate-200">{bi('වෘත්තිය', 'Trade')}</th>
                            <th className="p-2.5 text-left border border-slate-200">{bi('වත්මන් ස්ථානය', 'Current Station')}</th>
                            <th className="p-2.5 text-left border border-slate-200">{bi('සේවා කාල නීතිය', 'Service Rule')}</th>
                            <th className="p-2.5 text-left border border-slate-200">{bi('විශ්‍රාම පූර්ව නිවාඩු', 'Pre-Retirement Leave')}</th>
                            <th className="p-2.5 text-left border border-slate-200">{bi('නියමිත විශ්‍රාම දිනය', 'Retirement Date')}</th>
                          </tr>
                        </thead>
                        <tbody className="tabular-nums">
                          {analytics.upcomingRetirees.map((item) => {
                            const m = item.member;
                            const est = getEstablishment(db, m.unitId, lang);
                            return (
                              <tr key={m.armyNo} className="hover:bg-slate-50">
                                <td className="p-2.5 border border-slate-200 font-bold text-pink-800">{item.retireYear}</td>
                                <td className="p-2.5 border border-slate-200">
                                  <b>{m.armyNo}</b> · {getRankName(m.rank)} {m.name}
                                </td>
                                <td className="p-2.5 border border-slate-200">{m.trade}</td>
                                <td className="p-2.5 border border-slate-200">{est.name}</td>
                                <td className="p-2.5 border border-slate-200">
                                  {m.gender === 'Female' ? bi('කාන්තා (වසර 20)', 'Female (20 yrs)') : bi('පිරිමි (වසර 22)', 'Male (22 yrs)')}
                                </td>
                                <td className="p-2.5 border border-slate-200 text-amber-800 font-medium">{item.pensionLeaveStartStr}</td>
                                <td className="p-2.5 border border-slate-200 font-bold text-slate-900">{item.retireDateStr}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        {/* CHART 6: Special Postings & Leaves (Full Width) */}
        <section className="xl:col-span-2 rounded-xl bg-white border border-slate-200 p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900">
                {bi('07. විශේෂ සේවා ස්ථානගත කිරීම්, ප්‍රසූත නිවාඩු සහ විශ්‍රාම පූර්ව නිවාඩු', '07. Special Postings, Maternity & Pre-Retirement Leaves')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                {bi(
                  'පාඨමාලා (Course), විදේශ සේවා (Overseas), ප්‍රසූත නිවාඩු (Maternity Leave), විශ්‍රාම පූර්ව නිවාඩු සහ වයස අවුරුදු 3ට අඩු දරුවන් සිටින මව්වරුන්ගේ සංඛ්‍යාලේඛන.',
                  'Overview of members on Training Courses, Overseas Missions, active Maternity Leave, Pre-Retirement Leave, and mothers with children under 3 years.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => toggleDetail('leaves')}
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-blue-900 transition-colors cursor-pointer shrink-0"
            >
              {expandedDetails.leaves ? bi('විස්තර සඟවන්න', 'Hide Details') : bi('විස්තර බලන්න', 'Show Details')}
              {expandedDetails.leaves ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          {!isPublicPreview && (
            <div className="relative w-full h-60">
              <canvas ref={leavesCanvasRef} />
            </div>
          )}

          {expandedDetails.leaves && (
            <div className={`${isPublicPreview ? 'mt-2' : 'mt-5 pt-4 border-t border-slate-200'} grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs leading-relaxed`}>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-bold text-blue-900 mb-1">
                  {bi('පාඨමාලා / ශිෂ්‍ය (Course)', 'Courses / Students')}: {analytics.courseMembers.length}
                </div>
                <p className="text-slate-600 mb-1.5">
                  {bi('RHQ SLAMC, KDU හෝ පුහුණු පාඨමාලා සඳහා සහභාගී වන Student සාමාජිකයින් (මාරු කාල සීමාවට යටත් නොවේ).', 'Student members attending RHQ SLAMC, KDU, or training courses (exempt from tenure countdown).')}
                </p>
                {analytics.courseMembers.length > 0 ? (
                  <ul className="space-y-0.5 text-slate-800 font-medium">
                    {analytics.courseMembers.map((m) => (
                      <li key={m.armyNo}>
                        • {m.armyNo} {m.name} <span className="text-slate-500">({getEstablishment(db, m.unitId, lang).name})</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-slate-400">{bi('දැනට 0 කි', 'Currently 0')}</span>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-bold text-violet-900 mb-1">
                  {bi('විදේශ සේවා (Overseas)', 'Overseas')}: {analytics.overseasMembers.length}
                </div>
                <p className="text-slate-600 mb-1.5">
                  {bi('UNMISS, GSF HAITY වැනි විදේශ සේවා හා මෙහෙයුම් සඳහා පිටත්ව සිටින සාමාජිකයින්.', 'Personnel deployed on UNMISS, GSF HAITY, or other overseas missions.')}
                </p>
                {analytics.overseasMembers.length > 0 ? (
                  <ul className="space-y-0.5 text-slate-800 font-medium">
                    {analytics.overseasMembers.map((m) => (
                      <li key={m.armyNo}>
                        • {m.armyNo} {m.name} <span className="text-slate-500">({getEstablishment(db, m.unitId, lang).name})</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-slate-400">{bi('දැනට 0 කි', 'Currently 0')}</span>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-bold text-pink-900 mb-1">
                  {bi('ප්‍රසූත නිවාඩු / මව්වරු', 'Maternity / Mothers (<3y)')}: {analytics.maternityMembers.length} / {analytics.under3Mothers.length}
                </div>
                <p className="text-slate-600 mb-1.5">
                  {bi('වයස අවුරුදු 3ට අඩු දරුවන් සිටින මව්වරුන් දුෂ්කර සේවා මාරුවීම්වලින් නිදහස් වේ.', 'Mothers with children under age 3 are exempt from difficult-station transfers.')}
                </p>
                {analytics.under3Mothers.length > 0 ? (
                  <ul className="space-y-0.5 text-slate-800 font-medium">
                    {analytics.under3Mothers.map((m) => (
                      <li key={m.armyNo}>• {m.armyNo} {m.name}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-slate-400">{bi('දැනට 0 කි', 'Currently 0')}</span>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-bold text-amber-900 mb-1">
                  {bi('විශ්‍රාම පූර්ව නිවාඩු', 'Pre-Retirement Leave')}: {analytics.pensionLeaveMembers.length}
                </div>
                <p className="text-slate-600 mb-1.5">
                  {bi('විශ්‍රාම දිනයට මාස 6 කට පෙර සිට විශ්‍රාම පූර්ව නිවාඩු ලබන පිරිස.', 'Staff within 6 months of retirement currently on pre-retirement leave.')}
                </p>
                {analytics.pensionLeaveMembers.length > 0 ? (
                  <ul className="space-y-0.5 text-slate-800 font-medium">
                    {analytics.pensionLeaveMembers.map((m) => {
                      const r = calcRetirementInfo(m);
                      return (
                        <li key={m.armyNo}>• {m.armyNo} {m.name} ({r.retireDateStr})</li>
                      );
                    })}
                  </ul>
                ) : (
                  <span className="text-slate-400">{bi('දැනට 0 කි', 'Currently 0')}</span>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

interface KpiCardProps {
  icon: React.ReactNode;
  label: string;
  value: number;
  sub: string;
  accent: string;
}

const KpiCard: React.FC<KpiCardProps> = ({ icon, label, value, sub, accent }) => (
  <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col justify-between">
    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600">
      <span className="truncate">{label}</span>
      <span className="shrink-0">{icon}</span>
    </div>
    <div className={`text-2xl sm:text-3xl font-bold mt-2 tabular-nums ${accent}`}>{value}</div>
    <div className="text-[11px] text-slate-500 mt-1 tabular-nums">{sub}</div>
  </div>
);
