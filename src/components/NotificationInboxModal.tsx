import React, { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  ArrowLeftRight,
  Bell,
  CalendarClock,
  CheckCheck,
  Inbox,
  Megaphone,
  Settings,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  CurrentUser,
  ScheduleNotification,
  ShiftSwapRequest,
  StoreAnnouncement,
} from '../types';
import { StorageService } from '../services/storage';
import { canUserConfirmSwap } from '../utils/shiftSchedule';
import {
  findInvalidAttendanceWithoutSales,
  findPendingAssistenVerifications,
} from '../utils/attendanceAudit';
import { getTodayString } from '../utils/formatters';

export type InboxFilterKey = 'all' | 'unread' | 'alarm' | 'swap' | 'info';

export interface UnifiedInboxItem {
  id: string;
  source: 'schedule_notif' | 'announcement' | 'audit_assisten' | 'audit_tanggal29';
  category: 'alarm' | 'swap' | 'info';
  title: string;
  message: string;
  actorName?: string;
  createdAt: string;
  isUnread: boolean;
  rawNotif?: ScheduleNotification;
  rawAnnouncement?: StoreAnnouncement;
  pendingSwap?: ShiftSwapRequest;
}

const ANN_READ_PREFIX = 'seller_profit_inbox_ann_read_';

