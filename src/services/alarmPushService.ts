import { CurrentUser, ShiftSwapRequest, StoreShiftSchedule } from '../types';
import { TriggeredLiveAlarmInfo, WEEK_DAY_LABELS } from '../utils/shiftSchedule';

const ALARM_SW_SHOWN_PREFIX = 'seller_profit_os_notif_shown_';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

class AlarmPushServiceClass {
  private swRegistration: ServiceWorkerRegistration | null = null;
  private isRegistering = false;

  public isNotificationSupported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
  }

  public getPermissionState(): NotificationPermissionState {
    if (!this.isNotificationSupported()) return 'unsupported';
    return window.Notification.permission;
  }

  public async ensureServiceWorkerRegistered(): Promise<ServiceWorkerRegistration | null> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
    if (this.swRegistration) return this.swRegistration;
    if (this.isRegistering) {
      return await navigator.serviceWorker.ready.catch(() => null);
    }

    this.isRegistering = true;
    try {
      const existing = await navigator.serviceWorker.getRegistration('/');
      if (existing) {
        this.swRegistration = existing;
        return existing;
      }
      // In production, VitePWA registers /sw.js which already imports /alarm-sw.js
      if (import.meta.env.PROD) {
        const readyReg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
        ]).catch(() => null);
        if (readyReg) {
          this.swRegistration = readyReg;
          return readyReg;
        }
      }
      // Fallback registration (used in dev mode where VitePWA devOptions is disabled)
      const reg = await navigator.serviceWorker.register('/alarm-sw.js', { scope: '/' });
      this.swRegistration = reg;
      return reg;
    } catch {
      return null;
    } finally {
      this.isRegistering = false;
    }
  }

  public async requestNotificationPermissionAndRegister(): Promise<NotificationPermissionState> {
    if (!this.isNotificationSupported()) return 'unsupported';
    try {
      let permission = window.Notification.permission;
      if (permission === 'default') {
        permission = await window.Notification.requestPermission();
      }
      const reg = await this.ensureServiceWorkerRegistered();
      if (reg && permission === 'granted') {
        await this.registerPeriodicAlarmSync(reg);
      }
      return permission;
    } catch {
      return this.getPermissionState();
    }
  }

  private async registerPeriodicAlarmSync(reg: ServiceWorkerRegistration): Promise<void> {
    try {
      const periodicSync = (reg as any).periodicSync;
      if (periodicSync && typeof periodicSync.register === 'function') {
        if ('permissions' in navigator) {
          const status = await (navigator.permissions as any)
            .query({ name: 'periodic-background-sync' })
            .catch(() => null);
          if (status && status.state !== 'granted') return;
        }
        await periodicSync.register('seller-profit-alarm-sync', {
          minInterval: 15 * 60 * 1000,
        });
      }
    } catch {
      // Periodic background sync optional by browser
    }
  }

  public async syncAlarmStateToServiceWorker(
    storeId: string,
    schedule: StoreShiftSchedule | null,
    user: CurrentUser | null,
    approvedSwaps: ShiftSwapRequest[] = []
  ): Promise<void> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      const reg = await this.ensureServiceWorkerRegistered();
      if (!reg) return;
      const targetWorker = reg.active || reg.waiting || reg.installing || navigator.serviceWorker.controller;
      if (targetWorker) {
        const activeSwaps = (approvedSwaps || []).filter((r) => r && r.status === 'approved');
        targetWorker.postMessage({
          type: 'SYNC_ALARM_CONFIG',
          payload: {
            storeId,
            schedule,
            approvedSwaps: activeSwaps,
            user: user
              ? {
                  id: user.id,
                  employeeProfileId: user.employeeProfile?.id || '',
                  name: user.name,
                  username: user.username,
                  isOwner: user.isOwner,
                }
              : null,
            syncedAt: Date.now(),
          },
        });
      }
    } catch {}
  }

  public async showOsLiveAlarmNotification(
    alarm: TriggeredLiveAlarmInfo,
    options?: { isTest?: boolean }
  ): Promise<boolean> {
    if (!this.isNotificationSupported()) return false;
    if (window.Notification.permission !== 'granted') return false;

    const dedupeKey = `${ALARM_SW_SHOWN_PREFIX}${alarm.alarmKey}`;
    if (!options?.isTest) {
      try {
        if (localStorage.getItem(dedupeKey) === '1') return false;
        localStorage.setItem(dedupeKey, '1');
      } catch {}
    }

    const shiftCap = alarm.shift === 'pagi' ? 'Shift Pagi' : alarm.shift === 'siang' ? 'Shift Siang' : 'Shift Malam';
    const staffSummary = alarm.slot?.adminStaffName
      ? `${alarm.slot.primaryStaffName} + ${alarm.slot.adminStaffName}`
      : alarm.slot?.primaryStaffName || 'Tim Live';
    const timingText = alarm.isLiveStarted
      ? 'Waktunya mulai Live sekarang!'
      : `${alarm.minutesUntilStart} menit lagi Live dimulai`;

    const title = options?.isTest
      ? `Tes Alarm Live: ${shiftCap}`
      : `Alarm Live: ${shiftCap} (${alarm.startTime.replace(':', '.')})`;
    const body = `${timingText} • ${WEEK_DAY_LABELS[alarm.day]} • Petugas: ${staffSummary}`;

    try {
      const reg = await this.ensureServiceWorkerRegistered();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          vibrate: [350, 150, 350, 150, 500],
          requireInteraction: true,
          renotify: true,
          tag: options?.isTest ? `test-alarm-${Date.now()}` : `live-alarm-${alarm.alarmKey}`,
          data: {
            url: '/?open_jadwal=1',
            alarmKey: alarm.alarmKey,
          },
        } as NotificationOptions);
        return true;
      }

      new window.Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        tag: options?.isTest ? `test-alarm-${Date.now()}` : `live-alarm-${alarm.alarmKey}`,
      });
      return true;
    } catch {
      return false;
    }
  }

  public async showOsSwapNotification(swap: ShiftSwapRequest): Promise<boolean> {
    if (!this.isNotificationSupported()) return false;
    if (window.Notification.permission !== 'granted') return false;
    const dedupeKey = `${ALARM_SW_SHOWN_PREFIX}swap_${swap.id}`;
    try {
      if (localStorage.getItem(dedupeKey) === '1') return false;
      localStorage.setItem(dedupeKey, '1');
    } catch {}

    const requesterLabel = swap.requestedByName || swap.fromStaffName;
    const isTakeover = swap.swapType === 'takeover_slot';
    const title = isTakeover
      ? `Permintaan Ganti Jadwal dari ${requesterLabel}`
      : `Permintaan Tukar Jadwal dari ${requesterLabel}`;
    const body = `${requesterLabel} ${
      isTakeover ? 'mengajukan ganti shift' : 'mengajukan tukar shift'
    } (${WEEK_DAY_LABELS[swap.fromDay]} ${swap.fromShift}). Ketuk untuk konfirmasi.`;
    const deepUrl = `/?open_jadwal=1&swap_id=${encodeURIComponent(swap.id)}`;

    try {
      const reg = await this.ensureServiceWorkerRegistered();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          vibrate: [350, 150, 350, 150, 500],
          requireInteraction: true,
          renotify: true,
          tag: `swap-${swap.id}`,
          data: { url: deepUrl, swapId: swap.id },
        } as NotificationOptions);
        return true;
      }
      new window.Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        tag: `swap-${swap.id}`,
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Encodes uploaded audio File or recorded Blob to a Firestore-safe Data URL (<= 460 KB).
   * If raw file exceeds 360 KB, decodes via AudioContext and downsamples to 16kHz mono WAV (up to 12s).
   */
  public async encodeAudioToCompactDataUrl(
    input: File | Blob
  ): Promise<{ dataUrl: string; durationSec: number; mimeType: string }> {
    const MAX_RAW_BYTES = 340 * 1024;
    const rawMime = input.type || 'audio/webm';

    if (input.size <= MAX_RAW_BYTES) {
      const dataUrl = await this.blobToBase64DataUrl(input);
      const durationSec = await this.estimateAudioDuration(dataUrl);
      return { dataUrl, durationSec, mimeType: rawMime };
    }

    // Downsample via AudioContext -> 16kHz mono PCM WAV capped at 11.5 seconds (~368 KB raw -> ~490 KB base64)
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Ukuran file terlalu besar (>340 KB) dan browser tidak mendukung kompresi audio.');
    }

    const arrayBuf = await input.arrayBuffer();
    const decodeCtx = new AudioCtx();
    try {
      const decoded = await decodeCtx.decodeAudioData(arrayBuf.slice(0));
      const targetSampleRate = 16000;
      const maxDuration = 11.5;
      const usedDuration = Math.min(decoded.duration || maxDuration, maxDuration);
      const targetLength = Math.max(1, Math.floor(usedDuration * targetSampleRate));

      const OfflineCtx = (window as any).OfflineAudioContext || (window as any).webkitOfflineAudioContext;
      if (!OfflineCtx) {
        throw new Error('Browser tidak mendukung kompresi audio.');
      }

      const offline = new OfflineCtx(1, targetLength, targetSampleRate);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(0, 0, usedDuration);
      const rendered = await offline.startRendering();

      const wavBlob = this.audioBufferToMono16BitWav(rendered);
      const dataUrl = await this.blobToBase64DataUrl(wavBlob);
      if (dataUrl.length > 700000) {
        throw new Error('Audio masih terlalu besar untuk disimpan. Gunakan klip berdurasi di bawah 10 detik.');
      }
      return {
        dataUrl,
        durationSec: Number(usedDuration.toFixed(1)),
        mimeType: 'audio/wav',
      };
    } finally {
      decodeCtx.close().catch(() => {});
    }
  }

  private async estimateAudioDuration(dataUrl: string): Promise<number> {
    if (typeof window === 'undefined') return 0;
    return await new Promise((resolve) => {
      try {
        const audio = new Audio();
        audio.preload = 'metadata';
        audio.onloadedmetadata = () => {
          const d = Number.isFinite(audio.duration) ? Number(audio.duration.toFixed(1)) : 0;
          resolve(d);
        };
        audio.onerror = () => resolve(0);
        audio.src = dataUrl;
        setTimeout(() => resolve(0), 1500);
      } catch {
        resolve(0);
      }
    });
  }

  private blobToBase64DataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca file audio.'));
      reader.readAsDataURL(blob);
    });
  }

  private audioBufferToMono16BitWav(buffer: AudioBuffer): Blob {
    const channelData = buffer.getChannelData(0);
    const length = channelData.length * 2 + 44;
    const view = new DataView(new ArrayBuffer(length));
    let pos = 0;

    const writeUint16 = (v: number) => {
      view.setUint16(pos, v, true);
      pos += 2;
    };
    const writeUint32 = (v: number) => {
      view.setUint32(pos, v, true);
      pos += 4;
    };

    writeUint32(0x46464952); // RIFF
    writeUint32(length - 8);
    writeUint32(0x45564157); // WAVE
    writeUint32(0x20746d66); // fmt
    writeUint32(16);
    writeUint16(1);
    writeUint16(1); // mono
    writeUint32(buffer.sampleRate);
    writeUint32(buffer.sampleRate * 2);
    writeUint16(2);
    writeUint16(16);
    writeUint32(0x61746164); // data
    writeUint32(length - pos - 4);

    for (let i = 0; i < channelData.length; i++) {
      const s = Math.max(-1, Math.min(1, channelData[i]));
      view.setInt16(pos, s < 0 ? s * 32768 : s * 32767, true);
      pos += 2;
    }
    return new Blob([view.buffer], { type: 'audio/wav' });
  }
}

export const alarmPushService = new AlarmPushServiceClass();
