import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AttendanceRecord,
  CurrentUser,
  Employee,
  SalesRecord,
  SalesRewardClaim,
  SalesRewardConfig,
  SalesRewardOutcomeMode,
  SalesRewardPrizeOption,
  SalesRewardTargetType,
  SalesRewardType,
  SteamSortirRecord,
} from '../types';
import { StorageService } from '../services/storage';
import { SoundFx } from '../services/soundFx';
import { calculateSingleEmployeeSalary } from '../utils/employeeSalary';
import {
  PUNISHMENT_TYPE_LABELS,
  PunishmentOnlyType,
  REWARD_TYPE_LABELS,
  RewardOnlyType,
  TARGET_TYPE_LABELS,
  calculateRewardRupiahAmount,
  drawWeightedSalesReward,
  evaluateSalesRewardTarget,
  formatChancePercent,
  formatSalesRewardTargetLabel,
  getDefaultSalesRewardConfig,
  getTotalActiveChancePercent,
  getUnclaimedSalesForRoulette,
  isUserOwnerForSalesReward,
} from '../utils/salesReward';
import { formatDateIndo, formatNumber, formatRupiah, getTodayString } from '../utils/formatters';
import { CommaNumberInput } from '../components/CommaNumberInput';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  Flame,
  Gift,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  Unlock,
  Utensils,
} from 'lucide-react';

