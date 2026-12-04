import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  AlertTriangle,
  ArrowLeftRight,
  BellRing,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Info,
  Lock,
  Mic,
  Moon,
  Music,
  Play,
  Plus,
  Settings,
  Square,
  Sun,
  Sunrise,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import {
  AlarmSoundMode,
  CurrentUser,
  LiveAlarmSettings,
  ShiftAssignmentSlot,
  ShiftOperationalHours,
  ShiftPeriodKey,
  ShiftSlotPosition,
  ShiftSwapRequest,
  ShiftWeekNumber,
  StoreAlarmAudio,
  StoreShiftSchedule,
  WeekDayKey,
} from '../types';
import { StorageService } from '../services/storage';
import {
  DEFAULT_ALARM_SETTINGS,
  DEFAULT_OPERATIONAL_HOURS,
  SCHEDULE_RULES_LIST,
  SHIFT_PERIODS_ORDER,
  WEEK_DAYS_ORDER,
  WEEK_DAY_LABELS,
  applySwapToSlots,
  applyTemporarySwapsToSlot,
  canUserConfirmSwap,
  doesUserMatchStaffName,
  formatMinutesAsClock,
  formatShortIndonesianDate,
  getCalendarDateForViewedWeekDay,
  getDayKeyFromDate,
  getLocalDateString,
  getNextScheduledShiftInfo,
  getNextShiftOccurrenceDate,
  getRegisteredStaffChoices,
  getSwapApprover,
  hasAnyAssignedSchedule,
  isSwapCurrentlyActive,
  isSwapExpired,
  isSwapRequester,
  isScheduleConflictExemptStaff,
  normalizeStaffToken,
  resolveActiveWeek,
  validateScheduleRulesForSlots,
} from '../utils/shiftSchedule';
import { ShiftSwapConfirmationModal } from '../components/ShiftSwapConfirmationModal';
import { SoundFx } from '../services/soundFx';
import { alarmPushService } from '../services/alarmPushService';

interface JadwalShiftViewProps {
  currentUser: CurrentUser;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  theme?: 'dark' | 'light';
  onTestAlarm?: () => void;
}

type JadwalTabKey = 'schedule' | 'swaps';

