import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArcElement,
  Chart,
  ChartConfiguration,
  DoughnutController,
  Legend,
  PieController,
  Tooltip,
} from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import { PieChart } from 'lucide-react';
import { Member, StationCategory, SystemDatabase } from '../types';
import {
  calcDuration,
  calcFullServiceRecord,
  formatEstablishmentName,
  getCategoryLabel,
  getEstablishment,
  isUserInCharge,
  sortStationHistoryChronologically,
} from '../utils/calculations';
import { useLanguage } from '../utils/i18n';

Chart.register(PieController, DoughnutController, ArcElement, Tooltip, Legend, ChartDataLabels);

interface MemberServiceChartProps {
  db: SystemDatabase;
  member: Member;
  onOpenHistory: (armyNo: string) => void;
}

interface StationSlice {
  label: string;
  category: StationCategory;
  capacity: 'Staff' | 'In-Charge';
  fromDate: string;
  toDate: string;
  isCurrent: boolean;
  months: number;
  durationText: string;
  color: string;
}

const SLICE_PALETTE = [
  '#1b4332', // deep forest green
  '#0284c7', // sky blue
  '#e11d48', // crimson rose
  '#d97706', // warm amber
  '#7c3aed', // violet
  '#0d9488', // teal
  '#2563eb', // royal blue
  '#ea580c', // orange
  '#059669', // emerald
  '#db2777', // pink
  '#4f46e5', // indigo
  '#65a30d', // lime green
];

