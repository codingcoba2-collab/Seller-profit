import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  AttendanceRecord,
  BallInventory,
  CurrentUser,
  SalesRecord,
  ShiftSwapRequest,
  SteamSortirRecord,
  StoreAnnouncement,
} from '../types';
import { StorageService } from '../services/storage';
import { RoutePath, normalizePath } from '../services/navigation';
import { SoundFx } from '../services/soundFx';
import { alarmPushService } from '../services/alarmPushService';
import { HeaderInboxButton, NotificationInboxModal } from '../components/NotificationInboxModal';
import { ShiftSwapConfirmationModal } from '../components/ShiftSwapConfirmationModal';
import { OwnerDailyReportModal } from '../components/OwnerDailyReportModal';
import {
  InvalidAttendanceItem,
  PendingAssistenVerificationItem,
  findInvalidAttendanceWithoutSales,
  findPendingAssistenVerifications,
} from '../utils/attendanceAudit';
import {
  formatDateIndo,
  formatNumber,
  formatRupiah,
  getTodayString,
} from '../utils/formatters';
import {
  evaluateSalesRewardTarget,
  formatSalesRewardTargetLabel,
  isDateEligibleForRouletteSpin,
} from '../utils/salesReward';
import {
  EmployeeInputSubTab,
  EmployeeInputViews,
} from './employee/EmployeeInputViews';
import {
  EmployeeDataSubTab,
  EmployeeDataViews,
} from './employee/EmployeeDataViews';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  BellRing,
  BookUser,
  Calculator,
  CalendarCheck,
  CalendarClock,
  ChevronRight,
  Coins,
  Database,
  Download,
  Flame,
  Gift,
  Home,
  Layers,
  LayoutGrid,
  LogOut,
  Megaphone,
  MessageSquare,
  Package,
  PackageOpen,
  PieChart,
  PlusCircle,
  Receipt,
  RefreshCw,
  RotateCcw,
  Ruler,
  Scissors,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  TrendingUp,
  User,
  Users,
  Wallet,
} from 'lucide-react';

const GajiView = lazy(() => import('./GajiView').then((m) => ({ default: m.GajiView })));
const RoleManagementView = lazy(() =>
  import('./RoleManagementView').then((m) => ({ default: m.RoleManagementView }))
);
const ModalStokView = lazy(() =>
  import('./ModalStokView').then((m) => ({ default: m.ModalStokView }))
);
const SteamSortirView = lazy(() =>
  import('./SteamSortirView').then((m) => ({ default: m.SteamSortirView }))
);
const DaftarBallView = lazy(() =>
  import('./DaftarBallView').then((m) => ({ default: m.DaftarBallView }))
);
const AdminShopeeView = lazy(() =>
  import('./AdminShopeeView').then((m) => ({ default: m.AdminShopeeView }))
);
const TopupSaldoHubView = lazy(() =>
  import('./TopupSaldoHubView').then((m) => ({ default: m.TopupSaldoHubView }))
);
const TopupSaldoInputView = lazy(() =>
  import('./TopupSaldoInputView').then((m) => ({ default: m.TopupSaldoInputView }))
);
const TopupSaldoRiwayatView = lazy(() =>
  import('./TopupSaldoRiwayatView').then((m) => ({ default: m.TopupSaldoRiwayatView }))
);
const StatistikView = lazy(() =>
  import('./StatistikView').then((m) => ({ default: m.StatistikView }))
);
const ReturnView = lazy(() => import('./ReturnView').then((m) => ({ default: m.ReturnView })));
const LabaRugiView = lazy(() => import('./LabaRugiView').then((m) => ({ default: m.LabaRugiView })));
const IndexPerformaView = lazy(() =>
  import('./IndexPerformaView').then((m) => ({ default: m.IndexPerformaView }))
);
const KalkulasiPaketView = lazy(() =>
  import('./KalkulasiPaketView').then((m) => ({ default: m.KalkulasiPaketView }))
);
const CashflowView = lazy(() => import('./CashflowView').then((m) => ({ default: m.CashflowView })));
const LabaBersihView = lazy(() =>
  import('./LabaBersihView').then((m) => ({ default: m.LabaBersihView }))
);
const PersonalFinanceView = lazy(() =>
  import('./PersonalFinanceView').then((m) => ({ default: m.PersonalFinanceView }))
);
const PengumumanView = lazy(() =>
  import('./PengumumanView').then((m) => ({ default: m.PengumumanView }))
);
const LiveChatView = lazy(() => import('./LiveChatView').then((m) => ({ default: m.LiveChatView })));
const ContactListView = lazy(() =>
  import('./ContactListView').then((m) => ({ default: m.ContactListView }))
);
const DeveloperMonitorView = lazy(() =>
  import('./DeveloperMonitorView').then((m) => ({ default: m.DeveloperMonitorView }))
);
const JadwalShiftView = lazy(() =>
  import('./JadwalShiftView').then((m) => ({ default: m.JadwalShiftView }))
);
const SalesRewardView = lazy(() =>
  import('./SalesRewardView').then((m) => ({ default: m.SalesRewardView }))
);

export type OwnerPortalSection = 'home' | 'input' | 'data' | 'gaji' | 'menu';

export type OwnerStoreModule =
  | 'role'
  | 'jadwal'
  | 'hadiah'
  | 'modalstok'
  | 'steamsortir'
  | 'ball'
  | 'admin'
  | 'topup'
  | 'topup-input'
  | 'topup-riwayat'
  | 'statistik'
  | 'return'
  | 'labarugi'
  | 'performa'
  | 'paket'
  | 'cashflow'
  | 'lababersih'
  | 'personal'
  | 'pengumuman'
  | 'chat'
  | 'kontak'
  | 'dev';

export interface OwnerExternalNavRequest {
  id: number;
  section: OwnerPortalSection;
  inputTab?: EmployeeInputSubTab;
  dataTab?: EmployeeDataSubTab;
  storeModule?: OwnerStoreModule | null;
}

interface OwnerPortalViewProps {
  currentUser: CurrentUser;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onOpenProfile: () => void;
  onOpenLogout: () => void;
  onOpenInstallGuide?: () => void;
  onOpenUpdateModal?: () => void;
  onOpenInvalidAttendanceModal?: () => void;
  onOpenAssistenVerificationModal?: () => void;
  onTestLiveAlarm?: () => void;
  externalNav?: OwnerExternalNavRequest | null;
}

