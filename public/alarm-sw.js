/* Seller Profit Background Alarm & Notification Service Worker Module */
const ALARM_DB_NAME = 'seller-profit-sw-alarm';
const ALARM_STORE_NAME = 'state';
const ALARM_STATE_KEY = 'active_config';
const ALARM_FIRED_KEY = 'fired_keys';

function openAlarmDb() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(ALARM_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(ALARM_STORE_NAME)) {
          db.createObjectStore(ALARM_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function readDbValue(key) {
  try {
    const db = await openAlarmDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(ALARM_STORE_NAME, 'readonly');
      const store = tx.objectStore(ALARM_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeDbValue(key, val) {
  try {
    const db = await openAlarmDb();
    await new Promise((resolve) => {
      const tx = db.transaction(ALARM_STORE_NAME, 'readwrite');
      const store = tx.objectStore(ALARM_STORE_NAME);
      store.put(val, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch {}
}

function getMondayStr(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dt = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dt}`;
}

function getDayKey(date) {
  switch (date.getDay()) {
    case 1: return 'senin';
    case 2: return 'selasa';
    case 3: return 'rabu';
    case 4: return 'kamis';
    case 5: return 'jumat';
    case 6: return 'sabtu';
    default: return 'minggu';
  }
}

const DAY_LABELS = {
  senin: 'Senin',
  selasa: 'Selasa',
  rabu: 'Rabu',
  kamis: 'Kamis',
  jumat: 'Jumat',
  sabtu: 'Sabtu',
  minggu: 'Minggu',
};

const SHIFT_LABELS = {
  pagi: 'Shift Pagi',
  siang: 'Shift Siang',
  malam: 'Shift Malam',
};

const DEFAULT_HOURS = {
  pagi: { start: '06:00', end: '12:00', label: 'Pagi' },
  siang: { start: '12:00', end: '18:00', label: 'Siang' },
  malam: { start: '18:00', end: '00:00', label: 'Malam' },
};

function parseMinutes(hhmm, isEnd) {
  const parts = String(hhmm || '').split(':').map((n) => parseInt(n, 10));
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
    return isEnd ? 1440 : 0;
  }
  const total = parts[0] * 60 + parts[1];
  if (isEnd && total === 0) return 1440;
  return total;
}

function resolveWeekForDate(schedule, date) {
  if (schedule.activeWeekMode === 'manual') {
    return schedule.selectedWeek === 2 ? 2 : 1;
  }
  const startStr = schedule.cycleStartDate || getMondayStr(date);
  const [sy, sm, sd] = String(startStr).split('-').map(Number);
  if (!sy || !sm || !sd) return 1;
  const startMon = new Date(sy, sm - 1, sd);
  const curStr = getMondayStr(date);
  const [cy, cm, cd] = curStr.split('-').map(Number);
  const curMon = new Date(cy, cm - 1, cd);
  const diffDays = Math.round((curMon.getTime() - startMon.getTime()) / 86400000);
  const diffWeeks = Math.floor(diffDays / 7);
  return Math.abs(diffWeeks) % 2 === 1 ? 2 : 1;
}

function getLocalDateStr(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeSwToken(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function doesSwUserMatchStaff(user, staffName, employeeId) {
  if (!user) return false;
  if (
    employeeId &&
    (employeeId === user.id || (user.employeeProfileId && employeeId === user.employeeProfileId))
  ) {
    return true;
  }
  const target = normalizeSwToken(staffName);
  if (!target) return false;
  const candidates = [user.name, user.username, user.isOwner ? 'owner' : '']
    .map(normalizeSwToken)
    .filter(Boolean);
  return candidates.some((c) => c === target);
}

function isSwUserAssignedToSlot(user, slot) {
  if (!user || !slot || slot.isLibur) return false;
  const primaryOk =
    Boolean((slot.primaryStaffName && slot.primaryStaffName.trim()) || slot.primaryEmployeeId) &&
    doesSwUserMatchStaff(user, slot.primaryStaffName, slot.primaryEmployeeId);
  const adminOk =
    Boolean((slot.adminStaffName && slot.adminStaffName.trim()) || slot.adminEmployeeId) &&
    doesSwUserMatchStaff(user, slot.adminStaffName, slot.adminEmployeeId);
  return primaryOk || adminOk;
}

function getSwSlotSessionEndMs(dateStr, shift, operationalHours) {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length < 3 || !parts[0] || !parts[1] || !parts[2]) return 0;
  const hrs = (operationalHours && operationalHours[shift]) || DEFAULT_HOURS[shift] || DEFAULT_HOURS.siang;
  const startMin = parseMinutes(hrs.start, false);
  let endMin = parseMinutes(hrs.end, true);
  if (endMin <= startMin && endMin < 1440) endMin += 1440;
  return new Date(parts[0], parts[1] - 1, parts[2], 0, endMin, 0, 0).getTime();
}

function isSwSwapPartEnded(swap, part, nowMs, operationalHours) {
  const eff = part === 'from' ? swap.effectiveDate : (swap.toEffectiveDate || swap.effectiveDate);
  const sh = part === 'from' ? swap.fromShift : (swap.toShift || swap.fromShift);
  if (!eff) return false;
  const endMs = getSwSlotSessionEndMs(eff, sh, operationalHours);
  return endMs > 0 && nowMs >= endMs;
}

function applySwTempSwapsToSlot(baseSlot, approvedSwaps, targetDateStr, now, operationalHours) {
  if (!Array.isArray(approvedSwaps) || approvedSwaps.length === 0) return baseSlot;
  let working = Object.assign({}, baseSlot);
  const nowMs = (now || new Date()).getTime();
  const sorted = approvedSwaps
    .filter((r) => r && r.status === 'approved' && (r.effectiveDate || r.toEffectiveDate))
    .slice()
    .sort((a, b) => (Date.parse(a.respondedAt || a.createdAt || '') || 0) - (Date.parse(b.respondedAt || b.createdAt || '') || 0));

  for (const swap of sorted) {
    const matchesFrom =
      swap.effectiveDate === targetDateStr &&
      swap.fromWeek === baseSlot.week &&
      swap.fromDay === baseSlot.day &&
      swap.fromShift === baseSlot.shift &&
      !isSwSwapPartEnded(swap, 'from', nowMs, operationalHours);

    const matchesTo =
      swap.swapType === 'swap_slot' &&
      swap.toEffectiveDate === targetDateStr &&
      swap.toWeek === baseSlot.week &&
      swap.toDay === baseSlot.day &&
      swap.toShift === baseSlot.shift &&
      !isSwSwapPartEnded(swap, 'to', nowMs, operationalHours);

    if (!matchesFrom && !matchesTo) continue;

    if (matchesFrom) {
      if (swap.fromPosition === 'admin') {
        working.adminStaffName = swap.toStaffName;
        working.adminEmployeeId = swap.toEmployeeId;
      } else {
        working.isLibur = false;
        working.primaryStaffName = swap.toStaffName;
        working.primaryEmployeeId = swap.toEmployeeId;
      }
    } else if (matchesTo) {
      const targetPos = swap.toPosition || 'primary';
      if (targetPos === 'admin') {
        working.adminStaffName = swap.fromStaffName;
        working.adminEmployeeId = swap.fromEmployeeId;
      } else {
        working.isLibur = false;
        working.primaryStaffName = swap.fromStaffName;
        working.primaryEmployeeId = swap.fromEmployeeId;
      }
    }
  }
  return working;
}

function computeTriggeredAlarm(schedule, now, user, approvedSwaps) {
  if (!schedule || !user) return null;
  const lead = Math.max(1, Math.min(180, Number(schedule.alarmSettings && schedule.alarmSettings.minutesBeforeLive) || 15));
  const activeShifts =
    schedule.alarmSettings && Array.isArray(schedule.alarmSettings.alarmShifts) && schedule.alarmSettings.alarmShifts.length > 0
      ? schedule.alarmSettings.alarmShifts
      : ['pagi', 'siang', 'malam'];

  const week = resolveWeekForDate(schedule, now);
  const dayKey = getDayKey(now);
  const dateStr = getLocalDateStr(now);
  const nowMinutesFloat = (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 60;

  const todaySlots = (schedule.slots || [])
    .filter((s) => s && s.week === week && s.day === dayKey)
    .map((s) => applySwTempSwapsToSlot(s, approvedSwaps, dateStr, now, schedule.operationalHours))
    .filter((s) => !s.isLibur && s.primaryStaffName && s.primaryStaffName.trim());

  for (const shift of ['pagi', 'siang', 'malam']) {
    if (!activeShifts.includes(shift)) continue;
    const slot = todaySlots.find((s) => s.shift === shift);
    if (!slot) continue;
    if (!isSwUserAssignedToSlot(user, slot)) continue;

    const hrs = (schedule.operationalHours && schedule.operationalHours[shift]) || DEFAULT_HOURS[shift];
    const startMin = parseMinutes(hrs.start, false);
    if (nowMinutesFloat >= startMin - lead && nowMinutesFloat <= startMin + 5) {
      const minsLeft = Math.max(0, Math.ceil(startMin - nowMinutesFloat));
      return {
        alarmKey: `${dateStr}_w${week}_${shift}`,
        week,
        day: dayKey,
        shift,
        slot,
        startTime: hrs.start,
        endTime: hrs.end,
        minutesUntilStart: minsLeft,
      };
    }
  }
  return null;
}

async function scheduleUpcomingTimestampTriggers(state) {
  try {
    // Always clear previously scheduled triggers first so un-assigned or logged-out users don't keep stale alarms
    const existing = await self.registration.getNotifications({ includeTriggered: true });
    for (const n of existing) {
      if (n.tag && String(n.tag).startsWith('scheduled-live-')) {
        n.close();
      }
    }

    if (!self.Notification || !('showTrigger' in self.Notification.prototype)) return;
    if (typeof self.TimestampTrigger !== 'function') return;
    const schedule = state && state.schedule;
    const user = state && state.user;
    const approvedSwaps = (state && state.approvedSwaps) || [];
    if (!schedule || !user) return;

    const lead = Math.max(1, Math.min(180, Number(schedule.alarmSettings && schedule.alarmSettings.minutesBeforeLive) || 15));
    const activeShifts =
      schedule.alarmSettings && Array.isArray(schedule.alarmSettings.alarmShifts) && schedule.alarmSettings.alarmShifts.length > 0
        ? schedule.alarmSettings.alarmShifts
        : ['pagi', 'siang', 'malam'];

    const now = new Date();
    const nowMs = now.getTime();

    // Schedule next 48 hours of alarms natively ONLY for shifts assigned to this logged-in user
    for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
      const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
      const week = resolveWeekForDate(schedule, targetDate);
      const dayKey = getDayKey(targetDate);
      const dateStr = getLocalDateStr(targetDate);

      const slots = (schedule.slots || [])
        .filter((s) => s && s.week === week && s.day === dayKey)
        .map((s) => applySwTempSwapsToSlot(s, approvedSwaps, dateStr, now, schedule.operationalHours))
        .filter((s) => !s.isLibur && s.primaryStaffName && s.primaryStaffName.trim());

      for (const shift of ['pagi', 'siang', 'malam']) {
        if (!activeShifts.includes(shift)) continue;
        const slot = slots.find((s) => s.shift === shift);
        if (!slot || !isSwUserAssignedToSlot(user, slot)) continue;

        const hrs = (schedule.operationalHours && schedule.operationalHours[shift]) || DEFAULT_HOURS[shift];
        const startMin = parseMinutes(hrs.start, false);
        const triggerMin = startMin - lead;
        const triggerMs =
          new Date(
            targetDate.getFullYear(),
            targetDate.getMonth(),
            targetDate.getDate(),
            Math.floor(triggerMin / 60),
            triggerMin % 60,
            0,
            0
          ).getTime();

        if (triggerMs > nowMs + 5000) {
          const staffSummary = slot.adminStaffName
            ? `${slot.primaryStaffName} + ${slot.adminStaffName}`
            : slot.primaryStaffName;
          const title = `Alarm Live ${SHIFT_LABELS[shift]} (${hrs.start.replace(':', '.')})`;
          const body = `${lead} menit lagi Live • ${DAY_LABELS[dayKey]} • Petugas: ${staffSummary}`;
          await self.registration.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            vibrate: [350, 150, 350, 150, 500],
            requireInteraction: true,
            renotify: true,
            tag: `scheduled-live-${dateStr}_w${week}_${shift}`,
            showTrigger: new self.TimestampTrigger(triggerMs),
            data: {
              url: '/?open_jadwal=1',
              alarmKey: `${dateStr}_w${week}_${shift}`,
            },
          });
        }
      }
    }
  } catch {
    // TimestampTrigger optional depending on browser
  }
}

async function checkAndNotifyActiveAlarm(state) {
  try {
    if (!state || !state.schedule || !state.user) return;
    if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') return;

    const triggered = computeTriggeredAlarm(
      state.schedule,
      new Date(),
      state.user,
      state.approvedSwaps || []
    );
    if (!triggered) return;

    const firedMap = (await readDbValue(ALARM_FIRED_KEY)) || {};
    const scopedKey = `${state.user.id || 'u'}:${triggered.alarmKey}`;
    if (firedMap[scopedKey]) return;

    firedMap[scopedKey] = Date.now();
    // Prune keys older than 7 days
    const cutoff = Date.now() - 7 * 86400000;
    Object.keys(firedMap).forEach((k) => {
      if (firedMap[k] < cutoff) delete firedMap[k];
    });
    await writeDbValue(ALARM_FIRED_KEY, firedMap);

    const staffSummary = triggered.slot.adminStaffName
      ? `${triggered.slot.primaryStaffName} + ${triggered.slot.adminStaffName}`
      : triggered.slot.primaryStaffName;
    const timingLabel =
      triggered.minutesUntilStart <= 0
        ? 'Waktunya mulai Live sekarang!'
        : `${triggered.minutesUntilStart} menit lagi Live dimulai`;
    const title = `Alarm Live: ${SHIFT_LABELS[triggered.shift]} (${triggered.startTime.replace(':', '.')})`;
    const body = `${timingLabel} • ${DAY_LABELS[triggered.day]} • Petugas: ${staffSummary}`;

    await self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      vibrate: [350, 150, 350, 150, 500],
      requireInteraction: true,
      renotify: true,
      tag: `live-alarm-${triggered.alarmKey}`,
      data: {
        url: '/?open_jadwal=1',
        alarmKey: triggered.alarmKey,
      },
    });
  } catch {}
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const state = await readDbValue(ALARM_STATE_KEY);
      if (state) {
        await checkAndNotifyActiveAlarm(state);
        await scheduleUpcomingTimestampTriggers(state);
      }
    })()
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'SYNC_ALARM_CONFIG' && msg.payload) {
    event.waitUntil(
      (async () => {
        await writeDbValue(ALARM_STATE_KEY, msg.payload);
        await scheduleUpcomingTimestampTriggers(msg.payload);
        await checkAndNotifyActiveAlarm(msg.payload);
      })()
    );
  } else if (msg.type === 'CHECK_ALARM_NOW') {
    event.waitUntil(
      (async () => {
        const state = await readDbValue(ALARM_STATE_KEY);
        if (state) await checkAndNotifyActiveAlarm(state);
      })()
    );
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'seller-profit-alarm-sync') {
    event.waitUntil(
      (async () => {
        const state = await readDbValue(ALARM_STATE_KEY);
        if (state) {
          await checkAndNotifyActiveAlarm(state);
          await scheduleUpcomingTimestampTriggers(state);
        }
      })()
    );
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'seller-profit-alarm-check') {
    event.waitUntil(
      (async () => {
        const state = await readDbValue(ALARM_STATE_KEY);
        if (state) await checkAndNotifyActiveAlarm(state);
      })()
    );
  }
});

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let data = {};
      try {
        data = event.data ? event.data.json() : {};
      } catch {
        try {
          data = { body: event.data ? event.data.text() : '' };
        } catch {}
      }
      if (data && data.title) {
        await self.registration.showNotification(data.title, {
          body: data.body || 'Pengingat jadwal live Seller Profit.',
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          vibrate: [350, 150, 350, 150, 500],
          requireInteraction: true,
          renotify: true,
          tag: data.tag || 'seller-profit-push-alarm',
          data: { url: data.url || '/?open_jadwal=1' },
        });
      } else {
        const state = await readDbValue(ALARM_STATE_KEY);
        if (state) await checkAndNotifyActiveAlarm(state);
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification.data || {};
  const targetUrl = notifData.url || '/?open_jadwal=1';
  const swapId = notifData.swapId || undefined;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'OPEN_JADWAL_FROM_NOTIF', url: targetUrl, swapId });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
