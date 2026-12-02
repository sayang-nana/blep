import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

export const SUPABASE_URL = 'https://kidmmwwumjcccvhtxish.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_DW1ve67wVjclCA7E8eSJ-g_lS48thOV';

const memoryStorage = new Map<string, string>();

const sanitizeKey = (key: string) => key.replace(/[^a-zA-Z0-9._-]/g, '_');

const persistentAuthStorage = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          return window.localStorage.getItem(key);
        }
      } catch {}
      return memoryStorage.get(key) ?? null;
    }
    try {
      if (FileSystem.documentDirectory) {
        const fileUri = `${FileSystem.documentDirectory}auth_${sanitizeKey(key)}.json`;
        const info = await FileSystem.getInfoAsync(fileUri);
        if (info.exists) {
          return await FileSystem.readAsStringAsync(fileUri);
        }
      }
    } catch {}
    return memoryStorage.get(key) ?? null;
  },
  setItem: async (key: string, value: string): Promise<void> => {
    memoryStorage.set(key, value);
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(key, value);
        }
      } catch {}
      return;
    }
    try {
      if (FileSystem.documentDirectory) {
        const fileUri = `${FileSystem.documentDirectory}auth_${sanitizeKey(key)}.json`;
        await FileSystem.writeAsStringAsync(fileUri, value);
      }
    } catch {}
  },
  removeItem: async (key: string): Promise<void> => {
    memoryStorage.delete(key);
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(key);
        }
      } catch {}
      return;
    }
    try {
      if (FileSystem.documentDirectory) {
        const fileUri = `${FileSystem.documentDirectory}auth_${sanitizeKey(key)}.json`;
        await FileSystem.deleteAsync(fileUri, { idempotent: true });
      }
    } catch {}
  },
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: persistentAuthStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
