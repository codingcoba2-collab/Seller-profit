import React, { useState, useEffect, useMemo, useRef } from 'react';
import { StorageService } from '../services/storage';
import { registerSubViewBackHandler } from '../services/navigation';
import { Employee, AttendanceRecord, SalesRecord, BallInventory, CurrentUser, PeriodFilter, UserRole, CashflowRecord, SteamSortirRecord, AssistenExtraJobMode } from '../types';
import { formatRupiah, formatNumber, formatDateIndo, getTodayString, roleLabels, roleBadgeColors, formatAttendanceRole, formatTrainingSummary, formatExtraJobSummary } from '../utils/formatters';
import { calculateSingleEmployeeSalary } from '../utils/employeeSalary';
import { CommaNumberInput } from '../components/CommaNumberInput';
import { 
  Receipt, 
  Calendar, 
  Clock, 
  Coins, 
  Eye, 
  UserCheck, 
  FileText, 
  Sparkles,
  ArrowLeft,
  X,
  Printer,
  CheckCircle2,
  AlertCircle,
  Clock3,
  Image as ImageIcon,
  Upload,
  ShieldAlert,
  Plus,
  Lock,
  Users,
  ChevronRight
} from 'lucide-react';
import { SoundFx } from '../services/soundFx';
import { ConfirmModal, ConfirmActionType } from '../components/ConfirmModal';
import { NeonCorners } from '../components/NeonCorners';

interface GajiViewProps {
  currentUser: CurrentUser;
  onBackToDashboard: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const formatShortMonth = (ym: string): string => {
  if (!ym || !ym.includes('-')) return ym;
  const [y, m] = ym.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${months[parseInt(m, 10) - 1] || m} ${y}`;
};

const formatWorkedSummary = (hours: number, days: number): string => {
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} jam`);
  if (days > 0) parts.push(`${days} hari`);
  return parts.length > 0 ? parts.join(' + ') : '0 jam';
};

