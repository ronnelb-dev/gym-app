import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { Button, Card, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getDatabase } from '@/lib/database';
import { createLocalBackup, parseLocalBackup, restoreLocalBackup } from '@/lib/localBackup';
import { ensureFoodCatalogSeeded } from '@/lib/nutritionRepository';

export default function BackupScreen() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function exportBackup() {
    setBusy(true);
    setMessage('');
    try {
      const backup = await createLocalBackup(await getDatabase());
      const filename = `kinetrek-backup-${backup.createdAt.slice(0, 10)}.json`;
      const file = new File(Paths.cache, filename);
      file.write(JSON.stringify(backup, null, 2));
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save Kinetrek backup', UTI: 'public.json' });
        setMessage('Backup is ready to save or share.');
      } else if (Platform.OS === 'web') {
        setMessage('File sharing is unavailable in this browser. Open this screen on iOS or Android to save a backup.');
      } else {
        setMessage('File sharing is unavailable on this device.');
      }
    } catch (error) {
      setMessage(errorMessage(error, 'Could not create the backup.'));
    } finally {
      setBusy(false);
    }
  }

  async function restoreBackup() {
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true, multiple: false });
      if (picked.canceled) return;
      const input = await new File(picked.assets[0].uri).text();
      const backup = parseLocalBackup(input);
      const confirmation = `This replaces your workouts, routines, custom exercises and foods, nutrition logs, goals, profile, and workout defaults with the data from this backup (created ${new Date(backup.createdAt).toLocaleDateString()}). Bundled exercise and food catalogs stay on this device. This cannot be undone.`;
      if (Platform.OS === 'web') {
        if (window.confirm(`Replace local data?\n\n${confirmation}`)) await applyRestore(backup);
      } else {
        Alert.alert('Replace local data?', confirmation, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace and restore', style: 'destructive', onPress: () => void applyRestore(backup) },
        ]);
      }
    } catch (error) {
      setMessage(errorMessage(error, 'Could not read this backup file.'));
    }
  }

  async function applyRestore(backup: ReturnType<typeof parseLocalBackup>) {
    setBusy(true);
    setMessage('');
    try {
      const db = await getDatabase();
      await ensureFoodCatalogSeeded(db);
      await restoreLocalBackup(db, backup);
      setMessage('Backup restored. Your local data has been replaced.');
    } catch (error) {
      setMessage(errorMessage(error, 'Restore failed. Your existing data was kept.'));
    } finally {
      setBusy(false);
    }
  }

  return <Screen>
    <Heading eyebrow="DATA & PRIVACY" title="Backup & restore" subtitle="Keep a portable copy of your local Kinetrek data." />
    <Card>
      <Label>INCLUDED IN THE BACKUP</Label>
      <Text style={styles.body}>Routines, workout history and sets, custom exercises, nutrition profile, custom foods, food diary entries and their saved nutrient values, nutrition goals, favorites, and workout defaults.</Text>
      <Text style={styles.body}>Bundled exercise and food catalogs are not copied. Active rest timers, account credentials, and device notification IDs are not included.</Text>
    </Card>
    <Card>
      <Label>EXPORT</Label>
      <Text style={styles.body}>Create a versioned JSON file and save it somewhere you control. The file can contain personal health details such as age, height, weight, and food history.</Text>
      <Button title={busy ? 'Working…' : 'Create backup'} onPress={() => void exportBackup()} disabled={busy} />
    </Card>
    <Card>
      <Label>RESTORE</Label>
      <Text style={styles.body}>Choose a Kinetrek backup file. It will be checked before you confirm replacing this device’s local user data.</Text>
      <Button title="Choose backup file" onPress={() => void restoreBackup()} secondary disabled={busy} />
    </Card>
    {message ? <Pressable accessibilityRole="text"><View style={styles.message}><Text style={styles.messageText}>{message}</Text></View></Pressable> : null}
  </Screen>;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

const styles = StyleSheet.create({
  body: { color: theme.muted, fontSize: 13, lineHeight: 20 },
  message: { borderRadius: 14, padding: 14, backgroundColor: theme.surfaceRaised, borderWidth: 1, borderColor: theme.border },
  messageText: { color: theme.text, fontSize: 13, lineHeight: 19 },
});
