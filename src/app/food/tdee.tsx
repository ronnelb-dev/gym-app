import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { Button, Card, Field, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getDatabase } from '@/lib/database';
import { getWeightUnit as getGlobalWeightUnit, setWeightUnit as persistWeightUnit, type WeightUnit } from '@/lib/bodyWeight';
import { getActiveNutritionGoal, getNutritionProfile, saveNutritionGoal, saveNutritionProfile, type NutritionGoal, type NutritionProfile } from '@/lib/nutritionRepository';
import {
  calculateTdee,
  currentLocalDateKey,
  DEFAULT_MACRO_SPLIT,
  macroTargetsFromSplit,
  manualMacroTargets,
  suggestedEnergyTarget,
  type ActivityLevel,
  type FormulaFactor,
  type NutritionGoalType,
} from '@/lib/nutritionRules';

const activityLevels: { value: ActivityLevel; label: string; help: string }[] = [
  { value: 'sedentary', label: 'Sedentary', help: 'Little or no planned exercise' },
  { value: 'light', label: 'Light', help: 'Light exercise 1–2 days per week' },
  { value: 'moderate', label: 'Moderate', help: 'Moderate exercise 3–5 days per week' },
  { value: 'high', label: 'High', help: 'Hard exercise 6–7 days per week' },
  { value: 'very_high', label: 'Very high', help: 'Intensive training or physical work' },
];
const goalTypes: { value: NutritionGoalType; label: string }[] = [
  { value: 'maintenance', label: 'Maintain' }, { value: 'deficit', label: 'Deficit' }, { value: 'surplus', label: 'Surplus' }, { value: 'custom', label: 'Custom' },
];

