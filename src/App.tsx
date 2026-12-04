import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { CurrentUser, ShiftSwapRequest } from './types';
import { StorageService } from './services/storage';
import { InstallGuideModal } from './components/InstallGuideModal';
import { LoadingScreen } from './components/LoadingScreen';
import { ProcessingModal } from './components/ProcessingModal';
import { LogoutModal } from './components/LogoutModal';
import { AppUpdatePrompt } from './components/AppUpdatePrompt';
import { UpdateAppModal } from './components/UpdateAppModal';
import { InvalidAttendanceModal } from './components/InvalidAttendanceModal';
import { AssistenVerificationModal } from './components/AssistenVerificationModal';
import { LiveShiftAlarmModal } from './components/LiveShiftAlarmModal';
import { ShiftSwapConfirmationModal } from './components/ShiftSwapConfirmationModal';
import { SoundFx } from './services/soundFx';
import { alarmPushService } from './services/alarmPushService';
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
import {
  TriggeredLiveAlarmInfo,
  WEEK_DAY_LABELS,
  canUserConfirmSwap,
  findTriggeredLiveAlarm,
  getDayKeyFromDate,
  getLocalDateString,
  getNextScheduledShiftInfo,
  getSwapApprover,
  isSwapRequester,
  resolveActiveWeek,
} from './utils/shiftSchedule';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { normalizePath, isRouteAllowed } from './services/navigation';
import type { OwnerExternalNavRequest } from './views/OwnerPortalView';
import type { EmployeeExternalNavRequest } from './views/employee/EmployeePortalView';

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

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, AppErrorBoundaryState> {
  declare state: AppErrorBoundaryState;
  declare props: Readonly<{ children: React.ReactNode }>;

  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi kendala saat memuat tampilan.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App render error recovered by boundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex items-center justify-center p-5">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#121826] p-6 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-white">Aplikasi Mengalami Kendala</h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Sesi tampilan terhenti sementara. Tekan tombol di bawah untuk memuat ulang aplikasi dengan aman.
              </p>
            </div>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full py-2.5 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition cursor-pointer"
              >
                Muat Ulang Aplikasi
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    StorageService.setCurrentUser(null);
                  } catch {}
                  window.location.replace('/dashboard');
                }}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-slate-200 font-semibold text-xs transition cursor-pointer"
              >
                Reset Sesi &amp; Masuk Ulang
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

