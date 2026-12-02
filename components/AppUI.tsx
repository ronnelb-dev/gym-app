import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { theme } from '@/constants/theme';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={styles.screen}>{children}</View>;
  return <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}

export function Heading({ eyebrow, title, subtitle }: { eyebrow?: string; title: string; subtitle?: string }) {
  return <View style={styles.heading}>{eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}<Text style={styles.title}>{title}</Text>{subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}</View>;
}

export function Button({ title, onPress, secondary = false, disabled = false }: { title: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.buttonSecondary, disabled && { opacity: 0.45 }]}><Text style={[styles.buttonText, secondary && styles.buttonTextSecondary]}>{title}</Text></Pressable>;
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Field({ label, value, onChangeText, keyboardType = 'default', placeholder, containerStyle }: { label: string; value: string; onChangeText: (value: string) => void; keyboardType?: 'default' | 'numeric' | 'decimal-pad'; placeholder?: string; containerStyle?: object }) {
  return <View style={[styles.field, containerStyle]}><Text style={styles.fieldLabel}>{label}</Text><TextInput value={value} onChangeText={onChangeText} keyboardType={keyboardType} placeholder={placeholder} placeholderTextColor={theme.muted} style={styles.input} /></View>;
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return <Card><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.subtitle}>{body}</Text></Card>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  content: { padding: 20, paddingBottom: 36, gap: 12 },
  heading: { marginTop: 8, marginBottom: 8, gap: 5 },
  eyebrow: { color: theme.accent, letterSpacing: 1.6, fontSize: 11, fontWeight: '800' },
  title: { color: theme.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: theme.muted, fontSize: 14, lineHeight: 21 },
  card: { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 20, padding: 16, gap: 10 },
  button: { minHeight: 52, borderRadius: 16, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonSecondary: { backgroundColor: theme.surfaceRaised, borderColor: theme.border, borderWidth: 1 },
  buttonText: { color: '#17200C', fontWeight: '800', fontSize: 15 },
  buttonTextSecondary: { color: theme.text },
  label: { color: theme.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1.3 },
  field: { gap: 7 },
  fieldLabel: { color: theme.muted, fontSize: 12, fontWeight: '700' },
  input: { minHeight: 48, paddingHorizontal: 13, borderRadius: 13, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surfaceRaised, color: theme.text, fontSize: 16 },
  emptyTitle: { color: theme.text, fontSize: 16, fontWeight: '800' },
});