export const GajiView: React.FC<GajiViewProps> = ({
  currentUser,
  onBackToDashboard,
  onNotify,
}) => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [allAttendance, setAllAttendance] = useState<AttendanceRecord[]>([]);
  const [allSales, setAllSales] = useState<SalesRecord[]>([]);
  const [allInventory, setAllInventory] = useState<BallInventory[]>([]);
  const [cashflows, setCashflows] = useState<CashflowRecord[]>([]);
  const [steamSortirLogs, setSteamSortirLogs] = useState<SteamSortirRecord[]>([]);
  const [period, setPeriod] = useState<PeriodFilter>('monthly');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayString());
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [selectedTraineeName, setSelectedTraineeName] = useState<string | null>(null);
  const [selectedEmpForDetail, setSelectedEmpForDetail] = useState<Employee | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  // Quick Pay Modal State (for Owner)
  const [quickPayEmp, setQuickPayEmp] = useState<{ emp: Employee; unpaidAmount: number; traineeName?: string } | null>(null);
  const [payTraineeName, setPayTraineeName] = useState<string>('');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payDate, setPayDate] = useState(getTodayString());
  const [payType, setPayType] = useState<'gaji_insentif' | 'kasbon'>('gaji_insentif');
  const [payDescription, setPayDescription] = useState('');
  const [payProofImage, setPayProofImage] = useState('');
  const quickPayFileInputRef = useRef<HTMLInputElement>(null);

  // Quick Extra Job Editor Modal State (for Owner on Assisten role)
  const [extraJobModalEmp, setExtraJobModalEmp] = useState<Employee | null>(null);
  const [ejHasExtraJob, setEjHasExtraJob] = useState<boolean>(true);
  const [ejMode, setEjMode] = useState<AssistenExtraJobMode>('owner_custom');
  const [ejFixedRate, setEjFixedRate] = useState<number>(50000);
  const [ejPerItemRate, setEjPerItemRate] = useState<number>(150);
  const [ejManualItemCount, setEjManualItemCount] = useState<number>(0);
  const [ejOwnerAmount, setEjOwnerAmount] = useState<number>(0);
  const [ejDescription, setEjDescription] = useState<string>('');

  // Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type?: ConfirmActionType;
    confirmText?: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'save',
    onConfirm: () => {},
  });

  const loadData = () => {
    let empList = StorageService.getEmployees(currentUser.storeId);
    
    // Non-owner: ensure personal profile is present in list if exists
    if (!currentUser.isOwner && currentUser.employeeProfile) {
      const exists = empList.some(e => 
        e.id === currentUser.employeeProfile?.id || 
        e.username.toLowerCase() === currentUser.employeeProfile?.username.toLowerCase()
      );
      if (!exists) {
        empList = [currentUser.employeeProfile, ...empList];
      }
    }
    
    setEmployees(empList);

    const attList = StorageService.getAttendance(currentUser.storeId);
    setAllAttendance(attList);

    const salesList = StorageService.getSales(currentUser.storeId);
    setAllSales(salesList);

    const invList = StorageService.getInventory(currentUser.storeId);
    setAllInventory(invList);

    const cfList = StorageService.getCashflow(currentUser.storeId);
    setCashflows(cfList);

    const steamList = StorageService.getSteamSortir(currentUser.storeId);
    setSteamSortirLogs(steamList);
  };

  const handleOpenExtraJobModal = (emp: Employee) => {
    const cfg = emp.incentiveConfigs?.assisten;
    setExtraJobModalEmp(emp);
    setEjHasExtraJob(cfg?.hasExtraJob ?? true);
    setEjMode(cfg?.extraJobMode || 'owner_custom');
    setEjFixedRate(cfg?.extraJobFixedRate ?? 50000);
    setEjPerItemRate(cfg?.extraJobPerItemRate ?? 150);
    setEjManualItemCount(cfg?.extraJobManualItemCount ?? 0);
    setEjOwnerAmount(cfg?.extraJobOwnerAmount ?? 0);
    setEjDescription(cfg?.extraJobDescription || '');
  };

  const handleSaveExtraJobConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!extraJobModalEmp) return;
    const prevAssisten = extraJobModalEmp.incentiveConfigs?.assisten || {
      type: 'none',
      rate: 0,
      description: 'Pendukung operasional / assisten + opsi Extra Job',
    };
    const updatedEmp: Employee = {
      ...extraJobModalEmp,
      incentiveConfigs: {
        ...extraJobModalEmp.incentiveConfigs,
        assisten: {
          ...prevAssisten,
          hasExtraJob: ejHasExtraJob,
          extraJobMode: ejMode,
          extraJobFixedRate: Number(ejFixedRate) || 0,
          extraJobPerItemRate: Number(ejPerItemRate) || 0,
          extraJobManualItemCount: Number(ejManualItemCount) || 0,
          extraJobOwnerAmount: Number(ejOwnerAmount) || 0,
          extraJobDescription: ejDescription.trim(),
        },
      },
    };
    StorageService.addOrUpdateEmployee(updatedEmp);
    loadData();
    setExtraJobModalEmp(null);
    onNotify?.('Pengaturan Extra Job Assisten berhasil diperbarui!', 'success');
  };

  const isEmployeeUnlocked = (emp: Employee): boolean => {
    if (currentUser.isOwner) return true;
    const currentId = currentUser.id?.toLowerCase();
    const currentUsername = currentUser.username?.toLowerCase();
    const currentName = currentUser.name?.toLowerCase();

    return Boolean(
      (emp.id && currentId && emp.id.toLowerCase() === currentId) ||
      (emp.username && currentUsername && emp.username.toLowerCase() === currentUsername) ||
      (emp.name && currentName && emp.name.toLowerCase() === currentName)
    );
  };

  useEffect(() => {
    if (selectedEmployeeId) {
      registerSubViewBackHandler(() => {
        setSelectedEmployeeId(null);
        setSelectedTraineeName(null);
        return true;
      });
    } else {
      registerSubViewBackHandler(null);
    }
    return () => registerSubViewBackHandler(null);
  }, [selectedEmployeeId]);

  useEffect(() => {
    loadData();
    const unsubscribe = StorageService.subscribe((collection) => {
      if (
        collection === 'sales' ||
        collection === 'employees' ||
        collection === 'attendance' ||
        collection === 'inventory' ||
        collection === 'cashflow' ||
        collection === 'steam_sortir' ||
        collection === 'stores' ||
        collection === 'stores_and_employees' ||
        collection === 'all'
      ) {
        loadData();
      }
    });
    return () => unsubscribe();
  }, [currentUser.storeId, currentUser.id, currentUser.isOwner, currentUser.username]);

  // Filter helper based on date
  const filterByPeriod = (recordDate: string): boolean => {
    if (period === 'all') return true;
    if (!recordDate) return false;

    const targetDate = new Date(selectedDate);
    const recDate = new Date(recordDate);

    if (period === 'daily') {
      return recordDate === selectedDate;
    }
    if (period === 'weekly') {
      const diffTime = Math.abs(targetDate.getTime() - recDate.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays <= 7;
    }
    if (period === 'monthly') {
      return targetDate.getFullYear() === recDate.getFullYear() && targetDate.getMonth() === recDate.getMonth();
    }
    return true;
  };

  // Calculate salary for each employee + Cashflow Payment status + Unpaid Carryover
  const calculatedSalaryData = useMemo(() => {
    const targetMonth = period === 'monthly' ? selectedDate.slice(0, 7) : undefined;

    return employees.map(emp => {
      const summary = calculateSingleEmployeeSalary(
        currentUser.storeId,
        emp,
        allAttendance,
        allSales,
        steamSortirLogs,
        filterByPeriod,
        { targetMonth }
      );

      return {
        emp,
        ...summary,
      };
    });
  }, [employees, allAttendance, allSales, allInventory, cashflows, steamSortirLogs, period, selectedDate, currentUser.storeId]);

  // Handle Quick Pay for Owner
  const handleOpenQuickPay = (
    emp: Employee,
    unpaid: number,
    initialType: 'gaji_insentif' | 'kasbon' = 'gaji_insentif',
    traineeName?: string
  ) => {
    const cleanTrainee = traineeName?.trim() || '';
    const targetLabel = cleanTrainee ? `${cleanTrainee} (${emp.name})` : emp.name;
    setQuickPayEmp({ emp, unpaidAmount: unpaid, traineeName: cleanTrainee || undefined });
    setPayTraineeName(cleanTrainee);
    setPayType(initialType);
    if (initialType === 'gaji_insentif') {
      setPayAmount(unpaid > 0 ? unpaid : 0);
      setPayDescription(`Pembayaran Gaji & Insentif - ${targetLabel}`);
    } else {
      setPayAmount(0);
      setPayDescription(`Kasbon - ${targetLabel}`);
    }
    setPayDate(getTodayString());
    setPayProofImage('');
  };

  const handlePayTypeChange = (newType: 'gaji_insentif' | 'kasbon') => {
    setPayType(newType);
    if (!quickPayEmp) return;
    const targetLabel = payTraineeName
      ? `${payTraineeName} (${quickPayEmp.emp.name})`
      : quickPayEmp.emp.name;
    if (newType === 'gaji_insentif') {
      if (payAmount === 0 && quickPayEmp.unpaidAmount > 0) {
        setPayAmount(quickPayEmp.unpaidAmount);
      }
      setPayDescription(`Pembayaran Gaji & Insentif - ${targetLabel}`);
    } else {
      setPayDescription(`Kasbon - ${targetLabel}`);
    }
  };

  const handleQuickPayImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onNotify?.('Ukuran file foto maksimal 5MB!', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPayProofImage(reader.result);
        onNotify?.('Foto bukti transfer berhasil diunggah!', 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitQuickPay = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPayEmp) return;
    if (payAmount <= 0) {
      onNotify?.('Nominal pembayaran / kasbon harus lebih dari 0!', 'error');
      return;
    }

    const cleanTrainee = payTraineeName.trim();
    const targetLabel = cleanTrainee
      ? `${cleanTrainee} (${quickPayEmp.emp.name})`
      : quickPayEmp.emp.name;
    const defaultDesc = payType === 'kasbon'
      ? `Kasbon - ${targetLabel}`
      : `Pembayaran Gaji & Insentif - ${targetLabel}`;

    const newCashflow: CashflowRecord = {
      id: 'cf-' + Date.now(),
      storeId: currentUser.storeId,
      date: payDate,
      type: 'outflow',
      amount: payAmount,
      category: 'gaji_pegawai',
      paymentType: payType,
      description: payDescription || defaultDesc,
      employeeId: quickPayEmp.emp.id,
      employeeName: quickPayEmp.emp.name,
      ...(cleanTrainee ? { trainingTraineeName: cleanTrainee } : {}),
      periodMonth: payDate.slice(0, 7),
      proofImageUrl: payProofImage || undefined,
      createdAt: new Date().toISOString(),
    };

    setConfirmModal({
      isOpen: true,
      title: payType === 'kasbon' ? 'Konfirmasi Catat Kasbon' : 'Konfirmasi Bayar Gaji',
      message: `Apakah Anda yakin ingin memproses ${payType === 'kasbon' ? 'kasbon' : 'pembayaran gaji'} sebesar ${formatRupiah(payAmount)} untuk ${targetLabel}?`,
      type: 'save',
      confirmText: payType === 'kasbon' ? 'Ya, Catat Kasbon' : 'Ya, Bayar Gaji',
      onConfirm: () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));

        if (payType === 'kasbon') {
          StorageService.createKasbonRecord({
            storeId: currentUser.storeId,
            date: payDate,
            amount: payAmount,
            employeeId: quickPayEmp.emp.id,
            employeeName: quickPayEmp.emp.name,
            trainingTraineeName: cleanTrainee || undefined,
            notes: payDescription,
            proofImageUrl: payProofImage || undefined,
          });
        } else {
          const empSalaryInfo = calculatedSalaryData.find(d => d.emp.id === quickPayEmp.emp.id);
          const traineeInfo = cleanTrainee
            ? empSalaryInfo?.traineeBreakdowns.find(t => t.traineeName === cleanTrainee)
            : undefined;
          const kasbonAmount = traineeInfo ? traineeInfo.totalKasbon : (empSalaryInfo?.totalKasbon || 0);
          const grandTotal = traineeInfo ? traineeInfo.totalGrandSalary : (empSalaryInfo?.totalGrandSalary || (payAmount + kasbonAmount));

          if (kasbonAmount > 0) {
            StorageService.processSalaryPaymentWithKasbon({
              storeId: currentUser.storeId,
              date: payDate,
              employeeId: quickPayEmp.emp.id,
              employeeName: quickPayEmp.emp.name,
              trainingTraineeName: cleanTrainee || undefined,
              totalGajian: grandTotal,
              kasbonDeduction: kasbonAmount,
              notes: payDescription,
              proofImageUrl: payProofImage || undefined,
            });
          } else {
            StorageService.addCashflow(newCashflow);
          }
        }

        const successMsg = payType === 'kasbon'
          ? `Kasbon sebesar ${formatRupiah(payAmount)} untuk ${targetLabel} berhasil dicatat & masuk ke Buku Tagihan!`
          : `Pembayaran gaji sebesar ${formatRupiah(payAmount)} untuk ${targetLabel} berhasil diproses!`;
        onNotify?.(successMsg, 'success');
        setQuickPayEmp(null);
        setPayTraineeName('');
        loadData();
      },
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-3.5 sm:space-y-4 text-white font-sans">
      {/* Filter Periode & Navigation Bar */}
      <div className="spatial-card relative overflow-hidden flex flex-wrap items-center justify-between gap-3 bg-[#161823] p-3 rounded-2xl border border-white/10 shadow-lg">
        <NeonCorners variant="side-left" color="cyan" size="sm" />
        <div className="flex items-center gap-2 relative z-10">
          <div className="flex items-center gap-1">
            {(['daily', 'weekly', 'monthly', 'all'] as PeriodFilter[]).map(p => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  period === p
                    ? 'bg-[#25F4EE] text-black shadow-md'
                    : 'text-zinc-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {p === 'daily' ? 'Per Hari' : p === 'weekly' ? '7 Hari' : p === 'monthly' ? 'Bulan Ini' : 'Semua'}
              </button>
            ))}
          </div>
        </div>

        {period !== 'all' && (
          <input
            type="date"
            value={selectedDate}
            onChange={e => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-xl border border-white/10 bg-[#0b0c10] text-white font-medium focus:border-[#25F4EE]"
          />
        )}
      </div>

      {/* TAMPILAN 1: GRID PILIH PEGAWAI (2 KE SAMPING, SISANYA KE BAWAH) */}
      {!selectedEmployeeId ? (
        <div>
          {/* Grid Card Kecil Nama Pegawai: 2 ke samping, sisanya ke bawah */}
          {calculatedSalaryData.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-[#161823] border border-white/10 text-zinc-400 text-xs">
              Tidak ada data pegawai pada periode ini.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              {calculatedSalaryData.flatMap(item => {
                const unlocked = isEmployeeUnlocked(item.emp);
                const namedTrainees = item.traineeBreakdowns.filter(t => !t.isUntagged);

                if (namedTrainees.length > 0) {
                  const traineeCards = namedTrainees.map(t => {
                    if (!unlocked) {
                      return (
                        <div
                          key={`${item.emp.id}__${t.traineeName}`}
                          onClick={() => {
                            SoundFx.playChatNotificationSound(false);
                            onNotify?.(`Terkunci: Bukan akun Anda.`, 'info');
                          }}
                          className="spatial-card relative overflow-hidden p-3.5 sm:p-4 rounded-2xl bg-[#10121a] border border-white/5 opacity-55 cursor-not-allowed select-none flex items-center justify-between group shadow-sm"
                        >
                          <NeonCorners variant="side-left" color="magenta" size="sm" />
                          <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                            <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-zinc-500 shrink-0">
                              <Lock className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <span className="font-bold text-zinc-400 text-xs sm:text-sm truncate block">
                                {t.traineeName}
                              </span>
                              <span className="text-[10px] text-zinc-500 truncate block">
                                Training • {item.emp.name}
                              </span>
                            </div>
                          </div>
                          <Lock className="w-3.5 h-3.5 text-zinc-600 shrink-0 ml-1.5 relative z-10" />
                        </div>
                      );
                    }

                    return (
                      <div
                        key={`${item.emp.id}__${t.traineeName}`}
                        onClick={() => {
                          SoundFx.playRobotButtonClick();
                          setSelectedEmployeeId(item.emp.id);
                          setSelectedTraineeName(t.traineeName);
                        }}
                        className="spatial-card relative overflow-hidden p-3.5 sm:p-4 rounded-2xl bg-[#161823] border border-orange-500/25 hover:border-orange-400 hover:shadow-[0_0_20px_rgba(251,146,60,0.22)] cursor-pointer active:scale-97 transition-all flex items-center justify-between group shadow-md"
                      >
                        <NeonCorners variant="side-left" color="cyan" size="sm" />
                        <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                          <div className="w-8 h-8 rounded-xl bg-orange-500/10 border border-orange-400/40 flex items-center justify-center text-orange-300 font-black text-xs shrink-0 group-hover:scale-105 transition-all shadow-xs">
                            {t.traineeName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <span className="font-bold text-white text-xs sm:text-sm truncate block group-hover:text-orange-300 transition-colors">
                              {t.traineeName}
                            </span>
                            <span className="text-[10px] text-orange-300/80 font-semibold truncate block">
                              {formatRupiah(t.totalGrandSalary)} · {item.emp.name}
                            </span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-orange-300 group-hover:translate-x-0.5 transition-all shrink-0 ml-1.5 relative z-10" />
                      </div>
                    );
                  });

                  if (unlocked && (namedTrainees.length > 1 || item.traineeBreakdowns.some(t => t.isUntagged))) {
                    traineeCards.push(
                      <div
                        key={`${item.emp.id}__rekap`}
                        onClick={() => {
                          SoundFx.playRobotButtonClick();
                          setSelectedEmployeeId(item.emp.id);
                          setSelectedTraineeName(null);
                        }}
                        className="spatial-card relative overflow-hidden p-3.5 sm:p-4 rounded-2xl bg-[#161823] border border-white/10 hover:border-[#25F4EE]/60 cursor-pointer active:scale-97 transition-all flex items-center justify-between group shadow-md"
                      >
                        <NeonCorners variant="side-left" color="cyan" size="sm" />
                        <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                          <div className="w-8 h-8 rounded-xl bg-[#0b0c10] border border-[#25F4EE]/30 flex items-center justify-center text-[#25F4EE] font-black text-xs shrink-0">
                            <Users className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <span className="font-bold text-white text-xs sm:text-sm truncate block group-hover:text-[#25F4EE] transition-colors">
                              Rekap: {item.emp.name}
                            </span>
                            <span className="text-[10px] text-[#25F4EE]/80 font-semibold truncate block">
                              Total {namedTrainees.length} Calon · {formatRupiah(item.totalGrandSalary)}
                            </span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-[#25F4EE] group-hover:translate-x-0.5 transition-all shrink-0 ml-1.5 relative z-10" />
                      </div>
                    );
                  }

                  return traineeCards;
                }

                // KONDISI TERKUNCI (Bukan namanya dan bukan owner)
                if (!unlocked) {
                  return [
                    <div
                      key={item.emp.id}
                      id={`card-emp-locked-${item.emp.id}`}
                      onClick={() => {
                        SoundFx.playChatNotificationSound(false);
                        onNotify?.(`Terkunci: Bukan akun Anda.`, 'info');
                      }}
                      className="spatial-card relative overflow-hidden p-3.5 sm:p-4 rounded-2xl bg-[#10121a] border border-white/5 opacity-55 cursor-not-allowed select-none flex items-center justify-between group shadow-sm"
                    >
                      <NeonCorners variant="side-left" color="magenta" size="sm" />
                      <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                        <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-zinc-500 shrink-0">
                          <Lock className="w-4 h-4" />
                        </div>
                        <span className="font-bold text-zinc-400 text-xs sm:text-sm truncate">
                          {item.emp.name}
                        </span>
                      </div>
                      <Lock className="w-3.5 h-3.5 text-zinc-600 shrink-0 ml-1.5 relative z-10" />
                    </div>
                  ];
                }

                // KONDISI TERBUKA (Milik user sendiri atau user adalah Owner)
                return [
                  <div
                    key={item.emp.id}
                    id={`card-emp-unlocked-${item.emp.id}`}
                    onClick={() => {
                      SoundFx.playRobotButtonClick();
                      setSelectedEmployeeId(item.emp.id);
                      setSelectedTraineeName(null);
                    }}
                    className="spatial-card relative overflow-hidden p-3.5 sm:p-4 rounded-2xl bg-[#161823] border border-white/10 hover:border-[#25F4EE]/60 hover:shadow-[0_0_20px_rgba(37,244,238,0.22)] cursor-pointer active:scale-97 transition-all flex items-center justify-between group shadow-md"
                  >
                    <NeonCorners variant="side-left" color="cyan" size="sm" />
                    <div className="flex items-center gap-2.5 min-w-0 relative z-10">
                      <div className="w-8 h-8 rounded-xl bg-[#0b0c10] border border-[#25F4EE]/30 flex items-center justify-center text-[#25F4EE] font-black text-xs shrink-0 group-hover:scale-105 group-hover:border-[#25F4EE] transition-all shadow-xs">
                        {item.emp.name.charAt(0).toUpperCase()}
                      </div>
                      <span className="font-bold text-white text-xs sm:text-sm truncate group-hover:text-[#25F4EE] transition-colors">
                        {item.emp.name}
                      </span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-[#25F4EE] group-hover:translate-x-0.5 transition-all shrink-0 ml-1.5 relative z-10" />
                  </div>
                ];
              })}
            </div>
          )}
        </div>
      ) : (
        /* TAMPILAN 2: RINCIAN HANYA NAMA YANG TERPILIH */
        (() => {
          const selectedItem = calculatedSalaryData.find(d => d.emp.id === selectedEmployeeId);
          if (!selectedItem) {
            return (
              <div className="spatial-card relative overflow-hidden p-8 text-center rounded-3xl bg-[#161823] border border-white/10 space-y-3">
                <NeonCorners variant="side-left" color="cyan" size="sm" />
                <p className="text-zinc-400 text-xs">Pegawai tidak ditemukan.</p>
                <button
                  onClick={() => {
                    setSelectedEmployeeId(null);
                    setSelectedTraineeName(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-bold"
                >
                  Kembali ke Daftar Pegawai
                </button>
              </div>
            );
          }

          const hasTrainees = selectedItem.traineeBreakdowns.some(t => !t.isUntagged);
          const activeTrainee = selectedTraineeName
            ? selectedItem.traineeBreakdowns.find(t => t.traineeName === selectedTraineeName) || null
            : null;
          const viewData = activeTrainee || selectedItem;

          return (
            <div className="space-y-3.5 sm:space-y-4 max-w-2xl mx-auto">
              {/* Bar Pilih Calon Pegawai jika Training punya banyak calon */}
              {hasTrainees && (
                <div className="p-3.5 rounded-2xl bg-[#161823] border border-orange-500/30 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-orange-300">
                      🎓 Pilih Tampilan Gaji Sesuai Nama Calon Pegawai
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEmployeeId(null);
                        setSelectedTraineeName(null);
                      }}
                      className="text-[11px] font-bold text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowLeft className="w-3 h-3" />
                      <span>Daftar</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedTraineeName(null)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                        !activeTrainee
                          ? 'bg-orange-500 text-black'
                          : 'bg-[#0b0c10] text-zinc-300 border border-white/10 hover:border-orange-400/50'
                      }`}
                    >
                      Semua Akun ({formatRupiah(selectedItem.totalGrandSalary)})
                    </button>
                    {selectedItem.traineeBreakdowns.map(t => (
                      <button
                        key={t.traineeName}
                        type="button"
                        onClick={() => setSelectedTraineeName(t.traineeName)}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                          activeTrainee?.traineeName === t.traineeName
                            ? 'bg-orange-500 text-black'
                            : 'bg-[#0b0c10] text-orange-300 border border-orange-500/30 hover:border-orange-400'
                        }`}
                      >
                        {t.traineeName} · {formatRupiah(t.totalGrandSalary)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Kartu Rincian Gaji Pegawai / Calon Terpilih */}
              <div
                key={`${selectedItem.emp.id}-${activeTrainee?.traineeName || 'all'}`}
                className="spatial-card relative overflow-hidden bg-[#161823] rounded-3xl border border-white/15 shadow-2xl p-6 flex flex-col justify-between space-y-4 hover:border-white/20 transition"
              >
                <NeonCorners variant="side-left" color="cyan" size="md" />
                <NeonCorners variant="side-right" color="magenta" size="sm" />
                <div className="relative z-10">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-black text-white text-base sm:text-lg">
                        {activeTrainee ? activeTrainee.traineeName : selectedItem.emp.name}
                      </h3>
                      {activeTrainee ? (
                        <div className="text-[11px] text-orange-300 font-semibold mt-0.5">
                          Calon Pegawai Training • Akun: {selectedItem.emp.name}
                          {activeTrainee.trainerNames.length > 0
                            ? ` • a.n. ${activeTrainee.trainerNames.join(', ')}`
                            : ''}
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {selectedItem.emp.roles.map(r => (
                            <span
                              key={r}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#0b0c10] text-[#25F4EE] border border-[#25F4EE]/30"
                            >
                              {roleLabels[r]}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Status Pembayaran Badge */}
                    <div className="text-right">
                      {viewData.paymentStatus === 'kasbon_exceeded' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-400 border border-rose-500/40 animate-pulse">
                          <AlertCircle className="w-3 h-3 text-rose-400" />
                          <span>Kasbon Minus ({formatRupiah(viewData.remainingUnpaid)})</span>
                        </span>
                      ) : viewData.paymentStatus === 'paid' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Lunas</span>
                        </span>
                      ) : viewData.paymentStatus === 'partial' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                          <Clock3 className="w-3 h-3" />
                          <span>Sebagian</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-rose-500/15 text-rose-400 border border-rose-500/30">
                          <AlertCircle className="w-3 h-3" />
                          <span>Belum Dibayar</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Breakdown per Calon Pegawai saat melihat Rekap Semua Akun */}
                  {!activeTrainee && hasTrainees && (
                    <div className="mt-4 p-3 rounded-2xl bg-[#0b0c10] border border-orange-500/25 space-y-2">
                      <div className="text-[11px] font-bold text-orange-300">
                        🎓 Gaji Masing-Masing Calon Pegawai:
                      </div>
                      <div className="space-y-1.5">
                        {selectedItem.traineeBreakdowns.map(t => (
                          <button
                            key={t.traineeName}
                            type="button"
                            onClick={() => setSelectedTraineeName(t.traineeName)}
                            className="w-full p-2.5 rounded-xl bg-[#161823] hover:bg-white/5 border border-white/10 hover:border-orange-400/50 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{t.traineeName}</div>
                              <div className="text-[10px] text-zinc-400">
                                {t.attendanceCount} shift · {formatWorkedSummary(t.totalHours, t.totalDays)}
                                {t.trainerNames.length > 0 ? ` · a.n. ${t.trainerNames.join(', ')}` : ''}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-black text-[#25F4EE]">
                                {formatRupiah(t.totalGrandSalary)}
                              </div>
                              <div className={`text-[10px] font-semibold ${t.remainingUnpaid > 0 ? 'text-amber-300' : 'text-emerald-400'}`}>
                                {t.remainingUnpaid > 0 ? `Sisa ${formatRupiah(t.remainingUnpaid)}` : 'Lunas'}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Gaji Breakdown Cards */}
                  <div className="mt-4 space-y-2 text-xs">
                    <div className="p-3 rounded-2xl bg-[#0b0c10] border border-white/5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">
                          Gaji Pokok ({formatWorkedSummary(viewData.totalHours, viewData.totalDays)}):
                        </span>
                        <strong className="text-white font-bold">
                          {formatRupiah(viewData.totalBaseSalary)}
                        </strong>
                      </div>
                      {(() => {
                        const invalidSet = new Set(viewData.invalidAttendanceIds || []);
                        const pendingSet = new Set(viewData.pendingVerificationAttendanceIds || []);
                        const rejectedSet = new Set(viewData.rejectedAttendanceIds || []);
                        const validAtts = viewData.attendanceRecords.filter(
                          (att) => !invalidSet.has(att.id) && !pendingSet.has(att.id) && !rejectedSet.has(att.id)
                        );
                        if (validAtts.length === 0) return null;
                        const grouped = new Map<string, { label: string; salaryType: 'hourly' | 'daily'; salaryRate: number; qty: number; total: number }>();
                        validAtts.forEach((att) => {
                          const comp = StorageService.resolveAttendanceCompensation(currentUser.storeId, att, selectedItem.emp);
                          const roleText = comp.appliedRole ? (roleLabels[comp.appliedRole] || comp.appliedRole) : formatAttendanceRole(att.role);
                          const key = `${roleText}__${comp.salaryType}__${comp.salaryRate}`;
                          const prev = grouped.get(key) || { label: roleText, salaryType: comp.salaryType, salaryRate: comp.salaryRate, qty: 0, total: 0 };
                          prev.qty += comp.salaryType === 'hourly' ? (att.hoursWorked || 0) : 1;
                          prev.total += comp.shiftCost;
                          grouped.set(key, prev);
                        });
                        const items = Array.from(grouped.values());
                        if (items.length <= 1 && items[0]?.salaryRate === selectedItem.emp.salaryRate && items[0]?.salaryType === selectedItem.emp.salaryType) {
                          return null;
                        }
                        return (
                          <div className="pt-1 border-t border-white/5 space-y-0.5 text-[10.5px] text-zinc-400">
                            {items.map((it, idx) => (
                              <div key={idx} className="flex items-center justify-between gap-2">
                                <span>
                                  • {it.label}: {it.qty} {it.salaryType === 'hourly' ? 'jam' : 'hari'} × {formatRupiah(it.salaryRate)}
                                </span>
                                <span className="text-zinc-200 font-semibold">{formatRupiah(it.total)}</span>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                      {viewData.pendingVerificationAttendanceIds && viewData.pendingVerificationAttendanceIds.length > 0 && (
                        <div className="text-[10.5px] text-amber-200 bg-amber-950/60 border border-amber-400/50 rounded-xl px-2.5 py-1.5">
                          ⏳ {viewData.pendingVerificationAttendanceIds.length} kehadiran Assisten berstatus <strong>Menunggu Verifikasi Owner (Rp 0)</strong> karena bersamaan dengan Steam/Pengukuran.
                        </div>
                      )}
                      {viewData.rejectedAttendanceIds && viewData.rejectedAttendanceIds.length > 0 && (
                        <div className="text-[10.5px] text-rose-200 bg-rose-950/60 border border-rose-500/40 rounded-xl px-2.5 py-1.5">
                          ✖️ {viewData.rejectedAttendanceIds.length} kehadiran berstatus <strong>Ditolak Owner (Rp 0)</strong>.
                        </div>
                      )}
                      {viewData.invalidAttendanceIds && viewData.invalidAttendanceIds.length > 0 && (
                        <div className="text-[10.5px] text-red-300 bg-red-950/60 border border-red-500/40 rounded-xl px-2.5 py-1.5">
                          ⚠️ {viewData.invalidAttendanceIds.length} kehadiran berstatus <strong>Tidak Sah (Rp 0)</strong> karena belum ada di Penjualan tanggal tersebut.
                        </div>
                      )}
                    </div>

                    {(() => {
                      const trainerNamesForHint = activeTrainee
                        ? activeTrainee.trainerNames
                        : selectedItem.transferredTrainerNames || [];
                      const showTransferredHint =
                        viewData.totalIncentive === 0 &&
                        (Boolean(activeTrainee) || Boolean(selectedItem.transferredOutToTrainer)) &&
                        trainerNamesForHint.length > 0;
                      const breakdownsToShow = activeTrainee ? [] : selectedItem.incentiveBreakdowns;

                      return (
                        <div className="p-3 rounded-2xl bg-[#0b0c10] border border-emerald-500/20 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-emerald-400 font-medium">
                              Total Insentif:
                            </span>
                            <strong className="text-emerald-400 font-bold">
                              {formatRupiah(viewData.totalIncentive)}
                            </strong>
                          </div>

                          {showTransferredHint && (
                            <div className="text-[10.5px] text-orange-300 bg-orange-500/10 border border-orange-500/25 rounded-xl px-2.5 py-1.5">
                              🎓 Insentif dari sesi/tugas Training otomatis masuk ke Trainer:{' '}
                              <strong>{trainerNamesForHint.join(', ')}</strong>
                            </div>
                          )}

                          {breakdownsToShow.length > 0 && (
                            <div className="pt-1.5 border-t border-white/5 space-y-1">
                              {breakdownsToShow.map((inc, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-start justify-between gap-2 text-[10.5px]"
                                >
                                  <div className="min-w-0">
                                    <span
                                      className={`font-bold ${
                                        inc.role === 'trainer' ? 'text-orange-300' : 'text-emerald-300'
                                      }`}
                                    >
                                      {roleLabels[inc.role] || inc.role}:
                                    </span>{' '}
                                    <span className="text-zinc-400">{inc.desc}</span>
                                  </div>
                                  <strong
                                    className={`shrink-0 ${
                                      inc.role === 'trainer' ? 'text-orange-300' : 'text-emerald-400'
                                    }`}
                                  >
                                    +{formatRupiah(inc.amount)}
                                  </strong>
                                </div>
                              ))}
                            </div>
                          )}

                          {currentUser.isOwner && selectedItem.emp.roles.includes('assisten') && (
                            <div className="pt-1.5 border-t border-white/5">
                              <button
                                type="button"
                                onClick={() => handleOpenExtraJobModal(selectedItem.emp)}
                                className="w-full py-1.5 px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1.5"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>Atur / Ketik Nominal Extra Job Assisten</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {viewData.previousUnpaidCarryover > 0 && (
                      <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-amber-300 font-bold">
                            Sisa Gaji Bulan Lalu (Belum Terbayar):
                          </span>
                          <strong className="text-amber-300 font-black">
                            + {formatRupiah(viewData.previousUnpaidCarryover)}
                          </strong>
                        </div>
                        {viewData.carryoverBreakdown.length > 0 && (
                          <div className="text-[10.5px] text-amber-200/80 flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5">
                            {viewData.carryoverBreakdown.map((c) => (
                              <span key={c.month}>
                                • {formatShortMonth(c.month)}: sisa {formatRupiah(c.unpaidEnd)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Status Pembayaran Kas & Sisa Gaji */}
                    <div className="p-3 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">
                          {viewData.previousUnpaidCarryover > 0
                            ? 'Total Hak Gaji (Bulan Ini + Sisa Lalu):'
                            : 'Total Hak Gaji:'}
                        </span>
                        <strong className="text-white">{formatRupiah(viewData.totalGrandSalary)}</strong>
                      </div>

                      {viewData.totalGajiPaid > 0 && (
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-emerald-400 font-medium">Terbayar (Gaji):</span>
                          <strong className="text-emerald-400 font-bold">{formatRupiah(viewData.totalGajiPaid)}</strong>
                        </div>
                      )}

                      {viewData.hasKasbon && (
                        <div className="flex items-center justify-between text-[11px] text-amber-400">
                          <span className="font-medium flex items-center gap-1">
                            <span>💳 Kasbon Pegawai:</span>
                          </span>
                          <strong className="font-bold">{formatRupiah(viewData.totalKasbon)}</strong>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/5">
                        <span className={viewData.remainingUnpaid < 0 ? 'text-rose-400 font-bold' : viewData.remainingUnpaid > 0 ? 'text-[#FE2C55] font-bold' : 'text-zinc-400'}>
                          {viewData.remainingUnpaid < 0 ? 'Sisa Gaji (Kasbon Melebihi):' : 'Sisa Belum Terbayar:'}
                        </span>
                        <strong className={viewData.remainingUnpaid < 0 ? 'text-rose-400 font-black' : viewData.remainingUnpaid > 0 ? 'text-[#FE2C55] font-black' : 'text-emerald-400 font-bold'}>
                          {formatRupiah(viewData.remainingUnpaid)} {viewData.remainingUnpaid < 0 ? '(Minus)' : ''}
                        </strong>
                      </div>
                    </div>

                    {/* Keterangan Kasbon di bawah ringkasan jika memang ada kasbon */}
                    {viewData.hasKasbon && (
                      <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-300 space-y-0.5">
                        <div className="flex items-center gap-1 font-bold text-amber-400">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Keterangan Kasbon: {formatRupiah(viewData.totalKasbon)}</span>
                        </div>
                        <p className="text-[10.5px] text-zinc-300 leading-snug">
                          {viewData.remainingUnpaid < 0
                            ? `Kasbon melebihi sisa gaji belum dibayar (${formatRupiah(viewData.remainingUnpaid)}). Total gaji bersih menjadi minus.`
                            : `Total gaji bersih setelah dikurangi kasbon: ${formatRupiah(viewData.remainingUnpaid)}.`}
                        </p>
                      </div>
                    )}

                    {/* Bukti foto transfer terlampir */}
                    {viewData.payments.some(p => p.proofImageUrl) && (
                      <div className="flex items-center gap-1.5 text-[10px] text-[#25F4EE] font-bold">
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>{viewData.payments.filter(p => p.proofImageUrl).length} Bukti Foto Transfer Terlampir</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Total Gaji & Action Buttons */}
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-zinc-400">
                      {viewData.hasKasbon ? 'Total Gaji Bersih (Sisa):' : 'Total Gaji Bersih:'}
                    </span>
                    <span className={`text-xl sm:text-2xl font-black ${viewData.remainingUnpaid < 0 ? 'text-rose-400' : 'text-[#25F4EE]'}`}>
                      {formatRupiah(viewData.hasKasbon ? viewData.remainingUnpaid : viewData.totalGrandSalary)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      id={`btn-detail-gaji-${selectedItem.emp.id}`}
                      onClick={() => setSelectedEmpForDetail(selectedItem.emp)}
                      className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200 hover:text-white font-bold text-xs border border-white/10 transition cursor-pointer active:scale-95"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#25F4EE]" />
                      <span>Slip Gaji &amp; Bukti</span>
                    </button>

                    {currentUser.isOwner && (
                      <button
                        onClick={() =>
                          handleOpenQuickPay(
                            selectedItem.emp,
                            viewData.remainingUnpaid > 0 ? viewData.remainingUnpaid : 0,
                            'gaji_insentif',
                            activeTrainee?.traineeName
                          )
                        }
                        className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#FE2C55]/15 hover:bg-[#FE2C55]/25 text-[#FE2C55] hover:text-white font-bold text-xs border border-[#FE2C55]/30 transition cursor-pointer active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Bayar / Kasbon</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()
      )}

      {/* Slip Gaji Modal Detail */}
      {selectedEmpForDetail && (() => {
        const empData = calculatedSalaryData.find(d => d.emp.id === selectedEmpForDetail.id);
        if (!empData) return null;
        const activeDetailTrainee = selectedTraineeName
          ? empData.traineeBreakdowns.find(t => t.traineeName === selectedTraineeName) || null
          : null;
        const detailData = activeDetailTrainee
          ? {
              ...empData,
              ...activeDetailTrainee,
              incentiveBreakdowns: [],
            }
          : empData;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
            <div className="w-full max-w-xl rounded-3xl bg-[#161823] p-6 sm:p-7 shadow-2xl border border-white/15 space-y-5 max-h-[92vh] overflow-y-auto text-white">
              {/* Modal Header */}
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-[#0b0c10] text-[#25F4EE] border border-white/10">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-white text-base">Slip Gaji &amp; Rincian Pembayaran</h3>
                    <p className="text-xs text-zinc-400">
                      {activeDetailTrainee
                        ? `${activeDetailTrainee.traineeName} (Akun: ${selectedEmpForDetail.name})`
                        : selectedEmpForDetail.name}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedEmpForDetail(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Rincian Slip */}
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-[#0b0c10] border border-white/5">
                  <div>
                    <span className="text-[10px] text-zinc-400 block">
                      {activeDetailTrainee ? 'Nama Calon Pegawai:' : 'Nama Pegawai:'}
                    </span>
                    <strong className="text-white text-xs">
                      {activeDetailTrainee ? activeDetailTrainee.traineeName : selectedEmpForDetail.name}
                    </strong>
                    {activeDetailTrainee && (
                      <span className="block text-[10px] text-orange-300 mt-0.5">
                        Akun: {selectedEmpForDetail.name}
                        {activeDetailTrainee.trainerNames.length > 0
                          ? ` • a.n. ${activeDetailTrainee.trainerNames.join(', ')}`
                          : ''}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-400 block">Role:</span>
                    <strong className="text-white text-xs">
                      {selectedEmpForDetail.roles.map(r => roleLabels[r]).join(', ')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-400 block">Tarif Gaji Pokok:</span>
                    <strong className="text-white text-xs">
                      {(() => {
                        const rateSet = new Set<string>();
                        detailData.attendanceRecords.forEach((att) => {
                          const comp = StorageService.resolveAttendanceCompensation(currentUser.storeId, att, selectedEmpForDetail);
                          rateSet.add(`${formatRupiah(comp.salaryRate)} / ${comp.salaryType === 'hourly' ? 'jam' : 'hari'}`);
                        });
                        if (rateSet.size === 1) return Array.from(rateSet)[0];
                        if (rateSet.size > 1) return 'Fleksibel sesuai role kehadiran';
                        return `${formatRupiah(selectedEmpForDetail.salaryRate)} / ${selectedEmpForDetail.salaryType === 'hourly' ? 'jam' : 'hari'}`;
                      })()}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-zinc-400 block">Total Kehadiran:</span>
                    <strong className="text-white text-xs">
                      {detailData.attendanceCount} Shift ({formatWorkedSummary(detailData.totalHours, detailData.totalDays)})
                    </strong>
                  </div>
                </div>

                {/* Rincian Tanggal Masuk */}
                <div>
                  <h4 className="font-bold text-white mb-2 flex items-center justify-between">
                    <span>Riwayat Presensi &amp; Jam Kerja:</span>
                    <span className="text-zinc-400 text-[10px]">{detailData.attendanceRecords.length} catatan</span>
                  </h4>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {detailData.attendanceRecords.length === 0 ? (
                      <p className="text-zinc-500 text-[11px] p-2 bg-[#0b0c10] rounded-xl">Tidak ada catatan presensi di periode ini.</p>
                    ) : (
                      detailData.attendanceRecords.map(att => {
                        const trainingInfo = formatTrainingSummary(att);
                        const isInvalidAtt = detailData.invalidAttendanceIds?.includes(att.id);
                        const isPendingAtt = detailData.pendingVerificationAttendanceIds?.includes(att.id);
                        const isRejectedAtt = detailData.rejectedAttendanceIds?.includes(att.id);
                        const isExcludedAtt = Boolean(isInvalidAtt || isPendingAtt || isRejectedAtt);
                        return (
                          <div
                            key={att.id}
                            className={`p-2.5 rounded-xl border space-y-1 text-[11px] ${
                              isInvalidAtt || isRejectedAtt
                                ? 'bg-red-950/60 border-red-500/50'
                                : isPendingAtt
                                ? 'bg-amber-950/50 border-amber-400/50'
                                : 'bg-[#0b0c10] border-white/5'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`font-semibold ${
                                    isInvalidAtt || isRejectedAtt
                                      ? 'text-red-200'
                                      : isPendingAtt
                                      ? 'text-amber-200'
                                      : 'text-zinc-200'
                                  }`}
                                >
                                  {formatDateIndo(att.date)}
                                </span>
                                <span
                                  className={
                                    isInvalidAtt || isRejectedAtt
                                      ? 'text-red-300/80'
                                      : isPendingAtt
                                      ? 'text-amber-300/80'
                                      : 'text-zinc-400'
                                  }
                                >
                                  ({formatAttendanceRole(att.role)})
                                </span>
                                {isPendingAtt && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9.5px] font-bold">
                                    Menunggu Verifikasi · Rp 0
                                  </span>
                                )}
                                {isRejectedAtt && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9.5px] font-bold">
                                    Ditolak Owner · Rp 0
                                  </span>
                                )}
                                {isInvalidAtt && !isPendingAtt && !isRejectedAtt && (
                                  <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9.5px] font-bold">
                                    Tidak Sah · Rp 0
                                  </span>
                                )}
                              </div>
                              <span
                                className={`font-semibold shrink-0 ${
                                  isInvalidAtt || isRejectedAtt
                                    ? 'text-red-400'
                                    : isPendingAtt
                                    ? 'text-amber-300'
                                    : 'text-[#25F4EE]'
                                }`}
                              >
                                {(() => {
                                  const comp = StorageService.resolveAttendanceCompensation(currentUser.storeId, att, selectedEmpForDetail);
                                  const qtyLabel = comp.salaryType === 'hourly' ? `${att.hoursWorked} Jam` : '1 Hari';
                                  if (isExcludedAtt) return `${qtyLabel} (Rp 0)`;
                                  return comp.salaryType === 'hourly'
                                    ? `${att.hoursWorked} Jam × ${formatRupiah(comp.salaryRate)} (${formatRupiah(comp.shiftCost)})`
                                    : `1 Hari (${formatRupiah(comp.shiftCost)})`;
                                })()}
                              </span>
                            </div>
                            {isPendingAtt && (
                              <div className="text-[10px] text-amber-200 font-medium">
                                Assisten masuk bersamaan dengan Steam/Pengukuran — menunggu verifikasi Owner.
                              </div>
                            )}
                            {isRejectedAtt && (
                              <div className="text-[10px] text-rose-300 font-medium">
                                Kehadiran ditolak oleh Owner — gaji shift tidak dihitung.
                              </div>
                            )}
                            {isInvalidAtt && !isPendingAtt && !isRejectedAtt && (
                              <div className="text-[10px] text-red-300 font-medium">
                                Belum ada penginputan nama di data Penjualan tanggal ini — gaji kehadiran tidak dihitung.
                              </div>
                            )}
                            {trainingInfo && (
                              <div className="text-[10.5px] text-orange-300 font-semibold">
                                🎓 {trainingInfo}
                              </div>
                            )}
                            {formatExtraJobSummary(att) && (
                              <div className="text-[10.5px] text-sky-300 font-semibold">
                                💼 {formatExtraJobSummary(att)}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Rincian Insentif */}
                {detailData.incentiveBreakdowns.length > 0 ? (
                  <div>
                    <h4 className="font-bold text-white mb-2">Rincian Komisi Insentif:</h4>
                    <div className="space-y-1.5">
                      {detailData.incentiveBreakdowns.map((inc, i) => (
                        <div
                          key={i}
                          className={`p-2.5 rounded-xl bg-[#0b0c10] border flex items-center justify-between gap-2 text-[11px] ${
                            inc.role === 'trainer' ? 'border-orange-500/35' : 'border-emerald-500/30'
                          }`}
                        >
                          <div>
                            <span
                              className={`font-bold block ${
                                inc.role === 'trainer' ? 'text-orange-300' : 'text-emerald-400'
                              }`}
                            >
                              {roleLabels[inc.role] || inc.role}
                            </span>
                            <span className="text-zinc-400">{inc.desc}</span>
                          </div>
                          <strong
                            className={`text-xs font-extrabold shrink-0 ${
                              inc.role === 'trainer' ? 'text-orange-300' : 'text-emerald-400'
                            }`}
                          >
                            {formatRupiah(inc.amount)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  ((activeDetailTrainee && activeDetailTrainee.trainerNames.length > 0) ||
                    (empData.transferredOutToTrainer && (empData.transferredTrainerNames?.length || 0) > 0)) && (
                    <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/30 text-[11px] text-orange-300">
                      🎓 Insentif dari akun/sesi Training tidak masuk ke calon pegawai, melainkan masuk ke gaji Trainer:{' '}
                      <strong>
                        {(activeDetailTrainee
                          ? activeDetailTrainee.trainerNames
                          : empData.transferredTrainerNames || []
                        ).join(', ')}
                      </strong>
                    </div>
                  )
                )}

                {/* STATUS PEMBAYARAN & SISA GAJI */}
                <div className="p-4 rounded-2xl bg-[#0b0c10] border border-[#25F4EE]/30 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <h4 className="font-bold text-white text-xs flex items-center gap-1.5">
                      <Receipt className="w-4 h-4 text-[#25F4EE]" />
                      <span>Status Pembayaran Gaji &amp; Kasbon (Catatan Kas)</span>
                    </h4>
                    {detailData.paymentStatus === 'kasbon_exceeded' ? (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/40 animate-pulse">
                        ⚠️ Kasbon Minus ({formatRupiah(detailData.remainingUnpaid)})
                      </span>
                    ) : detailData.paymentStatus === 'paid' ? (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        ✓ Lunas Terbayar
                      </span>
                    ) : detailData.paymentStatus === 'partial' ? (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                        ⏳ Terbayar Sebagian
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">
                        ⚠️ Belum Dibayar
                      </span>
                    )}
                  </div>

                  <div className={`grid ${detailData.hasKasbon ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2 text-center pt-1`}>
                    <div className="p-2 rounded-xl bg-[#161823] border border-white/5">
                      <span className="text-[10px] text-zinc-400 block">Total Hak Gaji</span>
                      <strong className="text-xs text-white block mt-0.5">{formatRupiah(detailData.totalGrandSalary)}</strong>
                    </div>

                    <div className="p-2 rounded-xl bg-[#161823] border border-emerald-500/20">
                      <span className="text-[10px] text-emerald-400 block">Terbayar (Gaji)</span>
                      <strong className="text-xs text-emerald-400 block mt-0.5">{formatRupiah(detailData.totalGajiPaid)}</strong>
                    </div>

                    {detailData.hasKasbon && (
                      <div className="p-2 rounded-xl bg-[#161823] border border-amber-500/30">
                        <span className="text-[10px] text-amber-400 block">Kasbon Diambil</span>
                        <strong className="text-xs text-amber-400 block mt-0.5">{formatRupiah(detailData.totalKasbon)}</strong>
                      </div>
                    )}

                    <div className="p-2 rounded-xl bg-[#161823] border border-rose-500/20">
                      <span className="text-[10px] text-rose-400 block">
                        {detailData.remainingUnpaid < 0 ? 'Sisa (Kasbon Minus)' : 'Sisa Bersih'}
                      </span>
                      <strong className={`text-xs block mt-0.5 ${detailData.remainingUnpaid < 0 ? 'text-rose-400 font-black' : detailData.remainingUnpaid === 0 ? 'text-emerald-400' : 'text-[#FE2C55]'}`}>
                        {formatRupiah(detailData.remainingUnpaid)} {detailData.remainingUnpaid < 0 ? '(Minus)' : ''}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* BUKTI FOTO TRANSFER & RIWAYAT PEMBAYARAN */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-white text-xs flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-emerald-400" />
                      <span>Bukti Foto Transfer &amp; Riwayat Kas ({detailData.payments.length})</span>
                    </h4>
                    {currentUser.isOwner && (
                      <button
                        onClick={() => {
                          setSelectedEmpForDetail(null);
                          handleOpenQuickPay(
                            selectedEmpForDetail,
                            detailData.remainingUnpaid > 0 ? detailData.remainingUnpaid : 0,
                            'gaji_insentif',
                            activeDetailTrainee?.traineeName
                          );
                        }}
                        className="text-[11px] font-bold text-[#25F4EE] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Catat Pembayaran / Kasbon</span>
                      </button>
                    )}
                  </div>

                  {(detailData.settledPreviousCarryover || 0) > 0 && (
                    <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300">
                      Sebesar <strong>{formatRupiah(detailData.settledPreviousCarryover || 0)}</strong> dari catatan kas periode ini telah melunasi sisa gaji bulan sebelumnya.
                    </div>
                  )}

                  {detailData.payments.length === 0 ? (
                    <div className="p-3 bg-[#0b0c10] rounded-xl border border-white/5 text-center text-zinc-500 text-[11px]">
                      Belum ada mutasi kas pengeluaran gaji atau kasbon untuk {activeDetailTrainee ? activeDetailTrainee.traineeName : 'pegawai ini'} di periode tersebut.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                      {detailData.payments.map((p, idx) => {
                        const isKasbon = p.paymentType === 'kasbon' || p.description.toLowerCase().includes('kasbon');
                        return (
                          <div key={p.id || idx} className="p-3 rounded-2xl bg-[#0b0c10] border border-white/5 flex items-center justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-white text-xs">{formatDateIndo(p.date)}</span>
                                <span className={`text-xs font-black ${isKasbon ? 'text-amber-400' : 'text-emerald-400'}`}>
                                  {formatRupiah(p.amount)}
                                </span>
                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${isKasbon ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'}`}>
                                  {isKasbon ? '💳 Kasbon' : '💼 Gaji & Insentif'}
                                </span>
                              </div>
                              <p className="text-[11px] text-zinc-400">{p.description}</p>
                            </div>

                            {p.proofImageUrl ? (
                              <button
                                type="button"
                                onClick={() => setPreviewPhotoUrl(p.proofImageUrl!)}
                                className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold cursor-pointer transition"
                              >
                                <img
                                  src={p.proofImageUrl}
                                  alt="Bukti"
                                  className="w-5 h-5 rounded-md object-cover border border-emerald-500/30"
                                />
                                <span>Lihat Bukti</span>
                              </button>
                            ) : (
                              <span className="text-[10px] text-zinc-500 italic shrink-0">Tanpa Foto</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Total Summary */}
                <div className="p-4 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Gaji Pokok (Periode Ini):</span>
                    <span className="text-white">{formatRupiah(detailData.totalBaseSalary)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>Total Insentif (Periode Ini):</span>
                    <span className="text-white">{formatRupiah(detailData.totalIncentive)}</span>
                  </div>
                  {detailData.previousUnpaidCarryover > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1 my-1">
                      <div className="flex items-center justify-between text-xs text-amber-300 font-bold">
                        <span>Sisa Gaji Bulan Lalu (Belum Terbayar):</span>
                        <span>+ {formatRupiah(detailData.previousUnpaidCarryover)}</span>
                      </div>
                      {detailData.carryoverBreakdown.map(c => (
                        <div key={c.month} className="flex items-center justify-between text-[10.5px] text-amber-200/80">
                          <span>• {formatShortMonth(c.month)} (Hak {formatRupiah(c.earned)} - Bayar {formatRupiah(c.paid)})</span>
                          <span>sisa {formatRupiah(c.unpaidEnd)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs text-zinc-300 pt-1 border-t border-white/5">
                    <span>
                      {detailData.previousUnpaidCarryover > 0
                        ? 'Subtotal Hak Gaji (Bulan Ini + Sisa Lalu):'
                        : 'Subtotal Hak Gaji:'}
                    </span>
                    <span className="text-white font-bold">{formatRupiah(detailData.totalGrandSalary)}</span>
                  </div>

                  {detailData.hasKasbon && (
                    <div className="flex items-center justify-between text-xs text-amber-400">
                      <span>Potongan / Penarikan Kasbon:</span>
                      <span className="font-bold">- {formatRupiah(detailData.totalKasbon)}</span>
                    </div>
                  )}

                  <div className="flex items-baseline justify-between pt-2 border-t border-white/10">
                    <span className="font-bold text-sm text-white">
                      {detailData.hasKasbon ? 'Total Gaji Bersih (Setelah Kasbon):' : 'Total Gaji Bersih:'}
                    </span>
                    <span className={`font-black text-xl ${detailData.remainingUnpaid < 0 ? 'text-rose-400' : 'text-[#25F4EE]'}`}>
                      {formatRupiah(detailData.hasKasbon ? detailData.remainingUnpaid : detailData.totalGrandSalary)}
                    </span>
                  </div>

                  {/* Keterangan Kasbon di bawahnya jika memang ada kasbon */}
                  {detailData.hasKasbon && (
                    <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1 mt-2">
                      <div className="flex items-center gap-1.5 font-bold text-amber-400">
                        <AlertCircle className="w-4 h-4 text-amber-400" />
                        <span>Keterangan Kasbon Karyawan</span>
                      </div>
                      <p className="text-[11px] text-zinc-300 leading-relaxed">
                        Tercatat penarikan kasbon sebesar <strong>{formatRupiah(detailData.totalKasbon)}</strong> di periode ini.
                        {detailData.remainingUnpaid < 0
                          ? ` Karena kasbon melebihi sisa hak gaji, total gaji bersih menjadi minus (${formatRupiah(detailData.remainingUnpaid)}) dan tercatat sebagai tanggungan kasbon karyawan ke kas toko.`
                          : ` Total gaji bersih yang akan diterima setelah dipotong kasbon adalah ${formatRupiah(detailData.remainingUnpaid)}.`}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  onClick={() => window.print()}
                  className="py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-4 h-4 text-[#25F4EE]" />
                  <span>Cetak Slip</span>
                </button>
                <button
                  onClick={() => setSelectedEmpForDetail(null)}
                  className="py-2.5 rounded-xl bg-[#FE2C55] hover:bg-[#FE2C55]/90 text-white font-bold text-xs transition cursor-pointer"
                >
                  Tutup Slip Gaji
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Quick Pay Modal for Owner */}
      {quickPayEmp && (() => {
        const empSalaryData = calculatedSalaryData.find(d => d.emp.id === quickPayEmp.emp.id);
        const namedTrainees = empSalaryData?.traineeBreakdowns.filter(t => !t.isUntagged) || [];
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-3xl bg-[#161823] p-6 sm:p-7 shadow-2xl border border-white/20 space-y-4 text-white max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-[#0b0c10] text-[#FE2C55]">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-white text-base">Catat Pembayaran Gaji / Kasbon</h3>
                  <p className="text-xs text-zinc-400">
                    {payTraineeName ? `${payTraineeName} (${quickPayEmp.emp.name})` : quickPayEmp.emp.name}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setQuickPayEmp(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitQuickPay} className="space-y-4 text-xs">
              {namedTrainees.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-orange-300 mb-1.5">
                    Untuk Calon Pegawai Training
                  </label>
                  <select
                    value={payTraineeName}
                    onChange={e => {
                      const nextName = e.target.value;
                      setPayTraineeName(nextName);
                      const picked = namedTrainees.find(t => t.traineeName === nextName);
                      const nextUnpaid = picked
                        ? Math.max(0, picked.remainingUnpaid)
                        : Math.max(0, empSalaryData?.remainingUnpaid || 0);
                      setQuickPayEmp(prev => (prev ? { ...prev, unpaidAmount: nextUnpaid, traineeName: nextName || undefined } : prev));
                      if (payType === 'gaji_insentif') {
                        setPayAmount(nextUnpaid);
                        setPayDescription(
                          `Pembayaran Gaji & Insentif - ${nextName ? `${nextName} (${quickPayEmp.emp.name})` : quickPayEmp.emp.name}`
                        );
                      } else {
                        setPayDescription(
                          `Kasbon - ${nextName ? `${nextName} (${quickPayEmp.emp.name})` : quickPayEmp.emp.name}`
                        );
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#0b0c10] border border-orange-500/40 text-white font-semibold focus:border-orange-400"
                  >
                    <option value="">Semua Akun ({quickPayEmp.emp.name})</option>
                    {namedTrainees.map(t => (
                      <option key={t.traineeName} value={t.traineeName}>
                        {t.traineeName} (Sisa: {formatRupiah(Math.max(0, t.remainingUnpaid))})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {/* Opsi Keterangan / Jenis Pembayaran: 2 Pilihan */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-2">
                  Pilih Jenis Pembayaran <span className="text-[#FE2C55]">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handlePayTypeChange('gaji_insentif')}
                    className={`p-3 rounded-2xl border text-left transition flex flex-col justify-between gap-1 cursor-pointer ${
                      payType === 'gaji_insentif'
                        ? 'bg-emerald-500/15 border-emerald-500 text-white shadow-lg shadow-emerald-500/10'
                        : 'bg-[#0b0c10] border-white/10 text-zinc-400 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-emerald-400 flex items-center gap-1.5">
                        💼 Gaji &amp; Insentif
                      </span>
                      {payType === 'gaji_insentif' && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[10px] text-zinc-400 leading-tight">
                      Pembayaran gaji pokok dan insentif kerja pegawai
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePayTypeChange('kasbon')}
                    className={`p-3 rounded-2xl border text-left transition flex flex-col justify-between gap-1 cursor-pointer ${
                      payType === 'kasbon'
                        ? 'bg-amber-500/15 border-amber-500 text-white shadow-lg shadow-amber-500/10'
                        : 'bg-[#0b0c10] border-white/10 text-zinc-400 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-amber-400 flex items-center gap-1.5">
                        💳 Kasbon
                      </span>
                      {payType === 'kasbon' && (
                        <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[10px] text-zinc-400 leading-tight">
                      Pinjaman / penarikan kasbon di muka oleh pegawai
                    </p>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Tanggal Transaksi <span className="text-[#FE2C55]">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={e => setPayDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#0b0c10] border border-white/10 text-white focus:border-[#25F4EE]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-zinc-300">
                    Nominal {payType === 'kasbon' ? 'Kasbon' : 'Pembayaran Gaji'} (Rp) <span className="text-[#FE2C55]">*</span>
                  </label>
                  {payType === 'gaji_insentif' && quickPayEmp.unpaidAmount > 0 && (
                    <button
                      type="button"
                      onClick={() => setPayAmount(quickPayEmp.unpaidAmount)}
                      className="text-[11px] text-[#25F4EE] hover:underline font-bold cursor-pointer"
                    >
                      Isi Sisa Gaji: {formatRupiah(quickPayEmp.unpaidAmount)}
                    </button>
                  )}
                </div>
                <CommaNumberInput
                  value={payAmount}
                  onChange={setPayAmount}
                  className="w-full px-3 py-2.5 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-bold focus:border-[#25F4EE]"
                />
                {payType === 'kasbon' && (
                  <p className="text-[10.5px] text-amber-400 mt-1 flex items-start gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>Jika kasbon melebihi sisa belum dibayar, total gaji bersih pegawai akan menjadi minus dan tercatat sebagai tanggungan kasbon.</span>
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Keterangan / Catatan
                </label>
                <input
                  type="text"
                  value={payDescription}
                  onChange={e => setPayDescription(e.target.value)}
                  placeholder={payType === 'kasbon' ? `Contoh: Kasbon pinjaman - ${quickPayEmp.emp.name}` : `Contoh: Pembayaran Gaji & Insentif - ${quickPayEmp.emp.name}`}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#0b0c10] border border-white/10 text-white focus:border-[#25F4EE]"
                />
              </div>

              {/* Upload Foto Bukti Transfer */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-[#25F4EE]" />
                    <span>Upload Foto Bukti Transfer / Struk Kas</span>
                  </span>
                  {payProofImage && (
                    <button
                      type="button"
                      onClick={() => setPayProofImage('')}
                      className="text-[11px] text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
                    >
                      Hapus Foto
                    </button>
                  )}
                </label>

                {payProofImage ? (
                  <div className="relative group rounded-2xl overflow-hidden border border-emerald-500/30 bg-[#0b0c10] p-3 flex items-center gap-3">
                    <img
                      src={payProofImage}
                      alt="Bukti Transfer"
                      className="w-16 h-16 object-cover rounded-xl border border-white/10"
                    />
                    <div className="flex-1">
                      <p className="text-xs font-bold text-emerald-400">✓ Bukti Foto Terlampir</p>
                      <p className="text-[10px] text-zinc-400">Akan tersimpan ke slip gaji pegawai</p>
                    </div>
                  </div>
                ) : (
                  <div
                    onClick={() => quickPayFileInputRef.current?.click()}
                    className="border-2 border-dashed border-white/15 hover:border-[#25F4EE]/50 bg-[#0b0c10] p-4 rounded-2xl text-center cursor-pointer transition group"
                  >
                    <Upload className="w-6 h-6 text-zinc-400 group-hover:text-[#25F4EE] mx-auto mb-1 transition" />
                    <p className="text-xs font-bold text-zinc-300 group-hover:text-white">
                      Klik untuk upload foto struk / screenshot transfer
                    </p>
                    <p className="text-[10px] text-zinc-500 mt-0.5">
                      Format PNG, JPG, JPEG (Maks. 5MB)
                    </p>
                  </div>
                )}
                <input
                  ref={quickPayFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleQuickPayImageUpload}
                  className="hidden"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setQuickPayEmp(null)}
                  className="flex-1 py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-xl bg-[#FE2C55] hover:bg-[#FE2C55]/90 text-white font-bold transition cursor-pointer shadow-lg shadow-[#FE2C55]/20 flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{payType === 'kasbon' ? 'Simpan Kasbon' : 'Simpan Pembayaran'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* Modal Owner Atur / Ketik Nominal Extra Job Assisten */}
      {extraJobModalEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-[#161823] p-6 shadow-2xl border border-sky-500/30 space-y-4 text-white max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="text-sm font-black text-white">💼 Extra Job Assisten</h3>
                <p className="text-[11px] text-zinc-400">{extraJobModalEmp.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setExtraJobModalEmp(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveExtraJobConfig} className="space-y-4 text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={ejHasExtraJob}
                  onChange={e => setEjHasExtraJob(e.target.checked)}
                  className="w-4 h-4 rounded accent-sky-400"
                />
                <span className="font-bold text-sky-300">Aktifkan Extra Job di Slip Gaji</span>
              </label>

              {ejHasExtraJob && (
                <>
                  <div className="grid grid-cols-1 gap-2">
                    {([
                      { value: 'fixed_amount', label: 'Nominal Tetap' },
                      { value: 'per_item_count', label: 'Berdasarkan Isi Barang' },
                      { value: 'owner_custom', label: 'Ketik Nominal Ditentukan Owner' },
                    ] as { value: AssistenExtraJobMode; label: string }[]).map(opt => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setEjMode(opt.value)}
                        className={`px-3 py-2.5 rounded-xl border text-left font-bold transition cursor-pointer ${
                          ejMode === opt.value
                            ? 'bg-sky-500/20 border-sky-400 text-white'
                            : 'bg-[#0b0c10] border-white/10 text-zinc-400 hover:border-white/25'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {ejMode === 'fixed_amount' && (
                    <div>
                      <label className="block text-[11px] font-bold text-sky-300 mb-1">
                        Nominal Tetap (Rp)
                      </label>
                      <CommaNumberInput
                        value={ejFixedRate}
                        onChange={setEjFixedRate}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#0b0c10] border border-sky-500/30 text-white font-bold"
                      />
                    </div>
                  )}

                  {ejMode === 'per_item_count' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-sky-300 mb-1">
                          Tarif / Pcs Isi Barang (Rp)
                        </label>
                        <CommaNumberInput
                          value={ejPerItemRate}
                          onChange={setEjPerItemRate}
                          className="w-full px-3 py-2.5 rounded-xl bg-[#0b0c10] border border-sky-500/30 text-white font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                          Isi Barang Manual (Pcs)
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={ejManualItemCount}
                          onChange={e => setEjManualItemCount(Number(e.target.value) || 0)}
                          className="w-full px-3 py-2.5 rounded-xl bg-[#0b0c10] border border-white/10 text-white font-bold"
                        />
                      </div>
                    </div>
                  )}

                  {ejMode === 'owner_custom' && (
                    <div>
                      <label className="block text-[11px] font-bold text-sky-300 mb-1">
                        Ketik Nominal Ditentukan Owner (Rp)
                      </label>
                      <CommaNumberInput
                        value={ejOwnerAmount}
                        onChange={setEjOwnerAmount}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#0b0c10] border border-sky-500/30 text-white font-bold"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                      Keterangan Extra Job (Opsional)
                    </label>
                    <input
                      type="text"
                      value={ejDescription}
                      onChange={e => setEjDescription(e.target.value)}
                      placeholder="Misal: Bantu packing & beres gudang"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#0b0c10] border border-white/10 text-white"
                    />
                  </div>
                </>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExtraJobModalEmp(null)}
                  className="flex-1 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black cursor-pointer"
                >
                  Simpan Extra Job
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Preview Bukti Foto Penuh */}
      {previewPhotoUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="relative max-w-2xl w-full bg-[#161823] rounded-3xl border border-white/20 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#25F4EE]" />
                <span>Foto Bukti Transfer &amp; Struk Pembayaran Gaji</span>
              </h4>
              <button
                onClick={() => setPreviewPhotoUrl(null)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-auto flex items-center justify-center rounded-2xl bg-[#0b0c10] p-2 border border-white/10">
              <img
                src={previewPhotoUrl}
                alt="Foto Bukti"
                className="max-h-[65vh] w-auto object-contain rounded-xl"
              />
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setPreviewPhotoUrl(null)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        type={confirmModal.type}
        confirmText={confirmModal.confirmText}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};

