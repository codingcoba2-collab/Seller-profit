import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  AttendanceRecord,
  CurrentUser,
  SalesRecord,
  ShiftSwapRequest,
  SteamSortirRecord,
  StoreAnnouncement,
} from '../../types';
import { StorageService } from '../../services/storage';
import { SoundFx } from '../../services/soundFx';
import { alarmPushService } from '../../services/alarmPushService';
import { HeaderInboxButton, NotificationInboxModal } from '../../components/NotificationInboxModal';
import { ShiftSwapConfirmationModal } from '../../components/ShiftSwapConfirmationModal';
import { resolveCurrentEmployeeProfile } from '../../utils/employeeSalary';
import { formatSalesRewardTargetLabel } from '../../utils/salesReward';
import {
  PendingAssistenVerificationItem,
  findPendingAssistenVerifications,
} from '../../utils/attendanceAudit';
import {
  getEmployeePermissions,
  isOwnEmployeeRecord,
  isRecordInputtedByUser,
} from '../../utils/employeePermissions';
import {
  formatDateIndo,
  getTodayString,
  roleLabels,
} from '../../utils/formatters';
import {
  EmployeeInputSubTab,
  EmployeeInputViews,
} from './EmployeeInputViews';
import {
  EmployeeDataSubTab,
  EmployeeDataViews,
} from './EmployeeDataViews';
import { EmployeeGajiView } from './EmployeeGajiView';
import { JadwalShiftView } from '../JadwalShiftView';
import {
  doesUserMatchStaffName,
  getEffectiveSlotsForDate,
  resolveActiveWeek,
} from '../../utils/shiftSchedule';
import {
  ArrowLeft,
  BarChart3,
  CalendarCheck,
  CalendarClock,
  ChevronRight,
  Database,
  Download,
  Flame,
  Gift,
  GraduationCap,
  Home,
  Lock,
  LogOut,
  Megaphone,
  PackageOpen,
  PlusCircle,
  RefreshCw,
  Ruler,
  ShieldQuestion,
  TrendingUp,
  Unlock,
  User,
  Wallet,
} from 'lucide-react';

const SalesRewardView = lazy(() =>
  import('../SalesRewardView').then((m) => ({ default: m.SalesRewardView }))
);

export type PortalSection = 'home' | 'input' | 'data' | 'gaji' | 'jadwal' | 'hadiah';

export interface EmployeeExternalNavRequest {
  id: number;
  section: PortalSection;
}

interface EmployeePortalViewProps {
  currentUser: CurrentUser;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onOpenProfile: () => void;
  onOpenLogout: () => void;
  onOpenInstallGuide?: () => void;
  onOpenUpdateModal?: () => void;
  externalNav?: EmployeeExternalNavRequest | null;
}

