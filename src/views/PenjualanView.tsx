import React, { useState, useEffect, useMemo } from 'react';
import { StorageService } from '../services/storage';
import { registerSubViewBackHandler } from '../services/navigation';
import { SalesRecord, CurrentUser, Employee, SalesType, SalesChannel, FashionCategory, PaymentMethod, SaleFormat } from '../types';
import { 
  formatRupiah, 
  formatNumber, 
  formatDateIndo, 
  getTodayString, 
  salesChannelLabels, 
  fashionCategoryLabels, 
  paymentMethodLabels,
  roleLabels,
} from '../utils/formatters';
import { CommaNumberInput } from '../components/CommaNumberInput';
import {
  calculateHostIncentiveForSale,
  resolveTrainingAccountTrainerDisplay,
} from '../utils/incentiveCalculator';
import { 
  TrendingUp, 
  Trash2, 
  Coins, 
  Megaphone, 
  PackageCheck, 
  Clock, 
  Users, 
  AlertTriangle, 
  CheckCircle2, 
  Edit3, 
  ArrowLeft, 
  ArrowRight,
  Filter, 
  Search,
  Store,
  Video,
  ShoppingBag,
  Layers,
  FileSpreadsheet,
  Download,
  CreditCard,
  Tag,
  ExternalLink,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Printer,
  Sparkles,
  Eye,
  X,
  Calendar,
  PlusCircle
} from 'lucide-react';
import { ConfirmModal, ConfirmActionType } from '../components/ConfirmModal';
import { MarqueeText } from '../components/MarqueeText';
import { ThemedSelect } from '../components/ThemedSelect';
import { FuturisticEmployeeCard } from '../components/FuturisticEmployeeCard';
import {
  CustomLayoutFieldsDetails,
  CustomLayoutFieldsInputs,
  EditLayoutButton,
  InputLayoutEditorModal,
  isFieldVisible,
  useStoreInputLayout,
} from '../components/InputLayoutManager';
import {
  sanitizeCustomFieldValues,
  validateRequiredCustomFields,
} from '../utils/inputLayout';

interface PenjualanViewProps {
  currentUser: CurrentUser;
  onBackToDashboard: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type PenjualanViewMode = 'menu' | 'rekap' | 'input_live' | 'input_non_live';

export const PenjualanView: React.FC<PenjualanViewProps> = ({
  currentUser,
  onBackToDashboard,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<PenjualanViewMode>('menu');
  const [salesList, setSalesList] = useState<SalesRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const editingIdRef = React.useRef<string | null>(null);
  editingIdRef.current = editingId;
  const [viewingDetailSale, setViewingDetailSale] = useState<SalesRecord | null>(null);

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

  // Filter states for Rekap tab
  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'today' | 'range' | 'weekly' | 'monthly' | 'specific_month'>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getTodayString().slice(0, 7));
  const [showMonthlyBreakdown, setShowMonthlyBreakdown] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'all' | 'live' | 'non_live'>('all');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [startDate, setStartDate] = useState(getTodayString());
  const [endDate, setEndDate] = useState(getTodayString());
  const [isPeriodDropdownOpen, setIsPeriodDropdownOpen] = useState(false);

  const formatMonthLabel = (ym: string) => {
    if (!ym || !ym.includes('-')) return ym || '-';
    const [y, m] = ym.split('-');
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const idx = parseInt(m, 10) - 1;
    return `${months[idx] || m} ${y}`;
  };

  const shiftSelectedMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    const nextYm = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setSelectedMonth(nextYm);
  };

  const periodLabelMap: Record<string, string> = {
    all: 'Semua Periode',
    today: 'Hari Ini',
    weekly: '7 Hari Terakhir',
    monthly: 'Bulan Ini',
    specific_month: formatMonthLabel(selectedMonth),
    range: 'Rentang Tanggal',
  };

