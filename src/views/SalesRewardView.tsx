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
import {
  calculateSingleEmployeeSalary,
  resolveCurrentEmployeeProfile,
} from '../utils/employeeSalary';
import {
  PUNISHMENT_TARGET_TYPE_LABELS,
  PUNISHMENT_TYPE_LABELS,
  PunishmentOnlyType,
  REWARD_TYPE_LABELS,
  RewardOnlyType,
  SALES_ROULETTE_EFFECTIVE_DATE,
  TARGET_TYPE_LABELS,
  calculateRewardRupiahAmount,
  drawWeightedSalesReward,
  evaluateSalesRewardTarget,
  formatChancePercent,
  formatPunishmentThresholdLabel,
  formatSalesRewardTargetLabel,
  getDefaultSalesRewardConfig,
  getTotalActiveChancePercent,
  getUnclaimedSalesForRoulette,
  isDateEligibleForRouletteSpin,
  isUserOwnerForSalesReward,
} from '../utils/salesReward';
import { formatDateIndo, formatNumber, formatRupiah, getTodayString } from '../utils/formatters';
import { CommaNumberInput } from '../components/CommaNumberInput';
import { ConfirmModal } from '../components/ConfirmModal';
import { RouletteResultShareModal } from '../components/RouletteResultShareModal';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  Flame,
  Gift,
  Image as ImageIcon,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  Unlock,
  UserCheck,
  Utensils,
} from 'lucide-react';

interface SalesRewardViewProps {
  currentUser: CurrentUser;
  onBackToDashboard: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type PageMode = 'hub' | 'roulette';
type HubTab = 'overview' | 'settings' | 'history';
type SaleListFilter = 'eligible' | 'reward' | 'punishment' | 'neutral' | 'all';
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
  '#f43f5e',
  '#be123c',
  '#d97706',
  '#9f1239',
  '#b91c1c',
];

