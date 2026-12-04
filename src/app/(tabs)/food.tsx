import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { Button, Card, EmptyState, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getDatabase } from '@/lib/database';
import {
  deleteFoodLog,
  ensureFoodCatalogSeeded,
  foodCatalogMetadata,
  getActiveNutritionGoal,
  getDailyNutrientTotals,
  getNutritionProfile,
  listFoodLogs,
  type FoodLog,
  type NutritionGoal,
  type NutritionProfile,
} from '@/lib/nutritionRepository';
import { calculateTdee, currentLocalDateKey, displayNutrientAmount, shiftDateKey, type NutrientValue } from '@/lib/nutritionRules';

const meals: FoodLog['meal_type'][] = ['breakfast', 'lunch', 'dinner', 'snack', 'other'];
const nutrientDisplay = [
  ['protein_g', 'Protein'], ['carbohydrate_g', 'Carbs'], ['fat_g', 'Fat'], ['fiber_g', 'Fiber'], ['sugar_g', 'Sugar'], ['sodium_mg', 'Sodium'],
] as const;

function amount(totals: Record<string, NutrientValue>, key: string, hasLogs: boolean): number | null {
  const nutrient = totals[key];
  return nutrient ? displayNutrientAmount(nutrient) : hasLogs ? null : 0;
}

export default function FoodScreen() {
  const [date, setDate] = useState(currentLocalDateKey());
  const [logs, setLogs] = useState<FoodLog[]>([]);
  const [totals, setTotals] = useState<Record<string, NutrientValue>>({});
  const [goal, setGoal] = useState<NutritionGoal | null>(null);
  const [profile, setProfile] = useState<NutritionProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      setLoading(true);
      const db = await getDatabase();
      await ensureFoodCatalogSeeded(db);
      const [foodLogs, dailyTotals, activeGoal, savedProfile] = await Promise.all([
        listFoodLogs(db, date), getDailyNutrientTotals(db, date), getActiveNutritionGoal(db, date), getNutritionProfile(db),
      ]);
      setLogs(foodLogs);
      setTotals(dailyTotals);
      setGoal(activeGoal);
      setProfile(savedProfile);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your food diary.');
    } finally { setLoading(false); }
  }, [date]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const calories = amount(totals, 'energy_kcal', logs.length > 0) ?? 0;
  const remainingCalories = goal ? Math.round(goal.daily_energy_target_kcal - calories) : null;
  const maintenance = profile?.age_years && profile.height_cm && profile.weight_kg && profile.formula_factor && profile.activity_level
    ? calculateTdee({ ageYears: profile.age_years, heightCm: profile.height_cm, weightKg: profile.weight_kg, formulaFactor: profile.formula_factor, activityLevel: profile.activity_level }).maintenanceKcal
    : null;

  function addFood(meal: FoodLog['meal_type']) {
    router.push({ pathname: '/food/search', params: { date, meal } });
  }

  function addPhoto(meal: FoodLog['meal_type']) {
    router.push({ pathname: '/food/photo' as never, params: { date, meal } });
  }

  function confirmDelete(log: FoodLog) {
    Alert.alert('Remove food entry?', `${log.food_name_snapshot} will be removed from this diary day.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { void getDatabase().then((db) => deleteFoodLog(db, log.id)).then(load).catch((e: unknown) => Alert.alert('Could not remove food', e instanceof Error ? e.message : 'Try again.')); } },
    ]);
  }

  return <Screen>
    <Heading eyebrow="NUTRITION" title="Food diary" subtitle="Your entries and goals stay on this device." />
    {error ? <Text style={styles.error}>{error}</Text> : null}
    <Card>
      <View style={styles.dateRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => setDate((value) => shiftDateKey(value, -1))} style={styles.dayButton}><Text style={styles.dayArrow}>‹</Text></Pressable>
        <View style={styles.dateText}><Label>{date === currentLocalDateKey() ? 'TODAY' : 'DIARY DATE'}</Label><Text style={styles.dateTitle}>{new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Next day" onPress={() => setDate((value) => shiftDateKey(value, 1))} style={styles.dayButton}><Text style={styles.dayArrow}>›</Text></Pressable>
      </View>
      <View style={styles.calorieRow}><View><Label>FOOD INTAKE</Label><Text style={styles.calories}>{calories}<Text style={styles.calorieUnit}> kcal</Text></Text></View><View style={styles.goalBox}><Text style={styles.goalAmount}>{goal ? `${displayNutrientAmount({ key: 'energy_kcal', amount: goal.daily_energy_target_kcal, unit: 'kcal' })} kcal` : 'No target'}</Text><Text style={styles.small}>daily goal</Text></View></View>
      {remainingCalories !== null ? <Text style={styles.meta}>{remainingCalories >= 0 ? `${remainingCalories} kcal remaining toward your goal` : `${Math.abs(remainingCalories)} kcal over your goal`}</Text> : <Text style={styles.meta}>Set a calorie target to track daily progress.</Text>}
      {maintenance !== null && logs.length > 0 ? <Text style={styles.balance}>{calories === maintenance ? 'At' : calories > maintenance ? `Estimated ${Math.round(calories - maintenance)} kcal above` : `Estimated ${Math.round(maintenance - calories)} kcal below`} maintenance TDEE · estimate only</Text> : null}
      <Text style={styles.small}>Nutrient totals include values available for the foods you logged; “—” means the source did not provide that nutrient.</Text>
      <View style={styles.nutrientGrid}>{nutrientDisplay.map(([key, label]) => <View key={key} style={styles.nutrient}><Text style={styles.nutrientAmount}>{amount(totals, key, logs.length > 0) ?? '—'}{key.endsWith('_g') ? ' g' : ' mg'}</Text><Text style={styles.small}>{label}{goal && key === 'protein_g' ? ` / ${goal.protein_target_g} g` : goal && key === 'carbohydrate_g' ? ` / ${goal.carbohydrate_target_g} g` : goal && key === 'fat_g' ? ` / ${goal.fat_target_g} g` : ''}</Text></View>)}</View>
      <Button title={goal ? 'Edit TDEE & nutrition goals' : 'Set calorie & macro goals'} secondary onPress={() => router.push('/food/tdee')} />
      <Button title="Estimate meal from a photo" secondary onPress={() => addPhoto('snack')} />
      <Button title="Manage photo estimate plan" secondary onPress={() => router.push({ pathname: '/food/premium' as never })} />
    </Card>

    {loading ? <EmptyState title="Loading diary" body="Preparing your offline food catalog and entries." /> : meals.map((meal) => {
      const mealLogs = logs.filter((log) => log.meal_type === meal);
      return <View key={meal} style={styles.mealSection}>
        <View style={styles.mealHeader}><Text style={styles.mealTitle}>{meal[0].toUpperCase() + meal.slice(1)}</Text><Pressable accessibilityRole="button" onPress={() => addFood(meal)}><Text style={styles.add}>+ Add</Text></Pressable></View>
        {mealLogs.length ? mealLogs.map((log) => <Card key={log.id} style={styles.foodCard}><Pressable style={styles.foodDetails} onPress={() => router.push({ pathname: '/food/log', params: { logId: log.id, date } })}><Text numberOfLines={2} style={styles.foodName}>{log.food_name_snapshot}</Text><Text style={styles.meta}>{log.consumed_grams} g · {displayNutrientAmount({ key: 'energy_kcal', amount: log.nutrients.find((n) => n.key === 'energy_kcal')?.amount ?? 0, unit: 'kcal' })} kcal</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${log.food_name_snapshot}`} onPress={() => confirmDelete(log)} style={styles.remove}><Text style={styles.removeText}>×</Text></Pressable></Card>) : <Text style={styles.emptyMeal}>No entries yet</Text>}
      </View>;
    })}
    {!loading && logs.length === 0 ? <EmptyState title="Start with a food you can weigh" body="Search the offline catalog, enter the grams you ate, and review the nutrients before saving." /> : null}
    <View style={styles.links}><Text style={styles.source}>Food data: {foodCatalogMetadata.source} · {foodCatalogMetadata.foodCount.toLocaleString()} foods · CC0</Text><Pressable accessibilityRole="button" onPress={() => router.push('/food/custom')}><Text style={styles.link}>Create a custom food</Text></Pressable></View>
  </Screen>;
}

