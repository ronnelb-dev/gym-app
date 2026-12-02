import { useCallback, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, StyleSheet, Text, TextInput } from 'react-native';

import { Button, Heading, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { parseExerciseStringArray } from '@/lib/exerciseChoices';
import { createCustomExercise, getCustomExercise, updateCustomExercise } from '@/lib/workouts';

export default function CustomExerciseScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [name, setName] = useState('');
  const [primary, setPrimary] = useState('');
  const [secondary, setSecondary] = useState('');
  const [equipment, setEquipment] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [rest, setRest] = useState('');
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    if (!id) return;
    const exercise = await getCustomExercise(id);
    if (!exercise) { Alert.alert('Exercise unavailable', 'This custom exercise was removed.'); router.back(); return; }
    setName(exercise.name);
    setPrimary(parseExerciseStringArray(exercise.primary_muscles_json)[0] ?? '');
    setSecondary(parseExerciseStringArray(exercise.secondary_muscles_json).join(', '));
    setEquipment(parseExerciseStringArray(exercise.equipment_json).join(', '));
    setDescription(exercise.description ?? '');
    setCategory(exercise.movement_category ?? '');
    setRest(exercise.rest_seconds_override == null ? '' : String(exercise.rest_seconds_override));
  }, [id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  async function save() {
    const seconds = rest.trim() ? Number(rest) : null;
    if (seconds !== null && (!Number.isInteger(seconds) || seconds < 15 || seconds > 900)) { Alert.alert('Invalid rest time', 'Use a whole number from 15 to 900 seconds.'); return; }
    try {
      setSaving(true);
      const input = { name, primaryMuscle: primary, equipment, secondaryMuscles: secondary.split(',').map((v) => v.trim()).filter(Boolean), description, movementCategory: category, restSecondsOverride: seconds };
      if (id) await updateCustomExercise(id, input); else await createCustomExercise(input);
      router.back();
    } catch (e) { Alert.alert('Could not save exercise', e instanceof Error ? e.message : 'Try again.'); }
    finally { setSaving(false); }
  }
  const field = (value: string, set: (v: string) => void, placeholder: string, multiline = false) => <TextInput value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor={theme.muted} multiline={multiline} style={[styles.input, multiline && styles.multiline]} />;
  return <Screen>
    <Heading eyebrow="OFFLINE EXERCISE LIBRARY" title={id ? 'Edit custom exercise' : 'Create custom exercise'} subtitle="Your movement and notes stay on this device." />
    {field(name, setName, 'Exercise name')}
    {field(primary, setPrimary, 'Primary muscle group')}
    {field(secondary, setSecondary, 'Secondary muscles, comma separated')}
    {field(equipment, setEquipment, 'Equipment (use Bodyweight if needed)')}
    {field(category, setCategory, 'Movement category (optional)')}
    {field(description, setDescription, 'Form cues and description', true)}
    <Text style={styles.label}>DEFAULT REST OVERRIDE · OPTIONAL</Text>
    {field(rest, setRest, 'Seconds · 15–900')}
    <Button title={saving ? 'Saving…' : 'Save custom exercise'} disabled={saving} onPress={() => void save()} />
  </Screen>;
}

const styles = StyleSheet.create({ input: { minHeight: 50, borderRadius: 15, paddingHorizontal: 15, backgroundColor: theme.surfaceRaised, color: theme.text, borderColor: theme.border, borderWidth: 1, marginBottom: 8 }, multiline: { minHeight: 100, paddingTop: 13, textAlignVertical: 'top' }, label: { color: theme.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: -3 } });
