import React, { useState, useEffect, useMemo } from 'react';
import { StorageService } from '../services/storage';
import { CurrentUser, AIEmployeeEvaluation } from '../types';
import { formatRupiah, formatNumber, formatDateIndo, roleLabels } from '../utils/formatters';
import {
  DEFAULT_PERFORMANCE_TARGETS,
  EmployeePerformanceResult,
  PerformanceGrade,
  PerformanceTargets,
  evaluateStorePerformanceIndex,
  loadPerformanceTargets,
  savePerformanceTargets,
  scoreToGrade,
} from '../utils/performanceIndex';
import {
  Trophy,
  Target,
  BarChart3,
  Sparkles,
  Bot,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  X,
  Lightbulb,
  ChevronRight,
  ThumbsUp,
  Calendar,
  SlidersHorizontal,
  RotateCcw,
} from 'lucide-react';

interface IndexPerformaViewProps {
  currentUser: CurrentUser;
  onBackToDashboard: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const GRADE_STYLE: Record<PerformanceGrade, string> = {
  'A+': 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
  A: 'bg-[#25F4EE]/15 text-[#25F4EE] border-[#25F4EE]/40',
  B: 'bg-blue-500/15 text-blue-300 border-blue-400/40',
  C: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
  D: 'bg-rose-500/15 text-rose-300 border-rose-400/40',
};

const BAR_COLOR: Record<PerformanceGrade, string> = {
  'A+': 'bg-emerald-400',
  A: 'bg-[#25F4EE]',
  B: 'bg-blue-400',
  C: 'bg-amber-400',
  D: 'bg-rose-500',
};

function formatMetricValue(val: number, unit: string): string {
  if (unit === 'Rp') return formatRupiah(val);
  if (unit === '%') return `${val.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;
  return `${val.toLocaleString('id-ID', { maximumFractionDigits: 1 })} ${unit}`;
}

export const IndexPerformaView: React.FC<IndexPerformaViewProps> = ({
  currentUser,
  onNotify,
}) => {
  const [selectedEvaluation, setSelectedEvaluation] = useState<AIEmployeeEvaluation | null>(null);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [evaluatingEmployeeName, setEvaluatingEmployeeName] = useState<string>('');
  const [aiError, setAiError] = useState<string | null>(null);
  const [cachedEvaluations, setCachedEvaluations] = useState<Record<string, AIEmployeeEvaluation>>({});
  const [refreshTick, setRefreshTick] = useState(0);

  const [roleFilter, setRoleFilter] = useState<'all' | 'host' | 'admin' | 'steam'>('all');
  const [showTargetConfig, setShowTargetConfig] = useState(false);
  const [targets, setTargets] = useState<PerformanceTargets>(() =>
    loadPerformanceTargets(currentUser.storeId)
  );

  useEffect(() => {
    setTargets(loadPerformanceTargets(currentUser.storeId));
  }, [currentUser.storeId]);

  useEffect(() => {
    const unsub = StorageService.subscribe(() => setRefreshTick((t) => t + 1));
    return () => unsub();
  }, [currentUser.storeId]);

  const employees = useMemo(
    () => StorageService.getEmployees(currentUser.storeId),
    [currentUser.storeId, refreshTick]
  );
  const attendance = useMemo(
    () => StorageService.getAttendance(currentUser.storeId),
    [currentUser.storeId, refreshTick]
  );
  const sales = useMemo(
    () => StorageService.getSales(currentUser.storeId),
    [currentUser.storeId, refreshTick]
  );
  const returns = useMemo(
    () => StorageService.getReturns(currentUser.storeId),
    [currentUser.storeId, refreshTick]
  );
  const steamSortir = useMemo(
    () => StorageService.getSteamSortir(currentUser.storeId),
    [currentUser.storeId, refreshTick]
  );
  const store = useMemo(
    () => StorageService.getStoreById(currentUser.storeId),
    [currentUser.storeId, refreshTick]
  );

  const storeEvaluation = useMemo(() => {
    return evaluateStorePerformanceIndex({
      employees,
      attendance,
      sales,
      returns,
      steamSortir,
      store,
      targets,
    });
  }, [employees, attendance, sales, returns, steamSortir, store, targets]);

  const filteredEmployees = useMemo(() => {
    if (roleFilter === 'all') return storeEvaluation.employees;
    if (roleFilter === 'host') return storeEvaluation.employees.filter((e) => e.isHost);
    if (roleFilter === 'admin') return storeEvaluation.employees.filter((e) => e.isAdmin);
    return storeEvaluation.employees.filter((e) => e.isSteam);
  }, [storeEvaluation.employees, roleFilter]);

  const handleUpdateTarget = (key: keyof PerformanceTargets, value: number) => {
    const next: PerformanceTargets = {
      ...targets,
      [key]: value > 0 ? value : DEFAULT_PERFORMANCE_TARGETS[key],
    };
    setTargets(next);
    savePerformanceTargets(currentUser.storeId, next);
  };

  const handleResetTargets = () => {
    const reset = { ...DEFAULT_PERFORMANCE_TARGETS };
    setTargets(reset);
    savePerformanceTargets(currentUser.storeId, reset);
    if (onNotify) {
      onNotify('Standar target Nilai B dikembalikan ke pengaturan default.', 'info');
    }
  };

  // Call Server AI Evaluation Endpoint
  const handleEvaluateEmployeeAI = async (item: EmployeePerformanceResult) => {
    setIsEvaluating(true);
    setEvaluatingEmployeeName(item.emp.name);
    setAiError(null);

    try {
      const kpiSummary = item.roleIndices.map((ri) => ({
        role: ri.roleLabel,
        roleScore: ri.score,
        roleGrade: ri.grade,
        metrics: ri.metrics.map((m) => ({
          indikator: m.label,
          capaianTotal: formatMetricValue(m.rawActual, m.unit),
          rataRataSebulan: formatMetricValue(m.monthlyActual, m.unit),
          standarNilaiB: formatMetricValue(m.targetBMonthly, m.unit),
          skorIndeks: m.score,
          grade: m.grade,
        })),
      }));

      const payload = {
        employeeData: {
          id: item.emp.id,
          name: item.emp.name,
          roles: item.emp.roles,
          salaryType: item.emp.salaryType,
          registeredDate: item.registeredDate,
          daysActiveSinceRegistration: item.daysActive,
          monthsActiveEquivalent: item.monthsActive,
          isPartialMonthProRata: item.isPartialMonth,
          overallIndexScore: item.overallScore,
          overallGrade: item.overallGrade,
          totalShifts: item.totalShifts,
          totalHours: item.totalHours,
          totalDaysWorked: item.totalDays,
          totalOmzet: item.totalOmzet,
          totalPcs: item.totalPcs,
          totalPackages: item.totalPackages,
          steamPcs: item.steamPcs,
          ukurPcs: item.ukurPcs,
          returnRatePercentage: item.returnRatePct,
          kpiBreakdown: kpiSummary,
        },
        storeContext: {
          storeName: currentUser.storeName,
          storeOverallIndexScore: storeEvaluation.overallScore,
          storeOverallGrade: storeEvaluation.overallGrade,
          totalSalesRecorded: sales.length,
          totalReturnsRecorded: returns.length,
          gradingScale: 'A+ (>=90), A (80-89), B (70-79, standar baseline = 75), C (60-69), D (<60)',
        },
      };

      const res = await fetch('/api/ai/evaluate-employee', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const result = await res.json().catch(() => null);

      if (!res.ok || !result || result.success === false) {
        const errorMsg = result?.error || 'Gagal menghubungi AI Server';
        setAiError(errorMsg);
        if (onNotify) {
          onNotify(errorMsg, 'error');
        }
        return;
      }

      const rawEval = result?.data ?? result;
      const evaluation: AIEmployeeEvaluation = {
        employeeId: String(rawEval?.employeeId || item.emp.id),
        employeeName: String(rawEval?.employeeName || item.emp.name),
        overallScore:
          typeof rawEval?.overallScore === 'number' ? rawEval.overallScore : item.overallScore,
        performanceGrade: String(rawEval?.performanceGrade || item.overallGrade),
        efficiencyRating: {
          productivity: Number(rawEval?.efficiencyRating?.productivity ?? 0),
          salesContribution: Number(rawEval?.efficiencyRating?.salesContribution ?? 0),
          discipline: Number(rawEval?.efficiencyRating?.discipline ?? 0),
          qualityControl: Number(rawEval?.efficiencyRating?.qualityControl ?? 0),
        },
        summary: String(rawEval?.summary || ''),
        strengths: Array.isArray(rawEval?.strengths) ? rawEval.strengths : [],
        areasForImprovement: Array.isArray(rawEval?.areasForImprovement)
          ? rawEval.areasForImprovement
          : [],
        actionableRecommendations: Array.isArray(rawEval?.actionableRecommendations)
          ? rawEval.actionableRecommendations
          : [],
        suggestedShiftStrategy: String(rawEval?.suggestedShiftStrategy || ''),
        evaluatedAt: rawEval?.evaluatedAt || new Date().toISOString(),
      };

      setSelectedEvaluation(evaluation);
      setCachedEvaluations((prev) => ({ ...prev, [item.emp.id]: evaluation }));

      if (onNotify) {
        onNotify(`Evaluasi AI untuk ${item.emp.name} berhasil dihasilkan!`, 'success');
      }
    } catch (err: any) {
      const errorMsg = err?.message || 'Gagal menghubungi AI Server. Periksa koneksi internet Anda.';
      setAiError(errorMsg);
      if (onNotify) {
        onNotify(errorMsg, 'error');
      }
    } finally {
      setIsEvaluating(false);
      setEvaluatingEmployeeName('');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-3.5 sm:space-y-4 text-white font-sans">
      {/* Quick AI & Settings Action Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#161823] p-3 sm:p-4 rounded-3xl border border-[#25F4EE]/30 shadow-xl">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-400/30">
            <Trophy className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-black text-white">
              Analisis Indeks Performa (Skala A+ / A / B / C / D)
            </div>
            <div className="text-[11px] text-zinc-400">
              Dihitung pro-rata sejak tanggal akun didaftarkan · Acuan standar Nilai B = 75
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTargetConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white/5 hover:bg-white/10 text-zinc-200 border border-white/15 text-xs font-bold transition cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#25F4EE]" />
            <span>Standar Target B</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (storeEvaluation.employees.length > 0) {
                handleEvaluateEmployeeAI(storeEvaluation.employees[0]);
              }
            }}
            disabled={isEvaluating || storeEvaluation.employees.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-gradient-to-r from-[#25F4EE] via-teal-400 to-[#FE2C55] text-[#0b0c10] font-black text-xs transition cursor-pointer shadow-lg shadow-[#25F4EE]/20 hover:opacity-95 active:scale-95 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4 text-[#0b0c10]" />
            <span>
              {isEvaluating ? `Menganalisis ${evaluatingEmployeeName}...` : 'Analisis AI Pegawai Terbaik'}
            </span>
          </button>
        </div>
      </div>

      {aiError && (
        <div className="flex items-start justify-between gap-3 bg-rose-950/40 border border-rose-500/40 text-rose-200 px-4 py-3 rounded-2xl text-xs">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{aiError}</span>
          </div>
          <button
            type="button"
            onClick={() => setAiError(null)}
            className="text-rose-300 hover:text-white cursor-pointer shrink-0"
            aria-label="Tutup pesan error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Collapsible Standar Target Nilai B & Formula Reference */}
      {showTargetConfig && (
        <div className="bg-[#161823] p-4 sm:p-5 rounded-3xl border border-[#25F4EE]/30 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-black text-white">
                Standar Target Bulanan (Acuan Nilai B = Skor 75)
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Rumus umum: Skor = (Capaian Bulanan / Target B) × 75 (maks 100). Untuk Return: ≤ Target B mendapat 75–100; di atas Target B mendapat (Target B / Return%) × 75. Rentang: A+ (90–100), A (80–89), B (70–79), C (60–69), D (&lt;60).
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetTargets}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-zinc-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {/* Host */}
            <div className="p-3.5 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-2.5">
              <div className="font-black text-[#25F4EE]">1. Host (Per Bulan)</div>
              <div className="space-y-2">
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                  <span>a. Kehadiran (jam)</span>
                  <input
                    type="number"
                    min={1}
                    value={targets.hostHoursPerMonth}
                    onChange={(e) => handleUpdateTarget('hostHoursPerMonth', Number(e.target.value))}
                    className="w-24 px-2 py-1 rounded-lg bg-[#161823] border border-white/15 text-right text-white font-bold"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                  <span>b. Penjualan (pcs)</span>
                  <input
                    type="number"
                    min={1}
                    value={targets.hostPcsPerMonth}
                    onChange={(e) => handleUpdateTarget('hostPcsPerMonth', Number(e.target.value))}
                    className="w-24 px-2 py-1 rounded-lg bg-[#161823] border border-white/15 text-right text-white font-bold"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                  <span>c. Omzet (Rp)</span>
                  <input
                    type="number"
                    min={1}
                    value={targets.hostOmzetPerMonth}
                    onChange={(e) => handleUpdateTarget('hostOmzetPerMonth', Number(e.target.value))}
                    className="w-28 px-2 py-1 rounded-lg bg-[#161823] border border-white/15 text-right text-white font-bold"
                  />
                </label>
              </div>
            </div>

            {/* Admin */}
            <div className="p-3.5 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-2.5">
              <div className="font-black text-amber-400">2. Admin (Per Bulan)</div>
              <div className="space-y-2">
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                  <span>a. Maks. Return (%)</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step={0.5}
                    value={targets.adminMaxReturnPct}
                    onChange={(e) => handleUpdateTarget('adminMaxReturnPct', Number(e.target.value))}
                    className="w-24 px-2 py-1 rounded-lg bg-[#161823] border border-white/15 text-right text-white font-bold"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                  <span>b. Kehadiran (jam)</span>
                  <input
                    type="number"
                    min={1}
                    value={targets.adminHoursPerMonth}
                    onChange={(e) => handleUpdateTarget('adminHoursPerMonth', Number(e.target.value))}
                    className="w-24 px-2 py-1 rounded-lg bg-[#161823] border border-white/15 text-right text-white font-bold"
                  />
                </label>
              </div>
            </div>

            {/* Steam */}
            <div className="p-3.5 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-2.5">
              <div className="font-black text-emerald-400">3. Steam &amp; Ukur (Per Bulan)</div>
              <div className="space-y-2">
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                  <span>a. Steam min. (pcs)</span>
                  <input
                    type="number"
                    min={1}
                    value={targets.steamPcsPerMonth}
                    onChange={(e) => handleUpdateTarget('steamPcsPerMonth', Number(e.target.value))}
                    className="w-24 px-2 py-1 rounded-lg bg-[#161823] border border-white/15 text-right text-white font-bold"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                  <span>b. Ukur min. (pcs)</span>
                  <input
                    type="number"
                    min={1}
                    value={targets.ukurPcsPerMonth}
                    onChange={(e) => handleUpdateTarget('ukurPcsPerMonth', Number(e.target.value))}
                    className="w-24 px-2 py-1 rounded-lg bg-[#161823] border border-white/15 text-right text-white font-bold"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                  <span>c. Kehadiran (hari)</span>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={targets.steamDaysPerMonth}
                    onChange={(e) => handleUpdateTarget('steamDaysPerMonth', Number(e.target.value))}
                    className="w-24 px-2 py-1 rounded-lg bg-[#161823] border border-white/15 text-right text-white font-bold"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INDEKS PERFORMA KESELURUHAN & DIVISI */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-3.5">
        {/* Main Overall Store Index Card */}
        <div className="bg-gradient-to-br from-[#161823] via-[#161823] to-[#0b0c10] p-4 sm:p-5 rounded-3xl border border-[#25F4EE]/40 shadow-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-zinc-300 uppercase tracking-wide">
              Indeks Keseluruhan Tim
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-lg text-xs font-black border ${
                GRADE_STYLE[storeEvaluation.overallGrade]
              }`}
            >
              Nilai {storeEvaluation.overallGrade}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-[#25F4EE]">{storeEvaluation.overallScore}</span>
            <span className="text-xs text-zinc-400">/ 100</span>
          </div>
          <div className="w-full bg-[#0b0c10] rounded-full h-2 overflow-hidden border border-white/10">
            <div
              className={`${BAR_COLOR[storeEvaluation.overallGrade]} h-full rounded-full transition-all duration-500`}
              style={{ width: `${Math.min(100, storeEvaluation.overallScore)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] text-zinc-400">
            <span>{storeEvaluation.totalEvaluated} pegawai:</span>
            {(['A+', 'A', 'B', 'C', 'D'] as PerformanceGrade[]).map((g) => (
              <span key={g} className="px-1.5 py-0.5 rounded bg-white/5 text-zinc-300 font-bold">
                {g}: {storeEvaluation.gradeCounts[g]}
              </span>
            ))}
          </div>
        </div>

        {/* Divisi Host */}
        <div className="bg-[#161823] p-4 sm:p-5 rounded-3xl border border-white/10 shadow-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-zinc-400">Indeks Divisi Host ({storeEvaluation.hostCount})</span>
            {storeEvaluation.hostAvgScore !== null && (
              <span
                className={`px-2 py-0.5 rounded-lg text-[11px] font-black border ${
                  GRADE_STYLE[scoreToGrade(storeEvaluation.hostAvgScore)]
                }`}
              >
                {scoreToGrade(storeEvaluation.hostAvgScore)}
              </span>
            )}
          </div>
          <div className="text-2xl font-black text-white">
            {storeEvaluation.hostAvgScore !== null ? storeEvaluation.hostAvgScore : '-'}
            <span className="text-xs text-zinc-500 font-normal"> / 100</span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Standar B: {formatNumber(targets.hostHoursPerMonth)} jam · {formatNumber(targets.hostPcsPerMonth)} pcs · {formatRupiah(targets.hostOmzetPerMonth)}/bln
          </p>
        </div>

        {/* Divisi Admin */}
        <div className="bg-[#161823] p-4 sm:p-5 rounded-3xl border border-white/10 shadow-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-zinc-400">Indeks Divisi Admin ({storeEvaluation.adminCount})</span>
            {storeEvaluation.adminAvgScore !== null && (
              <span
                className={`px-2 py-0.5 rounded-lg text-[11px] font-black border ${
                  GRADE_STYLE[scoreToGrade(storeEvaluation.adminAvgScore)]
                }`}
              >
                {scoreToGrade(storeEvaluation.adminAvgScore)}
              </span>
            )}
          </div>
          <div className="text-2xl font-black text-white">
            {storeEvaluation.adminAvgScore !== null ? storeEvaluation.adminAvgScore : '-'}
            <span className="text-xs text-zinc-500 font-normal"> / 100</span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Standar B: Return ≤ {targets.adminMaxReturnPct}% · Hadir {formatNumber(targets.adminHoursPerMonth)} jam/bln
          </p>
        </div>

        {/* Divisi Steam & Ukur */}
        <div className="bg-[#161823] p-4 sm:p-5 rounded-3xl border border-white/10 shadow-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-zinc-400">Indeks Steam &amp; Ukur ({storeEvaluation.steamCount})</span>
            {storeEvaluation.steamAvgScore !== null && (
              <span
                className={`px-2 py-0.5 rounded-lg text-[11px] font-black border ${
                  GRADE_STYLE[scoreToGrade(storeEvaluation.steamAvgScore)]
                }`}
              >
                {scoreToGrade(storeEvaluation.steamAvgScore)}
              </span>
            )}
          </div>
          <div className="text-2xl font-black text-white">
            {storeEvaluation.steamAvgScore !== null ? storeEvaluation.steamAvgScore : '-'}
            <span className="text-xs text-zinc-500 font-normal"> / 100</span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Standar B: Steam ≥ {formatNumber(targets.steamPcsPerMonth)} · Ukur ≥ {formatNumber(targets.ukurPcsPerMonth)} pcs · {targets.steamDaysPerMonth} hari/bln
          </p>
        </div>
      </div>

      {/* Top Performers Podium Banner */}
      {storeEvaluation.employees.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {storeEvaluation.employees.slice(0, 3).map((item, idx) => (
            <div
              key={item.emp.id}
              className={`p-5 rounded-3xl border shadow-2xl space-y-3 relative overflow-hidden flex flex-col justify-between ${
                idx === 0
                  ? 'bg-gradient-to-br from-[#161823] to-[#0b0c10] border-[#FE2C55]/50 shadow-[#FE2C55]/10'
                  : 'bg-[#161823] border-white/10'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-black border ${
                      idx === 0
                        ? 'bg-[#FE2C55] text-white border-[#FE2C55]'
                        : idx === 1
                        ? 'bg-[#25F4EE] text-black border-[#25F4EE]'
                        : 'bg-white/10 text-white border-white/20'
                    }`}
                  >
                    {idx === 0 ? '👑 Peringkat 1' : idx === 1 ? '🥈 Peringkat 2' : '🥉 Peringkat 3'}
                  </span>
                  <div
                    className={`px-2.5 py-1 rounded-xl text-xs font-black border ${
                      GRADE_STYLE[item.overallGrade]
                    }`}
                  >
                    Nilai {item.overallGrade}
                  </div>
                </div>

                <div className="mt-3">
                  <h3 className="text-base font-black text-white">{item.emp.name}</h3>
                  <div className="flex flex-wrap items-center gap-1 mt-1">
                    {item.emp.roles.map((r) => (
                      <span
                        key={r}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#0b0c10] text-[#25F4EE] border border-[#25F4EE]/30"
                      >
                        {roleLabels[r]}
                      </span>
                    ))}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1.5 flex items-center gap-1.5">
                    <Calendar className="w-3 h-3 text-zinc-500" />
                    <span>
                      Daftar {formatDateIndo(item.effectiveStartDate)} ({item.daysActive} hari / {item.monthsActive.toFixed(2)} bln)
                    </span>
                  </div>
                </div>

                <div className="space-y-1 pt-3">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-400">Indeks Total:</span>
                    <span className="font-black text-[#25F4EE]">
                      {item.overallScore} / 100 ({item.overallGrade})
                    </span>
                  </div>
                  <div className="w-full bg-[#0b0c10] rounded-full h-2 overflow-hidden border border-white/5">
                    <div
                      className={`h-full rounded-full ${BAR_COLOR[item.overallGrade]}`}
                      style={{ width: `${Math.min(100, item.overallScore)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => handleEvaluateEmployeeAI(item)}
                  disabled={isEvaluating}
                  className="w-full py-2 px-3 rounded-xl bg-white/5 hover:bg-[#25F4EE]/15 text-[#25F4EE] border border-[#25F4EE]/30 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>Lihat Analisis AI</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* RINCIAN INDEKS PERFORMA PER PEGAWAI */}
      <div className="bg-[#161823] rounded-3xl border border-white/10 shadow-2xl overflow-hidden">
        <div className="p-4 sm:p-5 bg-[#0b0c10] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#25F4EE]" />
            <span>Rincian Indeks KPI &amp; Evaluasi AI Tiap Pegawai</span>
          </h3>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua Role' },
                { id: 'host', label: 'Host' },
                { id: 'admin', label: 'Admin' },
                { id: 'steam', label: 'Steam & Ukur' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                  roleFilter === tab.id
                    ? 'bg-[#25F4EE] text-[#0b0c10] border-[#25F4EE]'
                    : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-white/10">
          {filteredEmployees.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400">
              Belum ada data pegawai pada filter role ini.
            </div>
          ) : (
            filteredEmployees.map((item, i) => (
              <div key={item.emp.id} className="p-4 sm:p-5 space-y-4 hover:bg-white/[0.02] transition">
                {/* Header Pegawai */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-[#0b0c10] border border-white/10 text-xs font-bold flex items-center justify-center text-zinc-400">
                        #{i + 1}
                      </span>
                      <span className="text-sm sm:text-base font-black text-white">
                        {item.emp.name}
                      </span>
                      {item.emp.roles.map((r) => (
                        <span
                          key={r}
                          className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#0b0c10] text-[#25F4EE] border border-[#25F4EE]/30"
                        >
                          {roleLabels[r]}
                        </span>
                      ))}
                      {cachedEvaluations[item.emp.id] && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                          <Sparkles className="w-2.5 h-2.5" />
                          <span>AI Evaluated</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400">
                      <span>
                        Terdaftar: <strong className="text-zinc-200">{formatDateIndo(item.effectiveStartDate)}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        Durasi aktif: <strong className="text-zinc-200">{item.daysActive} hari</strong> ({item.monthsActive.toFixed(2)} bln)
                      </span>
                      {item.isPartialMonth && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                          Pro-rata (&lt; 1 bulan penuh)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-base font-black text-[#25F4EE]">
                        Indeks: {item.overallScore}
                      </div>
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-md text-[10px] font-black border ${
                          GRADE_STYLE[item.overallGrade]
                        }`}
                      >
                        Nilai {item.overallGrade}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleEvaluateEmployeeAI(item)}
                      disabled={isEvaluating}
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-500/20 to-[#25F4EE]/20 hover:from-purple-500/30 hover:to-[#25F4EE]/30 border border-[#25F4EE]/40 text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-xs active:scale-95 disabled:opacity-50"
                      title="Minta AI mengevaluasi performa pegawai ini"
                    >
                      <Bot className="w-3.5 h-3.5 text-[#25F4EE]" />
                      <span>
                        {isEvaluating && evaluatingEmployeeName === item.emp.name
                          ? 'Menganalisis...'
                          : 'Nilai AI'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Role & Metric Cards */}
                <div className="space-y-3">
                  {item.roleIndices.map((roleIdx) => (
                    <div
                      key={roleIdx.role}
                      className="p-3 sm:p-4 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-zinc-200">
                          Indeks {roleIdx.roleLabel}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-black border ${
                            GRADE_STYLE[roleIdx.grade]
                          }`}
                        >
                          Skor {roleIdx.score} · Nilai {roleIdx.grade}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {roleIdx.metrics.map((m) => (
                          <div
                            key={m.key}
                            className="p-3 rounded-xl bg-[#161823] border border-white/10 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-zinc-300">{m.label}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-black border ${
                                  GRADE_STYLE[m.grade]
                                }`}
                              >
                                {m.score} ({m.grade})
                              </span>
                            </div>

                            <div className="text-xs font-black text-white">
                              {m.direction === 'lower_better'
                                ? formatMetricValue(m.monthlyActual, m.unit)
                                : `${formatMetricValue(m.monthlyActual, m.unit)} / bln`}
                            </div>

                            <div className="w-full bg-[#0b0c10] rounded-full h-1.5 overflow-hidden border border-white/5">
                              <div
                                className={`${BAR_COLOR[m.grade]} h-full rounded-full transition-all duration-500`}
                                style={{ width: `${Math.min(100, m.score)}%` }}
                              />
                            </div>

                            <div className="text-[10px] text-zinc-400 space-y-0.5">
                              {m.direction === 'lower_better' ? (
                                <div>
                                  Standar Nilai B: ≤ {formatMetricValue(m.targetBMonthly, m.unit)}
                                  {m.note ? ` · ${m.note}` : ''}
                                </div>
                              ) : (
                                <>
                                  <div>
                                    Tercatat: {formatMetricValue(m.rawActual, m.unit)} ({item.daysActive} hr)
                                  </div>
                                  <div>
                                    Target B: {formatMetricValue(m.targetBMonthly, m.unit)}/bln
                                    {item.isPartialMonth
                                      ? ` (pro-rata: ${formatMetricValue(m.proratedTargetB, m.unit)})`
                                      : ''}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* RINGKASAN INDEKS KESELURUHAN AKHIR */}
      <div className="bg-gradient-to-r from-[#161823] via-[#121624] to-[#161823] p-5 rounded-3xl border border-[#25F4EE]/30 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-black text-[#25F4EE] uppercase tracking-wider">
            Ringkasan Indeks Keseluruhan Toko
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed max-w-2xl">
            Rata-rata indeks performa seluruh pegawai yang aktif dihitung dari tanggal pendaftaran akun (pro-rata otomatis bila belum 1 bulan penuh). Skala penilaian: <strong>A+ (90–100)</strong>, <strong>A (80–89)</strong>, <strong>B (70–79, standar target = 75)</strong>, <strong>C (60–69)</strong>, <strong>D (&lt;60)</strong>.
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0 bg-[#0b0c10] px-5 py-3.5 rounded-2xl border border-white/10">
          <div>
            <div className="text-[10px] text-zinc-400 font-bold uppercase">Indeks Akhir</div>
            <div className="text-2xl font-black text-white">
              {storeEvaluation.overallScore}{' '}
              <span className="text-xs font-normal text-zinc-400">/ 100</span>
            </div>
          </div>
          <div
            className={`px-3.5 py-2 rounded-xl text-base font-black border ${
              GRADE_STYLE[storeEvaluation.overallGrade]
            }`}
          >
            {storeEvaluation.overallGrade}
          </div>
        </div>
      </div>

      {/* ================= AI EVALUATION MODAL ================= */}
      {selectedEvaluation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="bg-[#161823] border border-white/15 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between bg-gradient-to-r from-[#161823] via-purple-950/40 to-[#0b0c10]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#25F4EE] to-purple-500 flex items-center justify-center text-[#0b0c10] shadow-lg">
                  <Bot className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <span>Hasil Evaluasi AI: {selectedEvaluation.employeeName}</span>
                  </h3>
                  <p className="text-xs text-purple-300 font-medium">
                    Analisis Efektivitas, Produktivitas &amp; Strategi Kerja AI
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelectedEvaluation(null)}
                className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content Body */}
            <div className="p-6 space-y-6 overflow-y-auto text-xs">
              <div className="p-5 rounded-2xl bg-gradient-to-br from-[#0b0c10] to-purple-950/30 border border-purple-500/30 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-2xl bg-purple-500/20 border border-purple-500/40 flex flex-col items-center justify-center shrink-0">
                      <span className="text-[10px] text-purple-300 font-bold uppercase">Skor</span>
                      <span className="text-xl font-black text-[#25F4EE]">
                        {selectedEvaluation.overallScore}
                      </span>
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-white">
                          Grade Performa: {selectedEvaluation.performanceGrade}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          Terverifikasi AI
                        </span>
                      </div>
                      <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                        {selectedEvaluation.summary}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
                    <span className="text-[10px] text-zinc-400 block mb-1">Produktivitas</span>
                    <strong className="text-sm font-black text-[#25F4EE]">
                      {selectedEvaluation.efficiencyRating?.productivity || 0}%
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
                    <span className="text-[10px] text-zinc-400 block mb-1">Omzet Kontribusi</span>
                    <strong className="text-sm font-black text-emerald-400">
                      {selectedEvaluation.efficiencyRating?.salesContribution || 0}%
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
                    <span className="text-[10px] text-zinc-400 block mb-1">Kedisiplinan</span>
                    <strong className="text-sm font-black text-amber-400">
                      {selectedEvaluation.efficiencyRating?.discipline || 0}%
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/5 border border-white/5">
                    <span className="text-[10px] text-zinc-400 block mb-1">Quality &amp; QC</span>
                    <strong className="text-sm font-black text-pink-400">
                      {selectedEvaluation.efficiencyRating?.qualityControl || 0}%
                    </strong>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-emerald-950/20 border border-emerald-500/30 space-y-2">
                  <h4 className="font-bold text-xs text-emerald-400 flex items-center gap-1.5">
                    <ThumbsUp className="w-4 h-4" />
                    <span>Kekuatan &amp; Keunggulan Utama</span>
                  </h4>
                  <ul className="space-y-1.5 text-zinc-300">
                    {selectedEvaluation.strengths.map((s, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-2xl bg-amber-950/20 border border-amber-500/30 space-y-2">
                  <h4 className="font-bold text-xs text-amber-400 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4" />
                    <span>Area yang Perlu Ditingkatkan</span>
                  </h4>
                  <ul className="space-y-1.5 text-zinc-300">
                    {selectedEvaluation.areasForImprovement.map((a, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <ChevronRight className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        <span>{a}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-sky-950/20 border border-sky-500/30 space-y-2">
                <h4 className="font-bold text-xs text-sky-400 flex items-center gap-1.5">
                  <Lightbulb className="w-4 h-4" />
                  <span>Rekomendasi Tindakan Nyata untuk Owner / Manajer Toko</span>
                </h4>
                <div className="space-y-2 text-zinc-200">
                  {selectedEvaluation.actionableRecommendations.map((rec, idx) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-white/5 flex items-start gap-2">
                      <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-400 text-[10px] font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span>{rec}</span>
                    </div>
                  ))}
                </div>
              </div>

              {selectedEvaluation.suggestedShiftStrategy && (
                <div className="p-4 rounded-2xl bg-purple-950/20 border border-purple-500/30 space-y-1">
                  <h4 className="font-bold text-xs text-purple-300 flex items-center gap-1.5">
                    <Target className="w-4 h-4" />
                    <span>Saran Penempatan Shift Optimal</span>
                  </h4>
                  <p className="text-zinc-300 text-xs">{selectedEvaluation.suggestedShiftStrategy}</p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-white/10 bg-white/5 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  const target = storeEvaluation.employees.find(
                    (p) => p.emp.id === selectedEvaluation.employeeId
                  );
                  if (target) handleEvaluateEmployeeAI(target);
                }}
                disabled={isEvaluating}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isEvaluating ? 'animate-spin' : ''}`} />
                <span>Analisis Ulang AI</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedEvaluation(null)}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#25F4EE] to-[#FE2C55] text-[#0b0c10] font-black text-xs transition hover:opacity-90 cursor-pointer shadow-lg shadow-[#25F4EE]/20"
              >
                Selesai Ditinjau
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
