import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  MessageSquareText,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { CurrentUser, ShiftSwapRequest } from '../types';
import {
  WEEK_DAY_LABELS,
  canUserConfirmSwap,
  formatShortIndonesianDate,
  formatSlotShortLabel,
  getSwapApprover,
  isSwapRequester,
} from '../utils/shiftSchedule';
import { StorageService } from '../services/storage';
import { SoundFx } from '../services/soundFx';

interface ShiftSwapConfirmationModalProps {
  isOpen: boolean;
  swapRequest: ShiftSwapRequest | null;
  currentUser: CurrentUser;
  variant?: 'dark' | 'light';
  onApprove: (swapId: string, responseNote: string) => void;
  onReject: (swapId: string, responseNote: string) => void;
  onCancelRequest?: (swapId: string) => void;
  onClose: () => void;
}

export const ShiftSwapConfirmationModal: React.FC<ShiftSwapConfirmationModalProps> = ({
  isOpen,
  swapRequest,
  currentUser,
  variant = 'dark',
  onApprove,
  onReject,
  onCancelRequest,
  onClose,
}) => {
  const [responseNote, setResponseNote] = useState('');

  useEffect(() => {
    if (isOpen) {
      setResponseNote('');
      SoundFx.playHologramOpen();
    }
  }, [isOpen, swapRequest?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || !swapRequest) return null;

  const isDark = variant === 'dark';
  const approver = getSwapApprover(swapRequest);
  const isRequester = isSwapRequester(currentUser, swapRequest);
  const storeEmployees = StorageService.getEmployees(swapRequest.storeId);
  const canConfirm = canUserConfirmSwap(currentUser, swapRequest, storeEmployees);
  const canCancel =
    swapRequest.status === 'pending' &&
    (isRequester || currentUser.isOwner) &&
    Boolean(onCancelRequest);

  const fromLabel = formatSlotShortLabel(
    swapRequest.fromWeek,
    swapRequest.fromDay,
    swapRequest.fromShift,
    swapRequest.fromRoleLabel || (swapRequest.fromPosition === 'admin' ? 'Admin' : 'Host')
  );

  const toLabel =
    swapRequest.swapType === 'swap_slot' && swapRequest.toWeek && swapRequest.toDay && swapRequest.toShift
      ? formatSlotShortLabel(
          swapRequest.toWeek,
          swapRequest.toDay,
          swapRequest.toShift,
          swapRequest.toRoleLabel || (swapRequest.toPosition === 'admin' ? 'Admin' : 'Host')
        )
      : `Menggantikan shift ${WEEK_DAY_LABELS[swapRequest.fromDay]}`;

  const isTakeover = swapRequest.swapType === 'takeover_slot';
  const requesterLabel = swapRequest.requestedByName || swapRequest.fromStaffName || 'Pegawai';
  const approverLabel = approver.staffName || swapRequest.toStaffName || 'Rekan';
  const isCoverOffer =
    isTakeover &&
    approverLabel.trim().toLowerCase() === (swapRequest.fromStaffName || '').trim().toLowerCase();

  const headerBadge = isTakeover
    ? isCoverOffer
      ? 'Penawaran Pengganti Shift'
      : 'Permintaan Pengganti Shift'
    : 'Konfirmasi Tukar Jadwal Sementara';

  const headerTitle = isTakeover
    ? isCoverOffer
      ? `${requesterLabel} Menawarkan Penggantian Jadwal`
      : `${requesterLabel} Meminta Anda Menggantikan Jadwal`
    : `${requesterLabel} Mengajukan Tukar Jadwal`;

  const headerSubtitle = isTakeover
    ? isCoverOffer
      ? `Ditujukan kepada ${approverLabel} untuk menyetujui penggantian shift.`
      : `Meminta konfirmasi ${approverLabel} untuk menggantikan shift ini.`
    : `Ditujukan kepada ${approverLabel} untuk konfirmasi persetujuan.`;

  return (
    <div
      className="fixed inset-0 z-[99998] flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="swap-confirm-modal-title"
    >
      <div
        className={`relative w-full max-w-lg max-h-[92vh] flex flex-col rounded-3xl overflow-hidden border shadow-2xl ${
          isDark
            ? 'bg-[#0F172A] border-cyan-500/50 text-white'
            : 'bg-white border-blue-200 text-slate-900'
        }`}
      >
        {/* Header */}
        <div className="relative shrink-0 bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 px-5 py-4 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pop-up konfirmasi"
            className="absolute top-3.5 right-3.5 p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-start gap-3.5 pr-8">
            <div className="w-11 h-11 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/20 text-[10px] font-bold uppercase tracking-wider mb-1">
                <CalendarClock className="w-3 h-3" />
                {headerBadge}
              </div>
              <h2 id="swap-confirm-modal-title" className="text-base sm:text-lg font-extrabold leading-tight">
                {headerTitle}
              </h2>
              <p className="text-xs text-blue-100 mt-0.5">
                {headerSubtitle}
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1">
          <div
            className={`rounded-2xl px-3.5 py-2.5 border text-xs flex items-start gap-2 ${
              isDark
                ? 'bg-cyan-500/10 border-cyan-500/35 text-cyan-200'
                : 'bg-blue-50 border-blue-200 text-blue-800'
            }`}
          >
            <CalendarClock className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
            <div>
              <span className="font-extrabold block text-[11px]">
                Berlaku Saat Diminta Saja
                {swapRequest.effectiveDate
                  ? ` • ${formatShortIndonesianDate(swapRequest.effectiveDate, true)}`
                  : ''}
                {swapRequest.swapType === 'swap_slot' &&
                swapRequest.toEffectiveDate &&
                swapRequest.toEffectiveDate !== swapRequest.effectiveDate
                  ? ` ⇄ ${formatShortIndonesianDate(swapRequest.toEffectiveDate, true)}`
                  : ''}
              </span>
              <span className="text-[11px] opacity-90">
                Jadwal yang tampil akan berubah setelah disetujui dan otomatis kembali ke jadwal asli setelah sesi selesai.
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              className={`rounded-2xl p-3.5 border ${
                isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Shift Pertama
              </div>
              <div className="text-sm font-extrabold mt-1 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-cyan-500 shrink-0" />
                <span>{swapRequest.fromStaffName}</span>
              </div>
              <div className={`text-xs mt-1.5 font-medium ${isDark ? 'text-cyan-300' : 'text-blue-700'}`}>
                {fromLabel}
              </div>
              {swapRequest.effectiveDate && (
                <div className={`text-[11px] mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {formatShortIndonesianDate(swapRequest.effectiveDate, true)}
                </div>
              )}
            </div>

            <div
              className={`rounded-2xl p-3.5 border ${
                isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-blue-50/70 border-blue-200'
              }`}
            >
              <div className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {swapRequest.swapType === 'swap_slot' ? 'Shift Kedua' : 'Pengganti'}
              </div>
              <div className="text-sm font-extrabold mt-1 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{swapRequest.toStaffName}</span>
              </div>
              <div className={`text-xs mt-1.5 font-medium ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                {toLabel}
              </div>
              {swapRequest.swapType === 'swap_slot' && swapRequest.toEffectiveDate && (
                <div className={`text-[11px] mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {formatShortIndonesianDate(swapRequest.toEffectiveDate, true)}
                </div>
              )}
            </div>
          </div>

          {swapRequest.reason && (
            <div
              className={`rounded-2xl px-3.5 py-2.5 border text-xs flex items-start gap-2 ${
                isDark ? 'bg-slate-900/60 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <MessageSquareText className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold block text-[11px] mb-0.5">Alasan Pengajuan:</span>
                <span>{swapRequest.reason}</span>
              </div>
            </div>
          )}

          {swapRequest.ruleWarnings && swapRequest.ruleWarnings.length > 0 && (
            <div
              className={`rounded-2xl px-3.5 py-2.5 border text-xs space-y-1 ${
                isDark
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                Catatan Ketentuan Jadwal:
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                {swapRequest.ruleWarnings.slice(0, 4).map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {canConfirm && (
            <div>
              <label
                className={`block text-xs font-bold mb-1.5 ${
                  isDark ? 'text-slate-300' : 'text-slate-700'
                }`}
              >
                Catatan Konfirmasi (Opsional)
              </label>
              <input
                type="text"
                value={responseNote}
                onChange={(e) => setResponseNote(e.target.value)}
                placeholder="Contoh: Oke siap tukar, saya masuk shift tersebut."
                className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none transition ${
                  isDark
                    ? 'bg-slate-900 border-slate-700 text-white placeholder-slate-500 focus:border-cyan-400'
                    : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-blue-500'
                }`}
              />
            </div>
          )}

          {!canConfirm && swapRequest.status === 'pending' && (
            <div
              className={`rounded-xl px-3.5 py-2.5 border text-xs flex items-center gap-2 ${
                isDark
                  ? 'bg-slate-900 border-slate-800 text-slate-300'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              <Clock className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                Menunggu konfirmasi persetujuan dari akun <strong>{approver.staffName}</strong>.
              </span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col gap-2 pt-1">
            {canConfirm && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onApprove(swapRequest.id, responseNote)}
                  className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Setujui & Tukar Jadwal
                </button>
                <button
                  type="button"
                  onClick={() => onReject(swapRequest.id, responseNote)}
                  className="py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  Tolak Tukar Jadwal
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              {canCancel && onCancelRequest && (
                <button
                  type="button"
                  onClick={() => onCancelRequest(swapRequest.id)}
                  className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    isDark
                      ? 'bg-rose-950/50 border-rose-700/50 text-rose-300 hover:bg-rose-900/60'
                      : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                  }`}
                >
                  Batalkan Pengajuan
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
