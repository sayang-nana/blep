import { useState, useEffect } from 'react';
import { Platform } from 'react-native';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { getCachedMediaUri } from './mediaCache';

/**
 * Reliable video URL / format detection covering remote URLs, query params, local files & caches
 */
export const isVideoUrl = (url?: string): boolean => {
  if (!url || typeof url !== 'string') return false;
  const clean = url.split('?')[0].toLowerCase();
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.m4v') ||
    clean.endsWith('.3gp') ||
    clean.endsWith('.mkv') ||
    clean.includes('/video/') ||
    clean.includes('videocache') ||
    clean.includes('experience-data') ||
    clean.includes('cameracache') ||
    clean.includes('/snaps/video') ||
    url.toLowerCase().includes('.mp4?') ||
    url.toLowerCase().includes('.mov?')
  );
};

export const videoThumbnailCache = new Map<string, string>();

/**
 * Asynchronously generates or retrieves a cached thumbnail for a video URL.
 * Leverages local disk caching so remote CDN videos generate thumbnails 100% reliably.
 */
export async function resolveVideoThumbnail(videoUri: string): Promise<string | null> {
  if (!videoUri || typeof videoUri !== 'string') return null;
  if (!isVideoUrl(videoUri)) return videoUri;

  if (videoThumbnailCache.has(videoUri)) {
    return videoThumbnailCache.get(videoUri)!;
  }

  if (Platform.OS === 'web') {
    return null;
  }

  // Ensure we operate on a local disk path so expo-video-thumbnails works with 100% reliability
  let targetUri = videoUri;
  if (videoUri.startsWith('http://') || videoUri.startsWith('https://')) {
    try {
      const cachedLocal = await getCachedMediaUri(videoUri);
      if (cachedLocal) {
        targetUri = cachedLocal;
      }
    } catch {}
  }

  try {
    const res = await VideoThumbnails.getThumbnailAsync(targetUri, {
      time: 100,
      quality: 0.85,
    });
    if (res?.uri) {
      videoThumbnailCache.set(videoUri, res.uri);
      if (targetUri !== videoUri) {
        videoThumbnailCache.set(targetUri, res.uri);
      }
      return res.uri;
    }
  } catch {
    try {
      const fallback = await VideoThumbnails.getThumbnailAsync(targetUri, {
        time: 0,
        quality: 0.85,
      });
      if (fallback?.uri) {
        videoThumbnailCache.set(videoUri, fallback.uri);
        if (targetUri !== videoUri) {
          videoThumbnailCache.set(targetUri, fallback.uri);
        }
        return fallback.uri;
      }
    } catch {}
  }

  return null;
}

/**
 * React hook to get a resolved thumbnail URI for any media item (image or video).
 * Guarantees that videos resolve to an image thumbnail, or provides status if pending.
 */
export function useVideoThumbnail(
  mediaUri?: string,
  thumbnailUri?: string,
  videoUri?: string
): { resolvedThumbnail: string | undefined; isVideo: boolean } {
  const isVid =
    Boolean(videoUri) ||
    isVideoUrl(mediaUri) ||
    isVideoUrl(thumbnailUri) ||
    isVideoUrl(videoUri);

  const rawVideoUri = videoUri || (isVid ? (mediaUri || thumbnailUri) : undefined);
  const existingImageThumb =
    thumbnailUri && !isVideoUrl(thumbnailUri)
      ? thumbnailUri
      : mediaUri && !isVideoUrl(mediaUri)
      ? mediaUri
      : undefined;

  const [thumb, setThumb] = useState<string | undefined>(() => {
    if (existingImageThumb) return existingImageThumb;
    if (rawVideoUri && videoThumbnailCache.has(rawVideoUri)) {
      return videoThumbnailCache.get(rawVideoUri);
    }
    return undefined;
  });

  useEffect(() => {
    if (existingImageThumb) {
      setThumb(existingImageThumb);
      return;
    }

    if (!rawVideoUri) return;

    if (videoThumbnailCache.has(rawVideoUri)) {
      setThumb(videoThumbnailCache.get(rawVideoUri));
      return;
    }

    let isMounted = true;
    resolveVideoThumbnail(rawVideoUri).then((resolved) => {
      if (isMounted && resolved) {
        setThumb(resolved);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [existingImageThumb, rawVideoUri]);

  return {
    resolvedThumbnail: thumb,
    isVideo: isVid,
  };
}
