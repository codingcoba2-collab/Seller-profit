import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { CurrentUser } from './types';
import { StorageService } from './services/storage';
import { InstallGuideModal } from './components/InstallGuideModal';
import { LoadingScreen } from './components/LoadingScreen';
import { ProcessingModal } from './components/ProcessingModal';
import { LogoutModal } from './components/LogoutModal';
import { AppUpdatePrompt } from './components/AppUpdatePrompt';
import { UpdateAppModal } from './components/UpdateAppModal';
import { InvalidAttendanceModal } from './components/InvalidAttendanceModal';
import { AssistenVerificationModal } from './components/AssistenVerificationModal';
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
import { normalizePath, isRouteAllowed } from './services/navigation';
import type { OwnerExternalNavRequest } from './views/OwnerPortalView';

// Primary Views (Loaded Immediately)
import { LoginView } from './views/LoginView';

// Portal Views (Code-Split via React.lazy for Fast Startup and Low RAM usage)
const OwnerPortalView = lazy(() =>
  import('./views/OwnerPortalView').then((m) => ({ default: m.OwnerPortalView }))
);
const EmployeePortalView = lazy(() =>
  import('./views/employee/EmployeePortalView').then((m) => ({ default: m.EmployeePortalView }))
);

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
  const [ownerExternalNav, setOwnerExternalNav] = useState<OwnerExternalNavRequest | null>(null);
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
          window.history.replaceState({}, '', initialPath);
        } else {
          window.history.replaceState({}, '', '/dashboard');
        }
        const targetName = user.name || user.username || user.storeName || 'Seller';
        SoundFx.playRobotVoiceWelcome(targetName);
      } else {
        window.history.replaceState({}, '', '/dashboard');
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
        window.history.replaceState({}, '', '/dashboard');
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
    <>
      <Suspense
        fallback={
          <div className="owner-dark-portal min-h-screen flex items-center justify-center bg-[#0B0F17] text-slate-400 text-sm font-medium">
            Memuat portal owner...
          </div>
        }
      >
        <OwnerPortalView
          currentUser={currentUser}
          onNotify={handleNotify}
          onOpenProfile={() => setShowProfileModal(true)}
          onOpenLogout={() => setShowLogoutModal(true)}
          onOpenInstallGuide={() => setShowInstallGuide(true)}
          onOpenUpdateModal={() => setShowUpdateModal(true)}
          onOpenInvalidAttendanceModal={() => setShowInvalidAttendanceModal(true)}
          onOpenAssistenVerificationModal={() => setShowAssistenVerificationModal(true)}
          externalNav={ownerExternalNav}
        />
      </Suspense>

      {/* User Profile Modal */}
      <ProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        currentUser={currentUser}
        onProfileUpdated={(updatedUser) => {
          setCurrentUser(updatedUser);
        }}
        onNotify={handleNotify}
      />

      {/* Floating Toast Container */}
      <div className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-[10000] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] sm:w-full pointer-events-none">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold bg-[#111827] ${
              toast.type === 'success'
                ? 'border-emerald-700/60 text-emerald-300'
                : toast.type === 'error'
                ? 'border-rose-700/60 text-rose-300'
                : 'border-slate-700 text-slate-200'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {toast.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              {toast.type === 'error' && (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              {toast.type === 'info' && (
                <Info className="w-4 h-4 text-blue-400 shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              onClick={() => removeToast(toast.id)}
              className="text-slate-400 hover:text-slate-200 p-1 rounded-lg transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* PWA Install Guide Modal */}
      <InstallGuideModal
        isOpen={showInstallGuide}
        onClose={() => setShowInstallGuide(false)}
        onNotify={handleNotify}
      />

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

      {/* Update App Modal */}
      <UpdateAppModal
        isOpen={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        onNotify={handleNotify}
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
          setOwnerExternalNav({ id: Date.now(), section: 'data', dataTab: 'kehadiran' });
        }}
        onGoToSales={() => {
          handleCloseInvalidAttendanceModal();
          setOwnerExternalNav({ id: Date.now(), section: 'data', dataTab: 'penjualan' });
        }}
        onClose={handleCloseInvalidAttendanceModal}
      />

      {/* Owner Assisten Overlap Verification Modal */}
      <AssistenVerificationModal
        isOpen={showAssistenVerificationModal}
        items={pendingAssistenItems}
        ownerName={currentUser.name || currentUser.username || 'Owner'}
        onGoToAttendance={() => {
          handleCloseAssistenVerificationModal();
          setOwnerExternalNav({ id: Date.now(), section: 'data', dataTab: 'kehadiran' });
        }}
        onClose={handleCloseAssistenVerificationModal}
        onNotify={handleNotify}
      />

      {/* Global Processing HUD Popup */}
      <ProcessingModal />
    </>
  );
}
