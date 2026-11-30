import { Stack } from 'expo-router';
import { colors } from '@/lib/theme';

export default function AuthLayout() {
  return <Stack screenOptions={{ headerTintColor: colors.ink, headerStyle: { backgroundColor: colors.bg }, headerShadowVisible: false, headerTitle: '', contentStyle: { backgroundColor: colors.bg } }}>
    <Stack.Screen name="welcome" options={{ headerShown: false }} />
  </Stack>;
}