export const MemberServiceChart: React.FC<MemberServiceChartProps> = ({
  db,
  member,
  onOpenHistory,
}) => {
  const { lang, bi } = useLanguage();
  const [chartMode, setChartMode] = useState<'stations' | 'categories'>('stations');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const curEst = getEstablishment(db, member.unitId, lang);
  const srv = calcFullServiceRecord(db, member, lang);
  const isIc = isUserInCharge(db, member.armyNo);

  const formatMonths = (totalMonths: number) => {
    const y = Math.floor(totalMonths / 12);
    const m = totalMonths % 12;
    const yrUnit = lang === 'si' ? 'වසර' : y === 1 ? 'yr' : 'yrs';
    const moUnit = lang === 'si' ? 'මාස' : m === 1 ? 'mo' : 'mos';
    return `${y > 0 ? `${y} ${yrUnit} ` : ''}${m} ${moUnit}`;
  };

  // Build individual station slices chronologically (past history -> current)
  const stationSlices = useMemo<StationSlice[]>(() => {
    const list: StationSlice[] = [];

    // Past station history entries ordered from earliest year to most recent
    const sortedHistory = sortStationHistoryChronologically(member.stationHistory || []);
    sortedHistory.forEach((h, idx) => {
      const dur = calcDuration(h.fromDate, h.toDate, lang);
      if (dur.totalMonths > 0) {
        const paletteColor =
          h.category === 'Difficult' && idx === 0
            ? '#f43f5e'
            : SLICE_PALETTE[(idx + 1) % SLICE_PALETTE.length];
        list.push({
          label: formatEstablishmentName(h.stationName, lang),
          category: h.category,
          capacity: h.capacity,
          fromDate: h.fromDate,
          toDate: h.toDate,
          isCurrent: false,
          months: dur.totalMonths,
          durationText: dur.text,
          color: paletteColor,
        });
      }
    });

    // Current station appended at the end (Present)
    const curDur = calcDuration(member.postDate, null, lang);
    if (member.postDate && curDur.totalMonths > 0) {
      list.push({
        label: curEst.name,
        category: curEst.category,
        capacity: isIc ? 'In-Charge' : 'Staff',
        fromDate: member.postDate,
        toDate: bi('වර්තමානය', 'Present'),
        isCurrent: true,
        months: curDur.totalMonths,
        durationText: curDur.text,
        color: curEst.category === 'Difficult' ? '#e11d48' : '#1b4332',
      });
    }

    return list;
  }, [member, curEst.name, curEst.category, isIc, lang, bi]);

  // Build category summary slices
  const categorySlices = useMemo(() => {
    let diffStaffMonths = 0;
    let diffIcMonths = 0;
    let normalMonths = 0;
    let courseMonths = 0;
    let overseasMonths = 0;

    stationSlices.forEach((s) => {
      if (s.category === 'Difficult') {
        if (s.capacity === 'In-Charge') diffIcMonths += s.months;
        else diffStaffMonths += s.months;
      } else if (s.category === 'Course') {
        courseMonths += s.months;
      } else if (s.category === 'Overseas') {
        overseasMonths += s.months;
      } else {
        normalMonths += s.months;
      }
    });

    const items = [
      {
        label: bi('සාමාන්‍ය සේවා ස්ථාන (Normal)', 'Normal Duty Stations'),
        months: normalMonths,
        color: '#0284c7',
      },
      {
        label: bi('දුෂ්කර සේවා - Staff (අදියර 1)', 'Difficult - Staff (Stage 1)'),
        months: diffStaffMonths,
        color: '#e11d48',
      },
      {
        label: bi('දුෂ්කර සේවා - In-Charge (අදියර 2)', 'Difficult - In-Charge (Stage 2)'),
        months: diffIcMonths,
        color: '#9f1239',
      },
      {
        label: bi('පාඨමාලා / පුහුණු (Course)', 'Courses / Training'),
        months: courseMonths,
        color: '#d97706',
      },
      {
        label: bi('විදේශ සේවා (Overseas)', 'Overseas Missions'),
        months: overseasMonths,
        color: '#7c3aed',
      },
    ].filter((it) => it.months > 0);

    return items;
  }, [stationSlices, bi]);

  const totalMonths = useMemo(
    () => stationSlices.reduce((acc, s) => acc + s.months, 0),
    [stationSlices]
  );

  // Render Chart.js Pie / Doughnut chart
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || totalMonths === 0) return;

    const isStationMode = chartMode === 'stations';
    const activeData = isStationMode ? stationSlices : categorySlices;
    const labels = activeData.map((d) => d.label);
    const values = activeData.map((d) => d.months);
    const colors = activeData.map((d) => d.color);

    const config: ChartConfiguration<'doughnut'> = {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderColor: '#ffffff',
            borderWidth: 2.5,
            hoverOffset: 8,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: isStationMode ? '44%' : '50%',
        plugins: {
          legend: {
            display: false,
          },
          tooltip: {
            backgroundColor: 'rgba(15, 23, 42, 0.94)',
            padding: 12,
            titleFont: { size: 12, weight: 'bold' },
            bodyFont: { size: 11 },
            callbacks: {
              label: (ctx) => {
                const idx = ctx.dataIndex;
                const months = Number(ctx.raw || 0);
                const pct = totalMonths > 0 ? ((months / totalMonths) * 100).toFixed(1) : '0';
                const dur = formatMonths(months);
                if (isStationMode) {
                  const s = stationSlices[idx];
                  const cat = getCategoryLabel(s.category, lang);
                  const cap =
                    s.capacity === 'In-Charge'
                      ? bi('අංශ ප්‍රධානී (In-Charge)', 'In-Charge')
                      : bi('කාර්ය මණ්ඩල (Staff)', 'Staff');
                  return [
                    ` ${bi('කාලසීමාව', 'Duration')}: ${dur} (${pct}%)`,
                    ` ${bi('කාණ්ඩය', 'Category')}: ${cat} · ${cap}`,
                    ` ${bi('කාලවකවානුව', 'Period')}: ${s.fromDate} → ${s.toDate}`,
                  ];
                }
                return ` ${dur} (${pct}%)`;
              },
            },
          },
          datalabels: {
            color: '#ffffff',
            font: { weight: 'bold', size: 11 },
            formatter: (val: number) => {
              const pct = totalMonths > 0 ? (val / totalMonths) * 100 : 0;
              if (pct < 7) return '';
              return `${Math.round(pct)}%`;
            },
          },
        },
      },
    };

    const chart = new Chart(canvas, config);
    return () => chart.destroy();
  }, [chartMode, stationSlices, categorySlices, totalMonths, lang, bi]);

  const enlistDur = member.enlistDate ? calcDuration(member.enlistDate, null, lang) : null;

  return (
    <div className="pt-3 border-t border-slate-200 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <PieChart className="w-4 h-4 text-[#1b4332]" />
          <h5 className="text-xs sm:text-sm font-bold text-slate-900">
            {bi('සේවා ඉතිහාස විස්තර වෘත්ත ප්‍රස්තාරය (Service History Breakdown)', 'Personal Service History Breakdown Chart')}
          </h5>
        </div>

        <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setChartMode('stations')}
            className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              chartMode === 'stations'
                ? 'bg-[#1b4332] text-white shadow-xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            {bi('ස්ථාන අනුව', 'By Station')}
          </button>
          <button
            type="button"
            onClick={() => setChartMode('categories')}
            className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              chartMode === 'categories'
                ? 'bg-[#1b4332] text-white shadow-xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            {bi('කාණ්ඩ අනුව', 'By Category')}
          </button>
        </div>
      </div>

      {totalMonths === 0 ? (
        <div className="p-4 rounded-lg bg-slate-50 border border-dashed border-slate-300 text-center space-y-2">
          <p className="text-xs text-slate-600">
            {bi(
              'වත්මන් ස්ථානයට පැමිණි දිනය හෝ පෙර සේවා ස්ථාන ඉතිහාසය ඇතුළත් කළ පසු ඔබගේ විස්තරාත්මක සේවා ඉතිහාස වෘත්ත ප්‍රස්තාරය මෙහි දිස්වේ.',
              'Your detailed service history pie chart will appear here once your current posted date or previous duty stations are recorded.'
            )}
          </p>
          <button
            type="button"
            onClick={() => onOpenHistory(member.armyNo)}
            className="px-3 py-1.5 rounded-lg bg-[#1b4332] text-white text-xs font-semibold cursor-pointer"
          >
            {bi('+ සේවා ඉතිහාසය එක් කරන්න', '+ Add Service History')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Doughnut Chart with Center Total */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="relative w-full max-w-[260px] h-[240px]">
              <canvas ref={canvasRef} />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {bi('සටහන් සේවය', 'Recorded')}
                </span>
                <span className="text-sm font-extrabold text-slate-900 tabular-nums mt-0.5 leading-tight">
                  {formatMonths(totalMonths)}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                  {stationSlices.length} {bi('ස්ථාන', stationSlices.length === 1 ? 'station' : 'stations')}
                </span>
              </div>
            </div>
            {enlistDur && member.enlistDate && (
              <div className="mt-2 text-[11px] text-slate-600 text-center tabular-nums">
                {bi('මුළු යුද හමුදා සේවය (බැඳුණු දින සිට):', 'Total Enlisted Service:')}{' '}
                <b className="text-slate-900">{enlistDur.text}</b>
              </div>
            )}
          </div>

          {/* Detailed Legend & Breakdown Table */}
          <div className="lg:col-span-7 space-y-2">
            {chartMode === 'stations' ? (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden bg-white">
                {stationSlices.map((s, idx) => {
                  const pct = totalMonths > 0 ? ((s.months / totalMonths) * 100).toFixed(1) : '0';
                  return (
                    <div
                      key={`${s.label}-${idx}`}
                      className={`p-2.5 flex items-start justify-between gap-3 text-xs ${
                        s.isCurrent ? 'bg-emerald-50/40' : ''
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-sm shrink-0 mt-0.5"
                          style={{ backgroundColor: s.color }}
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">
                            {s.label}{' '}
                            {s.isCurrent && (
                              <span className="ml-1 text-[10px] font-semibold text-emerald-700">
                                ({bi('වත්මන්', 'Current')})
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                            {s.fromDate} → {s.toDate} · {getCategoryLabel(s.category, lang)} ·{' '}
                            {s.capacity === 'In-Charge'
                              ? bi('අංශ ප්‍රධානී', 'In-Charge')
                              : bi('කාර්ය මණ්ඩල', 'Staff')}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="font-bold text-slate-900">{s.durationText}</div>
                        <div className="text-[11px] font-semibold text-slate-500">{pct}%</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden bg-white">
                {categorySlices.map((c) => {
                  const pct = totalMonths > 0 ? ((c.months / totalMonths) * 100).toFixed(1) : '0';
                  return (
                    <div key={c.label} className="p-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-sm shrink-0"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="font-semibold text-slate-900 truncate">{c.label}</span>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <span className="font-bold text-slate-900">{formatMonths(c.months)}</span>{' '}
                        <span className="text-slate-500 font-semibold">({pct}%)</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quick KPI strip for difficult vs normal */}
            <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums">
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-center">
                <div className="text-rose-800 font-semibold">{bi('දුෂ්කර සේවය', 'Difficult')}</div>
                <div className="font-bold text-rose-950 mt-0.5">{srv.diffText}</div>
              </div>
              <div className="p-2 rounded-lg bg-sky-50 border border-sky-200 text-center">
                <div className="text-sky-800 font-semibold">{bi('සාමාන්‍ය සේවය', 'Normal')}</div>
                <div className="font-bold text-sky-950 mt-0.5">{srv.normText}</div>
              </div>
              <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-center">
                <div className="text-emerald-800 font-semibold">{bi('මුළු ස්ථාන', 'Total Stations')}</div>
                <div className="font-bold text-emerald-950 mt-0.5">
                  {stationSlices.length} {bi('ක්', '')}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
