import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router';
import { theme } from '@/constants/theme';

const icons = { index: 'house.fill', two: 'dumbbell.fill', food: 'fork.knife', progress: 'chart.bar.fill', profile: 'person.crop.circle' } as const;

export default function TabLayout() {
  return <Tabs screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: theme.accent,
    tabBarInactiveTintColor: theme.muted,
    tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.border, height: 64, paddingTop: 7, paddingBottom: 8 },
    tabBarLabelStyle: { fontSize: 10, fontWeight: '700' },
    sceneStyle: { backgroundColor: theme.background },
  }}>
    {(['index', 'two', 'food', 'progress', 'profile'] as const).map((name) => <Tabs.Screen key={name} name={name} options={{
      title: ({ index: 'Today', two: 'Train', food: 'Food', progress: 'Progress', profile: 'Profile' } as const)[name],
      tabBarIcon: ({ color, size }) => <SymbolView name={{ ios: icons[name], android: 'fitness_center', web: 'circle' }} tintColor={color} size={size} />,
    }} />)}
  </Tabs>;
}