function AppContent() {
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [ownerExternalNav, setOwnerExternalNav] = useState<OwnerExternalNavRequest | null>(null);
  const [employeeExternalNav, setEmployeeExternalNav] = useState<EmployeeExternalNavRequest | null>(null);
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

  // Global Live Shift Alarm & Swap Confirmation Popup States
  const [activeLiveAlarm, setActiveLiveAlarm] = useState<TriggeredLiveAlarmInfo | null>(null);
  const [showLiveAlarmModal, setShowLiveAlarmModal] = useState<boolean>(false);
  const [isTestLiveAlarm, setIsTestLiveAlarm] = useState<boolean>(false);
  const dismissedAlarmKeysRef = React.useRef<Set<string>>(new Set());
  const audioPlayedAlarmKeysRef = React.useRef<Set<string>>(new Set());
  const snoozedAlarmUntilRef = React.useRef<Record<string, number>>({});

  const [incomingSwapRequest, setIncomingSwapRequest] = useState<ShiftSwapRequest | null>(null);
  const dismissedSwapPopupIdsRef = React.useRef<Set<string>>(new Set());
  const alertedSwapPopupIdsRef = React.useRef<Set<string>>(new Set());
  const prevSwapStatusesRef = React.useRef<Record<string, string>>({});
  const pendingOpenJadwalDeepLinkRef = React.useRef<boolean>(false);
  const lastSwapCloudSyncRef = React.useRef<number>(0);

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
    try {
      StorageService.syncStoresAndEmployeesFromCloud();
    } catch {}
    return setTimeout(() => {
      try {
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
      } catch (err) {
        console.warn('Boot session recovery:', err);
      } finally {
        hasBootedRef.current = true;
        setIsLoading(false);
      }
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
        if (trulyDisconnected) {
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
    let bootWatchdogTimer: NodeJS.Timeout | null = null;

    // Watchdog: never stay stuck forever on LoadingScreen when browser reports online
    bootWatchdogTimer = setTimeout(() => {
      const trulyOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (!hasBootedRef.current && !trulyOffline) {
        isOfflineStuckRef.current = false;
        setIsOfflineStuck(false);
        setShowOfflineAlert(false);
        bootTimer = finalizeBootSession(0);
      }
    }, 6500);

    const initializeApp = async () => {
      try {
        // Step 1: Online-only check with cold-start resilience
        let online = await networkService.checkConnection();
        if (!online && typeof navigator !== 'undefined' && navigator.onLine) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          online = await networkService.checkConnection();
        }
        const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        const effectiveOnline = online || !browserOffline;
        setIsOnline(effectiveOnline);

        if (!effectiveOnline) {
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
      } catch (err) {
        console.warn('Initialize app fallback:', err);
        bootTimer = finalizeBootSession(1200);
      }
    };

    initializeApp();

    return () => {
      if (bootTimer) clearTimeout(bootTimer);
      if (offlineAlertTimer) clearTimeout(offlineAlertTimer);
      if (bootWatchdogTimer) clearTimeout(bootWatchdogTimer);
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

  // Register Service Worker, detect ?open_jadwal=1 deep-link & listen for SW notification clicks
  useEffect(() => {
    alarmPushService.ensureServiceWorkerRegistered();

    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('open_jadwal') === '1') {
        pendingOpenJadwalDeepLinkRef.current = true;
        const swapIdParam = url.searchParams.get('swap_id');
        if (swapIdParam) {
          dismissedSwapPopupIdsRef.current.delete(swapIdParam);
          url.searchParams.delete('swap_id');
        }
        url.searchParams.delete('open_jadwal');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {}

    const onSwMessage = (event: MessageEvent) => {
      if (event?.data?.type === 'OPEN_JADWAL_FROM_NOTIF') {
        const swapIdFromNotif = event?.data?.swapId;
        if (swapIdFromNotif) {
          dismissedSwapPopupIdsRef.current.delete(String(swapIdFromNotif));
        } else {
          dismissedSwapPopupIdsRef.current.clear();
        }
        if (currentUser) {
          StorageService.syncShiftSwapsFromCloud().catch(() => {});
          if (currentUser.isOwner) {
            setOwnerExternalNav({ id: Date.now(), section: 'menu', storeModule: 'jadwal' });
          } else {
            setEmployeeExternalNav({ id: Date.now(), section: 'jadwal' });
          }
        } else {
          pendingOpenJadwalDeepLinkRef.current = true;
        }
      }
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
      return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
    }
  }, [currentUser]);

  // Execute pending open_jadwal deep-link once logged in & finished loading
  useEffect(() => {
    if (isLoading || !currentUser || !pendingOpenJadwalDeepLinkRef.current) return;
    pendingOpenJadwalDeepLinkRef.current = false;
    StorageService.syncShiftSwapsFromCloud().catch(() => {});
    if (currentUser.isOwner) {
      setOwnerExternalNav({ id: Date.now(), section: 'menu', storeModule: 'jadwal' });
    } else {
      setEmployeeExternalNav({ id: Date.now(), section: 'jadwal' });
    }
  }, [isLoading, currentUser]);

  // Keep Service Worker background alarm schedule synced with active store schedule & temporary swaps
  useEffect(() => {
    if (isLoading || !currentUser) return;
    const syncToSw = () => {
      const schedule = StorageService.getShiftSchedule(currentUser.storeId);
      const approvedSwaps = StorageService.getShiftSwapRequests(currentUser.storeId).filter(
        (r) => r.status === 'approved'
      );
      alarmPushService.syncAlarmStateToServiceWorker(
        currentUser.storeId,
        schedule,
        currentUser,
        approvedSwaps
      );
    };
    syncToSw();
    const unsub = StorageService.subscribe((col) => {
      if (
        col === 'shift_schedules' ||
        col === 'shift_swap_requests' ||
        col === 'alarm_audio' ||
        col === 'all'
      ) {
        syncToSw();
      }
    });
    return () => unsub();
  }, [isLoading, currentUser]);

  // Automatically activate lock-screen / OS notifications for all employees without UI toggle
  useEffect(() => {
    if (isLoading || !currentUser) return;

    let cancelled = false;
    const syncSwNow = () => {
      if (cancelled) return;
      const schedule = StorageService.getShiftSchedule(currentUser.storeId);
      const approvedSwaps = StorageService.getShiftSwapRequests(currentUser.storeId).filter(
        (r) => r.status === 'approved'
      );
      alarmPushService.syncAlarmStateToServiceWorker(
        currentUser.storeId,
        schedule,
        currentUser,
        approvedSwaps
      );
    };

    const tryActivateOsNotif = async () => {
      const state = await alarmPushService.requestNotificationPermissionAndRegister();
      if (!cancelled && state === 'granted') {
        syncSwNow();
      }
      return state;
    };

    tryActivateOsNotif();

    const onFirstGesture = async () => {
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission !== 'default'
      ) {
        window.removeEventListener('pointerdown', onFirstGesture);
        window.removeEventListener('keydown', onFirstGesture);
        return;
      }
      const state = await tryActivateOsNotif();
      if (state !== 'default') {
        window.removeEventListener('pointerdown', onFirstGesture);
        window.removeEventListener('keydown', onFirstGesture);
      }
    };

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'default'
    ) {
      window.addEventListener('pointerdown', onFirstGesture, { passive: true });
      window.addEventListener('keydown', onFirstGesture, { passive: true });
    }

    return () => {
      cancelled = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointerdown', onFirstGesture);
        window.removeEventListener('keydown', onFirstGesture);
      }
    };
  }, [isLoading, currentUser]);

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

  // Global Live Shift Alarm Scheduler (runs every 10s + on schedule updates)
  useEffect(() => {
    if (isLoading || !currentUser) {
      setShowLiveAlarmModal(false);
      setActiveLiveAlarm(null);
      return;
    }

    const evaluateLiveAlarm = () => {
      try {
        const schedule = StorageService.getShiftSchedule(currentUser.storeId);
        const swapRequests = StorageService.getShiftSwapRequests(currentUser.storeId);
        const now = new Date();
        // Alarm sebelum live hanya muncul di akun/HP Host atau Admin yang akan memulai shift
        const triggered = findTriggeredLiveAlarm(schedule, now, swapRequests, currentUser);
        if (!triggered) return;

        const scopedKey = `${currentUser.storeId}:${currentUser.id}:${triggered.alarmKey}`;
        const storageAckKey = `seller_profit_alarm_dismissed_${scopedKey}`;
        let wasDismissedPersistently = false;
        try {
          wasDismissedPersistently = localStorage.getItem(storageAckKey) === '1';
        } catch {}

        if (dismissedAlarmKeysRef.current.has(scopedKey) || wasDismissedPersistently) {
          return;
        }

        const snoozeUntil = snoozedAlarmUntilRef.current[scopedKey];
        if (snoozeUntil && Date.now() < snoozeUntil) {
          return;
        }

        setActiveLiveAlarm(triggered);
        setIsTestLiveAlarm(false);
        setShowLiveAlarmModal(true);

        if (!audioPlayedAlarmKeysRef.current.has(scopedKey)) {
          audioPlayedAlarmKeysRef.current.add(scopedKey);
          const shiftCap =
            triggered.shift === 'pagi' ? 'Pagi' : triggered.shift === 'siang' ? 'Siang' : 'Malam';
          const staffSummary = triggered.slot.adminStaffName
            ? `${triggered.slot.primaryStaffName} dan ${triggered.slot.adminStaffName}`
            : triggered.slot.primaryStaffName;

          StorageService.addScheduleNotification({
            storeId: currentUser.storeId,
            type: 'live_alarm',
            title: `Alarm Live: Shift ${shiftCap} (${triggered.startTime.replace(':', '.')}–${triggered.endTime.replace(':', '.')})`,
            message: `Pengingat ${schedule.alarmSettings.minutesBeforeLive} menit sebelum Live. Petugas: ${staffSummary}.`,
            actorName: 'Sistem Alarm Live',
            week: triggered.week,
            day: triggered.day,
            shift: triggered.shift,
            alarmKey: triggered.alarmKey,
          });

          if (schedule.alarmSettings.soundEnabled) {
            const customAudio = StorageService.getAlarmAudio(currentUser.storeId);
            const soundMode = schedule.alarmSettings.alarmSoundMode || 'default';
            SoundFx.playLiveAlarmSound({
              mode: soundMode,
              customAudioDataUrl: customAudio?.audioDataUrl,
              loop: soundMode === 'custom',
            });
          }
          if (schedule.alarmSettings.voiceAnnouncementEnabled) {
            SoundFx.playLiveAlarmVoice(shiftCap, triggered.minutesUntilStart, staffSummary);
          }

          // Fire OS / heads-up notification so alarm appears outside the app window as well
          alarmPushService.showOsLiveAlarmNotification(triggered);
        }
      } catch (err) {
        console.warn('Live alarm evaluation notice:', err);
      }
    };

    evaluateLiveAlarm();
    const timer = setInterval(evaluateLiveAlarm, 10000);
    const unsub = StorageService.subscribe((col) => {
      if (
        col === 'shift_schedules' ||
        col === 'shift_swap_requests' ||
        col === 'alarm_audio' ||
        col === 'all'
      ) {
        evaluateLiveAlarm();
      }
    });
    return () => {
      clearInterval(timer);
      unsub();
    };
  }, [isLoading, currentUser]);

  // Incoming Shift Swap Confirmation Pop-up Watcher (target "yang ditukar/ganti" + status notifications)
  useEffect(() => {
    if (isLoading || !currentUser) {
      setIncomingSwapRequest(null);
      return;
    }

    const evaluateSwapPopups = () => {
      try {
        const requests = StorageService.getShiftSwapRequests(currentUser.storeId);
        const employees = StorageService.getEmployees(currentUser.storeId);

        // Notify requester if one of their requests transitioned while online
        requests.forEach((req) => {
          const prev = prevSwapStatusesRef.current[req.id];
          if (
            prev === 'pending' &&
            req.status !== 'pending' &&
            isSwapRequester(currentUser, req)
          ) {
            const approver = getSwapApprover(req);
            if (req.status === 'approved') {
              handleNotify(
                `${approver.staffName || 'Rekan kerja'} menyetujui pengajuan tukar jadwal Anda (${WEEK_DAY_LABELS[req.fromDay]} ${req.fromShift}).`,
                'success'
              );
            } else if (req.status === 'rejected') {
              handleNotify(
                `${approver.staffName || 'Rekan kerja'} menolak pengajuan tukar jadwal (${WEEK_DAY_LABELS[req.fromDay]} ${req.fromShift}).`,
                'info'
              );
            }
          }
          prevSwapStatusesRef.current[req.id] = req.status;
        });

        // Find pending swap targeting currentUser as the approver (never the requester)
        const pendingForTarget = requests.find(
          (r) =>
            !dismissedSwapPopupIdsRef.current.has(r.id) &&
            canUserConfirmSwap(currentUser, r, employees)
        );

        if (pendingForTarget) {
          setIncomingSwapRequest(pendingForTarget);
          if (!alertedSwapPopupIdsRef.current.has(pendingForTarget.id)) {
            alertedSwapPopupIdsRef.current.add(pendingForTarget.id);
            SoundFx.playChatNotificationSound(false);
            try {
              if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                navigator.vibrate([250, 100, 250]);
              }
            } catch {}
          }
          alarmPushService.showOsSwapNotification(pendingForTarget);
        } else {
          setIncomingSwapRequest(null);
        }
      } catch (err) {
        console.warn('Swap popup evaluation notice:', err);
      }
    };

    const triggerResumeSwapSync = () => {
      evaluateSwapPopups();
      const nowMs = Date.now();
      if (nowMs - lastSwapCloudSyncRef.current > 8000) {
        lastSwapCloudSyncRef.current = nowMs;
        StorageService.syncShiftSwapsFromCloud().catch(() => {});
      }
    };

    evaluateSwapPopups();
    const timer = setInterval(evaluateSwapPopups, 5000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerResumeSwapSync();
      }
    };
    const onFocusOrOnline = () => {
      triggerResumeSwapSync();
    };
    const onStorageSync = (e: StorageEvent) => {
      if (!e.key || e.key.includes('shift_swap') || e.key.includes('shift_schedule')) {
        evaluateSwapPopups();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    window.addEventListener('storage', onStorageSync);

    const unsub = StorageService.subscribe((col) => {
      if (
        col === 'shift_swap_requests' ||
        col === 'shift_schedules' ||
        col === 'employees' ||
        col === 'stores_and_employees' ||
        col === 'all'
      ) {
        evaluateSwapPopups();
      }
    });

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      window.removeEventListener('storage', onStorageSync);
      unsub();
    };
  }, [isLoading, currentUser, handleNotify]);

  const handleDismissLiveAlarm = useCallback(() => {
    SoundFx.stopLiveAlarmSound();
    if (currentUser && activeLiveAlarm && !isTestLiveAlarm) {
      const scopedKey = `${currentUser.storeId}:${currentUser.id}:${activeLiveAlarm.alarmKey}`;
      dismissedAlarmKeysRef.current.add(scopedKey);
      try {
        localStorage.setItem(`seller_profit_alarm_dismissed_${scopedKey}`, '1');
      } catch {}
    }
    setShowLiveAlarmModal(false);
    setIsTestLiveAlarm(false);
  }, [currentUser, activeLiveAlarm, isTestLiveAlarm]);

  const handleSnoozeLiveAlarm = useCallback(() => {
    SoundFx.stopLiveAlarmSound();
    if (currentUser && activeLiveAlarm) {
      const scopedKey = `${currentUser.storeId}:${currentUser.id}:${activeLiveAlarm.alarmKey}`;
      snoozedAlarmUntilRef.current[scopedKey] = Date.now() + 5 * 60 * 1000;
      audioPlayedAlarmKeysRef.current.delete(scopedKey);
      handleNotify('Alarm ditunda 5 menit.', 'info');
    }
    setShowLiveAlarmModal(false);
  }, [currentUser, activeLiveAlarm, handleNotify]);

  const handleTestLiveAlarm = useCallback(() => {
    if (!currentUser) return;
    const schedule = StorageService.getShiftSchedule(currentUser.storeId);
    const swapRequests = StorageService.getShiftSwapRequests(currentUser.storeId);
    const customAudio = StorageService.getAlarmAudio(currentUser.storeId);
    const now = new Date();
    const nextInfo = getNextScheduledShiftInfo(schedule, now, swapRequests);
    const activeWeek = resolveActiveWeek(schedule, now);
    const dayKey = nextInfo?.day || getDayKeyFromDate(now);
    const shift = nextInfo?.shift || 'siang';
    const fallbackSlot = schedule.slots.find((s) => !s.isLibur) || schedule.slots[0];
    const slot = nextInfo?.slot || fallbackSlot;
    const hrs = schedule.operationalHours[shift];
    const preview: TriggeredLiveAlarmInfo = {
      alarmKey: `test-${getLocalDateString(now)}-w${activeWeek}-${shift}`,
      dateStr: getLocalDateString(now),
      week: nextInfo?.week || activeWeek,
      day: dayKey,
      shift,
      slot,
      startTime: hrs.start,
      endTime: hrs.end,
      minutesUntilStart: schedule.alarmSettings.minutesBeforeLive,
      secondsUntilStart: schedule.alarmSettings.minutesBeforeLive * 60,
      isLiveStarted: false,
    };

    setActiveLiveAlarm(preview);
    setIsTestLiveAlarm(true);
    setShowLiveAlarmModal(true);

    const shiftCap = shift === 'pagi' ? 'Pagi' : shift === 'siang' ? 'Siang' : 'Malam';
    const staffSummary = slot.adminStaffName
      ? `${slot.primaryStaffName} dan ${slot.adminStaffName}`
      : slot.primaryStaffName || 'Tim Live';
    if (schedule.alarmSettings.soundEnabled) {
      const soundMode = schedule.alarmSettings.alarmSoundMode || 'default';
      SoundFx.playLiveAlarmSound({
        mode: soundMode,
        customAudioDataUrl: customAudio?.audioDataUrl,
        loop: false,
      });
    }
    if (schedule.alarmSettings.voiceAnnouncementEnabled) {
      SoundFx.playLiveAlarmVoice(shiftCap, schedule.alarmSettings.minutesBeforeLive, staffSummary);
    }
    alarmPushService.showOsLiveAlarmNotification(preview, { isTest: true });
  }, [currentUser]);

  const handleApproveIncomingSwap = useCallback(
    (swapId: string, responseNote: string) => {
      if (!currentUser) return;
      const res = StorageService.respondToShiftSwapRequest({
        storeId: currentUser.storeId,
        swapId,
        status: 'approved',
        responderUserId: currentUser.id,
        responderName: currentUser.name || currentUser.username,
        responseNote,
      });
      if (res.request) {
        const latestSwaps = StorageService.getShiftSwapRequests(currentUser.storeId).filter(
          (r) => r.status === 'approved'
        );
        alarmPushService.syncAlarmStateToServiceWorker(
          currentUser.storeId,
          res.schedule || StorageService.getShiftSchedule(currentUser.storeId),
          currentUser,
          latestSwaps
        );
        SoundFx.playSuccessSound();
        handleNotify(
          'Tukar jadwal sementara disetujui! Jadwal otomatis kembali ke asli setelah shift selesai.',
          'success'
        );
      }
      setIncomingSwapRequest(null);
    },
    [currentUser, handleNotify]
  );

  const handleRejectIncomingSwap = useCallback(
    (swapId: string, responseNote: string) => {
      if (!currentUser) return;
      const res = StorageService.respondToShiftSwapRequest({
        storeId: currentUser.storeId,
        swapId,
        status: 'rejected',
        responderUserId: currentUser.id,
        responderName: currentUser.name || currentUser.username,
        responseNote,
      });
      if (res.request) {
        SoundFx.playRobotErrorSound();
        handleNotify('Pengajuan tukar jadwal ditolak.', 'info');
      }
      setIncomingSwapRequest(null);
    },
    [currentUser, handleNotify]
  );

  const handleCloseIncomingSwapPopup = useCallback(() => {
    if (incomingSwapRequest) {
      dismissedSwapPopupIdsRef.current.add(incomingSwapRequest.id);
    }
    setIncomingSwapRequest(null);
  }, [incomingSwapRequest]);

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
    alarmPushService.syncAlarmStateToServiceWorker('', null, null, []);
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
            externalNav={employeeExternalNav}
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
        <LiveShiftAlarmModal
          isOpen={showLiveAlarmModal}
          alarm={activeLiveAlarm}
          currentUser={currentUser}
          variant="light"
          isTestPreview={isTestLiveAlarm}
          onDismiss={handleDismissLiveAlarm}
          onSnooze5Min={handleSnoozeLiveAlarm}
          onOpenSchedule={() => {
            handleDismissLiveAlarm();
            setEmployeeExternalNav({ id: Date.now(), section: 'jadwal' });
          }}
        />
        <ShiftSwapConfirmationModal
          isOpen={Boolean(incomingSwapRequest)}
          swapRequest={incomingSwapRequest}
          currentUser={currentUser}
          variant="light"
          onApprove={handleApproveIncomingSwap}
          onReject={handleRejectIncomingSwap}
          onClose={handleCloseIncomingSwapPopup}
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
          onTestLiveAlarm={handleTestLiveAlarm}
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

      {/* Global Live Shift Alarm Modal */}
      <LiveShiftAlarmModal
        isOpen={showLiveAlarmModal}
        alarm={activeLiveAlarm}
        currentUser={currentUser}
        variant="dark"
        isTestPreview={isTestLiveAlarm}
        onDismiss={handleDismissLiveAlarm}
        onSnooze5Min={handleSnoozeLiveAlarm}
        onOpenSchedule={() => {
          handleDismissLiveAlarm();
          setOwnerExternalNav({ id: Date.now(), section: 'menu', storeModule: 'jadwal' });
        }}
      />

      {/* Incoming Shift Swap Confirmation Pop-up */}
      <ShiftSwapConfirmationModal
        isOpen={Boolean(incomingSwapRequest)}
        swapRequest={incomingSwapRequest}
        currentUser={currentUser}
        variant="dark"
        onApprove={handleApproveIncomingSwap}
        onReject={handleRejectIncomingSwap}
        onClose={handleCloseIncomingSwapPopup}
      />

      {/* Global Processing HUD Popup */}
      <ProcessingModal />
    </>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
  );
}

