import React, { useEffect, useState } from 'react';
import {
  AlarmClock,
  BellRing,
  CalendarClock,
  Clock,
  Radio,
  ShieldCheck,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CurrentUser } from '../types';
import {
  TriggeredLiveAlarmInfo,
  WEEK_DAY_LABELS,
  doesUserMatchStaffName,
  formatMinutesAsClock,
  parseTimeToMinutes,
} from '../utils/shiftSchedule';
import { SoundFx } from '../services/soundFx';

interface LiveShiftAlarmModalProps {
  isOpen: boolean;
  alarm: TriggeredLiveAlarmInfo | null;
  currentUser: CurrentUser;
  variant?: 'dark' | 'light';
  isTestPreview?: boolean;
  onDismiss: () => void;
  onSnooze5Min?: () => void;
  onOpenSchedule?: () => void;
}

export const LiveShiftAlarmModal: React.FC<LiveShiftAlarmModalProps> = ({
  isOpen,
  alarm,
  currentUser,
  variant = 'dark',
  isTestPreview = false,
  onDismiss,
  onSnooze5Min,
  onOpenSchedule,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [isSoundMuted, setIsSoundMuted] = useState<boolean>(() => SoundFx.getMuted());

  useEffect(() => {
    if (!isOpen) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const handleDismissAlarm = React.useCallback(() => {
    SoundFx.stopLiveAlarmSound();
    onDismiss();
  }, [onDismiss]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleDismissAlarm();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleDismissAlarm]);

  if (!isOpen || !alarm) return null;

  const isDark = variant === 'dark';
  const shiftLabel =
    alarm.shift === 'pagi' ? 'Shift Pagi' : alarm.shift === 'siang' ? 'Shift Siang' : 'Shift Malam';

  const startSec = parseTimeToMinutes(alarm.startTime, false) * 60;
  const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const liveCountdownSec = isTestPreview ? alarm.secondsUntilStart : startSec - nowSec;
  const isStarted = liveCountdownSec <= 0;

  const isPrimaryMe = doesUserMatchStaffName(
    currentUser,
    alarm.slot.primaryStaffName,
    alarm.slot.primaryEmployeeId
  );
  const isAdminMe = Boolean(
    alarm.slot.adminStaffName &&
      doesUserMatchStaffName(currentUser, alarm.slot.adminStaffName, alarm.slot.adminEmployeeId)
  );
  const isMyShift = isPrimaryMe || isAdminMe;

  const handleToggleMute = () => {
    const muted = SoundFx.toggleMute();
    if (muted) {
      SoundFx.stopLiveAlarmSound();
    }
    setIsSoundMuted(muted);
  };

  return (
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-fade-in"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="live-shift-alarm-title"
    >
      <div
        className={`relative w-full max-w-md rounded-3xl overflow-hidden border-2 shadow-2xl ${
          isDark
            ? 'bg-[#0F172A] border-amber-500/70 text-white shadow-amber-500/20'
            : 'bg-white border-amber-400 text-slate-900 shadow-amber-500/20'
        }`}
      >
        {/* Header */}
        <div className="relative bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 px-5 py-4 text-white">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-black/25 text-[10px] font-extrabold uppercase tracking-wider">
              <Radio className="w-3 h-3 animate-pulse" />
              {isTestPreview ? 'Tes Alarm Live' : 'Alarm Sebelum Live'}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleToggleMute}
                title={isSoundMuted ? 'Nyalakan suara alarm' : 'Bisukan suara'}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition cursor-pointer"
              >
                {isSoundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleDismissAlarm}
                aria-label="Tutup alarm"
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
              <AlarmClock className="w-7 h-7 text-white animate-bounce" />
            </div>
            <div>
              <h2 id="live-shift-alarm-title" className="text-lg sm:text-xl font-black tracking-tight">
                {isStarted ? 'Waktunya Mulai Live!' : 'Bersiap Memulai Live!'}
              </h2>
              <p className="text-xs text-amber-50/95 font-medium">
                Minggu {alarm.week} • {WEEK_DAY_LABELS[alarm.day]} • {shiftLabel} ({alarm.startTime.replace(':', '.')}–
                {alarm.endTime.replace(':', '.')})
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Countdown block */}
          <div
            className={`rounded-2xl p-4 border text-center ${
              isDark
                ? 'bg-amber-500/10 border-amber-500/30'
                : 'bg-amber-50 border-amber-200'
            }`}
          >
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-500 mb-1">
              <Clock className="w-3.5 h-3.5" />
              {isStarted ? 'Sesi Sudah Dimulai' : 'Hitung Mundur Menuju Live'}
            </div>
            <div className={`text-2xl sm:text-3xl font-black font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {isStarted ? 'LIVE SEKARANG' : formatMinutesAsClock(liveCountdownSec)}
            </div>
          </div>

          {/* Assigned Personnel */}
          <div
            className={`rounded-2xl p-4 border space-y-2.5 ${
              isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Petugas Shift Terjadwal
              </span>
              {isMyShift && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  <UserCheck className="w-3 h-3" />
                  Giliran Anda
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div
                className={`rounded-xl px-3 py-2.5 border ${
                  isPrimaryMe
                    ? 'border-emerald-500/50 bg-emerald-500/10'
                    : isDark
                    ? 'border-slate-800 bg-slate-950/60'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className={`text-[10px] font-semibold uppercase ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {alarm.slot.primaryRoleLabel || 'Host / Utama'}
                </div>
                <div className={`text-sm font-bold mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {alarm.slot.primaryStaffName || '-'}
                </div>
              </div>

              <div
                className={`rounded-xl px-3 py-2.5 border ${
                  isAdminMe
                    ? 'border-emerald-500/50 bg-emerald-500/10'
                    : isDark
                    ? 'border-slate-800 bg-slate-950/60'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className={`text-[10px] font-semibold uppercase ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Admin Shift
                </div>
                <div className={`text-sm font-bold mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {alarm.slot.adminStaffName ? (
                    alarm.slot.adminStaffName
                  ) : (
                    <span className={isDark ? 'text-slate-400 font-medium text-xs' : 'text-slate-500 font-medium text-xs'}>
                      {alarm.slot.noAdminNote || 'Tidak ada Admin'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={handleDismissAlarm}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 text-white font-bold text-sm shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              Siap & Matikan Alarm
            </button>

            <div className="grid grid-cols-2 gap-2">
              {onSnooze5Min && !isTestPreview && (
                <button
                  type="button"
                  onClick={() => {
                    SoundFx.stopLiveAlarmSound();
                    onSnooze5Min();
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    isDark
                      ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                      : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <BellRing className="w-3.5 h-3.5 text-amber-500" />
                  Tunda 5 Menit
                </button>
              )}

              {onOpenSchedule && (
                <button
                  type="button"
                  onClick={() => {
                    SoundFx.stopLiveAlarmSound();
                    onOpenSchedule();
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    !onSnooze5Min || isTestPreview ? 'col-span-2' : ''
                  } ${
                    isDark
                      ? 'bg-slate-800 border-slate-700 text-cyan-300 hover:bg-slate-700'
                      : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                  }`}
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  Lihat Jadwal Shift
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
