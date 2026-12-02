import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withDelay,
  withSequence,
  Easing,
  runOnJS,
} from 'react-native-reanimated';

interface CuteHeartBurstProps {
  onFinish?: () => void;
}

export const CuteHeartBurst: React.FC<CuteHeartBurstProps> = ({ onFinish }) => {
  // Main Center Heart
  const heroScale = useSharedValue(0);
  const heroOpacity = useSharedValue(1);
  const heroTranslateY = useSharedValue(0);

  // Soft Pink Backdrop Aura
  const auraScale = useSharedValue(0.4);
  const auraOpacity = useSharedValue(0.85);

  // Soft Shockwave Ring
  const ringScale = useSharedValue(0.3);
  const ringOpacity = useSharedValue(0.9);

  // 4 Mini Floating Hearts
  const mini1X = useSharedValue(0);
  const mini1Y = useSharedValue(0);
  const mini1Scale = useSharedValue(0);
  const mini1Opacity = useSharedValue(1);

  const mini2X = useSharedValue(0);
  const mini2Y = useSharedValue(0);
  const mini2Scale = useSharedValue(0);
  const mini2Opacity = useSharedValue(1);

  const mini3X = useSharedValue(0);
  const mini3Y = useSharedValue(0);
  const mini3Scale = useSharedValue(0);
  const mini3Opacity = useSharedValue(1);

  const mini4X = useSharedValue(0);
  const mini4Y = useSharedValue(0);
  const mini4Scale = useSharedValue(0);
  const mini4Opacity = useSharedValue(1);

  // 2 Twinkling Sparkles
  const spark1X = useSharedValue(0);
  const spark1Y = useSharedValue(0);
  const spark1Scale = useSharedValue(0);
  const spark1Opacity = useSharedValue(1);

  const spark2X = useSharedValue(0);
  const spark2Y = useSharedValue(0);
  const spark2Scale = useSharedValue(0);
  const spark2Opacity = useSharedValue(1);

  useEffect(() => {
    // 1. Silky Smooth Hero Heart: Fluid spring with gentle bounce, floating upward into a soft dissolve
    heroScale.value = withSequence(
      withSpring(1.24, { damping: 10, stiffness: 300, mass: 0.55 }),
      withDelay(140, withTiming(1.36, { duration: 200, easing: Easing.out(Easing.cubic) }))
    );
    heroTranslateY.value = withDelay(
      100,
      withTiming(-30, { duration: 260, easing: Easing.out(Easing.cubic) })
    );
    heroOpacity.value = withDelay(
      240,
      withTiming(0, { duration: 180, easing: Easing.inOut(Easing.quad) }, (finished) => {
        if (finished && onFinish) {
          runOnJS(onFinish)();
        }
      })
    );

    // 2. Diffuse Ambient Pink Glow (smoothly expands and fades)
    auraScale.value = withTiming(2.2, { duration: 380, easing: Easing.out(Easing.cubic) });
    auraOpacity.value = withTiming(0, { duration: 380, easing: Easing.in(Easing.quad) });

    // 3. Shockwave Puff Ring (continuous expanding ripple)
    ringScale.value = withTiming(2.35, { duration: 400, easing: Easing.out(Easing.cubic) });
    ringOpacity.value = withTiming(0, { duration: 400, easing: Easing.in(Easing.quad) });

    // 4. Mini Hearts (Silky smooth fountain trajectory)
    mini1Scale.value = withSpring(1.05, { damping: 11, stiffness: 280, mass: 0.6 });
    mini1X.value = withTiming(-50, { duration: 380, easing: Easing.out(Easing.cubic) });
    mini1Y.value = withTiming(-46, { duration: 380, easing: Easing.out(Easing.cubic) });
    mini1Opacity.value = withDelay(200, withTiming(0, { duration: 180, easing: Easing.in(Easing.quad) }));

    mini2Scale.value = withSpring(1.05, { damping: 11, stiffness: 280, mass: 0.6 });
    mini2X.value = withTiming(52, { duration: 380, easing: Easing.out(Easing.cubic) });
    mini2Y.value = withTiming(-42, { duration: 380, easing: Easing.out(Easing.cubic) });
    mini2Opacity.value = withDelay(200, withTiming(0, { duration: 180, easing: Easing.in(Easing.quad) }));

    mini3Scale.value = withSpring(0.95, { damping: 11, stiffness: 280, mass: 0.6 });
    mini3X.value = withTiming(-22, { duration: 400, easing: Easing.out(Easing.cubic) });
    mini3Y.value = withTiming(-72, { duration: 400, easing: Easing.out(Easing.cubic) });
    mini3Opacity.value = withDelay(220, withTiming(0, { duration: 180, easing: Easing.in(Easing.quad) }));

    mini4Scale.value = withSpring(0.95, { damping: 11, stiffness: 280, mass: 0.6 });
    mini4X.value = withTiming(24, { duration: 400, easing: Easing.out(Easing.cubic) });
    mini4Y.value = withTiming(-68, { duration: 400, easing: Easing.out(Easing.cubic) });
    mini4Opacity.value = withDelay(220, withTiming(0, { duration: 180, easing: Easing.in(Easing.quad) }));

    // 5. Twinkling Golden Stars
    spark1Scale.value = withSpring(1, { damping: 12, stiffness: 280 });
    spark1X.value = withTiming(-40, { duration: 360, easing: Easing.out(Easing.cubic) });
    spark1Y.value = withTiming(-14, { duration: 360, easing: Easing.out(Easing.cubic) });
    spark1Opacity.value = withDelay(180, withTiming(0, { duration: 170 }));

    spark2Scale.value = withSpring(1, { damping: 12, stiffness: 280 });
    spark2X.value = withTiming(42, { duration: 360, easing: Easing.out(Easing.cubic) });
    spark2Y.value = withTiming(-12, { duration: 360, easing: Easing.out(Easing.cubic) });
    spark2Opacity.value = withDelay(180, withTiming(0, { duration: 170 }));

    // Absolute failsafe timeout guarantees clean unmounting
    const timer = setTimeout(() => {
      onFinish?.();
    }, 480);

    return () => clearTimeout(timer);
  }, [onFinish]);

  const heroStyle = useAnimatedStyle(() => ({
    opacity: heroOpacity.value,
    transform: [
      { translateY: heroTranslateY.value },
      { scale: heroScale.value },
      { rotate: '-5deg' },
    ],
  }));

  const auraStyle = useAnimatedStyle(() => ({
    opacity: auraOpacity.value,
    transform: [{ scale: auraScale.value }],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.value,
    transform: [{ scale: ringScale.value }],
  }));

  const mini1Style = useAnimatedStyle(() => ({
    opacity: mini1Opacity.value,
    transform: [
      { translateX: mini1X.value },
      { translateY: mini1Y.value },
      { scale: mini1Scale.value },
      { rotate: '-20deg' },
    ],
  }));

  const mini2Style = useAnimatedStyle(() => ({
    opacity: mini2Opacity.value,
    transform: [
      { translateX: mini2X.value },
      { translateY: mini2Y.value },
      { scale: mini2Scale.value },
      { rotate: '18deg' },
    ],
  }));

  const mini3Style = useAnimatedStyle(() => ({
    opacity: mini3Opacity.value,
    transform: [
      { translateX: mini3X.value },
      { translateY: mini3Y.value },
      { scale: mini3Scale.value },
      { rotate: '-8deg' },
    ],
  }));

  const mini4Style = useAnimatedStyle(() => ({
    opacity: mini4Opacity.value,
    transform: [
      { translateX: mini4X.value },
      { translateY: mini4Y.value },
      { scale: mini4Scale.value },
      { rotate: '10deg' },
    ],
  }));

  const spark1Style = useAnimatedStyle(() => ({
    opacity: spark1Opacity.value,
    transform: [
      { translateX: spark1X.value },
      { translateY: spark1Y.value },
      { scale: spark1Scale.value },
      { rotate: '12deg' },
    ],
  }));

  const spark2Style = useAnimatedStyle(() => ({
    opacity: spark2Opacity.value,
    transform: [
      { translateX: spark2X.value },
      { translateY: spark2Y.value },
      { scale: spark2Scale.value },
      { rotate: '-12deg' },
    ],
  }));

  return (
    <View pointerEvents="none" style={styles.container}>
      {/* Soft Pink Glow Backdrop Aura */}
      <Animated.View style={[styles.glowAura, auraStyle]} />

      {/* Expanding Ripple Ring */}
      <Animated.View style={[styles.shockwaveRing, ringStyle]} />

      {/* Twinkling Golden Stars */}
      <Animated.View style={[styles.particle, spark1Style]}>
        <Ionicons name="sparkles" size={17} color="#FBBF24" />
      </Animated.View>
      <Animated.View style={[styles.particle, spark2Style]}>
        <Ionicons name="sparkles" size={16} color="#FDE68A" />
      </Animated.View>

      {/* Orbiting Mini Hearts */}
      <Animated.View style={[styles.particle, mini1Style]}>
        <Ionicons name="heart" size={24} color="#FF6584" />
      </Animated.View>
      <Animated.View style={[styles.particle, mini2Style]}>
        <Ionicons name="heart" size={22} color="#FF2D55" />
      </Animated.View>
      <Animated.View style={[styles.particle, mini3Style]}>
        <Ionicons name="heart" size={18} color="#FFA3B4" />
      </Animated.View>
      <Animated.View style={[styles.particle, mini4Style]}>
        <Ionicons name="heart" size={19} color="#FF758F" />
      </Animated.View>

      {/* Hero Center Heart */}
      <Animated.View style={[styles.heroHeart, heroStyle]}>
        <Ionicons name="heart" size={84} color="#FF2D55" />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
  glowAura: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255, 45, 85, 0.25)',
  },
  heroHeart: {
    shadowColor: '#FF2D55',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.82,
    shadowRadius: 18,
    elevation: 14,
  },
  particle: {
    position: 'absolute',
    shadowColor: '#FF2D55',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 8,
    elevation: 8,
  },
  shockwaveRing: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: 'rgba(255, 45, 85, 0.6)',
  },
});
