import { useEffect, useMemo, useState } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';

import { Button, Card, Field, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getCurrentAccountState } from '@/lib/account';
import { completeMealEstimate, getAICreditStatus, requestMealEstimate, type MealEstimate, type MealEstimateItem } from '@/lib/aiMealEstimates';
import { getDatabase } from '@/lib/database';
import { saveReviewedFoodLog } from '@/lib/nutritionRepository';
import { createLocalId } from '@/lib/ids';
import { currentLocalDateKey } from '@/lib/nutritionRules';

const meals = ['breakfast', 'lunch', 'dinner', 'snack', 'other'] as const;

export default function PhotoEstimateScreen() {
  const { date, meal } = useLocalSearchParams<{ date?: string; meal?: string }>();
  const dateKey = date ?? currentLocalDateKey();
  const mealType = meals.includes(meal as typeof meals[number]) ? meal as typeof meals[number] : 'snack';
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<MealEstimate | null>(null);
  const [items, setItems] = useState<MealEstimateItem[]>([]);
  const [credits, setCredits] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { void (async () => {
    try {
      const account = await getCurrentAccountState();
      if (account.status !== 'signed_in') throw new Error('Sign in before using paid meal photo estimates.');
      const status = await getAICreditStatus();
      if (!status.entitled || !status.configured) throw new Error(status.configured ? 'A paid photo estimate plan is required.' : 'Photo estimates are not enabled on this build yet.');
      setCredits(status.remaining);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not check photo estimate access.'); }
  })(); }, []);

  async function choose(source: 'camera' | 'library') {
    try {
      setError('');
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85, exif: false })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85, exif: false });
      if (result.canceled || !result.assets[0]?.uri) return;
      const compressed = await ImageManipulator.manipulateAsync(result.assets[0].uri, [{ resize: { width: 1600 } }], { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG });
      if (photoUri) await deletePhoto(photoUri);
      setPhotoUri(compressed.uri);
      setEstimate(null);
      setItems([]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not prepare that photo.'); }
  }

  async function estimatePhoto() {
    if (!photoUri) return;
    try {
      setBusy(true); setError('');
      if (credits !== null && credits < 1) throw new Error('No photo estimates remain this period.');
      const result = await requestMealEstimate(photoUri, createLocalId());
      setEstimate(result); setItems(result.items); setCredits((value) => value === null ? null : Math.max(0, value - result.creditCost));
    } catch (e) { setError(e instanceof Error ? e.message : 'Photo estimate failed. No credit was charged.'); }
    finally { setBusy(false); }
  }

  function updateItem(id: string, patch: Partial<MealEstimateItem>) { setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item)); }

  async function save() {
    if (!estimate || !items.length) return;
    try {
      setBusy(true); setError('');
      const db = await getDatabase();
      const consumedAt = new Date(`${dateKey}T12:00:00`).toISOString();
      const ids: string[] = [];
      for (const item of items) ids.push(await saveReviewedFoodLog(db, { foodId: item.catalogFoodId, name: item.name, brand: item.brand, grams: item.grams, nutrients: item.nutrients.map((nutrient) => ({ key: nutrient.key, amount: nutrient.amountPer100g, unit: nutrient.unit })), mealType, consumedAt, localDate: dateKey, notes: `AI estimate (${item.confidence} confidence); review source before relying on it.` }));
      await completeMealEstimate(estimate.id, 'saved', ids);
      if (photoUri) await deletePhoto(photoUri);
      router.back();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save the reviewed estimate.'); }
    finally { setBusy(false); }
  }

  async function discard() {
    if (estimate) { try { await completeMealEstimate(estimate.id, 'discarded'); } catch { /* best effort cleanup; server expires it within 24h */ } }
    if (photoUri) await deletePhoto(photoUri);
    router.back();
  }

  const calorieTotal = useMemo(() => items.reduce((total, item) => total + (item.nutrients.find((n) => n.key === 'energy_kcal')?.amountPer100g ?? 0) * item.grams / 100, 0), [items]);
  return <Screen>
    <Heading eyebrow="PAID PHOTO ESTIMATE" title="Review your meal" subtitle={`Estimate for ${mealType} · ${dateKey}`} />
    {error ? <Card><Text style={styles.error}>{error}</Text><Text style={styles.meta}>Manual food logging stays available offline and does not use a credit.</Text></Card> : null}
    <Card>
      <Label>PRIVACY AND COST</Label>
      <Text style={styles.meta}>One estimate uses one monthly credit. The compressed JPEG is sent to Kinetrek&apos;s configured provider, used for this estimate, and not stored as a meal image. Results are estimates; review grams and nutrients before saving.</Text>
      {credits !== null ? <Text style={styles.credit}>{credits} estimate{credits === 1 ? '' : 's'} remaining</Text> : null}
    </Card>
    {!photoUri ? <Card><Button title="Choose a meal photo" onPress={() => Alert.alert('Meal photo', 'Choose a source', [{ text: 'Camera', onPress: () => void choose('camera') }, { text: 'Photo library', onPress: () => void choose('library') }, { text: 'Cancel', style: 'cancel' }])} /><Button title="Manual food entry" secondary onPress={() => router.push({ pathname: '/food/search', params: { date: dateKey, meal: mealType } })} /></Card> : <>
      <Card><Image source={{ uri: photoUri }} style={styles.photo} resizeMode="cover" /><View style={styles.row}><Button title="Choose another" secondary onPress={() => void choose('library')} />{!estimate ? <Button title={busy ? 'Estimating…' : 'Estimate meal'} disabled={busy} onPress={() => void estimatePhoto()} /> : null}</View></Card>
      {estimate ? <Card><Label>REVIEW BEFORE SAVING</Label><Text style={styles.total}>{Math.round(calorieTotal)} kcal estimated</Text>{items.map((item) => <View key={item.id} style={styles.item}><Text style={styles.itemTitle}>{item.name}</Text><Text style={styles.meta}>{item.catalogSource === 'usda' ? 'Matched to offline USDA catalog' : 'AI nutrient estimate · review carefully'} · {item.confidence} confidence</Text><Field label="Grams" value={String(item.grams)} keyboardType="decimal-pad" onChangeText={(value) => updateItem(item.id, { grams: Number(value) || 0 })} /><Field label="Name" value={item.name} onChangeText={(value) => updateItem(item.id, { name: value })} /></View>)}<Button title={busy ? 'Saving…' : 'Save reviewed foods'} disabled={busy || items.length === 0} onPress={() => void save()} /><Button title="Discard estimate" secondary disabled={busy} onPress={() => void discard()} /></Card> : null}
    </>}
  </Screen>;
}

async function deletePhoto(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch { /* cache cleanup is best effort */ }
}

const styles = StyleSheet.create({ error: { color: theme.danger, lineHeight: 20 }, meta: { color: theme.muted, lineHeight: 19, fontSize: 13 }, credit: { color: theme.accent, fontWeight: '800' }, photo: { width: '100%', height: 210, borderRadius: 14, backgroundColor: theme.surfaceRaised }, row: { gap: 8 }, total: { color: theme.text, fontSize: 22, fontWeight: '900' }, item: { borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 12, gap: 7 }, itemTitle: { color: theme.text, fontWeight: '800', fontSize: 16 } });