const RIM_DOT_ANGLES = Array.from({ length: 12 }, (_, i) => i * 30);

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

  // Page 1 ('hub') vs Page 2 ('roulette' bright page)
  const [pageMode, setPageMode] = useState<PageMode>('hub');
  const [activeHubTab, setActiveHubTab] = useState<HubTab>('overview');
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

  // Non-owner can ONLY use 'sale' mode; Owner can use 'trial' | 'sale' | 'manual'
  const [spinMode, setSpinMode] = useState<'trial' | 'sale' | 'manual'>(isOwner ? 'trial' : 'sale');
  const [saleListFilter, setSaleListFilter] = useState<SaleListFilter>('eligible');
  const [selectedSaleId, setSelectedSaleId] = useState<string>('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [manualDate, setManualDate] = useState<string>(() => {
    const t = getTodayString();
    return t >= SALES_ROULETTE_EFFECTIVE_DATE ? t : SALES_ROULETTE_EFFECTIVE_DATE;
  });
  const [manualPcs, setManualPcs] = useState<number>(Math.max(51, config.minPcsExclusive + 5));
  const [manualOmzet, setManualOmzet] = useState<number>(
    Math.max(2500000, config.minOmzetTarget + 500000)
  );

  const [isSpinning, setIsSpinning] = useState(false);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [lastSpinResult, setLastSpinResult] = useState<(SalesRewardClaim & { isTrial?: boolean }) | null>(null);
  const [shareModalClaim, setShareModalClaim] = useState<(SalesRewardClaim & { isTrial?: boolean }) | null>(null);
  const [trialHistory, setTrialHistory] = useState<(SalesRewardClaim & { isTrial?: boolean })[]>([]);
  const [showSettingsChances, setShowSettingsChances] = useState(false);
  const spinTimerRef = useRef<number | null>(null);

  const [chanceDraftText, setChanceDraftText] = useState<Record<string, string>>({});

  // History filter
  const [historyOutcomeFilter, setHistoryOutcomeFilter] = useState<HistoryOutcomeFilter>('all');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'pending' | 'delivered'>('all');
  const [historySearch, setHistorySearch] = useState('');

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

  // Enforce non-owner restrictions: ONLY 'sale' mode, no 'settings' tab
  useEffect(() => {
    if (!isOwner) {
      if (spinMode !== 'sale') {
        setSpinMode('sale');
      }
      if (activeHubTab === 'settings') {
        setActiveHubTab('overview');
      }
    }
  }, [isOwner, spinMode, activeHubTab]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) {
        window.clearTimeout(spinTimerRef.current);
      }
    };
  }, []);

  const ownEmployeeProfile = useMemo(
    () => resolveCurrentEmployeeProfile(currentUser),
    [currentUser]
  );

  const rewardSummaryLabel = useMemo(() => formatSalesRewardTargetLabel(config), [config]);
  const punishmentSummaryLabel = useMemo(
    () => formatPunishmentThresholdLabel(config),
    [config]
  );

  const claimedSaleIdSet = useMemo(
    () => new Set(claims.map((c) => c.saleId).filter((id): id is string => Boolean(id))),
    [claims]
  );

  const allSalesSorted = useMemo(
    () =>
      sales
        .filter((s) => !s.isDeleted && isDateEligibleForRouletteSpin(s.date))
        .sort(
          (a, b) =>
            (b.date || '').localeCompare(a.date || '') ||
            (b.createdAt || '').localeCompare(a.createdAt || '')
        ),
    [sales]
  );

  const salesZoneCounts = useMemo(() => {
    let reward = 0;
    let neutral = 0;
    let punishment = 0;
    let unclaimedEligible = 0;

    allSalesSorted.forEach((s) => {
      const ev = evaluateSalesRewardTarget({ pcsSold: s.pcsSold, omzet: s.omzet }, config);
      if (ev.zone === 'reward') reward += 1;
      else if (ev.zone === 'punishment') punishment += 1;
      else neutral += 1;

      if (ev.zone !== 'neutral' && !claimedSaleIdSet.has(s.id)) {
        unclaimedEligible += 1;
      }
    });

    return { reward, neutral, punishment, unclaimedEligible };
  }, [allSalesSorted, config, claimedSaleIdSet]);

  const unclaimedRouletteSales = useMemo(
    () => getUnclaimedSalesForRoulette(sales, claims, config),
    [sales, claims, config]
  );

  const filteredSalesForDropdown = useMemo(() => {
    return allSalesSorted.filter((s) => {
      const isClaimed = claimedSaleIdSet.has(s.id);
      const ev = evaluateSalesRewardTarget({ pcsSold: s.pcsSold, omzet: s.omzet }, config);
      if (saleListFilter === 'eligible') return !isClaimed && ev.zone !== 'neutral';
      if (saleListFilter === 'reward') return ev.zone === 'reward';
      if (saleListFilter === 'punishment') return ev.zone === 'punishment';
      if (saleListFilter === 'neutral') return ev.zone === 'neutral';
      return true;
    });
  }, [allSalesSorted, claimedSaleIdSet, config, saleListFilter]);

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

  // Suggest default employee for Owner; non-Owner always locked to ownEmployeeProfile
  useEffect(() => {
    if (!isOwner) {
      setSelectedEmployeeId(ownEmployeeProfile.id);
      return;
    }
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
  }, [isOwner, ownEmployeeProfile.id, spinMode, selectedSale, employees, selectedEmployeeId]);

  const effectiveSpinMode = isOwner ? spinMode : 'sale';
  const activeTargetDate =
    effectiveSpinMode === 'sale' ? selectedSale?.date || getTodayString() : manualDate;
  const activeSessionOmzet =
    effectiveSpinMode === 'sale' ? selectedSale?.omzet || 0 : manualOmzet;
  const activePcsSold =
    effectiveSpinMode === 'sale' ? selectedSale?.pcsSold || 0 : manualPcs;

  const targetEvaluation = useMemo(
    () =>
      evaluateSalesRewardTarget(
        { pcsSold: activePcsSold, omzet: activeSessionOmzet },
        config
      ),
    [activePcsSold, activeSessionOmzet, config]
  );

  const activeZone = targetEvaluation.zone; // 'reward' | 'neutral' | 'punishment'
  const isPunishmentMode = activeZone === 'punishment';
  const isNeutralZone = activeZone === 'neutral';
  const activeOutcomeMode: SalesRewardOutcomeMode = isPunishmentMode ? 'punishment' : 'reward';

  const dailyOmzetForDate = useMemo(
    () =>
      sales
        .filter((s) => !s.isDeleted && s.date === activeTargetDate)
        .reduce((acc, s) => acc + (s.omzet || 0), 0),
    [sales, activeTargetDate]
  );

  // For non-Owner, recipient is strictly their own account!
  const recipientEmployee = useMemo(() => {
    if (!isOwner) return ownEmployeeProfile;
    return employees.find((e) => e.id === selectedEmployeeId) || null;
  }, [isOwner, ownEmployeeProfile, employees, selectedEmployeeId]);

  const dailySalaryPreview = useMemo(() => {
    if (!recipientEmployee || !activeTargetDate) return 0;
    try {
      const summary = calculateSingleEmployeeSalary(
        storeId,
        recipientEmployee,
        attendance,
        sales,
        steamSortirLogs,
        (d) => d === activeTargetDate
      );
      return Math.max(0, Math.round(summary.currentPeriodSalary || 0));
    } catch {
      return 0;
    }
  }, [storeId, recipientEmployee, attendance, sales, steamSortirLogs, activeTargetDate]);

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

  // Role Lock Gate: block non-owner when Owner locks the menu
  if (!isOwner && config.lockedForNonOwner) {
    return (
      <div className="rounded-3xl bg-gradient-to-br from-amber-50 via-white to-sky-50 border border-amber-200/80 shadow-lg p-6 sm:p-8 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 border border-amber-300 text-amber-600 flex items-center justify-center shadow-sm">
          <Lock className="w-7 h-7" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Menu Terkunci
          </span>
          <h2 className="text-lg font-extrabold text-slate-900">
            Reward &amp; Punishment Penjualan Masih Terkunci
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Saat ini Owner mengunci akses menu Reward &amp; Punishment untuk role selain Owner. Hubungi Owner jika menu perlu dibuka.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToDashboard}
          className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
        >
          Kembali ke Beranda
        </button>
      </div>
    );
  }

  const openRoulettePage = () => {
    setPageMode('roulette');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const backToHubPage = (targetTab: HubTab = 'overview') => {
    setActiveHubTab(targetTab);
    setPageMode('hub');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenSettingsTab = () => {
    if (!isOwner) return;
    const fresh = StorageService.getSalesRewardConfig(storeId);
    setDraftConfig(fresh);
    setChanceDraftText(buildChanceDraftMap(fresh));
    setActiveHubTab('settings');
    setPageMode('hub');
  };

  const handleQuickSimulateZone = (zone: 'reward' | 'neutral' | 'punishment') => {
    const rewardPcs = Math.max(1, Number(config.minPcsExclusive ?? 50));
    const rewardOmzet = Math.max(0, Number(config.minOmzetTarget ?? 2000000));
    const punishPcs = Math.max(0, Number(config.maxPcsForPunishment ?? 30));
    const punishOmzet = Math.max(0, Number(config.maxOmzetForPunishment ?? 1000000));

    if (zone === 'reward') {
      setManualPcs(rewardPcs + 5);
      setManualOmzet(Math.max(rewardOmzet + 250000, 500000));
    } else if (zone === 'punishment') {
      setManualPcs(Math.max(0, punishPcs > 0 ? punishPcs - 5 : 0));
      setManualOmzet(Math.max(0, punishOmzet > 0 ? Math.floor(punishOmzet * 0.5) : 0));
    } else {
      const midPcs = Math.max(punishPcs, Math.floor((punishPcs + rewardPcs) / 2));
      const midOmzet = Math.max(punishOmzet, Math.floor((punishOmzet + rewardOmzet) / 2));
      setManualPcs(midPcs <= rewardPcs ? midPcs : rewardPcs);
      setManualOmzet(midOmzet < rewardOmzet ? midOmzet : Math.max(0, rewardOmzet - 100000));
    }
  };

  const handleStartSpin = () => {
    if (isSpinning) return;
    const isTrial = isOwner && effectiveSpinMode === 'trial';

    if (!isTrial && !config.enabled) {
      onNotify('Fitur Reward & Punishment sedang dinonaktifkan di Setting Owner.', 'error');
      return;
    }

    if (isNeutralZone) {
      onNotify(
        'Transaksi berada di Zona Aman (tidak memenuhi target Reward dan tidak masuk batas Punishment). Tidak ada roulette yang perlu diputar.',
        'info'
      );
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

    if (!isTrial && !recipientEmployee) {
      onNotify('Data pegawai penerima tidak ditemukan.', 'error');
      return;
    }

    if (!isTrial && !isDateEligibleForRouletteSpin(activeTargetDate)) {
      onNotify(
        'Spin roulette hanya berlaku untuk transaksi mulai tanggal 7 Desember 2026.',
        'error'
      );
      return;
    }

    if (effectiveSpinMode === 'sale') {
      if (!selectedSale) {
        onNotify('Pilih transaksi penjualan terlebih dahulu.', 'error');
        return;
      }
      if (!isDateEligibleForRouletteSpin(selectedSale.date)) {
        onNotify(
          'Spin roulette hanya berlaku untuk penjualan sejak tanggal 7 Desember 2026.',
          'error'
        );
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

    const recipientName = recipientEmployee?.name || currentUser.name || currentUser.username || 'Pegawai';
    const calculatedAmount = calculateRewardRupiahAmount(drawn.prize, {
      dailySalaryBase: dailySalaryPreview,
      sessionOmzet: activeSessionOmzet,
      dailyOmzet: Math.max(dailyOmzetForDate, activeSessionOmzet),
    });

    const newClaim: SalesRewardClaim & { isTrial?: boolean } = {
      id: `${isTrial ? 'trial' : activeOutcomeMode}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      storeId,
      date: activeTargetDate,
      ...(effectiveSpinMode === 'sale' && selectedSale
        ? {
            saleId: selectedSale.id,
            saleChannelName: selectedSale.channelName || selectedSale.salesChannel || 'Penjualan',
          }
        : { saleChannelName: isTrial ? 'Mode Trial Owner' : 'Undian Manual' }),
      employeeId: recipientEmployee?.id || '',
      employeeName: recipientName,
      pcsSold: activePcsSold,
      sessionOmzet: activeSessionOmzet,
      dailyOmzet: Math.max(dailyOmzetForDate, activeSessionOmzet),
      dailySalaryBase: dailySalaryPreview,
      outcomeMode: activeOutcomeMode,
      targetMet: targetEvaluation.isTargetMet,
      targetSummary: isPunishmentMode ? punishmentSummaryLabel : rewardSummaryLabel,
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

    if (cleanedPrizes.length === 0 || cleanedPunishments.length === 0) {
      onNotify('Minimal harus ada 1 item hadiah dan 1 item punishment.', 'error');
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
        punishmentEnabled: Boolean(draftConfig.punishmentEnabled),
        maxPcsForPunishment: Math.max(0, Math.floor(Number(draftConfig.maxPcsForPunishment ?? 30))),
        maxOmzetForPunishment: Math.max(0, Math.round(Number(draftConfig.maxOmzetForPunishment ?? 0))),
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

  const showDraftRewardPcs =
    draftConfig.targetType === 'pcs' ||
    draftConfig.targetType === 'pcs_or_omzet' ||
    draftConfig.targetType === 'pcs_and_omzet';
  const showDraftRewardOmzet =
    draftConfig.targetType === 'omzet' ||
    draftConfig.targetType === 'pcs_or_omzet' ||
    draftConfig.targetType === 'pcs_and_omzet';

  const showDraftPunishPcs =
    draftConfig.punishmentTargetType === 'pcs' ||
    draftConfig.punishmentTargetType === 'pcs_or_omzet' ||
    draftConfig.punishmentTargetType === 'pcs_and_omzet';
  const showDraftPunishOmzet =
    draftConfig.punishmentTargetType === 'omzet' ||
    draftConfig.punishmentTargetType === 'pcs_or_omzet' ||
    draftConfig.punishmentTargetType === 'pcs_and_omzet';

  // =========================================================================
  // PAGE 2: DEDICATED BRIGHT / CERAH ROULETTE PAGE (BOTH OWNER & NON-OWNER)
  // =========================================================================
  if (pageMode === 'roulette') {
    const pageBg = isPunishmentMode
      ? 'from-rose-50 via-orange-50/70 to-amber-50 border-rose-200'
      : isNeutralZone
      ? 'from-sky-50 via-white to-emerald-50 border-sky-200'
      : 'from-amber-50 via-white to-sky-50 border-amber-200';

    return (
      <div
        className={`rounded-3xl bg-gradient-to-br ${pageBg} border shadow-xl p-4 sm:p-6 space-y-5 text-slate-900`}
      >
        {/* Top Bar Page 2 */}
        <div className="bg-white/90 backdrop-blur-sm border border-white rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => backToHubPage('overview')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                  {isPunishmentMode
                    ? 'Roulette Punishment'
                    : isNeutralZone
                    ? 'Roulette Reward & Punishment'
                    : 'Roulette Hadiah (Reward)'}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border ${
                    isPunishmentMode
                      ? 'bg-rose-100 border-rose-300 text-rose-700'
                      : isNeutralZone
                      ? 'bg-sky-100 border-sky-300 text-sky-700'
                      : 'bg-amber-100 border-amber-300 text-amber-800'
                  }`}
                >
                  {isPunishmentMode ? 'Punishment' : isNeutralZone ? 'Zona Aman' : 'Reward'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                Reward: {rewardSummaryLabel} • Punishment: {punishmentSummaryLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => backToHubPage('history')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-bold transition cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Riwayat ({claims.length})</span>
          </button>
        </div>

        {/* Roulette & Controls Grid (Bright / Cerah Theme) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Bright Roulette Wheel Stage */}
          <div
            className={`lg:col-span-7 bg-white rounded-3xl border p-5 sm:p-6 shadow-lg flex flex-col items-center justify-between gap-5 ${
              isPunishmentMode
                ? 'border-rose-200 shadow-rose-500/10'
                : isNeutralZone
                ? 'border-sky-200 shadow-sky-500/10'
                : 'border-amber-200 shadow-amber-500/10'
            }`}
          >
            <div className="w-full flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 flex flex-wrap items-center gap-2">
                  {isPunishmentMode ? (
                    <Flame className="w-5 h-5 text-rose-500" />
                  ) : isNeutralZone ? (
                    <ShieldCheck className="w-5 h-5 text-sky-600" />
                  ) : (
                    <Sparkles className="w-5 h-5 text-amber-500" />
                  )}
                  <span>
                    {isPunishmentMode
                      ? 'Putar Roda Punishment'
                      : isNeutralZone
                      ? 'Status Zona Aman (Netral)'
                      : 'Putar Roda Hadiah (Reward)'}
                  </span>
                  {isOwner && effectiveSpinMode === 'trial' && (
                    <span className="px-2 py-0.5 rounded-md bg-cyan-100 border border-cyan-300 text-[10px] font-extrabold text-cyan-800 uppercase">
                      Mode Trial
                    </span>
                  )}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isPunishmentMode
                    ? 'Penjualan masuk batas Punishment — putar roda untuk menentukan hasil.'
                    : isNeutralZone
                    ? 'Belum mencapai target Reward, namun aman di atas batas Punishment.'
                    : 'Selamat! Target Reward tercapai — putar roda untuk klaim hadiah.'}
                </p>
              </div>
            </div>

            {/* 3-Zone Evaluation Card */}
            <div
              className={`w-full rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                isPunishmentMode
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : isNeutralZone
                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {isPunishmentMode ? (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                ) : isNeutralZone ? (
                  <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                <span>
                  {isPunishmentMode ? (
                    <>
                      <strong>Masuk Batas Punishment</strong> ({formatNumber(activePcsSold)} pcs •{' '}
                      {formatRupiah(activeSessionOmzet)})
                    </>
                  ) : isNeutralZone ? (
                    <>
                      <strong>Zona Aman (Netral)</strong> ({formatNumber(activePcsSold)} pcs •{' '}
                      {formatRupiah(activeSessionOmzet)}) — Tidak ada Reward maupun Punishment
                    </>
                  ) : (
                    <>
                      <strong>Target Reward Tercapai</strong> ({formatNumber(activePcsSold)} pcs •{' '}
                      {formatRupiah(activeSessionOmzet)})
                    </>
                  )}
                </span>
              </div>
              <span className="text-[11px] font-semibold opacity-75">
                {isPunishmentMode
                  ? `Batas: ${punishmentSummaryLabel}`
                  : `Target: ${rewardSummaryLabel}`}
              </span>
            </div>

            {/* Playful Bright Wheel Stage */}
            <div className="relative flex flex-col items-center justify-center my-1">
              {/* Top Pointer */}
              <div className="z-20 -mb-3 flex flex-col items-center pointer-events-none">
                <div
                  className={`w-0 h-0 border-l-[13px] border-l-transparent border-r-[13px] border-r-transparent border-t-[24px] ${
                    isPunishmentMode
                      ? 'border-t-rose-600 drop-shadow-[0_3px_8px_rgba(225,29,72,0.55)]'
                      : 'border-t-amber-500 drop-shadow-[0_3px_8px_rgba(245,158,11,0.55)]'
                  }`}
                />
              </div>

              <div
                className={`relative w-[290px] h-[290px] sm:w-[330px] sm:h-[330px] rounded-full p-3.5 transition-all ${
                  isPunishmentMode
                    ? 'bg-gradient-to-br from-rose-500 via-red-600 to-orange-500 shadow-[0_14px_38px_rgba(225,29,72,0.28)]'
                    : isNeutralZone
                    ? 'bg-gradient-to-br from-sky-300 via-cyan-400 to-teal-400 opacity-75 shadow-[0_12px_30px_rgba(14,165,233,0.18)]'
                    : 'bg-gradient-to-br from-amber-400 via-yellow-400 to-orange-400 shadow-[0_14px_38px_rgba(245,158,11,0.3)]'
                }`}
              >
                {/* Decorative Rim Dots */}
                {RIM_DOT_ANGLES.map((deg) => (
                  <span
                    key={deg}
                    className="absolute w-2 h-2 rounded-full bg-white/95 shadow-sm pointer-events-none"
                    style={{
                      top: '50%',
                      left: '50%',
                      transform: `translate(-50%, -50%) rotate(${deg}deg) translateY(-140px)`,
                    }}
                  />
                ))}

                <div className="w-full h-full rounded-full bg-white p-1 shadow-inner relative">
                  <svg
                    viewBox="0 0 320 320"
                    className="w-full h-full rounded-full"
                    style={{
                      transform: `rotate(${wheelRotation}deg)`,
                      transition: isSpinning
                        ? `transform ${
                            isOwner && effectiveSpinMode === 'trial' ? '2.4s' : '3.5s'
                          } cubic-bezier(0.12, 0.86, 0.16, 1)`
                        : 'none',
                    }}
                  >
                    {wheelSlices.length === 0 ? (
                      <circle cx="160" cy="160" r="152" fill="#e2e8f0" />
                    ) : (
                      wheelSlices.map((s) => (
                        <g key={s.prize.id}>
                          <path
                            d={s.pathData}
                            fill={s.color}
                            stroke="#ffffff"
                            strokeWidth="2.5"
                          />
                          <text
                            x={s.tx}
                            y={s.ty}
                            fill="#ffffff"
                            fontSize={activeWheelItems.length > 8 ? '8.5' : '10'}
                            fontWeight="800"
                            textAnchor="middle"
                            dominantBaseline="middle"
                            transform={`rotate(${s.textRotate}, ${s.tx}, ${s.ty})`}
                            style={{ textShadow: '0 1px 3px rgba(0,0,0,0.65)' }}
                          >
                            {truncateLabel(s.prize.label, activeWheelItems.length > 8 ? 16 : 20)}
                          </text>
                        </g>
                      ))
                    )}
                    <circle
                      cx="160"
                      cy="160"
                      r="25"
                      fill="#ffffff"
                      stroke={isPunishmentMode ? '#e11d48' : '#f59e0b'}
                      strokeWidth="4"
                    />
                  </svg>

                  {/* Center Emblem */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    {isPunishmentMode ? (
                      <Flame className="w-5 h-5 text-rose-600" />
                    ) : (
                      <Gift className="w-5 h-5 text-amber-500" />
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Spin Result Banner (Bright Theme) */}
            {lastSpinResult && !isSpinning && (
              <div
                className={`w-full rounded-2xl border p-4 space-y-2 shadow-sm ${
                  lastSpinResult.outcomeMode === 'punishment'
                    ? 'border-rose-300 bg-rose-50'
                    : lastSpinResult.isTrial
                    ? 'border-cyan-300 bg-cyan-50'
                    : 'border-amber-300 bg-amber-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider ${
                      lastSpinResult.outcomeMode === 'punishment'
                        ? 'text-rose-700'
                        : lastSpinResult.isTrial
                        ? 'text-cyan-800'
                        : 'text-amber-800'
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
                      : 'Selamat! Hadiah Tersimpan!'}
                  </span>
                  {lastSpinResult.isTrial && (
                    <span className="px-2 py-0.5 rounded-md bg-cyan-200/70 text-cyan-900 text-[10px] font-bold">
                      Putaran #{trialHistory.length}
                    </span>
                  )}
                </div>
                <div className="text-lg font-extrabold text-slate-900">
                  {lastSpinResult.prizeLabel}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                  <span>
                    {lastSpinResult.outcomeMode === 'punishment' ? 'Pegawai' : 'Penerima'}:{' '}
                    <strong className="text-slate-900">{lastSpinResult.employeeName}</strong> (
                    {formatNumber(lastSpinResult.pcsSold)} pcs • {formatRupiah(lastSpinResult.sessionOmzet)})
                  </span>
                  {lastSpinResult.calculatedAmount > 0 ? (
                    <span
                      className={`font-extrabold font-mono-num ${
                        lastSpinResult.outcomeMode === 'punishment' ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {lastSpinResult.outcomeMode === 'punishment' ? 'Denda/Potongan: ' : 'Nominal: '}
                      {formatRupiah(lastSpinResult.calculatedAmount)}
                    </span>
                  ) : (
                    <span
                      className={`font-bold inline-flex items-center gap-1 ${
                        lastSpinResult.outcomeMode === 'punishment' ? 'text-rose-700' : 'text-amber-700'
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
                  <p className="text-[11px] text-slate-600">
                    Dihitung dari {lastSpinResult.rewardValue}% × Gaji hari itu (
                    {formatRupiah(lastSpinResult.dailySalaryBase)})
                  </p>
                )}
                {lastSpinResult.rewardType === 'session_omzet_percent' && (
                  <p className="text-[11px] text-slate-600">
                    Dihitung dari {lastSpinResult.rewardValue}% × Omzet sesi (
                    {formatRupiah(lastSpinResult.sessionOmzet)})
                  </p>
                )}
                {lastSpinResult.rewardType === 'daily_omzet_percent' && (
                  <p className="text-[11px] text-slate-600">
                    Dihitung dari {lastSpinResult.rewardValue}% × Omzet hari itu (
                    {formatRupiah(lastSpinResult.dailyOmzet)})
                  </p>
                )}

                <div className="pt-1 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShareModalClaim(lastSpinResult)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold text-white shadow-sm transition cursor-pointer ${
                      lastSpinResult.outcomeMode === 'punishment'
                        ? 'bg-rose-600 hover:bg-rose-500'
                        : 'bg-emerald-600 hover:bg-emerald-500'
                    }`}
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Bagikan Foto ke Grup</span>
                  </button>
                </div>
              </div>
            )}

            {/* Spin Button */}
            <button
              type="button"
              onClick={handleStartSpin}
              disabled={
                isSpinning ||
                isNeutralZone ||
                activeWheelItems.length === 0 ||
                (!(isOwner && effectiveSpinMode === 'trial') &&
                  (!config.enabled ||
                    !recipientEmployee ||
                    (effectiveSpinMode === 'sale' &&
                      (!selectedSale || claimedSaleIdSet.has(selectedSale.id)))))
              }
              className={`w-full py-3.5 px-5 rounded-2xl disabled:bg-slate-200 disabled:text-slate-400 font-extrabold text-sm transition cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg ${
                isNeutralZone
                  ? 'bg-slate-200 text-slate-500 shadow-none'
                  : isPunishmentMode
                  ? 'bg-gradient-to-r from-rose-600 to-orange-500 hover:from-rose-500 hover:to-orange-400 text-white shadow-rose-500/25'
                  : isOwner && effectiveSpinMode === 'trial'
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-cyan-500/25'
                  : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-white shadow-amber-500/25'
              }`}
            >
              {isOwner && effectiveSpinMode === 'trial' ? (
                <Play className={`w-4 h-4 ${isSpinning ? 'animate-spin' : ''}`} />
              ) : isPunishmentMode ? (
                <Flame className={`w-4 h-4 ${isSpinning ? 'animate-spin' : ''}`} />
              ) : (
                <Sparkles className={`w-4 h-4 ${isSpinning ? 'animate-spin' : ''}`} />
              )}
              <span>
                {isSpinning
                  ? isPunishmentMode
                    ? 'Memutar Roulette Punishment...'
                    : 'Mengundi Hadiah...'
                  : isNeutralZone
                  ? 'Zona Aman — Tidak Ada Undian Reward / Punishment'
                  : isOwner && effectiveSpinMode === 'trial'
                  ? isPunishmentMode
                    ? 'Putar Punishment (Mode Trial)'
                    : 'Putar Hadiah (Mode Trial)'
                  : effectiveSpinMode === 'sale' && selectedSale && claimedSaleIdSet.has(selectedSale.id)
                  ? 'Penjualan Ini Sudah Diundi'
                  : isPunishmentMode
                  ? 'Putar Roulette Punishment'
                  : 'Putar Roulette Hadiah'}
              </span>
            </button>
          </div>

          {/* Right Column: Bright Controls & Item List */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-sm space-y-4">
              {/* Owner sees Mode Trial | Penjualan | Manual; Non-owner ONLY sees Mode Penjualan */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-slate-900">
                  {isOwner ? 'Mode Undian' : 'Undian Penjualan'}
                </h3>
                {isOwner ? (
                  <div className="flex items-center bg-slate-100 border border-slate-200 rounded-xl p-1 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setSpinMode('trial')}
                      className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                        spinMode === 'trial'
                          ? 'bg-cyan-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Mode Trial
                    </button>
                    <button
                      type="button"
                      onClick={() => setSpinMode('sale')}
                      className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                        spinMode === 'sale'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Penjualan
                    </button>
                    <button
                      type="button"
                      onClick={() => setSpinMode('manual')}
                      className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                        spinMode === 'manual'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Manual
                    </button>
                  </div>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-bold">
                    Mode Penjualan
                  </span>
                )}
              </div>

              {/* Owner Trial Preset Helper */}
              {isOwner && effectiveSpinMode === 'trial' && (
                <div className="rounded-2xl border border-cyan-200 bg-cyan-50/70 p-3 space-y-2.5">
                  <p className="text-xs text-cyan-900 leading-relaxed">
                    <strong>Mode Trial Owner:</strong> Uji roda <strong>Reward</strong>, <strong>Zona Aman</strong>, atau <strong>Punishment</strong> tanpa masuk riwayat resmi.
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleQuickSimulateZone('reward')}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        activeZone === 'reward'
                          ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                          : 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50'
                      }`}
                    >
                      Reward
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickSimulateZone('neutral')}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        activeZone === 'neutral'
                          ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                          : 'bg-white text-sky-700 border-sky-200 hover:bg-sky-50'
                      }`}
                    >
                      Zona Aman
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickSimulateZone('punishment')}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        activeZone === 'punishment'
                          ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                          : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                      }`}
                    >
                      Punishment
                    </button>
                  </div>
                </div>
              )}

              {/* Sale Selector vs Manual/Trial Inputs */}
              {effectiveSpinMode === 'sale' ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Pilih Sesi Penjualan
                    </label>
                    <div className="flex flex-wrap items-center gap-1 text-[10px]">
                      {(
                        [
                          { key: 'eligible', label: 'Siap Diundi' },
                          { key: 'reward', label: 'Reward' },
                          { key: 'punishment', label: 'Punish' },
                          { key: 'neutral', label: 'Aman' },
                          { key: 'all', label: 'Semua' },
                        ] as { key: SaleListFilter; label: string }[]
                      ).map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setSaleListFilter(f.key)}
                          className={`px-2 py-0.5 rounded-md font-bold transition cursor-pointer border ${
                            saleListFilter === f.key
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-600 hover:text-slate-900 border-slate-200'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredSalesForDropdown.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 leading-relaxed">
                      Tidak ada sesi penjualan pada filter ini. Coba pilih filter{' '}
                      <button
                        type="button"
                        onClick={() => setSaleListFilter('all')}
                        className="text-blue-600 font-bold underline cursor-pointer"
                      >
                        Semua
                      </button>
                      {isOwner && (
                        <>
                          {' '}
                          atau gunakan mode{' '}
                          <button
                            type="button"
                            onClick={() => setSpinMode('manual')}
                            className="text-amber-600 font-bold underline cursor-pointer"
                          >
                            Manual
                          </button>
                        </>
                      )}
                      .
                    </div>
                  ) : (
                    <select
                      value={selectedSaleId}
                      onChange={(e) => setSelectedSaleId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                    >
                      {filteredSalesForDropdown.map((s) => {
                        const isClaimed = claimedSaleIdSet.has(s.id);
                        const evalSale = evaluateSalesRewardTarget(
                          { pcsSold: s.pcsSold, omzet: s.omzet },
                          config
                        );
                        const zoneTag =
                          evalSale.zone === 'reward'
                            ? '[REWARD]'
                            : evalSale.zone === 'punishment'
                            ? '[PUNISH]'
                            : '[AMAN]';
                        const teamLabel = [...(s.hostNames || []), ...(s.adminNames || [])]
                          .filter(Boolean)
                          .slice(0, 2)
                          .join(', ');
                        return (
                          <option key={s.id} value={s.id}>
                            {isClaimed ? '[SUDAH] ' : ''}
                            {zoneTag} {s.date} • {s.channelName || s.salesChannel || 'Live'} •{' '}
                            {s.pcsSold} pcs • {formatRupiah(s.omzet)}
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
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Tanggal (Sejak 7 Des 2026)
                    </label>
                    <input
                      type="date"
                      min={SALES_ROULETTE_EFFECTIVE_DATE}
                      value={manualDate}
                      onChange={(e) => setManualDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Pcs Terjual
                    </label>
                    <CommaNumberInput
                      value={manualPcs}
                      onChange={setManualPcs}
                      placeholder="51"
                      className="!bg-white !border-slate-300 !text-slate-900 !placeholder-slate-400 focus:!border-blue-500 focus:!ring-blue-500"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Omzet Sesi (Evaluasi Target &amp; % Omzet)
                    </label>
                    <CommaNumberInput
                      value={manualOmzet}
                      onChange={setManualOmzet}
                      prefix="Rp"
                      placeholder="0"
                      className="!bg-white !border-slate-300 !text-slate-900 !placeholder-slate-400 focus:!border-blue-500 focus:!ring-blue-500"
                    />
                  </div>
                </div>
              )}

              {/* Recipient Employee: Owner can pick; Non-Owner strictly locked to own account */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isOwner
                    ? isPunishmentMode
                      ? 'Pegawai / Host Terkait'
                      : 'Pegawai Penerima Hadiah'
                    : 'Akun Penerima (Otomatis Akun Anda)'}
                </label>
                {!isOwner ? (
                  <div className="w-full rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserCheck className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        {ownEmployeeProfile.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold text-blue-700 uppercase shrink-0">
                      Akun Sendiri
                    </span>
                  </div>
                ) : employees.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    {effectiveSpinMode === 'trial'
                      ? 'Menggunakan simulasi Owner karena belum ada pegawai terdaftar.'
                      : 'Belum ada data pegawai di toko ini.'}
                  </div>
                ) : (
                  <select
                    value={selectedEmployeeId}
                    onChange={(e) => setSelectedEmployeeId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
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
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Basis Gaji {formatDateIndo(activeTargetDate)}:</span>
                  <span className="font-extrabold text-blue-700 font-mono-num">
                    {formatRupiah(dailySalaryPreview)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Omzet Sesi:</span>
                  <span className="font-bold text-slate-900 font-mono-num">
                    {formatRupiah(activeSessionOmzet)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Total Omzet Hari Itu:</span>
                  <span className="font-extrabold text-emerald-700 font-mono-num">
                    {formatRupiah(Math.max(dailyOmzetForDate, activeSessionOmzet))}
                  </span>
                </div>
              </div>
            </div>

            {/* Session Trial Log (Owner only) */}
            {isOwner && effectiveSpinMode === 'trial' && trialHistory.length > 0 && (
              <div className="bg-white border border-cyan-200 rounded-3xl p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-cyan-800">
                    Hasil Putaran Trial ({trialHistory.length}x)
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setTrialHistory([]);
                      if (lastSpinResult?.isTrial) setLastSpinResult(null);
                    }}
                    className="text-[11px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    Reset Trial
                  </button>
                </div>
                <div className="divide-y divide-slate-100 max-h-[180px] overflow-y-auto pr-1">
                  {trialHistory.map((item, idx) => (
                    <div
                      key={item.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span className="text-slate-400 font-mono-num">
                          #{trialHistory.length - idx}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                            item.outcomeMode === 'punishment'
                              ? 'bg-rose-100 text-rose-700 border border-rose-200'
                              : 'bg-amber-100 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {item.outcomeMode === 'punishment' ? 'Punish' : 'Reward'}
                        </span>
                        <span className="font-semibold text-slate-800 truncate">{item.prizeLabel}</span>
                      </div>
                      {item.calculatedAmount > 0 && (
                        <span className="text-emerald-700 font-mono-num font-bold text-[11px] shrink-0">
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
              className={`bg-white border rounded-3xl p-4 sm:p-5 shadow-sm space-y-3 ${
                isPunishmentMode ? 'border-rose-200' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <h3
                  className={`text-xs font-extrabold uppercase tracking-wider ${
                    isPunishmentMode ? 'text-rose-700' : 'text-slate-700'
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
                    className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    {isPunishmentMode ? 'Edit Punishment' : 'Edit Hadiah'}
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100 max-h-[280px] overflow-y-auto pr-1">
                {activeWheelItems.map((p, idx) => (
                  <div
                    key={p.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 shadow-xs"
                        style={{
                          backgroundColor: isPunishmentMode
                            ? activeWheelColors[idx % activeWheelColors.length]
                            : p.color || activeWheelColors[idx % activeWheelColors.length],
                        }}
                      />
                      <span className="font-semibold text-slate-800 truncate">{p.label}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <RouletteResultShareModal
          isOpen={Boolean(shareModalClaim)}
          onClose={() => setShareModalClaim(null)}
          claim={shareModalClaim}
          storeName={currentUser.storeName || 'Seller Profit'}
          onNotify={onNotify}
        />
      </div>
    );
  }

  // =========================================================================
  // PAGE 1: BRIGHT & LIVELY REWARD HUB (OVERVIEW, SETTINGS [OWNER], HISTORY)
  // =========================================================================
  return (
    <div className="rounded-3xl bg-gradient-to-br from-amber-50/90 via-white to-sky-50/90 border border-amber-200/80 shadow-xl p-4 sm:p-6 space-y-5 text-slate-900">
      {/* Header Banner */}
      <div className="bg-white/95 border border-amber-100 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md shadow-amber-500/20 flex items-center justify-center shrink-0">
            <Gift className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Reward &amp; Punishment Penjualan
              </h1>
              {isOwner && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider ${
                    config.lockedForNonOwner
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-emerald-50 border-emerald-300 text-emerald-700'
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
            <p className="text-xs text-slate-600 mt-1">
              Target Reward (<strong className="text-amber-700">{rewardSummaryLabel}</strong>) • Batas Punishment (<strong className="text-rose-600">{punishmentSummaryLabel}</strong>). Di antara keduanya adalah Zona Aman.
            </p>
          </div>
        </div>

        {/* Sub-tab switcher */}
        <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-xl p-1 shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setActiveHubTab('overview')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeHubTab === 'overview'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Ringkasan</span>
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={handleOpenSettingsTab}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                activeHubTab === 'settings'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Setting</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveHubTab('history')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              activeHubTab === 'history'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Riwayat ({claims.length})</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-amber-200/80 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-bold text-amber-700">Target Reward Tercapai</div>
          <div className="text-xl font-extrabold text-slate-900 font-mono-num mt-1">
            {formatNumber(salesZoneCounts.reward)} sesi
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {formatNumber(salesZoneCounts.unclaimedEligible)} siap diundi total
          </div>
        </div>

        <div className="bg-white border border-sky-200/80 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-bold text-sky-700">Zona Aman / Punishment</div>
          <div className="text-xl font-extrabold text-slate-900 font-mono-num mt-1">
            {formatNumber(salesZoneCounts.neutral)}{' '}
            <span className="text-xs font-bold text-rose-600">/ {formatNumber(salesZoneCounts.punishment)} punish</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Zona aman bebas undian</div>
        </div>

        <div className="bg-white border border-emerald-200/80 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-bold text-emerald-700">Total Nominal Hadiah</div>
          <div className="text-xl font-extrabold text-emerald-700 font-mono-num mt-1 truncate">
            {formatRupiah(totalCashDelivered)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {rewardClaimsCount} reward • {punishmentClaimsCount} punishment
          </div>
        </div>

        <div className="bg-white border border-violet-200/80 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-bold text-violet-700">Status Undian</div>
          <div className="text-xl font-extrabold text-slate-900 font-mono-num mt-1">
            {activePrizes.length} hadiah{' '}
            <span className="text-xs font-bold text-rose-600">/ {activePunishments.length} punish</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {pendingClaimsCount} belum selesai
          </div>
        </div>
      </div>

      {/* TAB 1: RINGKASAN + SPIN NOW HERO CTA */}
      {activeHubTab === 'overview' && (
        <div className="space-y-4">
          {/* Prominent Spin Now Hero Card */}
          <div className="bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 rounded-3xl p-[2px] shadow-lg shadow-amber-500/15">
            <div className="bg-white rounded-[22px] p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-3 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-100 text-amber-800 text-xs font-extrabold">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Roulette Reward &amp; Punishment</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">
                  Siap Putar Roulette Penjualan?
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {isOwner
                    ? 'Masuk ke halaman Roulette bertema cerah untuk memutar undian dari data penjualan, input manual, atau Mode Trial Owner.'
                    : 'Masuk ke halaman Roulette bertema cerah untuk memutar undian dari sesi penjualan Anda sesuai akun masing-masing.'}
                </p>

                {/* 3 Zone Rule Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
                    <div className="text-[10px] font-extrabold uppercase text-amber-800">
                      1. Target Reward
                    </div>
                    <div className="text-xs font-bold text-slate-900 mt-0.5">
                      {rewardSummaryLabel}
                    </div>
                  </div>
                  <div className="rounded-xl bg-sky-50 border border-sky-200 px-3 py-2">
                    <div className="text-[10px] font-extrabold uppercase text-sky-800">
                      2. Zona Aman
                    </div>
                    <div className="text-xs font-bold text-slate-900 mt-0.5">
                      Di antara target &amp; batas
                    </div>
                  </div>
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2">
                    <div className="text-[10px] font-extrabold uppercase text-rose-700">
                      3. Batas Punishment
                    </div>
                    <div className="text-xs font-bold text-slate-900 mt-0.5">
                      {punishmentSummaryLabel}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={openRoulettePage}
                  className="inline-flex items-center justify-center gap-2.5 px-7 py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 hover:from-amber-400 hover:via-orange-400 hover:to-rose-400 text-white font-extrabold text-base shadow-lg shadow-orange-500/25 transition transform hover:-translate-y-0.5 cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>Spin Now</span>
                </button>
                <span className="text-[11px] font-semibold text-slate-500 text-center sm:text-right">
                  {unclaimedRouletteSales.length > 0
                    ? `${formatNumber(unclaimedRouletteSales.length)} sesi menunggu diundi (sejak 7 Des 2026)`
                    : isOwner
                    ? 'Berlaku sejak 7 Des 2026 • Tersedia Mode Trial'
                    : 'Berlaku sejak 7 Des 2026'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SETTING TARGET, LOCK/UNLOCK, HADIAH & PUNISHMENT (KHUSUS OWNER) */}
      {isOwner && activeHubTab === 'settings' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Setting Target Reward, Batas Punishment &amp; Akses Menu
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Target Reward dan batas Punishment diatur terpisah agar ada Zona Aman di antaranya.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSettingsChances((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold transition cursor-pointer"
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
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer"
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition cursor-pointer shadow-sm"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Pengaturan</span>
              </button>
            </div>
          </div>

          {/* Lock/Unlock & Status Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  {draftConfig.lockedForNonOwner ? (
                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                  )}
                  <span>Kunci Menu untuk Role Lain (Lock / Unlock)</span>
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  {draftConfig.lockedForNonOwner
                    ? 'Terkunci: hanya Owner yang bisa membuka menu ini.'
                    : 'Terbuka: tim bisa spin penjualan lewat akun masing-masing (chance & setting tetap tersembunyi).'}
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
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 inline-flex items-center gap-1.5 ${
                  draftConfig.lockedForNonOwner
                    ? 'bg-amber-500 text-white'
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

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-extrabold text-slate-900">Status Fitur Undian</div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  Aktifkan atau jeda undian Reward &amp; Punishment
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraftConfig((prev) => ({ ...prev, enabled: !prev.enabled }))
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                  draftConfig.enabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-400 text-white'
                }`}
              >
                {draftConfig.enabled ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
          </div>

          {/* Separate Target Builders: Reward vs Punishment */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 1. Target REWARD */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-amber-600" />
                  <span>1. Aturan Target REWARD</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-lg bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900">
                  {formatSalesRewardTargetLabel(draftConfig)}
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Dasar Evaluasi Reward
                </label>
                <select
                  value={draftConfig.targetType}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      targetType: e.target.value as SalesRewardTargetType,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
                >
                  {(Object.keys(TARGET_TYPE_LABELS) as SalesRewardTargetType[]).map((t) => (
                    <option key={t} value={t}>
                      {TARGET_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {showDraftRewardPcs && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Reward Jika Pcs &gt;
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
                      className="!bg-white !border-slate-300 !text-slate-900 focus:!border-amber-500 focus:!ring-amber-500"
                    />
                  </div>
                )}

                {showDraftRewardOmzet && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Reward Jika Omzet &gt;=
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
                      className="!bg-white !border-slate-300 !text-slate-900 focus:!border-amber-500 focus:!ring-amber-500"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* 2. Batas PUNISHMENT (Terpisah) */}
            <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-rose-900 flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-rose-600" />
                  <span>2. Aturan Batas PUNISHMENT (Terpisah)</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      punishmentEnabled: !prev.punishmentEnabled,
                    }))
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    draftConfig.punishmentEnabled
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-300 text-slate-700'
                  }`}
                >
                  {draftConfig.punishmentEnabled ? 'Punishment Aktif' : 'Punishment Nonaktif'}
                </button>
              </div>

              {draftConfig.punishmentEnabled ? (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Dasar Evaluasi Punishment ({formatPunishmentThresholdLabel(draftConfig)})
                    </label>
                    <select
                      value={draftConfig.punishmentTargetType}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          punishmentTargetType: e.target.value as SalesRewardTargetType,
                        }))
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-rose-500 focus:outline-none"
                    >
                      {(Object.keys(PUNISHMENT_TARGET_TYPE_LABELS) as SalesRewardTargetType[]).map(
                        (t) => (
                          <option key={t} value={t}>
                            {PUNISHMENT_TARGET_TYPE_LABELS[t]}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {showDraftPunishPcs && (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Punishment Jika Pcs &lt;
                        </label>
                        <CommaNumberInput
                          value={draftConfig.maxPcsForPunishment}
                          onChange={(val) =>
                            setDraftConfig((prev) => ({
                              ...prev,
                              maxPcsForPunishment: Math.max(0, Math.floor(val)),
                            }))
                          }
                          suffix="pcs"
                          className="!bg-white !border-slate-300 !text-slate-900 focus:!border-rose-500 focus:!ring-rose-500"
                        />
                      </div>
                    )}

                    {showDraftPunishOmzet && (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Punishment Jika Omzet &lt;
                        </label>
                        <CommaNumberInput
                          value={draftConfig.maxOmzetForPunishment}
                          onChange={(val) =>
                            setDraftConfig((prev) => ({
                              ...prev,
                              maxOmzetForPunishment: Math.max(0, val),
                            }))
                          }
                          prefix="Rp"
                          className="!bg-white !border-slate-300 !text-slate-900 focus:!border-rose-500 focus:!ring-rose-500"
                        />
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-600 leading-relaxed pt-1">
                  Punishment sedang dimatikan. Penjualan yang tidak mencapai target Reward tidak akan mendapat punishment.
                </p>
              )}
            </div>
          </div>

          {/* Switcher between Hadiah & Punishment Editor */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setSettingsListTab('reward')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  settingsListTab === 'reward'
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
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
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Daftar Punishment ({draftConfig.punishments.length})</span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-xs text-slate-600">
                Total Chance:{' '}
                <span
                  className={`font-extrabold font-mono-num ${
                    (settingsListTab === 'punishment'
                      ? draftTotalPunishmentChance
                      : draftTotalRewardChance) > 0
                      ? 'text-amber-700'
                      : 'text-rose-600'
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
                    ? 'bg-rose-50 border-rose-200 hover:bg-rose-100 text-rose-700'
                    : 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100 text-emerald-700'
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
                  className={`rounded-2xl border p-3.5 transition ${
                    item.isActive
                      ? 'bg-slate-50 border-slate-200'
                      : 'bg-slate-50/50 border-slate-200/60 opacity-60'
                  }`}
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-4">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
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
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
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
                        className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                      >
                        {typeKeys.map((t) => (
                          <option key={t} value={t}>
                            {(typeLabels as Record<string, string>)[t]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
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
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                      ) : (
                        <CommaNumberInput
                          value={item.value}
                          onChange={(val) =>
                            handleUpdateDraftItem(settingsListTab, item.id, { value: val })
                          }
                          prefix="Rp"
                          className="!bg-white !border-slate-300 !text-slate-900 !py-2 focus:!border-blue-500 focus:!ring-blue-500"
                        />
                      )}
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-bold text-amber-700 mb-1">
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
                            className="w-full rounded-xl border border-amber-300 bg-white pl-3 pr-7 py-2 text-xs font-bold text-amber-800 font-mono-num focus:border-amber-500 focus:outline-none"
                          />
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-slate-500 pointer-events-none">
                            %
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowSettingsChances(true)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-500 hover:text-amber-700 font-mono-num text-left flex items-center justify-between cursor-pointer"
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
                            ? 'bg-emerald-100 border border-emerald-300 text-emerald-800'
                            : 'bg-slate-200 border border-slate-300 text-slate-600'
                        }`}
                      >
                        {item.isActive ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftItem(settingsListTab, item.id)}
                        title="Hapus item"
                        className="p-2 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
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
      {activeHubTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-xl p-1">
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
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-xl p-1">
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
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full lg:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari pegawai, hadiah, punishment..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 pl-8 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {filteredClaims.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 py-12 px-4 text-center space-y-2">
              <Award className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-bold text-slate-700">Belum ada riwayat undian</div>
              <p className="text-xs text-slate-500">
                Klik tombol Spin Now di tab Ringkasan untuk memutar Reward atau Punishment.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredClaims.map((claim) => {
                const isPunishClaim = claim.outcomeMode === 'punishment';
                return (
                  <div
                    key={claim.id}
                    className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isPunishClaim
                        ? 'bg-rose-50/50 border-rose-200'
                        : 'bg-amber-50/40 border-amber-200/80'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                            isPunishClaim
                              ? 'bg-rose-100 border border-rose-300 text-rose-700'
                              : 'bg-amber-100 border border-amber-300 text-amber-800'
                          }`}
                        >
                          {isPunishClaim ? 'PUNISHMENT' : 'REWARD'}
                        </span>
                        <span className="text-sm font-extrabold text-slate-900">
                          {claim.prizeLabel}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            claim.status === 'delivered'
                              ? 'bg-emerald-100 border border-emerald-300 text-emerald-800'
                              : 'bg-slate-100 border border-slate-300 text-slate-700'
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
                      <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          Pegawai: <strong className="text-slate-900">{claim.employeeName}</strong>
                        </span>
                        <span>• {formatDateIndo(claim.date)}</span>
                        <span>• {formatNumber(claim.pcsSold)} pcs</span>
                        <span>• {formatRupiah(claim.sessionOmzet)}</span>
                        {claim.saleChannelName && <span>• {claim.saleChannelName}</span>}
                      </div>
                      {claim.calculatedAmount > 0 && (
                        <div
                          className={`text-xs font-extrabold font-mono-num ${
                            isPunishClaim ? 'text-rose-700' : 'text-emerald-700'
                          }`}
                        >
                          {isPunishClaim ? 'Nilai Denda/Potongan: ' : 'Nilai Hadiah: '}
                          {formatRupiah(claim.calculatedAmount)}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShareModalClaim(claim)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-bold transition cursor-pointer"
                        title="Bagikan foto hasil roulette ke grup"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Bagikan Foto</span>
                      </button>
                      {isOwner && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleClaimStatus(claim)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                              claim.status === 'delivered'
                                ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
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
                            className="p-2 rounded-xl bg-rose-100 border border-rose-200 hover:bg-rose-200 text-rose-700 transition cursor-pointer"
                            title="Hapus riwayat"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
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

      <RouletteResultShareModal
        isOpen={Boolean(shareModalClaim)}
        onClose={() => setShareModalClaim(null)}
        claim={shareModalClaim}
        storeName={currentUser.storeName || 'Seller Profit'}
        onNotify={onNotify}
      />
    </div>
  );
};
