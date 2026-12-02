import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { Button, Card, Field, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getDatabase } from '@/lib/database';
import { getFood, getFoodLog, saveFoodLog, type Food, type FoodLog } from '@/lib/nutritionRepository';
import { currentLocalDateKey, displayNutrientAmount, parsePositiveAmount, scaleNutrients } from '@/lib/nutritionRules';

const meals: FoodLog['meal_type'][] = ['breakfast', 'lunch', 'dinner', 'snack', 'other'];
const labels: Record<string, string> = { energy_kcal: 'Calories', protein_g: 'Protein', carbohydrate_g: 'Carbohydrate', fat_g: 'Fat', fiber_g: 'Fiber', sugar_g: 'Sugar', sodium_mg: 'Sodium' };

export default function FoodLogScreen() {
  const { foodId, logId, date, meal } = useLocalSearchParams<{ foodId?: string; logId?: string; date?: string; meal?: string }>();
  const [food, setFood] = useState<Food | null>(null);
  const [existing, setExisting] = useState<FoodLog | null>(null);
  const [grams, setGrams] = useState('100');
  const [mealType, setMealType] = useState<FoodLog['meal_type']>(meals.includes(meal as FoodLog['meal_type']) ? meal as FoodLog['meal_type'] : 'snack');
  const [dateKey, setDateKey] = useState(date || currentLocalDateKey());
  const [time, setTime] = useState('12:00');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const db = await getDatabase();
        const savedLog = logId ? await getFoodLog(db, logId) : null;
        const selectedFoodId = foodId ?? savedLog?.food_id;
        const selectedFood = selectedFoodId ? await getFood(db, selectedFoodId) : null;
        if (!active) return;
        setExisting(savedLog);
        setFood(selectedFood);
        if (savedLog) {
          setGrams(String(savedLog.consumed_grams));
          setMealType(savedLog.meal_type);
          setDateKey(savedLog.local_date);
          setNotes(savedLog.notes ?? '');
          const consumedAt = new Date(savedLog.consumed_at);
          setTime(`${String(consumedAt.getHours()).padStart(2, '0')}:${String(consumedAt.getMinutes()).padStart(2, '0')}`);
        }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'Could not load this food.'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [foodId, logId]);

  const scaled = useMemo(() => {
    const amount = Number(grams);
    if (!food || !Number.isFinite(amount) || amount <= 0) return [];
    return scaleNutrients(food.nutrients.map(({ key, amount: value, unit }) => ({ key, amount: value, unit })), amount);
  }, [food, grams]);

  async function save() {
    try {
      setSaving(true);
      setError('');
      if (!food) throw new Error('This food is no longer available. Choose a current food to log.');
      const consumedGrams = parsePositiveAmount(grams, 'food amount in grams');
      const match = time.match(/^(\d{1,2}):(\d{2})$/);
      if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) throw new Error('Enter a valid time in 24-hour format, such as 12:30.');
      const consumedAt = new Date(`${dateKey}T${match[1].padStart(2, '0')}:${match[2]}:00`);
      await saveFoodLog(await getDatabase(), { id: existing?.id, foodId: food.id, grams: consumedGrams, mealType, consumedAt: consumedAt.toISOString(), localDate: dateKey, notes });
      router.back();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save this food entry.'); }
    finally { setSaving(false); }
  }

  function unavailable(log: FoodLog) {
    Alert.alert('Food no longer available', `${log.food_name_snapshot} is saved in your history, but its source food was removed. Create a replacement custom food to edit the entry.`);
  }

  return <Screen>
    <Heading eyebrow={existing ? 'FOOD DIARY' : 'ADD TO DIARY'} title={existing ? 'Edit food entry' : 'Log food'} subtitle={dateKey} />
    {error ? <Text style={styles.error}>{error}</Text> : null}
    {loading ? <Card><Text style={styles.meta}>Loading food…</Text></Card> : food ? <>
      <Card>
        <Label>SELECTED FOOD</Label>
        <Text style={styles.foodName}>{food.name}</Text>
        <Text style={styles.meta}>{food.source === 'usda' ? 'USDA FoodData Central · values per 100 g' : 'Custom food · values per 100 g'}</Text>
        {food.source === 'custom' ? <Pressable onPress={() => router.push({ pathname: '/food/custom', params: { id: food.id } })}><Text style={styles.link}>Edit custom food data</Text></Pressable> : null}
      </Card>
      <Card>
        <Field label="Amount (grams)" value={grams} onChangeText={setGrams} keyboardType="decimal-pad" placeholder="100" />
        <View style={styles.preview}>{scaled.map((nutrient) => <View key={nutrient.key} style={styles.previewRow}><Text style={styles.meta}>{labels[nutrient.key] ?? nutrient.key}</Text><Text style={styles.value}>{displayNutrientAmount(nutrient)} {nutrient.unit}</Text></View>)}</View>
      </Card>
      <Card>
        <Label>MEAL</Label>
        <View style={styles.pills}>{meals.map((item) => <Pressable key={item} accessibilityRole="button" onPress={() => setMealType(item)} style={[styles.pill, mealType === item && styles.activePill]}><Text style={[styles.pillText, mealType === item && styles.activeText]}>{item[0].toUpperCase() + item.slice(1)}</Text></Pressable>)}</View>
        <Field label="Date (YYYY-MM-DD)" value={dateKey} onChangeText={setDateKey} placeholder="2026-12-02" />
        <Field label="Time (24-hour)" value={time} onChangeText={setTime} placeholder="12:30" />
        <View style={styles.field}><Text style={styles.label}>Notes (optional)</Text><TextInput value={notes} onChangeText={setNotes} placeholder="Add a note" placeholderTextColor={theme.muted} multiline style={styles.notes} /></View>
      </Card>
      <Button title={saving ? 'Saving…' : existing ? 'Save food entry' : 'Add to diary'} onPress={() => void save()} disabled={saving} />
    </> : existing ? <Card><Text style={styles.foodName}>{existing.food_name_snapshot}</Text><Text style={styles.meta}>This log keeps its saved nutrient snapshot after a custom food is deleted.</Text><Button title="Close" secondary onPress={() => { unavailable(existing); router.back(); }} /></Card> : <Card><Text style={styles.error}>Food not found. Return to search and choose a catalog item.</Text><Button title="Back to foods" onPress={() => router.back()} /></Card>}
  </Screen>;
}

const styles = StyleSheet.create({
  error: { color: theme.danger, fontSize: 13 },
  foodName: { color: theme.text, fontSize: 18, fontWeight: '800' },
  meta: { color: theme.muted, fontSize: 12, lineHeight: 18 },
  link: { color: theme.accent, fontWeight: '700', paddingVertical: 4 },
  preview: { gap: 8 },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 7 },
  value: { color: theme.text, fontWeight: '700' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  pill: { borderRadius: 10, backgroundColor: theme.surfaceRaised, paddingHorizontal: 10, paddingVertical: 8 },
  activePill: { backgroundColor: theme.accentDark, borderWidth: 1, borderColor: theme.accent },
  pillText: { color: theme.muted, fontSize: 12, fontWeight: '700' },
  activeText: { color: theme.accent },
  field: { gap: 7 },
  label: { color: theme.muted, fontSize: 12, fontWeight: '700' },
  notes: { minHeight: 76, textAlignVertical: 'top', padding: 12, borderRadius: 13, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceRaised, color: theme.text },
});
