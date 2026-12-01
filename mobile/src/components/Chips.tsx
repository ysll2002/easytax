import { Pressable, ScrollView, Text } from 'react-native';
import { colors, radius, space } from '@/lib/theme';

export function Chips<T extends string>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: space(3), flexGrow: 0 }} contentContainerStyle={{ gap: space(2) }}>
      {options.map(o => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(o.key)}
            style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: space(3.5), borderRadius: radius.lg, backgroundColor: on ? colors.ink : colors.card, borderWidth: 1, borderColor: on ? colors.ink : colors.line }}>
            <Text style={{ color: on ? colors.bg : colors.ink, fontWeight: '600', fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
