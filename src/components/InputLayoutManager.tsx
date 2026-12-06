import React, { useState, useEffect } from 'react';
import {
  CurrentUser,
  CustomInputFieldDef,
  CustomInputFieldType,
  InputFormatLayoutConfig,
  InputLayoutFormatKey,
} from '../types';
import { StorageService } from '../services/storage';
import {
  INPUT_FORMAT_REGISTRY,
  createEmptyInputLayout,
  getCustomFields,
  isFieldVisible,
  normalizeInputLayout,
} from '../utils/inputLayout';
import { formatDateIndo, formatNumber, formatRupiah } from '../utils/formatters';
import { CommaNumberInput } from './CommaNumberInput';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  LayoutGrid,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';

interface EditLayoutButtonProps {
  currentUser: CurrentUser;
  onClick: () => void;
  variant?: 'light' | 'dark' | 'cyan';
  className?: string;
}

export const EditLayoutButton: React.FC<EditLayoutButtonProps> = ({
  currentUser,
  onClick,
  variant = 'dark',
  className = '',
}) => {
  if (!currentUser.isOwner) return null;

  const styleClass =
    variant === 'light'
      ? 'border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700'
      : variant === 'cyan'
      ? 'border-[#25F4EE]/40 bg-[#25F4EE]/10 hover:bg-[#25F4EE]/20 text-[#25F4EE]'
      : 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer shrink-0 ${styleClass} ${className}`}
      title="Edit kolom layout input (Khusus Owner)"
    >
      <SlidersHorizontal className="w-3.5 h-3.5" />
      <span>Edit Layout</span>
    </button>
  );
};

interface InputLayoutEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeId: string;
  format: InputLayoutFormatKey;
  currentUser: CurrentUser;
  theme?: 'light' | 'dark';
  onSaved?: (nextLayout: InputFormatLayoutConfig) => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const CUSTOM_FIELD_TYPE_LABELS: Record<CustomInputFieldType, string> = {
  text: 'Teks Singkat',
  number: 'Angka',
  rupiah: 'Nominal Rupiah (Rp)',
  date: 'Tanggal',
  textarea: 'Catatan / Teks Panjang',
  select: 'Pilihan Dropdown',
};

export const InputLayoutEditorModal: React.FC<InputLayoutEditorModalProps> = ({
  isOpen,
  onClose,
  storeId,
  format,
  currentUser,
  theme = 'dark',
  onSaved,
  onNotify,
}) => {
  const isDark = theme === 'dark';
  const meta = INPUT_FORMAT_REGISTRY[format];

  const [hiddenFieldKeys, setHiddenFieldKeys] = useState<string[]>([]);
  const [customFields, setCustomFields] = useState<CustomInputFieldDef[]>([]);

  // New custom field builder states
  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<CustomInputFieldType>('text');
  const [newPlaceholder, setNewPlaceholder] = useState('');
  const [newOptionsText, setNewOptionsText] = useState('');
  const [newRequired, setNewRequired] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const current = StorageService.getInputLayout(storeId, format);
    setHiddenFieldKeys(current.hiddenFieldKeys);
    setCustomFields(current.customFields);
    setNewLabel('');
    setNewType('text');
    setNewPlaceholder('');
    setNewOptionsText('');
    setNewRequired(false);
    setErrorMsg('');
  }, [isOpen, storeId, format]);

  if (!isOpen || !currentUser.isOwner) return null;

  const toggleBuiltInField = (key: string) => {
    setErrorMsg('');
    setHiddenFieldKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleAddCustomField = () => {
    const cleanLabel = newLabel.trim();
    if (!cleanLabel) {
      setErrorMsg('Nama kolom baru wajib diisi.');
      return;
    }
    const parsedOptions =
      newType === 'select'
        ? newOptionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    if (newType === 'select' && (!parsedOptions || parsedOptions.length === 0)) {
      setErrorMsg('Untuk tipe Pilihan Dropdown, isi minimal 1 opsi dipisahkan tanda koma.');
      return;
    }

    const fieldDef: CustomInputFieldDef = {
      id: `cf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: cleanLabel,
      type: newType,
      required: newRequired,
      ...(newPlaceholder.trim() ? { placeholder: newPlaceholder.trim() } : {}),
      ...(parsedOptions && parsedOptions.length > 0 ? { options: parsedOptions } : {}),
    };

    setCustomFields((prev) => [...prev, fieldDef]);
    setNewLabel('');
    setNewPlaceholder('');
    setNewOptionsText('');
    setNewRequired(false);
    setErrorMsg('');
  };

  const handleRemoveCustomField = (id: string) => {
    setCustomFields((prev) => prev.filter((f) => f.id !== id));
  };

  const handleResetDefault = () => {
    setHiddenFieldKeys([]);
    setCustomFields([]);
    setErrorMsg('');
  };

  const handleSave = () => {
    const payload = normalizeInputLayout({
      hiddenFieldKeys,
      customFields,
    });
    const saved = StorageService.saveInputLayout(
      storeId,
      format,
      payload,
      currentUser.name || currentUser.username
    );
    if (onSaved) onSaved(saved);
    if (onNotify) {
      onNotify(`Layout "${meta.title}" berhasil diperbarui.`, 'success');
    }
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl max-h-[90vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-[#0f172a] border-slate-700 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-100 bg-slate-50'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                isDark
                  ? 'bg-cyan-950/60 border-cyan-800 text-cyan-400'
                  : 'bg-blue-50 border-blue-200 text-blue-600'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                Edit Layout: {meta.title}
              </h3>
              <p className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {meta.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-xl cursor-pointer transition ${
              isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1 text-xs">
          {/* 1. Kolom Bawaan (Hapus / Pulihkan) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-bold">Kolom Bawaan di Tempat Input</h4>
                <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Klik "Hapus" untuk menyembunyikan kolom yang tidak dibutuhkan, atau "Pulihkan" untuk memunculkannya lagi.
                </p>
              </div>
              <span
                className={`text-[10px] font-bold px-2.5 py-1 rounded-lg border shrink-0 ${
                  isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-300'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                {meta.builtInFields.length - hiddenFieldKeys.filter((k) => meta.builtInFields.some((f) => f.key === k)).length}/{meta.builtInFields.length} Aktif
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {meta.builtInFields.map((field) => {
                const isHidden = hiddenFieldKeys.includes(field.key);
                return (
                  <div
                    key={field.key}
                    className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 transition ${
                      isHidden
                        ? isDark
                          ? 'bg-rose-950/20 border-rose-900/50 text-slate-400'
                          : 'bg-rose-50/70 border-rose-200 text-slate-500'
                        : isDark
                        ? 'bg-slate-900 border-slate-800 text-slate-100'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isHidden ? (
                        <EyeOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      ) : (
                        <Eye className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                      <span className={`font-semibold truncate ${isHidden ? 'line-through' : ''}`}>
                        {field.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleBuiltInField(field.key)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer shrink-0 transition ${
                        isHidden
                          ? isDark
                            ? 'bg-emerald-950/60 border border-emerald-700 text-emerald-300 hover:bg-emerald-900/60'
                            : 'bg-emerald-100 border border-emerald-300 text-emerald-800 hover:bg-emerald-200'
                          : isDark
                          ? 'bg-rose-950/50 border border-rose-800/70 text-rose-300 hover:bg-rose-900/60'
                          : 'bg-rose-100 border border-rose-200 text-rose-700 hover:bg-rose-200'
                      }`}
                    >
                      {isHidden ? 'Pulihkan' : 'Hapus'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Kolom Tambahan Kustom */}
          <div
            className={`p-4 rounded-2xl border space-y-3.5 ${
              isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div>
              <h4 className="text-xs sm:text-sm font-bold">Tambah Kolom Baru (Kustom Owner)</h4>
              <p className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Kolom tambahan akan tampil otomatis di form input pegawai &amp; tersimpan pada detail data.
              </p>
            </div>

            {customFields.length > 0 && (
              <div className="space-y-2">
                {customFields.map((cf) => (
                  <div
                    key={cf.id}
                    className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                      isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold flex items-center gap-1.5 flex-wrap">
                        <span>{cf.label}</span>
                        {cf.required && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/30">
                            Wajib
                          </span>
                        )}
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded border ${
                            isDark
                              ? 'bg-cyan-950/50 border-cyan-800 text-cyan-300'
                              : 'bg-blue-50 border-blue-200 text-blue-700'
                          }`}
                        >
                          {CUSTOM_FIELD_TYPE_LABELS[cf.type] || cf.type}
                        </span>
                      </div>
                      {cf.options && cf.options.length > 0 && (
                        <div className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          Opsi: {cf.options.join(', ')}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomField(cf.id)}
                      className={`p-1.5 rounded-lg cursor-pointer shrink-0 ${
                        isDark
                          ? 'text-rose-400 hover:bg-rose-950/60'
                          : 'text-rose-600 hover:bg-rose-50'
                      }`}
                      title="Hapus kolom tambahan"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-semibold mb-1">Nama Kolom Baru</label>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Misal: Nama Ekspedisi / Shift / Kode Rak"
                  className={`w-full px-3 py-2 rounded-xl border text-xs ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold mb-1">Tipe Input</label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as CustomInputFieldType)}
                  className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                >
                  {(Object.keys(CUSTOM_FIELD_TYPE_LABELS) as CustomInputFieldType[]).map((t) => (
                    <option key={t} value={t}>
                      {CUSTOM_FIELD_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold mb-1">Placeholder (Opsional)</label>
                <input
                  type="text"
                  value={newPlaceholder}
                  onChange={(e) => setNewPlaceholder(e.target.value)}
                  placeholder="Contoh petunjuk pengisian..."
                  className={`w-full px-3 py-2 rounded-xl border text-xs ${
                    isDark
                      ? 'bg-slate-950 border-slate-700 text-slate-100'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="flex items-end">
                <label className="flex items-center gap-2 cursor-pointer select-none py-2">
                  <input
                    type="checkbox"
                    checked={newRequired}
                    onChange={(e) => setNewRequired(e.target.checked)}
                    className="w-4 h-4 rounded accent-cyan-500 cursor-pointer"
                  />
                  <span className="font-semibold">Kolom Wajib Diisi</span>
                </label>
              </div>

              {newType === 'select' && (
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold mb-1">
                    Daftar Pilihan (Pisahkan dengan koma)
                  </label>
                  <input
                    type="text"
                    value={newOptionsText}
                    onChange={(e) => setNewOptionsText(e.target.value)}
                    placeholder="Misal: JNE, J&T, SiCepat, SPX"
                    className={`w-full px-3 py-2 rounded-xl border text-xs ${
                      isDark
                        ? 'bg-slate-950 border-slate-700 text-slate-100'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="text-[11px] font-semibold text-rose-400">{errorMsg}</div>
            )}

            <button
              type="button"
              onClick={handleAddCustomField}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer transition ${
                isDark
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25'
                  : 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambahkan Kolom</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div
          className={`px-5 py-3.5 border-t flex items-center justify-between gap-2 shrink-0 ${
            isDark ? 'border-slate-800 bg-slate-900/80' : 'border-slate-100 bg-slate-50'
          }`}
        >
          <button
            type="button"
            onClick={handleResetDefault}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition ${
              isDark
                ? 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-800'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Default</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Simpan Layout</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface CustomLayoutFieldsInputsProps {
  layout?: InputFormatLayoutConfig | null;
  values: Record<string, string | number>;
  onChange: (nextValues: Record<string, string | number>) => void;
  theme?: 'light' | 'dark';
}

export const CustomLayoutFieldsInputs: React.FC<CustomLayoutFieldsInputsProps> = ({
  layout,
  values,
  onChange,
  theme = 'dark',
}) => {
  const isDark = theme === 'dark';
  const fields = getCustomFields(layout);
  if (fields.length === 0) return null;

  const setVal = (id: string, val: string | number) => {
    onChange({
      ...values,
      [id]: val,
    });
  };

  const baseInputClass = isDark
    ? 'w-full px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-900 text-slate-100 text-sm font-medium'
    : 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-medium';

  return (
    <div
      className={`p-4 rounded-2xl border space-y-3 ${
        isDark ? 'bg-slate-900/50 border-slate-800' : 'bg-slate-50 border-slate-200'
      }`}
    >
      <div className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? 'text-cyan-300' : 'text-blue-700'}`}>
        Kolom Tambahan
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {fields.map((field) => {
          const val = values?.[field.id] ?? '';
          return (
            <div key={field.id} className={field.type === 'textarea' ? 'sm:col-span-2' : ''}>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                {field.label}
                {field.required && <span className="text-rose-500 ml-1">*</span>}
              </label>

              {field.type === 'rupiah' ? (
                <CommaNumberInput
                  value={typeof val === 'number' ? val : Number(val) || 0}
                  onChange={(num) => setVal(field.id, num)}
                  prefix="Rp"
                  placeholder={field.placeholder || '0'}
                  className={`${
                    isDark
                      ? '!bg-slate-900 !text-slate-100 !border-slate-700'
                      : '!bg-white !text-slate-900 !border-slate-300'
                  } !text-sm !py-2.5 font-mono-num`}
                  required={Boolean(field.required)}
                />
              ) : field.type === 'number' ? (
                <input
                  type="number"
                  value={val}
                  onChange={(e) => setVal(field.id, e.target.value === '' ? '' : parseFloat(e.target.value) || 0)}
                  placeholder={field.placeholder || '0'}
                  required={Boolean(field.required)}
                  className={`${baseInputClass} font-mono-num`}
                />
              ) : field.type === 'date' ? (
                <input
                  type="date"
                  value={String(val)}
                  onChange={(e) => setVal(field.id, e.target.value)}
                  required={Boolean(field.required)}
                  className={baseInputClass}
                />
              ) : field.type === 'textarea' ? (
                <textarea
                  rows={2}
                  value={String(val)}
                  onChange={(e) => setVal(field.id, e.target.value)}
                  placeholder={field.placeholder || `Isi ${field.label.toLowerCase()}...`}
                  required={Boolean(field.required)}
                  className={baseInputClass}
                />
              ) : field.type === 'select' ? (
                <select
                  value={String(val)}
                  onChange={(e) => setVal(field.id, e.target.value)}
                  required={Boolean(field.required)}
                  className={baseInputClass}
                >
                  <option value="">-- Pilih {field.label} --</option>
                  {(field.options || []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={String(val)}
                  onChange={(e) => setVal(field.id, e.target.value)}
                  placeholder={field.placeholder || `Isi ${field.label.toLowerCase()}...`}
                  required={Boolean(field.required)}
                  className={baseInputClass}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface CustomLayoutFieldsDetailsProps {
  layout?: InputFormatLayoutConfig | null;
  customFields?: Record<string, string | number>;
  theme?: 'light' | 'dark';
}

export const CustomLayoutFieldsDetails: React.FC<CustomLayoutFieldsDetailsProps> = ({
  layout,
  customFields,
  theme = 'dark',
}) => {
  const isDark = theme === 'dark';
  if (!customFields || Object.keys(customFields).length === 0) return null;

  const defs = getCustomFields(layout);
  const entries = Object.entries(customFields).filter(
    ([, v]) => v !== undefined && v !== null && String(v).trim() !== ''
  );
  if (entries.length === 0) return null;

  return (
    <div className={`pt-2 mt-1 border-t space-y-1.5 ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
      <div className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-cyan-400' : 'text-blue-600'}`}>
        Kolom Tambahan
      </div>
      <div className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
        {entries.map(([key, val]) => {
          const def = defs.find((d) => d.id === key);
          const label = def?.label || key;
          let displayVal = String(val);
          if (def?.type === 'rupiah' && typeof val === 'number') {
            displayVal = formatRupiah(val);
          } else if (def?.type === 'number' && typeof val === 'number') {
            displayVal = formatNumber(val);
          } else if (def?.type === 'date' && typeof val === 'string') {
            displayVal = formatDateIndo(val);
          }
          return (
            <div key={key} className="py-1.5 flex justify-between gap-3 text-xs">
              <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>{label}</span>
              <span className={`font-semibold text-right ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {displayVal}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export function useStoreInputLayout(
  storeId: string,
  format: InputLayoutFormatKey
): [InputFormatLayoutConfig, React.Dispatch<React.SetStateAction<InputFormatLayoutConfig>>] {
  const [layout, setLayout] = useState<InputFormatLayoutConfig>(() =>
    StorageService.getInputLayout(storeId, format)
  );

  useEffect(() => {
    setLayout(StorageService.getInputLayout(storeId, format));
    const unsub = StorageService.subscribe((col) => {
      if (col === 'stores' || col === 'all') {
        setLayout(StorageService.getInputLayout(storeId, format));
      }
    });
    return () => unsub();
  }, [storeId, format]);

  return [layout, setLayout];
}

export { isFieldVisible, createEmptyInputLayout };
