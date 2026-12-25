export interface NativePushStatus {
  supported: boolean;
  permissionGranted: boolean;
  serviceRunning: boolean;
  enabled: boolean;
  ignoringBatteryOptimizations: boolean;
  serverUrl: string;
}

interface LuminaAlertPushPlugin {
  startService(options: { serverUrl?: string }): Promise<NativePushStatus & { ok: boolean; error?: string }>;
  stopService(): Promise<NativePushStatus & { ok: boolean }>;
  getStatus(): Promise<NativePushStatus>;
  openBatterySettings(): Promise<{ ok: boolean }>;
  openNotificationSettings(): Promise<{ ok: boolean }>;
  testLocalNotification(options?: { title?: string; message?: string }): Promise<{ ok: boolean }>;
}

function getPlugin(): LuminaAlertPushPlugin | null {
  const cap = (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: { LuminaAlertPush?: LuminaAlertPushPlugin };
      };
    }
  ).Capacitor;

  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.LuminaAlertPush ?? null;
}

export function isNativeAndroidPushSupported(): boolean {
  return getPlugin() !== null;
}

export async function getNativePushStatus(): Promise<NativePushStatus> {
  const plugin = getPlugin();
  if (!plugin) {
    return {
      supported: false,
      permissionGranted: false,
      serviceRunning: false,
      enabled: false,
      ignoringBatteryOptimizations: false,
      serverUrl: '',
    };
  }
  try {
    return await plugin.getStatus();
  } catch {
    return {
      supported: false,
      permissionGranted: false,
      serviceRunning: false,
      enabled: false,
      ignoringBatteryOptimizations: false,
      serverUrl: '',
    };
  }
}

export async function startNativePushService(serverUrl?: string): Promise<NativePushStatus & { ok: boolean }> {
  const plugin = getPlugin();
  if (!plugin) {
    return {
      ok: false,
      supported: false,
      permissionGranted: false,
      serviceRunning: false,
      enabled: false,
      ignoringBatteryOptimizations: false,
      serverUrl: '',
    };
  }
  return plugin.startService({ serverUrl });
}

export async function stopNativePushService(): Promise<NativePushStatus & { ok: boolean }> {
  const plugin = getPlugin();
  if (!plugin) {
    return {
      ok: false,
      supported: false,
      permissionGranted: false,
      serviceRunning: false,
      enabled: false,
      ignoringBatteryOptimizations: false,
      serverUrl: '',
    };
  }
  return plugin.stopService();
}

export async function openAndroidBatterySettings(): Promise<void> {
  await getPlugin()?.openBatterySettings();
}

export async function openAndroidNotificationSettings(): Promise<void> {
  await getPlugin()?.openNotificationSettings();
}

export async function testNativeLocalNotification(): Promise<boolean> {
  const plugin = getPlugin();
  if (!plugin) return false;
  const res = await plugin.testLocalNotification();
  return Boolean(res?.ok);
}