function parseHeight(value: string, unit: NutritionProfile['height_unit']): number | null {
  if (!value.trim()) return null;
  if (unit === 'cm') {
    const cm = Number(value);
    return Number.isFinite(cm) && cm > 0 ? cm : null;
  }
  const match = value.match(/^\s*(\d+)\s*(?:'|ft)\s*(\d{1,2})?\s*(?:"|in)?\s*$/i);
  if (!match) return null;
  const feet = Number(match[1]);
  const inches = Number(match[2] ?? 0);
  if (inches >= 12) return null;
  return (feet * 12 + inches) * 2.54;
}

function roundToTenth(value: number) { return Math.round(value * 10) / 10; }
function formatFeetAndInches(heightCm: number) {
  const totalInches = Math.round(heightCm / 2.54);
  return `${Math.floor(totalInches / 12)}'${totalInches % 12}"`;
}

export default function TdeeScreen() {
  const [age, setAge] = useState('');
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');
  const [heightUnit, setHeightUnit] = useState<NutritionProfile['height_unit']>('cm');
  const [formulaFactor, setFormulaFactor] = useState<FormulaFactor | null>(null);
  const [activityLevel, setActivityLevel] = useState<ActivityLevel | null>(null);
  const [goalType, setGoalType] = useState<NutritionGoalType>('custom');
  const [energyTarget, setEnergyTarget] = useState('');
  const [targetTouched, setTargetTouched] = useState(false);
  const [macroMode, setMacroMode] = useState<'percentage_split' | 'manual_grams'>('percentage_split');
  const [proteinPercent, setProteinPercent] = useState(String(DEFAULT_MACRO_SPLIT.protein));
  const [carbohydratePercent, setCarbohydratePercent] = useState(String(DEFAULT_MACRO_SPLIT.carbohydrate));
  const [fatPercent, setFatPercent] = useState(String(DEFAULT_MACRO_SPLIT.fat));
  const [proteinGrams, setProteinGrams] = useState('');
  const [carbohydrateGrams, setCarbohydrateGrams] = useState('');
  const [fatGrams, setFatGrams] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedGoal, setSavedGoal] = useState<NutritionGoal | null>(null);

  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => {
      try {
        const db = await getDatabase();
        const [profile, goal, displayUnit] = await Promise.all([getNutritionProfile(db), getActiveNutritionGoal(db, currentLocalDateKey()), getGlobalWeightUnit()]);
        if (!active) return;
        setWeightUnit(displayUnit);
        if (profile) {
          setAge(profile.age_years ? String(profile.age_years) : '');
          setHeightUnit(profile.height_unit);
          setWeight(profile.weight_kg ? String(roundToTenth(displayUnit === 'lb' ? profile.weight_kg * 2.2046226218 : profile.weight_kg)) : '');
          setHeight(profile.height_cm ? profile.height_unit === 'ft_in' ? formatFeetAndInches(profile.height_cm) : String(roundToTenth(profile.height_cm)) : '');
          setFormulaFactor(profile.formula_factor);
          setActivityLevel(profile.activity_level);
        }
        if (goal) {
          setSavedGoal(goal);
          setGoalType(goal.goal_type);
          setEnergyTarget(String(Math.round(goal.daily_energy_target_kcal)));
          setTargetTouched(true);
          setMacroMode(goal.macro_mode);
          setProteinPercent(String(goal.protein_percent ?? DEFAULT_MACRO_SPLIT.protein));
          setCarbohydratePercent(String(goal.carbohydrate_percent ?? DEFAULT_MACRO_SPLIT.carbohydrate));
          setFatPercent(String(goal.fat_percent ?? DEFAULT_MACRO_SPLIT.fat));
          setProteinGrams(String(goal.protein_target_g));
          setCarbohydrateGrams(String(goal.carbohydrate_target_g));
          setFatGrams(String(goal.fat_target_g));
        }
      } catch (e) { if (active) setError(e instanceof Error ? e.message : 'Could not load your nutrition profile.'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, []));

  const normalizedProfile = useMemo(() => {
    const ageYears = Number(age);
    const enteredWeight = Number(weight);
    const heightCm = parseHeight(height, heightUnit);
    if (!Number.isInteger(ageYears) || ageYears < 18 || ageYears > 120 || !Number.isFinite(enteredWeight) || enteredWeight <= 0 || !heightCm || !formulaFactor || !activityLevel) return null;
    return {
      age_years: ageYears,
      formula_factor: formulaFactor,
      height_cm: heightCm,
      weight_kg: weightUnit === 'lb' ? enteredWeight / 2.2046226218 : enteredWeight,
      activity_level: activityLevel,
      weight_unit: weightUnit,
      height_unit: heightUnit,
    } satisfies Omit<NutritionProfile, 'id'>;
  }, [age, weight, height, heightUnit, formulaFactor, activityLevel, weightUnit]);

  const estimate = useMemo(() => {
    if (!normalizedProfile) return null;
    try { return calculateTdee({ ageYears: normalizedProfile.age_years, heightCm: normalizedProfile.height_cm!, weightKg: normalizedProfile.weight_kg!, formulaFactor: normalizedProfile.formula_factor!, activityLevel: normalizedProfile.activity_level! }); }
    catch { return null; }
  }, [normalizedProfile]);

  const displayedEnergyTarget = estimate && goalType !== 'custom' && !targetTouched
    ? String(suggestedEnergyTarget(estimate.maintenanceKcal, goalType))
    : energyTarget;

  const macroTargets = useMemo(() => {
    const kcal = Number(displayedEnergyTarget);
    if (!Number.isFinite(kcal) || kcal <= 0) return null;
    try {
      if (macroMode === 'percentage_split') {
        const split = { protein: Number(proteinPercent), carbohydrate: Number(carbohydratePercent), fat: Number(fatPercent) };
        if ([proteinPercent, carbohydratePercent, fatPercent].some((value) => value.trim() === '')) return null;
        return macroTargetsFromSplit(kcal, split);
      }
      const values = [proteinGrams, carbohydrateGrams, fatGrams].map(Number);
      if ([proteinGrams, carbohydrateGrams, fatGrams].some((value) => value.trim() === '') || values.some((value) => value < 0)) return null;
      return manualMacroTargets(values[0], values[1], values[2]);
    } catch { return null; }
  }, [displayedEnergyTarget, macroMode, proteinPercent, carbohydratePercent, fatPercent, proteinGrams, carbohydrateGrams, fatGrams]);

  function chooseGoal(type: NutritionGoalType) {
    setGoalType(type);
    setTargetTouched(false);
    if (estimate && type !== 'custom') setEnergyTarget(String(suggestedEnergyTarget(estimate.maintenanceKcal, type)));
  }

  async function saveGoal() {
    try {
      setSaving(true);
      setError('');
      const userProfile: Omit<NutritionProfile, 'id'> = {
        age_years: Number.isInteger(Number(age)) && Number(age) >= 18 ? Number(age) : null,
        formula_factor: formulaFactor,
        height_cm: parseHeight(height, heightUnit),
        weight_kg: Number.isFinite(Number(weight)) && Number(weight) > 0 ? (weightUnit === 'lb' ? Number(weight) / 2.2046226218 : Number(weight)) : null,
        activity_level: activityLevel,
        weight_unit: weightUnit,
        height_unit: heightUnit,
      };
      const finalEnergyTarget = Number(displayedEnergyTarget);
      if (goalType !== 'custom' && !estimate) throw new Error('Complete age, height, weight, formula factor, and activity to estimate a target. You can choose Custom to enter your own target.');
      if (!Number.isFinite(finalEnergyTarget) || finalEnergyTarget <= 0) throw new Error('Enter a daily calorie target greater than zero.');

      let macros;
      if (macroMode === 'percentage_split') {
        macros = macroTargetsFromSplit(finalEnergyTarget, { protein: Number(proteinPercent), carbohydrate: Number(carbohydratePercent), fat: Number(fatPercent) });
      } else {
        macros = manualMacroTargets(Number(proteinGrams), Number(carbohydrateGrams), Number(fatGrams));
      }
      await saveNutritionProfile(await getDatabase(), userProfile);
      const hasTdeeGoal = estimate && normalizedProfile && goalType !== 'custom';
      const calculationInputs = hasTdeeGoal ? JSON.stringify({
        ageYears: normalizedProfile.age_years,
        heightCm: normalizedProfile.height_cm,
        weightKg: normalizedProfile.weight_kg,
        formulaFactor: normalizedProfile.formula_factor,
        activityLevel: normalizedProfile.activity_level,
        activityMultiplier: estimate.activityMultiplier,
        maintenanceKcal: estimate.maintenanceKcal,
        targetAdjustmentPercent: goalType === 'deficit' ? -10 : goalType === 'surplus' ? 5 : 0,
        userAdjustedTarget: finalEnergyTarget !== suggestedEnergyTarget(estimate.maintenanceKcal, goalType),
      }) : null;
      const timestamp = hasTdeeGoal ? new Date().toISOString() : null;
      await saveNutritionGoal(await getDatabase(), {
        goal_type: goalType,
        daily_energy_target_kcal: Math.round(finalEnergyTarget),
        macro_mode: macros.mode,
        protein_target_g: macros.proteinGrams,
        carbohydrate_target_g: macros.carbohydrateGrams,
        fat_target_g: macros.fatGrams,
        protein_percent: macros.proteinPercent,
        carbohydrate_percent: macros.carbohydratePercent,
        fat_percent: macros.fatPercent,
        starts_on: currentLocalDateKey(),
        source: hasTdeeGoal ? 'tdee_estimate' : 'manual',
        calculation_inputs_json: calculationInputs,
        formula_version: hasTdeeGoal ? estimate.formulaVersion : null,
        activity_factor_version: hasTdeeGoal ? estimate.activityFactorVersion : null,
        estimated_at: timestamp,
      });
      router.back();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save your nutrition goal.'); }
    finally { setSaving(false); }
  }

  return <Screen>
    <Heading eyebrow="ENERGY GOALS" title="TDEE & targets" subtitle="An estimate to help set a starting point. You can use manual targets instead." />
    {error ? <Text style={styles.error}>{error}</Text> : null}
    <Card>
      <Label>CALCULATOR INPUTS</Label>
      <Text style={styles.helper}>The Mifflin–St Jeor formula factor is a calculator setting, separate from gender identity. You can skip it and use a custom target.</Text>
      <Field label="Age (18+)" value={age} onChangeText={setAge} keyboardType="numeric" placeholder="Years" />
      <View style={styles.row}><Field containerStyle={{ flex: 1 }} label={`Weight (${weightUnit})`} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" placeholder={weightUnit === 'kg' ? 'kg' : 'lb'} /><View style={styles.smallPills}>{(['kg', 'lb'] as const).map((unit) => <Text key={unit} accessibilityRole="button" accessibilityState={{ selected: unit === weightUnit }} onPress={() => { if (unit === weightUnit) return; const current = Number(weight); if (Number.isFinite(current) && current > 0) setWeight(String(roundToTenth(unit === 'lb' ? current * 2.2046226218 : current / 2.2046226218))); setWeightUnit(unit); void persistWeightUnit(unit); }} style={[styles.unitPill, weightUnit === unit && styles.selectedPill]}>{unit}</Text>)}</View></View>
      <View style={styles.row}><Field containerStyle={{ flex: 1 }} label={heightUnit === 'cm' ? 'Height (cm)' : 'Height (ft and in)'} value={height} onChangeText={setHeight} keyboardType={heightUnit === 'cm' ? 'decimal-pad' : 'default'} placeholder={heightUnit === 'cm' ? 'cm' : `e.g. 5'8"`} /><View style={styles.smallPills}>{(['cm', 'ft_in'] as const).map((unit) => <Text key={unit} accessibilityRole="button" onPress={() => { if (unit === heightUnit) return; const currentCm = parseHeight(height, heightUnit); if (currentCm) setHeight(unit === 'cm' ? String(roundToTenth(currentCm)) : formatFeetAndInches(currentCm)); setHeightUnit(unit); }} style={[styles.unitPill, heightUnit === unit && styles.selectedPill]}>{unit === 'cm' ? 'cm' : 'ft/in'}</Text>)}</View></View>
      <Label>FORMULA FACTOR</Label>
      <View style={styles.pills}>{([{ value: 'male', label: 'Male equation' }, { value: 'female', label: 'Female equation' }] as const).map((factor) => <Text key={factor.value} accessibilityRole="button" onPress={() => setFormulaFactor(factor.value)} style={[styles.choice, formulaFactor === factor.value && styles.selectedPill]}>{factor.label}</Text>)}</View>
      <Label>ACTIVITY LEVEL</Label>
      {activityLevels.map((activity) => <Text key={activity.value} accessibilityRole="button" onPress={() => setActivityLevel(activity.value)} style={[styles.activity, activityLevel === activity.value && styles.activeActivity]}><Text style={styles.activityName}>{activity.label}</Text><Text style={styles.activityHelp}>{activity.help}</Text></Text>)}
    </Card>

    {estimate ? <Card style={styles.estimateCard}><Label>ESTIMATED DAILY ENERGY</Label><View style={styles.estimateRow}><View><Text style={styles.estimateValue}>{estimate.bmrKcal.toLocaleString()} kcal</Text><Text style={styles.helper}>Resting estimate</Text></View><View><Text style={styles.estimateValue}>{estimate.maintenanceKcal.toLocaleString()} kcal</Text><Text style={styles.helper}>Maintenance TDEE</Text></View></View><Text style={styles.helper}>Activity factor {estimate.activityMultiplier} · estimates can differ from actual needs.</Text></Card> : <Card><Label>TDEE IS OPTIONAL</Label><Text style={styles.helper}>Save a custom calorie goal without completing the calculator inputs.</Text></Card>}

    <Card>
      <Label>DAILY ENERGY TARGET</Label>
      <View style={styles.pills}>{goalTypes.map((item) => <Text key={item.value} accessibilityRole="button" onPress={() => chooseGoal(item.value)} style={[styles.choice, goalType === item.value && styles.selectedPill]}>{item.label}</Text>)}</View>
      {goalType === 'deficit' ? <Text style={styles.helper}>Suggested at 10% below estimated maintenance. Edit the target if needed.</Text> : goalType === 'surplus' ? <Text style={styles.helper}>Suggested at 5% above estimated maintenance. Edit the target if needed.</Text> : null}
      <Field label="Calories per day (kcal)" value={displayedEnergyTarget} onChangeText={(value) => { setTargetTouched(true); setEnergyTarget(value); }} keyboardType="numeric" placeholder="Enter a daily target" />
      {savedGoal ? <Text style={styles.helper}>Your saved goal stays unchanged when calculator inputs change. Save below to start a reviewed goal from {currentLocalDateKey()}.</Text> : null}
    </Card>

    <Card>
      <Label>MACRO TARGETS</Label>
      <View style={styles.pills}><Text accessibilityRole="button" onPress={() => setMacroMode('percentage_split')} style={[styles.choice, macroMode === 'percentage_split' && styles.selectedPill]}>Percent split</Text><Text accessibilityRole="button" onPress={() => { if (macroMode === 'percentage_split' && macroTargets) { setProteinGrams(String(macroTargets.proteinGrams)); setCarbohydrateGrams(String(macroTargets.carbohydrateGrams)); setFatGrams(String(macroTargets.fatGrams)); } setMacroMode('manual_grams'); }} style={[styles.choice, macroMode === 'manual_grams' && styles.selectedPill]}>Manual grams</Text></View>
      {macroMode === 'percentage_split' ? <>
        <Text style={styles.helper}>Protein, carbohydrate, and fat percentages must total 100%. Changing calories updates grams in this mode.</Text>
        <View style={styles.row}><Field containerStyle={{ flex: 1 }} label="Protein %" value={proteinPercent} onChangeText={setProteinPercent} keyboardType="decimal-pad" /><Field containerStyle={{ flex: 1 }} label="Carbohydrate %" value={carbohydratePercent} onChangeText={setCarbohydratePercent} keyboardType="decimal-pad" /><Field containerStyle={{ flex: 1 }} label="Fat %" value={fatPercent} onChangeText={setFatPercent} keyboardType="decimal-pad" /></View>
        {macroTargets ? <Text style={styles.macroResult}>{macroTargets.proteinGrams} g protein · {macroTargets.carbohydrateGrams} g carbs · {macroTargets.fatGrams} g fat</Text> : <Text style={styles.error}>Percentages must total 100.</Text>}
      </> : <>
        <Text style={styles.helper}>Manual gram targets stay fixed when the calorie target changes.</Text>
        <View style={styles.row}><Field containerStyle={{ flex: 1 }} label="Protein (g)" value={proteinGrams} onChangeText={setProteinGrams} keyboardType="decimal-pad" /><Field containerStyle={{ flex: 1 }} label="Carbs (g)" value={carbohydrateGrams} onChangeText={setCarbohydrateGrams} keyboardType="decimal-pad" /><Field containerStyle={{ flex: 1 }} label="Fat (g)" value={fatGrams} onChangeText={setFatGrams} keyboardType="decimal-pad" /></View>
      </>}
    </Card>
    <Text style={styles.disclaimer}>TDEE, calorie targets, and food nutrient values are estimates, not medical guidance. Consult a qualified professional for medical nutrition needs.</Text>
    <Button title={loading ? 'Loading…' : saving ? 'Saving…' : 'Save profile & daily targets'} onPress={() => void saveGoal()} disabled={loading || saving || !macroTargets} />
    <Button title="Done" secondary onPress={() => router.back()} />
  </Screen>;
}

const styles = StyleSheet.create({
  error: { color: theme.danger, fontSize: 12 },
  helper: { color: theme.muted, fontSize: 12, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  smallPills: { flexDirection: 'row', gap: 5, paddingBottom: 3 },
  unitPill: { color: theme.muted, backgroundColor: theme.surfaceRaised, overflow: 'hidden', borderRadius: 9, paddingHorizontal: 9, paddingVertical: 8, fontSize: 12, fontWeight: '700' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  choice: { color: theme.muted, backgroundColor: theme.surfaceRaised, overflow: 'hidden', borderRadius: 10, paddingHorizontal: 11, paddingVertical: 9, fontSize: 12, fontWeight: '700' },
  selectedPill: { color: theme.accent, backgroundColor: theme.accentDark, borderWidth: 1, borderColor: theme.accent },
  activity: { borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceRaised, padding: 10, gap: 3 },
  activeActivity: { borderColor: theme.accent, backgroundColor: theme.accentDark },
  activityName: { color: theme.text, fontWeight: '800' },
  activityHelp: { color: theme.muted, fontSize: 11 },
  estimateCard: { borderColor: '#526C2D' },
  estimateRow: { flexDirection: 'row', justifyContent: 'space-between' },
  estimateValue: { color: theme.text, fontSize: 19, fontWeight: '900' },
  macroResult: { color: theme.accent, fontSize: 12, fontWeight: '700' },
  disclaimer: { color: theme.muted, fontSize: 11, lineHeight: 17, textAlign: 'center' },
});