const ModuleSpinner = () => (
  <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
    <div className="w-8 h-8 rounded-full border-2 border-slate-700 border-t-blue-500 animate-spin mb-3" />
    <span className="text-xs font-medium text-slate-400">Memuat modul...</span>
  </div>
);

export const OwnerPortalView: React.FC<OwnerPortalViewProps> = ({
  currentUser,
  onNotify,
  onOpenProfile,
  onOpenLogout,
  onOpenInstallGuide,
  onOpenUpdateModal,
  onOpenInvalidAttendanceModal,
  onOpenAssistenVerificationModal,
  onTestLiveAlarm,
  externalNav,
}) => {
  const storeId = currentUser.storeId;
  const todayStr = getTodayString();

  const [section, setSection] = useState<OwnerPortalSection>('home');
  const [inputViewMode, setInputViewMode] = useState<'menu' | 'form'>('menu');
  const [dataViewMode, setDataViewMode] = useState<'menu' | 'detail'>('menu');
  const [inputSubTab, setInputSubTab] = useState<EmployeeInputSubTab>('kehadiran');
  const [dataSubTab, setDataSubTab] = useState<EmployeeDataSubTab>('kehadiran');
  const [storeModule, setStoreModule] = useState<OwnerStoreModule | null>(null);
  const [topupEditId, setTopupEditId] = useState<string | null>(null);
  const [directChatContactId, setDirectChatContactId] = useState<string | null>(null);

  const [editingAttendance, setEditingAttendance] = useState<AttendanceRecord | null>(null);
  const [editingSale, setEditingSale] = useState<SalesRecord | null>(null);
  const [editingInventory, setEditingInventory] = useState<BallInventory | null>(null);
  const [editingMeasurement, setEditingMeasurement] = useState<SteamSortirRecord | null>(null);

  const [announcements, setAnnouncements] = useState<StoreAnnouncement[]>(() =>
    StorageService.getActiveAnnouncements(storeId)
  );
  const [salesList, setSalesList] = useState<SalesRecord[]>(() =>
    StorageService.getSales(storeId)
  );
  const [hppInfo, setHppInfo] = useState(() => StorageService.calculateHPP(storeId));
  const [stockInfo, setStockInfo] = useState(() => StorageService.calculateStock(storeId));
  const [inventoryCount, setInventoryCount] = useState(() => StorageService.getInventory(storeId).length);
  const [showInboxModal, setShowInboxModal] = useState(false);
  const [showDailyReportModal, setShowDailyReportModal] = useState(false);
  const [inboxSwapConfirm, setInboxSwapConfirm] = useState<ShiftSwapRequest | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const refresh = () => {
      setAnnouncements(StorageService.getActiveAnnouncements(storeId));
      setSalesList(StorageService.getSales(storeId));
      setHppInfo(StorageService.calculateHPP(storeId));
      setStockInfo(StorageService.calculateStock(storeId));
      setInventoryCount(StorageService.getInventory(storeId).length);
      setRefreshTick((t) => t + 1);
    };
    refresh();
    const unsub = StorageService.subscribe(refresh);
    return () => unsub();
  }, [storeId]);

  const clearEditing = () => {
    setEditingAttendance(null);
    setEditingSale(null);
    setEditingInventory(null);
    setEditingMeasurement(null);
  };

  useEffect(() => {
    if (!externalNav) return;
    clearEditing();
    setSection(externalNav.section);
    if (externalNav.section === 'input') {
      if (externalNav.inputTab) {
        setInputSubTab(externalNav.inputTab);
        setInputViewMode('form');
      } else {
        setInputViewMode('menu');
      }
    } else if (externalNav.section === 'data') {
      if (externalNav.dataTab) {
        setDataSubTab(externalNav.dataTab);
        setDataViewMode('detail');
      } else {
        setDataViewMode('menu');
      }
    } else if (externalNav.section === 'menu') {
      setStoreModule(externalNav.storeModule || null);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [externalNav]);

  const invalidAttendanceItems = useMemo<InvalidAttendanceItem[]>(
    () =>
      findInvalidAttendanceWithoutSales({
        todayStr: getTodayString(),
        attendance: StorageService.getAttendance(storeId),
        sales: salesList,
        employees: StorageService.getEmployees(storeId),
        currentUser,
      }),
    [storeId, salesList, currentUser, refreshTick]
  );

  const pendingAssistenItems = useMemo<PendingAssistenVerificationItem[]>(
    () =>
      findPendingAssistenVerifications({
        attendance: StorageService.getAttendance(storeId),
        steamSortirLogs: StorageService.getSteamSortir(storeId),
        employees: StorageService.getEmployees(storeId),
      }),
    [storeId, refreshTick]
  );

  const todaySales = useMemo(
    () => salesList.filter((s) => s.date === todayStr),
    [salesList, todayStr]
  );
  const todayOmzet = useMemo(
    () => todaySales.reduce((acc, s) => acc + (s.omzet || 0), 0),
    [todaySales]
  );
  const todayPcs = useMemo(
    () => todaySales.reduce((acc, s) => acc + (s.pcsSold || 0), 0),
    [todaySales]
  );
  const todayPackages = useMemo(
    () => todaySales.reduce((acc, s) => acc + (s.packagesSold || 0), 0),
    [todaySales]
  );

  const rewardStats = useMemo(() => {
    const cfg = StorageService.getSalesRewardConfig(storeId);
    const claims = StorageService.getSalesRewards(storeId);
    const claimedSaleIds = new Set(claims.map((c) => c.saleId).filter((id): id is string => Boolean(id)));
    const unclaimedCount = salesList.filter(
      (s) =>
        !s.isDeleted &&
        isDateEligibleForRouletteSpin(s.date) &&
        !claimedSaleIds.has(s.id) &&
        evaluateSalesRewardTarget({ pcsSold: s.pcsSold, omzet: s.omzet }, cfg).zone !== 'neutral'
    ).length;
    const unclaimedRewardCount = salesList.filter(
      (s) =>
        !s.isDeleted &&
        isDateEligibleForRouletteSpin(s.date) &&
        !claimedSaleIds.has(s.id) &&
        evaluateSalesRewardTarget({ pcsSold: s.pcsSold, omzet: s.omzet }, cfg).isTargetMet
    ).length;
    return {
      targetLabel: formatSalesRewardTargetLabel(cfg),
      lockedForNonOwner: cfg.lockedForNonOwner,
      unclaimedCount,
      unclaimedRewardCount,
      totalClaims: claims.length,
    };
  }, [storeId, salesList, refreshTick]);

  const openHome = () => {
    clearEditing();
    setStoreModule(null);
    setSection('home');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openInputMenu = () => {
    clearEditing();
    setInputViewMode('menu');
    setSection('input');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openInputTab = (tab: EmployeeInputSubTab) => {
    clearEditing();
    setInputSubTab(tab);
    setInputViewMode('form');
    setSection('input');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openDataMenu = () => {
    setDataViewMode('menu');
    setSection('data');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openDataTab = (tab: EmployeeDataSubTab) => {
    setDataSubTab(tab);
    setDataViewMode('detail');
    setSection('data');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openGajiSection = () => {
    clearEditing();
    setStoreModule(null);
    setSection('gaji');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openMenuHub = (mod: OwnerStoreModule | null = null) => {
    clearEditing();
    setStoreModule(mod);
    setSection('menu');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handlePortalNavigate = (target: RoutePath | string, editId?: string) => {
    switch (target) {
      case '/dashboard':
        openHome();
        return;
      case '/persiapan':
      case '/penjualan':
      case '/keuangan':
      case '/informasi':
        openMenuHub(null);
        return;
      case '/persiapan/manajemen-pegawai':
        openMenuHub('role');
        return;
      case '/persiapan/modal-stok':
        openMenuHub('modalstok');
        return;
      case '/persiapan/sortir-qc':
        openMenuHub('steamsortir');
        return;
      case '/persiapan/daftar-ball':
        openMenuHub('ball');
        return;
      case '/persiapan/biaya-admin':
        openMenuHub('admin');
        return;
      case '/persiapan/saldo-iklan':
      case '/topup-saldo':
        setTopupEditId(null);
        openMenuHub('topup');
        return;
      case '/topup-saldo/input':
        setTopupEditId(editId || null);
        openMenuHub('topup-input');
        return;
      case '/topup-saldo/riwayat':
        setTopupEditId(null);
        openMenuHub('topup-riwayat');
        return;
      case '/penjualan/kehadiran':
        openDataTab('kehadiran');
        return;
      case '/penjualan/transaksi':
        openDataTab('penjualan');
        return;
      case '/penjualan/statistik':
        openMenuHub('statistik');
        return;
      case '/penjualan/retur':
        openMenuHub('return');
        return;
      case '/penjualan/laba-rugi':
        openMenuHub('labarugi');
        return;
      case '/penjualan/performa':
        openMenuHub('performa');
        return;
      case '/penjualan/kalkulasi-paket':
        openMenuHub('paket');
        return;
      case '/penjualan/jadwal':
        openMenuHub('jadwal');
        return;
      case '/penjualan/hadiah':
      case '/hadiah':
        openMenuHub('hadiah');
        return;
      case '/keuangan/gaji':
        openGajiSection();
        return;
      case '/keuangan/cashflow':
        openMenuHub('cashflow');
        return;
      case '/keuangan/laba-bersih':
        openMenuHub('lababersih');
        return;
      case '/keuangan/pribadi':
        openMenuHub('personal');
        return;
      case '/informasi/pengumuman':
        openMenuHub('pengumuman');
        return;
      case '/informasi/live-chat':
        openMenuHub('chat');
        return;
      case '/informasi/kontak':
        openMenuHub('kontak');
        return;
      case '/informasi/developer':
      case '/developer':
        openMenuHub('dev');
        return;
      default:
        openMenuHub(null);
    }
  };

  useEffect(() => {
    const initialRoute = normalizePath(window.location.pathname);
    if (initialRoute !== '/dashboard') {
      handlePortalNavigate(initialRoute);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const latestAnnouncement = announcements[0];

  const inputMenuButtons: {
    key: EmployeeInputSubTab;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
  }[] = [
    {
      key: 'kehadiran',
      title: 'Kehadiran',
      subtitle: 'Absen & jam kerja tim',
      icon: CalendarCheck,
      accentClass: 'bg-blue-950/60 text-blue-400 border border-blue-800/50',
    },
    {
      key: 'penjualan',
      title: 'Penjualan',
      subtitle: 'Omzet, paket & pcs',
      icon: TrendingUp,
      accentClass: 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/50',
    },
    {
      key: 'stok',
      title: 'Input Stok / Modal Ball',
      subtitle: 'Pembelian ball, ongkir & HPP',
      icon: Package,
      accentClass: 'bg-cyan-950/60 text-cyan-400 border border-cyan-800/50',
    },
    {
      key: 'steam',
      title: 'Input Steam',
      subtitle: 'Proses steam & finishing',
      icon: Flame,
      accentClass: 'bg-orange-950/60 text-orange-400 border border-orange-800/50',
    },
    {
      key: 'bongkar_ball',
      title: 'Input Bongkar Ball',
      subtitle: 'Bongkar ball & isi pcs',
      icon: PackageOpen,
      accentClass: 'bg-violet-950/60 text-violet-400 border border-violet-800/50',
    },
    {
      key: 'pengukuran',
      title: 'Pengukuran',
      subtitle: 'Barang diukur, sortir & QC',
      icon: Ruler,
      accentClass: 'bg-indigo-950/60 text-indigo-400 border border-indigo-800/50',
    },
  ];

  const dataMenuButtons: {
    key: EmployeeDataSubTab;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
  }[] = [
    {
      key: 'kehadiran',
      title: 'Kehadiran',
      subtitle: 'Riwayat absen, jam kerja & verifikasi',
      icon: CalendarCheck,
      accentClass: 'bg-blue-950/60 text-blue-400 border border-blue-800/50',
    },
    {
      key: 'penjualan',
      title: 'Omzet dan Pcs Terjual',
      subtitle: 'Rekap penjualan harian & bulanan',
      icon: BarChart3,
      accentClass: 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/50',
    },
    {
      key: 'stok',
      title: 'Data Stok & Modal Ball',
      subtitle: 'Riwayat stok masuk, modal & HPP per pcs',
      icon: Package,
      accentClass: 'bg-cyan-950/60 text-cyan-400 border border-cyan-800/50',
    },
    {
      key: 'steam',
      title: 'Data Steam',
      subtitle: 'Hasil pengerjaan steam & finishing',
      icon: Flame,
      accentClass: 'bg-orange-950/60 text-orange-400 border border-orange-800/50',
    },
    {
      key: 'bongkar_ball',
      title: 'Data Bongkar Ball',
      subtitle: 'Riwayat bongkar ball & isi pcs',
      icon: PackageOpen,
      accentClass: 'bg-violet-950/60 text-violet-400 border border-violet-800/50',
    },
    {
      key: 'pengukuran',
      title: 'Total Barang yang Diukur',
      subtitle: 'Semua data barang diukur, sortir & reject',
      icon: Ruler,
      accentClass: 'bg-indigo-950/60 text-indigo-400 border border-indigo-800/50',
    },
  ];

  const storeMenuGroups: {
    groupTitle: string;
    items: {
      key: OwnerStoreModule;
      title: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string }>;
      accentClass: string;
    }[];
  }[] = [
    {
      groupTitle: 'Persiapan & Operasional',
      items: [
        {
          key: 'role',
          title: 'Manajemen Pegawai & Role',
          subtitle: 'Akun tim, role, gaji & skema insentif',
          icon: Users,
          accentClass: 'bg-blue-950/60 text-blue-400 border border-blue-800/50',
        },
        {
          key: 'jadwal',
          title: 'Jadwal Shift & Alarm Live',
          subtitle: 'Jadwal Minggu 1 & 2, setting alarm live (Owner) & tukar shift',
          icon: CalendarClock,
          accentClass: 'bg-amber-950/60 text-amber-400 border border-amber-800/50',
        },
        {
          key: 'modalstok',
          title: 'Modal & Stok Masuk (Data Ball)',
          subtitle: 'Input pembelian ball, modal, ongkir & sisa stok',
          icon: Layers,
          accentClass: 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/50',
        },
        {
          key: 'steamsortir',
          title: 'Steam & Sortir QC',
          subtitle: 'Pencatatan tenaga kerja sortir, steam & kualitas ball',
          icon: Scissors,
          accentClass: 'bg-teal-950/60 text-teal-400 border border-teal-800/50',
        },
        {
          key: 'ball',
          title: 'Daftar Ball',
          subtitle: 'Data nama ball, berat (kg) & klasifikasi kualitas',
          icon: Package,
          accentClass: 'bg-cyan-950/60 text-cyan-400 border border-cyan-800/50',
        },
        {
          key: 'admin',
          title: 'Biaya Admin Marketplace',
          subtitle: 'Pengaturan biaya admin channel TikTok, Shopee, Offline',
          icon: Settings,
          accentClass: 'bg-sky-950/60 text-sky-400 border border-sky-800/50',
        },
        {
          key: 'topup',
          title: 'Saldo Iklan & Koin Live',
          subtitle: 'Topup deposit, pemakaian promosi & ROAS',
          icon: Coins,
          accentClass: 'bg-amber-950/60 text-amber-400 border border-amber-800/50',
        },
      ],
    },
    {
      groupTitle: 'Analisis & Laba Rugi',
      items: [
        {
          key: 'statistik',
          title: 'Statistik Penjualan',
          subtitle: 'Tren omzet, perbandingan channel & top host',
          icon: BarChart3,
          accentClass: 'bg-indigo-950/60 text-indigo-400 border border-indigo-800/50',
        },
        {
          key: 'return',
          title: 'Paket Retur',
          subtitle: 'Catat & pantau pengembalian paket penjualan',
          icon: RotateCcw,
          accentClass: 'bg-rose-950/60 text-rose-400 border border-rose-800/50',
        },
        {
          key: 'labarugi',
          title: 'Laba Rugi Sesi',
          subtitle: 'Kalkulasi margin penjualan bersih setelah HPP & biaya',
          icon: PieChart,
          accentClass: 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/50',
        },
        {
          key: 'performa',
          title: 'Index Performa',
          subtitle: 'Evaluasi kinerja host, admin & tim operasional',
          icon: Award,
          accentClass: 'bg-violet-950/60 text-violet-400 border border-violet-800/50',
        },
        {
          key: 'paket',
          title: 'Kalkulasi Paket',
          subtitle: 'Simulasi harga jual, bundling & target margin',
          icon: Calculator,
          accentClass: 'bg-teal-950/60 text-teal-400 border border-teal-800/50',
        },
        {
          key: 'hadiah',
          title: 'Reward & Punishment Penjualan',
          subtitle: `Roulette hadiah & punishment (${rewardStats.targetLabel}) • ${
            rewardStats.lockedForNonOwner ? 'Terkunci di role lain' : 'Terbuka untuk tim'
          }`,
          icon: Gift,
          accentClass: 'bg-amber-950/60 text-amber-400 border border-amber-800/50',
        },
      ],
    },
    {
      groupTitle: 'Keuangan Toko',
      items: [
        {
          key: 'cashflow',
          title: 'Arus Kas (Cashflow)',
          subtitle: 'Pencatatan kas masuk, keluar, tagihan & utang piutang',
          icon: Activity,
          accentClass: 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/50',
        },
        {
          key: 'lababersih',
          title: 'Laba Bersih',
          subtitle: 'Ringkasan profit bersih periode & pembagian hasil',
          icon: Receipt,
          accentClass: 'bg-blue-950/60 text-blue-400 border border-blue-800/50',
        },
        {
          key: 'personal',
          title: 'Keuangan Pribadi',
          subtitle: 'Catatan kas & pengeluaran pribadi Owner',
          icon: Wallet,
          accentClass: 'bg-purple-950/60 text-purple-400 border border-purple-800/50',
        },
      ],
    },
    {
      groupTitle: 'Informasi & Komunikasi',
      items: [
        {
          key: 'pengumuman',
          title: 'Pengumuman Toko',
          subtitle: 'Kelola pesan pengumuman & live info untuk tim',
          icon: Megaphone,
          accentClass: 'bg-amber-950/60 text-amber-400 border border-amber-800/50',
        },
        {
          key: 'chat',
          title: 'Live Chat Tim',
          subtitle: 'Obrolan grup toko & pesan pribadi pegawai',
          icon: MessageSquare,
          accentClass: 'bg-cyan-950/60 text-cyan-400 border border-cyan-800/50',
        },
        {
          key: 'kontak',
          title: 'Daftar Kontak Tim',
          subtitle: 'Kontak Owner & seluruh anggota tim aktif',
          icon: BookUser,
          accentClass: 'bg-sky-950/60 text-sky-400 border border-sky-800/50',
        },
        {
          key: 'dev',
          title: 'Monitor Sistem',
          subtitle: 'Pemantauan sinkronisasi & manajemen toko',
          icon: ShieldCheck,
          accentClass: 'bg-slate-800 text-slate-300 border border-slate-700',
        },
      ],
    },
  ];

  const initials = (currentUser.name || currentUser.username || 'O')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="owner-dark-portal min-h-screen flex flex-col bg-[#0B0F17] text-slate-100 overflow-x-hidden">
      {/* Top Bar (Clean 3-zone header matching EmployeePortalView in Dark Theme) */}
      <header className="sticky top-0 z-30 bg-[#0B0F17]/95 backdrop-blur-sm border-b border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Left Zone */}
          <div className="flex items-center gap-2.5 min-w-0">
            {section !== 'home' ? (
              <button
                type="button"
                onClick={openHome}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm font-semibold text-slate-200 hover:bg-slate-800 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Beranda</span>
              </button>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-100 truncate">
                    {currentUser.storeName || 'Seller Profit'}
                  </div>
                  <div className="text-[10px] font-semibold text-blue-400 leading-tight">
                    Owner
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Center Nav (Desktop) */}
          <nav className="hidden md:flex items-center gap-1">
            {(
              [
                { key: 'home', label: 'Beranda' },
                { key: 'input', label: 'Input' },
                { key: 'data', label: 'Data' },
                { key: 'gaji', label: 'Gaji' },
                { key: 'menu', label: 'Toko' },
              ] as { key: OwnerPortalSection; label: string }[]
            ).map((nav) => {
              const isActive = section === nav.key;
              return (
                <button
                  key={nav.key}
                  type="button"
                  onClick={() => {
                    if (nav.key === 'home') openHome();
                    else if (nav.key === 'input') openInputMenu();
                    else if (nav.key === 'data') openDataMenu();
                    else if (nav.key === 'gaji') openGajiSection();
                    else openMenuHub(null);
                  }}
                  className={`px-3.5 py-2 text-sm font-semibold transition whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'border-blue-500 text-blue-400'
                      : 'border-transparent text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Right Zone */}
          <div className="flex items-center gap-2 shrink-0">
            <HeaderInboxButton
              storeId={storeId}
              currentUser={currentUser}
              theme="dark"
              onClick={() => setShowInboxModal(true)}
            />

            {onOpenUpdateModal && (
              <button
                type="button"
                onClick={onOpenUpdateModal}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-blue-800/70 bg-blue-950/50 hover:bg-blue-900/60 text-blue-300 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
                title="Cek & Update Aplikasi Terbaru"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Update</span>
              </button>
            )}

            {onOpenInstallGuide && (
              <button
                type="button"
                onClick={onOpenInstallGuide}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 transition whitespace-nowrap shrink-0 cursor-pointer"
                title="Pasang Aplikasi"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Aplikasi</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-slate-800 bg-[#111827] hover:bg-slate-800 transition text-left cursor-pointer max-w-[150px] sm:max-w-[200px]"
              title="Pengaturan Profil"
            >
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.name}
                  className="w-6 h-6 rounded-full object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <User className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span className="text-xs font-semibold text-slate-200 truncate">
                {currentUser.name || currentUser.username}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenLogout}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-800 bg-[#111827] hover:bg-rose-950/60 hover:border-rose-800/70 hover:text-rose-300 text-slate-300 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
              title="Keluar"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-24 md:pb-12">
        {section === 'home' && (
          <div className="space-y-6">
            {/* Compact Greeting Header */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-blue-400">
                  {formatDateIndo(todayStr)}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 mt-0.5">
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-100 tracking-tight">
                    Halo, {currentUser.name || currentUser.username}
                  </h1>
                  {currentUser.isOwner && (
                    <button
                      id="btn-owner-share-wa-report"
                      type="button"
                      onClick={() => setShowDailyReportModal(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 hover:text-emerald-200 text-xs font-bold transition shadow-sm cursor-pointer"
                      title="Bagikan Laporan Harian ke Grup WhatsApp Owner"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Laporan WA</span>
                    </button>
                  )}
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-400">Owner / Pemilik Toko</p>
            </div>

            {/* Pending Owner Verification Banner for Assisten */}
            {pendingAssistenItems.length > 0 && (
              <div className="bg-amber-950/40 border border-amber-700/60 rounded-2xl px-4 py-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-amber-900/60 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                      <BellRing className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                        <ShieldQuestion className="w-3.5 h-3.5" />
                        <span>
                          {pendingAssistenItems.length} Kehadiran Assisten Menunggu Verifikasi
                        </span>
                      </div>
                      <p className="text-xs text-amber-200/80 mt-0.5 leading-relaxed">
                        Konfirmasi kehadiran Assisten yang bersamaan dengan aktivitas Steam/Pengukuran agar gaji dapat dihitung.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {onOpenAssistenVerificationModal && (
                      <button
                        type="button"
                        onClick={onOpenAssistenVerificationModal}
                        className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer transition"
                      >
                        Verifikasi
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openDataTab('kehadiran')}
                      className="px-3 py-1.5 rounded-xl border border-amber-700/60 bg-amber-950/60 hover:bg-amber-900/60 text-amber-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <span>Cek Data</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Audit Tanggal 29 Red Alert */}
            {invalidAttendanceItems.length > 0 && (
              <div className="bg-rose-950/40 border border-rose-700/60 rounded-2xl px-4 py-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-rose-900/60 text-rose-300 flex items-center justify-center shrink-0 mt-0.5">
                      <ShieldAlert className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-rose-200 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>
                          Audit Tanggal 29: {invalidAttendanceItems.length} Kehadiran Belum Ada Penjualan
                        </span>
                      </div>
                      <p className="text-xs text-rose-200/80 mt-0.5 leading-relaxed">
                        Gaji kehadiran berikut tidak dihitung (Rp 0) sampai transaksi penjualan di tanggal terkait diinput dengan namanya.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {onOpenInvalidAttendanceModal && (
                      <button
                        type="button"
                        onClick={onOpenInvalidAttendanceModal}
                        className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer transition"
                      >
                        Lihat Detail
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openDataTab('penjualan')}
                      className="px-3 py-1.5 rounded-xl border border-rose-700/60 bg-rose-950/60 hover:bg-rose-900/60 text-rose-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <span>Penjualan</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Store Announcement Banner */}
            {latestAnnouncement && (
              <button
                type="button"
                onClick={() => openMenuHub('pengumuman')}
                className="w-full text-left bg-[#111827] border border-slate-800 hover:border-slate-700 rounded-2xl px-4 py-3 flex items-start gap-3 transition cursor-pointer"
              >
                <div className="w-8 h-8 rounded-xl bg-amber-950/60 text-amber-400 border border-amber-800/50 flex items-center justify-center shrink-0 mt-0.5">
                  <Megaphone className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-100">
                    {latestAnnouncement.title}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed line-clamp-2">
                    {latestAnnouncement.content}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0 mt-1" />
              </button>
            )}

            {/* Today Quick Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => openDataTab('penjualan')}
                className="bg-[#111827] border border-slate-800 hover:border-blue-500/60 rounded-2xl p-4 text-left transition cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-400">Omzet Hari Ini</span>
                  <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
                <div className="text-lg sm:text-xl font-bold text-emerald-400 font-mono-num mt-1 truncate">
                  {formatRupiah(todayOmzet)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                  {formatNumber(todayPcs)} pcs • {formatNumber(todayPackages)} paket
                </div>
              </button>

              <button
                type="button"
                onClick={() => openMenuHub('modalstok')}
                className="bg-[#111827] border border-slate-800 hover:border-blue-500/60 rounded-2xl p-4 text-left transition cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-400">Sisa Stok Barang</span>
                  <Package className="w-4 h-4 text-cyan-400 shrink-0" />
                </div>
                <div className="text-lg sm:text-xl font-bold text-cyan-400 font-mono-num mt-1 truncate">
                  {formatNumber(stockInfo.remainingStock)} pcs
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                  {formatNumber(inventoryCount)} ball masuk • Kelola Data Ball
                </div>
              </button>

              <button
                type="button"
                onClick={() => openMenuHub('ball')}
                className="bg-[#111827] border border-slate-800 hover:border-blue-500/60 rounded-2xl p-4 text-left transition cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-400">HPP Rata-rata</span>
                  <Layers className="w-4 h-4 text-blue-400 shrink-0" />
                </div>
                <div className="text-lg sm:text-xl font-bold text-slate-100 font-mono-num mt-1 truncate">
                  {formatRupiah(hppInfo.weightedAverageHpp)}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                  Modal rata-rata per pcs
                </div>
              </button>
            </div>

            {/* MAIN PORTAL CARDS (Matching EmployeePortalView stacked layout in dark theme) */}
            <section aria-label="Menu Utama Owner" className="space-y-3">
              {/* 1. INPUT */}
              <button
                type="button"
                onClick={openInputMenu}
                className="group w-full bg-[#111827] border border-slate-800 hover:border-blue-500 rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-emerald-950/60 text-emerald-400 border border-emerald-800/50 flex items-center justify-center shrink-0">
                    <PlusCircle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold text-slate-100 group-hover:text-blue-400 transition">
                      Input
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">
                      {inputMenuButtons.map((b) => b.title).join(', ')}
                    </div>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 whitespace-nowrap shrink-0">
                  <span className="hidden sm:inline">Buka</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                </div>
              </button>

              {/* 2. DATA */}
              <button
                type="button"
                onClick={openDataMenu}
                className="group w-full bg-[#111827] border border-slate-800 hover:border-blue-500 rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-indigo-950/60 text-indigo-400 border border-indigo-800/50 flex items-center justify-center shrink-0">
                    <Database className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold text-slate-100 group-hover:text-blue-400 transition">
                      Data
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">
                      {dataMenuButtons.map((b) => b.title).join(', ')}
                    </div>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 whitespace-nowrap shrink-0">
                  <span className="hidden sm:inline">Buka</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                </div>
              </button>

              {/* 3. GAJI */}
              <button
                type="button"
                onClick={openGajiSection}
                className="group w-full bg-[#111827] border border-slate-800 hover:border-blue-500 rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold text-slate-100 group-hover:text-blue-400 transition">
                      Gaji Pegawai
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Lihat rincian gaji, insentif, bukti pembayaran &amp; status bayar seluruh tim
                    </div>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 whitespace-nowrap shrink-0">
                  <span className="hidden sm:inline">Buka</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                </div>
              </button>

              {/* 4. JADWAL SHIFT & ALARM LIVE */}
              <button
                type="button"
                onClick={() => openMenuHub('jadwal')}
                className="group w-full bg-[#111827] border border-slate-800 hover:border-amber-500/80 rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-amber-950/60 text-amber-400 border border-amber-800/50 flex items-center justify-center shrink-0">
                    <CalendarClock className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold text-slate-100 group-hover:text-amber-400 transition">
                      Jadwal Shift &amp; Alarm Live
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">
                      Atur jadwal Minggu 1 &amp; 2, suara alarm live &amp; tukar shift tim
                    </div>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 whitespace-nowrap shrink-0">
                  <span className="hidden sm:inline">Buka</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                </div>
              </button>

              {/* REWARD & PUNISHMENT PENJUALAN */}
              <button
                type="button"
                onClick={() => openMenuHub('hadiah')}
                className="group w-full bg-[#111827] border border-slate-800 hover:border-amber-500/80 rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-amber-950/60 text-amber-400 border border-amber-800/50 flex items-center justify-center shrink-0">
                    <Gift className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm sm:text-base font-bold text-slate-100 group-hover:text-amber-400 transition">
                        Reward &amp; Punishment ({rewardStats.targetLabel})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                          rewardStats.lockedForNonOwner
                            ? 'bg-amber-950/70 border-amber-700/60 text-amber-300'
                            : 'bg-emerald-950/70 border-emerald-700/60 text-emerald-300'
                        }`}
                      >
                        {rewardStats.lockedForNonOwner ? 'Terkunci' : 'Terbuka'}
                      </span>
                      {rewardStats.unclaimedCount > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                          {rewardStats.unclaimedCount} Siap Diundi
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">
                      Mode Trial, target pcs/omzet, roulette hadiah &amp; punishment, serta setting lock/unlock
                    </div>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 whitespace-nowrap shrink-0">
                  <span className="hidden sm:inline">Buka</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                </div>
              </button>

              {/* 5. MENU TOKO & KEUANGAN */}
              <button
                type="button"
                onClick={() => openMenuHub(null)}
                className="group w-full bg-[#111827] border border-slate-800 hover:border-blue-500 rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-slate-800 text-cyan-400 border border-slate-700 flex items-center justify-center shrink-0">
                    <LayoutGrid className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm sm:text-base font-bold text-slate-100 group-hover:text-blue-400 transition">
                      Menu Toko &amp; Keuangan
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">
                      Manajemen Tim, Modal &amp; Stok Ball, Steam &amp; Sortir, Daftar Ball, Laba Rugi, Cashflow, Chat
                    </div>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 whitespace-nowrap shrink-0">
                  <span className="hidden sm:inline">Buka</span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                </div>
              </button>
            </section>
          </div>
        )}

        {/* INPUT MENU */}
        {section === 'input' && inputViewMode === 'menu' && (
          <section aria-labelledby="owner-heading-input-page" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 id="owner-heading-input-page" className="text-lg sm:text-xl font-extrabold text-slate-100">
                  Menu Input
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Pilih jenis input data operasional toko
                </p>
              </div>
              <span className="text-xs font-medium text-slate-400 shrink-0">Owner</span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              {inputMenuButtons.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => openInputTab(item.key)}
                    className="group bg-[#111827] border border-slate-800 hover:border-blue-500 rounded-2xl p-4 text-left transition cursor-pointer flex flex-col justify-between gap-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.accentClass}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <PlusCircle className="w-4 h-4 text-slate-600 group-hover:text-blue-400 transition shrink-0" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-100 group-hover:text-blue-400 transition">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 leading-snug">
                        {item.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* INPUT FORM */}
        {section === 'input' && inputViewMode === 'form' && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={openInputMenu}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#111827] border border-slate-800 hover:border-blue-500 text-xs font-semibold text-slate-200 hover:text-blue-400 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Semua Menu Input</span>
            </button>

            <EmployeeInputViews
              activeSubTab={inputSubTab}
              onChangeSubTab={(tab) => {
                clearEditing();
                setInputSubTab(tab);
              }}
              currentUser={currentUser}
              onNotify={onNotify}
              onDoneNavigateToData={(dataTab) => {
                clearEditing();
                openDataTab(dataTab);
              }}
              editingAttendance={editingAttendance}
              editingSale={editingSale}
              editingInventory={editingInventory}
              editingMeasurement={editingMeasurement}
              onClearEditing={clearEditing}
              theme="dark"
            />
          </div>
        )}

        {/* DATA MENU */}
        {section === 'data' && dataViewMode === 'menu' && (
          <section aria-labelledby="owner-heading-data-page" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 id="owner-heading-data-page" className="text-lg sm:text-xl font-extrabold text-slate-100">
                  Menu Data
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Semua data operasional toko
                </p>
              </div>
              <span className="text-xs font-medium text-slate-400 shrink-0">Owner</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {dataMenuButtons.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => openDataTab(item.key)}
                    className="group bg-[#111827] border border-slate-800 hover:border-blue-500 rounded-2xl px-4 py-3.5 text-left transition cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.accentClass}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-100 group-hover:text-blue-400 transition truncate">
                          {item.title}
                        </div>
                        <div className="text-xs text-slate-400 truncate mt-0.5">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-blue-400 group-hover:translate-x-0.5 transition shrink-0" />
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* DATA DETAIL */}
        {section === 'data' && dataViewMode === 'detail' && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={openDataMenu}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#111827] border border-slate-800 hover:border-blue-500 text-xs font-semibold text-slate-200 hover:text-blue-400 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Semua Menu Data</span>
            </button>

            <EmployeeDataViews
              activeSubTab={dataSubTab}
              onChangeSubTab={setDataSubTab}
              currentUser={currentUser}
              onNotify={onNotify}
              onGoToInput={(tab) => openInputTab(tab)}
              onEditAttendance={(att) => {
                clearEditing();
                setEditingAttendance(att);
                setInputSubTab('kehadiran');
                setInputViewMode('form');
                setSection('input');
              }}
              onEditSale={(sale) => {
                clearEditing();
                setEditingSale(sale);
                setInputSubTab('penjualan');
                setInputViewMode('form');
                setSection('input');
              }}
              onEditInventory={(ball) => {
                clearEditing();
                setEditingInventory(ball);
                setInputSubTab('stok');
                setInputViewMode('form');
                setSection('input');
              }}
              onEditMeasurement={(rec) => {
                const targetTab: EmployeeInputSubTab =
                  rec.processType === 'steam'
                    ? 'steam'
                    : rec.processType === 'bongkar_ball'
                    ? 'bongkar_ball'
                    : 'pengukuran';
                clearEditing();
                setEditingMeasurement(rec);
                setInputSubTab(targetTab);
                setInputViewMode('form');
                setSection('input');
              }}
              theme="dark"
            />
          </div>
        )}

        {/* GAJI */}
        {section === 'gaji' && (
          <Suspense fallback={<ModuleSpinner />}>
            <GajiView
              currentUser={currentUser}
              onBackToDashboard={openHome}
              onNotify={onNotify}
            />
          </Suspense>
        )}

        {/* MENU TOKO & KEUANGAN */}
        {section === 'menu' && !storeModule && (
          <section aria-labelledby="owner-heading-menu-page" className="space-y-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 id="owner-heading-menu-page" className="text-lg sm:text-xl font-extrabold text-slate-100">
                  Menu Toko &amp; Keuangan
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                  Kelola tim, analisis profit, keuangan toko, dan informasi
                </p>
              </div>
              <span className="text-xs font-medium text-slate-400 shrink-0">Owner</span>
            </div>

            {storeMenuGroups.map((group) => (
              <div key={group.groupTitle} className="space-y-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {group.groupTitle}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => openMenuHub(item.key)}
                        className="group bg-[#111827] border border-slate-800 hover:border-blue-500 rounded-2xl px-4 py-3.5 text-left transition cursor-pointer flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.accentClass}`}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-100 group-hover:text-blue-400 transition truncate">
                              {item.title}
                            </div>
                            <div className="text-xs text-slate-400 truncate mt-0.5">
                              {item.subtitle}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-blue-400 group-hover:translate-x-0.5 transition shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* ACTIVE STORE SUB-MODULE */}
        {section === 'menu' && storeModule && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => openMenuHub(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#111827] border border-slate-800 hover:border-blue-500 text-xs font-semibold text-slate-200 hover:text-blue-400 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Semua Menu Toko</span>
            </button>

            <Suspense fallback={<ModuleSpinner />}>
              {storeModule === 'role' && (
                <RoleManagementView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'modalstok' && (
                <ModalStokView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'steamsortir' && (
                <SteamSortirView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'ball' && (
                <DaftarBallView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'admin' && (
                <AdminShopeeView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'topup' && (
                <TopupSaldoHubView
                  currentUser={currentUser}
                  onNavigate={handlePortalNavigate}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'topup-input' && (
                <TopupSaldoInputView
                  currentUser={currentUser}
                  editId={topupEditId}
                  onNavigate={handlePortalNavigate}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'topup-riwayat' && (
                <TopupSaldoRiwayatView
                  currentUser={currentUser}
                  onNavigate={handlePortalNavigate}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'statistik' && (
                <StatistikView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                />
              )}
              {storeModule === 'return' && (
                <ReturnView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'labarugi' && (
                <LabaRugiView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                />
              )}
              {storeModule === 'performa' && (
                <IndexPerformaView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'paket' && (
                <KalkulasiPaketView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'cashflow' && (
                <CashflowView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'lababersih' && (
                <LabaBersihView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                />
              )}
              {storeModule === 'personal' && (
                <PersonalFinanceView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'pengumuman' && (
                <PengumumanView
                  currentUser={currentUser}
                  onNavigate={handlePortalNavigate}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'chat' && (
                <LiveChatView
                  currentUser={currentUser}
                  onNavigate={handlePortalNavigate}
                  onNotify={onNotify}
                  initialContactId={directChatContactId}
                />
              )}
              {storeModule === 'kontak' && (
                <ContactListView
                  currentUser={currentUser}
                  onNavigate={handlePortalNavigate}
                  onStartDirectChat={(contactId) => {
                    setDirectChatContactId(contactId);
                    openMenuHub('chat');
                  }}
                  onNotify={onNotify}
                />
              )}
              {storeModule === 'dev' && (
                <DeveloperMonitorView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={(msg, type) => onNotify(msg, type)}
                />
              )}
              {storeModule === 'jadwal' && (
                <JadwalShiftView
                  currentUser={currentUser}
                  onNotify={onNotify}
                  theme="dark"
                  onTestAlarm={onTestLiveAlarm}
                />
              )}
              {storeModule === 'hadiah' && (
                <SalesRewardView
                  currentUser={currentUser}
                  onBackToDashboard={() => openMenuHub(null)}
                  onNotify={onNotify}
                />
              )}
            </Suspense>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi Utama Owner"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-[#0B0F17]/95 backdrop-blur-sm border-t border-slate-800 grid grid-cols-5"
      >
        {(
          [
            { key: 'home', label: 'Beranda', icon: Home },
            { key: 'input', label: 'Input', icon: PlusCircle },
            { key: 'data', label: 'Data', icon: Database },
            { key: 'gaji', label: 'Gaji', icon: Wallet },
            { key: 'menu', label: 'Toko', icon: LayoutGrid },
          ] as {
            key: OwnerPortalSection;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
          }[]
        ).map((item) => {
          const Icon = item.icon;
          const isActive = section === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                if (item.key === 'home') openHome();
                else if (item.key === 'input') openInputMenu();
                else if (item.key === 'data') openDataMenu();
                else if (item.key === 'gaji') openGajiSection();
                else openMenuHub(null);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition cursor-pointer ${
                isActive ? 'text-blue-400' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Top-Right Global Notification Inbox Modal */}
      <NotificationInboxModal
        isOpen={showInboxModal}
        onClose={() => setShowInboxModal(false)}
        currentUser={currentUser}
        theme="dark"
        onNotify={onNotify}
        onOpenJadwal={() => openMenuHub('jadwal')}
        onOpenPengumuman={() => openMenuHub('pengumuman')}
        onOpenSwapConfirm={(swap) => setInboxSwapConfirm(swap)}
        onOpenAssistenVerify={onOpenAssistenVerificationModal}
        onOpenInvalidAttendance={onOpenInvalidAttendanceModal}
      />

      {/* Shift Swap Confirmation from Inbox */}
      <ShiftSwapConfirmationModal
        isOpen={Boolean(inboxSwapConfirm)}
        swapRequest={inboxSwapConfirm}
        currentUser={currentUser}
        variant="dark"
        onApprove={(swapId, responseNote) => {
          const res = StorageService.respondToShiftSwapRequest({
            storeId,
            swapId,
            status: 'approved',
            responderUserId: currentUser.id,
            responderName: currentUser.name || currentUser.username,
            responseNote,
          });
          if (res.request) {
            const latestSwaps = StorageService.getShiftSwapRequests(storeId).filter(
              (r) => r.status === 'approved'
            );
            SoundFx.playSuccessSound();
            onNotify(
              'Tukar jadwal sementara disetujui! Jadwal otomatis kembali ke asli setelah selesai.',
              'success'
            );
            alarmPushService.syncAlarmStateToServiceWorker(
              storeId,
              res.schedule || StorageService.getShiftSchedule(storeId),
              currentUser,
              latestSwaps
            );
          }
          setInboxSwapConfirm(null);
        }}
        onReject={(swapId, responseNote) => {
          const res = StorageService.respondToShiftSwapRequest({
            storeId,
            swapId,
            status: 'rejected',
            responderUserId: currentUser.id,
            responderName: currentUser.name || currentUser.username,
            responseNote,
          });
          if (res.request) {
            SoundFx.playRobotErrorSound();
            onNotify('Pengajuan tukar jadwal ditolak.', 'info');
          }
          setInboxSwapConfirm(null);
        }}
        onClose={() => setInboxSwapConfirm(null)}
      />

      {/* Owner-only Daily Report to WhatsApp Group Modal */}
      {currentUser.isOwner && (
        <OwnerDailyReportModal
          isOpen={showDailyReportModal}
          onClose={() => setShowDailyReportModal(false)}
          storeId={storeId}
          storeName={currentUser.storeName}
          ownerName={currentUser.name || currentUser.username}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
