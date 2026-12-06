import React, { useState, useEffect } from 'react';
import { StorageService } from '../services/storage';
import { AdsCoinDeposit, CurrentUser } from '../types';
import { getTodayString, formatRupiah } from '../utils/formatters';
import { CommaNumberInput } from '../components/CommaNumberInput';
import { RoutePath } from '../services/navigation';
import { ConfirmModal, ConfirmActionType } from '../components/ConfirmModal';
import { 
  Wallet, 
  History, 
  CheckCircle2, 
  Sparkles,
  Edit3,
  PlusCircle,
  ArrowLeft
} from 'lucide-react';
import {
  CustomLayoutFieldsInputs,
  EditLayoutButton,
  InputLayoutEditorModal,
  isFieldVisible,
  useStoreInputLayout,
} from '../components/InputLayoutManager';
import {
  sanitizeCustomFieldValues,
  validateRequiredCustomFields,
} from '../utils/inputLayout';

interface TopupSaldoInputViewProps {
  currentUser: CurrentUser;
  onNavigate: (route: RoutePath) => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  editId?: string | null;
}

export const TopupSaldoInputView: React.FC<TopupSaldoInputViewProps> = ({
  currentUser,
  onNavigate,
  onNotify,
  editId = null,
}) => {
  const [date, setDate] = useState(getTodayString());
  const [adsAmount, setAdsAmount] = useState<number>(1000000);
  const [coinAmount, setCoinAmount] = useState<number>(500000);
  const [notes, setNotes] = useState('Topup Marketplace Ads & Koin Live');
  const [isEditing, setIsEditing] = useState<boolean>(!!editId);
  const [topupLayout, setTopupLayout] = useStoreInputLayout(currentUser.storeId, 'topup_iklan');
  const [isLayoutEditorOpen, setIsLayoutEditorOpen] = useState(false);
  const [customFields, setCustomFields] = useState<Record<string, string | number>>({});

  // Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type?: ConfirmActionType;
    confirmText?: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'save',
    onConfirm: () => {},
  });

  useEffect(() => {
    if (editId) {
      const all = StorageService.getAdsCoins(currentUser.storeId);
      const found = all.find(d => d.id === editId);
      if (found) {
        setDate(found.date);
        setAdsAmount(found.adsAmount);
        setCoinAmount(found.coinAmount);
        setNotes(found.notes || '');
        setCustomFields(found.customFields || {});
        setIsEditing(true);
      }
    }
  }, [editId, currentUser.storeId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const showAdsField = isFieldVisible(topupLayout, 'adsAmount');
    const showCoinField = isFieldVisible(topupLayout, 'coinAmount');
    if ((showAdsField || showCoinField) && adsAmount <= 0 && coinAmount <= 0) {
      onNotify('Masukkan nominal topup iklan atau koin!', 'error');
      return;
    }

    const customErr = validateRequiredCustomFields(topupLayout, customFields);
    if (customErr) {
      onNotify(customErr, 'error');
      return;
    }
    const sanitizedCustom = sanitizeCustomFieldValues(topupLayout, customFields);

    // Saldo tetap yang didapat adalah sesuai yang diinput user
    // Biaya kas keluar otomatis +10% (pajak/admin) + 1000 (biaya transaksi)
    const adsPaymentCost = adsAmount > 0 ? (adsAmount + Math.round(adsAmount * 0.1) + 1000) : 0;

    const newDeposit: AdsCoinDeposit = {
      id: editId || 'adscoin-' + Date.now(),
      storeId: currentUser.storeId,
      date,
      adsAmount, // Saldo tetap yang diinput user
      adsPaymentCost, // Total kas keluar yang dibayarkan (+10% + 1000)
      coinAmount,
      notes,
      ...(sanitizedCustom ? { customFields: sanitizedCustom } : {}),
      createdAt: new Date().toISOString(),
    };

    const executeSave = () => {
      setConfirmModal(prev => ({ ...prev, isOpen: false }));
      try {
        if (editId) {
          StorageService.updateAdsCoin(newDeposit);
          onNotify('Perubahan saldo topup iklan/koin berhasil disimpan!', 'success');
        } else {
          StorageService.addAdsCoin(newDeposit);
          onNotify('Top-up saldo iklan & koin berhasil dicatat!', 'success');
        }
        onNavigate('/topup-saldo/riwayat');
      } catch (err: any) {
        console.error('Error saving topup ads/coins:', err);
        onNotify('Gagal menyimpan topup saldo: ' + (err?.message || 'Terjadi kesalahan sistem.'), 'error');
      }
    };

    const finalAdsBreakdownText = adsAmount > 0 
      ? `iklan ${formatRupiah(adsAmount)} (total bayar kas ${formatRupiah(adsPaymentCost)})` 
      : '';

    setConfirmModal({
      isOpen: true,
      title: isEditing ? 'Konfirmasi Simpan Perubahan Top-Up' : 'Konfirmasi Simpan Saldo Top-Up',
      message: isEditing
        ? `Apakah Anda yakin ingin menyimpan perubahan data top-up ini?`
        : `Apakah Anda yakin ingin menyimpan saldo ${finalAdsBreakdownText}${adsAmount > 0 && coinAmount > 0 ? ' dan ' : ''}${coinAmount > 0 ? `koin ${formatRupiah(coinAmount)}` : ''}?`,
      type: isEditing ? 'edit' : 'create',
      confirmText: isEditing ? 'Ya, Simpan Perubahan' : 'Ya, Simpan Saldo',
      onConfirm: executeSave,
    });
  };

  const finalAdsPaymentCostPreview = adsAmount > 0 ? (adsAmount + Math.round(adsAmount * 0.1) + 1000) : 0;

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-3.5 sm:space-y-4 text-white font-sans">
      {/* Dedicated Form Input Card */}
      <div className="bg-[#161823] p-5 sm:p-6 rounded-3xl border border-white/10 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet className="w-4 h-4 text-[#25F4EE] shrink-0" />
            <h2 className="text-sm font-black text-white truncate">
              {isEditing ? 'Edit Top-Up Saldo Iklan & Koin' : 'Input Top-Up Saldo Iklan & Koin'}
            </h2>
          </div>
          <EditLayoutButton
            currentUser={currentUser}
            onClick={() => setIsLayoutEditorOpen(true)}
            variant="cyan"
          />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Tanggal */}
          {isFieldVisible(topupLayout, 'date') && (
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5">
              Tanggal Top-Up <span className="text-[#FE2C55]">*</span>
            </label>
            <input
              id="input-topup-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full bg-[#0b0c10] border border-white/10 rounded-2xl px-4 py-3 text-white text-sm focus:outline-hidden focus:border-[#25F4EE] transition"
            />
          </div>
          )}

          {(isFieldVisible(topupLayout, 'adsAmount') || isFieldVisible(topupLayout, 'coinAmount')) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Nominal Iklan */}
            {isFieldVisible(topupLayout, 'adsAmount') && (
            <div className="bg-[#0b0c10] p-3.5 rounded-2xl border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-[#25F4EE]">
                  Nominal Top-Up Iklan (Rp)
                </label>
                <span className="text-[10px] font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                  Bayar Kas: +10% + Rp 1.000
                </span>
              </div>
              <CommaNumberInput
                id="input-topup-ads"
                value={adsAmount}
                onChange={setAdsAmount}
                placeholder="Contoh: 50.000"
                className="w-full bg-[#161823] border border-white/10 rounded-xl px-4 py-2.5 text-white font-black text-base focus:outline-hidden focus:border-[#25F4EE]"
              />

              {/* Breakdown Saldo Tetap vs Kas Keluar */}
              {adsAmount > 0 && (
                <div className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-xs space-y-1">
                  <div className="flex items-center justify-between text-zinc-300 text-[11px]">
                    <span className="font-bold text-[#25F4EE]">Saldo Iklan (Saldo Tetap):</span>
                    <span className="font-bold text-[#25F4EE]">{formatRupiah(adsAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between text-zinc-400 text-[11px]">
                    <span>+ Pajak/PPN Iklan 10%:</span>
                    <span className="text-amber-400">+{formatRupiah(Math.round(adsAmount * 0.1))}</span>
                  </div>
                  <div className="flex items-center justify-between text-zinc-400 text-[11px]">
                    <span>+ Biaya Admin Transaksi:</span>
                    <span className="text-amber-400">+Rp 1.000</span>
                  </div>
                  <div className="pt-1 border-t border-white/10 flex items-center justify-between">
                    <span className="font-bold text-zinc-200">Total Biaya Bayar (Kas Keluar):</span>
                    <span className="font-black text-sm text-amber-400">
                      {formatRupiah(finalAdsPaymentCostPreview)}
                    </span>
                  </div>
                  <p className="text-[10px] text-zinc-400 pt-0.5 italic">
                    Saldo iklan yang didapat sesuai nominal input, sedangkan uang kas yang keluar dicatat sebesar total biaya bayar.
                  </p>
                </div>
              )}
            </div>
            )}

            {/* Nominal Koin */}
            {isFieldVisible(topupLayout, 'coinAmount') && (
            <div className="bg-[#0b0c10] p-3.5 rounded-2xl border border-white/10 space-y-2">
              <label className="block text-xs font-bold text-amber-400">
                Nominal Koin Live Reward (Rp)
              </label>
              <CommaNumberInput
                id="input-topup-coin"
                value={coinAmount}
                onChange={setCoinAmount}
                placeholder="Contoh: 500.000"
                className="w-full bg-[#161823] border border-white/10 rounded-xl px-4 py-2.5 text-white font-black text-base focus:outline-hidden focus:border-amber-400"
              />
              <span className="text-[10px] text-zinc-400 block pt-1">
                Koin saweran &amp; voucher live reward penonton
              </span>
            </div>
            )}
          </div>
          )}

          {/* Catatan */}
          {isFieldVisible(topupLayout, 'notes') && (
          <div>
            <label className="block text-xs font-bold text-zinc-300 mb-1.5">
              Catatan / Referensi Topup
            </label>
            <input
              id="input-topup-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Misal: Top-up promo gajian shopee / voucher diskon"
              className="w-full bg-[#0b0c10] border border-white/10 rounded-2xl px-4 py-3 text-white text-sm focus:outline-hidden focus:border-[#25F4EE] transition"
            />
          </div>
          )}

          <CustomLayoutFieldsInputs
            layout={topupLayout}
            values={customFields}
            onChange={setCustomFields}
            theme="dark"
          />

          {/* Tombol Simpan & Batal */}
          <div className="pt-4 flex flex-col sm:flex-row gap-3">
            <button
              id="btn-save-topup"
              type="submit"
              className="flex-1 py-3.5 px-6 rounded-2xl bg-gradient-to-r from-[#25F4EE] to-emerald-400 text-zinc-950 font-black text-sm hover:opacity-90 transition cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-[#25F4EE]/20 active:scale-95"
            >
              <CheckCircle2 className="w-5 h-5 text-zinc-950" />
              <span>{isEditing ? 'Simpan Perubahan Top-Up' : 'Simpan Saldo Top-Up'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/topup-saldo')}
              className="py-3.5 px-6 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 font-bold text-sm transition cursor-pointer"
            >
              Batal
            </button>
          </div>
        </form>
      </div>

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        type={confirmModal.type}
        confirmText={confirmModal.confirmText}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
      />

      <InputLayoutEditorModal
        isOpen={isLayoutEditorOpen}
        onClose={() => setIsLayoutEditorOpen(false)}
        storeId={currentUser.storeId}
        format="topup_iklan"
        currentUser={currentUser}
        theme="dark"
        onSaved={setTopupLayout}
        onNotify={onNotify}
      />
    </div>
  );
};
