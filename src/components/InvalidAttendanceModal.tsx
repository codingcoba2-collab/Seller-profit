import React, { useEffect } from 'react';
import { ShieldAlert, AlertTriangle, CalendarX2, Clock, UserX, X, ArrowRight } from 'lucide-react';
import { InvalidAttendanceItem } from '../utils/attendanceAudit';
import { formatDateIndo } from '../utils/formatters';
import { SoundFx } from '../services/soundFx';

interface InvalidAttendanceModalProps {
  isOpen: boolean;
  items: InvalidAttendanceItem[];
  todayStr: string;
  variant?: 'dark' | 'light';
  canNavigateToViews?: boolean;
  onGoToAttendance?: () => void;
  onGoToSales?: () => void;
  onClose: () => void;
}

export const InvalidAttendanceModal: React.FC<InvalidAttendanceModalProps> = ({
  isOpen,
  items,
  todayStr,
  variant = 'dark',
  canNavigateToViews = false,
  onGoToAttendance,
  onGoToSales,
  onClose,
}) => {
  useEffect(() => {
    if (isOpen && items.length > 0) {
      SoundFx.playRobotErrorSound();
    }
  }, [isOpen, items.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || items.length === 0) return null;

  const isDark = variant === 'dark';

  return (
    <div
      className="fixed inset-0 z-[99998] flex items-center justify-center p-4 bg-red-950/75 backdrop-blur-md animate-fade-in"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="invalid-attendance-title"
    >
      <div
        className={`relative w-full max-w-lg rounded-3xl overflow-hidden border-2 border-red-500 shadow-[0_0_50px_rgba(239,68,68,0.5)] ${
          isDark ? 'bg-[#19090d] text-white' : 'bg-white text-slate-900'
        }`}
      >
        {/* Solid Red Warning Header */}
        <div className="relative bg-gradient-to-r from-red-600 via-rose-600 to-red-700 px-5 py-4 text-white border-b border-red-400/40">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup peringatan"
            className="absolute top-3.5 right-3.5 p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-start gap-3.5 pr-8">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
              <ShieldAlert className="w-7 h-7 text-white animate-pulse" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-red-950/50 border border-red-200/30 text-[10px] font-extrabold uppercase tracking-wider text-red-100">
                <AlertTriangle className="w-3 h-3" />
                Audit Otomatis Tanggal 29
              </div>
              <h2
                id="invalid-attendance-title"
                className="text-lg sm:text-xl font-black tracking-tight text-white"
              >
                Kehadiran Tidak Sah
              </h2>
              <p className="text-xs text-red-100/95 leading-relaxed">
                Periksa data per {formatDateIndo(todayStr)} — ditemukan{' '}
                <strong className="font-black underline decoration-white/60">
                  {items.length} data kehadiran
                </strong>{' '}
                yang tidak memiliki penginputan nama pegawai pada data penjualan di tanggal yang sama.
              </p>
            </div>
          </div>
        </div>

        {/* Body Content */}
        <div className="p-4 sm:p-5 space-y-3.5">
          <div
            className={`rounded-2xl px-3.5 py-2.5 border text-xs leading-relaxed flex items-start gap-2.5 ${
              isDark
                ? 'bg-red-950/70 border-red-500/40 text-red-200'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <CalendarX2 className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
            <span>
              Pegawai sudah melakukan input di <strong>Kehadiran</strong>, namun di menu{' '}
              <strong>Penjualan</strong> pada tanggal tersebut tidak ada transaksi atas namanya.{' '}
              <strong className="underline">Gaji kehadiran tidak dihitung (Rp 0)</strong> sampai penjualan di tanggal tersebut terinput.
            </span>
          </div>

          <div className="max-h-[42vh] overflow-y-auto space-y-2.5 pr-1">
            {items.map((item) => (
              <div
                key={item.key}
                className={`rounded-2xl p-3.5 border transition ${
                  isDark
                    ? 'bg-red-950/45 border-red-500/35'
                    : 'bg-rose-50/80 border-red-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        isDark ? 'bg-red-500/20 text-red-400' : 'bg-red-100 text-red-600'
                      }`}
                    >
                      <UserX className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-bold text-sm truncate ${
                            isDark ? 'text-white' : 'text-slate-900'
                          }`}
                        >
                          {item.employeeName}
                        </span>
                        {item.traineeName && (
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                              isDark
                                ? 'bg-red-900/50 border-red-500/40 text-red-200'
                                : 'bg-white border-red-200 text-red-700'
                            }`}
                          >
                            Calon: {item.traineeName}
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          isDark ? 'text-red-200/80' : 'text-red-700/90'
                        }`}
                      >
                        Role: <span className="font-semibold">{item.roleLabel}</span>
                      </div>
                    </div>
                  </div>

                  <span className="shrink-0 px-2 py-1 rounded-lg bg-red-600 text-white text-[10px] font-extrabold uppercase tracking-wide shadow-sm">
                    Tidak Sah
                  </span>
                </div>

                <div
                  className={`mt-2.5 pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                    isDark
                      ? 'border-red-500/25 text-red-200'
                      : 'border-red-200/80 text-red-800'
                  }`}
                >
                  <span className="font-semibold">
                    Tanggal: {formatDateIndo(item.date)}
                    {item.isToday ? ' (Hari Ini)' : ''}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Clock className="w-3 h-3 text-red-500" />
                    {item.salaryType === 'daily'
                      ? `${item.hoursWorked || 1} shift`
                      : `${item.hoursWorked} jam`}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Action Footer */}
          <div
            className={`pt-3 border-t flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 ${
              isDark ? 'border-red-500/25' : 'border-red-100'
            }`}
          >
            {canNavigateToViews && onGoToAttendance && (
              <button
                type="button"
                onClick={onGoToAttendance}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  isDark
                    ? 'border-red-500/50 bg-red-950/60 hover:bg-red-900/60 text-red-200'
                    : 'border-red-300 bg-red-50 hover:bg-red-100 text-red-700'
                }`}
              >
                Cek Kehadiran
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {canNavigateToViews && onGoToSales && (
              <button
                type="button"
                onClick={onGoToSales}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  isDark
                    ? 'border-red-500/50 bg-red-950/60 hover:bg-red-900/60 text-red-200'
                    : 'border-red-300 bg-red-50 hover:bg-red-100 text-red-700'
                }`}
              >
                Cek Penjualan
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-95 text-white text-xs font-black shadow-lg shadow-red-600/30 transition cursor-pointer"
            >
              Saya Mengerti
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
