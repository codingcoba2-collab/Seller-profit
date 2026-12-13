import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Package,
  RotateCcw,
  Send,
  Share2,
  X,
} from 'lucide-react';
import {
  OWNER_WA_GROUP_LINK,
  buildDailyWhatsAppReportData,
  formatDailyWhatsAppReportMessage,
  formatFullDateIndo,
  getLatestSalesDate,
  parseLocalDateStart,
  sortBallsChronologically,
} from '../utils/dailyWhatsAppReport';
import { StorageService } from '../services/storage';
import { formatNumber, formatRupiah, getTodayString } from '../utils/formatters';

interface OwnerDailyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeId: string;
  storeName: string;
  ownerName: string;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const OwnerDailyReportModal: React.FC<OwnerDailyReportModalProps> = ({
  isOpen,
  onClose,
  storeId,
  storeName,
  ownerName,
  onNotify,
}) => {
  const todayStr = getTodayString();
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [includeSessionDetails, setIncludeSessionDetails] = useState<boolean>(true);
  const [customMessage, setCustomMessage] = useState<string>('');
  const [isManuallyEdited, setIsManuallyEdited] = useState<boolean>(false);
  const [copiedJustNow, setCopiedJustNow] = useState<boolean>(false);
  const [storageTick, setStorageTick] = useState<number>(0);
  const [startBallId, setStartBallId] = useState<string>('');

  const yesterdayStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dt = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dt}`;
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const unsub = StorageService.subscribe(() => setStorageTick((t) => t + 1));
    return () => unsub();
  }, [isOpen]);

  const availableBalls = useMemo(() => {
    if (!isOpen) return [];
    return sortBallsChronologically(StorageService.getInventory(storeId));
  }, [isOpen, storeId, storageTick]);

  const latestSalesDate = useMemo(() => {
    if (!isOpen) return null;
    return getLatestSalesDate(storeId);
  }, [isOpen, storeId, storageTick]);

  const todayHasSales = useMemo(() => {
    if (!isOpen) return false;
    const currentToday = getTodayString();
    return StorageService.getSales(storeId).some(
      (s) => !s.isDeleted && (s.date || '').trim().slice(0, 10) === currentToday
    );
  }, [isOpen, storeId, storageTick]);

  const reportSummary = useMemo(() => {
    if (!isOpen) return null;
    return buildDailyWhatsAppReportData({
      storeId,
      storeName,
      ownerName,
      dateStr: selectedDate,
      startBallId,
    });
  }, [isOpen, storeId, storeName, ownerName, selectedDate, startBallId, storageTick]);

  const autoFormattedMessage = useMemo(() => {
    if (!reportSummary) return '';
    return formatDailyWhatsAppReportMessage(reportSummary, {
      includeSessionDetails,
    });
  }, [reportSummary, includeSessionDetails]);

  useEffect(() => {
    if (isOpen) {
      const currentToday = getTodayString();
      const hasToday = StorageService.getSales(storeId).some(
        (s) => !s.isDeleted && (s.date || '').trim().slice(0, 10) === currentToday
      );
      const latest = getLatestSalesDate(storeId);
      const store = StorageService.getStoreById(storeId);
      setSelectedDate(hasToday ? currentToday : latest || currentToday);
      setStartBallId(store?.settings?.reportHppStartBallId || '');
      setIsManuallyEdited(false);
      setCopiedJustNow(false);
    }
  }, [isOpen, storeId]);

  useEffect(() => {
    if (!isManuallyEdited && autoFormattedMessage) {
      setCustomMessage(autoFormattedMessage);
    }
  }, [autoFormattedMessage, isManuallyEdited]);

  if (!isOpen || !reportSummary) return null;

  const activeMessage = isManuallyEdited ? customMessage : autoFormattedMessage;
  const waQuickSendHref = `https://wa.me/?text=${encodeURIComponent(activeMessage)}`;

  const handleCopyReport = async (feedbackMsg: string) => {
    const ok = await copyTextToClipboard(activeMessage);
    if (ok) {
      setCopiedJustNow(true);
      setTimeout(() => setCopiedJustNow(false), 2500);
      onNotify(feedbackMsg, 'success');
    } else {
      onNotify('Gagal menyalin otomatis. Silakan salin teks laporan secara manual.', 'info');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[9995] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#111827] border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-800 bg-[#0B0F17] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
              <Share2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-100 truncate">
                Laporan Harian ke Grup WhatsApp
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Khusus Owner • Ringkasan Bulanan, Harian, HPP &amp; Keuntungan per Shift
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer shrink-0"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {/* Date Picker & Options */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-[#0B0F17] border border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                <span>Tanggal:</span>
              </label>
              <input
                id="input-wa-report-date"
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setIsManuallyEdited(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#111827] border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(todayStr);
                  setIsManuallyEdited(false);
                }}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                  selectedDate === todayStr
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                Hari Ini
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(yesterdayStr);
                  setIsManuallyEdited(false);
                }}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                  selectedDate === yesterdayStr
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                Kemarin
              </button>
            </div>

            {reportSummary.sessions.length > 1 && (
              <label className="flex items-center gap-2 text-xs text-slate-300 font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSessionDetails}
                  onChange={(e) => {
                    setIncludeSessionDetails(e.target.checked);
                    setIsManuallyEdited(false);
                  }}
                  className="rounded accent-emerald-500 cursor-pointer"
                />
                <span>Sertakan rincian per shift</span>
              </label>
            )}
          </div>

          {/* Pengaturan Ball Awal Perhitungan HPP */}
          <div className="p-3 rounded-2xl bg-[#0B0F17] border border-slate-800 space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label
                htmlFor="select-wa-hpp-start-ball"
                className="text-xs font-bold text-slate-300 flex items-center gap-1.5 shrink-0"
              >
                <Package className="w-3.5 h-3.5 text-amber-400" />
                <span>Mulai Hitung HPP Dari Ball:</span>
              </label>
              <select
                id="select-wa-hpp-start-ball"
                value={startBallId}
                onChange={(e) => {
                  const nextBallId = e.target.value;
                  const chosen = availableBalls.find((b) => b.id === nextBallId);
                  const chosenDate = chosen ? (chosen.date || '').trim().slice(0, 10) : '';
                  setStartBallId(nextBallId);
                  setIsManuallyEdited(false);
                  StorageService.updateStoreSettings(storeId, {
                    reportHppStartBallId: nextBallId,
                    reportHppStartDate: chosenDate,
                  });
                  onNotify(
                    chosen
                      ? `HPP laporan diatur mulai dari "${chosen.ballType || 'Ball'}" (${formatFullDateIndo(chosenDate)}).`
                      : 'HPP laporan dikembalikan ke bawaan (mulai 26 November 2026).',
                    'success'
                  );
                }}
                className="w-full sm:flex-1 sm:max-w-sm px-3 py-1.5 rounded-xl bg-[#111827] border border-slate-700 text-xs font-semibold text-white focus:outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="">Default (Semua bal mulai 26 Nov 2026)</option>
                {availableBalls.map((ball, idx) => {
                  const shortDate = (() => {
                    try {
                      return new Intl.DateTimeFormat('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      }).format(parseLocalDateStart((ball.date || '').trim().slice(0, 10)));
                    } catch {
                      return ball.date;
                    }
                  })();
                  const pcs = Number(ball.pcsCount ?? ball.pcsTotal) || 0;
                  const unitHpp =
                    ball.hppPerPcs ||
                    (pcs > 0
                      ? Math.round(
                          ((Number(ball.modalPrice) || 0) +
                            (Number(ball.shippingCost) || 0) +
                            (Number(ball.steamCost) || 0) +
                            (Number(ball.sortirCost) || 0)) /
                            pcs
                        )
                      : 0);
                  return (
                    <option key={ball.id} value={ball.id}>
                      #{idx + 1} • {shortDate} • {ball.ballType || 'Ball'} ({formatNumber(pcs)} pcs • {formatRupiah(unitHpp)}/pcs)
                    </option>
                  );
                })}
              </select>
            </div>
            <p className="text-[10px] text-slate-400">
              {availableBalls.length === 0
                ? 'Belum ada data stok ball yang tersimpan di toko ini.'
                : `Menghitung HPP rata-rata bergerak mulai bal tanggal ${formatFullDateIndo(reportSummary.hppBalStartDate)} (ball baru berikutnya dihitung H+1 setelah masuk).`}
            </p>
          </div>

          {/* Ringkasan Bulanan & Harian */}
          <div className="space-y-2.5">
            <div className="p-3 rounded-xl bg-[#0B0F17] border border-cyan-500/30">
              <span className="text-[10px] font-semibold text-cyan-300/90 block">
                Ringkasan Bulan Ini ({reportSummary.monthLabel})
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-1.5">
                <div>
                  <span className="text-[10px] text-slate-400 block">Total Omzet</span>
                  <span className="text-xs font-extrabold text-white font-mono-num">
                    {formatRupiah(reportSummary.monthlyOmzet)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Pcs Terjual</span>
                  <span className="text-xs font-extrabold text-cyan-300 font-mono-num">
                    {formatNumber(reportSummary.monthlyPcsSold)} pcs
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">
                    {reportSummary.isEstimateReturn
                      ? `Est. Return (${reportSummary.estimateReturnPct}%)`
                      : 'Return'}
                  </span>
                  <span className="text-xs font-extrabold text-slate-200 font-mono-num">
                    {formatRupiah(reportSummary.monthlyReturnAmount)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Keuntungan Bulan Ini</span>
                  <span
                    className={`text-xs font-black font-mono-num ${
                      reportSummary.monthlyProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatRupiah(reportSummary.monthlyProfit)}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-2.5 rounded-xl bg-[#0B0F17] border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">Tanggal</span>
                <span className="text-xs font-bold text-slate-100 line-clamp-1">
                  {reportSummary.formattedDate}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0B0F17] border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">Shift</span>
                <span className="text-xs font-bold text-blue-300 line-clamp-1">
                  {reportSummary.shiftSummaryText}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0B0F17] border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">Durasi</span>
                <span className="text-xs font-bold text-cyan-300 line-clamp-1">
                  {reportSummary.durationText}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0B0F17] border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">Host &amp; Admin</span>
                <span className="text-xs font-bold text-pink-300 line-clamp-1">
                  {reportSummary.hostText} • {reportSummary.adminText}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-[#0B0F17] border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">Omzet Harian</span>
                <span className="text-xs font-extrabold text-emerald-400 font-mono-num line-clamp-1">
                  {formatRupiah(reportSummary.totalOmzet)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0B0F17] border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">Pcs Terjual Harian</span>
                <span className="text-xs font-extrabold text-white font-mono-num line-clamp-1">
                  {formatNumber(reportSummary.totalPcsSold)} pcs
                </span>
                <span className="text-[10px] text-amber-300/90 font-mono-num block mt-0.5 line-clamp-1">
                  HPP: {formatRupiah(reportSummary.hppBalPerPcs)}/pcs
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0B0F17] border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 block">
                  Total Iklan &amp; Koin
                </span>
                <span className="text-xs font-extrabold text-amber-300 font-mono-num line-clamp-1">
                  {formatRupiah(reportSummary.totalAdsAndCoin)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0B0F17] border border-emerald-500/30">
                <span className="text-[10px] font-semibold text-emerald-300/90 block">
                  Keuntungan Harian
                </span>
                <span
                  className={`text-xs font-black font-mono-num line-clamp-1 ${
                    reportSummary.dailyProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatRupiah(reportSummary.dailyProfit)}
                </span>
                <span className="text-[10px] text-slate-400 block mt-0.5 line-clamp-1">
                  {reportSummary.isEstimateReturn
                    ? `Est. Return (${reportSummary.estimateReturnPct}%)`
                    : 'Return'}
                  : {formatRupiah(reportSummary.dailyReturnAmount)}
                </span>
              </div>
            </div>
          </div>

          {reportSummary.sessions.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {reportSummary.sessions.map((s) => (
                <div
                  key={s.id}
                  className="p-2.5 rounded-xl bg-[#0B0F17] border border-slate-800/90 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-200 truncate">
                      {s.shiftShortLabel}
                    </span>
                    <span
                      className={`text-xs font-black font-mono-num ${
                        s.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatRupiah(s.profit)}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 flex items-center justify-between gap-2">
                    <span>
                      {formatRupiah(s.omzet)} • {formatNumber(s.pcsSold)} pcs
                    </span>
                    <span className="truncate">
                      Retur {formatRupiah(s.returnAmount)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {reportSummary.totalOmzet === 0 && reportSummary.totalPcsSold === 0 && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-950/30 border border-amber-700/50 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
              <span>
                Belum ada transaksi penjualan pada tanggal {reportSummary.formattedDate}.
              </span>
              {latestSalesDate && latestSalesDate !== selectedDate && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(latestSalesDate);
                    setIsManuallyEdited(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-bold text-[11px] transition cursor-pointer"
                >
                  Buka Data Terakhir ({formatFullDateIndo(latestSalesDate)})
                </button>
              )}
            </div>
          )}

          {!todayHasSales && latestSalesDate && selectedDate === latestSalesDate && selectedDate !== todayStr && (
            <div className="px-3.5 py-2 rounded-xl bg-blue-950/35 border border-blue-700/50 text-blue-200 text-[11px] flex flex-wrap items-center justify-between gap-2">
              <span>
                Penjualan hari ini ({formatFullDateIndo(todayStr)}) masih kosong, otomatis menampilkan data penjualan terakhir ({formatFullDateIndo(latestSalesDate)}).
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(todayStr);
                  setIsManuallyEdited(false);
                }}
                className="underline font-bold text-blue-300 hover:text-blue-200 cursor-pointer"
              >
                Lihat Hari Ini
              </button>
            </div>
          )}

          {/* Formatted WhatsApp Text Preview (Editable) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span>Pratinjau Pesan Grup WhatsApp</span>
              </label>
              {isManuallyEdited && (
                <button
                  type="button"
                  onClick={() => {
                    setIsManuallyEdited(false);
                    setCustomMessage(autoFormattedMessage);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset ke Data Otomatis</span>
                </button>
              )}
            </div>
            <textarea
              id="textarea-wa-daily-report"
              rows={11}
              value={activeMessage}
              onChange={(e) => {
                setCustomMessage(e.target.value);
                setIsManuallyEdited(true);
              }}
              className="w-full px-3.5 py-3 rounded-2xl bg-[#0B0F17] border border-slate-700/90 text-xs text-slate-100 leading-relaxed font-mono focus:outline-none focus:border-emerald-500 resize-y"
            />
            <p className="text-[11px] text-slate-400">
              Grup tujuan: <span className="text-emerald-400 font-medium break-all">{OWNER_WA_GROUP_LINK}</span>
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-800 bg-[#0B0F17] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              handleCopyReport('Teks laporan harian berhasil disalin ke clipboard!')
            }
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold transition cursor-pointer"
          >
            {copiedJustNow ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Tersalin!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-300" />
                <span>Salin Teks</span>
              </>
            )}
          </button>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <a
              href={waQuickSendHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                handleCopyReport('Membuka WhatsApp dengan isi laporan siap kirim...')
              }
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Kirim via WA (Pilih Grup)</span>
            </a>

            <a
              id="btn-open-owner-wa-group"
              href={OWNER_WA_GROUP_LINK}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                handleCopyReport(
                  'Laporan sudah disalin! Tempel (Paste) di Grup WhatsApp yang terbuka.'
                )
              }
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-lg shadow-emerald-900/30 transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Salin &amp; Buka Grup WA</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