  const formatScreenshotDate = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      const monthIdx = parseInt(parts[1], 10) - 1;
      const yearShort = parts[0].slice(-2);
      return `${parseInt(parts[2], 10)} ${months[monthIdx]} '${yearShort}`;
    }
    return dateStr;
  };

  // Permission helper
  const isOwnerOrManager = Boolean(currentUser.isOwner || currentUser.roles?.includes('owner') || currentUser.roles?.includes('manager'));

  // FORM STATES: Common & Live
  const [date, setDate] = useState(getTodayString());
  const [category, setCategory] = useState<FashionCategory>('pakaian_jadi');
  const [omzet, setOmzet] = useState<number>(3500000);
  const [pcsSold, setPcsSold] = useState<number>(50);
  const [packagesSold, setPackagesSold] = useState<number>(35);
  const [notes, setNotes] = useState<string>('');

  // FORM STATES: Live Format Penjualan (Satuan / Bundling / Campuran)
  const [saleFormat, setSaleFormat] = useState<SaleFormat>('bundling');
  const [satuanPcs, setSatuanPcs] = useState<number>(0);
  const [satuanPackages, setSatuanPackages] = useState<number>(0);
  const [bundlingPcs, setBundlingPcs] = useState<number>(0);
  const [bundlingPackages, setBundlingPackages] = useState<number>(0);

  // FORM STATES: Live specific
  const [liveChannel, setLiveChannel] = useState<SalesChannel>('tiktok');
  const [selectedHostIds, setSelectedHostIds] = useState<string[]>([]);
  const [selectedAdminIds, setSelectedAdminIds] = useState<string[]>([]);
  const [hoursWorked, setHoursWorked] = useState<number>(4);
  const [coinUsed, setCoinUsed] = useState<number>(0);
  const [adsUsed, setAdsUsed] = useState<number>(0);
  const [trainingMentorsByHost, setTrainingMentorsByHost] = useState<{
    [empId: string]: { mentorId?: string; mentorName: string };
  }>({});

  // FORM STATES: Non-Live specific
  const [nonLiveChannel, setNonLiveChannel] = useState<SalesChannel>('shopee');
  const [selectedCashierAdminIds, setSelectedCashierAdminIds] = useState<string[]>([]);
  const [nonLiveAdsUsed, setNonLiveAdsUsed] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('transfer');

  // FORM STATES: Size tracking (S, M, L, XL, dll.)
  const [selectedSizes, setSelectedSizes] = useState<string[]>(['S', 'M', 'L', 'XL']);
  const [sizeBreakdown, setSizeBreakdown] = useState<{ [size: string]: number }>({ S: 10, M: 15, L: 15, XL: 10 });
  const [sizeNotes, setSizeNotes] = useState<string>('');

  // FORM STEPPERS: Standardisasi Navigasi 'Selanjutnya'
  const [liveFormStep, setLiveFormStep] = useState<number>(1);
  const [nonLiveFormStep, setNonLiveFormStep] = useState<number>(1);
  const [penjualanLayout, setPenjualanLayout] = useStoreInputLayout(currentUser.storeId, 'penjualan');
  const [isLayoutEditorOpen, setIsLayoutEditorOpen] = useState(false);
  const [customFields, setCustomFields] = useState<Record<string, string | number>>({});

  const adsCoinInfo = StorageService.calculateAdsAndCoins(currentUser.storeId);
  const todayStr = getTodayString();

  // Fallback lists to ensure host and admin options are never empty
  const availableHosts = useMemo(() => {
    const list = employees.filter(
      e => e.roles?.includes('host') || e.roles?.includes('owner') || e.roles?.includes('training')
    );
    if (!list.some(e => e.id === currentUser.id)) {
      list.unshift({
        id: currentUser.id || 'curr-host',
        storeId: currentUser.storeId,
        name: currentUser.name || currentUser.username || 'Host Toko (Saya)',
        username: currentUser.username || 'host',
        roles: currentUser.roles?.length ? currentUser.roles : ['host'],
        salaryType: 'hourly',
        salaryRate: 0,
        incentiveConfigs: {},
        isActive: true,
        createdAt: new Date().toISOString(),
      });
    }
    return list;
  }, [employees, currentUser]);

  const availableAdmins = useMemo(() => {
    const list = employees.filter(
      e => e.roles?.includes('admin_toko') || e.roles?.includes('owner') || e.roles?.includes('training')
    );
    if (!list.some(e => e.id === currentUser.id)) {
      list.unshift({
        id: currentUser.id || 'curr-admin',
        storeId: currentUser.storeId,
        name: currentUser.name || currentUser.username || 'Admin / Kasir (Saya)',
        username: currentUser.username || 'admin',
        roles: currentUser.roles?.length ? currentUser.roles : ['admin_toko'],
        salaryType: 'hourly',
        salaryRate: 0,
        incentiveConfigs: {},
        isActive: true,
        createdAt: new Date().toISOString(),
      });
    }
    return list;
  }, [employees, currentUser]);

  const activeTrainingParticipants = useMemo(() => {
    const ids =
      viewMode === 'input_non_live'
        ? selectedCashierAdminIds
        : Array.from(new Set([...selectedHostIds, ...selectedAdminIds]));
    return ids
      .map(id => employees.find(e => e.id === id))
      .filter((e): e is Employee => Boolean(e && e.roles?.includes('training')));
  }, [viewMode, selectedHostIds, selectedAdminIds, selectedCashierAdminIds, employees]);

  useEffect(() => {
    if (viewMode !== 'input_live' && viewMode !== 'input_non_live') return;
    if (activeTrainingParticipants.length === 0) return;

    const attendanceList = StorageService.getAttendance(currentUser.storeId);
    setTrainingMentorsByHost(prev => {
      let changed = false;
      const next = { ...prev };
      activeTrainingParticipants.forEach(emp => {
        if (next[emp.id] !== undefined) return;
        const resolved = resolveTrainingAccountTrainerDisplay(employees, attendanceList, emp, date);
        next[emp.id] = {
          mentorId: resolved.isExternal ? resolved.trainerEmp?.id : undefined,
          mentorName: resolved.isExternal ? resolved.trainerName : '',
        };
        changed = true;
      });
      return changed ? next : prev;
    });
  }, [viewMode, activeTrainingParticipants, employees, currentUser.storeId, date]);

  const loadData = () => {
    const list = StorageService.getSales(currentUser.storeId);
    setSalesList(list);

    const empList = StorageService.getEmployees(currentUser.storeId);
    setEmployees(empList);

    if (!editingIdRef.current) {
      // Default select first host if available (prioritize non-training host/owner)
      const hosts = empList.filter(e => e.roles?.includes('host') || e.roles?.includes('owner'));
      const fallbackTrainingHosts = empList.filter(e => e.roles?.includes('training'));
      const defaultHostId =
        hosts.length > 0
          ? hosts[0].id
          : fallbackTrainingHosts.length > 0
          ? fallbackTrainingHosts[0].id
          : currentUser.id;
      if (defaultHostId) {
        setSelectedHostIds(prev => prev.length === 0 ? [defaultHostId] : prev);
      }

      // Default select first admin_toko if available
      const admins = empList.filter(e => e.roles?.includes('admin_toko') || e.roles?.includes('owner'));
      const defaultAdminId = admins.length > 0 ? admins[0].id : currentUser.id;
      if (defaultAdminId) {
        setSelectedAdminIds(prev => prev.length === 0 ? [defaultAdminId] : prev);
        setSelectedCashierAdminIds(prev => prev.length === 0 ? [defaultAdminId] : prev);
      }
    }
  };

  useEffect(() => {
    loadData();
    const unsubscribe = StorageService.subscribe(collection => {
      if (collection === 'sales' || collection === 'employees' || collection === 'all') {
        loadData();
      }
    });
    return () => unsubscribe();
  }, [currentUser.storeId]);

  const toggleHost = (hostId: string) => {
    if (selectedHostIds.includes(hostId)) {
      if (selectedHostIds.length === 1) return; // minimal 1 host
      setSelectedHostIds(selectedHostIds.filter(id => id !== hostId));
    } else {
      setSelectedHostIds([...selectedHostIds, hostId]);
    }
  };

  const toggleAdmin = (adminId: string) => {
    if (selectedAdminIds.includes(adminId)) {
      setSelectedAdminIds(selectedAdminIds.filter(id => id !== adminId));
    } else {
      setSelectedAdminIds([...selectedAdminIds, adminId]);
    }
  };

  const toggleCashierAdmin = (adminId: string) => {
    if (selectedCashierAdminIds.includes(adminId)) {
      setSelectedCashierAdminIds(selectedCashierAdminIds.filter(id => id !== adminId));
    } else {
      setSelectedCashierAdminIds([...selectedCashierAdminIds, adminId]);
    }
  };

  const toggleSize = (size: string) => {
    if (selectedSizes.includes(size)) {
      if (selectedSizes.length <= 1) return;
      setSelectedSizes(selectedSizes.filter(s => s !== size));
      const next = { ...sizeBreakdown };
      delete next[size];
      setSizeBreakdown(next);
    } else {
      setSelectedSizes([...selectedSizes, size]);
      setSizeBreakdown({ ...sizeBreakdown, [size]: 0 });
    }
  };

  const distributeSizesEvenly = () => {
    if (selectedSizes.length === 0 || pcsSold <= 0) return;
    const countPerSize = Math.floor(pcsSold / selectedSizes.length);
    const remainder = pcsSold % selectedSizes.length;
    const next: { [size: string]: number } = {};
    selectedSizes.forEach((sz, idx) => {
      next[sz] = countPerSize + (idx === 0 ? remainder : 0);
    });
    setSizeBreakdown(next);
  };

  const resetForm = () => {
    setEditingId(null);
    setDate(getTodayString());
    setCategory('pakaian_jadi');
    setOmzet(3500000);
    setPcsSold(50);
    setPackagesSold(35);
    setSaleFormat('bundling');
    setSatuanPcs(0);
    setSatuanPackages(0);
    setBundlingPcs(0);
    setBundlingPackages(0);
    setHoursWorked(4);
    setCoinUsed(0);
    setAdsUsed(0);
    setNonLiveAdsUsed(0);
    setNotes('');
    setSelectedSizes(['S', 'M', 'L', 'XL']);
    setSizeBreakdown({ S: 10, M: 15, L: 15, XL: 10 });
    setSizeNotes('');
    setPaymentMethod('transfer');
    setLiveChannel('tiktok');
    setNonLiveChannel('shopee');

    const defaultHostId = availableHosts[0]?.id || currentUser.id;
    setSelectedHostIds(defaultHostId ? [defaultHostId] : []);

    const defaultAdminId = availableAdmins[0]?.id || currentUser.id;
    setSelectedAdminIds(defaultAdminId ? [defaultAdminId] : []);
    setSelectedCashierAdminIds(defaultAdminId ? [defaultAdminId] : []);
    setTrainingMentorsByHost({});
    setLiveFormStep(1);
    setNonLiveFormStep(1);
    setCustomFields({});
    setErrorMessage('');
  };

  const handleStartEdit = (sale: SalesRecord) => {
    if (sale.date !== todayStr && !isOwnerOrManager) {
      onNotify('Hanya Owner atau Manager Toko yang dapat mengedit data penjualan tanggal lampau!', 'error');
      return;
    }

    setLiveFormStep(1);
    setNonLiveFormStep(1);
    setEditingId(sale.id);
    setDate(sale.date);
    setCategory((sale.category as FashionCategory) || 'pakaian_jadi');
    const nextPcs = sale.pcsSold || 0;
    const nextPkgs = sale.packagesSold || 0;
    const nextFmt = sale.saleFormat || 'bundling';
    setOmzet(sale.omzet || 0);
    setPcsSold(nextPcs);
    setPackagesSold(nextPkgs);
    setSaleFormat(nextFmt);

    let initSatPcs = sale.satuanPcs || 0;
    let initBundPcs = sale.bundlingPcs || 0;
    if (nextFmt === 'campuran' && initSatPcs + initBundPcs === 0 && nextPcs > 0) {
      initSatPcs = Math.ceil(nextPcs / 2);
      initBundPcs = Math.max(0, nextPcs - initSatPcs);
    }

    let initSatPkgs = sale.satuanPackages || 0;
    let initBundPkgs = sale.bundlingPackages || 0;
    if (nextFmt === 'campuran' && initSatPkgs + initBundPkgs === 0 && nextPkgs > 0) {
      initSatPkgs = Math.ceil(nextPkgs / 2);
      initBundPkgs = Math.max(0, nextPkgs - initSatPkgs);
    }

    setSatuanPcs(initSatPcs);
    setSatuanPackages(initSatPkgs);
    setBundlingPcs(initBundPcs);
    setBundlingPackages(initBundPkgs);
    setNotes(sale.notes || '');
    setSelectedSizes(sale.selectedSizes || ['S', 'M', 'L', 'XL']);
    setSizeBreakdown(sale.sizeBreakdown || {});
    setSizeNotes(sale.sizeNotes || '');

    const isNonLive = sale.salesType === 'non_live';

    const restoreTrainingMentors = (participantIds: string[]) => {
      const nextMap: { [empId: string]: { mentorId?: string; mentorName: string } } = {};
      if (sale.trainingMentorsByHost) {
        Object.entries(sale.trainingMentorsByHost).forEach(([empId, info]) => {
          if (info && (info.mentorId || info.mentorName)) {
            nextMap[empId] = {
              mentorId: info.mentorId,
              mentorName: info.mentorName || '',
            };
          }
        });
      }
      if (sale.trainingMentorId || sale.trainingMentorName) {
        participantIds.forEach(pid => {
          const emp = employees.find(e => e.id === pid);
          if (emp?.roles?.includes('training') && !nextMap[pid]) {
            nextMap[pid] = {
              mentorId: sale.trainingMentorId,
              mentorName: sale.trainingMentorName || '',
            };
          }
        });
      }
      setTrainingMentorsByHost(nextMap);
    };

    if (isNonLive) {
      const normKey = StorageService.normalizeChannelKey(sale.salesChannel || sale.channelName);
      setNonLiveChannel((normKey as SalesChannel) || 'shopee');
      const cashierIds = sale.adminIds || (sale.adminId ? [sale.adminId] : []);
      setSelectedCashierAdminIds(cashierIds);
      restoreTrainingMentors(cashierIds);
      setNonLiveAdsUsed(sale.adsUsed || 0);
      setPaymentMethod((sale.paymentMethod as PaymentMethod) || 'transfer');
      setViewMode('input_non_live');
    } else {
      const normKey = StorageService.normalizeChannelKey(sale.salesChannel || sale.channelName);
      setLiveChannel((normKey as SalesChannel) || 'tiktok');
      const rawHostIds = Array.from(new Set<string>((sale.hostIds || []).filter((id): id is string => Boolean(id))));
      const validMatchedIds = employees.length > 0
        ? rawHostIds.filter(id => employees.some(e => e.id === id))
        : rawHostIds;
      const fallbackNameIds = (sale.hostNames || [])
        .map(name => employees.find(e => e.name.trim().toLowerCase() === (name || '').trim().toLowerCase())?.id)
        .filter((id): id is string => Boolean(id));
      const reconciledHostIds = Array.from(
        new Set<string>(validMatchedIds.length > 0 ? validMatchedIds : (fallbackNameIds.length > 0 ? fallbackNameIds : rawHostIds))
      );
      setSelectedHostIds(reconciledHostIds);
      const liveAdminIds = sale.adminIds || (sale.adminId ? [sale.adminId] : []);
      setSelectedAdminIds(liveAdminIds);
      restoreTrainingMentors(Array.from(new Set([...reconciledHostIds, ...liveAdminIds])));
      setHoursWorked(sale.hoursWorked || 4);
      setCoinUsed(sale.coinUsed || 0);
      setAdsUsed(sale.adsUsed || 0);
      setViewMode('input_live');
    }

    setCustomFields(sale.customFields || {});
    setErrorMessage('');
  };

  const handleCancelEdit = () => {
    const wasEditing = Boolean(editingId);
    resetForm();
    if (wasEditing) {
      setViewMode('rekap');
    } else {
      setViewMode('menu');
    }
  };

  useEffect(() => {
    registerSubViewBackHandler(() => {
      if (viewingDetailSale) {
        setViewingDetailSale(null);
        return true;
      }
      if (viewMode !== 'menu') {
        const wasEditing = Boolean(editingId);
        resetForm();
        if (wasEditing) {
          setViewMode('rekap');
        } else {
          setViewMode('menu');
        }
        return true;
      }
      return false;
    });
    return () => registerSubViewBackHandler(null);
  }, [viewMode, editingId, viewingDetailSale]);

  const scaleCampuranBreakdown = (firstVal: number, secondVal: number, newTotal: number): [number, number] => {
    const safeTotal = Math.max(0, Math.round(newTotal || 0));
    if (safeTotal === 0) return [0, 0];
    const currentSum = Math.max(0, firstVal) + Math.max(0, secondVal);
    if (currentSum <= 0) {
      const firstHalf = Math.ceil(safeTotal / 2);
      return [firstHalf, Math.max(0, safeTotal - firstHalf)];
    }
    const nextFirst = Math.min(safeTotal, Math.max(0, Math.round((Math.max(0, firstVal) / currentSum) * safeTotal)));
    return [nextFirst, Math.max(0, safeTotal - nextFirst)];
  };

  const resolveSalesBreakdown = () => {
    if (saleFormat === 'satuan') {
      return {
        finalSatuanPcs: pcsSold,
        finalSatuanPkgs: packagesSold,
        finalSatuanOmzet: omzet,
        finalBundlingPcs: 0,
        finalBundlingPkgs: 0,
        finalBundlingOmzet: 0,
      };
    }
    if (saleFormat === 'bundling') {
      return {
        finalSatuanPcs: 0,
        finalSatuanPkgs: 0,
        finalSatuanOmzet: 0,
        finalBundlingPcs: pcsSold,
        finalBundlingPkgs: packagesSold,
        finalBundlingOmzet: omzet,
      };
    }

    const [resolvedSatuanPcs, resolvedBundlingPcs] =
      satuanPcs + bundlingPcs === pcsSold
        ? [satuanPcs, bundlingPcs]
        : scaleCampuranBreakdown(satuanPcs, bundlingPcs, pcsSold);

    const [resolvedSatuanPkgs, resolvedBundlingPkgs] =
      satuanPackages + bundlingPackages === packagesSold
        ? [satuanPackages, bundlingPackages]
        : scaleCampuranBreakdown(satuanPackages, bundlingPackages, packagesSold);

    const sumPkgs = resolvedSatuanPkgs + resolvedBundlingPkgs;
    const sumPcs = resolvedSatuanPcs + resolvedBundlingPcs;
    const satuanRatio =
      sumPkgs > 0
        ? resolvedSatuanPkgs / sumPkgs
        : sumPcs > 0
        ? resolvedSatuanPcs / sumPcs
        : 0;
    const finalSatuanOmzet = Math.round(satuanRatio * omzet);
    const finalBundlingOmzet = Math.max(0, omzet - finalSatuanOmzet);

    return {
      finalSatuanPcs: resolvedSatuanPcs,
      finalSatuanPkgs: resolvedSatuanPkgs,
      finalSatuanOmzet,
      finalBundlingPcs: resolvedBundlingPcs,
      finalBundlingPkgs: resolvedBundlingPkgs,
      finalBundlingOmzet,
    };
  };

  const buildTrainingMentorPayload = (participantIds: string[]) => {
    const cleanByHost: { [empId: string]: { mentorId?: string; mentorName: string } } = {};
    let primaryMentorId: string | undefined;
    let primaryMentorName = '';

    participantIds.forEach(pid => {
      const emp = employees.find(e => e.id === pid);
      if (!emp?.roles?.includes('training')) return;
      const entry = trainingMentorsByHost[pid];
      const mName = (entry?.mentorName || '').trim();
      const mId = (entry?.mentorId || '').trim();
      if (!mName && !mId) return;
      const resolvedName =
        mName || employees.find(e => e.id === mId)?.name || (mId === currentUser.id ? currentUser.name : '');
      if (!resolvedName) return;
      cleanByHost[pid] = {
        ...(mId ? { mentorId: mId } : {}),
        mentorName: resolvedName,
      };
      if (!primaryMentorName) {
        primaryMentorId = mId || undefined;
        primaryMentorName = resolvedName;
      }
    });

    const hasEntries = Object.keys(cleanByHost).length > 0;
    return {
      ...(primaryMentorId ? { trainingMentorId: primaryMentorId } : {}),
      ...(primaryMentorName ? { trainingMentorName: primaryMentorName } : {}),
      ...(hasEntries ? { trainingMentorsByHost: cleanByHost } : {}),
    };
  };

  const liveIncentivePreview = useMemo(() => {
    if (viewMode !== 'input_live' || selectedHostIds.length === 0) return [];
    const {
      finalSatuanPcs,
      finalSatuanPkgs,
      finalSatuanOmzet,
      finalBundlingPcs,
      finalBundlingPkgs,
      finalBundlingOmzet,
    } = resolveSalesBreakdown();

    const mentorPayload = buildTrainingMentorPayload(selectedHostIds);

    const tempSale: Partial<SalesRecord> = {
      saleFormat,
      pcsSold,
      packagesSold,
      omzet,
      satuanPcs: finalSatuanPcs,
      satuanPackages: finalSatuanPkgs,
      satuanOmzet: finalSatuanOmzet,
      bundlingPcs: finalBundlingPcs,
      bundlingPackages: finalBundlingPkgs,
      bundlingOmzet: finalBundlingOmzet,
      hostIds: selectedHostIds,
      hostNames: selectedHostIds.map(id => employees.find(e => e.id === id)?.name || id),
      ...mentorPayload,
    };

    const attendanceList = StorageService.getAttendance(currentUser.storeId);

    return selectedHostIds.map(id => {
      const emp = employees.find(e => e.id === id);
      if (!emp) return null;
      const trainerInfo = emp.roles?.includes('training')
        ? resolveTrainingAccountTrainerDisplay(employees, attendanceList, emp, date, tempSale)
        : { trainerEmp: null, trainerName: '', isExternal: false };
      const res = calculateHostIncentiveForSale(tempSale, emp, {
        employees,
        trainerEmp: trainerInfo.trainerEmp,
      });
      const rawHostCfg = emp.incentiveConfigs?.host;
      const hostCfg =
        rawHostCfg && (rawHostCfg.type !== 'none' || rawHostCfg.hasSeparateBundlingSatuan)
          ? rawHostCfg
          : emp.roles?.includes('training') && emp.incentiveConfigs?.training && emp.incentiveConfigs.training.type !== 'none'
          ? emp.incentiveConfigs.training
          : emp.roles?.includes('training') && trainerInfo.trainerEmp
          ? trainerInfo.trainerEmp.incentiveConfigs?.training && trainerInfo.trainerEmp.incentiveConfigs.training.type !== 'none'
            ? trainerInfo.trainerEmp.incentiveConfigs.training
            : trainerInfo.trainerEmp.incentiveConfigs?.host
          : rawHostCfg;
      return {
        emp,
        res,
        hostCfg,
        trainerInfo,
      };
    }).filter(Boolean) as {
      emp: Employee;
      res: ReturnType<typeof calculateHostIncentiveForSale>;
      hostCfg: any;
      trainerInfo: ReturnType<typeof resolveTrainingAccountTrainerDisplay>;
    }[];
  }, [viewMode, selectedHostIds, trainingMentorsByHost, saleFormat, pcsSold, packagesSold, omzet, satuanPcs, satuanPackages, bundlingPcs, bundlingPackages, employees, currentUser.storeId, date]);

  const handleNextLiveStep = () => {
    setErrorMessage('');
    if (liveFormStep === 1) {
      if (isFieldVisible(penjualanLayout, 'hosts') && selectedHostIds.length === 0) {
        setErrorMessage('Pilih minimal 1 host live yang bertugas!');
        return;
      }
      setLiveFormStep(2);
    } else if (liveFormStep === 2) {
      if (isFieldVisible(penjualanLayout, 'omzet') && omzet <= 0) {
        setErrorMessage('Nominal omzet penjualan live harus lebih dari Rp 0!');
        return;
      }
      setLiveFormStep(3);
    }
  };

  const handlePrevLiveStep = () => {
    setErrorMessage('');
    if (liveFormStep > 1) {
      setLiveFormStep(prev => prev - 1);
    }
  };

  const handleNextNonLiveStep = () => {
    setErrorMessage('');
    if (nonLiveFormStep === 1) {
      setNonLiveFormStep(2);
    }
  };

  const handlePrevNonLiveStep = () => {
    setErrorMessage('');
    if (nonLiveFormStep > 1) {
      setNonLiveFormStep(prev => prev - 1);
    }
  };

  const handleSubmitLive = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    let effectiveHostIds: string[] = Array.from(
      new Set<string>(selectedHostIds.filter((id): id is string => Boolean(id)))
    );
    if (effectiveHostIds.length === 0) {
      const fallbackHost = employees.find(e => e.roles.includes('host') || e.roles.includes('owner'));
      if (fallbackHost) {
        effectiveHostIds = [fallbackHost.id];
      } else if (currentUser.isOwner) {
        effectiveHostIds = [currentUser.id];
      }
    }

    if (isFieldVisible(penjualanLayout, 'hosts') && effectiveHostIds.length === 0) {
      setErrorMessage('Pilih minimal 1 Host Live yang bertugas!');
      return;
    }

    const customFieldError = validateRequiredCustomFields(penjualanLayout, customFields);
    if (customFieldError) {
      setErrorMessage(customFieldError);
      return;
    }
    const sanitizedCustom = sanitizeCustomFieldValues(penjualanLayout, customFields);

    let availableAds = adsCoinInfo.remainingAds;
    let availableCoins = adsCoinInfo.remainingCoin;

    if (editingId) {
      const prev = salesList.find(s => s.id === editingId);
      if (prev) {
        availableAds += (prev.adsUsed || 0);
        availableCoins += (prev.coinUsed || 0);
      }
    }

    if (adsUsed > availableAds && availableAds > 0) {
      onNotify(`Catatan: Penggunaan saldo iklan (${formatRupiah(adsUsed)}) melebihi deposit (${formatRupiah(availableAds)}).`, 'info');
    }

    if (coinUsed > availableCoins && availableCoins > 0) {
      onNotify(`Catatan: Penggunaan saldo koin (${formatRupiah(coinUsed)}) melebihi deposit (${formatRupiah(availableCoins)}).`, 'info');
    }

    const hostNames = effectiveHostIds.map(id => {
      const emp = employees.find(e => e.id === id);
      return emp ? emp.name : (currentUser.id === id ? currentUser.name : 'Host');
    });

    const effectiveAdminIds = selectedAdminIds.length > 0 ? selectedAdminIds : [currentUser.id];
    const adminNames = effectiveAdminIds.map(id => {
      const emp = employees.find(e => e.id === id);
      return emp ? emp.name : (currentUser.id === id ? currentUser.name : 'Admin Toko');
    });

    const cleanLabel = StorageService.getCleanChannelName(liveChannel);
    const prevRecord = editingId ? salesList.find(s => s.id === editingId) : undefined;

    const {
      finalSatuanPcs,
      finalSatuanPkgs,
      finalSatuanOmzet,
      finalBundlingPcs,
      finalBundlingPkgs,
      finalBundlingOmzet,
    } = resolveSalesBreakdown();

    const mentorPayload = buildTrainingMentorPayload(
      Array.from(new Set([...effectiveHostIds, ...effectiveAdminIds]))
    );

    const record: SalesRecord = {
      id: editingId || 'sale-' + Date.now(),
      storeId: currentUser.storeId,
      date,
      salesType: 'live',
      salesChannel: liveChannel,
      channelName: cleanLabel,
      category,
      saleFormat,
      satuanPcs: finalSatuanPcs,
      satuanPackages: finalSatuanPkgs,
      satuanOmzet: finalSatuanOmzet,
      bundlingPcs: finalBundlingPcs,
      bundlingPackages: finalBundlingPkgs,
      bundlingOmzet: finalBundlingOmzet,
      hostIds: effectiveHostIds,
      hostNames,
      ...mentorPayload,
      adminIds: effectiveAdminIds,
      adminNames,
      adminId: effectiveAdminIds[0] || '',
      adminName: adminNames[0] || '',
      omzet,
      pcsSold,
      packagesSold,
      selectedSizes,
      sizeBreakdown,
      sizeNotes,
      hoursWorked,
      coinUsed,
      adsUsed,
      notes,
      ...(sanitizedCustom ? { customFields: sanitizedCustom } : {}),
      recordedById: prevRecord?.recordedById || currentUser.id,
      recordedBy: prevRecord?.recordedBy || currentUser.name,
      createdAt: prevRecord?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const executeSave = () => {
      setConfirmModal(prev => ({ ...prev, isOpen: false }));
      try {
        if (editingId) {
          StorageService.updateSale(record);
          onNotify('Data penjualan Live berhasil diperbarui!', 'success');
        } else {
          StorageService.addSale(record);
          onNotify('Data penjualan sesi Live berhasil disimpan!', 'success');
        }
        loadData();
        resetForm();
        setViewMode('rekap');
      } catch (err: any) {
        console.error('Error saving live sale:', err);
        onNotify('Gagal menyimpan transaksi penjualan: ' + (err?.message || 'Terjadi gangguan penyimpanan.'), 'error');
      }
    };

    setConfirmModal({
      isOpen: true,
      title: editingId ? 'Konfirmasi Simpan Perubahan Live' : 'Konfirmasi Catat Penjualan Live',
      message: editingId
        ? `Apakah Anda yakin ingin menyimpan perubahan penjualan ${cleanLabel} tanggal ${formatDateIndo(date)}?`
        : `Apakah Anda yakin ingin menyimpan data transaksi penjualan live senilai ${formatRupiah(omzet)}?`,
      type: editingId ? 'edit' : 'create',
      confirmText: editingId ? 'Ya, Simpan Perubahan' : 'Ya, Catat Penjualan',
      onConfirm: executeSave,
    });
  };

  const handleSubmitNonLive = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (isFieldVisible(penjualanLayout, 'omzet') && omzet <= 0) {
      setErrorMessage('Nominal omzet penjualan harus lebih dari Rp 0!');
      return;
    }

    const customFieldError = validateRequiredCustomFields(penjualanLayout, customFields);
    if (customFieldError) {
      setErrorMessage(customFieldError);
      return;
    }
    const sanitizedCustom = sanitizeCustomFieldValues(penjualanLayout, customFields);

    const adminNames = selectedCashierAdminIds.map(id => {
      const emp = employees.find(e => e.id === id);
      return emp ? emp.name : 'Admin / Kasir';
    });

    const cleanLabel = StorageService.getCleanChannelName(nonLiveChannel);
    const prevRecord = editingId ? salesList.find(s => s.id === editingId) : undefined;

    const mentorPayload = buildTrainingMentorPayload(selectedCashierAdminIds);

    const record: SalesRecord = {
      id: editingId || 'sale-nonlive-' + Date.now(),
      storeId: currentUser.storeId,
      date,
      salesType: 'non_live',
      salesChannel: nonLiveChannel,
      channelName: cleanLabel,
      category,
      saleFormat: 'satuan',
      satuanPcs: 0,
      satuanPackages: 0,
      satuanOmzet: 0,
      bundlingPcs: 0,
      bundlingPackages: 0,
      bundlingOmzet: 0,
      hostIds: [],
      hostNames: [],
      ...mentorPayload,
      adminIds: selectedCashierAdminIds,
      adminNames,
      adminId: selectedCashierAdminIds[0] || '',
      adminName: adminNames[0] || '',
      omzet,
      pcsSold,
      packagesSold,
      selectedSizes,
      sizeBreakdown,
      sizeNotes,
      hoursWorked: 0,
      adsUsed: nonLiveAdsUsed,
      coinUsed: 0,
      paymentMethod,
      notes,
      ...(sanitizedCustom ? { customFields: sanitizedCustom } : {}),
      recordedById: prevRecord?.recordedById || currentUser.id,
      recordedBy: prevRecord?.recordedBy || currentUser.name,
      createdAt: prevRecord?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const executeSave = () => {
      setConfirmModal(prev => ({ ...prev, isOpen: false }));
      try {
        if (editingId) {
          StorageService.updateSale(record);
          onNotify('Data penjualan Non-Live berhasil diperbarui!', 'success');
        } else {
          StorageService.addSale(record);
          onNotify('Data penjualan Non-Live berhasil dicatat!', 'success');
        }
        loadData();
        resetForm();
        setViewMode('rekap');
      } catch (err: any) {
        console.error('Error saving non-live sale:', err);
        onNotify('Gagal mencatat penjualan Non-Live: ' + (err?.message || 'Terjadi gangguan sistem.'), 'error');
      }
    };

    setConfirmModal({
      isOpen: true,
      title: editingId ? 'Konfirmasi Simpan Perubahan Non-Live' : 'Konfirmasi Catat Penjualan Non-Live',
      message: editingId
        ? `Apakah Anda yakin ingin menyimpan perubahan penjualan non-live tanggal ${formatDateIndo(date)}?`
        : `Apakah Anda yakin ingin menyimpan transaksi non-live senilai ${formatRupiah(omzet)}?`,
      type: editingId ? 'edit' : 'create',
      confirmText: editingId ? 'Ya, Simpan Perubahan' : 'Ya, Catat Penjualan',
      onConfirm: executeSave,
    });
  };

  const handleDelete = (sale: SalesRecord) => {
    setConfirmModal({
      isOpen: true,
      title: 'Konfirmasi Hapus Data Penjualan',
      message: `Apakah Anda yakin ingin menghapus data penjualan ${sale.channelName || 'ini'} tanggal ${formatDateIndo(sale.date)} senilai ${formatRupiah(sale.omzet)}?`,
      type: 'delete',
      confirmText: 'Ya, Hapus Data',
      onConfirm: () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        StorageService.deleteSale(sale.id);
        loadData();
        onNotify('Data penjualan berhasil dihapus.', 'info');
        if (editingId === sale.id) {
          handleCancelEdit();
        }
      },
    });
  };

  const handleDeleteAll = () => {
    if (salesList.length === 0) {
      onNotify('Tidak ada riwayat penjualan untuk dihapus.', 'info');
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: 'Hapus Seluruh Riwayat Penjualan',
      message: `Apakah Anda yakin ingin menghapus permanen SEMUA (${salesList.length}) data riwayat transaksi penjualan? Sampel tidak akan dipaksakan lagi jika Anda menghapus semuanya.`,
      type: 'delete',
      confirmText: 'Ya, Hapus Semua Riwayat',
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        await StorageService.deleteAllSales(currentUser.storeId);
        loadData();
        onNotify('Seluruh data riwayat penjualan berhasil dihapus.', 'info');
        if (editingId) {
          handleCancelEdit();
        }
      },
    });
  };

  // Filtered & Sorted Sales Data
  const filteredSales = useMemo(() => {
    return salesList
      .filter(s => {
        // Search query filter (Invoice / ID, notes, channel, host, admin, category, recordedBy)
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchNotes = (s.notes || '').toLowerCase().includes(q);
          const matchChannel = (s.channelName || s.salesChannel || '').toLowerCase().includes(q);
          const matchHosts = s.hostNames?.some(h => h.toLowerCase().includes(q));
          const matchAdmins = s.adminNames?.some(a => a.toLowerCase().includes(q));
          const matchMentor = (s.trainingMentorName || '').toLowerCase().includes(q);
          const matchCategory = (fashionCategoryLabels[s.category as FashionCategory] || s.category || '').toLowerCase().includes(q);
          const matchId = s.id.toLowerCase().includes(q);
          const matchRecordedBy = (s.recordedBy || '').toLowerCase().includes(q);
          if (!matchNotes && !matchChannel && !matchHosts && !matchAdmins && !matchMentor && !matchCategory && !matchId && !matchRecordedBy) {
            return false;
          }
        }

        // Type filter (Live vs Non-Live)
        if (typeFilter === 'live' && s.salesType === 'non_live') return false;
        if (typeFilter === 'non_live' && (s.salesType === 'live' || !s.salesType)) return false;

        // Channel filter (Normalized comparison for unified channels)
        if (channelFilter !== 'all') {
          const itemKey = StorageService.normalizeChannelKey(s.salesChannel || s.channelName);
          const filterKey = StorageService.normalizeChannelKey(channelFilter);
          if (itemKey !== filterKey) return false;
        }

        // Category filter
        if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;

        // Period filter
        if (periodFilter === 'today') return s.date === todayStr;
        if (periodFilter === 'range') return s.date >= startDate && s.date <= endDate;
        if (periodFilter === 'weekly') {
          const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
          return s.date >= weekAgo && s.date <= todayStr;
        }
        if (periodFilter === 'monthly') return s.date.startsWith(todayStr.slice(0, 7));
        if (periodFilter === 'specific_month') return s.date.startsWith(selectedMonth);

        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [salesList, searchQuery, typeFilter, channelFilter, categoryFilter, periodFilter, selectedMonth, startDate, endDate, todayStr]);

  // Rekap Penjualan Per Bulan (mengikuti filter tipe/channel/search)
  const monthlyBreakdown = useMemo(() => {
    const map = new Map<string, { month: string; omzet: number; pcs: number; packages: number; count: number }>();
    salesList.forEach(s => {
      if (typeFilter === 'live' && s.salesType !== 'live' && s.salesType !== undefined) return;
      if (typeFilter === 'non_live' && (s.salesType === 'live' || !s.salesType)) return;
      if (channelFilter !== 'all') {
        const itemKey = StorageService.normalizeChannelKey(s.salesChannel || s.channelName);
        const filterKey = StorageService.normalizeChannelKey(channelFilter);
        if (itemKey !== filterKey) return;
      }
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return;

      const ym = s.date ? s.date.slice(0, 7) : '';
      if (!ym) return;
      const existing = map.get(ym) || { month: ym, omzet: 0, pcs: 0, packages: 0, count: 0 };
      existing.omzet += s.omzet || 0;
      existing.pcs += s.pcsSold || 0;
      existing.packages += s.packagesSold || 0;
      existing.count += 1;
      map.set(ym, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
  }, [salesList, typeFilter, channelFilter, categoryFilter]);

  // Aggregate Metrics
  const metrics = useMemo(() => {
    const totalOmzet = filteredSales.reduce((acc, s) => acc + (s.omzet || 0), 0);
    const totalPcs = filteredSales.reduce((acc, s) => acc + (s.pcsSold || 0), 0);
    const totalPackages = filteredSales.reduce((acc, s) => acc + (s.packagesSold || 0), 0);
    const totalAds = filteredSales.reduce((acc, s) => acc + (s.adsUsed || 0), 0);
    const totalCoin = filteredSales.reduce((acc, s) => acc + (s.coinUsed || 0), 0);

    const liveSales = filteredSales.filter(s => s.salesType === 'live' || !s.salesType);
    const nonLiveSales = filteredSales.filter(s => s.salesType === 'non_live');

    const liveOmzet = liveSales.reduce((acc, s) => acc + (s.omzet || 0), 0);
    const nonLiveOmzet = nonLiveSales.reduce((acc, s) => acc + (s.omzet || 0), 0);

    const avgBasketSize = totalPackages > 0 ? Math.round(totalOmzet / totalPackages) : 0;
    const avgPcsPerOrder = totalPackages > 0 ? (totalPcs / totalPackages).toFixed(1) : '0';

    return {
      totalOmzet,
      totalPcs,
      totalPackages,
      totalAds,
      totalCoin,
      liveCount: liveSales.length,
      liveOmzet,
      nonLiveCount: nonLiveSales.length,
      nonLiveOmzet,
      avgBasketSize,
      avgPcsPerOrder,
      totalTransactions: filteredSales.length,
    };
  }, [filteredSales]);

  // Export CSV Handler
  const exportToCSV = () => {
    if (filteredSales.length === 0) {
      onNotify('Tidak ada data penjualan untuk diekspor!', 'error');
      return;
    }

    const headers = [
      'ID',
      'Tanggal',
      'Tipe',
      'Channel',
      'Kategori Fashion',
      'Omzet (Rp)',
      'Pcs Terjual',
      'Paket Terjual',
      'Host Live',
      'Mentor Training',
      'Admin / Kasir',
      'Iklan (Rp)',
      'Koin Live (Rp)',
      'Metode Bayar',
      'Catatan',
      'Dicatat Oleh',
    ];

    const rows = filteredSales.map(s => [
      `"${s.id}"`,
      `"${s.date}"`,
      `"${s.salesType === 'non_live' ? 'Non-Live' : 'Live'}"`,
      `"${s.channelName || s.salesChannel || '-'}"`,
      `"${fashionCategoryLabels[s.category as FashionCategory] || s.category || '-'}"`,
      s.omzet || 0,
      s.pcsSold || 0,
      s.packagesSold || 0,
      `"${(s.hostNames || []).join(', ') || '-'}"`,
      `"${s.trainingMentorName || '-'}"`,
      `"${(s.adminNames || [s.adminName || '']).filter(Boolean).join(', ') || '-'}"`,
      s.adsUsed || 0,
      s.coinUsed || 0,
      `"${paymentMethodLabels[s.paymentMethod as PaymentMethod] || s.paymentMethod || '-'}"`,
      `"${(s.notes || '').replace(/"/g, '""')}"`,
      `"${s.recordedBy || '-'}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Rekap_Penjualan_${currentUser.storeName.replace(/\s+/g, '_')}_${todayStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    onNotify('File CSV Rekap Penjualan berhasil diunduh!', 'success');
  };

  const handlePrint = () => {
    window.print();
  };

  const hostEmployees = availableHosts;
  const adminEmployees = availableAdmins;

  // ================= 1. MENU HUB STATE (Grid Kecil 2 Kesamping) =================
  if (viewMode === 'menu') {
    return (
      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-3.5 sm:space-y-4 text-white font-sans">
        {/* Ringkasan Ringkas */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-[#161823] border border-white/10">
            <div className="text-[10px] text-zinc-400 font-semibold">Total Omzet</div>
            <div className="text-sm sm:text-base font-black text-white">{formatRupiah(metrics.totalOmzet)}</div>
          </div>
          <div className="p-3 rounded-xl bg-[#161823] border border-white/10">
            <div className="text-[10px] text-zinc-400 font-semibold">Total Terjual</div>
            <div className="text-sm sm:text-base font-black text-emerald-400">{formatNumber(metrics.totalPcs)} pcs</div>
          </div>
          <div className="p-3 rounded-xl bg-[#161823] border border-white/10 col-span-2 sm:col-span-1">
            <div className="text-[10px] text-zinc-400 font-semibold">Total Order / Paket</div>
            <div className="text-sm sm:text-base font-black text-amber-300">{formatNumber(metrics.totalPackages)} paket</div>
          </div>
        </div>

        {/* Grid Kecil 2 Kesamping jika tidak cukup sisanya ke bawah */}
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {/* Card 1: Input Live */}
            <div
              id="menu-card-input-live"
              onClick={() => {
                resetForm();
                setViewMode('input_live');
              }}
              className="group p-3.5 sm:p-4 rounded-2xl bg-[#161823] hover:bg-[#1c1f2e] border border-white/10 hover:border-[#FE2C55]/40 transition cursor-pointer flex flex-col justify-between gap-3 shadow-md active:scale-98"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#0b0c10] border border-white/10 flex items-center justify-center text-[#FE2C55] shrink-0">
                  <Video className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <MarqueeText
                    text="Input Penjualan Live"
                    as="h3"
                    className="text-xs sm:text-sm font-black text-white group-hover:text-[#FE2C55] transition-colors leading-tight"
                  />
                  <MarqueeText
                    text="TikTok Live, Shopee Live, Host & Insentif"
                    as="p"
                    speed={12}
                    className="text-[10px] sm:text-[11px] text-zinc-400 leading-snug"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-2 border-t border-white/5">
                <span>Catat sesi streaming</span>
                <span className="text-[#FE2C55] font-bold">Buka Form</span>
              </div>
            </div>

            {/* Card 2: Input Non-Live */}
            <div
              id="menu-card-input-non-live"
              onClick={() => {
                resetForm();
                setViewMode('input_non_live');
              }}
              className="group p-3.5 sm:p-4 rounded-2xl bg-[#161823] hover:bg-[#1c1f2e] border border-white/10 hover:border-emerald-400/40 transition cursor-pointer flex flex-col justify-between gap-3 shadow-md active:scale-98"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#0b0c10] border border-white/10 flex items-center justify-center text-emerald-400 shrink-0">
                  <Store className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <MarqueeText
                    text="Input Non-Live / Offline"
                    as="h3"
                    className="text-xs sm:text-sm font-black text-white group-hover:text-emerald-400 transition-colors leading-tight"
                  />
                  <MarqueeText
                    text="Marketplace reguler, toko offline & kasir"
                    as="p"
                    speed={12}
                    className="text-[10px] sm:text-[11px] text-zinc-400 leading-snug"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-2 border-t border-white/5">
                <span>Catat order offline/reguler</span>
                <span className="text-emerald-400 font-bold">Buka Form</span>
              </div>
            </div>

            {/* Card 3: Rekap Data */}
            <div
              id="menu-card-rekap-sales"
              onClick={() => setViewMode('rekap')}
              className="group p-3.5 sm:p-4 rounded-2xl bg-[#161823] hover:bg-[#1c1f2e] border border-white/10 hover:border-[#25F4EE]/40 transition cursor-pointer flex flex-col justify-between gap-3 shadow-md active:scale-98 col-span-2 sm:col-span-1"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#0b0c10] border border-white/10 flex items-center justify-center text-[#25F4EE] shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <MarqueeText
                    text="Riwayat & Rekap Penjualan"
                    as="h3"
                    className="text-xs sm:text-sm font-black text-white group-hover:text-[#25F4EE] transition-colors leading-tight"
                  />
                  <MarqueeText
                    text="Tabel rekap, filter, print & ekspor CSV"
                    as="p"
                    speed={12}
                    className="text-[10px] sm:text-[11px] text-zinc-400 leading-snug"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-2 border-t border-white/5">
                <span>{salesList.length} Transaksi Tercatat</span>
                <span className="text-[#25F4EE] font-bold">Buka Data</span>
              </div>
            </div>
          </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2 sm:py-3 space-y-2.5 sm:space-y-3 text-white font-sans">
      {/* ================= TAB 1: REKAP SEMUA DATA PENJUALAN ================= */}
      {viewMode === 'rekap' && (
        <div className="max-w-4xl mx-auto space-y-2 sm:space-y-3">
          {/* =========================================================================
              TOP ACTION BAR (RINGKAS TANPA HEADING REKAP PENJUALAN)
              ========================================================================= */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setViewMode('menu');
              }}
              className="p-1.5 -ml-1 sm:p-2 sm:-ml-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/5 active:scale-95 transition cursor-pointer"
              title="Kembali ke Menu Penjualan"
            >
              <ArrowLeft className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={exportToCSV}
                className="p-1.5 sm:px-3 sm:py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-bold transition cursor-pointer active:scale-95 shadow-sm"
                title="Ekspor CSV"
              >
                <Download className="w-4 h-4 text-emerald-400" />
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="p-1.5 sm:px-3 sm:py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-bold transition cursor-pointer active:scale-95 shadow-sm"
                title="Cetak Laporan"
              >
                <Printer className="w-4 h-4 text-sky-400" />
              </button>
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setViewMode('input_live');
                }}
                className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-full bg-[#00f2fe] hover:bg-[#19e6f1] active:scale-95 text-[#050811] font-extrabold text-xs sm:text-sm flex items-center gap-1.5 shadow-[0_0_20px_rgba(0,242,254,0.35)] transition cursor-pointer shrink-0"
              >
                <PlusCircle className="w-4 h-4 sm:w-5 sm:h-5 text-[#050811] stroke-[2.5]" />
                <span>Input Penjualan</span>
              </button>
            </div>
          </div>

          {/* =========================================================================
              TOP SUMMARY CARDS (SELALU 3 KOLOM SESUAI GAMBAR)
              ========================================================================= */}
          <div className="bg-[#0a1220] border border-[#142239] rounded-2xl p-1.5 xs:p-2 sm:p-4 shadow-xl">
            <div className="grid grid-cols-3 divide-x divide-[#142239]">
              {/* 1. Total Omzet */}
              <div className="flex flex-col justify-center px-0.5 xs:px-1 sm:px-3 min-w-0">
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <div className="w-3 h-3 xs:w-3.5 xs:h-3.5 sm:w-4.5 sm:h-4.5 rounded-full bg-[#00e676]/10 border border-[#00e676] text-[#00e676] flex items-center justify-center shrink-0">
                    <TrendingUp className="w-1.5 h-1.5 xs:w-2 xs:h-2 sm:w-2.5 sm:h-2.5 stroke-[3]" />
                  </div>
                  <span className="text-[7px] xs:text-[7.5px] sm:text-[10px] md:text-xs font-semibold text-slate-200 whitespace-nowrap">
                    Total Omzet
                  </span>
                </div>
                <div className="text-[#00e676] font-black text-[8px] xs:text-[9px] sm:text-sm md:text-lg tracking-tight mt-0.5 whitespace-nowrap tabular-nums">
                  {formatRupiah(metrics.totalOmzet)}
                </div>
              </div>

              {/* 2. Total Pcs Terjual */}
              <div className="flex flex-col justify-center px-0.5 xs:px-1 sm:px-3 min-w-0">
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <div className="w-3 h-3 xs:w-3.5 xs:h-3.5 sm:w-4.5 sm:h-4.5 rounded-full bg-[#00f2fe]/10 border border-[#00f2fe] text-[#00f2fe] flex items-center justify-center shrink-0">
                    <PackageCheck className="w-1.5 h-1.5 xs:w-2 xs:h-2 sm:w-2.5 sm:h-2.5 stroke-[3]" />
                  </div>
                  <span className="text-[7px] xs:text-[7.5px] sm:text-[10px] md:text-xs font-semibold text-slate-200 whitespace-nowrap">
                    Pcs Terjual
                  </span>
                </div>
                <div className="text-[#00f2fe] font-black text-[8px] xs:text-[9px] sm:text-sm md:text-lg tracking-tight mt-0.5 whitespace-nowrap tabular-nums">
                  {formatNumber(metrics.totalPcs)} pcs
                </div>
              </div>

              {/* 3. Total Order / Paket */}
              <div className="flex flex-col justify-center px-0.5 xs:px-1 sm:px-3 min-w-0">
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <div className="w-3 h-3 xs:w-3.5 xs:h-3.5 sm:w-4.5 sm:h-4.5 text-[#c084fc] flex items-center justify-center shrink-0">
                    <Layers className="w-2 h-2 xs:w-2.5 xs:h-2.5 sm:w-3.5 sm:h-3.5 stroke-[2.2]" />
                  </div>
                  <span className="text-[7px] xs:text-[7.5px] sm:text-[10px] md:text-xs font-semibold text-slate-200 whitespace-nowrap">
                    Total Paket
                  </span>
                </div>
                <div className="text-[#c084fc] font-black text-[8px] xs:text-[9px] sm:text-sm md:text-lg tracking-tight mt-0.5 whitespace-nowrap tabular-nums">
                  {formatNumber(metrics.totalPackages)} pkt
                </div>
              </div>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 overflow-x-auto pb-0.5 scrollbar-none">
            <button
              type="button"
              onClick={() => setTypeFilter('all')}
              className={`px-3.5 sm:px-5 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold transition cursor-pointer shrink-0 ${
                typeFilter === 'all'
                  ? 'bg-[#00f2fe] text-black shadow-lg shadow-cyan-500/25'
                  : 'bg-[#0c1527] border border-[#162544] text-[#94a3b8] hover:text-white hover:bg-[#122038]'
              }`}
            >
              Semua Penjualan
            </button>

            <button
              type="button"
              onClick={() => setTypeFilter('live')}
              className={`px-3.5 sm:px-5 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold transition cursor-pointer shrink-0 ${
                typeFilter === 'live'
                  ? 'bg-[#00f2fe] text-black shadow-lg shadow-cyan-500/25'
                  : 'bg-[#0c1527] border border-[#162544] text-[#94a3b8] hover:text-white hover:bg-[#122038]'
              }`}
            >
              🔴 Live Streaming
            </button>

            <button
              type="button"
              onClick={() => setTypeFilter('non_live')}
              className={`px-3.5 sm:px-5 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold transition cursor-pointer shrink-0 ${
                typeFilter === 'non_live'
                  ? 'bg-[#00f2fe] text-black shadow-lg shadow-cyan-500/25'
                  : 'bg-[#0c1527] border border-[#162544] text-[#94a3b8] hover:text-white hover:bg-[#122038]'
              }`}
            >
              🏪 Non-Live / Toko
            </button>

            <button
              type="button"
              onClick={() => setShowMonthlyBreakdown(prev => !prev)}
              className={`px-3.5 sm:px-5 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold transition cursor-pointer shrink-0 ${
                showMonthlyBreakdown
                  ? 'bg-[#c084fc] text-black shadow-lg shadow-purple-500/25'
                  : 'bg-[#0c1527] border border-[#162544] text-[#c084fc] hover:text-white hover:bg-[#122038]'
              }`}
            >
              📅 Rekap Per Bulan
            </button>
          </div>

          {/* Panel Ringkasan Penjualan Per Bulan */}
          {showMonthlyBreakdown && (
            <div className="bg-[#0a1220] border border-[#1a2b49] rounded-2xl p-2.5 sm:p-3.5 shadow-xl space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] sm:text-xs font-bold text-[#c084fc] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  Ringkasan Penjualan Per Bulan (Klik bulan untuk memfilter)
                </span>
                <button
                  type="button"
                  onClick={() => setShowMonthlyBreakdown(false)}
                  className="text-[10px] text-slate-400 hover:text-white px-2 py-0.5 rounded-lg bg-white/5 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
              {monthlyBreakdown.length === 0 ? (
                <p className="text-[11px] text-slate-500 py-2 text-center">Belum ada data penjualan bulanan.</p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-[#14233c]">
                  <table className="w-full text-left border-collapse table-fixed">
                    <thead>
                      <tr className="bg-[#08101c] border-b border-[#14233c] text-slate-400 text-[8.5px] min-[375px]:text-[9.5px] sm:text-[11px] font-semibold">
                        <th className="py-1.5 px-2 w-[32%]">Bulan</th>
                        <th className="py-1.5 px-1.5 w-[16%]">Sesi</th>
                        <th className="py-1.5 px-1.5 w-[16%]">Pcs</th>
                        <th className="py-1.5 px-1.5 w-[16%]">Paket</th>
                        <th className="py-1.5 px-2 text-right w-[20%]">Omzet</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#132038]">
                      {monthlyBreakdown.map(row => {
                        const isSelected = periodFilter === 'specific_month' && selectedMonth === row.month;
                        return (
                          <tr
                            key={row.month}
                            onClick={() => {
                              setSelectedMonth(row.month);
                              setPeriodFilter('specific_month');
                            }}
                            className={`cursor-pointer transition text-[8.5px] min-[375px]:text-[9.5px] sm:text-xs ${
                              isSelected ? 'bg-[#c084fc]/15 text-white' : 'hover:bg-[#0e1c36]'
                            }`}
                          >
                            <td className="py-1.5 px-2 font-bold text-white truncate">
                              {formatMonthLabel(row.month)}
                            </td>
                            <td className="py-1.5 px-1.5 text-slate-300 whitespace-nowrap tabular-nums">{row.count}x</td>
                            <td className="py-1.5 px-1.5 text-[#00f2fe] font-bold whitespace-nowrap tabular-nums">{formatNumber(row.pcs)}</td>
                            <td className="py-1.5 px-1.5 text-slate-300 font-bold whitespace-nowrap tabular-nums">{formatNumber(row.packages)}</td>
                            <td className="py-1.5 px-2 text-right text-[#00e676] font-black whitespace-nowrap tabular-nums">
                              {formatRupiah(row.omzet)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Second Row: Periode Dropdown & Search Input */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
            {/* Periode Picker Dropdown Pill */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setIsPeriodDropdownOpen(!isPeriodDropdownOpen)}
                className="bg-[#0a1322] border border-[#162544] hover:border-cyan-500/40 rounded-xl px-2 sm:px-3 py-1 sm:py-1.5 flex items-center justify-between gap-1.5 sm:gap-2.5 cursor-pointer transition text-left"
              >
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#00e5ff] shrink-0" />
                  <div>
                    <span className="text-[7.5px] sm:text-[8.5px] text-slate-400 font-medium block leading-none">Periode</span>
                    <span className="text-[9px] sm:text-[11px] text-white font-semibold block leading-tight mt-0.5 whitespace-nowrap">
                      {periodLabelMap[periodFilter] || 'Semua Periode'}
                    </span>
                  </div>
                </div>
                <ChevronDown className={`w-2.5 h-2.5 text-slate-400 transition-transform ${isPeriodDropdownOpen ? 'rotate-180 text-cyan-400' : ''}`} />
              </button>

              {isPeriodDropdownOpen && (
                <div className="absolute left-0 top-full mt-2 z-50 w-52 sm:w-56 rounded-2xl bg-[#0d1627] border border-[#1b2b48] shadow-2xl p-2 space-y-1 animate-in fade-in zoom-in-95">
                  {[
                    { key: 'all', label: 'Semua Periode' },
                    { key: 'today', label: 'Hari Ini' },
                    { key: 'weekly', label: '7 Hari Terakhir' },
                    { key: 'monthly', label: 'Bulan Ini' },
                    { key: 'specific_month', label: '🗓️ Pilih Bulan' },
                    { key: 'range', label: '📅 Rentang Tanggal' },
                  ].map(opt => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setPeriodFilter(opt.key as any);
                        setIsPeriodDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-between ${
                        periodFilter === opt.key
                          ? 'bg-[#00f2fe]/15 text-[#00f2fe] border border-[#00f2fe]/30'
                          : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {periodFilter === opt.key && <CheckCircle2 className="w-3.5 h-3.5 text-[#00f2fe]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Specific Month Picker if selected */}
            {periodFilter === 'specific_month' && (
              <div className="flex items-center gap-1 bg-[#0a1322] border border-[#162544] rounded-xl px-1.5 py-1 shrink-0">
                <button
                  type="button"
                  onClick={() => shiftSelectedMonth(-1)}
                  className="p-0.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                  title="Bulan Sebelumnya"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={e => e.target.value && setSelectedMonth(e.target.value)}
                  className="bg-transparent text-[10px] sm:text-xs font-bold text-[#00f2fe] outline-none cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => shiftSelectedMonth(1)}
                  className="p-0.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                  title="Bulan Berikutnya"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Date Range inputs if selected */}
            {periodFilter === 'range' && (
              <div className="flex items-center gap-1 text-[10px]">
                <input
                  type="date"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  className="px-1.5 py-1 text-[10px] rounded-lg bg-[#0a1322] border border-[#162544] text-white outline-none"
                />
                <span className="text-slate-500">-</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={e => setEndDate(e.target.value)}
                  className="px-1.5 py-1 text-[10px] rounded-lg bg-[#0a1322] border border-[#162544] text-white outline-none"
                />
              </div>
            )}

            {/* Search Box */}
            <div className="bg-[#0a1322] border border-[#162544] hover:border-cyan-500/40 rounded-xl px-2 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 flex-1 min-w-[130px] transition">
              <Search className="w-3 h-3 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Cari transaksi penjualan..."
                className="w-full bg-transparent text-white placeholder-slate-500 text-[10px] sm:text-xs focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>

            {salesList.length > 0 && (
              <button
                type="button"
                onClick={handleDeleteAll}
                className="bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 hover:text-rose-300 rounded-xl px-2.5 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 cursor-pointer transition shrink-0 text-[10px] sm:text-xs font-bold active:scale-95"
                title="Hapus Seluruh Riwayat Penjualan"
              >
                <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span className="hidden sm:inline">Hapus Semua</span>
              </button>
            )}
          </div>

          {/* Table Container (LEBAR PAS KE LAYAR 100%, TULISAN DATA JELAS TANPA TERPOTONG) */}
          <div className="bg-[#09111e]/95 border border-[#14233c] rounded-2xl overflow-hidden shadow-2xl w-full">
            <table className="w-full text-left border-collapse table-fixed">
              <thead>
                <tr className="border-b border-[#14233c] text-slate-300 font-semibold text-[8.5px] min-[375px]:text-[9.5px] sm:text-[11px] md:text-xs bg-[#0a1220]">
                  <th className="py-2 sm:py-2.5 px-1 sm:px-2 text-left w-[16%] whitespace-nowrap">Tanggal</th>
                  <th className="py-2 sm:py-2.5 px-1 sm:px-2 text-left w-[20%] whitespace-nowrap">Channel</th>
                  <th className="py-2 sm:py-2.5 px-1 sm:px-2 text-left w-[13%] whitespace-nowrap">Pcs</th>
                  <th className="py-2 sm:py-2.5 px-1 sm:px-2 text-left w-[13%] whitespace-nowrap">Paket</th>
                  <th className="py-2 sm:py-2.5 px-1 sm:px-2 text-left w-[22%] whitespace-nowrap">Omzet</th>
                  <th className="py-2 sm:py-2.5 px-1 sm:px-2 text-center w-[16%] whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#132038]">
                {filteredSales.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500 text-xs">
                      Belum ada riwayat transaksi penjualan pada periode ini.
                    </td>
                  </tr>
                ) : (
                  filteredSales.map(sale => {
                    const isLive = sale.salesType === 'live' || !sale.salesType;
                    const cleanName = StorageService.getCleanChannelName(sale.salesChannel || sale.channelName);
                    const channelInfo = salesChannelLabels[sale.salesChannel as SalesChannel] || {
                      label: cleanName,
                      color: isLive ? 'from-[#FE2C55] to-[#25F4EE]' : 'from-blue-500 to-indigo-600',
                    };

                    return (
                      <tr
                        key={sale.id}
                        onClick={() => setViewingDetailSale(sale)}
                        className="border-b border-[#132038] last:border-b-0 hover:bg-[#0e1c36] transition cursor-pointer group"
                        title="Klik untuk melihat rincian detail transaksi"
                      >
                        {/* Tanggal */}
                        <td className="py-1.5 sm:py-2 px-1 sm:px-2 text-[8.5px] min-[375px]:text-[9.5px] sm:text-[10.5px] md:text-xs font-medium text-slate-300 whitespace-nowrap">
                          <span>{formatScreenshotDate(sale.date)}</span>
                        </td>

                        {/* Channel Only */}
                        <td className="py-1.5 sm:py-2 px-1 sm:px-2">
                          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                            <div className={`w-3.5 h-3.5 min-[375px]:w-4 min-[375px]:h-4 sm:w-5 sm:h-5 rounded-full flex items-center justify-center shrink-0 shadow-sm ${
                              isLive
                                ? 'bg-[#FE2C55]/20 border border-[#FE2C55]/40 text-[#FE2C55]'
                                : 'bg-[#00f2fe]/20 border border-[#00f2fe]/40 text-[#00f2fe]'
                            }`}>
                              {isLive ? (
                                <Video className="w-2 h-2 sm:w-2.5 sm:h-2.5" />
                              ) : (
                                <Store className="w-2 h-2 sm:w-2.5 sm:h-2.5" />
                              )}
                            </div>
                            <span className="text-[8.5px] min-[375px]:text-[9.5px] sm:text-[11px] md:text-xs font-bold text-white leading-tight truncate group-hover:text-cyan-300 transition">
                              {channelInfo.label}
                            </span>
                          </div>
                        </td>

                        {/* Pcs */}
                        <td className="py-1.5 sm:py-2 px-1 sm:px-2 text-left">
                          <span className="text-[#00f2fe] font-bold text-[8.5px] min-[375px]:text-[9.5px] sm:text-[10.5px] md:text-xs whitespace-nowrap tabular-nums block">
                            {formatNumber(sale.pcsSold)} pcs
                          </span>
                        </td>

                        {/* Paket */}
                        <td className="py-1.5 sm:py-2 px-1 sm:px-2 text-left">
                          <span className="text-slate-300 font-bold text-[8.5px] min-[375px]:text-[9.5px] sm:text-[10.5px] md:text-xs whitespace-nowrap tabular-nums block">
                            {formatNumber(sale.packagesSold)} pkt
                          </span>
                        </td>

                        {/* Omzet (Digeser ke kiri, tidak mepet kanan) */}
                        <td className="py-1.5 sm:py-2 px-1 sm:px-2 text-left">
                          <span className="text-[#00e676] font-black text-[8.5px] min-[375px]:text-[9.5px] sm:text-[10.5px] md:text-xs whitespace-nowrap tabular-nums block">
                            {formatRupiah(sale.omzet)}
                          </span>
                        </td>

                        {/* Aksi Edit & Hapus */}
                        <td className="py-1.5 sm:py-2 px-0.5 sm:px-2 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStartEdit(sale);
                              }}
                              className="inline-flex items-center gap-0.5 p-1 sm:px-2 sm:py-1 rounded-md sm:rounded-lg bg-[#25F4EE]/15 hover:bg-[#25F4EE]/25 border border-[#25F4EE]/30 text-[#25F4EE] text-[9px] sm:text-[10px] font-bold transition cursor-pointer active:scale-95"
                              title="Edit Data Penjualan Ini"
                            >
                              <Edit3 className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                              <span className="hidden sm:inline">Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(sale);
                              }}
                              className="inline-flex items-center justify-center p-1 sm:p-1.5 rounded-md sm:rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 hover:text-rose-300 transition cursor-pointer active:scale-95"
                              title="Hapus Transaksi Penjualan Ini"
                            >
                              <Trash2 className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= TAB 2: INPUT PENJUALAN LIVE (WIZARD STEPPER) ================= */}
      {viewMode === 'input_live' && (
        <div className="space-y-4 max-w-4xl mx-auto">
          <div className="bg-[#161823] p-5 sm:p-7 rounded-3xl border border-white/10 shadow-2xl space-y-6">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-300 hover:text-white text-xs font-bold transition cursor-pointer shrink-0"
                  title="Kembali ke Riwayat Penjualan"
                >
                  <ArrowLeft className="w-4 h-4 text-[#25F4EE]" />
                  <span>{editingId ? 'Kembali ke Riwayat' : 'Kembali'}</span>
                </button>
                <h3 className="text-sm font-black text-white truncate">
                  {editingId ? 'Edit Sesi Live • ' : ''}
                  {liveFormStep === 1 && 'Platform & Petugas Live Bertugas'}
                  {liveFormStep === 2 && 'Hasil Sesi Penjualan & Biaya Live'}
                  {liveFormStep === 3 && 'Rincian Ukuran Terjual & Sinkronisasi Insentif'}
                </h3>
              </div>
              <EditLayoutButton
                isOwner={currentUser.isOwner}
                onClick={() => setIsLayoutEditorOpen(true)}
                theme="dark"
              />
            </div>

            {errorMessage && (
              <div className="p-3.5 rounded-2xl bg-[#FE2C55]/15 border border-[#FE2C55]/30 text-[#FE2C55] text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmitLive} className="space-y-6">
              {/* TAHAP 1: PLATFORM & PETUGAS */}
              {liveFormStep === 1 && (
                <div className="space-y-5">
                  {(isFieldVisible(penjualanLayout, 'date') || isFieldVisible(penjualanLayout, 'channel')) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Tanggal */}
                    {isFieldVisible(penjualanLayout, 'date') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Tanggal Live <span className="text-[#FE2C55]">*</span>
                      </label>
                      <input
                        type="date"
                        value={date}
                        onChange={e => setDate(e.target.value)}
                        disabled={!currentUser.isOwner && editingId !== null && date !== todayStr}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs text-white focus:outline-hidden focus:border-[#25F4EE] font-medium disabled:opacity-50"
                        required
                      />
                    </div>
                    )}

                    {/* Channel Live */}
                    {isFieldVisible(penjualanLayout, 'channel') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Platform Saluran Penjualan <span className="text-[#FE2C55]">*</span>
                      </label>
                      <ThemedSelect
                        value={liveChannel}
                        onChange={val => setLiveChannel(val as SalesChannel)}
                        title="Pilih Channel Penjualan"
                        color="magenta"
                        options={[
                          { value: 'tiktok', label: 'TikTok' },
                          { value: 'shopee', label: 'Shopee' },
                          { value: 'tokopedia', label: 'Tokopedia' },
                          { value: 'instagram', label: 'Instagram' },
                          { value: 'offline', label: 'Offline' },
                          { value: 'whatsapp', label: 'WhatsApp' },
                          { value: 'lainnya', label: 'Lainnya' },
                        ]}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs text-white font-medium"
                      />
                      {(() => {
                        const fee = StorageService.getFeeForChannel(currentUser.storeId, liveChannel);
                        return (
                          <div className="mt-1.5 px-3 py-1.5 rounded-xl bg-[#0b0c10] border border-white/10 flex items-center justify-between text-[11px]">
                            <span className="text-zinc-400">Skema Biaya Channel ({fee.channelName}):</span>
                            <span className="font-bold text-amber-400">
                              Admin {fee.adminPercentage}% {fee.serviceFeePerOrder > 0 ? `• Layanan ${formatRupiah(fee.serviceFeePerOrder)}/paket` : '• Layanan Rp 0'}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                    )}
                  </div>
                  )}

                  {/* Pemilihan Host Live (Bisa Multi Host) */}
                  {isFieldVisible(penjualanLayout, 'hosts') && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-zinc-300">
                        Pilih Host Live yang Bertugas <span className="text-[#FE2C55]">*</span>
                      </label>
                      <span className="text-[10px] text-zinc-400">
                        {selectedHostIds.length} Host Terpilih
                      </span>
                    </div>
                    {/* Grid Card Kecil Nama Pegawai: 2 ke samping, sisanya ke bawah */}
                    <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                      {hostEmployees.map(emp => {
                        const isSelected = selectedHostIds.includes(emp.id);
                        return (
                          <FuturisticEmployeeCard
                            key={emp.id}
                            id={`card-host-emp-${emp.id}`}
                            name={emp.name}
                            username={emp.username}
                            roleLabel={emp.roles?.includes('training') ? 'Training (Butuh Mentor)' : 'Host Live'}
                            isSelected={isSelected}
                            color="magenta"
                            variant="checkbox"
                            onClick={() => toggleHost(emp.id)}
                          />
                        );
                      })}
                    </div>
                  </div>
                  )}

                  {/* Pemilihan Admin Toko Pendamping */}
                  {isFieldVisible(penjualanLayout, 'admins') && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-zinc-300">
                        Pilih Admin Catat &amp; Packing (Opsional)
                      </label>
                      <span className="text-[10px] text-zinc-400">
                        {selectedAdminIds.length} Admin Terpilih
                      </span>
                    </div>
                    {/* Grid Card Kecil Nama Pegawai: 2 ke samping, sisanya ke bawah */}
                    <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                      {adminEmployees.map(emp => {
                        const isSelected = selectedAdminIds.includes(emp.id);
                        return (
                          <FuturisticEmployeeCard
                            key={emp.id}
                            id={`card-admin-live-emp-${emp.id}`}
                            name={emp.name}
                            username={emp.username}
                            roleLabel={emp.roles?.includes('training') ? 'Training (Butuh Mentor)' : 'Admin Toko'}
                            isSelected={isSelected}
                            color="cyan"
                            variant="checkbox"
                            onClick={() => toggleAdmin(emp.id)}
                          />
                        );
                      })}
                    </div>
                  </div>
                  )}

                  {/* Pengaturan Mentor untuk Pegawai Role Training yang Dipilih */}
                  {activeTrainingParticipants.length > 0 && (
                    <div className="p-4 rounded-2xl bg-orange-500/10 border border-orange-500/35 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <div>
                          <h4 className="text-xs font-black text-orange-300 flex items-center gap-1.5">
                            <span>🎓 Set Mentor untuk Role Training (Penerima Insentif Penjualan)</span>
                          </h4>
                          <p className="text-[11px] text-zinc-300 mt-0.5">
                            Insentif penjualan dari akun role Training pada sesi ini otomatis masuk ke gaji Mentor yang dipilih.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-3">
                        {activeTrainingParticipants.map(traineeEmp => {
                          const entry = trainingMentorsByHost[traineeEmp.id] || { mentorId: '', mentorName: '' };
                          const selectVal = entry.mentorId
                            ? entry.mentorId === currentUser.id
                              ? '__owner__'
                              : entry.mentorId
                            : entry.mentorName === currentUser.name
                              ? '__owner__'
                              : employees.find(
                                  em => em.id !== traineeEmp.id && em.name === entry.mentorName
                                )?.id || (entry.mentorName ? '__manual__' : '');

                          return (
                            <div
                              key={traineeEmp.id}
                              className="p-3 rounded-xl bg-[#0b0c10] border border-orange-500/25 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-black text-white">
                                  Pegawai Training: <span className="text-orange-300">{traineeEmp.name}</span>
                                </span>
                                {entry.mentorName ? (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                    ✓ Mentor: {entry.mentorName}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                    Belum pilih mentor
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <select
                                  value={selectVal}
                                  onChange={e => {
                                    const v = e.target.value;
                                    if (v === '__owner__') {
                                      setTrainingMentorsByHost(prev => ({
                                        ...prev,
                                        [traineeEmp.id]: {
                                          mentorId: currentUser.id,
                                          mentorName: currentUser.name,
                                        },
                                      }));
                                    } else if (v === '__manual__' || v === '') {
                                      setTrainingMentorsByHost(prev => ({
                                        ...prev,
                                        [traineeEmp.id]: {
                                          mentorId: '',
                                          mentorName: '',
                                        },
                                      }));
                                    } else {
                                      const foundMentor = employees.find(em => em.id === v);
                                      setTrainingMentorsByHost(prev => ({
                                        ...prev,
                                        [traineeEmp.id]: {
                                          mentorId: v,
                                          mentorName: foundMentor?.name || '',
                                        },
                                      }));
                                    }
                                  }}
                                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/15 text-white focus:outline-hidden focus:border-orange-400"
                                >
                                  <option value="">-- Pilih Mentor / Trainer --</option>
                                  <option value="__owner__">{currentUser.name} (Owner / Akun Aktif)</option>
                                  {employees
                                    .filter(em => em.id !== traineeEmp.id && em.name !== currentUser.name)
                                    .map(em => (
                                      <option key={em.id} value={em.id}>
                                        {em.name} ({em.roles.map(r => roleLabels[r] || r).join(', ')})
                                      </option>
                                    ))}
                                  <option value="__manual__">Ketik Nama Mentor Manual...</option>
                                </select>

                                <input
                                  type="text"
                                  value={entry.mentorName}
                                  onChange={e => {
                                    const val = e.target.value;
                                    const matchedEmp = employees.find(
                                      em => em.id !== traineeEmp.id && em.name.trim().toLowerCase() === val.trim().toLowerCase()
                                    );
                                    setTrainingMentorsByHost(prev => ({
                                      ...prev,
                                      [traineeEmp.id]: {
                                        mentorId: matchedEmp?.id || '',
                                        mentorName: val,
                                      },
                                    }));
                                  }}
                                  placeholder="Nama mentor penanggung jawab penjualan"
                                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/15 text-white placeholder-zinc-500 focus:outline-hidden focus:border-orange-400"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Opsi Jual Satuan atau Bundling (Penentu Perhitungan Insentif) */}
                  {isFieldVisible(penjualanLayout, 'saleFormat') && (
                  <div className="space-y-3 p-4 rounded-2xl bg-[#0b0c10] border border-white/10">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <label className="block text-xs font-black text-white flex items-center gap-1.5">
                        <Layers className="w-4 h-4 text-[#25F4EE]" />
                        <span>Format Penjualan Live (Opsi Satuan / Bundling)</span>
                        <span className="text-[#FE2C55]">*</span>
                      </label>
                      <span className="text-[10px] text-zinc-400 font-medium">
                        Insentif Host Live dihitung otomatis berdasarkan opsi yang dipilih
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {/* Opsi Bundling */}
                      <button
                        type="button"
                        onClick={() => setSaleFormat('bundling')}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                          saleFormat === 'bundling'
                            ? 'bg-amber-500/15 border-amber-400 text-white shadow-lg shadow-amber-500/10 ring-1 ring-amber-400'
                            : 'bg-[#161823] border-white/10 text-zinc-400 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                            📦 Jual Bundling (Paket)
                          </span>
                          {saleFormat === 'bundling' && <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />}
                        </div>
                        <p className="text-[10px] text-zinc-400 leading-relaxed">
                          Sesi live menjual paket bundling. Insentif host dihitung per paket dan tarif berjenjang bundling.
                        </p>
                      </button>

                      {/* Opsi Satuan */}
                      <button
                        type="button"
                        onClick={() => setSaleFormat('satuan')}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                          saleFormat === 'satuan'
                            ? 'bg-[#25F4EE]/15 border-[#25F4EE] text-white shadow-lg shadow-[#25F4EE]/10 ring-1 ring-[#25F4EE]'
                            : 'bg-[#161823] border-white/10 text-zinc-400 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-black text-[#25F4EE] flex items-center gap-1.5">
                            🏷️ Jual Satuan (Pcs)
                          </span>
                          {saleFormat === 'satuan' && <CheckCircle2 className="w-4 h-4 text-[#25F4EE] shrink-0" />}
                        </div>
                        <p className="text-[10px] text-zinc-400 leading-relaxed">
                          Sesi live menjual produk eceran/satuan. Insentif host dihitung per pcs dan tarif berjenjang satuan.
                        </p>
                      </button>

                      {/* Opsi Campuran */}
                      <button
                        type="button"
                        onClick={() => {
                          setSaleFormat('campuran');
                          if (satuanPcs === 0 && bundlingPcs === 0 && pcsSold > 0) {
                            const [sP, bP] = scaleCampuranBreakdown(0, 0, pcsSold);
                            setSatuanPcs(sP);
                            setBundlingPcs(bP);
                          }
                          if (satuanPackages === 0 && bundlingPackages === 0 && packagesSold > 0) {
                            const [sPk, bPk] = scaleCampuranBreakdown(0, 0, packagesSold);
                            setSatuanPackages(sPk);
                            setBundlingPackages(bPk);
                          }
                        }}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                          saleFormat === 'campuran'
                            ? 'bg-purple-500/15 border-purple-400 text-white shadow-lg shadow-purple-500/10 ring-1 ring-purple-400'
                            : 'bg-[#161823] border-white/10 text-zinc-400 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-black text-purple-300 flex items-center gap-1.5">
                            🔀 Campuran Satuan &amp; Bundling
                          </span>
                          {saleFormat === 'campuran' && <CheckCircle2 className="w-4 h-4 text-purple-400 shrink-0" />}
                        </div>
                        <p className="text-[10px] text-zinc-400 leading-relaxed">
                          Sesi live menjual kombinasi produk satuan dan paket bundling sekaligus.
                        </p>
                      </button>
                    </div>

                    {/* Rincian Porsi jika Campuran */}
                    {saleFormat === 'campuran' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/10">
                        <div className="p-3.5 rounded-2xl bg-black/40 border border-[#25F4EE]/20 space-y-2">
                          <span className="text-xs font-bold text-[#25F4EE]">🏷️ Porsi Jual Satuan</span>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[10px] text-zinc-400 block mb-1">Pcs Satuan</label>
                              <CommaNumberInput
                                value={satuanPcs}
                                onChange={(val) => {
                                  setSatuanPcs(val);
                                  setPcsSold(val + bundlingPcs);
                                }}
                                className="w-full px-3 py-1.5 rounded-xl bg-[#0b0c10] border border-white/10 text-xs text-white"
                                placeholder="0"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-zinc-400 block mb-1">Paket/Order Satuan</label>
                              <CommaNumberInput
                                value={satuanPackages}
                                onChange={(val) => {
                                  setSatuanPackages(val);
                                  setPackagesSold(val + bundlingPackages);
                                }}
                                className="w-full px-3 py-1.5 rounded-xl bg-[#0b0c10] border border-white/10 text-xs text-white"
                                placeholder="0"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-black/40 border border-amber-500/20 space-y-2">
                          <span className="text-xs font-bold text-amber-300">📦 Porsi Jual Bundling</span>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[10px] text-zinc-400 block mb-1">Pcs Bundling</label>
                              <CommaNumberInput
                                value={bundlingPcs}
                                onChange={(val) => {
                                  setBundlingPcs(val);
                                  setPcsSold(satuanPcs + val);
                                }}
                                className="w-full px-3 py-1.5 rounded-xl bg-[#0b0c10] border border-white/10 text-xs text-white"
                                placeholder="0"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-zinc-400 block mb-1">Paket Bundling</label>
                              <CommaNumberInput
                                value={bundlingPackages}
                                onChange={(val) => {
                                  setBundlingPackages(val);
                                  setPackagesSold(satuanPackages + val);
                                }}
                                className="w-full px-3 py-1.5 rounded-xl bg-[#0b0c10] border border-white/10 text-xs text-white"
                                placeholder="0"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  )}
                </div>
              )}

              {/* TAHAP 2: HASIL SESI PENJUALAN & BIAYA */}
              {liveFormStep === 2 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {/* Omzet */}
                    {isFieldVisible(penjualanLayout, 'omzet') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Total Omzet Live (Rp) <span className="text-[#FE2C55]">*</span>
                      </label>
                      <CommaNumberInput
                        value={omzet}
                        onChange={setOmzet}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs font-black text-[#25F4EE] focus:outline-hidden focus:border-[#25F4EE]"
                        placeholder="0"
                      />
                    </div>
                    )}

                    {/* Pcs Terjual */}
                    {isFieldVisible(penjualanLayout, 'pcsSold') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Jumlah Pcs Terjual <span className="text-[#FE2C55]">*</span>
                      </label>
                      <CommaNumberInput
                        value={pcsSold}
                        onChange={(val) => {
                          setPcsSold(val);
                          if (saleFormat === 'campuran' && satuanPcs + bundlingPcs !== val) {
                            const [nextSatuan, nextBundling] = scaleCampuranBreakdown(satuanPcs, bundlingPcs, val);
                            setSatuanPcs(nextSatuan);
                            setBundlingPcs(nextBundling);
                          }
                        }}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs font-bold text-white focus:outline-hidden focus:border-[#25F4EE]"
                        placeholder="0"
                      />
                    </div>
                    )}

                    {/* Paket Terjual */}
                    {isFieldVisible(penjualanLayout, 'packagesSold') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Jumlah Paket Terjual <span className="text-[#FE2C55]">*</span>
                      </label>
                      <CommaNumberInput
                        value={packagesSold}
                        onChange={(val) => {
                          setPackagesSold(val);
                          if (saleFormat === 'campuran' && satuanPackages + bundlingPackages !== val) {
                            const [nextSatuan, nextBundling] = scaleCampuranBreakdown(satuanPackages, bundlingPackages, val);
                            setSatuanPackages(nextSatuan);
                            setBundlingPackages(nextBundling);
                          }
                        }}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs font-bold text-white focus:outline-hidden focus:border-[#25F4EE]"
                        placeholder="0"
                      />
                    </div>
                    )}

                    {/* Durasi Jam Live */}
                    {isFieldVisible(penjualanLayout, 'hoursWorked') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Durasi Live (Jam)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        value={hoursWorked}
                        onChange={e => setHoursWorked(parseFloat(e.target.value) || 0)}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs font-bold text-white focus:outline-hidden focus:border-[#25F4EE]"
                      />
                    </div>
                    )}

                    {/* Saldo Iklan Terpakai */}
                    {isFieldVisible(penjualanLayout, 'adsUsed') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Biaya Iklan Live (Rp)
                      </label>
                      <CommaNumberInput
                        value={adsUsed}
                        onChange={setAdsUsed}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs font-bold text-white focus:outline-hidden focus:border-[#25F4EE]"
                        placeholder="0"
                      />
                      <div className="text-[10px] text-zinc-500 mt-1">
                        Sisa saldo ads: {formatRupiah(adsCoinInfo.remainingAds)}
                      </div>
                    </div>
                    )}

                    {/* Saldo Koin Terpakai */}
                    {isFieldVisible(penjualanLayout, 'coinUsed') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Biaya Koin Live (Rp)
                      </label>
                      <CommaNumberInput
                        value={coinUsed}
                        onChange={setCoinUsed}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs font-bold text-white focus:outline-hidden focus:border-[#25F4EE]"
                        placeholder="0"
                      />
                      <div className="text-[10px] text-zinc-500 mt-1">
                        Sisa saldo koin: {formatRupiah(adsCoinInfo.remainingCoin)}
                      </div>
                    </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAHAP 3: VARIAN UKURAN & SINKRONISASI INSENTIF */}
              {liveFormStep === 3 && (
                <div className="space-y-4">
                  {/* Varian Ukuran & Breakdown Size Terjual Live */}
                  {isFieldVisible(penjualanLayout, 'sizeBreakdown') && (
                  <div className="p-4 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-2">
                          <span className="text-[#25F4EE]">🏷️</span>
                          <span>Rincian Ukuran / Size Terjual (S, M, L, XL, dll.)</span>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          Pilih varian ukuran yang laku terjual pada sesi Live ini &amp; alokasikan jumlah pcs per size
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={distributeSizesEvenly}
                          className="text-[11px] font-bold text-[#25F4EE] hover:underline bg-[#25F4EE]/10 px-2.5 py-1 rounded-lg border border-[#25F4EE]/30 cursor-pointer"
                        >
                          ⚡ Bagi Rata Sesuai {pcsSold} Pcs
                        </button>
                      </div>
                    </div>

                    {/* Size Tag Buttons */}
                    <div className="flex flex-wrap items-center gap-2">
                      {['S', 'M', 'L', 'XL', 'XXL', 'All Size'].map(sz => {
                        const isChecked = selectedSizes.includes(sz);
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => toggleSize(sz)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer border ${
                              isChecked
                                ? 'bg-[#25F4EE] text-zinc-950 border-[#25F4EE] shadow-sm'
                                : 'bg-white/5 hover:bg-white/10 text-zinc-400 border-white/10'
                            }`}
                          >
                            {isChecked ? `✓ Size ${sz}` : `+ ${sz}`}
                          </button>
                        );
                      })}
                    </div>

                    {/* Numeric breakdown per size */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                      {selectedSizes.map(sz => (
                        <div key={sz} className="p-2.5 rounded-xl bg-[#161823] border border-white/5 space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-[#25F4EE]">Size {sz}</span>
                            <span className="text-zinc-400">pcs</span>
                          </div>
                          <input
                            type="number"
                            min="0"
                            value={sizeBreakdown[sz] ?? 0}
                            onChange={e => setSizeBreakdown({
                              ...sizeBreakdown,
                              [sz]: Math.max(0, parseInt(e.target.value) || 0)
                            })}
                            className="w-full px-2.5 py-1.5 text-xs font-black text-white bg-[#0b0c10] border border-white/10 rounded-lg focus:border-[#25F4EE]"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Total allocation indicator */}
                    <div className="flex items-center justify-between text-[11px] px-1 text-zinc-400">
                      <span>
                        Total size teralokasi:{' '}
                        <strong className="text-white">
                          {Object.values(sizeBreakdown).reduce((a: number, b: number) => a + (b || 0), 0)} pcs
                        </strong>
                      </span>
                      <span>
                        Target total pcs live:{' '}
                        <strong className="text-[#25F4EE]">{pcsSold} pcs</strong>
                      </span>
                    </div>
                  </div>
                  )}

                  {/* Catatan Sesi */}
                  {isFieldVisible(penjualanLayout, 'notes') && (
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                      Catatan Sesi Live (Opsional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      placeholder="Misal: Tema Flash Sale Baju Rajut, Launching Koleksi Baru, dll."
                      className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-hidden focus:border-[#25F4EE]"
                    />
                  </div>
                  )}

                  <CustomLayoutFieldsInputs
                    layout={penjualanLayout}
                    values={customFields}
                    onChange={setCustomFields}
                    theme="dark"
                  />

                  {/* Live Preview Estimasi Insentif Host Sinkron dengan Setting Pegawai */}
                  {liveIncentivePreview.length > 0 && (
                    <div className="p-4 rounded-2xl bg-[#0b0c10] border border-[#25F4EE]/30 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-[#25F4EE]" />
                          <span className="text-xs font-black text-white">
                            Sinkronisasi Insentif Host Live
                          </span>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#25F4EE]/10 text-[#25F4EE] border border-[#25F4EE]/30">
                          {saleFormat === 'satuan' ? '🏷️ Format Satuan' : saleFormat === 'bundling' ? '📦 Format Bundling' : '🔀 Format Campuran'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {liveIncentivePreview.map(({ emp, res, hostCfg, trainerInfo }) => {
                          const hasSeparate = Boolean(hostCfg?.hasSeparateBundlingSatuan);
                          const activeRate = saleFormat === 'satuan' 
                            ? (hasSeparate ? (hostCfg?.satuanRate || hostCfg?.rate || 0) : (hostCfg?.rate || 0))
                            : (hasSeparate ? (hostCfg?.bundlingRate || hostCfg?.rate || 0) : (hostCfg?.rate || 0));
                          const satuanUnit = (hostCfg?.satuanIncentiveType || hostCfg?.type) === 'per_package_sold' ? 'paket' : 'pcs';
                          const bundlingUnit = (hostCfg?.bundlingIncentiveType || hostCfg?.type) === 'per_pcs_sold' ? 'pcs' : 'paket';

                          return (
                            <div key={emp.id} className="p-3.5 rounded-xl bg-[#161823] border border-white/10 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-[#25F4EE]">{emp.name}</span>
                                <span className="text-xs font-black text-emerald-400">
                                  + {formatRupiah(res.totalIncentive)}
                                </span>
                              </div>

                              {trainerInfo.isExternal ? (
                                <div className="px-2.5 py-1.5 rounded-lg bg-orange-500/15 border border-orange-500/30 text-[10.5px] font-bold text-orange-300">
                                  🎓 Role Training • Insentif masuk ke Mentor: {trainerInfo.trainerName}
                                </div>
                              ) : emp.roles?.includes('training') ? (
                                <div className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[10.5px] font-bold text-amber-300">
                                  ⚠️ Role Training • Mentor belum dipilih di Tahap 1
                                </div>
                              ) : null}

                              <div className="text-[11px] text-zinc-300 space-y-1">
                                <div className="flex items-center justify-between text-zinc-400 text-[10px]">
                                  <span>
                                    {emp.roles?.includes('training') && trainerInfo.isExternal
                                      ? `Tarif Mentor (${trainerInfo.trainerName}):`
                                      : 'Tarif Profil Pegawai:'}
                                  </span>
                                  <span className="text-white font-bold">
                                    {saleFormat === 'satuan'
                                      ? `Satuan: Rp ${activeRate.toLocaleString('id-ID')} / ${satuanUnit}`
                                      : saleFormat === 'bundling'
                                      ? `Bundling: Rp ${activeRate.toLocaleString('id-ID')} / ${bundlingUnit}`
                                      : `Satuan @ Rp ${(hostCfg?.satuanRate || hostCfg?.rate || 0).toLocaleString('id-ID')} • Bundling @ Rp ${(hostCfg?.bundlingRate || hostCfg?.rate || 0).toLocaleString('id-ID')}`}
                                  </span>
                                </div>
                                <div className="text-[10px] text-zinc-400">
                                  {res.desc}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="text-[10px] text-zinc-400 flex items-center gap-1.5 pt-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#25F4EE] shrink-0" />
                        <span>
                          Tarif di atas disinkronkan secara otomatis dari <b>Menu Pendaftaran Pegawai &amp; Akses</b>. Gaji dan rekap laporan akan menghitung nilai yang sama persis.
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Standardized Bottom Stepper Navigation Buttons */}
              <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                {liveFormStep > 1 ? (
                  <button
                    type="button"
                    onClick={handlePrevLiveStep}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 text-xs font-bold transition cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Tahap Sebelumnya</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="px-3 py-1.5 rounded-xl bg-[#FE2C55]/15 hover:bg-[#FE2C55]/25 border border-[#FE2C55]/30 text-[#FE2C55] transition cursor-pointer flex items-center gap-1.5 text-xs font-bold"
                  >
                    <ArrowLeft className="w-4 h-4 text-[#FE2C55] stroke-[2.5]" />
                    <span>Batal</span>
                  </button>
                )}

                {liveFormStep < 3 ? (
                  <button
                    type="button"
                    onClick={handleNextLiveStep}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-[#25F4EE] text-black text-xs font-black shadow-lg shadow-[#25F4EE]/20 hover:bg-[#25F4EE]/90 transition cursor-pointer"
                  >
                    <span>Selanjutnya</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-[#FE2C55] text-white text-xs font-black shadow-lg shadow-[#FE2C55]/30 hover:bg-[#FE2C55]/90 active:scale-95 transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingId ? 'Simpan Perubahan Live' : 'Simpan Penjualan Live'}</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= TAB 3: INPUT PENJUALAN NON-LIVE (WIZARD STEPPER) ================= */}
      {viewMode === 'input_non_live' && (
        <div className="space-y-4 max-w-4xl mx-auto">
          <div className="bg-[#161823] p-5 sm:p-7 rounded-3xl border border-white/10 shadow-2xl space-y-6">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-300 hover:text-white text-xs font-bold transition cursor-pointer shrink-0"
                  title="Kembali ke Riwayat Penjualan"
                >
                  <ArrowLeft className="w-4 h-4 text-emerald-400" />
                  <span>{editingId ? 'Kembali ke Riwayat' : 'Kembali'}</span>
                </button>
                <h3 className="text-sm font-black text-white truncate">
                  {editingId ? 'Edit Penjualan Non-Live • ' : ''}
                  {nonLiveFormStep === 1 && 'Saluran Penjualan & Petugas Kasir'}
                  {nonLiveFormStep === 2 && 'Hasil Transaksi, Ukuran & Catatan'}
                </h3>
              </div>
              <EditLayoutButton
                isOwner={currentUser.isOwner}
                onClick={() => setIsLayoutEditorOpen(true)}
                theme="dark"
              />
            </div>

            {errorMessage && (
              <div className="p-3.5 rounded-2xl bg-[#FE2C55]/15 border border-[#FE2C55]/30 text-[#FE2C55] text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmitNonLive} className="space-y-6">
              {/* TAHAP 1: CHANNEL & PETUGAS */}
              {nonLiveFormStep === 1 && (
                <div className="space-y-5">
                  {(isFieldVisible(penjualanLayout, 'date') ||
                    isFieldVisible(penjualanLayout, 'channel') ||
                    isFieldVisible(penjualanLayout, 'category') ||
                    isFieldVisible(penjualanLayout, 'paymentMethod')) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Tanggal */}
                    {isFieldVisible(penjualanLayout, 'date') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Tanggal Transaksi <span className="text-[#FE2C55]">*</span>
                      </label>
                      <input
                        type="date"
                        value={date}
                        onChange={e => setDate(e.target.value)}
                        disabled={!currentUser.isOwner && editingId !== null && date !== todayStr}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs text-white focus:outline-hidden focus:border-emerald-400 font-medium disabled:opacity-50"
                        required
                      />
                    </div>
                    )}

                    {/* Channel Non-Live */}
                    {isFieldVisible(penjualanLayout, 'channel') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Channel Penjualan <span className="text-[#FE2C55]">*</span>
                      </label>
                      <ThemedSelect
                        value={nonLiveChannel}
                        onChange={val => setNonLiveChannel(val as SalesChannel)}
                        title="Pilih Channel Penjualan"
                        color="emerald"
                        options={[
                          { value: 'shopee', label: 'Shopee' },
                          { value: 'tiktok', label: 'TikTok' },
                          { value: 'tokopedia', label: 'Tokopedia' },
                          { value: 'offline', label: 'Offline' },
                          { value: 'whatsapp', label: 'WhatsApp' },
                          { value: 'instagram', label: 'Instagram' },
                          { value: 'website', label: 'Website' },
                          { value: 'lainnya', label: 'Lainnya' },
                        ]}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs text-white font-medium"
                      />
                      {(() => {
                        const fee = StorageService.getFeeForChannel(currentUser.storeId, nonLiveChannel);
                        return (
                          <div className="mt-1.5 px-3 py-1.5 rounded-xl bg-[#0b0c10] border border-white/10 flex items-center justify-between text-[11px]">
                            <span className="text-zinc-400">Skema Biaya Channel ({fee.channelName}):</span>
                            <span className="font-bold text-amber-400">
                              Admin {fee.adminPercentage}% {fee.serviceFeePerOrder > 0 ? `• Layanan ${formatRupiah(fee.serviceFeePerOrder)}/paket` : '• Layanan Rp 0'}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                    )}

                    {/* Kategori Fashion */}
                    {isFieldVisible(penjualanLayout, 'category') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Kategori Produk Fashion
                      </label>
                      <ThemedSelect
                        value={category}
                        onChange={val => setCategory(val as FashionCategory)}
                        title="Pilih Kategori Produk Fashion"
                        color="cyan"
                        options={Object.entries(fashionCategoryLabels).map(([key, val]) => ({
                          value: key,
                          label: val,
                        }))}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs text-white font-medium"
                      />
                    </div>
                    )}

                    {/* Metode Pembayaran */}
                    {isFieldVisible(penjualanLayout, 'paymentMethod') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Metode Pembayaran
                      </label>
                      <ThemedSelect
                        value={paymentMethod}
                        onChange={val => setPaymentMethod(val as PaymentMethod)}
                        title="Pilih Metode Pembayaran"
                        color="emerald"
                        options={[
                          { value: 'transfer', label: 'Transfer Bank' },
                          { value: 'qris', label: 'QRIS / E-Wallet' },
                          { value: 'cash', label: 'Tunai / Cash Toko' },
                          { value: 'cod', label: 'COD (Bayar di Tempat)' },
                          { value: 'marketplace_balance', label: 'Saldo Rekening Marketplace' },
                          { value: 'lainnya', label: 'Lainnya' },
                        ]}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs text-white font-medium"
                      />
                    </div>
                    )}
                  </div>
                  )}

                  {/* Admin / Kasir yang Memproses */}
                  {isFieldVisible(penjualanLayout, 'admins') && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-zinc-300">
                        Pilih Admin Toko / Kasir yang Memproses
                      </label>
                      <span className="text-[10px] text-zinc-400">
                        {selectedCashierAdminIds.length} Petugas Terpilih
                      </span>
                    </div>
                    {/* Grid Card Kecil Nama Pegawai: 2 ke samping, sisanya ke bawah */}
                    <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                      {adminEmployees.map(emp => {
                        const isSelected = selectedCashierAdminIds.includes(emp.id);
                        return (
                          <FuturisticEmployeeCard
                            key={emp.id}
                            id={`card-cashier-admin-emp-${emp.id}`}
                            name={emp.name}
                            username={emp.username}
                            roleLabel={emp.roles?.includes('training') ? 'Training (Butuh Mentor)' : 'Admin / Kasir'}
                            isSelected={isSelected}
                            color="emerald"
                            variant="checkbox"
                            onClick={() => toggleCashierAdmin(emp.id)}
                          />
                        );
                      })}
                    </div>
                  </div>
                  )}

                  {activeTrainingParticipants.length > 0 && (
                    <div className="p-4 rounded-2xl bg-orange-500/10 border border-orange-500/35 space-y-3">
                      <div>
                        <h4 className="text-xs font-black text-orange-300">
                          🎓 Set Mentor untuk Role Training (Penerima Insentif Penjualan)
                        </h4>
                        <p className="text-[11px] text-zinc-300 mt-0.5">
                          Insentif penjualan dari akun role Training pada transaksi ini otomatis masuk ke gaji Mentor yang dipilih.
                        </p>
                      </div>
                      <div className="space-y-3">
                        {activeTrainingParticipants.map(traineeEmp => {
                          const entry = trainingMentorsByHost[traineeEmp.id] || { mentorId: '', mentorName: '' };
                          const selectVal = entry.mentorId
                            ? entry.mentorId === currentUser.id
                              ? '__owner__'
                              : entry.mentorId
                            : entry.mentorName === currentUser.name
                              ? '__owner__'
                              : employees.find(
                                  em => em.id !== traineeEmp.id && em.name === entry.mentorName
                                )?.id || (entry.mentorName ? '__manual__' : '');

                          return (
                            <div
                              key={traineeEmp.id}
                              className="p-3 rounded-xl bg-[#0b0c10] border border-orange-500/25 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-black text-white">
                                  Pegawai Training: <span className="text-orange-300">{traineeEmp.name}</span>
                                </span>
                                {entry.mentorName && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                    ✓ Mentor: {entry.mentorName}
                                  </span>
                                )}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <select
                                  value={selectVal}
                                  onChange={e => {
                                    const v = e.target.value;
                                    if (v === '__owner__') {
                                      setTrainingMentorsByHost(prev => ({
                                        ...prev,
                                        [traineeEmp.id]: {
                                          mentorId: currentUser.id,
                                          mentorName: currentUser.name,
                                        },
                                      }));
                                    } else if (v === '__manual__' || v === '') {
                                      setTrainingMentorsByHost(prev => ({
                                        ...prev,
                                        [traineeEmp.id]: {
                                          mentorId: '',
                                          mentorName: '',
                                        },
                                      }));
                                    } else {
                                      const foundMentor = employees.find(em => em.id === v);
                                      setTrainingMentorsByHost(prev => ({
                                        ...prev,
                                        [traineeEmp.id]: {
                                          mentorId: v,
                                          mentorName: foundMentor?.name || '',
                                        },
                                      }));
                                    }
                                  }}
                                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/15 text-white focus:outline-hidden focus:border-orange-400"
                                >
                                  <option value="">-- Pilih Mentor / Trainer --</option>
                                  <option value="__owner__">{currentUser.name} (Owner / Akun Aktif)</option>
                                  {employees
                                    .filter(em => em.id !== traineeEmp.id && em.name !== currentUser.name)
                                    .map(em => (
                                      <option key={em.id} value={em.id}>
                                        {em.name} ({em.roles.map(r => roleLabels[r] || r).join(', ')})
                                      </option>
                                    ))}
                                  <option value="__manual__">Ketik Nama Mentor Manual...</option>
                                </select>
                                <input
                                  type="text"
                                  value={entry.mentorName}
                                  onChange={e => {
                                    const val = e.target.value;
                                    const matchedEmp = employees.find(
                                      em => em.id !== traineeEmp.id && em.name.trim().toLowerCase() === val.trim().toLowerCase()
                                    );
                                    setTrainingMentorsByHost(prev => ({
                                      ...prev,
                                      [traineeEmp.id]: {
                                        mentorId: matchedEmp?.id || '',
                                        mentorName: val,
                                      },
                                    }));
                                  }}
                                  placeholder="Nama mentor penanggung jawab penjualan"
                                  className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/15 text-white placeholder-zinc-500 focus:outline-hidden focus:border-orange-400"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAHAP 2: METRICS & UKURAN */}
              {nonLiveFormStep === 2 && (
                <div className="space-y-5">
                  {/* Metrics Form Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {/* Omzet */}
                    {isFieldVisible(penjualanLayout, 'omzet') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Total Omzet Penjualan (Rp) <span className="text-[#FE2C55]">*</span>
                      </label>
                      <CommaNumberInput
                        value={omzet}
                        onChange={setOmzet}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs font-black text-emerald-400 focus:outline-hidden focus:border-emerald-400"
                        placeholder="0"
                      />
                    </div>
                    )}

                    {/* Pcs Terjual */}
                    {isFieldVisible(penjualanLayout, 'pcsSold') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Jumlah Pcs Terjual <span className="text-[#FE2C55]">*</span>
                      </label>
                      <CommaNumberInput
                        value={pcsSold}
                        onChange={setPcsSold}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs font-bold text-white focus:outline-hidden focus:border-emerald-400"
                        placeholder="0"
                      />
                    </div>
                    )}

                    {/* Paket / Resi */}
                    {isFieldVisible(penjualanLayout, 'packagesSold') && (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Jumlah Paket / Transaksi <span className="text-[#FE2C55]">*</span>
                      </label>
                      <CommaNumberInput
                        value={packagesSold}
                        onChange={setPackagesSold}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs font-bold text-white focus:outline-hidden focus:border-emerald-400"
                        placeholder="0"
                      />
                    </div>
                    )}

                    {/* Biaya Iklan Marketplace Reguler */}
                    {isFieldVisible(penjualanLayout, 'adsUsed') && (
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                        Biaya Iklan / Ads Marketplace (Opsional, jika ada)
                      </label>
                      <CommaNumberInput
                        value={nonLiveAdsUsed}
                        onChange={setNonLiveAdsUsed}
                        className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs font-bold text-white focus:outline-hidden focus:border-emerald-400"
                        placeholder="0"
                      />
                    </div>
                    )}
                  </div>

                  {/* Varian Ukuran & Breakdown Size Terjual Non-Live */}
                  {isFieldVisible(penjualanLayout, 'sizeBreakdown') && (
                  <div className="p-4 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-2">
                          <span className="text-emerald-400">🏷️</span>
                          <span>Rincian Ukuran / Size Terjual (S, M, L, XL, dll.)</span>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          Pilih ukuran produk pesanan non-live / marketplace &amp; masukkan rincian pcs per size
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={distributeSizesEvenly}
                          className="text-[11px] font-bold text-emerald-400 hover:underline bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/30 cursor-pointer"
                        >
                          ⚡ Bagi Rata Sesuai {pcsSold} Pcs
                        </button>
                      </div>
                    </div>

                    {/* Size Tag Buttons */}
                    <div className="flex flex-wrap items-center gap-2">
                      {['S', 'M', 'L', 'XL', 'XXL', 'All Size'].map(sz => {
                        const isChecked = selectedSizes.includes(sz);
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => toggleSize(sz)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer border ${
                              isChecked
                                ? 'bg-emerald-400 text-zinc-950 border-emerald-400 shadow-sm'
                                : 'bg-white/5 hover:bg-white/10 text-zinc-400 border-white/10'
                            }`}
                          >
                            {isChecked ? `✓ Size ${sz}` : `+ ${sz}`}
                          </button>
                        );
                      })}
                    </div>

                    {/* Numeric breakdown per size */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                      {selectedSizes.map(sz => (
                        <div key={sz} className="p-2.5 rounded-xl bg-[#161823] border border-white/5 space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-emerald-400">Size {sz}</span>
                            <span className="text-zinc-400">pcs</span>
                          </div>
                          <input
                            type="number"
                            min="0"
                            value={sizeBreakdown[sz] ?? 0}
                            onChange={e => setSizeBreakdown({
                              ...sizeBreakdown,
                              [sz]: Math.max(0, parseInt(e.target.value) || 0)
                            })}
                            className="w-full px-2.5 py-1.5 text-xs font-black text-white bg-[#0b0c10] border border-white/10 rounded-lg focus:border-emerald-400"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Total allocation indicator */}
                    <div className="flex items-center justify-between text-[11px] px-1 text-zinc-400">
                      <span>
                        Total size teralokasi:{' '}
                        <strong className="text-white">
                          {Object.values(sizeBreakdown).reduce((a: number, b: number) => a + (b || 0), 0)} pcs
                        </strong>
                      </span>
                      <span>
                        Target total pcs terjual:{' '}
                        <strong className="text-emerald-400">{pcsSold} pcs</strong>
                      </span>
                    </div>
                  </div>
                  )}

                  {/* Catatan / No Invoice */}
                  {isFieldVisible(penjualanLayout, 'notes') && (
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                      Catatan / Nomor Invoice / Nama Pelanggan (Opsional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      placeholder="Misal: Pesanan Grosir Butik Bandung, No. Resi #INV-9821, dll."
                      className="w-full px-4 py-2.5 rounded-2xl bg-[#0b0c10] border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-hidden focus:border-emerald-400"
                    />
                  </div>
                  )}

                  <CustomLayoutFieldsInputs
                    layout={penjualanLayout}
                    values={customFields}
                    onChange={setCustomFields}
                    theme="dark"
                  />
                </div>
              )}

              {/* Standardized Bottom Stepper Navigation Buttons */}
              <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                {nonLiveFormStep > 1 ? (
                  <button
                    type="button"
                    onClick={handlePrevNonLiveStep}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 text-xs font-bold transition cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Tahap Sebelumnya</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="px-3 py-1.5 rounded-xl bg-[#FE2C55]/15 hover:bg-[#FE2C55]/25 border border-[#FE2C55]/30 text-[#FE2C55] transition cursor-pointer flex items-center gap-1.5 text-xs font-bold"
                  >
                    <ArrowLeft className="w-4 h-4 text-[#FE2C55] stroke-[2.5]" />
                    <span>Batal</span>
                  </button>
                )}

                {nonLiveFormStep < 2 ? (
                  <button
                    type="button"
                    onClick={handleNextNonLiveStep}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-[#25F4EE] text-black text-xs font-black shadow-lg shadow-[#25F4EE]/20 hover:bg-[#25F4EE]/90 transition cursor-pointer"
                  >
                    <span>Selanjutnya</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-[#FE2C55] text-white text-xs font-black shadow-lg shadow-[#FE2C55]/30 hover:bg-[#FE2C55]/90 active:scale-95 transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingId ? 'Simpan Perubahan Non-Live' : 'Simpan Penjualan Non-Live'}</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= DETAIL MODAL ================= */}
      {viewingDetailSale && (
        <div
          onClick={() => setViewingDetailSale(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-fadeIn"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-[#161823] border border-white/15 rounded-3xl w-full max-w-lg max-h-[90vh] shadow-2xl overflow-hidden flex flex-col"
          >
            {/* Header Modal Sticky */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between bg-[#1b1e2b] shrink-0">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setViewingDetailSale(null)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-zinc-200 text-xs font-bold transition cursor-pointer active:scale-95 shrink-0"
                  title="Kembali ke Riwayat Penjualan"
                >
                  <ArrowLeft className="w-4 h-4 text-[#25F4EE]" />
                  <span>Kembali</span>
                </button>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-white truncate">Detail Transaksi Penjualan</h3>
                  <p className="text-[11px] sm:text-xs text-zinc-400">{formatDateIndo(viewingDetailSale.date)}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const s = viewingDetailSale;
                    setViewingDetailSale(null);
                    handleDelete(s);
                  }}
                  className="p-2 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-rose-500/20 transition cursor-pointer"
                  title="Hapus Transaksi Penjualan Ini"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewingDetailSale(null)}
                  className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                  title="Tutup Modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body Modal Scrollable */}
            <div className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto flex-1">
              {/* Data Omzet Hari Itu + Rincian Biaya Admin Channel */}
              {(() => {
                const feeInfo = StorageService.getFeeForChannel(currentUser.storeId, viewingDetailSale.salesChannel || viewingDetailSale.channelName);
                const adminCut = Math.round(((feeInfo.adminPercentage || 0) / 100) * (viewingDetailSale.omzet || 0));
                const serviceCut = (viewingDetailSale.packagesSold || 0) * (feeInfo.serviceFeePerOrder || 0);
                const totalCut = adminCut + serviceCut;
                const netOmzet = (viewingDetailSale.omzet || 0) - totalCut - (viewingDetailSale.adsUsed || 0) - (viewingDetailSale.coinUsed || 0);
                const sameDayOmzet = salesList
                  .filter(s => s.date === viewingDetailSale.date)
                  .reduce((sum, s) => sum + (s.omzet || 0), 0);

                return (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-2xl bg-gradient-to-r from-[#00e676]/10 to-[#00f2fe]/10 border border-[#00e676]/30 flex items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] text-zinc-300 font-bold uppercase tracking-wider block">
                          Omzet Hari Itu ({formatDateIndo(viewingDetailSale.date)})
                        </span>
                        <span className="text-lg sm:text-xl font-black text-[#00e676] tabular-nums">
                          {formatRupiah(viewingDetailSale.omzet || 0)}
                        </span>
                        {sameDayOmzet > (viewingDetailSale.omzet || 0) && (
                          <span className="text-[10px] text-[#00f2fe] font-semibold block mt-0.5">
                            Akumulasi hari itu: {formatRupiah(sameDayOmzet)}
                          </span>
                        )}
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-zinc-400 block">Channel</span>
                        <span className="text-xs sm:text-sm font-black text-white">
                          {StorageService.getCleanChannelName(viewingDetailSale.salesChannel || viewingDetailSale.channelName)}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-white">
                        <span>Skema Biaya Channel: {feeInfo.channelName}</span>
                        <span className="text-amber-400 font-extrabold">Admin {feeInfo.adminPercentage}%</span>
                      </div>
                      <div className="space-y-1 text-xs pt-1 border-t border-white/5">
                        <div className="flex justify-between text-zinc-400">
                          <span>Potongan Admin ({feeInfo.adminPercentage}% x {formatRupiah(viewingDetailSale.omzet || 0)}):</span>
                          <strong className="text-rose-400 font-bold">- {formatRupiah(adminCut)}</strong>
                        </div>
                        <div className="flex justify-between text-zinc-400">
                          <span>Biaya Layanan ({feeInfo.serviceFeePerOrder === 0 ? 'Rp 0' : `${formatRupiah(feeInfo.serviceFeePerOrder)} x ${viewingDetailSale.packagesSold || 0} paket`}):</span>
                          <strong className="text-rose-400 font-bold">- {formatRupiah(serviceCut)}</strong>
                        </div>
                        <div className="flex justify-between text-zinc-300 font-bold pt-1 border-t border-white/5">
                          <span>Estimasi Omzet Diterima Bersih:</span>
                          <strong className="text-[#25F4EE]">{formatRupiah(netOmzet)}</strong>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-2">
                <div className="flex justify-between py-2 border-b border-white/5">
                  <span className="text-zinc-400">Jumlah Pcs Terjual:</span>
                  <span className="font-bold text-white">{formatNumber(viewingDetailSale.pcsSold)} pcs</span>
                </div>
                <div className="flex justify-between py-2 border-b border-white/5">
                  <span className="text-zinc-400">Jumlah Paket / Order:</span>
                  <span className="font-bold text-white">{formatNumber(viewingDetailSale.packagesSold)} paket</span>
                </div>
                {viewingDetailSale.salesType !== 'non_live' && (
                  <>
                    <div className="flex justify-between py-2 border-b border-white/5">
                      <span className="text-zinc-400 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#25F4EE]" />
                        Durasi Live:
                      </span>
                      <span className="font-bold text-[#25F4EE]">
                        {viewingDetailSale.hoursWorked ? `${viewingDetailSale.hoursWorked} jam` : '-'}
                      </span>
                    </div>
                    <div className="flex justify-between py-2 border-b border-white/5">
                      <span className="text-zinc-400">Format Penjualan:</span>
                      <span className="font-bold text-[#25F4EE]">
                        {viewingDetailSale.saleFormat === 'satuan'
                          ? '🏷️ Jual Satuan (Pcs)'
                          : viewingDetailSale.saleFormat === 'campuran'
                          ? '🔀 Campuran Satuan & Bundling'
                          : '📦 Jual Bundling (Paket)'}
                      </span>
                    </div>
                  </>
                )}
                {viewingDetailSale.hostNames && viewingDetailSale.hostNames.length > 0 && (
                  <div className="py-2 border-b border-white/5 space-y-2">
                    <div className="flex justify-between">
                      <span className="text-zinc-400">Host Live Bertugas:</span>
                      <span className="font-bold text-pink-400">{viewingDetailSale.hostNames.join(', ')}</span>
                    </div>

                    {/* Rincian Komisi Host per Transaksi ini */}
                    <div className="p-3 rounded-xl bg-[#0b0c10] border border-[#25F4EE]/20 space-y-1.5">
                      <div className="text-[11px] font-bold text-[#25F4EE] flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Kalkulasi Insentif Host (Sinkronisasi Profil Pegawai):</span>
                      </div>
                      {(() => {
                        const matchedHosts = employees.filter(e =>
                          viewingDetailSale.hostIds?.includes(e.id) ||
                          viewingDetailSale.hostNames?.some(hn => hn.toLowerCase().includes((e.name || '').toLowerCase()))
                        );
                        const attendanceList = StorageService.getAttendance(currentUser.storeId);
                        if (matchedHosts.length > 0) {
                          return matchedHosts.map(hostEmp => {
                            const trainerInfo = hostEmp.roles?.includes('training')
                              ? resolveTrainingAccountTrainerDisplay(employees, attendanceList, hostEmp, viewingDetailSale.date, viewingDetailSale)
                              : { trainerEmp: null, trainerName: '', isExternal: false };
                            const calc = calculateHostIncentiveForSale(viewingDetailSale, hostEmp, {
                              employees,
                              trainerEmp: trainerInfo.trainerEmp,
                            });
                            return (
                              <div key={hostEmp.id} className="space-y-1 pt-1 border-t border-white/5">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-zinc-300 font-semibold">
                                    {hostEmp.name}
                                    {hostEmp.roles?.includes('training') ? ' (Training)' : ''}:
                                  </span>
                                  <span className="text-emerald-400 font-bold">
                                    {formatRupiah(calc.totalIncentive)}{' '}
                                    <span className="text-[10px] text-zinc-500 font-normal">({calc.desc})</span>
                                  </span>
                                </div>
                                {hostEmp.roles?.includes('training') && trainerInfo.isExternal && (
                                  <div className="text-[10px] font-bold text-orange-300">
                                    🎓 Masuk ke Mentor: {trainerInfo.trainerName}
                                  </div>
                                )}
                              </div>
                            );
                          });
                        }
                        return (
                          <div className="text-[10px] text-zinc-400">
                            Format: {viewingDetailSale.saleFormat || 'satuan'}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}
                {viewingDetailSale.trainingMentorName && (
                  <div className="flex justify-between py-2 border-b border-white/5">
                    <span className="text-orange-300 font-semibold">🎓 Mentor Penjualan Training:</span>
                    <span className="font-bold text-orange-300">{viewingDetailSale.trainingMentorName}</span>
                  </div>
                )}
                <div className="flex justify-between py-2 border-b border-white/5">
                  <span className="text-zinc-400">Admin Toko / Kasir:</span>
                  <span className="font-bold text-sky-400">
                    {(viewingDetailSale.adminNames || [viewingDetailSale.adminName || '']).filter(Boolean).join(', ') || '-'}
                  </span>
                </div>
                {(viewingDetailSale.adsUsed || 0) > 0 && (
                  <div className="flex justify-between py-2 border-b border-white/5">
                    <span className="text-zinc-400">Biaya Iklan Terpakai:</span>
                    <span className="font-bold text-[#FE2C55]">{formatRupiah(viewingDetailSale.adsUsed)}</span>
                  </div>
                )}
                {(viewingDetailSale.coinUsed || 0) > 0 && (
                  <div className="flex justify-between py-2 border-b border-white/5">
                    <span className="text-zinc-400">Biaya Koin / Diskon:</span>
                    <span className="font-bold text-amber-400">{formatRupiah(viewingDetailSale.coinUsed)}</span>
                  </div>
                )}
                {viewingDetailSale.notes && (
                  <div className="py-2">
                    <span className="text-zinc-400 block mb-1">Catatan / No. Invoice:</span>
                    <p className="text-zinc-200 bg-[#0b0c10] p-3 rounded-xl border border-white/10 font-mono">
                      {viewingDetailSale.notes}
                    </p>
                  </div>
                )}

                <CustomLayoutFieldsDetails
                  layout={penjualanLayout}
                  customFields={viewingDetailSale.customFields}
                  theme="dark"
                />
              </div>
            </div>

            {/* Footer Modal Sticky */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-white/10 bg-[#1b1e2b] flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setViewingDetailSale(null)}
                className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-zinc-200 hover:text-white font-bold text-xs transition cursor-pointer active:scale-95"
              >
                <ArrowLeft className="w-4 h-4 text-[#25F4EE]" />
                <span>Kembali</span>
              </button>

              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const s = viewingDetailSale;
                    setViewingDetailSale(null);
                    handleDelete(s);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 hover:text-rose-300 border border-rose-500/30 font-bold text-xs transition cursor-pointer active:scale-95"
                  title="Hapus Transaksi Penjualan Ini"
                >
                  <Trash2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Hapus</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const s = viewingDetailSale;
                    setViewingDetailSale(null);
                    handleStartEdit(s);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-xl bg-[#25F4EE] hover:bg-[#25F4EE]/90 text-black font-black text-xs shadow-lg shadow-[#25F4EE]/25 active:scale-95 transition cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Edit Data Penjualan</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pop Up Pertanyaan CRUD Penjualan */}
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        type={confirmModal.type}
        confirmText={confirmModal.confirmText}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
      />

      {currentUser.isOwner && (
        <InputLayoutEditorModal
          isOpen={isLayoutEditorOpen}
          onClose={() => setIsLayoutEditorOpen(false)}
          formatKey="penjualan"
          storeId={currentUser.storeId}
          actorName={currentUser.name || currentUser.username || 'Owner'}
          onSaved={(nextLayout) => setPenjualanLayout(nextLayout)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
