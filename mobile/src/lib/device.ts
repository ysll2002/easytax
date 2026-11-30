import { Dimensions, PixelRatio, Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { APP_VERSION } from './config';

// Device data for HMRC's fraud prevention headers (connection method
// MOBILE_APP_VIA_SERVER). The server turns this into the Gov-Client-* headers;
// see lib/hmrc.ts mobileFraudHeaders(). Collected fresh before every request,
// as HMRC requires for local IPs.

const DEVICE_ID_KEY = 'mtdbuddy.deviceId';
let deviceId: string | null = null;

async function getDeviceId(): Promise<string> {
  if (deviceId) return deviceId;
  let id = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (!id) {
    id = Crypto.randomUUID();
    await SecureStore.setItemAsync(DEVICE_ID_KEY, id);
  }
  deviceId = id;
  return id;
}

function timezone(): string {
  const offset = -new Date().getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const h = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
  const m = String(Math.abs(offset) % 60).padStart(2, '0');
  return `UTC${sign}${h}:${m}`;
}

export async function collectDevice() {
  const screen = Dimensions.get('screen');
  const win = Dimensions.get('window');
  const scale = PixelRatio.get();
  let localIp = '';
  try { localIp = await Network.getIpAddressAsync(); } catch { /* offline */ }
  const localIpsTimestamp = new Date().toISOString();
  return {
    deviceId: await getDeviceId(),
    osFamily: Platform.OS === 'ios' ? 'iOS' : 'Android',
    osVersion: String(Device.osVersion ?? Platform.Version ?? ''),
    manufacturer: Device.manufacturer ?? (Platform.OS === 'ios' ? 'Apple' : ''),
    model: Device.modelId ?? Device.modelName ?? '',
    screens: [{
      width: Math.round(screen.width * scale),
      height: Math.round(screen.height * scale),
      scale,
      colourDepth: 24,
    }],
    window: { width: Math.round(win.width * scale), height: Math.round(win.height * scale) },
    timezone: timezone(),
    localIps: localIp && localIp !== '0.0.0.0' ? [localIp] : [],
    localIpsTimestamp,
    appVersion: APP_VERSION,
  };
}
