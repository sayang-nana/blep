import { useState, useEffect } from 'react';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

const CACHE_DIR = `${FileSystem.cacheDirectory}sparks_media_cache/`;
const memoryCache = new Map<string, string>();
const activeDownloads = new Map<string, Promise<string>>();

let dirChecked = false;
async function ensureCacheDir(): Promise<void> {
  if (dirChecked || Platform.OS === 'web') return;
  try {
    const info = await FileSystem.getInfoAsync(CACHE_DIR);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
    }
    dirChecked = true;
  } catch (err) {
    console.warn('Failed to initialize sparks_media_cache directory:', err);
  }
}

/**
 * Deterministic hash for remote URL to produce safe local filename
 */
function hashUrlToFilename(url: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    hash = (hash << 5) - hash + url.charCodeAt(i);
    hash |= 0;
  }
  const cleanExt = url.split('?')[0].split('.').pop()?.toLowerCase() || 'jpg';
  const ext = ['mp4', 'mov', 'png', 'jpg', 'jpeg', 'webm'].includes(cleanExt) ? cleanExt : 'jpg';
  return `cached_${Math.abs(hash)}_${url.length}.${ext}`;
}

/**
 * Returns a local cached file:// URI for a remote asset (video or photo).
 * Downloads once and serves locally from device disk forever (0 egress bandwidth).
 */
export async function getCachedMediaUri(remoteUri?: string): Promise<string | undefined> {
  if (!remoteUri || typeof remoteUri !== 'string') return undefined;

  // Local device paths don't need caching
  if (
    remoteUri.startsWith('file://') ||
    remoteUri.startsWith('content://') ||
    remoteUri.startsWith('ph://') ||
    remoteUri.startsWith('blob:') ||
    Platform.OS === 'web'
  ) {
    return remoteUri;
  }

  // Check in-memory index
  if (memoryCache.has(remoteUri)) {
    return memoryCache.get(remoteUri)!;
  }

  // Deduplicate in-flight downloads for the same URL
  if (activeDownloads.has(remoteUri)) {
    return activeDownloads.get(remoteUri)!;
  }

  const downloadPromise = (async () => {
    try {
      await ensureCacheDir();
      const filename = hashUrlToFilename(remoteUri);
      const localFilePath = `${CACHE_DIR}${filename}`;

      // Check if file already exists on device disk
      const fileInfo = await FileSystem.getInfoAsync(localFilePath);
      if (fileInfo.exists && (fileInfo as any).size > 0) {
        memoryCache.set(remoteUri, localFilePath);
        return localFilePath;
      }

      // Download from Supabase CDN once
      const downloadResult = await FileSystem.downloadAsync(remoteUri, localFilePath);
      if (downloadResult && downloadResult.status === 200) {
        memoryCache.set(remoteUri, downloadResult.uri);
        return downloadResult.uri;
      }
    } catch (err) {
      console.warn('Media caching error, falling back to remote URL:', err);
    } finally {
      activeDownloads.delete(remoteUri);
    }
    return remoteUri;
  })();

  activeDownloads.set(remoteUri, downloadPromise);
  return downloadPromise;
}

/**
 * React hook to retrieve cached local URI.
 * Resolves synchronously if already cached (0ms delay, no buffering, no re-downloading).
 */
export function useCachedMediaUri(remoteUri?: string): string | undefined {
  const [cachedUri, setCachedUri] = useState<string | undefined>(() => {
    if (!remoteUri) return undefined;
    if (
      remoteUri.startsWith('file://') ||
      remoteUri.startsWith('content://') ||
      remoteUri.startsWith('ph://') ||
      remoteUri.startsWith('blob:') ||
      Platform.OS === 'web'
    ) {
      return remoteUri;
    }
    return memoryCache.get(remoteUri) || remoteUri;
  });

  useEffect(() => {
    if (!remoteUri) {
      setCachedUri(undefined);
      return;
    }

    if (
      remoteUri.startsWith('file://') ||
      remoteUri.startsWith('content://') ||
      remoteUri.startsWith('ph://') ||
      remoteUri.startsWith('blob:') ||
      Platform.OS === 'web'
    ) {
      setCachedUri(remoteUri);
      return;
    }

    if (memoryCache.has(remoteUri)) {
      setCachedUri(memoryCache.get(remoteUri));
      return;
    }

    let isMounted = true;
    getCachedMediaUri(remoteUri).then((resolved) => {
      if (isMounted && resolved) {
        setCachedUri(resolved);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [remoteUri]);

  return cachedUri;
}

/**
 * Removes a deleted post's file from local disk cache and memory cache
 */
export async function deleteCachedMedia(remoteUri?: string): Promise<void> {
  if (!remoteUri || Platform.OS === 'web') return;
  try {
    const filename = hashUrlToFilename(remoteUri);
    const localFilePath = `${CACHE_DIR}${filename}`;
    memoryCache.delete(remoteUri);
    const info = await FileSystem.getInfoAsync(localFilePath);
    if (info.exists) {
      await FileSystem.deleteAsync(localFilePath, { idempotent: true });
    }
  } catch (err) {
    console.warn('Failed to delete cached media file:', err);
  }
}

/**
 * Clear entire media cache to free disk space
 */
export async function clearMediaCache(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    memoryCache.clear();
    const info = await FileSystem.getInfoAsync(CACHE_DIR);
    if (info.exists) {
      await FileSystem.deleteAsync(CACHE_DIR, { idempotent: true });
      dirChecked = false;
    }
  } catch (err) {
    console.warn('Failed to clear media cache:', err);
  }
}
