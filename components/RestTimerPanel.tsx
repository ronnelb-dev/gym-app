import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useEffect, useState } from 'react';

import { theme } from '@/constants/theme';
import { useRestTimer } from '@/hooks/useRestTimer';
import { getExactAlarmAccess, requestExactAlarmAccessForTimer, skipRestTimer } from '@/lib/restTimer';

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function RestTimerPanel({ sessionId, compact = false }: { sessionId?: string; compact?: boolean }) {
  const { timer, remainingSeconds, adjust, refresh } = useRestTimer();
  const [exactAlarmAccess, setExactAlarmAccess] = useState<boolean | null>(null);
  useEffect(() => {
    if (!timer || Platform.OS !== 'android') return;
    let active = true;
    void getExactAlarmAccess().then((allowed) => { if (active) setExactAlarmAccess(allowed); });
    return () => { active = false; };
  }, [timer]);

  if (!timer || (sessionId && timer.session_id !== sessionId)) return null;

  async function skip() {
    await skipRestTimer();
    await refresh();
  }

  return (
    <View style={[styles.card, compact && styles.compact]}>
      <View style={styles.timerHeader}>
        <View>
          <Text style={styles.label}>REST TIMER</Text>
          <Text style={styles.timer}>{formatTime(remainingSeconds)}</Text>
        </View>
        <Pressable style={styles.skipButton} onPress={skip} accessibilityRole="button">
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      </View>
      {!timer.notification_id && (
        <Pressable onPress={() => Linking.openSettings()} style={styles.notice}>
          <Text style={styles.noticeText}>Timer alerts are off. Enable notifications in Settings.</Text>
        </Pressable>
      )}
      {Platform.OS === 'android' && timer.notification_id && exactAlarmAccess === false ? (
        <Pressable onPress={async () => { const allowed = await requestExactAlarmAccessForTimer(); setExactAlarmAccess(allowed); await refresh(); }} style={styles.notice}>
          <Text style={styles.noticeText}>Allow exact alarm access for a more on-time alert.</Text>
        </Pressable>
      ) : null}
      <View style={styles.actions}>
        <Pressable style={styles.adjustButton} onPress={() => void adjust(-15)} accessibilityLabel="Subtract 15 seconds">
          <Text style={styles.adjustText}>−15 sec</Text>
        </Pressable>
        <Pressable style={styles.adjustButton} onPress={() => void adjust(15)} accessibilityLabel="Add 15 seconds">
          <Text style={styles.adjustText}>+15 sec</Text>
        </Pressable>
        {sessionId ? <Text style={styles.runningHint}>Ends at {new Date(timer.end_at_ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: theme.accentDark, borderRadius: 20, borderColor: '#4A6227', borderWidth: 1, padding: 18, marginBottom: 18 },
  compact: { padding: 14 },
  timerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: theme.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  timer: { color: theme.text, fontSize: 38, fontWeight: '800', fontVariant: ['tabular-nums'] },
  skipButton: { borderRadius: 999, backgroundColor: '#3A4D22', paddingHorizontal: 16, paddingVertical: 10 },
  skipText: { color: theme.text, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  adjustButton: { borderRadius: 12, backgroundColor: '#33451F', paddingHorizontal: 13, paddingVertical: 10 },
  adjustText: { color: theme.text, fontWeight: '700' },
  runningHint: { color: '#C2D1B0', marginLeft: 'auto', fontSize: 12 },
  notice: { marginTop: 8 },
  noticeText: { color: '#FFE1A3', fontSize: 12 },
});
