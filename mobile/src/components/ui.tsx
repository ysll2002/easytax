import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { colors, radius, space } from '@/lib/theme';

export function Screen({ children, scroll = true, refreshControl }: { children: ReactNode; scroll?: boolean; refreshControl?: React.ReactElement<any> }) {
  if (!scroll) return <View style={s.screen}>{children}</View>;
  return (
    <ScrollView style={s.screenBg} contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
      {children}
    </ScrollView>
  );
}

export function H1({ children }: { children: ReactNode }) { return <Text style={s.h1} accessibilityRole="header">{children}</Text>; }
export function H2({ children }: { children: ReactNode }) { return <Text style={s.h2} accessibilityRole="header">{children}</Text>; }
export function P({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: object }) {
  return <Text style={[s.p, muted && { color: colors.muted }, style]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Button({ title, onPress, variant = 'primary', loading, disabled }: {
  title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger'; loading?: boolean; disabled?: boolean;
}) {
  const bg = variant === 'primary' ? colors.ink : variant === 'danger' ? colors.red : 'transparent';
  const fg = variant === 'secondary' ? colors.ink : colors.bg;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading) }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        variant === 'secondary' && { borderWidth: 1.5, borderColor: colors.ink },
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  return (
    <View style={{ marginBottom: space(4) }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor="#A39A8C" style={[s.input, error ? { borderColor: colors.red } : null]} accessibilityLabel={label} {...props} />
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  );
}

export function Banner({ tone = 'info', children }: { tone?: 'info' | 'error' | 'success'; children: ReactNode }) {
  const map = { info: [colors.accentSoft, colors.ink], error: [colors.redSoft, colors.red], success: [colors.greenSoft, colors.green] } as const;
  return <View style={[s.banner, { backgroundColor: map[tone][0] }]}><Text style={{ color: map[tone][1], fontSize: 14, lineHeight: 20 }}>{children}</Text></View>;
}

export function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={[s.p, { flex: 1, color: strong ? colors.ink : colors.muted, fontWeight: strong ? '600' : '400' }]}>{label}</Text>
      <Text style={[s.p, { fontWeight: strong ? '700' : '500', fontVariant: ['tabular-nums'] }]}>{value}</Text>
    </View>
  );
}

export function Loading() {
  return <View style={{ padding: space(10), alignItems: 'center' }}><ActivityIndicator color={colors.accent} /></View>;
}

export function Disclaimer() {
  return <P muted style={{ fontSize: 12, marginTop: space(6), textAlign: 'center' }}>General information, not tax advice. MTD Buddy is HMRC recognised software.</P>;
}

const s = StyleSheet.create({
  screenBg: { flex: 1, backgroundColor: colors.bg },
  screen: { padding: space(4), paddingBottom: space(12), backgroundColor: colors.bg, flexGrow: 1 },
  h1: { fontSize: 28, fontWeight: '700', color: colors.ink, marginBottom: space(2), fontFamily: 'Georgia' },
  h2: { fontSize: 18, fontWeight: '700', color: colors.ink, marginBottom: space(2) },
  p: { fontSize: 15, lineHeight: 22, color: colors.ink },
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: space(4), marginBottom: space(3), borderWidth: 1, borderColor: colors.line },
  btn: { minHeight: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(5), marginTop: space(2) },
  btnText: { fontSize: 16, fontWeight: '600' },
  label: { fontSize: 14, fontWeight: '600', color: colors.ink, marginBottom: space(1.5) },
  input: { minHeight: 48, borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.sm, paddingHorizontal: space(3), fontSize: 16, color: colors.ink, backgroundColor: colors.card },
  error: { color: colors.red, fontSize: 13, marginTop: space(1) },
  banner: { borderRadius: radius.sm, padding: space(3), marginBottom: space(3) },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space(1.5) },
});
