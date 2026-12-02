import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { Button, Card, Field, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getDatabase } from '@/lib/database';
import { getFood, saveCustomFood, type Food } from '@/lib/nutritionRepository';

const nutrientFields = [
  { key: 'energy_kcal', label: 'Calories (kcal)' },
  { key: 'protein_g', label: 'Protein (g)' },
  { key: 'carbohydrate_g', label: 'Carbohydrate (g)' },
  { key: 'fat_g', label: 'Fat (g)' },
  { key: 'fiber_g', label: 'Fiber (g)' },
  { key: 'sugar_g', label: 'Sugar (g)' },
  { key: 'sodium_mg', label: 'Sodium (mg)' },
  { key: 'saturated_fat_g', label: 'Saturated fat (g)' },
  { key: 'cholesterol_mg', label: 'Cholesterol (mg)' },
  { key: 'calcium_mg', label: 'Calcium (mg)' },
  { key: 'iron_mg', label: 'Iron (mg)' },
  { key: 'magnesium_mg', label: 'Magnesium (mg)' },
  { key: 'phosphorus_mg', label: 'Phosphorus (mg)' },
  { key: 'potassium_mg', label: 'Potassium (mg)' },
  { key: 'zinc_mg', label: 'Zinc (mg)' },
  { key: 'vitamin_c_mg', label: 'Vitamin C (mg)' },
  { key: 'caffeine_mg', label: 'Caffeine (mg)' },
] as const;

export default function CustomFoodScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [servingDescription, setServingDescription] = useState('');
  const [values, setValues] = useState<Record<string, string>>({ energy_kcal: '' });
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    let active = true;
    void getDatabase().then((db) => getFood(db, id)).then((food: Food | null) => {
      if (!active) return;
      if (!food || food.source !== 'custom') throw new Error('Only custom foods can be edited.');
      setName(food.name);
      setBrand(food.brand ?? '');
      setServingDescription(food.serving_description ?? '');
      setValues(Object.fromEntries(food.nutrients.map((item) => [item.key, String(item.amountPer100g)])));
    }).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load this custom food.')).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  async function save() {
    try {
      setSaving(true);
      setError('');
      const nutrientsPer100g: Record<string, number> = {};
      for (const field of nutrientFields) {
        const value = values[field.key]?.trim();
        if (value === undefined || value === '') continue;
        const amount = Number(value);
        if (!Number.isFinite(amount) || amount < 0) throw new Error(`${field.label} must be zero or greater.`);
        nutrientsPer100g[field.key] = amount;
      }
      await saveCustomFood(await getDatabase(), { id, name, brand, servingDescription, nutrientsPer100g });
      router.back();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save this custom food.'); }
    finally { setSaving(false); }
  }

  return <Screen>
    <Heading eyebrow="OFFLINE FOOD CATALOG" title={id ? 'Edit custom food' : 'Create custom food'} subtitle="Enter nutrition values per 100 grams from the package or another source." />
    {error ? <Text style={styles.error}>{error}</Text> : null}
    <Card>
      <Field label="Food name" value={name} onChangeText={setName} placeholder="e.g. Homemade chicken adobo" />
      <Field label="Brand or source note (optional)" value={brand} onChangeText={setBrand} placeholder="Brand, recipe, or source" />
      <Field label="Serving description (optional)" value={servingDescription} onChangeText={setServingDescription} placeholder="1 piece · weighed in grams" />
    </Card>
    <Card>
      <Label>NUTRIENTS PER 100 G</Label>
      <Text style={styles.note}>Calories are required. Leave unknown nutrients blank; zero means the food contains none of that nutrient.</Text>
      {nutrientFields.map((field) => <Field key={field.key} label={field.label} value={values[field.key] ?? ''} onChangeText={(value) => setValues((current) => ({ ...current, [field.key]: value }))} keyboardType="decimal-pad" placeholder={field.key === 'energy_kcal' ? 'Required' : 'Optional'} />)}
    </Card>
    <Text style={styles.note}>Saved values stay on this device. Existing food logs keep their original nutrient snapshots when this food is edited.</Text>
    <Button title={loading ? 'Loading…' : saving ? 'Saving…' : id ? 'Save food changes' : 'Save custom food'} onPress={() => void save()} disabled={loading || saving} />
  </Screen>;
}

const styles = StyleSheet.create({
  error: { color: theme.danger },
  note: { color: theme.muted, fontSize: 12, lineHeight: 18 },
});
