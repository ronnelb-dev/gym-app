import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { Button, Card, Heading, Label, Screen } from '@/components/AppUI';
import { theme } from '@/constants/theme';
import { getDatabase } from '@/lib/database';
import { deleteCustomFood, listFavoriteFoods, listRecentFoods, searchFoods, setFoodFavorite, type Food } from '@/lib/nutritionRepository';
import { displayNutrientAmount } from '@/lib/nutritionRules';

type ListMode = 'search' | 'recent' | 'favorites';

export default function FoodSearchScreen() {
  const { date, meal } = useLocalSearchParams<{ date?: string; meal?: string }>();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<ListMode>('search');
  const [foods, setFoods] = useState<Food[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      setLoading(true);
      const db = await getDatabase();
      const result = mode === 'recent' ? await listRecentFoods(db) : mode === 'favorites' ? await listFavoriteFoods(db) : await searchFoods(db, query);
      setFoods(result);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not search foods.'); }
    finally { setLoading(false); }
  }, [mode, query]);
  useEffect(() => { const timer = setTimeout(() => { void load(); }, 120); return () => clearTimeout(timer); }, [load]);

  function choose(food: Food) {
    router.push({ pathname: '/food/log', params: { foodId: food.id, date: date ?? '', meal: meal ?? 'snack' } });
  }

  async function toggleFavorite(food: Food) {
    const db = await getDatabase();
    await setFoodFavorite(db, food.id, !food.is_favorite);
    await load();
  }

  function confirmDelete(food: Food) {
    Alert.alert('Delete custom food?', `${food.name} will be removed from search. Existing diary entries will keep their saved nutrition.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => {
        void (async () => {
          const db = await getDatabase();
          await deleteCustomFood(db, food.id);
          await load();
        })().catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not delete this food.'));
      } },
    ]);
  }

  return <Screen scroll={false}>
    <View style={styles.page}>
      <Heading eyebrow="FOOD DIARY" title="Add food" subtitle="Search the catalog or use a recent food." />
      <TextInput autoFocus value={query} onChangeText={(value) => { setQuery(value); if (mode !== 'search') setMode('search'); }} placeholder="Search foods" placeholderTextColor={theme.muted} style={styles.search} returnKeyType="search" />
      <View style={styles.filters}>{(['search', 'recent', 'favorites'] as const).map((item) => <Pressable key={item} accessibilityRole="button" onPress={() => setMode(item)} style={[styles.filter, mode === item && styles.selectedFilter]}><Text style={[styles.filterText, mode === item && styles.selectedFilterText]}>{item === 'search' ? 'Catalog' : item[0].toUpperCase() + item.slice(1)}</Text></Pressable>)}</View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={foods}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Card><Label>{loading ? 'LOADING' : 'NO MATCHES'}</Label><Text style={styles.empty}>{loading ? 'Preparing offline foods…' : 'Try another search or create a custom food.'}</Text>{!loading && <Button title="Create a custom food" secondary onPress={() => router.push('/food/custom')} />}</Card>}
        renderItem={({ item }) => {
          const energy = item.nutrients.find((nutrient) => nutrient.key === 'energy_kcal');
          const protein = item.nutrients.find((nutrient) => nutrient.key === 'protein_g');
          return <Card style={styles.foodCard}>
            <Pressable style={styles.foodTap} onPress={() => choose(item)}>
              <Text style={styles.foodTitle}>{item.name}</Text>
              <Text style={styles.meta}>{energy ? `${displayNutrientAmount({ key: energy.key, amount: energy.amount, unit: energy.unit })} kcal` : 'Calories unavailable'} · {protein ? `${protein.amount} g protein` : 'Protein unavailable'} per 100 g{item.brand ? ` · ${item.brand}` : ''}</Text>
            </Pressable>
            {item.is_custom ? <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${item.name}`} onPress={() => confirmDelete(item)} style={styles.favorite}><Text style={styles.deleteMark}>×</Text></Pressable> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={item.is_favorite ? 'Remove from favorites' : 'Add to favorites'} onPress={() => void toggleFavorite(item)} style={styles.favorite}><Text style={[styles.star, item.is_favorite === 1 && styles.activeStar]}>{item.is_favorite ? '★' : '☆'}</Text></Pressable>
          </Card>;
        }}
      />
      <Pressable accessibilityRole="button" onPress={() => router.push('/food/custom')} style={styles.customLink}><Text style={styles.link}>+ Create a custom food</Text></Pressable>
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, gap: 10 },
  search: { minHeight: 50, paddingHorizontal: 15, borderRadius: 15, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface, color: theme.text, fontSize: 16 },
  filters: { flexDirection: 'row', gap: 8 },
  filter: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, backgroundColor: theme.surfaceRaised },
  selectedFilter: { backgroundColor: theme.accentDark, borderColor: theme.accent, borderWidth: 1 },
  filterText: { color: theme.muted, fontSize: 12, fontWeight: '700' },
  selectedFilterText: { color: theme.accent },
  list: { gap: 8, paddingBottom: 4 },
  foodCard: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 13 },
  foodTap: { flex: 1, gap: 5 },
  foodTitle: { color: theme.text, fontSize: 14, fontWeight: '800' },
  meta: { color: theme.muted, fontSize: 11, lineHeight: 16 },
  favorite: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  star: { color: theme.muted, fontSize: 24 },
  activeStar: { color: theme.accent },
  deleteMark: { color: theme.danger, fontSize: 24, fontWeight: '700' },
  empty: { color: theme.muted, fontSize: 13 },
  customLink: { alignItems: 'center', paddingVertical: 7 },
  link: { color: theme.accent, fontWeight: '800' },
  error: { color: theme.danger },
});