export const EmployeePortalView: React.FC<EmployeePortalViewProps> = ({
  currentUser,
  onNotify,
  onOpenProfile,
  onOpenLogout,
  onOpenInstallGuide,
  onOpenUpdateModal,
  externalNav,
}) => {
  const storeId = currentUser.storeId;
  const todayStr = getTodayString();

  const [section, setSection] = useState<PortalSection>('home');
  const [inputViewMode, setInputViewMode] = useState<'menu' | 'form'>('menu');
  const [dataViewMode, setDataViewMode] = useState<'menu' | 'detail'>('menu');
  const [inputSubTab, setInputSubTab] = useState<EmployeeInputSubTab>('kehadiran');
  const [dataSubTab, setDataSubTab] = useState<EmployeeDataSubTab>('kehadiran');

  const [editingAttendance, setEditingAttendance] = useState<AttendanceRecord | null>(null);
  const [editingSale, setEditingSale] = useState<SalesRecord | null>(null);
  const [editingMeasurement, setEditingMeasurement] = useState<SteamSortirRecord | null>(null);

  const [announcements, setAnnouncements] = useState<StoreAnnouncement[]>(() =>
    StorageService.getActiveAnnouncements(storeId)
  );
  const [showInboxModal, setShowInboxModal] = useState(false);
  const [inboxSwapConfirm, setInboxSwapConfirm] = useState<ShiftSwapRequest | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const refresh = () => {
      setAnnouncements(StorageService.getActiveAnnouncements(storeId));
      setRefreshTick((t) => t + 1);
    };
    refresh();
    const unsub = StorageService.subscribe(refresh);
    return () => unsub();
  }, [storeId]);

  useEffect(() => {
    if (!externalNav) return;
    clearEditing();
    setSection(externalNav.section);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [externalNav]);

  const employeeProfile = useMemo(
    () => resolveCurrentEmployeeProfile(currentUser),
    [currentUser, refreshTick]
  );

  const myPendingVerifications = useMemo<PendingAssistenVerificationItem[]>(() => {
    const allPending = findPendingAssistenVerifications({
      attendance: StorageService.getAttendance(storeId),
      steamSortirLogs: StorageService.getSteamSortir(storeId),
      employees: StorageService.getEmployees(storeId),
    });
    return allPending.filter((item) =>
      isOwnEmployeeRecord(currentUser, employeeProfile, item.employeeId, item.employeeName)
    );
  }, [storeId, currentUser, employeeProfile, refreshTick]);

  const permissions = useMemo(
    () => getEmployeePermissions(currentUser),
    [currentUser]
  );

  const roleText = useMemo(() => {
    const roles = currentUser.roles?.length ? currentUser.roles : employeeProfile.roles;
    if (!roles || roles.length === 0) return 'Pegawai Toko';
    return roles.map((r) => roleLabels[r] || r).join(' · ');
  }, [currentUser.roles, employeeProfile.roles]);

  const clearEditing = () => {
    setEditingAttendance(null);
    setEditingSale(null);
    setEditingMeasurement(null);
  };

  const openInputMenu = () => {
    clearEditing();
    setInputViewMode('menu');
    setSection('input');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openInputTab = (tab: EmployeeInputSubTab) => {
    if (!permissions.allowedInputTabs.includes(tab)) {
      onNotify('Peran Anda hanya dapat mengakses menu input yang diizinkan.', 'error');
      return;
    }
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
    if (!permissions.allowedDataTabs.includes(tab)) {
      onNotify('Peran Anda hanya dapat mengakses data yang diizinkan.', 'error');
      return;
    }
    setDataSubTab(tab);
    setDataViewMode('detail');
    setSection('data');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openGajiSection = () => {
    setSection('gaji');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openJadwalSection = () => {
    clearEditing();
    setSection('jadwal');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const openHadiahSection = () => {
    clearEditing();
    setSection('hadiah');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const rewardMenuConfig = useMemo(
    () => StorageService.getSalesRewardConfig(storeId),
    [storeId, refreshTick]
  );

  const scheduleSummary = useMemo(() => {
    const sched = StorageService.getShiftSchedule(storeId);
    const swaps = StorageService.getShiftSwapRequests(storeId);
    const activeWeek = resolveActiveWeek(sched);
    const effectiveToday = getEffectiveSlotsForDate(sched, swaps, new Date());
    const todayMySlots = effectiveToday.filter(
      (s) =>
        !s.isLibur &&
        (doesUserMatchStaffName(currentUser, s.primaryStaffName, s.primaryEmployeeId) ||
          Boolean(
            s.adminStaffName &&
              doesUserMatchStaffName(currentUser, s.adminStaffName, s.adminEmployeeId)
          ))
    );
    return {
      activeWeek,
      todayMySlots,
    };
  }, [storeId, currentUser, refreshTick]);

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
      subtitle: 'Absen & jam kerja',
      icon: CalendarCheck,
      accentClass: 'bg-blue-50 text-blue-600',
    },
    {
      key: 'penjualan',
      title: 'Penjualan',
      subtitle: 'Omzet, paket & pcs',
      icon: TrendingUp,
      accentClass: 'bg-emerald-50 text-emerald-600',
    },
    {
      key: 'steam',
      title: 'Input Steam',
      subtitle: 'Proses steam & finishing',
      icon: Flame,
      accentClass: 'bg-orange-50 text-orange-600',
    },
    {
      key: 'bongkar_ball',
      title: 'Input Bongkar Ball',
      subtitle: 'Bongkar ball & isi pcs',
      icon: PackageOpen,
      accentClass: 'bg-violet-50 text-violet-600',
    },
    {
      key: 'pengukuran',
      title: 'Pengukuran',
      subtitle: 'Barang diukur & QC',
      icon: Ruler,
      accentClass: 'bg-indigo-50 text-indigo-600',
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
      subtitle: 'Lihat riwayat absen & jam kerja',
      icon: CalendarCheck,
      accentClass: 'bg-blue-50 text-blue-600',
    },
    {
      key: 'penjualan',
      title: 'Omzet dan Pcs Terjual',
      subtitle: 'Lihat rekap penjualan & bulanan',
      icon: BarChart3,
      accentClass: 'bg-emerald-50 text-emerald-600',
    },
    {
      key: 'steam',
      title: 'Data Steam',
      subtitle: 'Lihat hasil pengerjaan steam & finishing',
      icon: Flame,
      accentClass: 'bg-orange-50 text-orange-600',
    },
    {
      key: 'bongkar_ball',
      title: 'Data Bongkar Ball',
      subtitle: 'Lihat riwayat bongkar ball & isi pcs',
      icon: PackageOpen,
      accentClass: 'bg-violet-50 text-violet-600',
    },
    {
      key: 'pengukuran',
      title: 'Total Barang yang Diukur',
      subtitle: 'Lihat semua data barang diukur, layak & reject',
      icon: Ruler,
      accentClass: 'bg-indigo-50 text-indigo-600',
    },
  ];

  const initials = (currentUser.name || currentUser.username || 'P')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="employee-portal-shell min-h-screen flex flex-col bg-[#F6F8FB] text-slate-900 overflow-x-hidden">
      {/* Top Bar (Clean 3-zone header) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Left Zone */}
          <div className="flex items-center gap-2.5 min-w-0">
            {section !== 'home' ? (
              <button
                type="button"
                onClick={() => {
                  clearEditing();
                  setSection('home');
                  window.scrollTo({ top: 0, behavior: 'instant' });
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-100 transition whitespace-nowrap shrink-0 cursor-pointer"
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
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {currentUser.storeName || 'Ruang Kerja Pegawai'}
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
                { key: 'jadwal', label: 'Jadwal' },
                { key: 'gaji', label: 'Gaji' },
              ] as { key: PortalSection; label: string }[]
            ).map((nav) => {
              const isActive = section === nav.key;
              return (
                <button
                  key={nav.key}
                  type="button"
                  onClick={() => {
                    if (nav.key === 'home') {
                      clearEditing();
                      setSection('home');
                      window.scrollTo({ top: 0, behavior: 'instant' });
                      return;
                    }
                    if (nav.key === 'input') {
                      openInputMenu();
                      return;
                    }
                    if (nav.key === 'data') {
                      openDataMenu();
                      return;
                    }
                    if (nav.key === 'jadwal') {
                      openJadwalSection();
                      return;
                    }
                    openGajiSection();
                  }}
                  className={`px-3.5 py-2 text-sm font-semibold transition whitespace-nowrap shrink-0 cursor-pointer border-b-2 inline-flex items-center gap-1.5 ${
                    isActive
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{nav.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Zone */}
          <div className="flex items-center gap-2 shrink-0">
            <HeaderInboxButton
              storeId={storeId}
              currentUser={currentUser}
              theme="light"
              onClick={() => setShowInboxModal(true)}
            />

            {onOpenUpdateModal && (
              <button
                type="button"
                onClick={onOpenUpdateModal}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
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
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 transition whitespace-nowrap shrink-0 cursor-pointer"
                title="Pasang Aplikasi"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Aplikasi</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition text-left cursor-pointer max-w-[150px] sm:max-w-[200px]"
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
                <User className="w-4 h-4 text-slate-500 shrink-0" />
              )}
              <span className="text-xs font-semibold text-slate-800 truncate">
                {currentUser.name || currentUser.username}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenLogout}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 text-slate-600 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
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
                <p className="text-xs font-semibold text-blue-600">
                  {formatDateIndo(todayStr)}
                </p>
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight mt-0.5">
                  Halo, {currentUser.name || currentUser.username}
                </h1>
              </div>
              <p className="text-xs sm:text-sm text-slate-500">{roleText}</p>
            </div>

            {/* Training Role Info Banner */}
            {(currentUser.roles?.includes('training') || employeeProfile.roles?.includes('training')) && (
              <div className="bg-orange-50 border border-orange-200 rounded-2xl px-4 py-3 flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0 mt-0.5">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-orange-900">
                    Akun Role Training Aktif
                  </div>
                  <p className="text-xs text-orange-700 mt-0.5 leading-relaxed">
                    {employeeProfile.trainingTraineeName || employeeProfile.trainingTrainerName
                      ? `Calon Pegawai: ${employeeProfile.trainingTraineeName || '-'} • Trainer / a.n.: ${employeeProfile.trainingTrainerName || '-'}`
                      : 'Saat mencatat Kehadiran, isi nama calon pegawai yang ditraining serta nama trainer pendamping agar muncul di rincian.'}
                  </p>
                </div>
              </div>
            )}

            {/* Pending Owner Verification Banner for Assistant */}
            {myPendingVerifications.length > 0 && (
              <div className="bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3 flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldQuestion className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-amber-900">
                    {myPendingVerifications.length} Kehadiran Assisten Menunggu Verifikasi Owner
                  </div>
                  <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                    Kehadiran Anda bersamaan dengan aktivitas Steam/Pengukuran pada tanggal{' '}
                    <strong>{myPendingVerifications.map((i) => formatDateIndo(i.date)).join(', ')}</strong>. Gaji kehadiran akan otomatis terhitung setelah Owner mengonfirmasi.
                  </p>
                </div>
              </div>
            )}

            {/* Optional Store Announcement */}
            {latestAnnouncement && (
              <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 mt-0.5">
                  <Megaphone className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900">
                    {latestAnnouncement.title}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {latestAnnouncement.content}
                  </p>
                </div>
              </div>
            )}

            {/* BERANDA HANYA MENAMPILKAN 3 MENU UTAMA: INPUT, DATA, GAJI */}
            {(() => {
              const visibleInputButtons = inputMenuButtons.filter((b) =>
                permissions.allowedInputTabs.includes(b.key)
              );
              const visibleDataButtons = dataMenuButtons.filter((b) =>
                permissions.allowedDataTabs.includes(b.key)
              );

              return (
                <section aria-label="Menu Utama Pegawai" className="space-y-3">
                  {/* 1. INPUT */}
                  <button
                    type="button"
                    onClick={openInputMenu}
                    className="group w-full bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <PlusCircle className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-blue-600 transition">
                          Input
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {visibleInputButtons.map((b) => b.title).join(', ')}
                        </div>
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 whitespace-nowrap shrink-0">
                      <span className="hidden sm:inline">Buka</span>
                      <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                    </div>
                  </button>

                  {/* 2. DATA */}
                  <button
                    type="button"
                    onClick={openDataMenu}
                    className="group w-full bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                        <Database className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-blue-600 transition">
                          Data
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {visibleDataButtons.map((b) => b.title).join(', ')}
                        </div>
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 whitespace-nowrap shrink-0">
                      <span className="hidden sm:inline">Buka</span>
                      <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                    </div>
                  </button>

                  {/* 3. GAJI */}
                  <button
                    type="button"
                    onClick={openGajiSection}
                    className="group w-full bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <Wallet className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-blue-600 transition">
                          Gaji
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Buka halaman untuk melihat total gaji, insentif, dan status pembayaran Anda
                        </div>
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 whitespace-nowrap shrink-0">
                      <span className="hidden sm:inline">Buka</span>
                      <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                    </div>
                  </button>

                  {/* 4. JADWAL SHIFT & TUKAR JADWAL */}
                  <button
                    type="button"
                    onClick={openJadwalSection}
                    className="group w-full bg-white border border-slate-200 hover:border-amber-500 hover:shadow-sm rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
                        <CalendarClock className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-amber-600 transition">
                          Jadwal Shift
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {scheduleSummary.todayMySlots.length > 0
                            ? `Minggu ${scheduleSummary.activeWeek} • Hari ini Anda shift ${scheduleSummary.todayMySlots
                                .map((s) => s.shift.toUpperCase())
                                .join(', ')}`
                            : `Minggu ${scheduleSummary.activeWeek} • Cek jadwal shift, alarm live & ajukan tukar jadwal`}
                        </div>
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 whitespace-nowrap shrink-0">
                      <span className="hidden sm:inline">Buka</span>
                      <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                    </div>
                  </button>

                  {/* 5. REWARD & PUNISHMENT PENJUALAN (LOCK/UNLOCK OLEH OWNER) */}
                  {rewardMenuConfig.lockedForNonOwner ? (
                    <button
                      type="button"
                      onClick={() => {
                        SoundFx.playRobotErrorSound();
                        onNotify(
                          'Menu Reward & Punishment saat ini dikunci oleh Owner.',
                          'info'
                        );
                      }}
                      className="w-full bg-slate-100/80 border border-slate-200 rounded-2xl px-4 py-4 text-left transition cursor-not-allowed flex items-center justify-between gap-4 opacity-80"
                      aria-disabled="true"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-slate-200 text-slate-500 border border-slate-300 flex items-center justify-center shrink-0 relative">
                          <Gift className="w-5 h-5" />
                          <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-amber-500 text-white flex items-center justify-center shadow">
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm sm:text-base font-bold text-slate-600">
                              Reward &amp; Punishment ({formatSalesRewardTargetLabel(rewardMenuConfig)})
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold uppercase">
                              <Lock className="w-2.5 h-2.5" />
                              Terkunci
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 truncate">
                            Fitur masih terkunci oleh Owner
                          </div>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 whitespace-nowrap shrink-0">
                        <Lock className="w-4 h-4" />
                      </div>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={openHadiahSection}
                      className="group w-full bg-white border border-slate-200 hover:border-amber-500 hover:shadow-sm rounded-2xl px-4 py-4 text-left transition cursor-pointer flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
                          <Gift className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-amber-600 transition">
                              Reward &amp; Punishment ({formatSalesRewardTargetLabel(rewardMenuConfig)})
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase">
                              <Unlock className="w-2.5 h-2.5" />
                              Terbuka
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 truncate">
                            Putar roulette hadiah saat target tercapai atau punishment jika belum terpenuhi
                          </div>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 whitespace-nowrap shrink-0">
                        <span className="hidden sm:inline">Buka</span>
                        <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                      </div>
                    </button>
                  )}
                </section>
              );
            })()}
          </div>
        )}

        {section === 'input' && inputViewMode === 'menu' && (
          <section aria-labelledby="heading-input-page" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 id="heading-input-page" className="text-lg sm:text-xl font-extrabold text-slate-900">
                  Menu Input
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Pilih jenis input data sesuai akses role Anda
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500 shrink-0">
                {roleText}
              </span>
            </div>

            {(() => {
              const visibleInputButtons = inputMenuButtons.filter((b) =>
                permissions.allowedInputTabs.includes(b.key)
              );
              const gridCols =
                visibleInputButtons.length === 1
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : visibleInputButtons.length === 2
                  ? 'grid-cols-2'
                  : visibleInputButtons.length === 3
                  ? 'grid-cols-2 sm:grid-cols-3'
                  : 'grid-cols-2 lg:grid-cols-4';
              return (
                <div className={`grid ${gridCols} gap-3`}>
                  {visibleInputButtons.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => openInputTab(item.key)}
                        className="group bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm rounded-2xl p-4 text-left transition cursor-pointer flex flex-col justify-between gap-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.accentClass}`}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <PlusCircle className="w-4 h-4 text-slate-300 group-hover:text-blue-600 transition shrink-0" />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 leading-snug">
                            {item.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })()}
          </section>
        )}

        {section === 'input' && inputViewMode === 'form' && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={openInputMenu}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-blue-400 text-xs font-semibold text-slate-700 hover:text-blue-600 transition cursor-pointer"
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
              editingMeasurement={editingMeasurement}
              onClearEditing={clearEditing}
            />
          </div>
        )}

        {section === 'data' && dataViewMode === 'menu' && (
          <section aria-labelledby="heading-data-page" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 id="heading-data-page" className="text-lg sm:text-xl font-extrabold text-slate-900">
                  Menu Data
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  {permissions.canViewAllData
                    ? 'Semua data toko'
                    : permissions.isTraining && !permissions.isOwner
                    ? 'Kehadiran Anda & data penjualan (lihat saja)'
                    : permissions.canViewSalesData
                    ? 'Data penjualan & inputan Anda'
                    : 'Hanya data yang Anda inputkan'}
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500 shrink-0">
                {roleText}
              </span>
            </div>

            {(() => {
              const visibleDataButtons = dataMenuButtons.filter((b) =>
                permissions.allowedDataTabs.includes(b.key)
              );
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {visibleDataButtons.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => openDataTab(item.key)}
                        className="group bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm rounded-2xl px-4 py-3.5 text-left transition cursor-pointer flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.accentClass}`}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition truncate">
                              {item.title}
                            </div>
                            <div className="text-xs text-slate-500 truncate mt-0.5">
                              {item.subtitle}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition shrink-0" />
                      </button>
                    );
                  })}
                </div>
              );
            })()}
          </section>
        )}

        {section === 'data' && dataViewMode === 'detail' && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={openDataMenu}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-blue-400 text-xs font-semibold text-slate-700 hover:text-blue-600 transition cursor-pointer"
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
                if (!permissions.canEditAttendance) {
                  onNotify('Anda tidak memiliki izin untuk mengubah data kehadiran.', 'error');
                  return;
                }
                if (
                  permissions.canOnlySelfAttendance &&
                  !isOwnEmployeeRecord(currentUser, employeeProfile, att.employeeId, att.employeeName)
                ) {
                  onNotify('Kehadiran hanya dapat diubah untuk data milik Anda sendiri.', 'error');
                  return;
                }
                clearEditing();
                setEditingAttendance(att);
                setInputSubTab('kehadiran');
                setInputViewMode('form');
                setSection('input');
              }}
              onEditSale={(sale) => {
                if (!permissions.canEditSales) {
                  onNotify('Hanya Admin yang dapat mengubah data penjualan.', 'error');
                  return;
                }
                clearEditing();
                setEditingSale(sale);
                setInputSubTab('penjualan');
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

                const canEditTarget =
                  targetTab === 'steam'
                    ? permissions.canEditSteam
                    : targetTab === 'bongkar_ball'
                    ? permissions.canEditBongkarBall
                    : permissions.canEditMeasurement;

                if (!canEditTarget) {
                  onNotify('Peran Anda tidak memiliki izin untuk mengubah data ini.', 'error');
                  return;
                }
                if (!permissions.canViewAllData && !isRecordInputtedByUser(currentUser, employeeProfile, rec, false)) {
                  onNotify('Anda hanya dapat mengubah data yang Anda inputkan sendiri.', 'error');
                  return;
                }
                clearEditing();
                setEditingMeasurement(rec);
                setInputSubTab(targetTab);
                setInputViewMode('form');
                setSection('input');
              }}
            />
          </div>
        )}

        {section === 'gaji' && <EmployeeGajiView currentUser={currentUser} />}

        {section === 'jadwal' && (
          <JadwalShiftView
            currentUser={currentUser}
            onNotify={onNotify}
            theme="light"
          />
        )}

        {section === 'hadiah' && (
          <Suspense
            fallback={
              <div className="py-16 text-center text-xs font-semibold text-slate-500">
                Memuat Roulette Reward &amp; Punishment...
              </div>
            }
          >
            <SalesRewardView
              currentUser={currentUser}
              onBackToDashboard={() => {
                clearEditing();
                setSection('home');
                window.scrollTo({ top: 0, behavior: 'instant' });
              }}
              onNotify={onNotify}
            />
          </Suspense>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi Utama Pegawai"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white border-t border-slate-200 grid grid-cols-5"
      >
        {(
          [
            { key: 'home', label: 'Beranda', icon: Home },
            { key: 'input', label: 'Input', icon: PlusCircle },
            { key: 'data', label: 'Data', icon: Database },
            { key: 'jadwal', label: 'Jadwal', icon: CalendarClock },
            { key: 'gaji', label: 'Gaji', icon: Wallet },
          ] as {
            key: PortalSection;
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
                if (item.key === 'home') {
                  clearEditing();
                  setSection('home');
                  window.scrollTo({ top: 0, behavior: 'instant' });
                  return;
                }
                if (item.key === 'input') {
                  openInputMenu();
                  return;
                }
                if (item.key === 'data') {
                  openDataMenu();
                  return;
                }
                if (item.key === 'jadwal') {
                  openJadwalSection();
                  return;
                }
                openGajiSection();
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition cursor-pointer ${
                isActive ? 'text-blue-600' : 'text-slate-500 hover:text-slate-900'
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
        theme="light"
        onNotify={onNotify}
        onOpenJadwal={openJadwalSection}
        onOpenSwapConfirm={(swap) => setInboxSwapConfirm(swap)}
      />

      {/* Shift Swap Confirmation from Inbox */}
      <ShiftSwapConfirmationModal
        isOpen={Boolean(inboxSwapConfirm)}
        swapRequest={inboxSwapConfirm}
        currentUser={currentUser}
        variant="light"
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
        onCancelRequest={(swapId) => {
          const res = StorageService.respondToShiftSwapRequest({
            storeId,
            swapId,
            status: 'cancelled',
            responderUserId: currentUser.id,
            responderName: currentUser.name || currentUser.username,
            responseNote: 'Dibatalkan oleh pengaju.',
          });
          if (res.request) {
            const latestSwaps = StorageService.getShiftSwapRequests(storeId).filter(
              (r) => r.status === 'approved'
            );
            alarmPushService.syncAlarmStateToServiceWorker(
              storeId,
              res.schedule || StorageService.getShiftSchedule(storeId),
              currentUser,
              latestSwaps
            );
            onNotify('Pengajuan tukar jadwal dibatalkan.', 'info');
          }
          setInboxSwapConfirm(null);
        }}
        onClose={() => setInboxSwapConfirm(null)}
      />
    </div>
  );
};