export const JadwalShiftView: React.FC<JadwalShiftViewProps> = ({
  currentUser,
  onNotify,
  theme = 'dark',
  onTestAlarm,
}) => {
  const isDark = theme === 'dark';
  const storeId = currentUser.storeId;

  const [schedule, setSchedule] = useState<StoreShiftSchedule>(() =>
    StorageService.getShiftSchedule(storeId)
  );
  const [customAudio, setCustomAudio] = useState<StoreAlarmAudio | null>(() =>
    StorageService.getAlarmAudio(storeId)
  );
  const [swapRequests, setSwapRequests] = useState<ShiftSwapRequest[]>(() =>
    StorageService.getShiftSwapRequests(storeId)
  );
  const [employees, setEmployees] = useState(() => StorageService.getEmployees(storeId));

  const [activeTab, setActiveTab] = useState<JadwalTabKey>('schedule');
  const [selectedWeekTab, setSelectedWeekTab] = useState<ShiftWeekNumber>(() =>
    resolveActiveWeek(StorageService.getShiftSchedule(storeId))
  );
  const [showRulesPanel, setShowRulesPanel] = useState<boolean>(false);
  const [now, setNow] = useState<Date>(() => new Date());

  // Swap modal state
  const [swapSource, setSwapSource] = useState<{
    slot: ShiftAssignmentSlot;
    position: ShiftSlotPosition;
    staffName: string;
    employeeId?: string;
    roleLabel: string;
    clickedIsMine: boolean;
    slotDateStr: string;
  } | null>(null);
  const [swapType, setSwapType] = useState<'swap_slot' | 'takeover_slot'>('swap_slot');
  const [targetSlotKey, setTargetSlotKey] = useState<string>('');
  const [mySwapSlotKey, setMySwapSlotKey] = useState<string>('');
  const [targetTakeoverEmployeeId, setTargetTakeoverEmployeeId] = useState<string>('');
  const [swapReason, setSwapReason] = useState<string>('');
  const [confirmSwapModalTarget, setConfirmSwapModalTarget] = useState<ShiftSwapRequest | null>(null);

  // Owner-only Alarm & Schedule Settings Modal
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [draftAlarm, setDraftAlarm] = useState<LiveAlarmSettings>(() => ({
    ...DEFAULT_ALARM_SETTINGS,
  }));
  const [draftHours, setDraftHours] = useState<ShiftOperationalHours>(() => ({
    ...DEFAULT_OPERATIONAL_HOURS,
  }));
  const [draftWeekMode, setDraftWeekMode] = useState<'auto' | 'manual'>('auto');
  const [draftSelectedWeek, setDraftSelectedWeek] = useState<ShiftWeekNumber>(1);
  const [draftCycleStartDate, setDraftCycleStartDate] = useState<string>('');
  const [isProcessingAudio, setIsProcessingAudio] = useState<boolean>(false);

  // Voice Recorder state inside Owner Alarm Settings
  const [isRecordingVoice, setIsRecordingVoice] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<any>(null);
  const audioUploadInputRef = useRef<HTMLInputElement | null>(null);

  // Owner-only Slot Input / Edit Modal
  const [editingSlot, setEditingSlot] = useState<ShiftAssignmentSlot | null>(null);
  const [inputPickWeek, setInputPickWeek] = useState<ShiftWeekNumber>(1);
  const [inputPickDay, setInputPickDay] = useState<WeekDayKey>('senin');
  const [inputPickShift, setInputPickShift] = useState<ShiftPeriodKey>('pagi');
  const [editIsLibur, setEditIsLibur] = useState<boolean>(false);
  const [editPrimaryEmployeeId, setEditPrimaryEmployeeId] = useState<string>('');
  const [editPrimaryRole, setEditPrimaryRole] = useState<string>('');
  const [editAdminEmployeeId, setEditAdminEmployeeId] = useState<string>('');

  // Owner-only Clear Schedule Confirmation Modal
  const [showClearConfirm, setShowClearConfirm] = useState<boolean>(false);

  useEffect(() => {
    const refresh = () => {
      setSchedule(StorageService.getShiftSchedule(storeId));
      setCustomAudio(StorageService.getAlarmAudio(storeId));
      setSwapRequests(StorageService.getShiftSwapRequests(storeId));
      setEmployees(StorageService.getEmployees(storeId));
    };
    refresh();
    const unsub = StorageService.subscribe((ev) => {
      if (
        ev === 'shift_schedules' ||
        ev === 'shift_swap_requests' ||
        ev === 'alarm_audio' ||
        ev === 'employees' ||
        ev === 'all'
      ) {
        refresh();
      }
    });
    return () => unsub();
  }, [storeId]);

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const currentActiveWeek = useMemo(() => resolveActiveWeek(schedule, now), [schedule, now]);
  const todayDayKey = useMemo(() => getDayKeyFromDate(now), [now]);
  const todayDateStr = useMemo(() => getLocalDateString(now), [now]);
  const nextShiftInfo = useMemo(
    () => getNextScheduledShiftInfo(schedule, now, swapRequests),
    [schedule, now, swapRequests]
  );
  const registeredStaff = useMemo(
    () => getRegisteredStaffChoices(employees),
    [employees]
  );
  const hostStaffChoices = useMemo(
    () =>
      [...registeredStaff].sort(
        (a, b) =>
          Number(b.isHost) - Number(a.isHost) ||
          Number(a.isOwner) - Number(b.isOwner) ||
          a.name.localeCompare(b.name, 'id')
      ),
    [registeredStaff]
  );
  const adminStaffChoices = useMemo(
    () =>
      [...registeredStaff].sort(
        (a, b) =>
          Number(b.isAdmin) - Number(a.isAdmin) ||
          Number(a.isOwner) - Number(b.isOwner) ||
          a.name.localeCompare(b.name, 'id')
      ),
    [registeredStaff]
  );
  const scheduleRuleWarnings = useMemo(
    () =>
      validateScheduleRulesForSlots(schedule.slots, {
        employees,
        ownerUser: currentUser.isOwner ? currentUser : null,
      }),
    [schedule.slots, employees, currentUser]
  );
  const hasAnySchedule = useMemo(() => hasAnyAssignedSchedule(schedule.slots), [schedule.slots]);

  const approvedSwaps = useMemo(
    () => swapRequests.filter((r) => r.status === 'approved'),
    [swapRequests]
  );
  const pendingSwaps = useMemo(
    () => swapRequests.filter((r) => r.status === 'pending'),
    [swapRequests]
  );

  const pendingSwapsForMeCount = useMemo(
    () => pendingSwaps.filter((r) => canUserConfirmSwap(currentUser, r, employees)).length,
    [pendingSwaps, currentUser, employees]
  );

  const myOwnSlotOptions = useMemo(() => {
    const options: {
      key: string;
      slot: ShiftAssignmentSlot;
      week: ShiftWeekNumber;
      day: WeekDayKey;
      shift: ShiftPeriodKey;
      position: ShiftSlotPosition;
      staffName: string;
      employeeId?: string;
      roleLabel: string;
      occDate: string;
      label: string;
    }[] = [];

    schedule.slots.forEach((rawSlot) => {
      if (rawSlot.isLibur) return;
      const occDate = getNextShiftOccurrenceDate(
        schedule,
        rawSlot.week,
        rawSlot.day,
        rawSlot.shift,
        now
      );
      const slot = applyTemporarySwapsToSlot(rawSlot, swapRequests, occDate, {
        now,
        operationalHours: schedule.operationalHours,
      });
      if (slot.isLibur) return;
      const hrs = schedule.operationalHours[slot.shift] || DEFAULT_OPERATIONAL_HOURS[slot.shift];
      const shiftName =
        slot.shift === 'pagi' ? 'Pagi' : slot.shift === 'siang' ? 'Siang' : 'Malam';
      const datePretty = formatShortIndonesianDate(occDate, true);
      const timeRange = `${hrs.start.replace(':', '.')}–${hrs.end.replace(':', '.')}`;

      if (
        slot.primaryStaffName?.trim() &&
        doesUserMatchStaffName(currentUser, slot.primaryStaffName, slot.primaryEmployeeId)
      ) {
        const roleLbl = slot.primaryRoleLabel || (slot.shift === 'pagi' ? 'Shift Pagi' : 'Host');
        options.push({
          key: `${slot.id}__primary`,
          slot,
          week: slot.week,
          day: slot.day,
          shift: slot.shift,
          position: 'primary',
          staffName: slot.primaryStaffName,
          employeeId: slot.primaryEmployeeId,
          roleLabel: roleLbl,
          occDate,
          label: `${datePretty} • ${shiftName} (${timeRange}) — ${roleLbl}`,
        });
      }
      if (
        slot.adminStaffName?.trim() &&
        doesUserMatchStaffName(currentUser, slot.adminStaffName, slot.adminEmployeeId)
      ) {
        options.push({
          key: `${slot.id}__admin`,
          slot,
          week: slot.week,
          day: slot.day,
          shift: slot.shift,
          position: 'admin',
          staffName: slot.adminStaffName,
          employeeId: slot.adminEmployeeId,
          roleLabel: 'Admin',
          occDate,
          label: `${datePretty} • ${shiftName} (${timeRange}) — Admin`,
        });
      }
    });

    const shiftOrder: Record<ShiftPeriodKey, number> = { pagi: 0, siang: 1, malam: 2 };
    return options.sort(
      (a, b) => a.occDate.localeCompare(b.occDate) || shiftOrder[a.shift] - shiftOrder[b.shift]
    );
  }, [schedule, swapRequests, now, currentUser]);

  const weekSlotsMap = useMemo(() => {
    const map = new Map<string, ShiftAssignmentSlot>();
    schedule.slots
      .filter((s) => s.week === selectedWeekTab)
      .forEach((s) => map.set(`${s.day}-${s.shift}`, s));
    return map;
  }, [schedule.slots, selectedWeekTab]);

  const swapTargetSlotOptions = useMemo(() => {
    if (!swapSource) return [];
    const options: {
      key: string;
      week: ShiftWeekNumber;
      day: WeekDayKey;
      shift: ShiftPeriodKey;
      position: ShiftSlotPosition;
      staffName: string;
      employeeId?: string;
      roleLabel: string;
      occDate: string;
      label: string;
    }[] = [];

    schedule.slots.forEach((rawSlot) => {
      if (rawSlot.isLibur) return;
      const occDate = getNextShiftOccurrenceDate(
        schedule,
        rawSlot.week,
        rawSlot.day,
        rawSlot.shift,
        now
      );
      const slot = applyTemporarySwapsToSlot(rawSlot, swapRequests, occDate, {
        now,
        operationalHours: schedule.operationalHours,
      });
      if (slot.isLibur) return;
      const hrs = schedule.operationalHours[slot.shift] || DEFAULT_OPERATIONAL_HOURS[slot.shift];
      const shiftName =
        slot.shift === 'pagi' ? 'Pagi' : slot.shift === 'siang' ? 'Siang' : 'Malam';
      const datePretty = formatShortIndonesianDate(occDate, true);
      const timeRange = `${hrs.start.replace(':', '.')}–${hrs.end.replace(':', '.')}`;

      if (slot.primaryStaffName?.trim()) {
        const isSame =
          slot.week === swapSource.slot.week &&
          slot.day === swapSource.slot.day &&
          slot.shift === swapSource.slot.shift &&
          swapSource.position === 'primary';
        if (
          !isSame &&
          normalizeStaffToken(slot.primaryStaffName) !== normalizeStaffToken(swapSource.staffName)
        ) {
          const roleLbl = slot.primaryRoleLabel || (slot.shift === 'pagi' ? 'Shift Pagi' : 'Host');
          options.push({
            key: `${slot.id}__primary`,
            week: slot.week,
            day: slot.day,
            shift: slot.shift,
            position: 'primary',
            staffName: slot.primaryStaffName,
            employeeId: slot.primaryEmployeeId,
            roleLabel: roleLbl,
            occDate,
            label: `${datePretty} • ${shiftName} (${timeRange}) — ${slot.primaryStaffName} (${roleLbl})`,
          });
        }
      }
      if (slot.adminStaffName?.trim()) {
        const isSame =
          slot.week === swapSource.slot.week &&
          slot.day === swapSource.slot.day &&
          slot.shift === swapSource.slot.shift &&
          swapSource.position === 'admin';
        if (
          !isSame &&
          normalizeStaffToken(slot.adminStaffName) !== normalizeStaffToken(swapSource.staffName)
        ) {
          options.push({
            key: `${slot.id}__admin`,
            week: slot.week,
            day: slot.day,
            shift: slot.shift,
            position: 'admin',
            staffName: slot.adminStaffName,
            employeeId: slot.adminEmployeeId,
            roleLabel: 'Admin',
            occDate,
            label: `${datePretty} • ${shiftName} (${timeRange}) — ${slot.adminStaffName} (Admin)`,
          });
        }
      }
    });

    const shiftOrder: Record<ShiftPeriodKey, number> = { pagi: 0, siang: 1, malam: 2 };
    return options.sort(
      (a, b) => a.occDate.localeCompare(b.occDate) || shiftOrder[a.shift] - shiftOrder[b.shift]
    );
  }, [schedule, swapRequests, now, swapSource]);

  const isColleagueOfferFlow = Boolean(
    swapSource && !currentUser.isOwner && !swapSource.clickedIsMine
  );

  const previewSwapWarnings = useMemo(() => {
    if (!swapSource) return [];
    let simulated: ShiftAssignmentSlot[] = [];
    if (isColleagueOfferFlow) {
      if (swapType === 'swap_slot') {
        const mySlot = myOwnSlotOptions.find((o) => o.key === mySwapSlotKey);
        if (!mySlot) return [];
        simulated = applySwapToSlots(schedule.slots, {
          swapType: 'swap_slot',
          fromWeek: mySlot.week,
          fromDay: mySlot.day,
          fromShift: mySlot.shift,
          fromPosition: mySlot.position,
          fromStaffName: mySlot.staffName,
          fromEmployeeId: mySlot.employeeId,
          toWeek: swapSource.slot.week,
          toDay: swapSource.slot.day,
          toShift: swapSource.slot.shift,
          toPosition: swapSource.position,
          toStaffName: swapSource.staffName,
          toEmployeeId: swapSource.employeeId,
        });
      } else {
        simulated = applySwapToSlots(schedule.slots, {
          swapType: 'takeover_slot',
          fromWeek: swapSource.slot.week,
          fromDay: swapSource.slot.day,
          fromShift: swapSource.slot.shift,
          fromPosition: swapSource.position,
          fromStaffName: swapSource.staffName,
          fromEmployeeId: swapSource.employeeId,
          toStaffName: currentUser.name || currentUser.username,
          toEmployeeId: currentUser.employeeProfile?.id || currentUser.id,
        });
      }
      return validateScheduleRulesForSlots(simulated, {
        employees,
        ownerUser: currentUser.isOwner ? currentUser : null,
      });
    }

    if (swapType === 'swap_slot') {
      const target = swapTargetSlotOptions.find((o) => o.key === targetSlotKey);
      if (!target) return [];
      simulated = applySwapToSlots(schedule.slots, {
        swapType: 'swap_slot',
        fromWeek: swapSource.slot.week,
        fromDay: swapSource.slot.day,
        fromShift: swapSource.slot.shift,
        fromPosition: swapSource.position,
        fromStaffName: swapSource.staffName,
        fromEmployeeId: swapSource.employeeId,
        toWeek: target.week,
        toDay: target.day,
        toShift: target.shift,
        toPosition: target.position,
        toStaffName: target.staffName,
        toEmployeeId: target.employeeId,
      });
    } else {
      const targetChoice = registeredStaff.find((c) => c.employeeId === targetTakeoverEmployeeId);
      if (!targetChoice) return [];
      simulated = applySwapToSlots(schedule.slots, {
        swapType: 'takeover_slot',
        fromWeek: swapSource.slot.week,
        fromDay: swapSource.slot.day,
        fromShift: swapSource.slot.shift,
        fromPosition: swapSource.position,
        fromStaffName: swapSource.staffName,
        fromEmployeeId: swapSource.employeeId,
        toStaffName: targetChoice.name,
        toEmployeeId: targetChoice.employeeId,
      });
    }
    return validateScheduleRulesForSlots(simulated, {
      employees,
      ownerUser: currentUser.isOwner ? currentUser : null,
    });
  }, [
    swapSource,
    isColleagueOfferFlow,
    swapType,
    targetSlotKey,
    mySwapSlotKey,
    targetTakeoverEmployeeId,
    swapTargetSlotOptions,
    myOwnSlotOptions,
    registeredStaff,
    schedule.slots,
    employees,
    currentUser,
  ]);

  const openSwapDialog = (
    slot: ShiftAssignmentSlot,
    position: ShiftSlotPosition,
    staffName: string,
    employeeId?: string,
    roleLabel?: string
  ) => {
    SoundFx.playHologramOpen();
    const clickedIsMine =
      !currentUser.isOwner && doesUserMatchStaffName(currentUser, staffName, employeeId);
    const colleagueOffer = !currentUser.isOwner && !clickedIsMine;
    const slotDateStr = getNextShiftOccurrenceDate(
      schedule,
      slot.week,
      slot.day,
      slot.shift,
      now
    );

    setSwapSource({
      slot,
      position,
      staffName,
      employeeId,
      roleLabel: roleLabel || (position === 'admin' ? 'Admin' : 'Host'),
      clickedIsMine,
      slotDateStr,
    });

    if (colleagueOffer) {
      if (myOwnSlotOptions.length > 0) {
        setSwapType('swap_slot');
        setMySwapSlotKey(myOwnSlotOptions[0].key);
      } else {
        setSwapType('takeover_slot');
        setMySwapSlotKey('');
      }
    } else {
      setSwapType('swap_slot');
      setMySwapSlotKey('');
    }

    setTargetSlotKey('');
    const otherStaff = registeredStaff.find(
      (c) =>
        (employeeId ? c.employeeId !== employeeId : true) &&
        normalizeStaffToken(c.name) !== normalizeStaffToken(staffName)
    );
    setTargetTakeoverEmployeeId(otherStaff?.employeeId || '');
    setSwapReason('');
  };

  const handleOpenSwapFromTab = () => {
    if (!currentUser.isOwner && myOwnSlotOptions.length > 0) {
      const first = myOwnSlotOptions[0];
      openSwapDialog(first.slot, first.position, first.staffName, first.employeeId, first.roleLabel);
      return;
    }
    const firstSlot = schedule.slots.find((s) => !s.isLibur && s.primaryStaffName?.trim());
    if (firstSlot) {
      openSwapDialog(
        firstSlot,
        'primary',
        firstSlot.primaryStaffName,
        firstSlot.primaryEmployeeId,
        firstSlot.primaryRoleLabel
      );
      return;
    }
    onNotify('Belum ada jadwal shift yang diisi Owner untuk ditukar.', 'info');
  };

  useEffect(() => {
    if (
      swapSource &&
      !isColleagueOfferFlow &&
      swapType === 'swap_slot' &&
      !targetSlotKey &&
      swapTargetSlotOptions.length > 0
    ) {
      setTargetSlotKey(swapTargetSlotOptions[0].key);
    }
  }, [swapSource, isColleagueOfferFlow, swapType, targetSlotKey, swapTargetSlotOptions]);

  const handleSubmitSwapRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapSource) return;

    const requesterName = currentUser.name || currentUser.username || 'Pegawai';
    const requesterEmpId = currentUser.employeeProfile?.id || currentUser.id;
    const clickedSlotDate =
      swapSource.slotDateStr ||
      getNextShiftOccurrenceDate(
        schedule,
        swapSource.slot.week,
        swapSource.slot.day,
        swapSource.slot.shift,
        now
      );

    // Flow A: Pegawai mengklik shift rekan lain -> Pegawai adalah Pengaju, pemilik shift yang diklik adalah Approver
    if (isColleagueOfferFlow) {
      if (swapType === 'swap_slot') {
        const mySlot = myOwnSlotOptions.find((o) => o.key === mySwapSlotKey);
        if (!mySlot) {
          onNotify(
            'Anda belum memiliki shift untuk ditukar silang. Gunakan opsi "Saya Gantikan Shift Ini".',
            'error'
          );
          return;
        }
        const effectiveDate = mySlot.occDate;
        const toEffectiveDate = clickedSlotDate;

        const created = StorageService.createShiftSwapRequest({
          storeId,
          swapType: 'swap_slot',
          fromWeek: mySlot.week,
          fromDay: mySlot.day,
          fromShift: mySlot.shift,
          fromPosition: mySlot.position,
          fromStaffName: mySlot.staffName,
          fromEmployeeId: mySlot.employeeId,
          fromRoleLabel: mySlot.roleLabel,
          toWeek: swapSource.slot.week,
          toDay: swapSource.slot.day,
          toShift: swapSource.slot.shift,
          toPosition: swapSource.position,
          toStaffName: swapSource.staffName,
          toEmployeeId: swapSource.employeeId,
          toRoleLabel: swapSource.roleLabel,
          approverStaffName: swapSource.staffName,
          approverEmployeeId: swapSource.employeeId,
          effectiveDate,
          toEffectiveDate,
          reason: swapReason,
          requestedByUserId: currentUser.id,
          requestedByName: requesterName,
          ruleWarnings: previewSwapWarnings,
        });
        SoundFx.playSuccessSound();
        onNotify(
          `Pengajuan tukar jadwal dikirim ke ${created.approverStaffName || created.toStaffName}. Pop-up konfirmasi akan muncul di akun rekan Anda.`,
          'success'
        );
        setSwapSource(null);
        setActiveTab('swaps');
        return;
      }

      // Pegawai mengajukan diri menggantikan shift rekan yang diklik
      const created = StorageService.createShiftSwapRequest({
        storeId,
        swapType: 'takeover_slot',
        fromWeek: swapSource.slot.week,
        fromDay: swapSource.slot.day,
        fromShift: swapSource.slot.shift,
        fromPosition: swapSource.position,
        fromStaffName: swapSource.staffName,
        fromEmployeeId: swapSource.employeeId,
        fromRoleLabel: swapSource.roleLabel,
        toStaffName: requesterName,
        toEmployeeId: requesterEmpId,
        approverStaffName: swapSource.staffName,
        approverEmployeeId: swapSource.employeeId,
        effectiveDate: clickedSlotDate,
        reason: swapReason,
        requestedByUserId: currentUser.id,
        requestedByName: requesterName,
        ruleWarnings: previewSwapWarnings,
      });
      SoundFx.playSuccessSound();
      onNotify(
        `Pengajuan menggantikan shift (${formatShortIndonesianDate(clickedSlotDate)}) dikirim ke ${created.approverStaffName || swapSource.staffName} untuk disetujui.`,
        'success'
      );
      setSwapSource(null);
      setActiveTab('swaps');
      return;
    }

    // Flow B: Pegawai mengklik shift-nya sendiri (atau Owner mengatur tukar) -> Target rekan adalah Approver
    if (swapType === 'swap_slot') {
      const target = swapTargetSlotOptions.find((o) => o.key === targetSlotKey);
      if (!target) {
        onNotify('Pilih jadwal tujuan yang ingin ditukar.', 'error');
        return;
      }
      const created = StorageService.createShiftSwapRequest({
        storeId,
        swapType: 'swap_slot',
        fromWeek: swapSource.slot.week,
        fromDay: swapSource.slot.day,
        fromShift: swapSource.slot.shift,
        fromPosition: swapSource.position,
        fromStaffName: swapSource.staffName,
        fromEmployeeId: swapSource.employeeId,
        fromRoleLabel: swapSource.roleLabel,
        toWeek: target.week,
        toDay: target.day,
        toShift: target.shift,
        toPosition: target.position,
        toStaffName: target.staffName,
        toEmployeeId: target.employeeId,
        toRoleLabel: target.roleLabel,
        approverStaffName: target.staffName,
        approverEmployeeId: target.employeeId,
        effectiveDate: clickedSlotDate,
        toEffectiveDate: target.occDate,
        reason: swapReason,
        requestedByUserId: currentUser.id,
        requestedByName: requesterName,
        ruleWarnings: previewSwapWarnings,
      });
      SoundFx.playSuccessSound();
      onNotify(
        `Pengajuan tukar jadwal (${formatShortIndonesianDate(clickedSlotDate)}) dikirim ke ${created.approverStaffName || created.toStaffName}. Pop-up konfirmasi akan muncul di akunnya.`,
        'success'
      );
      setSwapSource(null);
      setActiveTab('swaps');
    } else {
      const targetChoice = registeredStaff.find((c) => c.employeeId === targetTakeoverEmployeeId);
      if (!targetChoice) {
        onNotify('Pilih pegawai pengganti yang sudah terdaftar terlebih dahulu.', 'error');
        return;
      }
      const created = StorageService.createShiftSwapRequest({
        storeId,
        swapType: 'takeover_slot',
        fromWeek: swapSource.slot.week,
        fromDay: swapSource.slot.day,
        fromShift: swapSource.slot.shift,
        fromPosition: swapSource.position,
        fromStaffName: swapSource.staffName,
        fromEmployeeId: swapSource.employeeId,
        fromRoleLabel: swapSource.roleLabel,
        toStaffName: targetChoice.name,
        toEmployeeId: targetChoice.employeeId,
        approverStaffName: targetChoice.name,
        approverEmployeeId: targetChoice.employeeId,
        effectiveDate: clickedSlotDate,
        reason: swapReason,
        requestedByUserId: currentUser.id,
        requestedByName: requesterName,
        ruleWarnings: previewSwapWarnings,
      });
      SoundFx.playSuccessSound();
      onNotify(
        `Permintaan penggantian (${formatShortIndonesianDate(clickedSlotDate)}) dikirim ke ${created.approverStaffName || created.toStaffName} untuk konfirmasi.`,
        'success'
      );
      setSwapSource(null);
      setActiveTab('swaps');
    }
  };

  // Owner-only Settings Handlers
  const handleOpenOwnerSettings = () => {
    if (!currentUser.isOwner) {
      onNotify('Pengaturan waktu dan suara alarm live hanya dapat diakses oleh Owner.', 'error');
      return;
    }
    SoundFx.playHologramOpen();
    setDraftAlarm({
      ...DEFAULT_ALARM_SETTINGS,
      ...schedule.alarmSettings,
      alarmSoundMode: schedule.alarmSettings.alarmSoundMode || (customAudio ? 'custom' : 'default'),
      alarmShifts: [...(schedule.alarmSettings?.alarmShifts || ['pagi', 'siang', 'malam'])],
    });
    setDraftHours({
      pagi: { ...schedule.operationalHours.pagi },
      siang: { ...schedule.operationalHours.siang },
      malam: { ...schedule.operationalHours.malam },
    });
    setDraftWeekMode(schedule.activeWeekMode || 'auto');
    setDraftSelectedWeek(schedule.selectedWeek || 1);
    setDraftCycleStartDate(schedule.cycleStartDate || '');
    setShowSettingsModal(true);
  };

  const handleSaveOwnerSettings = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser.isOwner) return;

    const clampedMinutes = Math.max(1, Math.min(180, Number(draftAlarm.minutesBeforeLive) || 15));
    const chosenMode: AlarmSoundMode =
      draftAlarm.alarmSoundMode === 'custom' && !customAudio
        ? 'default'
        : draftAlarm.alarmSoundMode || 'default';

    const cleanedAlarm: LiveAlarmSettings = {
      ...draftAlarm,
      enabled: true,
      minutesBeforeLive: clampedMinutes,
      alarmSoundMode: chosenMode,
      customAudioName: customAudio?.audioName || draftAlarm.customAudioName || '',
      alarmShifts:
        draftAlarm.alarmShifts.length > 0 ? draftAlarm.alarmShifts : ['pagi', 'siang', 'malam'],
    };

    const saved = StorageService.updateLiveAlarmSettings(
      storeId,
      {
        alarmSettings: cleanedAlarm,
        operationalHours: draftHours,
        activeWeekMode: draftWeekMode,
        selectedWeek: draftSelectedWeek,
        cycleStartDate: draftCycleStartDate,
      },
      currentUser.name || 'Owner'
    );
    alarmPushService.syncAlarmStateToServiceWorker(storeId, saved, currentUser, approvedSwaps);
    SoundFx.playSuccessSound();
    onNotify(
      `Pengaturan alarm live (${clampedMinutes} menit sebelum live) berhasil disimpan dan selalu aktif otomatis.`,
      'success'
    );
    setShowSettingsModal(false);
  };

  const toggleDraftAlarmShift = (shift: ShiftPeriodKey) => {
    setDraftAlarm((prev) => {
      const exists = prev.alarmShifts.includes(shift);
      const next = exists
        ? prev.alarmShifts.filter((s) => s !== shift)
        : [...prev.alarmShifts, shift];
      return { ...prev, alarmShifts: next };
    });
  };

  const handleUploadCustomAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentUser.isOwner) return;
    setIsProcessingAudio(true);
    try {
      const encoded = await alarmPushService.encodeAudioToCompactDataUrl(file);
      const saved = StorageService.saveAlarmAudio(
        storeId,
        {
          audioDataUrl: encoded.dataUrl,
          audioName: file.name,
          mimeType: encoded.mimeType,
          durationSec: encoded.durationSec,
        },
        currentUser.name || 'Owner'
      );
      setCustomAudio(saved);
      setDraftAlarm((prev) => ({
        ...prev,
        alarmSoundMode: 'custom',
        customAudioName: saved.audioName,
        soundEnabled: true,
      }));
      SoundFx.previewCustomAudio(saved.audioDataUrl);
      onNotify(`Suara alarm "${saved.audioName}" berhasil dipasang.`, 'success');
    } catch (err: any) {
      onNotify(err?.message || 'Gagal memproses file audio.', 'error');
    } finally {
      setIsProcessingAudio(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!currentUser.isOwner || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      onNotify('Browser tidak mendukung perekaman mikrofon.', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      mediaChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          mediaChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecordingVoice(false);

        const blob = new Blob(mediaChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) {
          onNotify('Rekaman suara terlalu singkat.', 'error');
          return;
        }
        setIsProcessingAudio(true);
        try {
          const encoded = await alarmPushService.encodeAudioToCompactDataUrl(blob);
          const recName = `Rekaman Owner (${new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          })})`;
          const saved = StorageService.saveAlarmAudio(
            storeId,
            {
              audioDataUrl: encoded.dataUrl,
              audioName: recName,
              mimeType: encoded.mimeType,
              durationSec: encoded.durationSec,
            },
            currentUser.name || 'Owner'
          );
          setCustomAudio(saved);
          setDraftAlarm((prev) => ({
            ...prev,
            alarmSoundMode: 'custom',
            customAudioName: saved.audioName,
            soundEnabled: true,
          }));
          SoundFx.previewCustomAudio(saved.audioDataUrl);
          onNotify('Rekaman suara alarm berhasil disimpan!', 'success');
        } catch (err: any) {
          onNotify(err?.message || 'Gagal menyimpan rekaman suara.', 'error');
        } finally {
          setIsProcessingAudio(false);
        }
      };

      recorder.start();
      setIsRecordingVoice(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => {
          if (s + 1 >= 12) {
            stopVoiceRecording();
            return 12;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      onNotify('Izin mikrofon ditolak atau perangkat tidak memiliki mikrofon.', 'error');
    }
  };

  const stopVoiceRecording = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleDeleteCustomAudio = () => {
    if (!currentUser.isOwner) return;
    SoundFx.stopLiveAlarmSound();
    StorageService.deleteAlarmAudio(storeId, currentUser.name || 'Owner');
    setCustomAudio(null);
    setDraftAlarm((prev) => ({
      ...prev,
      alarmSoundMode: 'default',
      customAudioName: '',
    }));
    onNotify('Suara alarm custom dihapus, kembali ke default.', 'info');
  };

  const handlePreviewDraftSound = () => {
    SoundFx.playLiveAlarmSound({
      mode: draftAlarm.alarmSoundMode || 'default',
      customAudioDataUrl: customAudio?.audioDataUrl,
      loop: false,
    });
  };

  // Owner-only Slot Input / Edit Handlers
  const loadSlotToEditor = (slot: ShiftAssignmentSlot) => {
    setEditingSlot(slot);
    setInputPickWeek(slot.week);
    setInputPickDay(slot.day);
    setInputPickShift(slot.shift);
    setEditIsLibur(Boolean(slot.isLibur));

    const matchedPrimary =
      registeredStaff.find((c) => slot.primaryEmployeeId && c.employeeId === slot.primaryEmployeeId) ||
      registeredStaff.find(
        (c) => normalizeStaffToken(c.name) === normalizeStaffToken(slot.primaryStaffName)
      );
    const matchedAdmin =
      registeredStaff.find((c) => slot.adminEmployeeId && c.employeeId === slot.adminEmployeeId) ||
      registeredStaff.find(
        (c) => normalizeStaffToken(c.name) === normalizeStaffToken(slot.adminStaffName)
      );

    setEditPrimaryEmployeeId(matchedPrimary?.employeeId || '');
    setEditPrimaryRole(slot.primaryRoleLabel || (slot.shift === 'pagi' ? 'Shift Pagi' : 'Host'));
    setEditAdminEmployeeId(matchedAdmin?.employeeId || '');
  };

  const handleOpenQuickInput = () => {
    if (!currentUser.isOwner) return;
    const defaultSlot =
      schedule.slots.find((s) => s.week === selectedWeekTab && !s.primaryStaffName && !s.isLibur) ||
      schedule.slots.find((s) => s.week === selectedWeekTab) ||
      schedule.slots[0];
    if (defaultSlot) {
      loadSlotToEditor(defaultSlot);
    }
  };

  const handleChangePickerSlot = (week: ShiftWeekNumber, day: WeekDayKey, shift: ShiftPeriodKey) => {
    const found = schedule.slots.find((s) => s.week === week && s.day === day && s.shift === shift);
    if (found) {
      loadSlotToEditor(found);
    }
  };

  const handleSaveSlotEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlot || !currentUser.isOwner) return;

    const primaryChoice = registeredStaff.find((c) => c.employeeId === editPrimaryEmployeeId);
    const adminChoice = editAdminEmployeeId
      ? registeredStaff.find((c) => c.employeeId === editAdminEmployeeId)
      : undefined;

    if (!editIsLibur) {
      if (!primaryChoice) {
        onNotify('Pilih Host / Petugas yang sudah terdaftar di toko.', 'error');
        return;
      }
      const isPrimaryExempt = isScheduleConflictExemptStaff({
        staffName: primaryChoice.name,
        employeeId: primaryChoice.employeeId,
        employees,
        ownerUser: currentUser.isOwner ? currentUser : null,
      });
      if (adminChoice && adminChoice.employeeId === primaryChoice.employeeId && !isPrimaryExempt) {
        onNotify('Host dan Admin tidak boleh orang yang sama pada shift ini.', 'error');
        return;
      }
    }

    const updatedSlots = schedule.slots.map((s) => {
      if (s.id !== editingSlot.id) return s;
      if (editIsLibur) {
        return {
          ...s,
          isLibur: true,
          primaryStaffName: '',
          primaryEmployeeId: undefined,
          primaryRoleLabel: 'Libur',
          adminStaffName: '',
          adminEmployeeId: undefined,
          noAdminNote: '',
        };
      }
      return {
        ...s,
        isLibur: false,
        primaryStaffName: primaryChoice!.name,
        primaryEmployeeId: primaryChoice!.employeeId,
        primaryRoleLabel:
          editPrimaryRole.trim() || (s.shift === 'pagi' ? 'Shift Pagi' : 'Host'),
        adminStaffName: adminChoice?.name || '',
        adminEmployeeId: adminChoice?.employeeId,
        noAdminNote: '',
      };
    });

    const saved = StorageService.saveShiftSchedule({
      ...schedule,
      slots: updatedSlots,
      updatedBy: currentUser.name || 'Owner',
    });
    alarmPushService.syncAlarmStateToServiceWorker(storeId, saved, currentUser, approvedSwaps);

    StorageService.addScheduleNotification({
      storeId,
      type: 'schedule_updated',
      title: `Jadwal Shift Diinput Owner`,
      message: `Owner mengatur Minggu ${editingSlot.week} • ${WEEK_DAY_LABELS[editingSlot.day]} (${editingSlot.shift}): ${
        editIsLibur
          ? 'Libur'
          : `${primaryChoice!.name}${adminChoice ? ` + Admin ${adminChoice.name}` : ''}`
      }.`,
      actorName: currentUser.name || 'Owner',
      targetStaffName: editIsLibur ? undefined : primaryChoice?.name,
      targetEmployeeId: editIsLibur ? undefined : primaryChoice?.employeeId,
      week: editingSlot.week,
      day: editingSlot.day,
      shift: editingSlot.shift,
    });
    SoundFx.playSuccessSound();
    onNotify('Jadwal shift berhasil disimpan. Alarm otomatis aktif untuk petugas terkait.', 'success');
    setEditingSlot(null);
  };

  const handleClearAllSchedules = () => {
    if (!currentUser.isOwner) return;
    const saved = StorageService.clearShiftSchedule(storeId, currentUser.name || 'Owner');
    alarmPushService.syncAlarmStateToServiceWorker(storeId, saved, currentUser, approvedSwaps);
    SoundFx.playSuccessSound();
    setShowClearConfirm(false);
    onNotify('Semua jadwal shift dikosongkan. Silakan input jadwal baru.', 'success');
  };

  const handleApproveSwap = (swapId: string, note: string) => {
    const res = StorageService.respondToShiftSwapRequest({
      storeId,
      swapId,
      status: 'approved',
      responderUserId: currentUser.id,
      responderName: currentUser.name || currentUser.username,
      responseNote: note,
    });
    if (res.request) {
      const latestSwaps = StorageService.getShiftSwapRequests(storeId).filter(
        (r) => r.status === 'approved'
      );
      alarmPushService.syncAlarmStateToServiceWorker(
        storeId,
        res.schedule || schedule,
        currentUser,
        latestSwaps
      );
      SoundFx.playSuccessSound();
      onNotify(
        'Tukar jadwal sementara disetujui dan otomatis kembali ke jadwal asli setelah tanggal shift berakhir.',
        'success'
      );
    }
    setConfirmSwapModalTarget(null);
  };

  const handleRejectSwap = (swapId: string, note: string) => {
    const res = StorageService.respondToShiftSwapRequest({
      storeId,
      swapId,
      status: 'rejected',
      responderUserId: currentUser.id,
      responderName: currentUser.name || currentUser.username,
      responseNote: note,
    });
    if (res.request) {
      SoundFx.playRobotErrorSound();
      onNotify('Pengajuan tukar jadwal ditolak.', 'info');
    }
    setConfirmSwapModalTarget(null);
  };

  const handleCancelSwap = (swapId: string) => {
    const res = StorageService.respondToShiftSwapRequest({
      storeId,
      swapId,
      status: 'cancelled',
      responderUserId: currentUser.id,
      responderName: currentUser.name || currentUser.username,
    });
    if (res.request) {
      const latestSwaps = StorageService.getShiftSwapRequests(storeId).filter(
        (r) => r.status === 'approved'
      );
      alarmPushService.syncAlarmStateToServiceWorker(
        storeId,
        res.schedule || schedule,
        currentUser,
        latestSwaps
      );
      onNotify('Tukar jadwal sementara dibatalkan, jadwal kembali ke susunan asli.', 'info');
    }
    setConfirmSwapModalTarget(null);
  };

  const renderShiftIcon = (shift: ShiftPeriodKey) => {
    if (shift === 'pagi') return <Sunrise className="w-4 h-4 text-amber-500 shrink-0" />;
    if (shift === 'siang') return <Sun className="w-4 h-4 text-orange-500 shrink-0" />;
    return <Moon className="w-4 h-4 text-indigo-400 shrink-0" />;
  };

  const cardSurface = isDark
    ? 'bg-[#111827] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900 shadow-sm';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const subSurface = isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200';

  const renderSlotCell = (
    shiftKey: ShiftPeriodKey,
    slot?: ReturnType<typeof applyTemporarySwapsToSlot>,
    rawSlot?: ShiftAssignmentSlot
  ) => {
    const hr = schedule.operationalHours[shiftKey] || DEFAULT_OPERATIONAL_HOURS[shiftKey];
    const editorTarget = rawSlot || slot;
    const shiftHeader = (
      <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-dashed border-slate-700/30">
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
          {renderShiftIcon(shiftKey)}
          <span>{hr.label}</span>
        </span>
        <span className={`text-[11px] font-mono ${mutedText}`}>
          {hr.start.replace(':', '.')}–{hr.end.replace(':', '.')}
        </span>
      </div>
    );

    if (!slot) {
      return (
        <div className={`rounded-2xl p-3.5 border flex flex-col justify-between ${subSurface}`}>
          {shiftHeader}
          <div className={`text-xs ${mutedText}`}>Belum diatur</div>
        </div>
      );
    }

    const isPrimaryMe = doesUserMatchStaffName(
      currentUser,
      slot.primaryStaffName,
      slot.primaryEmployeeId
    );
    const isAdminMe = Boolean(
      slot.adminStaffName &&
        doesUserMatchStaffName(currentUser, slot.adminStaffName, slot.adminEmployeeId)
    );

    if (slot.isLibur) {
      return (
        <div
          className={`rounded-2xl p-3.5 border flex flex-col justify-between ${
            isDark
              ? 'bg-slate-900/40 border-slate-800/80 text-slate-400'
              : 'bg-slate-100/80 border-slate-200 text-slate-500'
          }`}
        >
          {shiftHeader}
          <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-xs font-bold uppercase tracking-wider">Libur</span>
            {currentUser.isOwner && editorTarget && (
              <button
                type="button"
                onClick={() => loadSlotToEditor(editorTarget)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  isDark
                    ? 'border-slate-700 hover:bg-slate-800 text-slate-300'
                    : 'border-slate-300 hover:bg-white text-slate-700'
                }`}
              >
                Ubah
              </button>
            )}
          </div>
        </div>
      );
    }

    if (!slot.primaryStaffName?.trim()) {
      return (
        <div
          className={`rounded-2xl p-3.5 border border-dashed flex flex-col justify-between ${
            isDark
              ? 'bg-slate-900/30 border-slate-800 text-slate-400'
              : 'bg-slate-50/70 border-slate-300 text-slate-500'
          }`}
        >
          {shiftHeader}
          <div className="flex items-center justify-between gap-2 py-1">
            <span className="text-xs">Kosong</span>
            {currentUser.isOwner && editorTarget && (
              <button
                type="button"
                onClick={() => loadSlotToEditor(editorTarget)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  isDark
                    ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40 hover:bg-blue-600/30'
                    : 'bg-blue-600 text-white hover:bg-blue-500'
                }`}
              >
                <Plus className="w-3 h-3" />
                Input
              </button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        className={`rounded-2xl p-3.5 border flex flex-col justify-between gap-2.5 transition ${
          isPrimaryMe || isAdminMe
            ? isDark
              ? 'bg-emerald-500/10 border-emerald-500/40'
              : 'bg-emerald-50 border-emerald-300'
            : subSurface
        }`}
      >
        <div>
          {shiftHeader}

          {slot.tempSwapInfo && (
            <div
              className={`mb-2 px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center justify-between gap-1.5 ${
                isDark
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                  : 'bg-blue-50 border-blue-200 text-blue-700'
              }`}
            >
              <span>Tukar Sementara ({formatShortIndonesianDate(slot.tempSwapInfo.effectiveDate)})</span>
              {(slot.tempSwapInfo.primaryOriginalName || slot.tempSwapInfo.adminOriginalName) && (
                <span className="opacity-80 truncate">
                  Asli: {slot.tempSwapInfo.primaryOriginalName || slot.tempSwapInfo.adminOriginalName}
                </span>
              )}
            </div>
          )}

          {/* Primary Staff */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-extrabold truncate">
                {slot.primaryStaffName}
                {isPrimaryMe && (
                  <span className="ml-1.5 text-[10px] font-bold text-emerald-500">(Anda)</span>
                )}
              </div>
              <div className={`text-[11px] font-medium mt-0.5 truncate ${mutedText}`}>
                {slot.primaryRoleLabel || (slot.shift === 'pagi' ? 'Shift Pagi' : 'Host')}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                openSwapDialog(
                  slot,
                  'primary',
                  slot.primaryStaffName,
                  slot.primaryEmployeeId,
                  slot.primaryRoleLabel
                )
              }
              className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                isPrimaryMe
                  ? isDark
                    ? 'bg-emerald-600/25 border-emerald-500/50 text-emerald-300 hover:bg-emerald-600/35'
                    : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-500'
                  : isDark
                  ? 'bg-slate-800 border-slate-700 text-cyan-300 hover:bg-cyan-500/20'
                  : 'bg-white border-blue-200 text-blue-700 hover:bg-blue-50'
              }`}
            >
              <ArrowLeftRight className="w-3 h-3" />
              {isPrimaryMe ? 'Tukar Shift' : currentUser.isOwner ? 'Atur Tukar' : 'Ajak Tukar'}
            </button>
          </div>

          {/* Optional Admin */}
          {slot.adminStaffName?.trim() && (
            <div
              className={`mt-2.5 pt-2.5 border-t flex items-center justify-between gap-2 ${
                isDark ? 'border-slate-800' : 'border-slate-200/80'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">
                  {slot.adminStaffName}
                  {isAdminMe && (
                    <span className="ml-1.5 text-[10px] font-bold text-emerald-500">(Anda)</span>
                  )}
                </div>
                <div className={`text-[11px] font-medium ${mutedText}`}>Admin Shift</div>
              </div>

              <button
                type="button"
                onClick={() =>
                  openSwapDialog(
                    slot,
                    'admin',
                    slot.adminStaffName || '',
                    slot.adminEmployeeId,
                    'Admin'
                  )
                }
                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  isAdminMe
                    ? isDark
                      ? 'bg-emerald-600/25 border-emerald-500/50 text-emerald-300 hover:bg-emerald-600/35'
                      : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-500'
                    : isDark
                    ? 'bg-slate-800 border-slate-700 text-violet-300 hover:bg-violet-500/20'
                    : 'bg-white border-violet-200 text-violet-700 hover:bg-violet-50'
                }`}
              >
                <ArrowLeftRight className="w-3 h-3" />
                {isAdminMe ? 'Tukar Shift' : currentUser.isOwner ? 'Atur Tukar' : 'Ajak Tukar'}
              </button>
            </div>
          )}
        </div>

        {currentUser.isOwner && editorTarget && (
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => loadSlotToEditor(editorTarget)}
              className={`inline-flex items-center gap-1 text-[11px] font-semibold transition cursor-pointer ${
                isDark ? 'text-slate-400 hover:text-cyan-300' : 'text-slate-500 hover:text-blue-600'
              }`}
            >
              <Edit3 className="w-3 h-3" />
              Edit Slot
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Clean Header & Summary Card */}
      <div className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardSurface}`}>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1">
            <div className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? 'text-cyan-400' : 'text-blue-600'}`}>
              Minggu Aktif: Minggu {currentActiveWeek} ({schedule.activeWeekMode === 'auto' ? 'Otomatis' : 'Manual'})
              {' • '}
              Alarm {schedule.alarmSettings.minutesBeforeLive} Menit Sebelum Live • Otomatis Aktif
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
              Jadwal Shift Pegawai
            </h2>
            <p className={`text-xs leading-relaxed ${mutedText}`}>
              {currentUser.isOwner
                ? 'Inputkan jadwal petugas Minggu 1 & 2, atur suara alarm custom, dan kelola pertukaran shift.'
                : 'Pantau jadwal shift mingguan, terima alarm pengingat live, dan ajukan tukar jadwal.'}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {currentUser.isOwner ? (
              <>
                <button
                  type="button"
                  onClick={handleOpenQuickInput}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-sm transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Input Jadwal</span>
                </button>
                {hasAnySchedule && (
                  <button
                    type="button"
                    onClick={() => setShowClearConfirm(true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      isDark
                        ? 'bg-slate-900 border-slate-700 text-rose-300 hover:bg-rose-950/40'
                        : 'bg-white border-rose-200 text-rose-600 hover:bg-rose-50'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Kosongkan</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleOpenOwnerSettings}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-amber-500 to-orange-600 hover:brightness-110 text-white shadow-sm transition cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                  <span>Setting Alarm</span>
                </button>
              </>
            ) : (
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border ${subSurface} ${mutedText}`}
              >
                <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Jadwal &amp; Alarm Diatur Owner</span>
              </div>
            )}
          </div>
        </div>

        {/* Jam Operasional + Sesi Terdekat */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7 grid grid-cols-3 gap-2">
            {SHIFT_PERIODS_ORDER.map((shiftKey) => {
              const hr = schedule.operationalHours[shiftKey] || DEFAULT_OPERATIONAL_HOURS[shiftKey];
              const isAlarmActive = schedule.alarmSettings.alarmShifts.includes(shiftKey);
              return (
                <div key={shiftKey} className={`rounded-xl p-3 border ${subSurface}`}>
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                      {renderShiftIcon(shiftKey)}
                      <span>{hr.label}</span>
                    </span>
                    {isAlarmActive && (
                      <BellRing className="w-3 h-3 text-amber-500 shrink-0" />
                    )}
                  </div>
                  <div className="text-xs sm:text-sm font-mono font-extrabold mt-1">
                    {hr.start.replace(':', '.')}–{hr.end.replace(':', '.')}
                  </div>
                </div>
              );
            })}
          </div>

          <div
            className={`lg:col-span-5 rounded-xl p-3 border flex items-center justify-between gap-3 ${
              isDark ? 'bg-blue-950/35 border-blue-500/30' : 'bg-blue-50 border-blue-200'
            }`}
          >
            {nextShiftInfo ? (
              <>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-500">
                    {nextShiftInfo.isOngoing ? 'Sesi Live Berlangsung' : 'Sesi Live Berikutnya'}
                  </div>
                  <div className="text-xs sm:text-sm font-extrabold truncate mt-0.5">
                    {WEEK_DAY_LABELS[nextShiftInfo.day]} {nextShiftInfo.shift.toUpperCase()} •{' '}
                    {nextShiftInfo.slot.primaryStaffName}
                    {nextShiftInfo.slot.adminStaffName ? ` + ${nextShiftInfo.slot.adminStaffName}` : ''}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[10px] font-semibold text-blue-500">
                    {nextShiftInfo.isOngoing ? 'Sisa' : 'Mulai'}
                  </div>
                  <div className="text-xs sm:text-sm font-mono font-black">
                    {formatMinutesAsClock(nextShiftInfo.secondsRemaining)}
                  </div>
                </div>
              </>
            ) : (
              <div className={`text-xs ${mutedText}`}>
                Belum ada shift live terjadwal terdekat.
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Clean 2-Tab Navigation: Jadwal Shift & Tukar Jadwal */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('schedule')}
          className={`py-2.5 px-4 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'schedule'
              ? isDark
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                : 'bg-blue-600 border-blue-600 text-white shadow-sm'
              : cardSurface
          }`}
        >
          <CalendarDays className="w-4 h-4" />
          <span>Jadwal Shift</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('swaps')}
          className={`py-2.5 px-4 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-2 cursor-pointer ${
            activeTab === 'swaps'
              ? isDark
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                : 'bg-blue-600 border-blue-600 text-white shadow-sm'
              : cardSurface
          }`}
        >
          <ArrowLeftRight className="w-4 h-4" />
          <span>Tukar Jadwal</span>
          {pendingSwapsForMeCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold leading-none">
              {pendingSwapsForMeCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: JADWAL SHIFT MINGGU 1 & 2 */}
      {activeTab === 'schedule' && (
        <div className="space-y-3">
          {/* Week Switcher & Guidelines Toggle */}
          <div className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-2.5 ${cardSurface}`}>
            <div className="flex items-center gap-2">
              {([1, 2] as ShiftWeekNumber[]).map((wk) => {
                const isSelected = selectedWeekTab === wk;
                const isRunningNow = currentActiveWeek === wk;
                return (
                  <button
                    key={wk}
                    type="button"
                    onClick={() => setSelectedWeekTab(wk)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 cursor-pointer ${
                      isSelected
                        ? isDark
                          ? 'bg-blue-600 border-blue-500 text-white'
                          : 'bg-blue-600 border-blue-600 text-white'
                        : subSurface
                    }`}
                  >
                    <span>Minggu {wk}</span>
                    {isRunningNow && (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-emerald-500/20 text-emerald-500'
                        }`}
                      >
                        Aktif
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowRulesPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${subSurface}`}
            >
              <Info className="w-3.5 h-3.5 text-blue-500" />
              <span>Panduan Shift</span>
              {showRulesPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {showRulesPanel && (
            <div className={`rounded-2xl border p-4 space-y-2 ${cardSurface}`}>
              <div className="text-xs font-extrabold flex items-center gap-1.5">
                <Info className="w-4 h-4 text-blue-500" />
                Panduan Pengaturan Jadwal Shift
              </div>
              <ul className={`list-disc pl-5 space-y-1 text-xs leading-relaxed ${mutedText}`}>
                {SCHEDULE_RULES_LIST.map((rule, idx) => (
                  <li key={idx}>{rule}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Empty State Notice when Owner hasn't inputted shifts yet */}
          {!hasAnySchedule && (
            <div
              className={`rounded-2xl border p-5 text-center space-y-2.5 ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-blue-50/60 border-blue-200'
              }`}
            >
              <CalendarDays className="w-8 h-8 mx-auto text-blue-500" />
              <div className="text-sm font-extrabold">
                {currentUser.isOwner
                  ? 'Jadwal Shift Belum Diinput'
                  : 'Jadwal Shift Belum Diinput Owner'}
              </div>
              <p className={`text-xs max-w-md mx-auto leading-relaxed ${mutedText}`}>
                {currentUser.isOwner
                  ? 'Klik tombol "Input Jadwal" di atas atau klik tombol "+ Input" langsung pada slot hari & shift di bawah ini.'
                  : 'Owner toko belum memasukkan susunan jadwal shift minggu ini. Silakan cek kembali setelah Owner menginput jadwal.'}
              </p>
              {currentUser.isOwner && (
                <button
                  type="button"
                  onClick={handleOpenQuickInput}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Mulai Input Jadwal</span>
                </button>
              )}
            </div>
          )}

          {/* Schedule Warnings */}
          {scheduleRuleWarnings.length > 0 && (
            <div
              className={`rounded-2xl border p-3.5 space-y-1 ${
                isDark
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              <div className="text-xs font-extrabold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                Catatan Bentrok Jadwal ({scheduleRuleWarnings.length})
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                {scheduleRuleWarnings.slice(0, 5).map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Day Cards Grid (Consistent 3-Column Shift Layout) */}
          <div className="space-y-3">
            {WEEK_DAYS_ORDER.map((dayKey) => {
              const isToday = selectedWeekTab === currentActiveWeek && dayKey === todayDayKey;
              const dayDateStr = getCalendarDateForViewedWeekDay(
                schedule,
                selectedWeekTab,
                dayKey,
                now
              );
              return (
                <div
                  key={`${selectedWeekTab}-${dayKey}`}
                  className={`rounded-2xl border overflow-hidden ${cardSurface} ${
                    isToday ? (isDark ? 'ring-1 ring-cyan-500/60' : 'ring-1 ring-blue-500/50') : ''
                  }`}
                >
                  <div
                    className={`px-4 py-2.5 border-b flex items-center justify-between ${
                      isToday
                        ? isDark
                          ? 'bg-cyan-500/10 border-slate-800'
                          : 'bg-blue-50 border-blue-100'
                        : isDark
                        ? 'bg-slate-900/60 border-slate-800'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold">{WEEK_DAY_LABELS[dayKey]}</span>
                      {isToday && (
                        <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-extrabold uppercase">
                          Hari Ini
                        </span>
                      )}
                    </div>
                    <span className={`text-[11px] font-medium ${mutedText}`}>
                      Minggu {selectedWeekTab} • {formatShortIndonesianDate(dayDateStr)}
                    </span>
                  </div>

                  <div className="p-3 grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {SHIFT_PERIODS_ORDER.map((shiftKey) => {
                      const rawSlot = weekSlotsMap.get(`${dayKey}-${shiftKey}`);
                      const nextOccDateStr = rawSlot
                        ? getNextShiftOccurrenceDate(
                            schedule,
                            rawSlot.week,
                            rawSlot.day,
                            rawSlot.shift,
                            now
                          )
                        : dayDateStr;
                      const effectiveSlot = rawSlot
                        ? applyTemporarySwapsToSlot(rawSlot, swapRequests, dayDateStr, {
                            now,
                            operationalHours: schedule.operationalHours,
                            allowUpcomingCycleInGrid: true,
                            nextOccurrenceDateStr: nextOccDateStr,
                          })
                        : undefined;
                      return (
                        <React.Fragment key={`${selectedWeekTab}-${dayKey}-${shiftKey}`}>
                          {renderSlotCell(shiftKey, effectiveSlot, rawSlot)}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: TUKAR JADWAL */}
      {activeTab === 'swaps' && (
        <div className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${cardSurface}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold">Daftar Pengajuan Tukar Jadwal</h3>
              <p className={`text-xs ${mutedText}`}>
                Ajukan tukar jadwal sementara di sini atau klik tombol tukar langsung pada jadwal yang tersedia. Konfirmasi persetujuan hanya muncul di akun rekan yang diajak tukar.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleOpenSwapFromTab}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Ajukan Tukar Jadwal</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('schedule')}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${subSurface}`}
              >
                Lihat Jadwal
              </button>
            </div>
          </div>

          {swapRequests.length === 0 ? (
            <div className={`rounded-xl border p-8 text-center space-y-2 ${subSurface}`}>
              <ArrowLeftRight className="w-8 h-8 mx-auto opacity-35 text-blue-500" />
              <div className="text-sm font-bold">Belum Ada Pengajuan Tukar Jadwal</div>
              <p className={`text-xs max-w-md mx-auto ${mutedText}`}>
                Saat ada pengajuan tukar shift, hanya pihak rekan yang diajak tukar yang menerima notifikasi dan pop-up konfirmasi.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {swapRequests.map((req) => {
                const canConfirmThis = canUserConfirmSwap(currentUser, req, employees);
                const isFromMe =
                  isSwapRequester(currentUser, req) ||
                  (!req.requestedByUserId &&
                    doesUserMatchStaffName(currentUser, req.fromStaffName, req.fromEmployeeId));
                const approver = getSwapApprover(req);
                const isApprovedActive = isSwapCurrentlyActive(
                  req,
                  now,
                  schedule.operationalHours
                );
                const isApprovedExpired =
                  req.status === 'approved' && isSwapExpired(req, now, schedule.operationalHours);
                const statusBadge =
                  req.status === 'pending'
                    ? {
                        label: `Menunggu Konfirmasi ${approver.staffName}`,
                        cls: isDark
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-amber-100 text-amber-800 border-amber-200',
                      }
                    : req.status === 'approved'
                    ? isApprovedExpired
                      ? {
                          label: 'Selesai (Kembali ke Asli)',
                          cls: isDark
                            ? 'bg-slate-800 text-slate-300 border-slate-700'
                            : 'bg-slate-100 text-slate-700 border-slate-300',
                        }
                      : {
                          label: 'Aktif Sementara',
                          cls: isDark
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-emerald-100 text-emerald-800 border-emerald-200',
                        }
                    : req.status === 'rejected'
                    ? {
                        label: 'Ditolak',
                        cls: isDark
                          ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                          : 'bg-rose-100 text-rose-800 border-rose-200',
                      }
                    : {
                        label: 'Dibatalkan',
                        cls: isDark
                          ? 'bg-slate-800 text-slate-400 border-slate-700'
                          : 'bg-slate-100 text-slate-600 border-slate-200',
                      };

                return (
                  <div key={req.id} className={`rounded-2xl border p-4 space-y-2.5 ${subSurface}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold border ${statusBadge.cls}`}
                        >
                          {req.status === 'pending' && <Clock className="w-3 h-3" />}
                          {req.status === 'approved' && <CheckCircle2 className="w-3 h-3" />}
                          {req.status === 'rejected' && <XCircle className="w-3 h-3" />}
                          {statusBadge.label}
                        </span>
                        {req.effectiveDate && (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              isDark
                                ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                                : 'bg-blue-50 border-blue-200 text-blue-700'
                            }`}
                          >
                            Sesi: {formatShortIndonesianDate(req.effectiveDate)}
                            {req.swapType === 'swap_slot' &&
                            req.toEffectiveDate &&
                            req.toEffectiveDate !== req.effectiveDate
                              ? ` ⇄ ${formatShortIndonesianDate(req.toEffectiveDate)}`
                              : ''}
                          </span>
                        )}
                      </div>
                      <span className={`text-[11px] ${mutedText}`}>
                        {new Date(req.createdAt).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div className="text-xs sm:text-sm font-bold leading-snug">
                      {req.fromStaffName} (M{req.fromWeek} {WEEK_DAY_LABELS[req.fromDay]} {req.fromShift})
                      {' ⇄ '}
                      {req.toStaffName}
                      {req.swapType === 'swap_slot' && req.toWeek && req.toDay && req.toShift
                        ? ` (M${req.toWeek} ${WEEK_DAY_LABELS[req.toDay]} ${req.toShift})`
                        : ' (Pengganti)'}
                    </div>

                    <div className={`text-[11px] ${mutedText}`}>
                      Pengaju: <strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>{req.requestedByName || req.fromStaffName}</strong>
                      {' • '}
                      Pihak Diajak Tukar: <strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>{approver.staffName}</strong>
                    </div>

                    {req.reason && (
                      <div className={`text-xs ${mutedText}`}>Alasan: {req.reason}</div>
                    )}

                    {req.status === 'pending' && (canConfirmThis || isFromMe || currentUser.isOwner) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {canConfirmThis && (
                          <button
                            type="button"
                            onClick={() => setConfirmSwapModalTarget(req)}
                            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition cursor-pointer"
                          >
                            Konfirmasi Tukar Jadwal
                          </button>
                        )}
                        {(isFromMe || currentUser.isOwner) && (
                          <button
                            type="button"
                            onClick={() => handleCancelSwap(req.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              isDark
                                ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                                : 'border-slate-300 text-slate-700 hover:bg-white'
                            }`}
                          >
                            Batalkan
                          </button>
                        )}
                      </div>
                    )}

                    {isApprovedActive && (currentUser.isOwner || isFromMe) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleCancelSwap(req.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            isDark
                              ? 'border-rose-700/60 text-rose-300 hover:bg-rose-950/40'
                              : 'border-rose-200 text-rose-700 hover:bg-rose-50'
                          }`}
                        >
                          Batalkan Tukar Sementara
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL: AJUKAN TUKAR JADWAL */}
      {swapSource && (
        <div
          className="fixed inset-0 z-[99990] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div
            className={`w-full max-w-lg rounded-3xl border shadow-2xl overflow-hidden ${
              isDark ? 'bg-[#0F172A] border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-blue-600 to-cyan-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ArrowLeftRight className="w-5 h-5" />
                <div>
                  <h3 className="text-base font-extrabold">Ajukan Tukar Jadwal</h3>
                  <p className="text-[11px] text-blue-100">
                    Pop-up konfirmasi dikirim ke rekan yang ditukar
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSwapSource(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitSwapRequest} className="p-5 space-y-4">
              <div
                className={`rounded-2xl px-3.5 py-2.5 border text-xs flex items-start gap-2 ${
                  isDark
                    ? 'bg-cyan-500/10 border-cyan-500/35 text-cyan-200'
                    : 'bg-blue-50 border-blue-200 text-blue-800'
                }`}
              >
                <Info className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold block text-[11px]">Berlaku Saat Diminta Saja</span>
                  <span className="text-[11px] opacity-90">
                    Jadwal berubah setelah disetujui dan otomatis kembali ke susunan asli setelah sesi selesai. Jika ingin tukar lagi, tinggal ajukan kembali.
                  </span>
                </div>
              </div>

              {isColleagueOfferFlow ? (
                <>
                  <div className={`rounded-2xl p-3.5 border ${subSurface}`}>
                    <div className={`text-[10px] font-bold uppercase ${mutedText}`}>
                      Jadwal Rekan yang Dipilih
                    </div>
                    <div className="text-sm font-extrabold mt-1">
                      {swapSource.staffName} — {formatShortIndonesianDate(swapSource.slotDateStr, true)} •{' '}
                      {swapSource.slot.shift.toUpperCase()} ({swapSource.roleLabel})
                    </div>
                    <div className={`text-[11px] mt-1 ${mutedText}`}>
                      Pengaju: <strong className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>{currentUser.name || currentUser.username}</strong> • Konfirmasi dikirim ke akun <strong>{swapSource.staffName}</strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSwapType('swap_slot')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        swapType === 'swap_slot'
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : subSurface
                      }`}
                    >
                      Tukar dengan Shift Saya
                    </button>
                    <button
                      type="button"
                      onClick={() => setSwapType('takeover_slot')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        swapType === 'takeover_slot'
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : subSurface
                      }`}
                    >
                      Saya Gantikan Shift Ini
                    </button>
                  </div>

                  {swapType === 'swap_slot' ? (
                    <div>
                      <label className="block text-xs font-bold mb-1.5">
                        Pilih Shift Anda yang Tanggal Berapa
                      </label>
                      {myOwnSlotOptions.length === 0 ? (
                        <div className={`text-xs p-3 rounded-xl border ${subSurface} ${mutedText}`}>
                          Anda belum memiliki jadwal shift sendiri untuk ditukar silang. Gunakan opsi <strong>Saya Gantikan Shift Ini</strong>.
                        </div>
                      ) : (
                        <select
                          value={mySwapSlotKey}
                          onChange={(e) => setMySwapSlotKey(e.target.value)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none ${
                            isDark
                              ? 'bg-slate-900 border-slate-700 text-white'
                              : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        >
                          {myOwnSlotOptions.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ) : (
                    <div className={`rounded-xl p-3 border text-xs ${subSurface}`}>
                      Anda mengajukan diri untuk menggantikan shift <strong>{swapSource.staffName}</strong> pada{' '}
                      <strong>{formatShortIndonesianDate(swapSource.slotDateStr, true)}</strong>. Notifikasi persetujuan akan masuk ke akun <strong>{swapSource.staffName}</strong>.
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className={`rounded-2xl p-3.5 border ${subSurface}`}>
                    <div className={`text-[10px] font-bold uppercase ${mutedText}`}>
                      {currentUser.isOwner ? 'Shift yang Akan Diatur' : 'Shift Anda yang Akan Ditukar'}
                    </div>
                    <div className="text-sm font-extrabold mt-1">
                      {swapSource.staffName} — {formatShortIndonesianDate(swapSource.slotDateStr, true)} •{' '}
                      {swapSource.slot.shift.toUpperCase()}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSwapType('swap_slot')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        swapType === 'swap_slot'
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : subSurface
                      }`}
                    >
                      Tukar Silang Shift
                    </button>
                    <button
                      type="button"
                      onClick={() => setSwapType('takeover_slot')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        swapType === 'takeover_slot'
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : subSurface
                      }`}
                    >
                      Minta Pengganti
                    </button>
                  </div>

                  {swapType === 'swap_slot' ? (
                    <div>
                      <label className="block text-xs font-bold mb-1.5">
                        Pilih Jadwal Rekan yang Diajak Tukar
                      </label>
                      {swapTargetSlotOptions.length === 0 ? (
                        <div className={`text-xs p-3 rounded-xl border ${subSurface} ${mutedText}`}>
                          Belum ada jadwal petugas lain untuk ditukar silang.
                        </div>
                      ) : (
                        <select
                          value={targetSlotKey}
                          onChange={(e) => setTargetSlotKey(e.target.value)}
                          className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none ${
                            isDark
                              ? 'bg-slate-900 border-slate-700 text-white'
                              : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        >
                          {swapTargetSlotOptions.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold mb-1.5">
                        Pilih Pegawai Pengganti (Terdaftar)
                      </label>
                      <select
                        value={targetTakeoverEmployeeId}
                        onChange={(e) => setTargetTakeoverEmployeeId(e.target.value)}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none ${
                          isDark
                            ? 'bg-slate-900 border-slate-700 text-white'
                            : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      >
                        {registeredStaff
                          .filter(
                            (c) =>
                              (swapSource.employeeId ? c.employeeId !== swapSource.employeeId : true) &&
                              normalizeStaffToken(c.name) !== normalizeStaffToken(swapSource.staffName)
                          )
                          .map((c) => (
                            <option key={c.employeeId} value={c.employeeId}>
                              {c.name}
                              {c.isOwner
                                ? ' (Owner)'
                                : c.isHost && c.isAdmin
                                ? ' (Host • Admin)'
                                : c.isHost
                                ? ' (Host)'
                                : c.isAdmin
                                ? ' (Admin)'
                                : ''}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block text-xs font-bold mb-1.5">Alasan (Opsional)</label>
                <input
                  type="text"
                  value={swapReason}
                  onChange={(e) => setSwapReason(e.target.value)}
                  placeholder="Contoh: Ada keperluan keluarga, izin tukar shift"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none ${
                    isDark
                      ? 'bg-slate-900 border-slate-700 text-white placeholder-slate-500'
                      : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSwapSource(null)}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${subSurface}`}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-md transition cursor-pointer"
                >
                  Kirim Pengajuan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OWNER-ONLY MODAL: SETTING ALARM & SUARA CUSTOM */}
      {showSettingsModal && currentUser.isOwner && (
        <div
          className="fixed inset-0 z-[99990] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div
            className={`w-full max-w-xl rounded-3xl border shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col ${
              isDark ? 'bg-[#0F172A] border-amber-500/40 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-amber-500 to-orange-600 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <AlarmClock className="w-5 h-5" />
                <div>
                  <h3 className="text-base font-extrabold">Setting Alarm &amp; Jadwal (Owner)</h3>
                  <p className="text-[11px] text-amber-100">
                    Atur waktu alarm dan suara alarm custom
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  SoundFx.stopLiveAlarmSound();
                  setShowSettingsModal(false);
                }}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOwnerSettings} className="p-5 space-y-4 overflow-y-auto">
              {/* Auto-Active Locked Alarm Notice */}
              <div
                className={`flex items-start justify-between gap-3 rounded-2xl p-3.5 border ${
                  isDark
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs sm:text-sm font-extrabold">
                      Alarm &amp; Notifikasi Layar HP Otomatis Aktif
                    </div>
                    <div className="text-[11px] opacity-85 mt-0.5">
                      Pengingat &amp; notifikasi layar HP otomatis aktif untuk semua karyawan dan hanya berbunyi di HP petugas (Host/Admin) yang akan memulai shift.
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold uppercase shrink-0">
                  Selalu Aktif
                </span>
              </div>

              {/* Lead Time */}
              <div className={`rounded-2xl p-3.5 border space-y-2.5 ${subSurface}`}>
                <div className="text-xs font-extrabold">Waktu Pengingat (Menit Sebelum Live)</div>
                <div className="grid grid-cols-4 gap-2">
                  {[5, 10, 15, 30].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDraftAlarm((p) => ({ ...p, minutesBeforeLive: m }))}
                      className={`py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        draftAlarm.minutesBeforeLive === m
                          ? 'bg-amber-500 border-amber-500 text-slate-950'
                          : isDark
                          ? 'bg-slate-800 border-slate-700 text-slate-300'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      {m} Menit
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs ${mutedText}`}>Custom menit:</span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={draftAlarm.minutesBeforeLive}
                    onChange={(e) =>
                      setDraftAlarm((p) => ({
                        ...p,
                        minutesBeforeLive: Math.max(1, Math.min(180, Number(e.target.value) || 1)),
                      }))
                    }
                    className={`w-24 px-3 py-1.5 rounded-xl border text-xs font-bold outline-none ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              {/* Shifts */}
              <div className={`rounded-2xl p-3.5 border space-y-2 ${subSurface}`}>
                <div className="text-xs font-extrabold">Shift yang Dipasangi Alarm</div>
                <div className="grid grid-cols-3 gap-2">
                  {SHIFT_PERIODS_ORDER.map((sk) => {
                    const active = draftAlarm.alarmShifts.includes(sk);
                    const lbl = sk === 'pagi' ? 'Pagi' : sk === 'siang' ? 'Siang' : 'Malam';
                    return (
                      <button
                        key={sk}
                        type="button"
                        onClick={() => toggleDraftAlarmShift(sk)}
                        className={`py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : isDark
                            ? 'bg-slate-900 border-slate-700 text-slate-400'
                            : 'bg-white border-slate-300 text-slate-500'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* OWNER CUSTOM ALARM SOUND SECTION */}
              <div className={`rounded-2xl p-3.5 border space-y-3 ${subSurface}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Music className="w-4 h-4 text-amber-500" />
                    <span className="text-xs font-extrabold">Suara Alarm Live</span>
                  </div>
                  <button
                    type="button"
                    onClick={handlePreviewDraftSound}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-500 border border-amber-500/30 text-[11px] font-bold cursor-pointer hover:bg-amber-500/30"
                  >
                    <Play className="w-3 h-3" />
                    Putar Suara
                  </button>
                </div>

                {/* Mode selector */}
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'default', label: 'Sirine Robot' },
                      { key: 'bell', label: 'Bel Toko' },
                      { key: 'custom', label: 'Suara Custom' },
                    ] as { key: AlarmSoundMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => {
                        if (m.key === 'custom' && !customAudio) {
                          onNotify('Upload file audio atau rekam suara di bawah terlebih dahulu.', 'info');
                          return;
                        }
                        setDraftAlarm((p) => ({ ...p, alarmSoundMode: m.key }));
                      }}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                        (draftAlarm.alarmSoundMode || 'default') === m.key
                          ? 'bg-amber-500 border-amber-500 text-slate-950'
                          : isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-300'
                          : 'bg-white border-slate-300 text-slate-700'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {/* Upload or Record Custom Audio */}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={audioUploadInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={handleUploadCustomAudio}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isProcessingAudio || isRecordingVoice}
                    onClick={() => audioUploadInputRef.current?.click()}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      isDark
                        ? 'bg-slate-800 border-slate-700 text-cyan-300 hover:bg-slate-700'
                        : 'bg-white border-blue-200 text-blue-700 hover:bg-blue-50'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isProcessingAudio ? 'Memproses...' : 'Upload Audio (MP3/WAV)'}</span>
                  </button>

                  {!isRecordingVoice ? (
                    <button
                      type="button"
                      disabled={isProcessingAudio}
                      onClick={startVoiceRecording}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        isDark
                          ? 'bg-slate-800 border-slate-700 text-rose-300 hover:bg-slate-700'
                          : 'bg-white border-rose-200 text-rose-700 hover:bg-rose-50'
                      }`}
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>Rekam Suara</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopVoiceRecording}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white animate-pulse cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Stop Rekam ({recordSeconds}s / 12s)</span>
                    </button>
                  )}
                </div>

                {customAudio && (
                  <div
                    className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-2 text-xs ${
                      isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-bold">{customAudio.audioName}</span>
                      {customAudio.durationSec ? (
                        <span className={`ml-1.5 text-[11px] ${mutedText}`}>
                          ({customAudio.durationSec}s)
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={handleDeleteCustomAudio}
                      className="text-rose-500 hover:text-rose-400 p-1 rounded-lg cursor-pointer shrink-0"
                      title="Hapus audio custom"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftAlarm.soundEnabled}
                      onChange={(e) => setDraftAlarm((p) => ({ ...p, soundEnabled: e.target.checked }))}
                      className="w-4 h-4 accent-amber-500"
                    />
                    <Volume2 className="w-3.5 h-3.5 text-amber-500" />
                    <span>Bunyi Alarm Aktif</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftAlarm.voiceAnnouncementEnabled}
                      onChange={(e) =>
                        setDraftAlarm((p) => ({ ...p, voiceAnnouncementEnabled: e.target.checked }))
                      }
                      className="w-4 h-4 accent-amber-500"
                    />
                    <span>Pengumuman Suara AI</span>
                  </label>
                </div>
              </div>

              {/* Jam Operasional */}
              <div className={`rounded-2xl p-3.5 border space-y-2.5 ${subSurface}`}>
                <div className="text-xs font-extrabold">Jam Operasional Shift</div>
                <div className="space-y-2">
                  {SHIFT_PERIODS_ORDER.map((sk) => (
                    <div key={sk} className="grid grid-cols-12 items-center gap-2">
                      <span className="col-span-3 text-xs font-bold capitalize">{sk}</span>
                      <input
                        type="time"
                        value={draftHours[sk].start}
                        onChange={(e) =>
                          setDraftHours((p) => ({
                            ...p,
                            [sk]: { ...p[sk], start: e.target.value },
                          }))
                        }
                        className={`col-span-4 px-2 py-1.5 rounded-lg border text-xs font-mono ${
                          isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300'
                        }`}
                      />
                      <span className="col-span-1 text-center text-xs">–</span>
                      <input
                        type="time"
                        value={draftHours[sk].end}
                        onChange={(e) =>
                          setDraftHours((p) => ({
                            ...p,
                            [sk]: { ...p[sk], end: e.target.value },
                          }))
                        }
                        className={`col-span-4 px-2 py-1.5 rounded-lg border text-xs font-mono ${
                          isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Rotasi Minggu */}
              <div className={`rounded-2xl p-3.5 border space-y-2.5 ${subSurface}`}>
                <div className="text-xs font-extrabold">Mode Rotasi Minggu 1 &amp; 2</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftWeekMode('auto')}
                    className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      draftWeekMode === 'auto'
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : isDark
                        ? 'bg-slate-900 border-slate-700 text-slate-300'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    Otomatis (Mingguan)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftWeekMode('manual')}
                    className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      draftWeekMode === 'manual'
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : isDark
                        ? 'bg-slate-900 border-slate-700 text-slate-300'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    Manual Owner
                  </button>
                </div>
                {draftWeekMode === 'manual' && (
                  <div className="grid grid-cols-2 gap-2">
                    {([1, 2] as ShiftWeekNumber[]).map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setDraftSelectedWeek(w)}
                        className={`py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                          draftSelectedWeek === w
                            ? 'bg-cyan-600 border-cyan-600 text-white'
                            : isDark
                            ? 'bg-slate-900 border-slate-700 text-slate-300'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        Minggu {w}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-col gap-2 pt-1">
                {onTestAlarm && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettingsModal(false);
                      onTestAlarm();
                    }}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 cursor-pointer ${
                      isDark
                        ? 'bg-slate-800 border-slate-700 text-amber-300 hover:bg-slate-700'
                        : 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
                    }`}
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Tes Pop-up Alarm</span>
                  </button>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      SoundFx.stopLiveAlarmSound();
                      setShowSettingsModal(false);
                    }}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${subSurface}`}
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 text-white text-xs font-bold shadow-md cursor-pointer"
                  >
                    Simpan Setting
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OWNER-ONLY MODAL: INPUT / EDIT SLOT JADWAL */}
      {editingSlot && currentUser.isOwner && (
        <div
          className="fixed inset-0 z-[99990] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div
            className={`w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden ${
              isDark ? 'bg-[#0F172A] border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-blue-600 to-indigo-600 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold">Input / Edit Jadwal Shift</h3>
                <p className="text-[11px] text-blue-100">
                  Minggu {editingSlot.week} • {WEEK_DAY_LABELS[editingSlot.day]} ({editingSlot.shift.toUpperCase()})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSlotEdit} className="p-5 space-y-4">
              {/* Quick slot selector so Owner can input any slot from one modal */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold mb-1">Minggu</label>
                  <select
                    value={inputPickWeek}
                    onChange={(e) =>
                      handleChangePickerSlot(
                        Number(e.target.value) as ShiftWeekNumber,
                        inputPickDay,
                        inputPickShift
                      )
                    }
                    className={`w-full px-2.5 py-2 rounded-xl border text-xs ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300'
                    }`}
                  >
                    <option value={1}>Minggu 1</option>
                    <option value={2}>Minggu 2</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1">Hari</label>
                  <select
                    value={inputPickDay}
                    onChange={(e) =>
                      handleChangePickerSlot(
                        inputPickWeek,
                        e.target.value as WeekDayKey,
                        inputPickShift
                      )
                    }
                    className={`w-full px-2.5 py-2 rounded-xl border text-xs ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300'
                    }`}
                  >
                    {WEEK_DAYS_ORDER.map((d) => (
                      <option key={d} value={d}>
                        {WEEK_DAY_LABELS[d]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold mb-1">Shift</label>
                  <select
                    value={inputPickShift}
                    onChange={(e) =>
                      handleChangePickerSlot(
                        inputPickWeek,
                        inputPickDay,
                        e.target.value as ShiftPeriodKey
                      )
                    }
                    className={`w-full px-2.5 py-2 rounded-xl border text-xs ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300'
                    }`}
                  >
                    <option value="pagi">Pagi</option>
                    <option value="siang">Siang</option>
                    <option value="malam">Malam</option>
                  </select>
                </div>
              </div>

              <label className={`flex items-center justify-between rounded-xl p-3 border cursor-pointer ${subSurface}`}>
                <span className="text-xs font-bold">Tandai Shift Ini Libur</span>
                <input
                  type="checkbox"
                  checked={editIsLibur}
                  onChange={(e) => setEditIsLibur(e.target.checked)}
                  className="w-4 h-4 accent-blue-600"
                />
              </label>

              {!editIsLibur && (
                <>
                  {registeredStaff.length === 0 && (
                    <div
                      className={`rounded-xl p-3 border text-xs flex items-start gap-2 ${
                        isDark
                          ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <span>
                        Belum ada pegawai/host terdaftar. Tambahkan akun di <strong>Manajemen Pegawai &amp; Role</strong> agar alarm hanya masuk ke HP petugas terkait.
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold mb-1">
                      Petugas Utama / Host (Terdaftar)
                    </label>
                    <select
                      value={editPrimaryEmployeeId}
                      onChange={(e) => setEditPrimaryEmployeeId(e.target.value)}
                      required
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none ${
                        isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    >
                      <option value="">-- Pilih Host / Pegawai Terdaftar --</option>
                      {hostStaffChoices.map((c) => (
                        <option key={c.employeeId} value={c.employeeId}>
                          {c.name}
                          {c.isOwner
                            ? ' (Owner)'
                            : c.isHost && c.isAdmin
                            ? ' (Host • Admin)'
                            : c.isHost
                            ? ' (Host)'
                            : c.isAdmin
                            ? ' (Admin)'
                            : ''}
                        </option>
                      ))}
                    </select>
                    <p className={`text-[10px] mt-1 ${mutedText}`}>
                      Alarm pengingat otomatis hanya muncul di HP akun Host yang dipilih.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1">Peran / Label Tugas</label>
                    <input
                      type="text"
                      value={editPrimaryRole}
                      onChange={(e) => setEditPrimaryRole(e.target.value)}
                      placeholder="Contoh: Host, Shift Pagi"
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none ${
                        isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1">
                      Admin Pendamping (Terdaftar, Opsional)
                    </label>
                    <select
                      value={editAdminEmployeeId}
                      onChange={(e) => setEditAdminEmployeeId(e.target.value)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none ${
                        isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    >
                      <option value="">-- Tanpa Admin --</option>
                      {adminStaffChoices
                        .filter((c) => {
                          if (c.employeeId !== editPrimaryEmployeeId) return true;
                          return isScheduleConflictExemptStaff({
                            staffName: c.name,
                            employeeId: c.employeeId,
                            employees,
                            ownerUser: currentUser.isOwner ? currentUser : null,
                          });
                        })
                        .map((c) => (
                          <option key={c.employeeId} value={c.employeeId}>
                            {c.name}
                            {c.isOwner
                              ? ' (Owner)'
                              : c.isAdmin && c.isHost
                              ? ' (Admin • Host)'
                              : c.isAdmin
                              ? ' (Admin)'
                              : c.isHost
                              ? ' (Host)'
                              : ''}
                          </option>
                        ))}
                    </select>
                  </div>
                </>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingSlot(null)}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${subSurface}`}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                >
                  Simpan Jadwal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* OWNER-ONLY CLEAR ALL SCHEDULES CONFIRMATION MODAL */}
      {showClearConfirm && currentUser.isOwner && (
        <div
          className="fixed inset-0 z-[99992] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div
            className={`w-full max-w-sm rounded-3xl border p-5 space-y-4 shadow-2xl ${
              isDark ? 'bg-[#0F172A] border-rose-500/40 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold">Kosongkan Semua Jadwal?</h3>
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  Seluruh jadwal Minggu 1 &amp; 2 akan dikosongkan agar Anda bisa input ulang.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${subSurface}`}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleClearAllSchedules}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Ya, Kosongkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION POPUP WHEN REVIEWING FROM LIST */}
      <ShiftSwapConfirmationModal
        isOpen={Boolean(confirmSwapModalTarget)}
        swapRequest={confirmSwapModalTarget}
        currentUser={currentUser}
        variant={isDark ? 'dark' : 'light'}
        onApprove={handleApproveSwap}
        onReject={handleRejectSwap}
        onCancelRequest={handleCancelSwap}
        onClose={() => setConfirmSwapModalTarget(null)}
      />
    </div>
  );
};
