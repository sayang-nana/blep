import { Platform } from 'react-native';
import * as ExpoHaptics from 'expo-haptics';

/**
 * Crash-proof wrapper around expo-haptics.
 * Prevents "Uncaught (in promise): The method or property Haptic.impactAsync is not available on android"
 * on devices or development builds where native haptic modules are unlinked or unsupported.
 */
export const Haptics = {
  ImpactFeedbackStyle: ExpoHaptics.ImpactFeedbackStyle,
  NotificationFeedbackType: ExpoHaptics.NotificationFeedbackType,
  impactAsync: async (
    style: ExpoHaptics.ImpactFeedbackStyle = ExpoHaptics.ImpactFeedbackStyle.Light
  ): Promise<void> => {
    try {
      if (Platform.OS === 'web') return;
      await ExpoHaptics.impactAsync?.(style)?.catch(() => {});
    } catch {
      // safely ignore
    }
  },
  notificationAsync: async (
    type: ExpoHaptics.NotificationFeedbackType = ExpoHaptics.NotificationFeedbackType.Success
  ): Promise<void> => {
    try {
      if (Platform.OS === 'web') return;
      await ExpoHaptics.notificationAsync?.(type)?.catch(() => {});
    } catch {
      // safely ignore
    }
  },
  selectionAsync: async (): Promise<void> => {
    try {
      if (Platform.OS === 'web') return;
      await ExpoHaptics.selectionAsync?.()?.catch(() => {});
    } catch {
      // safely ignore
    }
  },
};

export const safeHaptics = {
  impactLight: () => {
    Haptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Light).catch(() => {});
  },
  impactMedium: () => {
    Haptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Medium).catch(() => {});
  },
  impactHeavy: () => {
    Haptics.impactAsync(ExpoHaptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  },
  selection: () => {
    Haptics.selectionAsync().catch(() => {});
  },
  success: () => {
    Haptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Success).catch(() => {});
  },
  warning: () => {
    Haptics.notificationAsync(ExpoHaptics.NotificationFeedbackType.Warning).catch(() => {});
  },
};

export default Haptics;
