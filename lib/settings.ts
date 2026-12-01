import { getDatabase } from '@/lib/database';

export type AppSettings = {
  defaultRestSeconds: number;
  autoStartRest: boolean;
};

export async function getSettings(): Promise<AppSettings> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM app_settings WHERE key IN (?, ?)',
    'default_rest_seconds',
    'auto_start_rest',
  );
  const values = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return {
    defaultRestSeconds: Number(values.default_rest_seconds ?? 90),
    autoStartRest: values.auto_start_rest !== 'false',
  };
}

export async function updateSettings(settings: Partial<AppSettings>) {
  const db = await getDatabase();
  if (settings.defaultRestSeconds !== undefined) {
    const duration = Math.min(900, Math.max(15, Math.round(settings.defaultRestSeconds)));
    await db.runAsync(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      'default_rest_seconds',
      String(duration),
    );
  }
  if (settings.autoStartRest !== undefined) {
    await db.runAsync(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      'auto_start_rest',
      String(settings.autoStartRest),
    );
  }
}