interface SalesRewardViewProps {
  currentUser: CurrentUser;
  onBackToDashboard: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type RewardTab = 'spin' | 'settings' | 'history';
type SaleListFilter = 'all' | 'unclaimed' | 'reward' | 'punishment';
type HistoryOutcomeFilter = 'all' | 'reward' | 'punishment';

const REWARD_WHEEL_COLORS = [
  '#3b82f6',
  '#06b6d4',
  '#f59e0b',
  '#10b981',
  '#14b8a6',
  '#8b5cf6',
  '#ec4899',
  '#f97316',
  '#ef4444',
  '#eab308',
];

const PUNISHMENT_WHEEL_COLORS = [
  '#e11d48',
  '#dc2626',
  '#ea580c',
  '#be123c',
  '#b91c1c',
  '#9f1239',
  '#c2410c',
  '#991b1b',
];

function parseDecimalInput(raw: string): number {
  const normalized = raw.replace(/\s+/g, '').replace(',', '.');
  if (!normalized || normalized === '.') return 0;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function truncateLabel(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

function buildChanceDraftMap(cfg: SalesRewardConfig): Record<string, string> {
  const map: Record<string, string> = {};
  cfg.prizes.forEach((p) => {
    map[p.id] = String(p.chancePercent);
  });
  cfg.punishments.forEach((p) => {
    map[p.id] = String(p.chancePercent);
  });
  return map;
}

export const SalesRewardView: React.FC<SalesRewardViewProps> = ({
  currentUser,
  onBackToDashboard,
  onNotify,
}) => {
  const storeId = currentUser.storeId;
  const isOwner = isUserOwnerForSalesReward(currentUser);

  const [activeTab, setActiveTab] = useState<RewardTab>('spin');
  const [settingsListTab, setSettingsListTab] = useState<SalesRewardOutcomeMode>('reward');
  const [config, setConfig] = useState<SalesRewardConfig>(() =>
    StorageService.getSalesRewardConfig(storeId)
  );
  const [draftConfig, setDraftConfig] = useState<SalesRewardConfig>(() =>
    StorageService.getSalesRewardConfig(storeId)
  );
  const [claims, setClaims] = useState<SalesRewardClaim[]>(() =>
    StorageService.getSalesRewards(storeId)
  );
  const [sales, setSales] = useState<SalesRecord[]>(() => StorageService.getSales(storeId));
  const [employees, setEmployees] = useState<Employee[]>(() =>
    StorageService.getEmployees(storeId)
  );
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() =>
    StorageService.getAttendance(storeId)
  );
  const [steamSortirLogs, setSteamSortirLogs] = useState<SteamSortirRecord[]>(() =>
    StorageService.getSteamSortir(storeId)
  );

  // Spin states ('trial' = unlimited Owner simulation without saving official claim)
  const [spinMode, setSpinMode] = useState<'trial' | 'sale' | 'manual'>(isOwner ? 'trial' : 'sale');
  const [saleListFilter, setSaleListFilter] = useState<SaleListFilter>('unclaimed');
  const [selectedSaleId, setSelectedSaleId] = useState<string>('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [manualDate, setManualDate] = useState<string>(getTodayString());
  const [manualPcs, setManualPcs] = useState<number>(51);
  const [manualOmzet, setManualOmzet] = useState<number>(2500000);

  const [isSpinning, setIsSpinning] = useState(false);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [lastSpinResult, setLastSpinResult] = useState<(SalesRewardClaim & { isTrial?: boolean }) | null>(null);
  const [trialHistory, setTrialHistory] = useState<(SalesRewardClaim & { isTrial?: boolean })[]>([]);
  const [showSettingsChances, setShowSettingsChances] = useState(false);
  const spinTimerRef = useRef<number | null>(null);

  // Settings decimal text buffer so typing "0.05" or "0,05" never jumps cursor
  const [chanceDraftText, setChanceDraftText] = useState<Record<string, string>>({});

  // History filter
  const [historyOutcomeFilter, setHistoryOutcomeFilter] = useState<HistoryOutcomeFilter>('all');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'pending' | 'delivered'>('all');
  const [historySearch, setHistorySearch] = useState('');

  // Confirm modal
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type?: 'save' | 'delete' | 'update' | 'warning';
    confirmText?: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'save',
    onConfirm: () => {},
  });

  useEffect(() => {
    const refresh = () => {
      const latestCfg = StorageService.getSalesRewardConfig(storeId);
      setConfig(latestCfg);
      setClaims(StorageService.getSalesRewards(storeId));
      setSales(StorageService.getSales(storeId));
      setEmployees(StorageService.getEmployees(storeId));
      setAttendance(StorageService.getAttendance(storeId));
      setSteamSortirLogs(StorageService.getSteamSortir(storeId));
    };
    refresh();
    const unsub = StorageService.subscribe(refresh);
    return () => unsub();
  }, [storeId]);

  useEffect(() => {
    if (!isOwner && spinMode === 'trial') {
      setSpinMode('sale');
    }
    if (!isOwner && activeTab === 'settings') {
      setActiveTab('spin');
    }
  }, [isOwner, spinMode, activeTab]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) {
        window.clearTimeout(spinTimerRef.current);
      }
    };
  }, []);

  const targetSummaryLabel = useMemo(() => formatSalesRewardTargetLabel(config), [config]);

  const claimedSaleIdSet = useMemo(
    () => new Set(claims.map((c) => c.saleId).filter((id): id is string => Boolean(id))),
    [claims]
  );

  const allSalesSorted = useMemo(
    () =>
      sales
        .filter((s) => !s.isDeleted)
        .sort(
          (a, b) =>
            (b.date || '').localeCompare(a.date || '') ||
            (b.createdAt || '').localeCompare(a.createdAt || '')
        ),
    [sales]
  );

  const unclaimedSalesAll = useMemo(
    () => getUnclaimedSalesForRoulette(sales, claims),
    [sales, claims]
  );

  const filteredSalesForDropdown = useMemo(() => {
    return allSalesSorted.filter((s) => {
      const isClaimed = claimedSaleIdSet.has(s.id);
      const evalRes = evaluateSalesRewardTarget({ pcsSold: s.pcsSold, omzet: s.omzet }, config);
      if (saleListFilter === 'unclaimed') return !isClaimed;
      if (saleListFilter === 'reward') return evalRes.isTargetMet;
      if (saleListFilter === 'punishment') return !evalRes.isTargetMet;
      return true;
    });
  }, [allSalesSorted, claimedSaleIdSet, config, saleListFilter]);

  const eligibleSalesCount = useMemo(
    () =>
      allSalesSorted.filter(
        (s) => evaluateSalesRewardTarget({ pcsSold: s.pcsSold, omzet: s.omzet }, config).isTargetMet
      ).length,
    [allSalesSorted, config]
  );

  const missedTargetSalesCount = useMemo(
    () => allSalesSorted.length - eligibleSalesCount,
    [allSalesSorted.length, eligibleSalesCount]
  );

  useEffect(() => {
    if (spinMode !== 'sale') return;
    if (selectedSaleId && filteredSalesForDropdown.some((s) => s.id === selectedSaleId)) return;
    if (filteredSalesForDropdown.length > 0) {
      setSelectedSaleId(filteredSalesForDropdown[0].id);
    } else if (allSalesSorted.length > 0 && saleListFilter !== 'all') {
      setSelectedSaleId(allSalesSorted[0].id);
    } else {
      setSelectedSaleId('');
    }
  }, [spinMode, selectedSaleId, filteredSalesForDropdown, allSalesSorted, saleListFilter]);

  const selectedSale = useMemo(
    () => allSalesSorted.find((s) => s.id === selectedSaleId) || null,
    [allSalesSorted, selectedSaleId]
  );

  // Suggest default employee when selectedSale changes
  useEffect(() => {
    if (spinMode === 'sale' && selectedSale) {
      const candidateIds = [
        ...(selectedSale.hostIds || []),
        ...(selectedSale.adminIds || []),
        ...(selectedSale.adminId ? [selectedSale.adminId] : []),
      ].filter(Boolean);
      const firstValid = candidateIds.find((id) => employees.some((e) => e.id === id));
      if (firstValid) {
        setSelectedEmployeeId(firstValid);
        return;
      }
      if (!selectedEmployeeId && employees.length > 0) {
        setSelectedEmployeeId(employees[0].id);
      }
    } else if ((spinMode === 'manual' || spinMode === 'trial') && !selectedEmployeeId && employees.length > 0) {
      setSelectedEmployeeId(employees[0].id);
    }
  }, [spinMode, selectedSale, employees, selectedEmployeeId]);

  const activeTargetDate = spinMode === 'sale' ? selectedSale?.date || getTodayString() : manualDate;
  const activeSessionOmzet = spinMode === 'sale' ? selectedSale?.omzet || 0 : manualOmzet;
  const activePcsSold = spinMode === 'sale' ? selectedSale?.pcsSold || 0 : manualPcs;

  const targetEvaluation = useMemo(
    () =>
      evaluateSalesRewardTarget(
        { pcsSold: activePcsSold, omzet: activeSessionOmzet },
        config
      ),
    [activePcsSold, activeSessionOmzet, config]
  );

  const activeOutcomeMode: SalesRewardOutcomeMode = targetEvaluation.mode;
  const isPunishmentMode = activeOutcomeMode === 'punishment';

  const dailyOmzetForDate = useMemo(
    () =>
      sales
        .filter((s) => !s.isDeleted && s.date === activeTargetDate)
        .reduce((acc, s) => acc + (s.omzet || 0), 0),
    [sales, activeTargetDate]
  );

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId) || null,
    [employees, selectedEmployeeId]
  );

  const dailySalaryPreview = useMemo(() => {
    if (!selectedEmployee || !activeTargetDate) return 0;
    try {
      const summary = calculateSingleEmployeeSalary(
        storeId,
        selectedEmployee,
        attendance,
        sales,
        steamSortirLogs,
        (d) => d === activeTargetDate
      );
      return Math.max(0, Math.round(summary.currentPeriodSalary || 0));
    } catch {
      return 0;
    }
  }, [storeId, selectedEmployee, attendance, sales, steamSortirLogs, activeTargetDate]);

  const activePrizes = useMemo(
    () =>
      config.prizes
        .filter((p) => p.isActive && Number(p.chancePercent) > 0)
        .sort((a, b) => a.order - b.order),
    [config.prizes]
  );

  const activePunishments = useMemo(
    () =>
      config.punishments
        .filter((p) => p.isActive && Number(p.chancePercent) > 0)
        .sort((a, b) => a.order - b.order),
    [config.punishments]
  );

  const activeWheelItems = isPunishmentMode ? activePunishments : activePrizes;
  const activeWheelColors = isPunishmentMode ? PUNISHMENT_WHEEL_COLORS : REWARD_WHEEL_COLORS;

  const draftTotalRewardChance = useMemo(
    () => getTotalActiveChancePercent(draftConfig.prizes),
    [draftConfig.prizes]
  );
  const draftTotalPunishmentChance = useMemo(
    () => getTotalActiveChancePercent(draftConfig.punishments),
    [draftConfig.punishments]
  );

  const rewardClaimsCount = useMemo(
    () => claims.filter((c) => (c.outcomeMode || 'reward') === 'reward').length,
    [claims]
  );
  const punishmentClaimsCount = useMemo(
    () => claims.filter((c) => c.outcomeMode === 'punishment').length,
    [claims]
  );

  const totalCashDelivered = useMemo(
    () =>
      claims
        .filter((c) => (c.outcomeMode || 'reward') === 'reward')
        .reduce((acc, c) => acc + (c.calculatedAmount || 0), 0),
    [claims]
  );

  const pendingClaimsCount = useMemo(
    () => claims.filter((c) => c.status === 'pending').length,
    [claims]
  );

  // Role Lock Gate: only block non-owner when Owner explicitly locks the menu
  if (!isOwner && config.lockedForNonOwner) {
    return (
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-950/60 border border-amber-700/60 text-amber-400 flex items-center justify-center">
          <Lock className="w-7 h-7" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-950/60 border border-amber-700/50 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Menu Terkunci
          </span>
          <h2 className="text-lg font-extrabold text-slate-100">
            Reward &amp; Punishment Penjualan Masih Terkunci
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Saat ini Owner mengunci akses menu Reward &amp; Punishment ({targetSummaryLabel}) untuk role selain Owner. Hubungi Owner jika menu perlu dibuka.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToDashboard}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
        >
          Kembali ke Beranda
        </button>
      </div>
    );
  }

  const handleOpenSettingsTab = () => {
    if (!isOwner) return;
    const fresh = StorageService.getSalesRewardConfig(storeId);
    setDraftConfig(fresh);
    setChanceDraftText(buildChanceDraftMap(fresh));
    setActiveTab('settings');
  };

  const handleQuickSimulateOutcome = (mode: SalesRewardOutcomeMode) => {
    const targetPcs = Math.max(0, Number(config.minPcsExclusive ?? 50));
    const targetOmzet = Math.max(0, Number(config.minOmzetTarget ?? 2000000));
    if (mode === 'reward') {
      setManualPcs(targetPcs + 5);
      setManualOmzet(Math.max(targetOmzet + 250000, 500000));
    } else {
      setManualPcs(Math.max(0, targetPcs - 10));
      setManualOmzet(Math.max(0, Math.floor(targetOmzet * 0.5)));
    }
  };

  const handleStartSpin = () => {
    if (isSpinning) return;
    const isTrial = isOwner && spinMode === 'trial';

    if (!isTrial && !config.enabled) {
      onNotify('Fitur Reward & Punishment sedang dinonaktifkan di Setting Owner.', 'error');
      return;
    }
    if (activeWheelItems.length === 0) {
      onNotify(
        isPunishmentMode
          ? 'Belum ada item punishment aktif yang bisa diundi.'
          : 'Belum ada item hadiah aktif yang bisa diundi.',
        'error'
      );
      return;
    }
    if (!isTrial && !selectedEmployee) {
      onNotify('Pilih pegawai terlebih dahulu.', 'error');
      return;
    }
    if (spinMode === 'sale') {
      if (!selectedSale) {
        onNotify('Belum ada transaksi penjualan yang dipilih.', 'error');
        return;
      }
      if (claimedSaleIdSet.has(selectedSale.id)) {
        onNotify(
          isOwner
            ? 'Penjualan ini sudah pernah diundi. Gunakan Mode Trial untuk simulasi ulang.'
            : 'Penjualan ini sudah pernah diundi.',
          'error'
        );
        return;
      }
    }

    const drawn = drawWeightedSalesReward(activeWheelItems);
    if (!drawn) {
      onNotify(isPunishmentMode ? 'Gagal mengundi punishment.' : 'Gagal mengundi hadiah.', 'error');
      return;
    }

    const winIndex = activeWheelItems.findIndex((p) => p.id === drawn.prize.id);
    const sliceDeg = 360 / activeWheelItems.length;
    const jitter = (Math.random() - 0.5) * Math.min(sliceDeg * 0.45, 12);
    const targetMod = (360 - winIndex * sliceDeg + jitter + 360) % 360;
    const currentMod = ((wheelRotation % 360) + 360) % 360;
    const delta = (targetMod - currentMod + 360) % 360;
    const nextRotation = wheelRotation + 360 * (isTrial ? 5 : 6) + delta;

    setLastSpinResult(null);
    setIsSpinning(true);
    setWheelRotation(nextRotation);
    SoundFx.playProcessingSound();

    const recipientName = selectedEmployee?.name || 'Simulasi Trial Owner';
    const calculatedAmount = calculateRewardRupiahAmount(drawn.prize, {
      dailySalaryBase: dailySalaryPreview,
      sessionOmzet: activeSessionOmzet,
      dailyOmzet: Math.max(dailyOmzetForDate, activeSessionOmzet),
    });

    const newClaim: SalesRewardClaim & { isTrial?: boolean } = {
      id: `${isTrial ? 'trial' : activeOutcomeMode}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      storeId,
      date: activeTargetDate,
      ...(spinMode === 'sale' && selectedSale
        ? {
            saleId: selectedSale.id,
            saleChannelName: selectedSale.channelName || selectedSale.salesChannel || 'Penjualan',
          }
        : { saleChannelName: isTrial ? 'Mode Trial Owner' : 'Undian Manual' }),
      employeeId: selectedEmployee?.id || '',
      employeeName: recipientName,
      pcsSold: activePcsSold,
      sessionOmzet: activeSessionOmzet,
      dailyOmzet: Math.max(dailyOmzetForDate, activeSessionOmzet),
      dailySalaryBase: dailySalaryPreview,
      outcomeMode: activeOutcomeMode,
      targetMet: targetEvaluation.isTargetMet,
      targetSummary: targetEvaluation.summaryText,
      prizeId: drawn.prize.id,
      prizeLabel: drawn.prize.label,
      rewardType: drawn.prize.rewardType,
      rewardValue: drawn.prize.value,
      chancePercent: drawn.prize.chancePercent,
      calculatedAmount,
      status: 'pending',
      spunById: currentUser.id,
      spunByName: currentUser.name || currentUser.username,
      createdAt: new Date().toISOString(),
      isTrial,
    };

    const spinDurationMs = isTrial ? 2500 : 3600;
    spinTimerRef.current = window.setTimeout(() => {
      if (isTrial) {
        setTrialHistory((prev) => [newClaim, ...prev]);
      } else {
        StorageService.addSalesReward(newClaim);
        setClaims(StorageService.getSalesRewards(storeId));
      }
      setLastSpinResult(newClaim);
      setIsSpinning(false);
      if (isPunishmentMode) {
        SoundFx.playRobotErrorSound();
      } else {
        SoundFx.playOutfitEquipSound();
      }
      onNotify(
        `${isTrial ? '[TRIAL] ' : ''}${isPunishmentMode ? '[PUNISHMENT] ' : '[REWARD] '}${recipientName} mendapatkan: ${drawn.prize.label}${
          calculatedAmount > 0 ? ` (${formatRupiah(calculatedAmount)})` : ''
        }`,
        isPunishmentMode ? 'info' : 'success'
      );
    }, spinDurationMs);
  };

  const handleSaveSettings = () => {
    if (!isOwner) return;
    const cleanedPrizes: SalesRewardPrizeOption[] = draftConfig.prizes.map((p, idx) => ({
      ...p,
      label: p.label.trim() || `Hadiah ${idx + 1}`,
      value: Math.max(0, Number(p.value || 0)),
      chancePercent: Math.max(0, Number(p.chancePercent || 0)),
      order: idx + 1,
    }));

    const cleanedPunishments: SalesRewardPrizeOption[] = draftConfig.punishments.map((p, idx) => ({
      ...p,
      label: p.label.trim() || `Punishment ${idx + 1}`,
      value: Math.max(0, Number(p.value || 0)),
      chancePercent: Math.max(0, Number(p.chancePercent || 0)),
      order: idx + 1,
    }));

    if (cleanedPrizes.length === 0) {
      onNotify('Minimal harus ada 1 item hadiah.', 'error');
      return;
    }
    if (cleanedPunishments.length === 0) {
      onNotify('Minimal harus ada 1 item punishment.', 'error');
      return;
    }

    if (getTotalActiveChancePercent(cleanedPrizes) <= 0) {
      onNotify('Minimal 1 hadiah aktif harus memiliki chance lebih dari 0%.', 'error');
      return;
    }
    if (getTotalActiveChancePercent(cleanedPunishments) <= 0) {
      onNotify('Minimal 1 punishment aktif harus memiliki chance lebih dari 0%.', 'error');
      return;
    }

    const saved = StorageService.saveSalesRewardConfig(
      storeId,
      {
        ...draftConfig,
        minPcsExclusive: Math.max(0, Math.floor(Number(draftConfig.minPcsExclusive ?? 50))),
        minOmzetTarget: Math.max(0, Math.round(Number(draftConfig.minOmzetTarget ?? 0))),
        lockedForNonOwner: Boolean(draftConfig.lockedForNonOwner),
        prizes: cleanedPrizes,
        punishments: cleanedPunishments,
      },
      currentUser.name || currentUser.username
    );

    setConfig(saved);
    setDraftConfig(saved);
    SoundFx.playSuccessSound();
    onNotify(
      `Pengaturan disimpan (${saved.lockedForNonOwner ? 'Menu Terkunci di Role Lain' : 'Menu Terbuka untuk Tim'}).`,
      'success'
    );
  };

  const handleResetDefaultSettings = () => {
    if (!isOwner) return;
    const isPunishmentTab = settingsListTab === 'punishment';
    setConfirmState({
      isOpen: true,
      title: isPunishmentTab
        ? 'Reset Daftar Punishment ke Default?'
        : 'Reset ke 10 Hadiah Default?',
      message: isPunishmentTab
        ? 'Semua daftar punishment dan chance akan dikembalikan ke daftar bawaan.'
        : 'Semua daftar hadiah dan chance akan dikembalikan ke 10 hadiah bawaan.',
      type: 'update',
      confirmText: 'Ya, Reset Default',
      onConfirm: () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        const def = getDefaultSalesRewardConfig();
        const nextDraft: SalesRewardConfig = isPunishmentTab
          ? { ...draftConfig, punishments: def.punishments }
          : { ...draftConfig, prizes: def.prizes };
        setDraftConfig(nextDraft);
        setChanceDraftText(buildChanceDraftMap(nextDraft));
        const saved = StorageService.saveSalesRewardConfig(
          storeId,
          nextDraft,
          currentUser.name || currentUser.username
        );
        setConfig(saved);
        SoundFx.playSuccessSound();
        onNotify(
          isPunishmentTab
            ? 'Daftar punishment dikembalikan ke default.'
            : 'Daftar hadiah dikembalikan ke default.',
          'success'
        );
      },
    });
  };

  const handleAddDraftItem = (mode: SalesRewardOutcomeMode) => {
    const isPunish = mode === 'punishment';
    const currentList = isPunish ? draftConfig.punishments : draftConfig.prizes;
    const palette = isPunish ? PUNISHMENT_WHEEL_COLORS : REWARD_WHEEL_COLORS;
    const newId = `${isPunish ? 'punish' : 'prize'}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const newItem: SalesRewardPrizeOption = {
      id: newId,
      label: isPunish ? 'Punishment Baru' : 'Hadiah Baru',
      rewardType: isPunish ? 'punishment_task' : 'fixed_cash',
      value: isPunish ? 0 : 5000,
      chancePercent: 10,
      isActive: true,
      color: palette[currentList.length % palette.length],
      order: currentList.length + 1,
    };
    setDraftConfig((prev) => ({
      ...prev,
      ...(isPunish
        ? { punishments: [...prev.punishments, newItem] }
        : { prizes: [...prev.prizes, newItem] }),
    }));
    setChanceDraftText((prev) => ({ ...prev, [newId]: '10' }));
  };

  const handleUpdateDraftItem = (
    mode: SalesRewardOutcomeMode,
    id: string,
    patch: Partial<SalesRewardPrizeOption>
  ) => {
    const isPunish = mode === 'punishment';
    setDraftConfig((prev) => ({
      ...prev,
      ...(isPunish
        ? {
            punishments: prev.punishments.map((p) => (p.id === id ? { ...p, ...patch } : p)),
          }
        : {
            prizes: prev.prizes.map((p) => (p.id === id ? { ...p, ...patch } : p)),
          }),
    }));
  };

  const handleRemoveDraftItem = (mode: SalesRewardOutcomeMode, id: string) => {
    const isPunish = mode === 'punishment';
    const list = isPunish ? draftConfig.punishments : draftConfig.prizes;
    if (list.length <= 1) {
      onNotify(`Minimal harus menyisakan 1 item ${isPunish ? 'punishment' : 'hadiah'}.`, 'error');
      return;
    }
    setDraftConfig((prev) => ({
      ...prev,
      ...(isPunish
        ? { punishments: prev.punishments.filter((p) => p.id !== id) }
        : { prizes: prev.prizes.filter((p) => p.id !== id) }),
    }));
  };

  const handleToggleClaimStatus = (claim: SalesRewardClaim) => {
    if (!isOwner) return;
    const isPunishClaim = claim.outcomeMode === 'punishment';
    const nextStatus: SalesRewardClaim['status'] =
      claim.status === 'delivered' ? 'pending' : 'delivered';
    StorageService.updateSalesReward({ ...claim, status: nextStatus });
    setClaims(StorageService.getSalesRewards(storeId));
    SoundFx.playSuccessSound();
    onNotify(
      nextStatus === 'delivered'
        ? `${isPunishClaim ? 'Punishment' : 'Hadiah'} "${claim.prizeLabel}" untuk ${claim.employeeName} ditandai selesai.`
        : `Status ${isPunishClaim ? 'punishment' : 'hadiah'} ${claim.employeeName} dikembalikan ke belum selesai.`,
      'success'
    );
  };

  const handleDeleteClaim = (claim: SalesRewardClaim) => {
    if (!isOwner) return;
    const isPunishClaim = claim.outcomeMode === 'punishment';
    setConfirmState({
      isOpen: true,
      title: `Hapus Riwayat ${isPunishClaim ? 'Punishment' : 'Hadiah'}?`,
      message: `Hapus catatan "${claim.prizeLabel}" untuk ${claim.employeeName} tanggal ${formatDateIndo(claim.date)}?`,
      type: 'delete',
      confirmText: 'Hapus',
      onConfirm: () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        StorageService.deleteSalesReward(claim.id);
        setClaims(StorageService.getSalesRewards(storeId));
        if (lastSpinResult?.id === claim.id) {
          setLastSpinResult(null);
        }
        onNotify('Riwayat undian berhasil dihapus.', 'info');
      },
    });
  };

  const filteredClaims = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return claims.filter((c) => {
      const claimMode: SalesRewardOutcomeMode = c.outcomeMode || 'reward';
      if (historyOutcomeFilter !== 'all' && claimMode !== historyOutcomeFilter) return false;
      if (historyFilter !== 'all' && c.status !== historyFilter) return false;
      if (!q) return true;
      return (
        c.employeeName.toLowerCase().includes(q) ||
        c.prizeLabel.toLowerCase().includes(q) ||
        (c.saleChannelName || '').toLowerCase().includes(q) ||
        c.date.includes(q)
      );
    });
  }, [claims, historyOutcomeFilter, historyFilter, historySearch]);

  // SVG Prize/Punishment Wheel Geometry (slice 0 centered at 12 o'clock)
  const wheelSlices = useMemo(() => {
    const count = activeWheelItems.length;
    if (count === 0) return [];
    const sliceDeg = 360 / count;
    const cx = 160;
    const cy = 160;
    const r = 152;
    const toRad = (deg: number) => (deg * Math.PI) / 180;

    return activeWheelItems.map((prize, idx) => {
      const startDeg = idx * sliceDeg - 90 - sliceDeg / 2;
      const endDeg = startDeg + sliceDeg;
      const x1 = cx + r * Math.cos(toRad(startDeg));
      const y1 = cy + r * Math.sin(toRad(startDeg));
      const x2 = cx + r * Math.cos(toRad(endDeg));
      const y2 = cy + r * Math.sin(toRad(endDeg));
      const largeArc = sliceDeg > 180 ? 1 : 0;
      const pathData =
        count === 1
          ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
          : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
      const midDeg = idx * sliceDeg - 90;
      const textDist = count > 8 ? 96 : 90;
      const tx = cx + textDist * Math.cos(toRad(midDeg));
      const ty = cy + textDist * Math.sin(toRad(midDeg));

      const fallbackColor = activeWheelColors[idx % activeWheelColors.length];
      return {
        prize,
        pathData,
        color: isPunishmentMode ? fallbackColor : prize.color || fallbackColor,
        tx,
        ty,
        textRotate: midDeg,
      };
    });
  }, [activeWheelItems, activeWheelColors, isPunishmentMode]);

  const draftItemsBeingEdited =
    settingsListTab === 'punishment' ? draftConfig.punishments : draftConfig.prizes;
  const showDraftPcsField =
    draftConfig.targetType === 'pcs' ||
    draftConfig.targetType === 'pcs_or_omzet' ||
    draftConfig.targetType === 'pcs_and_omzet';
  const showDraftOmzetField =
    draftConfig.targetType === 'omzet' ||
    draftConfig.targetType === 'pcs_or_omzet' ||
    draftConfig.targetType === 'pcs_and_omzet';

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div
            className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
              isPunishmentMode
                ? 'bg-rose-950/60 border-rose-700/50 text-rose-400'
                : 'bg-amber-950/60 border-amber-700/50 text-amber-400'
            }`}
          >
            {isPunishmentMode ? <Flame className="w-5 h-5" /> : <Gift className="w-5 h-5" />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-100">
                Reward &amp; Punishment Penjualan
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-950/70 border border-blue-700/60 text-[10px] font-bold uppercase tracking-wider text-blue-300">
                <Target className="w-3 h-3" />
                Target: {targetSummaryLabel}
              </span>
              {isOwner && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider ${
                    config.lockedForNonOwner
                      ? 'bg-amber-950/70 border-amber-700/60 text-amber-300'
                      : 'bg-emerald-950/70 border-emerald-700/60 text-emerald-300'
                  }`}
                >
                  {config.lockedForNonOwner ? (
                    <>
                      <Lock className="w-3 h-3" /> Terkunci di Role Lain
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3 h-3" /> Terbuka untuk Tim
                    </>
                  )}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Target tercapai ({targetSummaryLabel}) memutar <strong className="text-amber-300">Roulette Hadiah</strong>; jika target tidak terpenuhi otomatis beralih ke <strong className="text-rose-300">Roulette Punishment</strong>.
            </p>
          </div>
        </div>

        {/* Sub-tab switcher */}
        <div className="flex items-center gap-1.5 bg-[#0B0F17] border border-slate-800 rounded-xl p-1 shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setActiveTab('spin')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeTab === 'spin'
                ? isPunishmentMode
                  ? 'bg-rose-600 text-white'
                  : 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Undian</span>
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={handleOpenSettingsTab}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeTab === 'settings'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Setting</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeTab === 'history'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Riwayat ({claims.length})</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-medium text-slate-400">Penjualan Tercapai / Gagal</div>
          <div className="text-xl font-extrabold text-slate-100 font-mono-num mt-1">
            {formatNumber(eligibleSalesCount)}{' '}
            <span className="text-xs font-semibold text-rose-400">/ {formatNumber(missedTargetSalesCount)}</span>
          </div>
          <div className="text-[11px] text-amber-400 mt-0.5">
            {formatNumber(unclaimedSalesAll.length)} sesi belum diundi
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-medium text-slate-400">Reward / Punishment Diundi</div>
          <div className="text-xl font-extrabold text-cyan-400 font-mono-num mt-1">
            {formatNumber(rewardClaimsCount)}{' '}
            <span className="text-xs font-semibold text-rose-400">/ {formatNumber(punishmentClaimsCount)}</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {pendingClaimsCount} belum selesai
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-medium text-slate-400">Total Nominal Hadiah</div>
          <div className="text-xl font-extrabold text-emerald-400 font-mono-num mt-1 truncate">
            {formatRupiah(totalCashDelivered)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Akumulasi reward uang/%</div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-medium text-slate-400">Item Roulette Aktif</div>
          <div className="text-xl font-extrabold text-amber-400 font-mono-num mt-1">
            {activePrizes.length}{' '}
            <span className="text-xs font-semibold text-rose-400">/ {activePunishments.length} punish</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {isOwner && trialHistory.length > 0
              ? `${formatNumber(trialHistory.length)} putaran trial`
              : isPunishmentMode
              ? 'Mode Punishment Aktif'
              : 'Mode Reward Aktif'}
          </div>
        </div>
      </div>

      {/* TAB 1: UNDIAN & KELAYAKAN */}
      {activeTab === 'spin' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Wheel & Result */}
          <div
            className={`lg:col-span-7 bg-[#111827] border rounded-2xl p-5 flex flex-col items-center justify-between gap-5 transition-colors ${
              isPunishmentMode ? 'border-rose-800/70' : 'border-slate-800'
            }`}
          >
            <div className="w-full flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-100 flex flex-wrap items-center gap-2">
                  {isPunishmentMode ? (
                    <Flame className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-amber-400" />
                  )}
                  <span>
                    {isPunishmentMode ? 'Roda Roulette Punishment' : 'Roda Undian Hadiah (Reward)'}
                  </span>
                  {isOwner && spinMode === 'trial' && (
                    <span className="px-2 py-0.5 rounded-md bg-cyan-950/80 border border-cyan-600/50 text-[10px] font-extrabold text-cyan-300 uppercase">
                      Mode Trial
                    </span>
                  )}
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {isPunishmentMode
                    ? `Target (${targetSummaryLabel}) belum terpenuhi — putar roulette untuk menentukan punishment.`
                    : `Target (${targetSummaryLabel}) terpenuhi — putar roulette untuk menentukan hadiah!`}
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase shrink-0 border ${
                  isPunishmentMode
                    ? 'bg-rose-950/70 border-rose-700/60 text-rose-300'
                    : 'bg-amber-950/70 border-amber-700/60 text-amber-300'
                }`}
              >
                {isPunishmentMode ? 'Punishment' : 'Reward'}
              </span>
            </div>

            {/* Target Evaluation Status Strip */}
            <div
              className={`w-full rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                isPunishmentMode
                  ? 'bg-rose-950/30 border-rose-800/60 text-rose-200'
                  : 'bg-emerald-950/25 border-emerald-800/60 text-emerald-200'
              }`}
            >
              <div className="flex items-center gap-2">
                {isPunishmentMode ? (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <span>
                  {isPunishmentMode ? (
                    <>
                      <strong>Target Tidak Tercapai</strong> ({formatNumber(activePcsSold)} pcs •{' '}
                      {formatRupiah(activeSessionOmzet)}) → Roulette berubah ke <strong>Punishment</strong>
                    </>
                  ) : (
                    <>
                      <strong>Target Tercapai</strong> ({formatNumber(activePcsSold)} pcs •{' '}
                      {formatRupiah(activeSessionOmzet)}) → Roulette <strong>Hadiah</strong>
                    </>
                  )}
                </span>
              </div>
              <span className="text-[11px] font-semibold opacity-80">Syarat: {targetSummaryLabel}</span>
            </div>

            {/* Interactive SVG Wheel */}
            <div className="relative flex flex-col items-center justify-center my-1">
              {/* Top Pointer */}
              <div className="z-20 -mb-3 flex flex-col items-center pointer-events-none">
                <div
                  className={`w-0 h-0 border-l-[12px] border-l-transparent border-r-[12px] border-r-transparent border-t-[22px] ${
                    isPunishmentMode
                      ? 'border-t-rose-500 drop-shadow-[0_2px_8px_rgba(244,63,94,0.85)]'
                      : 'border-t-amber-400 drop-shadow-[0_2px_8px_rgba(245,158,11,0.8)]'
                  }`}
                />
              </div>

              <div
                className={`relative w-[290px] h-[290px] sm:w-[320px] sm:h-[320px] rounded-full p-2 bg-slate-900 border-4 transition-colors ${
                  isPunishmentMode
                    ? 'border-rose-500/60 shadow-[0_0_35px_rgba(244,63,94,0.22)]'
                    : 'border-amber-500/40 shadow-[0_0_35px_rgba(245,158,11,0.16)]'
                }`}
              >
                <svg
                  viewBox="0 0 320 320"
                  className="w-full h-full rounded-full"
                  style={{
                    transform: `rotate(${wheelRotation}deg)`,
                    transition: isSpinning
                      ? `transform ${isOwner && spinMode === 'trial' ? '2.4s' : '3.5s'} cubic-bezier(0.12, 0.86, 0.16, 1)`
                      : 'none',
                  }}
                >
                  {wheelSlices.length === 0 ? (
                    <circle cx="160" cy="160" r="152" fill="#1e293b" />
                  ) : (
                    wheelSlices.map((s) => (
                      <g key={s.prize.id}>
                        <path
                          d={s.pathData}
                          fill={s.color}
                          stroke="#0B0F17"
                          strokeWidth="2"
                        />
                        <text
                          x={s.tx}
                          y={s.ty}
                          fill="#ffffff"
                          fontSize={activeWheelItems.length > 8 ? '8.5' : '10'}
                          fontWeight="700"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          transform={`rotate(${s.textRotate}, ${s.tx}, ${s.ty})`}
                          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}
                        >
                          {truncateLabel(s.prize.label, activeWheelItems.length > 8 ? 16 : 20)}
                        </text>
                      </g>
                    ))
                  )}
                  <circle
                    cx="160"
                    cy="160"
                    r="24"
                    fill="#0B0F17"
                    stroke={isPunishmentMode ? '#f43f5e' : '#f59e0b'}
                    strokeWidth="3"
                  />
                </svg>

                {/* Center Emblem */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  {isPunishmentMode ? (
                    <Flame className="w-5 h-5 text-rose-400" />
                  ) : (
                    <Gift className="w-5 h-5 text-amber-400" />
                  )}
                </div>
              </div>
            </div>

            {/* Spin Result Banner */}
            {lastSpinResult && !isSpinning && (
              <div
                className={`w-full rounded-xl border p-4 space-y-2 ${
                  lastSpinResult.outcomeMode === 'punishment'
                    ? 'border-rose-500/60 bg-rose-950/30'
                    : lastSpinResult.isTrial
                    ? 'border-cyan-500/60 bg-cyan-950/25'
                    : 'border-amber-500/60 bg-amber-950/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${
                      lastSpinResult.outcomeMode === 'punishment'
                        ? 'text-rose-300'
                        : lastSpinResult.isTrial
                        ? 'text-cyan-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {lastSpinResult.outcomeMode === 'punishment' ? (
                      <Flame className="w-4 h-4" />
                    ) : (
                      <Trophy className="w-4 h-4" />
                    )}
                    {lastSpinResult.isTrial
                      ? `Hasil Trial (${lastSpinResult.outcomeMode === 'punishment' ? 'Punishment' : 'Reward'})`
                      : lastSpinResult.outcomeMode === 'punishment'
                      ? 'Hasil Punishment Tersimpan!'
                      : 'Hasil Undian Hadiah Tersimpan!'}
                  </span>
                  {lastSpinResult.isTrial && (
                    <span className="px-2 py-0.5 rounded bg-cyan-900/60 text-cyan-200 text-[10px] font-bold">
                      Putaran #{trialHistory.length}
                    </span>
                  )}
                </div>
                <div className="text-lg font-extrabold text-white">
                  {lastSpinResult.prizeLabel}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <span>
                    {lastSpinResult.outcomeMode === 'punishment' ? 'Tim/Pegawai' : 'Penerima'}:{' '}
                    <strong className="text-white">{lastSpinResult.employeeName}</strong> (
                    {formatNumber(lastSpinResult.pcsSold)} pcs • {formatRupiah(lastSpinResult.sessionOmzet)})
                  </span>
                  {lastSpinResult.calculatedAmount > 0 ? (
                    <span
                      className={`font-bold font-mono-num ${
                        lastSpinResult.outcomeMode === 'punishment' ? 'text-rose-300' : 'text-emerald-400'
                      }`}
                    >
                      {lastSpinResult.outcomeMode === 'punishment' ? 'Nominal/Denda: ' : 'Nominal: '}
                      {formatRupiah(lastSpinResult.calculatedAmount)}
                    </span>
                  ) : (
                    <span
                      className={`font-semibold inline-flex items-center gap-1 ${
                        lastSpinResult.outcomeMode === 'punishment' ? 'text-rose-300' : 'text-amber-300'
                      }`}
                    >
                      {lastSpinResult.outcomeMode === 'punishment' ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5" /> Tugas Punishment
                        </>
                      ) : (
                        <>
                          <Utensils className="w-3.5 h-3.5" /> Hadiah Non-Tunai
                        </>
                      )}
                    </span>
                  )}
                </div>
                {lastSpinResult.rewardType === 'salary_percent' && (
                  <p className="text-[11px] text-slate-400">
                    Dihitung dari {lastSpinResult.rewardValue}% × Gaji hari itu (
                    {formatRupiah(lastSpinResult.dailySalaryBase)})
                  </p>
                )}
                {lastSpinResult.rewardType === 'session_omzet_percent' && (
                  <p className="text-[11px] text-slate-400">
                    Dihitung dari {lastSpinResult.rewardValue}% × Omzet sesi (
                    {formatRupiah(lastSpinResult.sessionOmzet)})
                  </p>
                )}
                {lastSpinResult.rewardType === 'daily_omzet_percent' && (
                  <p className="text-[11px] text-slate-400">
                    Dihitung dari {lastSpinResult.rewardValue}% × Omzet hari itu (
                    {formatRupiah(lastSpinResult.dailyOmzet)})
                  </p>
                )}
              </div>
            )}

            {/* Spin Button */}
            <button
              type="button"
              onClick={handleStartSpin}
              disabled={
                isSpinning ||
                activeWheelItems.length === 0 ||
                (!(isOwner && spinMode === 'trial') &&
                  (!config.enabled ||
                    !selectedEmployee ||
                    (spinMode === 'sale' && (!selectedSale || claimedSaleIdSet.has(selectedSale.id)))))
              }
              className={`w-full py-3 px-5 rounded-xl disabled:bg-slate-800 disabled:text-slate-500 font-extrabold text-sm transition cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg ${
                isPunishmentMode
                  ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-500/25'
                  : isOwner && spinMode === 'trial'
                  ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 shadow-cyan-500/20'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/20'
              }`}
            >
              {isOwner && spinMode === 'trial' ? (
                <Play className={`w-4 h-4 ${isSpinning ? 'animate-spin' : ''}`} />
              ) : isPunishmentMode ? (
                <Flame className={`w-4 h-4 ${isSpinning ? 'animate-spin' : ''}`} />
              ) : (
                <Sparkles className={`w-4 h-4 ${isSpinning ? 'animate-spin' : ''}`} />
              )}
              <span>
                {isSpinning
                  ? isPunishmentMode
                    ? 'Memutar Punishment...'
                    : 'Mengundi Hadiah...'
                  : isOwner && spinMode === 'trial'
                  ? isPunishmentMode
                    ? 'Putar Punishment (Mode Trial Unlimited)'
                    : 'Putar Hadiah (Mode Trial Unlimited)'
                  : spinMode === 'sale' && selectedSale && claimedSaleIdSet.has(selectedSale.id)
                  ? 'Penjualan Ini Sudah Diundi'
                  : isPunishmentMode
                  ? 'Putar Roulette Punishment'
                  : 'Putar Roulette Hadiah'}
              </span>
            </button>
          </div>

          {/* Right: Target Sale / Employee Selector & Item List */}
          <div className="lg:col-span-5 space-y-4">
            {/* Target Selection Card */}
            <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-100">Mode Undian</h3>
                <div className="flex items-center bg-[#0B0F17] border border-slate-800 rounded-lg p-0.5 text-[11px] font-semibold">
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => setSpinMode('trial')}
                      className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                        spinMode === 'trial'
                          ? 'bg-cyan-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Mode Trial
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSpinMode('sale')}
                    className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                      spinMode === 'sale'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Penjualan
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpinMode('manual')}
                    className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                      spinMode === 'manual'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Manual
                  </button>
                </div>
              </div>

              {isOwner && spinMode === 'trial' && (
                <div className="rounded-xl border border-cyan-800/50 bg-cyan-950/25 p-3 space-y-2.5">
                  <p className="text-xs text-cyan-200 leading-relaxed">
                    <strong className="text-cyan-300">Mode Trial Aktif:</strong> Owner bisa menguji roda <strong>Reward</strong> maupun <strong>Punishment</strong> terus-menerus tanpa masuk riwayat resmi.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuickSimulateOutcome('reward')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        !isPunishmentMode
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-[#0B0F17] text-amber-300 border-amber-700/50 hover:bg-amber-950/40'
                      }`}
                    >
                      Simulasi Reward
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickSimulateOutcome('punishment')}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        isPunishmentMode
                          ? 'bg-rose-600 text-white border-rose-500'
                          : 'bg-[#0B0F17] text-rose-300 border-rose-700/50 hover:bg-rose-950/40'
                      }`}
                    >
                      Simulasi Punishment
                    </button>
                  </div>
                </div>
              )}

              {spinMode === 'sale' ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-300">
                      Pilih Sesi Penjualan
                    </label>
                    <div className="flex items-center gap-1 text-[10px]">
                      {(
                        [
                          { key: 'unclaimed', label: 'Belum Diundi' },
                          { key: 'reward', label: 'Reward' },
                          { key: 'punishment', label: 'Punish' },
                          { key: 'all', label: 'Semua' },
                        ] as { key: SaleListFilter; label: string }[]
                      ).map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setSaleListFilter(f.key)}
                          className={`px-2 py-0.5 rounded font-bold transition cursor-pointer ${
                            saleListFilter === f.key
                              ? 'bg-slate-200 text-slate-900'
                              : 'bg-[#0B0F17] text-slate-400 hover:text-slate-200 border border-slate-800'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredSalesForDropdown.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 text-xs text-slate-400 leading-relaxed">
                      Tidak ada sesi penjualan pada filter ini. Coba pilih filter{' '}
                      <button
                        type="button"
                        onClick={() => setSaleListFilter('all')}
                        className="text-cyan-400 underline cursor-pointer"
                      >
                        Semua
                      </button>{' '}
                      atau gunakan mode{' '}
                      <button
                        type="button"
                        onClick={() => setSpinMode('manual')}
                        className="text-amber-400 underline cursor-pointer"
                      >
                        Manual
                      </button>
                      .
                    </div>
                  ) : (
                    <select
                      value={selectedSaleId}
                      onChange={(e) => setSelectedSaleId(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 py-2.5 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none"
                    >
                      {filteredSalesForDropdown.map((s) => {
                        const isClaimed = claimedSaleIdSet.has(s.id);
                        const evalSale = evaluateSalesRewardTarget(
                          { pcsSold: s.pcsSold, omzet: s.omzet },
                          config
                        );
                        const teamLabel = [...(s.hostNames || []), ...(s.adminNames || [])]
                          .filter(Boolean)
                          .slice(0, 2)
                          .join(', ');
                        return (
                          <option key={s.id} value={s.id}>
                            {isClaimed ? '[SUDAH] ' : ''}
                            {evalSale.isTargetMet ? '[REWARD] ' : '[PUNISH] '}
                            {s.date} • {s.channelName || s.salesChannel || 'Live'} • {s.pcsSold} pcs •{' '}
                            {formatRupiah(s.omzet)}
                            {teamLabel ? ` (${teamLabel})` : ''}
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Tanggal
                    </label>
                    <input
                      type="date"
                      value={manualDate}
                      onChange={(e) => setManualDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs font-semibold text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Pcs Terjual
                    </label>
                    <CommaNumberInput
                      value={manualPcs}
                      onChange={setManualPcs}
                      placeholder="51"
                      className="!bg-[#0B0F17] !border-slate-700"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Omzet Sesi (Evaluasi Target &amp; % Omzet)
                    </label>
                    <CommaNumberInput
                      value={manualOmzet}
                      onChange={setManualOmzet}
                      prefix="Rp"
                      placeholder="0"
                      className="!bg-[#0B0F17] !border-slate-700"
                    />
                  </div>
                </div>
              )}

              {/* Recipient Employee */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {isPunishmentMode ? 'Pegawai / Host Terkait' : 'Pegawai Penerima Hadiah'}{' '}
                  {isOwner && spinMode === 'trial' ? '(Opsional saat Trial)' : ''}
                </label>
                {employees.length === 0 ? (
                  <div className="text-xs text-slate-400">
                    {isOwner && spinMode === 'trial'
                      ? 'Menggunakan simulasi Owner karena belum ada pegawai terdaftar.'
                      : 'Belum ada data pegawai di toko ini.'}
                  </div>
                ) : (
                  <select
                    value={selectedEmployeeId}
                    onChange={(e) => setSelectedEmployeeId(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-[#0B0F17] px-3 py-2.5 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.roles.join(', ')})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Calculation Reference Box */}
              <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Basis Gaji {formatDateIndo(activeTargetDate)}:</span>
                  <span className="font-bold text-cyan-400 font-mono-num">
                    {formatRupiah(dailySalaryPreview)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Omzet Sesi:</span>
                  <span className="font-bold text-slate-200 font-mono-num">
                    {formatRupiah(activeSessionOmzet)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Total Omzet Hari Itu:</span>
                  <span className="font-bold text-emerald-400 font-mono-num">
                    {formatRupiah(Math.max(dailyOmzetForDate, activeSessionOmzet))}
                  </span>
                </div>
              </div>
            </div>

            {/* Session Trial Log (Owner only) */}
            {isOwner && spinMode === 'trial' && trialHistory.length > 0 && (
              <div className="bg-[#111827] border border-cyan-800/50 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                    Hasil Putaran Trial ({trialHistory.length}x)
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setTrialHistory([]);
                      if (lastSpinResult?.isTrial) setLastSpinResult(null);
                    }}
                    className="text-[11px] font-semibold text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    Reset Trial
                  </button>
                </div>
                <div className="divide-y divide-slate-800/80 max-h-[180px] overflow-y-auto pr-1">
                  {trialHistory.map((item, idx) => (
                    <div
                      key={item.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span className="text-slate-500 font-mono-num">
                          #{trialHistory.length - idx}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                            item.outcomeMode === 'punishment'
                              ? 'bg-rose-950/70 text-rose-300 border border-rose-800/60'
                              : 'bg-amber-950/70 text-amber-300 border border-amber-800/60'
                          }`}
                        >
                          {item.outcomeMode === 'punishment' ? 'Punish' : 'Reward'}
                        </span>
                        <span className="font-semibold text-slate-100 truncate">{item.prizeLabel}</span>
                      </div>
                      {item.calculatedAmount > 0 && (
                        <span className="text-emerald-400 font-mono-num font-bold text-[11px] shrink-0">
                          {formatRupiah(item.calculatedAmount)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Active Roulette Item List Preview (CHANCES STRICTLY HIDDEN) */}
            <div
              className={`bg-[#111827] border rounded-2xl p-4 space-y-3 ${
                isPunishmentMode ? 'border-rose-800/60' : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between">
                <h3
                  className={`text-xs font-bold uppercase tracking-wider ${
                    isPunishmentMode ? 'text-rose-300' : 'text-slate-300'
                  }`}
                >
                  {isPunishmentMode
                    ? `Daftar Punishment (${activeWheelItems.length})`
                    : `Daftar Hadiah (${activeWheelItems.length})`}
                </h3>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsListTab(activeOutcomeMode);
                      handleOpenSettingsTab();
                    }}
                    className="text-[11px] font-semibold text-blue-400 hover:underline cursor-pointer"
                  >
                    {isPunishmentMode ? 'Edit Punishment' : 'Edit Hadiah'}
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-800/80 max-h-[300px] overflow-y-auto pr-1">
                {activeWheelItems.map((p, idx) => (
                  <div
                    key={p.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: isPunishmentMode
                            ? activeWheelColors[idx % activeWheelColors.length]
                            : p.color || activeWheelColors[idx % activeWheelColors.length],
                        }}
                      />
                      <span className="font-semibold text-slate-200 truncate">{p.label}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SETTING TARGET, LOCK/UNLOCK, HADIAH & PUNISHMENT (KHUSUS OWNER) */}
      {isOwner && activeTab === 'settings' && (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
            <div>
              <h2 className="text-base font-extrabold text-slate-100">
                Setting Target, Akses Menu, Hadiah &amp; Punishment
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Atur kunci akses role lain, jenis target (pcs / omzet), daftar hadiah, punishment, serta persentase chance.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSettingsChances((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-700/60 bg-amber-950/40 hover:bg-amber-950/70 text-amber-300 text-xs font-semibold transition cursor-pointer"
              >
                {showSettingsChances ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Sembunyikan Chance</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Lihat / Edit Chance</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleResetDefaultSettings}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {settingsListTab === 'punishment'
                    ? 'Reset Default Punishment'
                    : 'Reset Default Hadiah'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleSaveSettings}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Pengaturan</span>
              </button>
            </div>
          </div>

          {/* Lock/Unlock & Status Controls (Owner-Only) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  {draftConfig.lockedForNonOwner ? (
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>Kunci Menu untuk Role Lain (Lock / Unlock)</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {draftConfig.lockedForNonOwner
                    ? 'Terkunci: hanya Owner yang bisa membuka menu ini.'
                    : 'Terbuka: tim bisa memutar undian (chance & setting tetap tersembunyi).'}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    lockedForNonOwner: !prev.lockedForNonOwner,
                  }))
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer shrink-0 inline-flex items-center gap-1.5 ${
                  draftConfig.lockedForNonOwner
                    ? 'bg-amber-600 text-slate-950'
                    : 'bg-emerald-600 text-white'
                }`}
              >
                {draftConfig.lockedForNonOwner ? (
                  <>
                    <Lock className="w-3.5 h-3.5" /> Terkunci
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" /> Terbuka
                  </>
                )}
              </button>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-200">Status Fitur Undian</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Aktifkan atau jeda undian Reward &amp; Punishment
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraftConfig((prev) => ({ ...prev, enabled: !prev.enabled }))
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer shrink-0 ${
                  draftConfig.enabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-700 text-slate-300'
                }`}
              >
                {draftConfig.enabled ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
          </div>

          {/* Target Criteria Builder */}
          <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Aturan Target Penjualan (Penentu Reward vs Punishment)</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Jika transaksi memenuhi target → Roulette Hadiah. Jika tidak memenuhi → Roulette Punishment.
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-cyan-950/60 border border-cyan-700/50 text-[11px] font-bold text-cyan-300">
                {formatSalesRewardTargetLabel(draftConfig)}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                  Dasar Evaluasi Target
                </label>
                <select
                  value={draftConfig.targetType}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      targetType: e.target.value as SalesRewardTargetType,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-700 bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {(Object.keys(TARGET_TYPE_LABELS) as SalesRewardTargetType[]).map((t) => (
                    <option key={t} value={t}>
                      {TARGET_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              {showDraftPcsField && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Minimal Pcs Terjual (&gt; Pcs)
                  </label>
                  <CommaNumberInput
                    value={draftConfig.minPcsExclusive}
                    onChange={(val) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        minPcsExclusive: Math.max(0, Math.floor(val)),
                      }))
                    }
                    suffix="pcs"
                    className="!bg-[#111827] !border-slate-700"
                  />
                </div>
              )}

              {showDraftOmzetField && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                    Target Omzet Sesi (&gt;= Rp)
                  </label>
                  <CommaNumberInput
                    value={draftConfig.minOmzetTarget}
                    onChange={(val) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        minOmzetTarget: Math.max(0, val),
                      }))
                    }
                    prefix="Rp"
                    className="!bg-[#111827] !border-slate-700"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Switcher between Hadiah & Punishment Editor */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5 bg-[#0B0F17] border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setSettingsListTab('reward')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  settingsListTab === 'reward'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Gift className="w-3.5 h-3.5" />
                <span>Daftar Hadiah ({draftConfig.prizes.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsListTab('punishment')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  settingsListTab === 'punishment'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Daftar Punishment ({draftConfig.punishments.length})</span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-xs text-slate-400">
                Total Chance:{' '}
                <span
                  className={`font-extrabold font-mono-num ${
                    (settingsListTab === 'punishment'
                      ? draftTotalPunishmentChance
                      : draftTotalRewardChance) > 0
                      ? 'text-amber-300'
                      : 'text-rose-400'
                  }`}
                >
                  {showSettingsChances
                    ? formatChancePercent(
                        settingsListTab === 'punishment'
                          ? draftTotalPunishmentChance
                          : draftTotalRewardChance
                      )
                    : '••• %'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleAddDraftItem(settingsListTab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                  settingsListTab === 'punishment'
                    ? 'bg-rose-600/20 border-rose-600/40 hover:bg-rose-600/30 text-rose-300'
                    : 'bg-emerald-600/20 border-emerald-600/40 hover:bg-emerald-600/30 text-emerald-300'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {settingsListTab === 'punishment' ? 'Tambah Punishment' : 'Tambah Hadiah'}
                </span>
              </button>
            </div>
          </div>

          {/* Item Editor List */}
          <div className="space-y-2.5">
            {draftItemsBeingEdited.map((item, idx) => {
              const isPunishTab = settingsListTab === 'punishment';
              const isPercentType =
                item.rewardType === 'salary_percent' ||
                item.rewardType === 'session_omzet_percent' ||
                item.rewardType === 'daily_omzet_percent';
              const isNominalNeeded =
                item.rewardType === 'fixed_cash' ||
                item.rewardType === 'item_reward' ||
                item.rewardType === 'punishment_cash_cut';
              const rawChanceText =
                chanceDraftText[item.id] !== undefined
                  ? chanceDraftText[item.id]
                  : String(item.chancePercent);

              const typeLabels = isPunishTab ? PUNISHMENT_TYPE_LABELS : REWARD_TYPE_LABELS;
              const typeKeys = Object.keys(typeLabels) as (RewardOnlyType | PunishmentOnlyType)[];

              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3.5 transition ${
                    item.isActive
                      ? 'bg-[#0B0F17] border-slate-800'
                      : 'bg-[#0B0F17]/50 border-slate-800/50 opacity-65'
                  }`}
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        #{idx + 1} {isPunishTab ? 'Nama Punishment' : 'Nama Hadiah'}
                      </label>
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) =>
                          handleUpdateDraftItem(settingsListTab, item.id, {
                            label: e.target.value,
                          })
                        }
                        placeholder={
                          isPunishTab
                            ? 'Contoh: Beresin studio live'
                            : 'Contoh: 10% penghasilan hari ini (gaji)'
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        {isPunishTab ? 'Tipe Punishment' : 'Tipe Hadiah'}
                      </label>
                      <select
                        value={
                          typeKeys.includes(item.rewardType as RewardOnlyType | PunishmentOnlyType)
                            ? item.rewardType
                            : typeKeys[0]
                        }
                        onChange={(e) =>
                          handleUpdateDraftItem(settingsListTab, item.id, {
                            rewardType: e.target.value as SalesRewardType,
                          })
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#111827] px-2.5 py-2 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none"
                      >
                        {typeKeys.map((t) => (
                          <option key={t} value={t}>
                            {(typeLabels as Record<string, string>)[t]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        {isPercentType
                          ? 'Persentase (%)'
                          : isNominalNeeded
                          ? 'Nominal (Rp)'
                          : 'Nilai (Opsional)'}
                      </label>
                      {isPercentType ? (
                        <input
                          type="text"
                          inputMode="decimal"
                          value={String(item.value)}
                          onChange={(e) =>
                            handleUpdateDraftItem(settingsListTab, item.id, {
                              value: parseDecimalInput(e.target.value),
                            })
                          }
                          className="w-full rounded-xl border border-slate-700 bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none"
                        />
                      ) : (
                        <CommaNumberInput
                          value={item.value}
                          onChange={(val) =>
                            handleUpdateDraftItem(settingsListTab, item.id, { value: val })
                          }
                          prefix="Rp"
                          className="!bg-[#111827] !border-slate-700 !py-2"
                        />
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-semibold text-amber-300 mb-1">
                        Chance (%)
                      </label>
                      {showSettingsChances ? (
                        <div className="relative">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={rawChanceText}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setChanceDraftText((prev) => ({ ...prev, [item.id]: raw }));
                              handleUpdateDraftItem(settingsListTab, item.id, {
                                chancePercent: parseDecimalInput(raw),
                              });
                            }}
                            placeholder="10"
                            className="w-full rounded-xl border border-slate-700 bg-[#111827] pl-3 pr-7 py-2 text-xs font-bold text-amber-300 font-mono-num focus:border-amber-500 focus:outline-none"
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 pointer-events-none">
                            %
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowSettingsChances(true)}
                          className="w-full rounded-xl border border-slate-700 bg-[#111827] px-3 py-2 text-xs font-bold text-slate-400 hover:text-amber-300 font-mono-num text-left flex items-center justify-between cursor-pointer"
                        >
                          <span>••• %</span>
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="md:col-span-1 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateDraftItem(settingsListTab, item.id, {
                            isActive: !item.isActive,
                          })
                        }
                        title={item.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        className={`px-2 py-2 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                          item.isActive
                            ? 'bg-emerald-950/70 border border-emerald-700/60 text-emerald-300'
                            : 'bg-slate-800 border border-slate-700 text-slate-400'
                        }`}
                      >
                        {item.isActive ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftItem(settingsListTab, item.id)}
                        title="Hapus item"
                        className="p-2 rounded-lg bg-rose-950/50 border border-rose-800/50 hover:bg-rose-900/60 text-rose-400 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: RIWAYAT REWARD & PUNISHMENT */}
      {activeTab === 'history' && (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-[#0B0F17] border border-slate-800 rounded-xl p-1">
                {(
                  [
                    { key: 'all', label: 'Semua Tipe' },
                    { key: 'reward', label: 'Reward' },
                    { key: 'punishment', label: 'Punishment' },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.key}
                    type="button"
                    onClick={() => setHistoryOutcomeFilter(o.key)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      historyOutcomeFilter === o.key
                        ? o.key === 'punishment'
                          ? 'bg-rose-600 text-white'
                          : o.key === 'reward'
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-200 text-slate-900'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 bg-[#0B0F17] border border-slate-800 rounded-xl p-1">
                {(
                  [
                    { key: 'all', label: 'Semua Status' },
                    { key: 'pending', label: 'Belum Selesai' },
                    { key: 'delivered', label: 'Selesai' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setHistoryFilter(f.key)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      historyFilter === f.key
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full lg:w-64">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari pegawai, hadiah, punishment..."
                className="w-full rounded-xl border border-slate-800 bg-[#0B0F17] pl-8 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {filteredClaims.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] py-12 px-4 text-center space-y-2">
              <Award className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-slate-300">Belum ada riwayat undian</div>
              <p className="text-xs text-slate-500">
                Putar undian di tab Undian untuk mencatat hasil Reward atau Punishment penjualan.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredClaims.map((claim) => {
                const isPunishClaim = claim.outcomeMode === 'punishment';
                return (
                  <div
                    key={claim.id}
                    className={`rounded-xl border bg-[#0B0F17] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isPunishClaim ? 'border-rose-900/60' : 'border-slate-800'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                            isPunishClaim
                              ? 'bg-rose-950/80 border border-rose-700/60 text-rose-300'
                              : 'bg-amber-950/80 border border-amber-700/60 text-amber-300'
                          }`}
                        >
                          {isPunishClaim ? 'PUNISHMENT' : 'REWARD'}
                        </span>
                        <span
                          className={`text-sm font-extrabold ${
                            isPunishClaim ? 'text-rose-300' : 'text-amber-300'
                          }`}
                        >
                          {claim.prizeLabel}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            claim.status === 'delivered'
                              ? 'bg-emerald-950/70 border border-emerald-700/60 text-emerald-300'
                              : 'bg-amber-950/70 border border-amber-700/60 text-amber-300'
                          }`}
                        >
                          {claim.status === 'delivered' ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />{' '}
                              {isPunishClaim ? 'Sudah Dijalankan' : 'Sudah Diberikan'}
                            </>
                          ) : (
                            <>
                              <Clock3 className="w-3 h-3" />{' '}
                              {isPunishClaim ? 'Belum Dijalankan' : 'Belum Diberikan'}
                            </>
                          )}
                        </span>
                      </div>
                      <div className="text-xs text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          Pegawai: <strong className="text-white">{claim.employeeName}</strong>
                        </span>
                        <span>• {formatDateIndo(claim.date)}</span>
                        <span>• {formatNumber(claim.pcsSold)} pcs</span>
                        <span>• {formatRupiah(claim.sessionOmzet)}</span>
                        {claim.saleChannelName && <span>• {claim.saleChannelName}</span>}
                      </div>
                      {claim.calculatedAmount > 0 && (
                        <div
                          className={`text-xs font-bold font-mono-num ${
                            isPunishClaim ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {isPunishClaim ? 'Nilai Denda/Potongan: ' : 'Nilai Hadiah: '}
                          {formatRupiah(claim.calculatedAmount)}
                        </div>
                      )}
                    </div>

                    {isOwner && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleClaimStatus(claim)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            claim.status === 'delivered'
                              ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          }`}
                        >
                          {claim.status === 'delivered'
                            ? 'Batalkan Status'
                            : isPunishClaim
                            ? 'Tandai Dijalankan'
                            : 'Tandai Diberikan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClaim(claim)}
                          className="p-2 rounded-lg bg-rose-950/50 border border-rose-800/50 hover:bg-rose-900/60 text-rose-400 transition cursor-pointer"
                          title="Hapus riwayat"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        type={confirmState.type}
        confirmText={confirmState.confirmText}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};
