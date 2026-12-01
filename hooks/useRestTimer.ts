import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { adjustRestTimer, getActiveRestTimer, type RestTimer } from '@/lib/restTimer';

export function useRestTimer() {
  const [timer, setTimer] = useState<RestTimer | null>(null);
  const [now, setNow] = useState(Date.now());

  const refresh = useCallback(async () => {
    setTimer(await getActiveRestTimer());
    setNow(Date.now());
  }, []);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => setNow(Date.now()), 1000);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      clearInterval(interval);
      appState.remove();
    };
  }, [refresh]);

  useEffect(() => {
    if (timer && now >= timer.end_at_ms) void refresh();
  }, [timer, now, refresh]);

  const adjust = useCallback(async (seconds: number) => {
    setTimer(await adjustRestTimer(seconds));
    setNow(Date.now());
  }, []);

  const remainingSeconds = timer ? Math.max(0, Math.ceil((timer.end_at_ms - now) / 1000)) : 0;
  return { timer, remainingSeconds, refresh, adjust };
}
