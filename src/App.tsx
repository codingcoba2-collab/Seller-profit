import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { CurrentUser, ViewState } from './types';
import { StorageService } from './services/storage';
import { Navbar } from './components/Navbar';
import { InstallGuideModal } from './components/InstallGuideModal';
import { LoadingScreen } from './components/LoadingScreen';
import { ProcessingModal } from './components/ProcessingModal';
import { FloatingAssistiveNav } from './components/FloatingAssistiveNav';
import { LogoutModal } from './components/LogoutModal';
import { AppUpdatePrompt } from './components/AppUpdatePrompt';
import { UpdateAppModal } from './components/UpdateAppModal';
import { InvalidAttendanceModal } from './components/InvalidAttendanceModal';
import { AssistenVerificationModal } from './components/AssistenVerificationModal';
import { AppLogo } from './components/AppLogo';
import { SoundFx } from './services/soundFx';
import { networkService } from './services/networkService';
import { getTodayString } from './utils/formatters';
import {
  InvalidAttendanceItem,
  PendingAssistenVerificationItem,
  buildAuditSignature,
  buildPendingVerificationSignature,
  findInvalidAttendanceWithoutSales,
  findPendingAssistenVerifications,
} from './utils/attendanceAudit';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { 
  RoutePath, 
  normalizePath, 
  isRouteAllowed, 
  viewStateToPath 
} from './services/navigation';

// Primary Views (Loaded Immediately)
import { LoginView } from './views/LoginView';
import { DashboardView } from './views/DashboardView';

// Secondary Feature Views (Code-Split via React.lazy for Fast Startup and Low RAM usage)
const CategoryPageView = lazy(() => import('./views/CategoryPageView').then(m => ({ default: m.CategoryPageView })));
const RoleManagementView = lazy(() => import('./views/RoleManagementView').then(m => ({ default: m.RoleManagementView })));
const ModalStokView = lazy(() => import('./views/ModalStokView').then(m => ({ default: m.ModalStokView })));
const SteamSortirView = lazy(() => import('./views/SteamSortirView').then(m => ({ default: m.SteamSortirView })));
const DaftarBallView = lazy(() => import('./views/DaftarBallView').then(m => ({ default: m.DaftarBallView })));
const AdminShopeeView = lazy(() => import('./views/AdminShopeeView').then(m => ({ default: m.AdminShopeeView })));
const KehadiranView = lazy(() => import('./views/KehadiranView').then(m => ({ default: m.KehadiranView })));
const PenjualanView = lazy(() => import('./views/PenjualanView').then(m => ({ default: m.PenjualanView })));
const ReturnView = lazy(() => import('./views/ReturnView').then(m => ({ default: m.ReturnView })));
const GajiView = lazy(() => import('./views/GajiView').then(m => ({ default: m.GajiView })));
const LabaRugiView = lazy(() => import('./views/LabaRugiView').then(m => ({ default: m.LabaRugiView })));
const CashflowView = lazy(() => import('./views/CashflowView').then(m => ({ default: m.CashflowView })));
const LabaBersihView = lazy(() => import('./views/LabaBersihView').then(m => ({ default: m.LabaBersihView })));
const IndexPerformaView = lazy(() => import('./views/IndexPerformaView').then(m => ({ default: m.IndexPerformaView })));
const StatistikView = lazy(() => import('./views/StatistikView').then(m => ({ default: m.StatistikView })));
const PersonalFinanceView = lazy(() => import('./views/PersonalFinanceView').then(m => ({ default: m.PersonalFinanceView })));
const KalkulasiPaketView = lazy(() => import('./views/KalkulasiPaketView').then(m => ({ default: m.KalkulasiPaketView })));
const TopupSaldoHubView = lazy(() => import('./views/TopupSaldoHubView').then(m => ({ default: m.TopupSaldoHubView })));
const TopupSaldoInputView = lazy(() => import('./views/TopupSaldoInputView').then(m => ({ default: m.TopupSaldoInputView })));
const TopupSaldoRiwayatView = lazy(() => import('./views/TopupSaldoRiwayatView').then(m => ({ default: m.TopupSaldoRiwayatView })));
const LiveChatView = lazy(() => import('./views/LiveChatView').then(m => ({ default: m.LiveChatView })));
const ContactListView = lazy(() => import('./views/ContactListView').then(m => ({ default: m.ContactListView })));
const PengumumanView = lazy(() => import('./views/PengumumanView').then(m => ({ default: m.PengumumanView })));
const DeveloperMonitorView = lazy(() => import('./views/DeveloperMonitorView').then(m => ({ default: m.DeveloperMonitorView })));
const EmployeePortalView = lazy(() => import('./views/employee/EmployeePortalView').then(m => ({ default: m.EmployeePortalView })));

