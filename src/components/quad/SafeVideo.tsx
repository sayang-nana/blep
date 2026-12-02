import React, { useState, useEffect, useRef } from 'react';
import { View, Image, Platform, StyleSheet, StyleProp, ViewStyle, ImageStyle, Text } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { useCachedMediaUri } from '../../utils/mediaCache';

let ResizeMode: any = {
  COVER: 'cover',
  CONTAIN: 'contain',
  STRETCH: 'stretch',
};

export { ResizeMode };

export interface SafeVideoProps {
  source?: { uri?: string } | number | string;
  style?: StyleProp<ViewStyle | ImageStyle>;
  resizeMode?: any;
  isLooping?: boolean;
  isMuted?: boolean;
  shouldPlay?: boolean;
  useNativeControls?: boolean;
  fallbackUri?: string;
  onError?: (err: any) => void;
  onReadyForDisplay?: () => void;
  onPlaybackStatusUpdate?: (status: any) => void;
}

const NativeVideoPlayer: React.FC<SafeVideoProps> = ({
  source,
  style,
  resizeMode = ResizeMode.COVER,
  isLooping = true,
  isMuted = true,
  shouldPlay = true,
  fallbackUri,
  onError,
  onReadyForDisplay,
  onPlaybackStatusUpdate,
}) => {
  const [hasError, setHasError] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const onReadyRef = useRef(onReadyForDisplay);
  onReadyRef.current = onReadyForDisplay;
  const onStatusRef = useRef(onPlaybackStatusUpdate);
  onStatusRef.current = onPlaybackStatusUpdate;

  const rawUri = typeof source === 'number'
    ? source
    : (typeof source === 'object' && source !== null && 'uri' in source ? (source.uri || '') : (source || ''));

  // Local device disk caching: streams from local disk forever after first fetch (0 egress)
  const cachedUri = useCachedMediaUri(typeof rawUri === 'string' ? rawUri : undefined);
  const videoSource = typeof rawUri === 'number' ? rawUri : (cachedUri || rawUri);

  const player = useVideoPlayer(videoSource as any, (p) => {
    p.loop = isLooping;
    p.muted = isMuted;
    if (shouldPlay) {
      try {
        p.play();
      } catch {}
    }
  });

  // 1. Listen for player readiness & playing status changes
  useEffect(() => {
    if (!player) return;

    const checkReady = () => {
      try {
        const st = (player as any).status;
        if (st === 'error') {
          setHasError(true);
          onError?.((player as any).error);
          return;
        }
        if (st === 'readyToPlay' || (player as any).playing) {
          setIsReady(true);
          onReadyRef.current?.();
          onStatusRef.current?.({ isLoaded: true, isPlaying: true });
        }
      } catch {}
    };

    checkReady();

    const statusSub = (player as any).addListener?.('statusChange', (payload: any) => {
      try {
        const st = payload?.status || payload;
        if (st === 'error') {
          setHasError(true);
          onError?.(payload?.error || (player as any).error);
          return;
        }
        if (st === 'readyToPlay') {
          setIsReady(true);
          onReadyRef.current?.();
          onStatusRef.current?.({ isLoaded: true, isPlaying: true });
        }
      } catch {}
    });
    const playSub = (player as any).addListener?.('playingChange', (payload: any) => {
      try {
        const isPlaying = payload?.isPlaying ?? payload;
        if (isPlaying) {
          setIsReady(true);
          onReadyRef.current?.();
          onStatusRef.current?.({ isLoaded: true, isPlaying: true });
        }
      } catch {}
    });

    return () => {
      try {
        statusSub?.remove?.();
        playSub?.remove?.();
      } catch {}
    };
  }, [player, videoSource]);

  // 2. Control play/pause and muted states cleanly without destroying readiness
  useEffect(() => {
    if (!player) return;
    try {
      if ((player as any).status === 'error') {
        setHasError(true);
        return;
      }
      player.muted = isMuted;
      player.loop = isLooping;
      if (shouldPlay) {
        player.play();
        if ((player as any).status === 'readyToPlay' || (player as any).playing) {
          setIsReady(true);
        }
      } else {
        player.pause();
      }
    } catch {}
  }, [player, isMuted, isLooping, shouldPlay]);

  // 3. Dynamic player source update when cachedUri resolves (asynchronously off the main thread)
  const lastSourceRef = useRef<any>(videoSource);
  useEffect(() => {
    if (!player || !videoSource) return;
    if (lastSourceRef.current === videoSource) return;
    lastSourceRef.current = videoSource;

    try {
      if (typeof (player as any).replaceAsync === 'function') {
        (player as any)
          .replaceAsync(videoSource)
          .then(() => {
            if (shouldPlay) {
              try {
                player.play();
              } catch {}
            }
          })
          .catch(() => {});
      } else if (typeof (player as any).replace === 'function') {
        (player as any).replace(videoSource);
        if (shouldPlay) {
          try {
            player.play();
          } catch {}
        }
      }
    } catch {}
  }, [player, videoSource, shouldPlay]);

  return (
    <View pointerEvents="none" style={[style as any, { overflow: 'hidden', backgroundColor: '#1C1917' }]}>
      {/* 1. Underlying thumbnail fallback */}
      {fallbackUri && (!isReady || hasError) ? (
        <Image
          source={{ uri: fallbackUri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ) : null}

      {/* 2. Living video stream on top */}
      {!hasError && videoSource ? (
        <VideoView
          player={player}
          style={StyleSheet.absoluteFill}
          contentFit={resizeMode === 'contain' ? 'contain' : 'cover'}
          surfaceType="textureView"
          nativeControls={false}
        />
      ) : null}

      {/* 3. Archival graceful placeholder if error occurred and no fallback image */}
      {hasError && !fallbackUri ? (
        <View style={[StyleSheet.absoluteFill, styles.archivalPlaceholder]}>
          <Ionicons name="film-outline" size={22} color="#A8A29E" />
          <Text style={styles.archivalPlaceholderText}>Campus Moment</Text>
        </View>
      ) : null}
    </View>
  );
};

/**
 * Crash-free Video component with guaranteed zero-blank poster fallbacks:
 * 1. Web: Native HTML5 <video> with autoplay, loop, and playsInline
 * 2. Native: Expo VideoView with immediate underlying poster Image
 */
export const Video = React.forwardRef<any, SafeVideoProps>(
  (
    {
      source,
      style,
      resizeMode = ResizeMode.COVER,
      isLooping = true,
      isMuted = true,
      shouldPlay = true,
      useNativeControls = false,
      fallbackUri,
      onError,
      ...rest
    },
    ref
  ) => {
    const [hasError, setHasError] = useState(false);
    const rawSource = typeof source === 'number'
      ? source
      : (typeof source === 'object' && source !== null && 'uri' in source ? source.uri : (typeof source === 'string' ? source : undefined));
    const cachedSource = useCachedMediaUri(typeof rawSource === 'string' ? rawSource : undefined);
    const videoSource = typeof rawSource === 'number' ? rawSource : (cachedSource || rawSource);

    // Fast-path poster fallback if videoSource is absent
    if (!videoSource) {
      return (
        <View style={[style as any, { overflow: 'hidden' }]}>
          {fallbackUri ? (
            <Image
              source={{ uri: fallbackUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : null}
        </View>
      );
    }

    // Web: Standard HTML5 video element with poster fallback
    if (Platform.OS === 'web') {
      const webSrc = typeof videoSource === 'string' ? videoSource : '';
      return (
        <View style={[style as any, { overflow: 'hidden', backgroundColor: '#09090B' }]}>
          {fallbackUri && (
            <Image
              source={{ uri: fallbackUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          )}
          {webSrc && !hasError && (
            <video
              ref={ref as any}
              src={webSrc}
              poster={fallbackUri}
              loop={isLooping}
              muted={isMuted}
              autoPlay={shouldPlay}
              playsInline
              onLoadedData={() => {
                rest.onReadyForDisplay?.();
                rest.onPlaybackStatusUpdate?.({ isLoaded: true, isPlaying: true });
              }}
              onPlaying={() => {
                rest.onReadyForDisplay?.();
                rest.onPlaybackStatusUpdate?.({ isLoaded: true, isPlaying: true });
              }}
              onError={(e) => {
                setHasError(true);
                onError?.(e);
              }}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                objectFit: resizeMode === 'contain' ? 'contain' : 'cover',
              }}
            />
          )}
        </View>
      );
    }

    // Native: expo-video Player with poster image layer
    return (
      <NativeVideoPlayer
        source={source}
        style={style}
        resizeMode={resizeMode}
        isLooping={isLooping}
        isMuted={isMuted}
        shouldPlay={shouldPlay}
        fallbackUri={fallbackUri}
        onError={(err) => {
          setHasError(true);
          onError?.(err);
        }}
        {...rest}
      />
    );
  }
);

export const SafeVideo = Video;
export default Video;

const styles = StyleSheet.create({
  archivalPlaceholder: {
    backgroundColor: '#1C1917',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  archivalPlaceholderText: {
    color: '#A8A29E',
    fontSize: 10,
    fontWeight: '600',
    marginTop: 4,
    textAlign: 'center',
  },
});