function getReadAnnouncementIds(storeId: string, userKey: string): Set<string> {
  try {
    const raw = StorageService.safeGetItem(`${ANN_READ_PREFIX}${storeId}_${userKey}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function markAnnouncementReadLocal(storeId: string, userKey: string, ids: string[]): void {
  try {
    const cur = getReadAnnouncementIds(storeId, userKey);
    ids.forEach((id) => {
      if (id) cur.add(id);
    });
    StorageService.safeSetItem(
      `${ANN_READ_PREFIX}${storeId}_${userKey}`,
      JSON.stringify(Array.from(cur))
    );
  } catch {}
}

export function buildUnifiedInboxItems(
  storeId: string,
  currentUser: CurrentUser
): UnifiedInboxItem[] {
  const userKey = currentUser.id || currentUser.username || currentUser.name;
  const schedNotifs = StorageService.getScheduleNotifications(storeId);
  const swaps = StorageService.getShiftSwapRequests(storeId);
  const employees = StorageService.getEmployees(storeId);
  const announcements = StorageService.getActiveAnnouncements(storeId);
  const readAnnIds = getReadAnnouncementIds(storeId, userKey);

  const items: UnifiedInboxItem[] = [];

  schedNotifs.forEach((n) => {
    const isUnread = !(n.readBy || []).includes(userKey);
    const isSwapType =
      n.type === 'swap_request' ||
      n.type === 'swap_approved' ||
      n.type === 'swap_rejected' ||
      n.type === 'swap_cancelled';
    const isAlarmType = n.type === 'live_alarm';
    const relatedSwap = n.relatedSwapId
      ? swaps.find((s) => s.id === n.relatedSwapId)
      : undefined;

    items.push({
      id: `notif-${n.id}`,
      source: 'schedule_notif',
      category: isSwapType ? 'swap' : isAlarmType ? 'alarm' : 'info',
      title: n.title,
      message: n.message,
      actorName: n.actorName,
      createdAt: n.createdAt,
      isUnread,
      rawNotif: n,
      pendingSwap:
        relatedSwap && canUserConfirmSwap(currentUser, relatedSwap, employees)
          ? relatedSwap
          : undefined,
    });
  });

  announcements.forEach((ann) => {
    items.push({
      id: `ann-${ann.id}`,
      source: 'announcement',
      category: 'info',
      title: ann.title,
      message: ann.content,
      actorName: ann.authorName,
      createdAt: ann.createdAt || ann.date,
      isUnread: !readAnnIds.has(ann.id),
      rawAnnouncement: ann,
    });
  });

  if (currentUser.isOwner) {
    const att = StorageService.getAttendance(storeId);
    const sales = StorageService.getSales(storeId);
    const employees = StorageService.getEmployees(storeId);
    const steamSortir = StorageService.getSteamSortir(storeId);

    const pendingAssisten = findPendingAssistenVerifications({
      attendance: att,
      steamSortirLogs: steamSortir,
      employees,
    });
    if (pendingAssisten.length > 0) {
      items.push({
        id: 'audit-assisten-pending',
        source: 'audit_assisten',
        category: 'info',
        title: `${pendingAssisten.length} Kehadiran Assisten Perlu Verifikasi`,
        message:
          'Konfirmasi kehadiran Assisten yang bersamaan dengan aktivitas Steam atau Pengukuran agar gaji dapat diproses.',
        actorName: 'Audit Kehadiran',
        createdAt: new Date().toISOString(),
        isUnread: true,
      });
    }

    const invalidAtt = findInvalidAttendanceWithoutSales({
      todayStr: getTodayString(),
      attendance: att,
      sales,
      employees,
      currentUser,
    });
    if (invalidAtt.length > 0) {
      items.push({
        id: 'audit-tanggal29',
        source: 'audit_tanggal29',
        category: 'info',
        title: `Audit Tanggal 29: ${invalidAtt.length} Kehadiran Tanpa Penjualan`,
        message:
          'Terdapat kehadiran yang belum memiliki transaksi penjualan pada tanggal terkait.',
        actorName: 'Audit Otomatis',
        createdAt: new Date().toISOString(),
        isUnread: true,
      });
    }
  }

  return items.sort(
    (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
  );
}

interface HeaderInboxButtonProps {
  storeId: string;
  currentUser: CurrentUser;
  theme?: 'dark' | 'light';
  onClick: () => void;
}

export const HeaderInboxButton: React.FC<HeaderInboxButtonProps> = ({
  storeId,
  currentUser,
  theme = 'dark',
  onClick,
}) => {
  const [unreadCount, setUnreadCount] = useState<number>(0);

  useEffect(() => {
    const compute = () => {
      const list = buildUnifiedInboxItems(storeId, currentUser);
      setUnreadCount(list.filter((i) => i.isUnread).length);
    };
    compute();
    const unsub = StorageService.subscribe(compute);
    const onCustom = () => compute();
    window.addEventListener('seller_profit_inbox_updated', onCustom);
    return () => {
      unsub();
      window.removeEventListener('seller_profit_inbox_updated', onCustom);
    };
  }, [storeId, currentUser]);

  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Buka Inbox Notifikasi"
      title="Inbox Riwayat Notifikasi"
      className={`relative inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer shrink-0 ${
        isDark
          ? 'border-slate-800 bg-[#111827] hover:bg-slate-800 text-slate-200'
          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
      }`}
    >
      <Inbox className={`w-4 h-4 ${unreadCount > 0 ? 'text-amber-500' : ''}`} />
      <span className="hidden sm:inline">Inbox</span>
      {unreadCount > 0 && (
        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold leading-none flex items-center justify-center">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
};

interface NotificationInboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: CurrentUser;
  theme?: 'dark' | 'light';
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onOpenJadwal?: () => void;
  onOpenPengumuman?: () => void;
  onOpenSwapConfirm?: (swap: ShiftSwapRequest) => void;
  onOpenAssistenVerify?: () => void;
  onOpenInvalidAttendance?: () => void;
}

export const NotificationInboxModal: React.FC<NotificationInboxModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  theme = 'dark',
  onNotify,
  onOpenJadwal,
  onOpenPengumuman,
  onOpenSwapConfirm,
  onOpenAssistenVerify,
  onOpenInvalidAttendance,
}) => {
  const isDark = theme === 'dark';
  const storeId = currentUser.storeId;
  const userKey = currentUser.id || currentUser.username || currentUser.name;

  const [filter, setFilter] = useState<InboxFilterKey>('all');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const refresh = () => setTick((t) => t + 1);
    const unsub = StorageService.subscribe(refresh);
    return () => unsub();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const items = useMemo(
    () => buildUnifiedInboxItems(storeId, currentUser),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storeId, currentUser, tick, isOpen]
  );

  const unreadCount = useMemo(() => items.filter((i) => i.isUnread).length, [items]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'unread') return items.filter((i) => i.isUnread);
    return items.filter((i) => i.category === filter);
  }, [items, filter]);

  if (!isOpen) return null;

  const emitInboxUpdated = () => {
    setTick((t) => t + 1);
    window.dispatchEvent(new CustomEvent('seller_profit_inbox_updated'));
  };

  const handleMarkItemRead = (item: UnifiedInboxItem) => {
    if (item.source === 'schedule_notif' && item.rawNotif) {
      StorageService.markScheduleNotificationRead(storeId, item.rawNotif.id, userKey);
    } else if (item.source === 'announcement' && item.rawAnnouncement) {
      markAnnouncementReadLocal(storeId, userKey, [item.rawAnnouncement.id]);
    }
    emitInboxUpdated();
  };

  const handleMarkAllRead = () => {
    StorageService.markAllScheduleNotificationsRead(storeId, userKey);
    const annIds = items
      .filter((i) => i.source === 'announcement' && i.rawAnnouncement)
      .map((i) => i.rawAnnouncement!.id);
    if (annIds.length > 0) {
      markAnnouncementReadLocal(storeId, userKey, annIds);
    }
    emitInboxUpdated();
    onNotify('Semua riwayat notifikasi ditandai sudah dibaca.', 'success');
  };

  const handleDeleteNotif = (item: UnifiedInboxItem) => {
    if (!currentUser.isOwner || item.source !== 'schedule_notif' || !item.rawNotif) return;
    StorageService.deleteScheduleNotification(storeId, item.rawNotif.id);
    emitInboxUpdated();
    onNotify('Notifikasi dihapus dari inbox.', 'info');
  };

  const formatRelTime = (iso: string) => {
    const ms = Date.parse(iso || '');
    if (!ms) return '';
    return new Date(ms).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const renderCategoryIcon = (item: UnifiedInboxItem) => {
    if (item.source === 'audit_assisten' || item.source === 'audit_tanggal29') {
      return <ShieldAlert className="w-4 h-4 text-rose-500" />;
    }
    if (item.source === 'announcement') {
      return <Megaphone className="w-4 h-4 text-amber-500" />;
    }
    if (item.category === 'alarm') {
      return <AlarmClock className="w-4 h-4 text-amber-500" />;
    }
    if (item.category === 'swap') {
      return <ArrowLeftRight className="w-4 h-4 text-cyan-500" />;
    }
    if (item.rawNotif?.type === 'alarm_setting_updated') {
      return <Settings className="w-4 h-4 text-blue-500" />;
    }
    return <CalendarClock className="w-4 h-4 text-indigo-500" />;
  };

  return (
    <div
      className="fixed inset-0 z-[99980] flex items-start justify-end p-3 sm:p-5 bg-slate-950/70 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-inbox-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-lg max-h-[88vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden ${
          isDark
            ? 'bg-[#0F172A] border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
            isDark ? 'border-slate-800 bg-[#111827]' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isDark ? 'bg-amber-500/15 text-amber-400' : 'bg-amber-100 text-amber-700'
              }`}
            >
              <Inbox className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 id="global-inbox-title" className="text-base font-extrabold truncate">
                  Inbox Notifikasi
                </h2>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold">
                    {unreadCount} Baru
                  </span>
                )}
              </div>
              <p className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Semua riwayat alarm, tukar shift, jadwal &amp; info toko
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                  isDark
                    ? 'bg-slate-800 border-slate-700 text-cyan-300 hover:bg-slate-700'
                    : 'bg-white border-slate-200 text-blue-700 hover:bg-blue-50'
                }`}
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Baca Semua</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Inbox"
              className={`p-2 rounded-xl transition cursor-pointer ${
                isDark ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-200 text-slate-600'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div
          className={`px-4 py-2.5 border-b flex items-center gap-1.5 overflow-x-auto ${
            isDark ? 'border-slate-800 bg-[#0B0F17]' : 'border-slate-200 bg-white'
          }`}
        >
          {(
            [
              { key: 'all', label: `Semua (${items.length})` },
              { key: 'unread', label: `Belum Dibaca (${unreadCount})` },
              { key: 'alarm', label: 'Alarm Live' },
              { key: 'swap', label: 'Tukar Shift' },
              { key: 'info', label: 'Jadwal & Info' },
            ] as { key: InboxFilterKey; label: string }[]
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                filter === f.key
                  ? isDark
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'bg-blue-600 text-white'
                  : isDark
                  ? 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Inbox Feed */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Bell className={`w-8 h-8 mx-auto opacity-30 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
              <div className="text-sm font-bold">Inbox Kosong</div>
              <p className={`text-xs max-w-xs mx-auto ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Belum ada riwayat notifikasi pada kategori ini. Semua alarm, permintaan tukar jadwal, dan pengumuman akan masuk di sini.
              </p>
            </div>
          ) : (
            filteredItems.map((item) => (
              <div
                key={item.id}
                onClick={() => item.isUnread && handleMarkItemRead(item)}
                className={`rounded-2xl p-3.5 border transition cursor-pointer ${
                  item.isUnread
                    ? isDark
                      ? 'bg-amber-500/10 border-amber-500/35 hover:border-amber-400/60'
                      : 'bg-amber-50/70 border-amber-200 hover:border-amber-300'
                    : isDark
                    ? 'bg-slate-900/60 border-slate-800 hover:border-slate-700'
                    : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      isDark ? 'bg-slate-800 border border-slate-700' : 'bg-white border border-slate-200'
                    }`}
                  >
                    {renderCategoryIcon(item)}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {item.isUnread && (
                          <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                        )}
                        <h3 className="text-xs sm:text-sm font-extrabold leading-snug">
                          {item.title}
                        </h3>
                      </div>
                      {currentUser.isOwner && item.source === 'schedule_notif' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteNotif(item);
                          }}
                          title="Hapus notifikasi"
                          className={`p-1 rounded-lg transition shrink-0 cursor-pointer ${
                            isDark
                              ? 'text-slate-500 hover:text-rose-400 hover:bg-rose-950/50'
                              : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      {item.message}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className={`text-[10px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {item.actorName ? `${item.actorName} • ` : ''}
                        {formatRelTime(item.createdAt)}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {item.pendingSwap && onOpenSwapConfirm && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkItemRead(item);
                              onClose();
                              onOpenSwapConfirm(item.pendingSwap!);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold transition cursor-pointer"
                          >
                            Konfirmasi Tukar
                          </button>
                        )}
                        {(item.category === 'alarm' || item.category === 'swap' || item.rawNotif?.type === 'schedule_updated' || item.rawNotif?.type === 'alarm_setting_updated') &&
                          !item.pendingSwap &&
                          onOpenJadwal && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMarkItemRead(item);
                                onClose();
                                onOpenJadwal();
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                                isDark
                                  ? 'border-slate-700 text-cyan-300 hover:bg-slate-800'
                                  : 'border-blue-200 text-blue-700 hover:bg-blue-50'
                              }`}
                            >
                              Lihat Jadwal
                            </button>
                          )}
                        {item.source === 'announcement' && onOpenPengumuman && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkItemRead(item);
                              onClose();
                              onOpenPengumuman();
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                              isDark
                                ? 'border-slate-700 text-amber-300 hover:bg-slate-800'
                                : 'border-amber-200 text-amber-700 hover:bg-amber-50'
                            }`}
                          >
                            Buka Info
                          </button>
                        )}
                        {item.source === 'audit_assisten' && onOpenAssistenVerify && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onClose();
                              onOpenAssistenVerify();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-bold transition cursor-pointer"
                          >
                            Verifikasi
                          </button>
                        )}
                        {item.source === 'audit_tanggal29' && onOpenInvalidAttendance && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onClose();
                              onOpenInvalidAttendance();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold transition cursor-pointer"
                          >
                            Tinjau Audit
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