import { ProfileModal } from './components/ProfileModal';

// Lightweight View Suspense Fallback
const ModuleLoader = () => (
  <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
    <div className="relative w-10 h-10 flex items-center justify-center mb-3">
      <div className="w-8 h-8 rounded-full border-2 border-[#25F4EE]/20 border-t-[#25F4EE] animate-spin" />
      <div className="absolute w-5 h-5 rounded-full border-2 border-[#FE2C55]/20 border-b-[#FE2C55] animate-spin" style={{ animationDirection: 'reverse', animationDuration: '0.8s' }} />
    </div>
    <span className="text-[11px] font-mono text-zinc-400 tracking-wider">MEMUAT MODUL...</span>
  </div>
);

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [currentRoute, setCurrentRoute] = useState<RoutePath>('/dashboard');
  const [topupEditId, setTopupEditId] = useState<string | null>(null);
  const [directChatContactId, setDirectChatContactId] = useState<string | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [toasts, setToasts] = useState<ToastState[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isOfflineStuck, setIsOfflineStuck] = useState<boolean>(false);
  const [showOfflineAlert, setShowOfflineAlert] = useState<boolean>(false);
  const [isRetryingConnection, setIsRetryingConnection] = useState<boolean>(false);
  const [invalidAttendanceItems, setInvalidAttendanceItems] = useState<InvalidAttendanceItem[]>([]);
  const [showInvalidAttendanceModal, setShowInvalidAttendanceModal] = useState<boolean>(false);
  const acknowledgedInvalidAttKeyRef = React.useRef<string>('');
  const [pendingAssistenItems, setPendingAssistenItems] = useState<PendingAssistenVerificationItem[]>([]);
  const [showAssistenVerificationModal, setShowAssistenVerificationModal] = useState<boolean>(false);
  const acknowledgedAssistenKeyRef = React.useRef<string>('');

  // Helper toast notification
  const handleNotify = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const newToast: ToastState = {
      id: Date.now() + Math.random(),
      message,
      type,
    };
    setToasts((prev) => [...prev, newToast]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== newToast.id));
    }, 4000);
  }, []);

  const removeToast = (id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Instant & Fluid Navigation Handler without blocking lag
  const handleNavigate = useCallback(
    (target: RoutePath | ViewState | string, editId?: string) => {
      // Resolve path
      let resolvedPath: RoutePath;
      if (typeof target === 'string' && target.startsWith('/')) {
        resolvedPath = normalizePath(target);
      } else {
        resolvedPath = viewStateToPath(target as ViewState);
      }

      // Check permission if user is logged in
      if (currentUser && !isRouteAllowed(resolvedPath, currentUser)) {
        handleNotify('Akses menu ini dibatasi untuk peran Anda.', 'error');
        return;
      }

      if (editId) {
        setTopupEditId(editId);
      } else if (resolvedPath !== '/topup-saldo/input') {
        setTopupEditId(null);
      }

      // Update browser history
      if (window.location.pathname !== resolvedPath) {
        window.history.pushState({}, '', resolvedPath);
      }

      setCurrentRoute(resolvedPath);
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [currentUser, handleNotify]
  );

  // Complete boot sequence helper so recovery from offline never stays stuck on LoadingScreen
  const hasBootedRef = React.useRef(false);
  const isOfflineStuckRef = React.useRef(false);

  const finalizeBootSession = useCallback((delayMs: number = 3500) => {
    StorageService.syncStoresAndEmployeesFromCloud();
    return setTimeout(() => {
      const user = StorageService.getCurrentUser();
      const initialPath = normalizePath(window.location.pathname);

      if (user) {
        setCurrentUser(user);
        StorageService.syncAllFromCloud(user.storeId);
        if (isRouteAllowed(initialPath, user)) {
          setCurrentRoute(initialPath);
          window.history.replaceState({}, '', initialPath);
        } else {
          setCurrentRoute('/dashboard');
          window.history.replaceState({}, '', '/dashboard');
        }
        const targetName = user.name || user.username || user.storeName || 'Seller';
        SoundFx.playRobotVoiceWelcome(targetName);
      } else {
        setCurrentRoute('/dashboard');
      }
      hasBootedRef.current = true;
      setIsLoading(false);
    }, delayMs);
  }, []);

  // Realtime network monitoring (Strict Online-Only App Policy without false positives)
  useEffect(() => {
    let offlineTimer: NodeJS.Timeout | null = null;
    let resumeTimer: NodeJS.Timeout | null = null;

    const unsub = networkService.subscribe((online) => {
      setIsOnline(online);
      if (!online) {
        const trulyDisconnected = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (!hasBootedRef.current || trulyDisconnected) {
          isOfflineStuckRef.current = true;
          setIsOfflineStuck(true);
          if (!hasBootedRef.current) {
            setIsLoading(true);
          }
          if (offlineTimer) clearTimeout(offlineTimer);
          offlineTimer = setTimeout(() => {
            setShowOfflineAlert(true);
          }, 2500);
        }
      } else {
        if (offlineTimer) clearTimeout(offlineTimer);
        setShowOfflineAlert(false);
        setIsOfflineStuck(false);
        if (isOfflineStuckRef.current) {
          isOfflineStuckRef.current = false;
          if (!hasBootedRef.current) {
            if (resumeTimer) clearTimeout(resumeTimer);
            resumeTimer = finalizeBootSession(800);
          }
        }
      }
    });

    return () => {
      unsub();
      if (offlineTimer) clearTimeout(offlineTimer);
      if (resumeTimer) clearTimeout(resumeTimer);
    };
  }, [finalizeBootSession]);

  // Initialize store, session & URL route on mount with online network check
  useEffect(() => {
    SoundFx.initGlobalButtonSound();

    let bootTimer: NodeJS.Timeout | null = null;
    let offlineAlertTimer: NodeJS.Timeout | null = null;

    const initializeApp = async () => {
      // Step 1: Online-only check with cold-start resilience
      let online = await networkService.checkConnection();
      if (!online && typeof navigator !== 'undefined' && navigator.onLine) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        online = await networkService.checkConnection();
      }
      setIsOnline(online);

      if (!online) {
        isOfflineStuckRef.current = true;
        setIsLoading(true);
        setIsOfflineStuck(true);
        offlineAlertTimer = setTimeout(() => {
          setShowOfflineAlert(true);
        }, 2500);
        return;
      }

      // Step 2 & 3: Start cloud sync and complete boot sequence
      bootTimer = finalizeBootSession(3500);
    };

    initializeApp();

    return () => {
      if (bootTimer) clearTimeout(bootTimer);
      if (offlineAlertTimer) clearTimeout(offlineAlertTimer);
    };
  }, [finalizeBootSession]);

  // Manual retry connection handler
  const handleRetryConnection = async () => {
    setIsRetryingConnection(true);
    handleNotify('Memeriksa sinyal & koneksi internet...', 'info');
    const online = await networkService.checkConnection();
    setIsRetryingConnection(false);

    if (online) {
      isOfflineStuckRef.current = false;
      setIsOnline(true);
      setIsOfflineStuck(false);
      setShowOfflineAlert(false);
      handleNotify('Koneksi internet terhubung! Memuat sistem...', 'success');

      StorageService.syncStoresAndEmployeesFromCloud();
      const user = StorageService.getCurrentUser();
      if (user) {
        setCurrentUser(user);
        StorageService.syncAllFromCloud(user.storeId);
        const targetName = user.name || user.username || user.storeName || 'Seller';
        SoundFx.playRobotVoiceWelcome(targetName);
      }
      setTimeout(() => {
        hasBootedRef.current = true;
        setIsLoading(false);
      }, 800);
    } else {
      setIsOnline(false);
      setIsOfflineStuck(true);
      setShowOfflineAlert(true);
      handleNotify('Koneksi internet belum terdeteksi. Silakan aktifkan internet Anda.', 'error');
    }
  };

  // Realtime Firestore synchronization across all collections & devices
  useEffect(() => {
    const unsub = StorageService.startRealtimeSync(currentUser?.storeId);
    return () => unsub();
  }, [currentUser?.storeId]);

  // Setiap tanggal 29 & Verifikasi Assisten overlap Steam/Pengukuran untuk Owner
  useEffect(() => {
    if (isLoading || !currentUser) {
      setShowInvalidAttendanceModal(false);
      setInvalidAttendanceItems([]);
      setShowAssistenVerificationModal(false);
      setPendingAssistenItems([]);
      return;
    }

    const evaluateMonthlyAttendance = () => {
      const todayStr = getTodayString();
      if (currentUser.isOwner) {
        StorageService.reconcilePendingAssistenVerifications(currentUser.storeId);
      }

      const storeAttendance = StorageService.getAttendance(currentUser.storeId);
      const storeSales = StorageService.getSales(currentUser.storeId);
      const storeEmployees = StorageService.getEmployees(currentUser.storeId);
      const storeSteamSortir = StorageService.getSteamSortir(currentUser.storeId);

      const items = findInvalidAttendanceWithoutSales({
        todayStr,
        attendance: storeAttendance,
        sales: storeSales,
        employees: storeEmployees,
        currentUser,
      });

      setInvalidAttendanceItems(items);

      if (items.length === 0) {
        setShowInvalidAttendanceModal(false);
      } else {
        const signature = buildAuditSignature(items);
        const ackKey = `${currentUser.storeId}:${currentUser.id}:${todayStr}:${signature}`;
        if (acknowledgedInvalidAttKeyRef.current !== ackKey) {
          setShowInvalidAttendanceModal(true);
        }
      }

      if (currentUser.isOwner) {
        const pendingAssisten = findPendingAssistenVerifications({
          attendance: storeAttendance,
          steamSortirLogs: storeSteamSortir,
          employees: storeEmployees,
        });
        setPendingAssistenItems(pendingAssisten);
        if (pendingAssisten.length === 0) {
          setShowAssistenVerificationModal(false);
        } else {
          const pendingSig = buildPendingVerificationSignature(pendingAssisten);
          const pendingAckKey = `${currentUser.storeId}:${currentUser.id}:${pendingSig}`;
          if (acknowledgedAssistenKeyRef.current !== pendingAckKey) {
            setShowAssistenVerificationModal(true);
          }
        }
      } else {
        setPendingAssistenItems([]);
        setShowAssistenVerificationModal(false);
      }
    };

    evaluateMonthlyAttendance();

    const unsub = StorageService.subscribe((collectionName) => {
      if (
        collectionName === 'attendance' ||
        collectionName === 'sales' ||
        collectionName === 'employees' ||
        collectionName === 'steam_sortir' ||
        collectionName === 'all'
      ) {
        evaluateMonthlyAttendance();
      }
    });

    const dateCheckTimer = setInterval(evaluateMonthlyAttendance, 60000);

    return () => {
      unsub();
      clearInterval(dateCheckTimer);
    };
  }, [isLoading, currentUser]);

  const handleCloseInvalidAttendanceModal = useCallback(() => {
    if (currentUser && invalidAttendanceItems.length > 0) {
      const todayStr = getTodayString();
      const signature = buildAuditSignature(invalidAttendanceItems);
      acknowledgedInvalidAttKeyRef.current = `${currentUser.storeId}:${currentUser.id}:${todayStr}:${signature}`;
    }
    setShowInvalidAttendanceModal(false);
  }, [currentUser, invalidAttendanceItems]);

  const handleCloseAssistenVerificationModal = useCallback(() => {
    if (currentUser && pendingAssistenItems.length > 0) {
      const sig = buildPendingVerificationSignature(pendingAssistenItems);
      acknowledgedAssistenKeyRef.current = `${currentUser.storeId}:${currentUser.id}:${sig}`;
    }
    setShowAssistenVerificationModal(false);
  }, [currentUser, pendingAssistenItems]);

  // Listen to browser Back and Forward button events (popstate)
  useEffect(() => {
    const handlePopState = () => {
      const path = normalizePath(window.location.pathname);
      if (currentUser && !isRouteAllowed(path, currentUser)) {
        handleNotify('Akses menu ini dibatasi untuk peran Anda.', 'error');
        setCurrentRoute('/dashboard');
        window.history.replaceState({}, '', '/dashboard');
      } else {
        setCurrentRoute(path);
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentUser, handleNotify]);

  const handleLoginSuccess = (user: CurrentUser) => {
    SoundFx.unlockAudio();
    setCurrentUser(user);
    setIsLoading(true);

    setTimeout(() => {
      const currentUrlPath = normalizePath(window.location.pathname);
      const destination = isRouteAllowed(currentUrlPath, user) ? currentUrlPath : '/dashboard';
      setCurrentRoute(destination);
      window.history.replaceState({}, '', destination);
      SoundFx.stopLoadingAudio();
      setIsLoading(false);

      // Play robot AI welcome voice
      const targetName = user.name || user.username || user.storeName || 'Seller';
      SoundFx.playRobotVoiceWelcome(targetName);
    }, 1000);
  };

  const handleLogout = () => {
    setIsLoading(true);
    setTimeout(() => {
      StorageService.setCurrentUser(null);
      setCurrentUser(null);
      window.history.replaceState({}, '', '/dashboard');
      setIsLoading(false);
    }, 250);
  };

  // Loading Screen (smooth responsive duration with online-only lock)
  if (isLoading) {
    const activeUser = currentUser || StorageService.getCurrentUser();
    const targetName = activeUser?.name || activeUser?.username || activeUser?.storeName || 'Seller';
    return (
      <>
        <LoadingScreen 
          storeName={activeUser?.storeName} 
          userName={targetName} 
          durationMs={3500} 
          isOffline={isOfflineStuck || !isOnline}
          showOfflineNotification={showOfflineAlert}
          onRetryConnection={handleRetryConnection}
          isRetryingConnection={isRetryingConnection}
        />
        <AppUpdatePrompt variant={activeUser && !activeUser.isOwner ? 'light' : 'dark'} />
      </>
    );
  }

  // If not logged in, render LoginView
  if (!currentUser) {
    return (
      <>
        <LoginView
          onLoginSuccess={handleLoginSuccess}
          onOpenInstallGuide={() => setShowInstallGuide(true)}
          onNotify={handleNotify}
        />
        <InstallGuideModal
          isOpen={showInstallGuide}
          onClose={() => setShowInstallGuide(false)}
          onNotify={handleNotify}
        />
        <AppUpdatePrompt variant="dark" />
      </>
    );
  }

  // Dedicated bright, simplified Employee Portal for non-owner roles
  if (!currentUser.isOwner) {
    return (
      <>
        <Suspense
          fallback={
            <div className="employee-portal-shell min-h-screen flex items-center justify-center bg-[#F6F8FB] text-slate-600 text-sm font-medium">
              Memuat ruang kerja pegawai...
            </div>
          }
        >
          <EmployeePortalView
            currentUser={currentUser}
            onNotify={handleNotify}
            onOpenProfile={() => setShowProfileModal(true)}
            onOpenLogout={() => setShowLogoutModal(true)}
            onOpenInstallGuide={() => setShowInstallGuide(true)}
            onOpenUpdateModal={() => setShowUpdateModal(true)}
          />
        </Suspense>

        <ProfileModal
          isOpen={showProfileModal}
          onClose={() => setShowProfileModal(false)}
          currentUser={currentUser}
          onProfileUpdated={(updatedUser) => setCurrentUser(updatedUser)}
          onNotify={handleNotify}
        />

        <div className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-[10000] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] sm:w-full pointer-events-none">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold bg-white ${
                toast.type === 'success'
                  ? 'border-emerald-200 text-emerald-800'
                  : toast.type === 'error'
                  ? 'border-rose-200 text-rose-700'
                  : 'border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {toast.type === 'success' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                {toast.type === 'error' && (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                {toast.type === 'info' && (
                  <Info className="w-4 h-4 text-blue-600 shrink-0" />
                )}
                <span>{toast.message}</span>
              </div>
              <button
                onClick={() => removeToast(toast.id)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <InstallGuideModal
          isOpen={showInstallGuide}
          onClose={() => setShowInstallGuide(false)}
          onNotify={handleNotify}
        />

        <LogoutModal
          isOpen={showLogoutModal}
          onClose={() => setShowLogoutModal(false)}
          onConfirm={() => {
            setShowLogoutModal(false);
            handleLogout();
          }}
          currentUser={currentUser}
        />

        <UpdateAppModal
          isOpen={showUpdateModal}
          onClose={() => setShowUpdateModal(false)}
          onNotify={handleNotify}
        />

        <AppUpdatePrompt variant="light" />
        <InvalidAttendanceModal
          isOpen={showInvalidAttendanceModal}
          items={invalidAttendanceItems}
          todayStr={getTodayString()}
          variant="light"
          onClose={handleCloseInvalidAttendanceModal}
        />
        <ProcessingModal />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-futuristic-cyber text-[#f4f4f6] flex flex-col font-sans selection:bg-[#FE2C55] selection:text-white relative overflow-x-hidden">
      {/* Ambient Futuristic Background Glows - Zero-Blur Radial Gradients */}
      <div className="fixed top-0 left-1/4 w-96 h-96 bg-[radial-gradient(circle,_rgba(37,244,238,0.12)_0%,_transparent_70%)] rounded-full pointer-events-none -z-10" />
      <div className="fixed bottom-10 right-1/4 w-96 h-96 bg-[radial-gradient(circle,_rgba(254,44,85,0.12)_0%,_transparent_70%)] rounded-full pointer-events-none -z-10" />

      {/* Header & Navbar (Hidden on Cashflow fullscreen view) */}
      {currentRoute !== '/keuangan/cashflow' && (
        <Navbar
          currentUser={currentUser}
          currentRoute={currentRoute}
          onNavigate={handleNavigate}
          onLogout={() => setShowLogoutModal(true)}
          onOpenInstallGuide={() => setShowInstallGuide(true)}
          onOpenProfile={() => setShowProfileModal(true)}
          onNotify={handleNotify}
        />
      )}

      {/* Main Content Area */}
      <main className={currentRoute === '/keuangan/cashflow' ? 'flex-1' : 'flex-1 pb-16'}>
        <Suspense fallback={<ModuleLoader />}>
          {/* 1. Dashboard Utama */}
        {currentRoute === '/dashboard' && (
          <DashboardView
            currentUser={currentUser}
            onNavigate={handleNavigate}
            onOpenInstallGuide={() => setShowInstallGuide(true)}
            onOpenInvalidAttendanceModal={() => setShowInvalidAttendanceModal(true)}
            onOpenAssistenVerificationModal={() => setShowAssistenVerificationModal(true)}
            onNotify={handleNotify}
          />
        )}

        {/* 2. Halaman Kategori Utama */}
        {currentRoute === '/persiapan' && (
          <CategoryPageView
            categoryKey="persiapan"
            currentUser={currentUser}
            onNavigate={handleNavigate}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/penjualan' && (
          <CategoryPageView
            categoryKey="penjualan"
            currentUser={currentUser}
            onNavigate={handleNavigate}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/keuangan' && (
          <CategoryPageView
            categoryKey="keuangan"
            currentUser={currentUser}
            onNavigate={handleNavigate}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/informasi' && (
          <CategoryPageView
            categoryKey="informasi"
            currentUser={currentUser}
            onNavigate={handleNavigate}
            onNotify={handleNotify}
          />
        )}

        {/* 3. Halaman Fitur: PERSIAPAN */}
        {currentRoute === '/persiapan/manajemen-pegawai' && (
          <RoleManagementView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/persiapan')}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/persiapan/modal-stok' && (
          <ModalStokView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/persiapan')}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/persiapan/sortir-qc' && (
          <SteamSortirView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/persiapan')}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/persiapan/daftar-ball' && (
          <DaftarBallView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/persiapan')}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/persiapan/biaya-admin' && (
          <AdminShopeeView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/persiapan')}
            onNotify={handleNotify}
          />
        )}

        {/* TOP UP SALDO: HUB, INPUT & RIWAYAT (Halaman Khusus) */}
        {currentRoute === '/topup-saldo' && (
          <TopupSaldoHubView
            currentUser={currentUser}
            onNavigate={handleNavigate}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/topup-saldo/input' && (
          <TopupSaldoInputView
            currentUser={currentUser}
            editId={topupEditId}
            onNavigate={handleNavigate}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/topup-saldo/riwayat' && (
          <TopupSaldoRiwayatView
            currentUser={currentUser}
            onNavigate={handleNavigate}
            onNotify={handleNotify}
          />
        )}

        {/* 4. Halaman Fitur: PENJUALAN */}
        {currentRoute === '/penjualan/kehadiran' && (
          <KehadiranView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/penjualan')}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/penjualan/transaksi' && (
          <PenjualanView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/penjualan')}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/penjualan/statistik' && (
          <StatistikView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/penjualan')}
          />
        )}

        {currentRoute === '/penjualan/retur' && (
          <ReturnView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/penjualan')}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/penjualan/laba-rugi' && (
          <LabaRugiView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/penjualan')}
          />
        )}

        {currentRoute === '/penjualan/performa' && (
          <IndexPerformaView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/penjualan')}
          />
        )}

        {currentRoute === '/penjualan/kalkulasi-paket' && (
          <KalkulasiPaketView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/penjualan')}
            onNotify={handleNotify}
          />
        )}

        {/* 5. Halaman Fitur: KEUANGAN */}
        {currentRoute === '/keuangan/gaji' && (
          <GajiView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/keuangan')}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/keuangan/cashflow' && (
          <CashflowView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/keuangan')}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/keuangan/laba-bersih' && (
          <LabaBersihView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/keuangan')}
          />
        )}

        {currentRoute === '/keuangan/pribadi' && (
          <PersonalFinanceView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/keuangan')}
            onNotify={handleNotify}
          />
        )}

        {/* 6. Halaman Fitur: INFORMASI */}
        {currentRoute === '/informasi/pengumuman' && (
          <PengumumanView
            currentUser={currentUser}
            onNavigate={handleNavigate}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/informasi/kontak' && (
          <ContactListView
            currentUser={currentUser}
            onNavigate={handleNavigate}
            onStartDirectChat={(contactId) => {
              setDirectChatContactId(contactId);
              handleNavigate('/informasi/live-chat');
            }}
            onNotify={handleNotify}
          />
        )}

        {currentRoute === '/informasi/live-chat' && (
          <LiveChatView
            currentUser={currentUser}
            onNavigate={handleNavigate}
            onNotify={handleNotify}
            initialContactId={directChatContactId}
          />
        )}

        {(currentRoute === '/informasi/developer' || currentRoute === '/developer') && (
          <DeveloperMonitorView
            currentUser={currentUser}
            onBackToDashboard={() => handleNavigate('/informasi')}
            onNotify={handleNotify}
          />
        )}
        </Suspense>
      </main>

      {/* User Profile Modal (Foto, WhatsApp, Bio) */}
      <ProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        currentUser={currentUser}
        onProfileUpdated={(updatedUser) => {
          setCurrentUser(updatedUser);
        }}
        onNotify={handleNotify}
      />

      {/* Floating Toast Container (z-[10000] per Arc'teryx Toast Layer) */}
      <div className="fixed bottom-6 right-6 z-[10000] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl shadow-2xl border text-xs font-semibold backdrop-blur-md ${
              toast.type === 'success'
                ? 'bg-[#161823] text-white border-[#25F4EE]/40'
                : toast.type === 'error'
                ? 'bg-[#161823] text-[#FE2C55] border-[#FE2C55]/40'
                : 'bg-[#161823] text-white border-white/20'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {toast.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-[#25F4EE] shrink-0" />
              )}
              {toast.type === 'error' && (
                <AlertCircle className="w-4 h-4 text-[#FE2C55] shrink-0" />
              )}
              {toast.type === 'info' && (
                <Info className="w-4 h-4 text-[#25F4EE] shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              onClick={() => removeToast(toast.id)}
              className="text-zinc-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Footer */}
      {currentRoute !== '/keuangan/cashflow' && (
        <footer className="spatial-footer border-t border-white/10 bg-[#161823] py-4 text-center text-xs text-zinc-400">
          <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
            <div>
              <strong className="text-white">Seller Profit</strong> • Akuntansi Penjualan Live &amp; Manajemen Toko
            </div>
            <div className="text-[11px] text-zinc-500">
              {currentUser.storeName}
            </div>
          </div>
        </footer>
      )}

      {/* PWA Install Guide Modal */}
      <InstallGuideModal
        isOpen={showInstallGuide}
        onClose={() => setShowInstallGuide(false)}
      />

      {/* Floating Assistive Touch Nav (Lingkaran Pintasan - Hidden on Cashflow view) */}
      {currentRoute !== '/keuangan/cashflow' && (
        <FloatingAssistiveNav
          currentRoute={currentRoute}
          currentUser={currentUser}
          onNavigate={handleNavigate}
          onOpenProfile={() => setShowProfileModal(true)}
          onOpenLogout={() => setShowLogoutModal(true)}
        />
      )}

      {/* Themed Exit / Logout Confirmation Dialog */}
      <LogoutModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={() => {
          setShowLogoutModal(false);
          handleLogout();
        }}
        currentUser={currentUser}
      />

      {/* Automatic App Update Prompt */}
      <AppUpdatePrompt variant="dark" />

      {/* Monthly 29th Red Warning Modal: Kehadiran Tidak Sah */}
      <InvalidAttendanceModal
        isOpen={showInvalidAttendanceModal}
        items={invalidAttendanceItems}
        todayStr={getTodayString()}
        variant="dark"
        canNavigateToViews={true}
        onGoToAttendance={() => {
          handleCloseInvalidAttendanceModal();
          handleNavigate('/penjualan/kehadiran');
        }}
        onGoToSales={() => {
          handleCloseInvalidAttendanceModal();
          handleNavigate('/penjualan/transaksi');
        }}
        onClose={handleCloseInvalidAttendanceModal}
      />

      {/* Owner Assisten Overlap Verification Modal */}
      {currentUser.isOwner && (
        <AssistenVerificationModal
          isOpen={showAssistenVerificationModal}
          items={pendingAssistenItems}
          ownerName={currentUser.name || currentUser.username || 'Owner'}
          onGoToAttendance={() => {
            handleCloseAssistenVerificationModal();
            handleNavigate('/penjualan/kehadiran');
          }}
          onClose={handleCloseAssistenVerificationModal}
          onNotify={handleNotify}
        />
      )}

      {/* Futuristic Global Processing HUD Popup */}
      <ProcessingModal />
    </div>
  );
}
