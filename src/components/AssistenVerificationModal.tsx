import React, { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  Edit3,
  ShieldQuestion,
  UserCheck,
  X,
  XCircle,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { AttendanceRecord, UserRole } from '../types';
import { PendingAssistenVerificationItem } from '../utils/attendanceAudit';
import { formatDateIndo, roleLabels } from '../utils/formatters';
import { StorageService } from '../services/storage';
import { SoundFx } from '../services/soundFx';

interface AssistenVerificationModalProps {
  isOpen: boolean;
  items: PendingAssistenVerificationItem[];
  ownerName: string;
  onGoToAttendance?: () => void;
  onClose: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const EDITABLE_ROLES: { key: UserRole; label: string }[] = [
  { key: 'assisten', label: 'Assisten' },
  { key: 'steam', label: 'Steam & Finishing' },
  { key: 'sortir', label: 'Sortir & Ukur' },
  { key: 'bongkar_ball', label: 'Bongkar Ball' },
  { key: 'host', label: 'Host Live' },
  { key: 'admin_toko', label: 'Admin Toko' },
];

export const AssistenVerificationModal: React.FC<AssistenVerificationModalProps> = ({
  isOpen,
  items,
  ownerName,
  onGoToAttendance,
  onClose,
  onNotify,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<UserRole[]>([]);

  useEffect(() => {
    if (isOpen && items.length > 0) {
      SoundFx.playChatNotificationSound(false);
    }
  }, [isOpen, items.length]);

  useEffect(() => {
    if (!isOpen) {
      setEditingId(null);
      setSelectedRoles([]);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || items.length === 0) return null;

  const handleApproveBoth = (item: PendingAssistenVerificationItem) => {
    const updated: AttendanceRecord = {
      ...item.attendanceRecord,
      ownerVerificationStatus: 'approved',
      ownerVerifiedAt: new Date().toISOString(),
      ownerVerifiedBy: ownerName || 'Owner',
    };
    StorageService.updateAttendance(updated);
    setEditingId(null);
    onNotify?.(
      `Kehadiran ${item.employeeName} (${formatDateIndo(item.date)}) disetujui sebagai Assisten & role terkait. Gaji kini terhitung.`,
      'success'
    );
  };

  const handleStartRoleEdit = (item: PendingAssistenVerificationItem) => {
    if (editingId === item.attendanceId) {
      setEditingId(null);
      setSelectedRoles([]);
      return;
    }
    const baseRoles = (item.roles.length > 0 ? item.roles : ['assisten']).filter(Boolean) as UserRole[];
    setEditingId(item.attendanceId);
    setSelectedRoles(baseRoles);
  };

  const toggleRole = (role: UserRole) => {
    setSelectedRoles((prev) => {
      if (prev.includes(role)) {
        if (prev.length <= 1) return prev;
        return prev.filter((r) => r !== role);
      }
      return [...prev, role];
    });
  };

  const handleSaveEditedRoles = (item: PendingAssistenVerificationItem) => {
    if (selectedRoles.length === 0) {
      onNotify?.('Pilih minimal 1 role pekerjaan.', 'error');
      return;
    }
    const updated: AttendanceRecord = {
      ...item.attendanceRecord,
      role: selectedRoles.join(','),
      rolesExecuted: selectedRoles,
      ownerVerificationStatus: 'approved',
      ownerVerificationReason: `Role disesuaikan & diverifikasi Owner (${selectedRoles.map((r) => roleLabels[r] || r).join(', ')}).`,
      ownerVerifiedAt: new Date().toISOString(),
      ownerVerifiedBy: ownerName || 'Owner',
    };
    StorageService.updateAttendance(updated);
    setEditingId(null);
    setSelectedRoles([]);
    onNotify?.(
      `Role kehadiran ${item.employeeName} diperbarui dan diverifikasi oleh Owner.`,
      'success'
    );
  };

  const handleReject = (item: PendingAssistenVerificationItem) => {
    const updated: AttendanceRecord = {
      ...item.attendanceRecord,
      ownerVerificationStatus: 'rejected',
      ownerVerificationReason:
        'Ditolak oleh Owner saat verifikasi overlap kehadiran Assisten & Steam/Pengukuran.',
      ownerVerifiedAt: new Date().toISOString(),
      ownerVerifiedBy: ownerName || 'Owner',
    };
    StorageService.updateAttendance(updated);
    setEditingId(null);
    onNotify?.(
      `Kehadiran ${item.employeeName} (${formatDateIndo(item.date)}) ditolak. Gaji shift ini tetap Rp 0.`,
      'info'
    );
  };

  return (
    <div
      className="fixed inset-0 z-[99997] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assisten-verification-title"
    >
      <div className="relative w-full max-w-xl rounded-3xl overflow-hidden border-2 border-amber-400/70 bg-[#111827] text-white shadow-[0_0_50px_rgba(245,158,11,0.3)]">
        {/* Header */}
        <div className="relative bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 px-5 py-4 text-white border-b border-amber-300/30">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup verifikasi"
            className="absolute top-3.5 right-3.5 p-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-start gap-3.5 pr-8">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/30 flex items-center justify-center shrink-0">
              <BellRing className="w-6 h-6 text-white animate-pulse" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-950/50 border border-amber-200/30 text-[10px] font-extrabold uppercase tracking-wider text-amber-100">
                <ShieldQuestion className="w-3 h-3" />
                Menunggu Verifikasi Owner
              </div>
              <h2
                id="assisten-verification-title"
                className="text-base sm:text-lg font-black tracking-tight text-white"
              >
                Verifikasi Kehadiran Assisten ({items.length})
              </h2>
              <p className="text-xs text-amber-50/95 leading-relaxed">
                Assisten menginput kehadiran di tanggal yang sama dengan aktivitas{' '}
                <strong>Steam / Pengukuran</strong>. Konfirmasi apakah pegawai benar bekerja sebagai Assisten dan role lain pada hari tersebut.
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-3.5">
          <div className="rounded-2xl px-3.5 py-2.5 border border-amber-500/35 bg-amber-950/40 text-xs text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Selama berstatus <strong>Menunggu Verifikasi</strong>, gaji pokok &amp; extra job untuk shift ini ditahan sementara (<strong>Rp 0</strong>) hingga Anda menyetujuinya.
            </span>
          </div>

          <div className="max-h-[48vh] overflow-y-auto space-y-3 pr-1">
            {items.map((item) => {
              const isEditingThis = editingId === item.attendanceId;
              const otherLabel =
                item.otherRoleLabels.length > 0
                  ? item.otherRoleLabels.join(' & ')
                  : 'Steam / Pengukuran';

              return (
                <div
                  key={item.key}
                  className="rounded-2xl p-3.5 sm:p-4 border border-amber-500/35 bg-slate-900/90 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                        <UserCheck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-white truncate">
                          {item.employeeName}
                        </div>
                        <div className="text-[11px] text-slate-300 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{formatDateIndo(item.date)}</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 text-cyan-300 font-semibold">
                            <Clock className="w-3 h-3" />
                            {item.salaryType === 'daily'
                              ? `${item.hoursWorked || 1} shift`
                              : `${item.hoursWorked} jam`}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Role terinput: <span className="text-white font-semibold">{item.roleLabel}</span>
                        </div>
                      </div>
                    </div>

                    <span className="shrink-0 px-2 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-extrabold uppercase">
                      Pending
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-950/80 border border-white/10 p-2.5 text-[11px] space-y-1">
                    <div className="text-amber-300 font-semibold">{item.reason}</div>
                    <div className="text-slate-200 font-bold">
                      Apakah hari ini {item.employeeName} memang benar sebagai Assisten dan {otherLabel}?
                    </div>
                    {item.notes && (
                      <div className="text-slate-400 pt-1 border-t border-white/5">
                        Catatan pegawai: &ldquo;{item.notes}&rdquo;
                      </div>
                    )}
                  </div>

                  {isEditingThis && (
                    <div className="rounded-xl bg-slate-950 border border-cyan-500/35 p-3 space-y-2.5">
                      <div className="text-[11px] font-bold text-cyan-300">
                        Pilih Role Sebenarnya pada {formatDateIndo(item.date)}:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {EDITABLE_ROLES.map((r) => {
                          const active = selectedRoles.includes(r.key);
                          return (
                            <button
                              key={r.key}
                              type="button"
                              onClick={() => toggleRole(r.key)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                active
                                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                                  : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                              }`}
                            >
                              {r.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEditedRoles(item)}
                          className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white cursor-pointer"
                        >
                          Simpan Role &amp; Setujui
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleApproveBoth(item)}
                      className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Benar, Setujui</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleStartRoleEdit(item)}
                      className="py-2 px-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Ubah Role</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleReject(item)}
                      className="py-2 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Tolak</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
            {onGoToAttendance && (
              <button
                type="button"
                onClick={onGoToAttendance}
                className="px-3.5 py-2.5 rounded-xl border border-amber-400/40 bg-amber-950/50 hover:bg-amber-900/50 text-amber-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <span>Buka Menu Kehadiran</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition cursor-pointer"
            >
              Verifikasi Nanti
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
