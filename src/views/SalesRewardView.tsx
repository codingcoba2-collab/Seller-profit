import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AttendanceRecord,
  CurrentUser,
  Employee,
  SalesRecord,
  SalesRewardClaim,
  SalesRewardConfig,
  SalesRewardPrizeOption,
  SalesRewardType,
  SteamSortirRecord,
} from '../types';
import { StorageService } from '../services/storage';
import { SoundFx } from '../services/soundFx';
import { calculateSingleEmployeeSalary } from '../utils/employeeSalary';
import {
  REWARD_TYPE_LABELS,
  calculateRewardRupiahAmount,
  drawWeightedSalesReward,
  formatChancePercent,
  getDefaultSalesRewardConfig,
  getTotalActiveChancePercent,
  getUnclaimedEligibleSales,
  isSaleEligibleForReward,
  isUserOwnerForSalesReward,
} from '../utils/salesReward';
import { formatDateIndo, formatNumber, formatRupiah, getTodayString } from '../utils/formatters';
import { CommaNumberInput } from '../components/CommaNumberInput';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  Award,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  Gift,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Trophy,
  Utensils,
} from 'lucide-react';

interface SalesRewardViewProps {
  currentUser: CurrentUser;
  onBackToDashboard: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type RewardTab = 'spin' | 'settings' | 'history';

const WHEEL_COLORS = [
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

export const SalesRewardView: React.FC<SalesRewardViewProps> = ({
  currentUser,
  onBackToDashboard,
  onNotify,
}) => {
  const storeId = currentUser.storeId;
  const isOwner = isUserOwnerForSalesReward(currentUser);

  const [activeTab, setActiveTab] = useState<RewardTab>('spin');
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
  const [spinMode, setSpinMode] = useState<'trial' | 'sale' | 'manual'>('trial');
  const [selectedSaleId, setSelectedSaleId] = useState<string>('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [manualDate, setManualDate] = useState<string>(getTodayString());
  const [manualPcs, setManualPcs] = useState<number>(51);
  const [manualOmzet, setManualOmzet] = useState<number>(0);

  const [isSpinning, setIsSpinning] = useState(false);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [lastSpinResult, setLastSpinResult] = useState<(SalesRewardClaim & { isTrial?: boolean }) | null>(null);
  const [trialHistory, setTrialHistory] = useState<(SalesRewardClaim & { isTrial?: boolean })[]>([]);
  const [showSettingsChances, setShowSettingsChances] = useState(false);
  const spinTimerRef = useRef<number | null>(null);

  // Settings decimal text buffer so typing "0.05" or "0,05" never jumps cursor
  const [chanceDraftText, setChanceDraftText] = useState<Record<string, string>>({});

  // History filter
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
    return () => {
      if (spinTimerRef.current) {
        window.clearTimeout(spinTimerRef.current);
      }
    };
  }, []);

  const minPcsExclusive = config.minPcsExclusive ?? 50;

  const eligibleSalesAll = useMemo(
    () =>
      sales
        .filter((s) => !s.isDeleted && isSaleEligibleForReward(s, minPcsExclusive))
        .sort(
          (a, b) =>
            (b.date || '').localeCompare(a.date || '') ||
            (b.createdAt || '').localeCompare(a.createdAt || '')
        ),
    [sales, minPcsExclusive]
  );

  const unclaimedEligibleSales = useMemo(
    () => getUnclaimedEligibleSales(sales, claims, minPcsExclusive),
    [sales, claims, minPcsExclusive]
  );

  const claimedSaleIdSet = useMemo(
    () => new Set(claims.map((c) => c.saleId).filter((id): id is string => Boolean(id))),
    [claims]
  );

  useEffect(() => {
    if (spinMode !== 'sale') return;
    if (selectedSaleId && eligibleSalesAll.some((s) => s.id === selectedSaleId)) return;
    if (unclaimedEligibleSales.length > 0) {
      setSelectedSaleId(unclaimedEligibleSales[0].id);
    } else if (eligibleSalesAll.length > 0) {
      setSelectedSaleId(eligibleSalesAll[0].id);
    } else {
      setSelectedSaleId('');
    }
  }, [spinMode, selectedSaleId, unclaimedEligibleSales, eligibleSalesAll]);

  const selectedSale = useMemo(
    () => eligibleSalesAll.find((s) => s.id === selectedSaleId) || null,
    [eligibleSalesAll, selectedSaleId]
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

  const draftTotalChance = useMemo(
    () => getTotalActiveChancePercent(draftConfig.prizes),
    [draftConfig.prizes]
  );

  const totalCashDelivered = useMemo(
    () => claims.reduce((acc, c) => acc + (c.calculatedAmount || 0), 0),
    [claims]
  );

  const pendingClaimsCount = useMemo(
    () => claims.filter((c) => c.status === 'pending').length,
    [claims]
  );

  // Strict Role Lock Gate for non-owner roles
  if (!isOwner) {
    return (
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-950/60 border border-amber-700/60 text-amber-400 flex items-center justify-center">
          <Lock className="w-7 h-7" />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-950/60 border border-amber-700/50 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Terkunci
          </span>
          <h2 className="text-lg font-extrabold text-slate-100">
            Hadiah Penjualan &gt; 50 Pcs Masih Terkunci
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Fitur hadiah pencapaian penjualan lebih dari 50 pcs saat ini masih terkunci untuk semua role selain Owner.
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
    const fresh = StorageService.getSalesRewardConfig(storeId);
    setDraftConfig(fresh);
    const map: Record<string, string> = {};
    fresh.prizes.forEach((p) => {
      map[p.id] = String(p.chancePercent);
    });
    setChanceDraftText(map);
    setActiveTab('settings');
  };

  const handleStartSpin = () => {
    if (isSpinning) return;
    if (spinMode !== 'trial' && !config.enabled) {
      onNotify('Fitur hadiah sedang dinonaktifkan di Setting.', 'error');
      return;
    }
    if (activePrizes.length === 0) {
      onNotify('Belum ada item hadiah aktif yang bisa diundi.', 'error');
      return;
    }
    if (spinMode !== 'trial' && !selectedEmployee) {
      onNotify('Pilih pegawai penerima hadiah terlebih dahulu.', 'error');
      return;
    }
    if (spinMode === 'sale') {
      if (!selectedSale) {
        onNotify(`Belum ada transaksi penjualan > ${minPcsExclusive} pcs yang dipilih.`, 'error');
        return;
      }
      if (claimedSaleIdSet.has(selectedSale.id)) {
        onNotify('Penjualan ini sudah pernah diundi hadiahnya. Gunakan Mode Trial untuk putar ulang terus-menerus.', 'error');
        return;
      }
    } else if (spinMode === 'manual') {
      if (manualPcs <= minPcsExclusive) {
        onNotify(`Jumlah pcs terjual harus lebih dari ${minPcsExclusive} pcs.`, 'error');
        return;
      }
    }

    const drawn = drawWeightedSalesReward(activePrizes);
    if (!drawn) {
      onNotify('Gagal mengundi hadiah.', 'error');
      return;
    }

    const isTrial = spinMode === 'trial';
    const winIndex = activePrizes.findIndex((p) => p.id === drawn.prize.id);
    const sliceDeg = 360 / activePrizes.length;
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
    const effectivePcs = isTrial ? Math.max(activePcsSold, minPcsExclusive + 1) : activePcsSold;
    const calculatedAmount = calculateRewardRupiahAmount(drawn.prize, {
      dailySalaryBase: dailySalaryPreview,
      sessionOmzet: activeSessionOmzet,
      dailyOmzet: Math.max(dailyOmzetForDate, activeSessionOmzet),
    });

    const newClaim: SalesRewardClaim & { isTrial?: boolean } = {
      id: `${isTrial ? 'trial' : 'reward'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      storeId,
      date: activeTargetDate,
      ...(spinMode === 'sale' && selectedSale
        ? {
            saleId: selectedSale.id,
            saleChannelName: selectedSale.channelName || selectedSale.salesChannel || 'Penjualan',
          }
        : { saleChannelName: isTrial ? 'Mode Trial Owner' : 'Undian Manual Owner' }),
      employeeId: selectedEmployee?.id || '',
      employeeName: recipientName,
      pcsSold: effectivePcs,
      sessionOmzet: activeSessionOmzet,
      dailyOmzet: Math.max(dailyOmzetForDate, activeSessionOmzet),
      dailySalaryBase: dailySalaryPreview,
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
      SoundFx.playOutfitEquipSound();
      onNotify(
        `${isTrial ? '[TRIAL] ' : ''}${recipientName} mendapatkan: ${drawn.prize.label}${
          calculatedAmount > 0 ? ` (${formatRupiah(calculatedAmount)})` : ''
        }`,
        'success'
      );
    }, spinDurationMs);
  };

  const handleSaveSettings = () => {
    const cleanedPrizes: SalesRewardPrizeOption[] = draftConfig.prizes.map((p, idx) => ({
      ...p,
      label: p.label.trim() || `Hadiah ${idx + 1}`,
      value: Math.max(0, Number(p.value || 0)),
      chancePercent: Math.max(0, Number(p.chancePercent || 0)),
      order: idx + 1,
    }));

    if (cleanedPrizes.length === 0) {
      onNotify('Minimal harus ada 1 item hadiah.', 'error');
      return;
    }

    const activeTotal = getTotalActiveChancePercent(cleanedPrizes);
    if (activeTotal <= 0) {
      onNotify('Minimal 1 hadiah aktif harus memiliki chance lebih dari 0%.', 'error');
      return;
    }

    const saved = StorageService.saveSalesRewardConfig(
      storeId,
      {
        ...draftConfig,
        minPcsExclusive: Math.max(0, Math.floor(Number(draftConfig.minPcsExclusive ?? 50))),
        lockedForNonOwner: true,
        prizes: cleanedPrizes,
      },
      currentUser.name || currentUser.username
    );

    setConfig(saved);
    setDraftConfig(saved);
    SoundFx.playSuccessSound();
    onNotify('Pengaturan hadiah & chance berhasil disimpan.', 'success');
  };

  const handleResetDefaultSettings = () => {
    setConfirmState({
      isOpen: true,
      title: 'Reset ke 10 Hadiah Default?',
      message:
        'Semua daftar hadiah dan persentase chance akan dikembalikan ke 10 hadiah bawaan (10% gaji, 5% gaji, 1 mangkok mie ayam, Rp 2.000 - Rp 75.000, 1% & 4% omzet).',
      type: 'update',
      confirmText: 'Ya, Reset Default',
      onConfirm: () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        const def = getDefaultSalesRewardConfig();
        setDraftConfig(def);
        const map: Record<string, string> = {};
        def.prizes.forEach((p) => {
          map[p.id] = String(p.chancePercent);
        });
        setChanceDraftText(map);
        const saved = StorageService.saveSalesRewardConfig(
          storeId,
          def,
          currentUser.name || currentUser.username
        );
        setConfig(saved);
        SoundFx.playSuccessSound();
        onNotify('Daftar hadiah dikembalikan ke default.', 'success');
      },
    });
  };

  const handleAddDraftPrize = () => {
    const newId = `prize-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const color = WHEEL_COLORS[draftConfig.prizes.length % WHEEL_COLORS.length];
    const newPrize: SalesRewardPrizeOption = {
      id: newId,
      label: 'Hadiah Baru',
      rewardType: 'fixed_cash',
      value: 5000,
      chancePercent: 5,
      isActive: true,
      color,
      order: draftConfig.prizes.length + 1,
    };
    setDraftConfig((prev) => ({
      ...prev,
      prizes: [...prev.prizes, newPrize],
    }));
    setChanceDraftText((prev) => ({ ...prev, [newId]: '5' }));
  };

  const handleUpdateDraftPrize = (id: string, patch: Partial<SalesRewardPrizeOption>) => {
    setDraftConfig((prev) => ({
      ...prev,
      prizes: prev.prizes.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const handleRemoveDraftPrize = (id: string) => {
    if (draftConfig.prizes.length <= 1) {
      onNotify('Minimal harus menyisakan 1 hadiah.', 'error');
      return;
    }
    setDraftConfig((prev) => ({
      ...prev,
      prizes: prev.prizes.filter((p) => p.id !== id),
    }));
  };

  const handleToggleClaimStatus = (claim: SalesRewardClaim) => {
    const nextStatus: SalesRewardClaim['status'] =
      claim.status === 'delivered' ? 'pending' : 'delivered';
    StorageService.updateSalesReward({ ...claim, status: nextStatus });
    setClaims(StorageService.getSalesRewards(storeId));
    SoundFx.playSuccessSound();
    onNotify(
      nextStatus === 'delivered'
        ? `Hadiah ${claim.prizeLabel} untuk ${claim.employeeName} ditandai sudah diberikan.`
        : `Status hadiah ${claim.employeeName} dikembalikan ke belum diberikan.`,
      'success'
    );
  };

  const handleDeleteClaim = (claim: SalesRewardClaim) => {
    setConfirmState({
      isOpen: true,
      title: 'Hapus Riwayat Hadiah?',
      message: `Hapus catatan hadiah "${claim.prizeLabel}" untuk ${claim.employeeName} tanggal ${formatDateIndo(claim.date)}?`,
      type: 'delete',
      confirmText: 'Hapus',
      onConfirm: () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        StorageService.deleteSalesReward(claim.id);
        setClaims(StorageService.getSalesRewards(storeId));
        if (lastSpinResult?.id === claim.id) {
          setLastSpinResult(null);
        }
        onNotify('Riwayat hadiah berhasil dihapus.', 'info');
      },
    });
  };

  const filteredClaims = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return claims.filter((c) => {
      if (historyFilter !== 'all' && c.status !== historyFilter) return false;
      if (!q) return true;
      return (
        c.employeeName.toLowerCase().includes(q) ||
        c.prizeLabel.toLowerCase().includes(q) ||
        (c.saleChannelName || '').toLowerCase().includes(q) ||
        c.date.includes(q)
      );
    });
  }, [claims, historyFilter, historySearch]);

  // SVG Prize Wheel Geometry (slice 0 centered at 12 o'clock)
  const wheelSlices = useMemo(() => {
    const count = activePrizes.length;
    if (count === 0) return [];
    const sliceDeg = 360 / count;
    const cx = 160;
    const cy = 160;
    const r = 152;
    const toRad = (deg: number) => (deg * Math.PI) / 180;

    return activePrizes.map((prize, idx) => {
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

      return {
        prize,
        pathData,
        color: prize.color || WHEEL_COLORS[idx % WHEEL_COLORS.length],
        tx,
        ty,
        textRotate: midDeg,
      };
    });
  }, [activePrizes]);

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-950/60 border border-amber-700/50 text-amber-400 flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-100">
                Hadiah Penjualan &gt; {minPcsExclusive} Pcs
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-950/70 border border-amber-700/60 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                <Lock className="w-3 h-3" />
                Khusus Owner (Terkunci di Role Lain)
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Setiap transaksi penjualan dengan jumlah terjual lebih dari {minPcsExclusive} pcs berhak diundi hadiahnya. Owner juga dapat memutar terus-menerus di Mode Trial.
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
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Undian</span>
          </button>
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
            <span>Setting Hadiah</span>
          </button>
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
          <div className="text-[11px] font-medium text-slate-400">
            Penjualan &gt; {minPcsExclusive} Pcs
          </div>
          <div className="text-xl font-extrabold text-slate-100 font-mono-num mt-1">
            {formatNumber(eligibleSalesAll.length)} sesi
          </div>
          <div className="text-[11px] text-amber-400 mt-0.5">
            {formatNumber(unclaimedEligibleSales.length)} belum diundi
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-medium text-slate-400">Total Hadiah Diundi</div>
          <div className="text-xl font-extrabold text-cyan-400 font-mono-num mt-1">
            {formatNumber(claims.length)} hadiah
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {pendingClaimsCount} belum diberikan
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-medium text-slate-400">Total Nominal Tunai/%</div>
          <div className="text-xl font-extrabold text-emerald-400 font-mono-num mt-1 truncate">
            {formatRupiah(totalCashDelivered)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Akumulasi hadiah uang</div>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-medium text-slate-400">Item Hadiah Aktif</div>
          <div className="text-xl font-extrabold text-amber-400 font-mono-num mt-1">
            {activePrizes.length} / {config.prizes.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {trialHistory.length > 0
              ? `${formatNumber(trialHistory.length)} putaran trial`
              : 'Siap diundi'}
          </div>
        </div>
      </div>

      {/* TAB 1: UNDIAN & KELAYAKAN */}
      {activeTab === 'spin' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Wheel & Result */}
          <div className="lg:col-span-7 bg-[#111827] border border-slate-800 rounded-2xl p-5 flex flex-col items-center justify-between gap-5">
            <div className="w-full flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Roda Undian Hadiah
                  {spinMode === 'trial' && (
                    <span className="px-2 py-0.5 rounded-md bg-cyan-950/80 border border-cyan-600/50 text-[10px] font-extrabold text-cyan-300 uppercase">
                      Mode Trial
                    </span>
                  )}
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {spinMode === 'trial'
                    ? 'Mode Trial aktif: Owner dapat memutar undian terus-menerus tanpa batas.'
                    : `Putar roda untuk menentukan hadiah pencapaian > ${minPcsExclusive} pcs`}
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase shrink-0 ${
                  spinMode === 'trial'
                    ? 'bg-cyan-950/60 border border-cyan-700/50 text-cyan-300'
                    : config.enabled
                    ? 'bg-emerald-950/60 border border-emerald-700/50 text-emerald-300'
                    : 'bg-rose-950/60 border border-rose-700/50 text-rose-300'
                }`}
              >
                {spinMode === 'trial' ? 'Trial Bebas' : config.enabled ? 'Aktif' : 'Nonaktif'}
              </span>
            </div>

            {/* Interactive SVG Wheel */}
            <div className="relative flex flex-col items-center justify-center my-1">
              {/* Top Pointer */}
              <div className="z-20 -mb-3 flex flex-col items-center pointer-events-none">
                <div className="w-0 h-0 border-l-[12px] border-l-transparent border-r-[12px] border-r-transparent border-t-[22px] border-t-amber-400 drop-shadow-[0_2px_8px_rgba(245,158,11,0.8)]" />
              </div>

              <div className="relative w-[290px] h-[290px] sm:w-[320px] sm:h-[320px] rounded-full p-2 bg-slate-900 border-4 border-amber-500/40 shadow-[0_0_35px_rgba(245,158,11,0.16)]">
                <svg
                  viewBox="0 0 320 320"
                  className="w-full h-full rounded-full"
                  style={{
                    transform: `rotate(${wheelRotation}deg)`,
                    transition: isSpinning
                      ? `transform ${spinMode === 'trial' ? '2.4s' : '3.5s'} cubic-bezier(0.12, 0.86, 0.16, 1)`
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
                          fontSize={activePrizes.length > 8 ? '8.5' : '10'}
                          fontWeight="700"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          transform={`rotate(${s.textRotate}, ${s.tx}, ${s.ty})`}
                          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}
                        >
                          {truncateLabel(s.prize.label, activePrizes.length > 8 ? 16 : 20)}
                        </text>
                      </g>
                    ))
                  )}
                  <circle
                    cx="160"
                    cy="160"
                    r="24"
                    fill="#0B0F17"
                    stroke="#f59e0b"
                    strokeWidth="3"
                  />
                </svg>

                {/* Center Emblem */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <Gift className="w-5 h-5 text-amber-400" />
                </div>
              </div>
            </div>

            {/* Spin Result Banner */}
            {lastSpinResult && !isSpinning && (
              <div
                className={`w-full rounded-xl border p-4 space-y-2 ${
                  lastSpinResult.isTrial
                    ? 'border-cyan-500/60 bg-cyan-950/25'
                    : 'border-amber-500/60 bg-amber-950/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${
                      lastSpinResult.isTrial ? 'text-cyan-300' : 'text-amber-300'
                    }`}
                  >
                    <Trophy className="w-4 h-4" />
                    {lastSpinResult.isTrial
                      ? 'Hasil Mode Trial (Simulasi)'
                      : 'Hasil Undian Tersimpan!'}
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
                    Penerima: <strong className="text-white">{lastSpinResult.employeeName}</strong> (
                    {formatNumber(lastSpinResult.pcsSold)} pcs)
                  </span>
                  {lastSpinResult.calculatedAmount > 0 ? (
                    <span className="text-emerald-400 font-bold font-mono-num">
                      Nominal: {formatRupiah(lastSpinResult.calculatedAmount)}
                    </span>
                  ) : (
                    <span className="text-amber-300 font-semibold inline-flex items-center gap-1">
                      <Utensils className="w-3.5 h-3.5" /> Hadiah Non-Tunai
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
                activePrizes.length === 0 ||
                (spinMode !== 'trial' &&
                  (!config.enabled ||
                    !selectedEmployee ||
                    (spinMode === 'sale' && (!selectedSale || claimedSaleIdSet.has(selectedSale.id))) ||
                    (spinMode === 'manual' && manualPcs <= minPcsExclusive)))
              }
              className={`w-full py-3 px-5 rounded-xl disabled:bg-slate-800 disabled:text-slate-500 font-extrabold text-sm transition cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg ${
                spinMode === 'trial'
                  ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 shadow-cyan-500/20'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/20'
              }`}
            >
              {spinMode === 'trial' ? (
                <Play className={`w-4 h-4 ${isSpinning ? 'animate-spin' : ''}`} />
              ) : (
                <Sparkles className={`w-4 h-4 ${isSpinning ? 'animate-spin' : ''}`} />
              )}
              <span>
                {isSpinning
                  ? 'Mengundi Hadiah...'
                  : spinMode === 'trial'
                  ? 'Putar Hadiah (Mode Trial Unlimited)'
                  : spinMode === 'sale' && selectedSale && claimedSaleIdSet.has(selectedSale.id)
                  ? 'Penjualan Ini Sudah Diundi'
                  : `Putar Hadiah (> ${minPcsExclusive} Pcs)`}
              </span>
            </button>
          </div>

          {/* Right: Target Sale / Employee Selector & Prize List */}
          <div className="lg:col-span-5 space-y-4">
            {/* Target Selection Card */}
            <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-100">Mode Undian</h3>
                <div className="flex items-center bg-[#0B0F17] border border-slate-800 rounded-lg p-0.5 text-[11px] font-semibold">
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

              {spinMode === 'trial' && (
                <div className="rounded-xl border border-cyan-800/50 bg-cyan-950/25 p-3 text-xs text-cyan-200 leading-relaxed">
                  <strong className="text-cyan-300">Mode Trial Aktif:</strong> Owner bisa memutar undian terus-menerus tanpa batas dan tanpa syarat transaksi. Hasil trial tidak masuk ke riwayat resmi.
                </div>
              )}

              {spinMode === 'sale' ? (
                <div className="space-y-2.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    Pilih Penjualan (&gt; {minPcsExclusive} Pcs)
                  </label>
                  {eligibleSalesAll.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 text-xs text-slate-400 leading-relaxed">
                      Belum ada data penjualan dengan jumlah terjual lebih dari{' '}
                      <strong className="text-slate-200">{minPcsExclusive} pcs</strong>. Gunakan{' '}
                      <button
                        type="button"
                        onClick={() => setSpinMode('trial')}
                        className="text-cyan-400 underline cursor-pointer"
                      >
                        Mode Trial
                      </button>{' '}
                      atau{' '}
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
                      {eligibleSalesAll.map((s) => {
                        const isClaimed = claimedSaleIdSet.has(s.id);
                        const teamLabel = [...(s.hostNames || []), ...(s.adminNames || [])]
                          .filter(Boolean)
                          .slice(0, 2)
                          .join(', ');
                        return (
                          <option key={s.id} value={s.id}>
                            {isClaimed ? '[SUDAH DIUNDI] ' : '[SIAP DIUNDI] '}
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
                      Pcs Terjual ({spinMode === 'trial' ? 'Simulasi' : `> ${minPcsExclusive}`})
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
                      Omzet Sesi (Opsional, untuk hitung % omzet)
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
                  Pegawai Penerima Hadiah {spinMode === 'trial' ? '(Opsional saat Trial)' : ''}
                </label>
                {employees.length === 0 ? (
                  <div className="text-xs text-slate-400">
                    {spinMode === 'trial'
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

            {/* Session Trial Log when in Trial mode and spins occurred */}
            {spinMode === 'trial' && trialHistory.length > 0 && (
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
                      <div className="min-w-0">
                        <span className="text-slate-500 font-mono-num mr-1.5">
                          #{trialHistory.length - idx}
                        </span>
                        <span className="font-semibold text-slate-100">{item.prizeLabel}</span>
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

            {/* Prize List Preview (CHANCES HIDDEN) */}
            <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Daftar Hadiah ({activePrizes.length})
                </h3>
                <button
                  type="button"
                  onClick={handleOpenSettingsTab}
                  className="text-[11px] font-semibold text-blue-400 hover:underline cursor-pointer"
                >
                  Edit Hadiah
                </button>
              </div>
              <div className="divide-y divide-slate-800/80 max-h-[300px] overflow-y-auto pr-1">
                {activePrizes.map((p, idx) => (
                  <div
                    key={p.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: p.color || WHEEL_COLORS[idx % WHEEL_COLORS.length],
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

      {/* TAB 2: SETTING HADIAH & CHANCE (KHUSUS OWNER) */}
      {activeTab === 'settings' && (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
            <div>
              <h2 className="text-base font-extrabold text-slate-100">
                Setting Hadiah &amp; Chance (%)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Atur syarat minimal pcs terjual, nama hadiah, jenis nominal, serta persentase peluang keluarnya.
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
                <span>Reset Default (10 Hadiah)</span>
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

          {/* General Rules */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-200">Status Fitur Hadiah</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  Aktifkan atau jeda undian hadiah
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraftConfig((prev) => ({ ...prev, enabled: !prev.enabled }))
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  draftConfig.enabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-700 text-slate-300'
                }`}
              >
                {draftConfig.enabled ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 space-y-1.5">
              <label className="block text-xs font-bold text-slate-200">
                Syarat Terjual Lebih Dari (&gt; Pcs)
              </label>
              <CommaNumberInput
                value={draftConfig.minPcsExclusive}
                onChange={(val) =>
                  setDraftConfig((prev) => ({ ...prev, minPcsExclusive: Math.max(0, val) }))
                }
                suffix="pcs"
                className="!bg-[#111827] !border-slate-700"
              />
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-200">Total Chance Aktif</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {showSettingsChances
                    ? Math.abs(draftTotalChance - 100) < 0.001
                      ? 'Pas 100%'
                      : 'Bobot otomatis dinormalisasi saat undian'
                    : 'Angka chance disembunyikan'}
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-sm font-extrabold font-mono-num ${
                  draftTotalChance > 0
                    ? 'bg-amber-950/60 border border-amber-700/60 text-amber-300'
                    : 'bg-rose-950/60 border border-rose-700/60 text-rose-300'
                }`}
              >
                {showSettingsChances ? formatChancePercent(draftTotalChance) : '••• %'}
              </span>
            </div>
          </div>

          {/* Prize List Editor */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Item Hadiah ({draftConfig.prizes.length})
              </h3>
              <button
                type="button"
                onClick={handleAddDraftPrize}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 border border-emerald-600/40 hover:bg-emerald-600/30 text-emerald-300 text-xs font-bold transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Hadiah</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {draftConfig.prizes.map((prize, idx) => {
                const isPercentType =
                  prize.rewardType === 'salary_percent' ||
                  prize.rewardType === 'session_omzet_percent' ||
                  prize.rewardType === 'daily_omzet_percent';
                const rawChanceText =
                  chanceDraftText[prize.id] !== undefined
                    ? chanceDraftText[prize.id]
                    : String(prize.chancePercent);

                return (
                  <div
                    key={prize.id}
                    className={`rounded-xl border p-3.5 transition ${
                      prize.isActive
                        ? 'bg-[#0B0F17] border-slate-800'
                        : 'bg-[#0B0F17]/50 border-slate-800/50 opacity-65'
                    }`}
                  >
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                      <div className="md:col-span-4">
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          #{idx + 1} Nama Hadiah
                        </label>
                        <input
                          type="text"
                          value={prize.label}
                          onChange={(e) =>
                            handleUpdateDraftPrize(prize.id, { label: e.target.value })
                          }
                          placeholder="Contoh: 10% penghasilan hari ini (gaji)"
                          className="w-full rounded-xl border border-slate-700 bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          Tipe Hadiah
                        </label>
                        <select
                          value={prize.rewardType}
                          onChange={(e) =>
                            handleUpdateDraftPrize(prize.id, {
                              rewardType: e.target.value as SalesRewardType,
                            })
                          }
                          className="w-full rounded-xl border border-slate-700 bg-[#111827] px-2.5 py-2 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none"
                        >
                          {(Object.keys(REWARD_TYPE_LABELS) as SalesRewardType[]).map((t) => (
                            <option key={t} value={t}>
                              {REWARD_TYPE_LABELS[t]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                          {isPercentType
                            ? 'Persentase (%)'
                            : prize.rewardType === 'fixed_cash'
                            ? 'Nominal (Rp)'
                            : 'Estimasi (Rp)'}
                        </label>
                        {isPercentType ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={String(prize.value)}
                            onChange={(e) =>
                              handleUpdateDraftPrize(prize.id, {
                                value: parseDecimalInput(e.target.value),
                              })
                            }
                            className="w-full rounded-xl border border-slate-700 bg-[#111827] px-3 py-2 text-xs font-semibold text-slate-100 focus:border-blue-500 focus:outline-none"
                          />
                        ) : (
                          <CommaNumberInput
                            value={prize.value}
                            onChange={(val) => handleUpdateDraftPrize(prize.id, { value: val })}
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
                                setChanceDraftText((prev) => ({ ...prev, [prize.id]: raw }));
                                handleUpdateDraftPrize(prize.id, {
                                  chancePercent: parseDecimalInput(raw),
                                });
                              }}
                              placeholder="0.05"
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
                            handleUpdateDraftPrize(prize.id, { isActive: !prize.isActive })
                          }
                          title={prize.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          className={`px-2 py-2 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                            prize.isActive
                              ? 'bg-emerald-950/70 border border-emerald-700/60 text-emerald-300'
                              : 'bg-slate-800 border border-slate-700 text-slate-400'
                          }`}
                        >
                          {prize.isActive ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftPrize(prize.id)}
                          title="Hapus hadiah"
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
        </div>
      )}

      {/* TAB 3: RIWAYAT HADIAH */}
      {activeTab === 'history' && (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 bg-[#0B0F17] border border-slate-800 rounded-xl p-1 self-start">
              {(
                [
                  { key: 'all', label: 'Semua' },
                  { key: 'pending', label: 'Belum Diberikan' },
                  { key: 'delivered', label: 'Sudah Diberikan' },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setHistoryFilter(f.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    historyFilter === f.key
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari pegawai atau hadiah..."
                className="w-full rounded-xl border border-slate-800 bg-[#0B0F17] pl-8 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          {filteredClaims.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#0B0F17] py-12 px-4 text-center space-y-2">
              <Award className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-sm font-bold text-slate-300">Belum ada riwayat hadiah</div>
              <p className="text-xs text-slate-500">
                Putar undian di tab Undian untuk mencatat hadiah penjualan &gt; {minPcsExclusive} pcs.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredClaims.map((claim) => (
                <div
                  key={claim.id}
                  className="rounded-xl border border-slate-800 bg-[#0B0F17] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-amber-300">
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
                            <CheckCircle2 className="w-3 h-3" /> Sudah Diberikan
                          </>
                        ) : (
                          <>
                            <Clock3 className="w-3 h-3" /> Belum Diberikan
                          </>
                        )}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Pegawai: <strong className="text-white">{claim.employeeName}</strong>
                      </span>
                      <span>• {formatDateIndo(claim.date)}</span>
                      <span>• {formatNumber(claim.pcsSold)} pcs terjual</span>
                      {claim.saleChannelName && <span>• {claim.saleChannelName}</span>}
                    </div>
                    {claim.calculatedAmount > 0 && (
                      <div className="text-xs font-bold text-emerald-400 font-mono-num">
                        Nilai Hadiah: {formatRupiah(claim.calculatedAmount)}
                      </div>
                    )}
                  </div>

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
                      {claim.status === 'delivered' ? 'Batalkan Status' : 'Tandai Diberikan'}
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
                </div>
              ))}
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
