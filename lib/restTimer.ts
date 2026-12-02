import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { getDatabase } from '@/lib/database';

const REST_CHANNEL_ID = 'rest-timer';

export type RestTimer = {
  session_id: string;
  duration_seconds: number;
  end_at_ms: number;
  notification_id: string | null;
  status: 'running' | 'finished' | 'skipped';
};

export async function configureNotificationChannels() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(REST_CHANNEL_ID, {
      name: 'Rest timer',
      description: 'Alerts when a workout rest timer ends.',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 150, 250],
      enableVibrate: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }
}

async function scheduleEndNotification(endAtMs: number) {
  const existing = await Notifications.getPermissionsAsync();
  const permission = existing.granted ? existing : await Notifications.requestPermissionsAsync();
  if (!permission.granted) return null;

  const exactAlarm = Platform.OS === 'android'
    ? (await Notifications.getExactAlarmPermissionsAsync()).granted
    : false;
  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'Rest is over',
      body: 'Ready for your next set?',
      sound: true,
      priority: Notifications.AndroidNotificationPriority.MAX,
      vibrate: [0, 250, 150, 250],
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(endAtMs),
      channelId: REST_CHANNEL_ID,
      ...(Platform.OS === 'android' ? { delivery: exactAlarm ? 'alarmClock' as const : 'bestEffort' as const } : {}),
    },
  });
}

export async function getExactAlarmAccess() {
  if (Platform.OS !== 'android') return true;
  try { return (await Notifications.getExactAlarmPermissionsAsync()).granted; }
  catch { return false; }
}

export async function requestExactAlarmAccessForTimer() {
  if (Platform.OS !== 'android') return true;
  try {
    const permission = await Notifications.requestExactAlarmPermissionsAsync();
    if (!permission.granted) return false;
    const timer = await getActiveRestTimer();
    if (!timer) return true;
    if (timer.notification_id) await Notifications.cancelScheduledNotificationAsync(timer.notification_id).catch(() => undefined);
    const notificationId = await scheduleEndNotification(timer.end_at_ms);
    const db = await getDatabase();
    await db.runAsync('UPDATE active_rest_timer SET notification_id = ?, updated_at = ? WHERE id = 1', notificationId, new Date().toISOString());
    return true;
  } catch { return false; }
}

export async function getActiveRestTimer(): Promise<RestTimer | null> {
  const db = await getDatabase();
  const timer = await db.getFirstAsync<RestTimer>(
    "SELECT session_id, duration_seconds, end_at_ms, notification_id, status FROM active_rest_timer WHERE id = 1 AND status = 'running'",
  );
  if (!timer) return null;
  if (timer.end_at_ms <= Date.now()) {
    await db.runAsync("UPDATE active_rest_timer SET status = 'finished', updated_at = ? WHERE id = 1", new Date().toISOString());
    return null;
  }
  return timer;
}

export async function startRestTimer(sessionId: string, durationSeconds: number) {
  const db = await getDatabase();
  const previous = await db.getFirstAsync<{ notification_id: string | null }>('SELECT notification_id FROM active_rest_timer WHERE id = 1 AND status = \'running\'');
  if (previous?.notification_id) await Notifications.cancelScheduledNotificationAsync(previous.notification_id).catch(() => undefined);
  const duration = Math.min(900, Math.max(15, Math.round(durationSeconds)));
  const endAtMs = Date.now() + duration * 1000;
  let notificationId: string | null = null;
  try {
    notificationId = await scheduleEndNotification(endAtMs);
  } catch {
    // The countdown still works from its persisted deadline if the OS rejects scheduling.
  }

  await db.runAsync(
    `INSERT INTO active_rest_timer (id, session_id, duration_seconds, end_at_ms, notification_id, status, updated_at)
     VALUES (1, ?, ?, ?, ?, 'running', ?)
     ON CONFLICT(id) DO UPDATE SET session_id = excluded.session_id,
       duration_seconds = excluded.duration_seconds, end_at_ms = excluded.end_at_ms,
       notification_id = excluded.notification_id, status = 'running', updated_at = excluded.updated_at`,
    sessionId,
    duration,
    endAtMs,
    notificationId,
    new Date().toISOString(),
  );
  return getActiveRestTimer();
}

export async function adjustRestTimer(deltaSeconds: number) {
  const timer = await getActiveRestTimer();
  if (!timer) return null;
  const now = Date.now();
  const endAtMs = Math.min(now + 900_000, Math.max(now + 1000, timer.end_at_ms + deltaSeconds * 1000));
  if (timer.notification_id) {
    await Notifications.cancelScheduledNotificationAsync(timer.notification_id).catch(() => undefined);
  }
  let notificationId: string | null = null;
  try {
    notificationId = await scheduleEndNotification(endAtMs);
  } catch {
    // Keep the persisted deadline even when OS notification scheduling is unavailable.
  }
  const durationSeconds = Math.max(1, Math.ceil((endAtMs - Date.now()) / 1000));
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE active_rest_timer SET duration_seconds = ?, end_at_ms = ?, notification_id = ?, updated_at = ? WHERE id = 1',
    durationSeconds,
    endAtMs,
    notificationId,
    new Date().toISOString(),
  );
  return getActiveRestTimer();
}

export async function skipRestTimer() {
  const timer = await getActiveRestTimer();
  if (!timer) return;
  if (timer.notification_id) {
    await Notifications.cancelScheduledNotificationAsync(timer.notification_id).catch(() => undefined);
  }
  const db = await getDatabase();
  await db.runAsync("UPDATE active_rest_timer SET status = 'skipped', notification_id = NULL, updated_at = ? WHERE id = 1", new Date().toISOString());
}

export async function clearRestTimerForWorkout(sessionId: string) {
  const timer = await getActiveRestTimer();
  if (timer?.session_id === sessionId) await skipRestTimer();
}