const styles = StyleSheet.create({
  error: { color: theme.danger },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dateText: { alignItems: 'center', gap: 4 },
  dateTitle: { color: theme.text, fontSize: 17, fontWeight: '800' },
  dayButton: { height: 40, width: 40, borderRadius: 12, backgroundColor: theme.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  dayArrow: { color: theme.accent, fontSize: 25, fontWeight: '700', marginTop: -3 },
  calorieRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 5 },
  calories: { color: theme.text, fontSize: 32, fontWeight: '900', letterSpacing: -0.8 },
  calorieUnit: { color: theme.muted, fontSize: 14, fontWeight: '700' },
  goalBox: { alignItems: 'flex-end' },
  goalAmount: { color: theme.accent, fontWeight: '800', fontSize: 16 },
  small: { color: theme.muted, fontSize: 11 },
  meta: { color: theme.muted, fontSize: 12, lineHeight: 18 },
  balance: { color: '#C5D4BF', fontSize: 11, lineHeight: 17 },
  nutrientGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  nutrient: { minWidth: '30%', flexGrow: 1, backgroundColor: theme.surfaceRaised, padding: 10, borderRadius: 12 },
  nutrientAmount: { color: theme.text, fontWeight: '800', fontSize: 14 },
  mealSection: { gap: 8 },
  mealHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 3 },
  mealTitle: { color: theme.text, fontSize: 18, fontWeight: '800', textTransform: 'capitalize' },
  add: { color: theme.accent, fontWeight: '800', padding: 7 },
  emptyMeal: { color: theme.muted, fontSize: 12, paddingHorizontal: 3 },
  foodCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  foodDetails: { flex: 1, gap: 4 },
  foodName: { color: theme.text, fontWeight: '700' },
  remove: { height: 34, width: 34, borderRadius: 10, backgroundColor: theme.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  removeText: { color: theme.muted, fontSize: 24, lineHeight: 28 },
  links: { gap: 8, paddingBottom: 12 },
  source: { color: theme.muted, fontSize: 10, textAlign: 'center' },
  link: { color: theme.accent, fontWeight: '700', textAlign: 'center', padding: 9 },
});
