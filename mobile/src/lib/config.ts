import Constants from 'expo-constants';

// Server the app talks to. Override for local testing with
// EXPO_PUBLIC_API_BASE=http://<your-mac-ip>:3000 npx expo start
export const API_BASE: string =
  process.env.EXPO_PUBLIC_API_BASE ||
  (Constants.expoConfig?.extra as { apiBase?: string } | undefined)?.apiBase ||
  'https://mtdbuddy.com';

export const WEB_BASE = 'https://mtdbuddy.com';
export const APP_VERSION = Constants.expoConfig?.version ?? '0.1.0';
