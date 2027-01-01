import { useEffect, useState, useCallback } from 'react';
import * as FileSystem from 'expo-file-system/legacy';

export type OnboardingHintKey =
  | 'nav_swipe_v6'
  | 'edge_classmates_v6'
  | 'drawer_add_friend_v6'
  | 'profile_customize_v6';

const HINT_PREFIX = 'blep_hint_';
const memoryCache = new Map<OnboardingHintKey, boolean>();

function getHintPath(key: OnboardingHintKey): string | null {
  if (!FileSystem.documentDirectory) return null;
  return `${FileSystem.documentDirectory}${HINT_PREFIX}${key}.txt`;
}

export async function hasSeenHint(key: OnboardingHintKey): Promise<boolean> {
  if (memoryCache.has(key)) return memoryCache.get(key) === true;
  const path = getHintPath(key);
  if (!path) return false;
  try {
    const info = await FileSystem.getInfoAsync(path);
    const seen = Boolean(info.exists);
    memoryCache.set(key, seen);
    return seen;
  } catch {
    return false;
  }
}

export async function markHintSeen(key: OnboardingHintKey): Promise<void> {
  memoryCache.set(key, true);
  const path = getHintPath(key);
  if (!path) return;
  try {
    await FileSystem.writeAsStringAsync(path, '1');
  } catch {}
}

/**
 * Returns [visible, dismiss] for a 1-time micro-hint.
 * Shows only when `enabled` is true and the user hasn't dismissed it before.
 */
export function useOneTimeHint(
  key: OnboardingHintKey,
  enabled: boolean,
  options?: { delayMs?: number; autoDismissMs?: number }
): [boolean, () => void] {
  const [visible, setVisible] = useState(false);
  const delayMs = options?.delayMs ?? 450;
  const autoDismissMs = options?.autoDismissMs ?? 0;

  const dismiss = useCallback(() => {
    setVisible(false);
    markHintSeen(key).catch(() => {});
  }, [key]);

  useEffect(() => {
    if (!enabled) {
      setVisible(false);
      return;
    }
    let cancelled = false;
    let showTimer: ReturnType<typeof setTimeout> | null = null;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;

    hasSeenHint(key).then((seen) => {
      if (cancelled || seen) return;
      showTimer = setTimeout(() => {
        if (cancelled) return;
        setVisible(true);
        if (autoDismissMs > 0) {
          hideTimer = setTimeout(() => {
            if (!cancelled) {
              setVisible(false);
              markHintSeen(key).catch(() => {});
            }
          }, autoDismissMs);
        }
      }, delayMs);
    });

    return () => {
      cancelled = true;
      if (showTimer) clearTimeout(showTimer);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, [key, enabled, delayMs, autoDismissMs]);

  return [visible, dismiss];
}
