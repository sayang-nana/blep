import React, { useState } from 'react';
import { View, Text, Image, StyleSheet, Platform } from 'react-native';

export interface IosEmojiData {
  id: string;
  name: string;
  char: string;
  code: string;
  category: 'genz' | 'gear' | 'lifestyle' | 'vibes';
  width: number;
  height: number;
  defaultRotation?: number;
}

export const IOS_EMOJI_PRESETS: IosEmojiData[] = [
  // Gen Z Hall of Fame
  { id: 'moai', name: 'Moai', char: '🗿', code: '1f5ff', category: 'genz', width: 48, height: 48, defaultRotation: 0 },
  { id: 'skull', name: 'Skull', char: '💀', code: '1f480', category: 'genz', width: 46, height: 46, defaultRotation: -4 },
  { id: 'melting', name: 'Melting', char: '🫠', code: '1fae0', category: 'genz', width: 46, height: 46, defaultRotation: 4 },
  { id: 'salute', name: 'Salute', char: '🫡', code: '1fae1', category: 'genz', width: 46, height: 46, defaultRotation: 2 },
  { id: 'crying', name: 'Crying', char: '😭', code: '1f62d', category: 'genz', width: 46, height: 46, defaultRotation: 0 },
  { id: 'clown', name: 'Clown', char: '🤡', code: '1f921', category: 'genz', width: 46, height: 46, defaultRotation: 6 },
  { id: 'nailpolish', name: 'Slay', char: '💅', code: '1f485', category: 'genz', width: 46, height: 46, defaultRotation: -8 },
  { id: 'cap', name: 'Cap', char: '🧢', code: '1f9e2', category: 'genz', width: 48, height: 48, defaultRotation: -6 },
  { id: 'discoball', name: 'Disco Ball', char: '🪩', code: '1fa89', category: 'genz', width: 48, height: 48, defaultRotation: 0 },
  { id: 'fire', name: 'Lit', char: '🔥', code: '1f525', category: 'genz', width: 46, height: 46, defaultRotation: 4 },
  { id: 'sideeye', name: 'Side Eye', char: '👀', code: '1f440', category: 'genz', width: 46, height: 46, defaultRotation: 0 },
  { id: 'pinched', name: 'Pinched', char: '🤌', code: '1f90c', category: 'genz', width: 46, height: 46, defaultRotation: 8 },
  { id: 'juicebox', name: 'Juicebox', char: '🧃', code: '1f9c3', category: 'genz', width: 44, height: 44, defaultRotation: 5 },
  { id: 'alien', name: 'Alien', char: '👽', code: '1f47d', category: 'genz', width: 46, height: 46, defaultRotation: -3 },
  { id: 'blackheart', name: 'Black Heart', char: '🖤', code: '1f5a4', category: 'genz', width: 44, height: 44, defaultRotation: -6 },
  { id: 'wilted', name: 'Wilted Rose', char: '🥀', code: '1f940', category: 'genz', width: 46, height: 46, defaultRotation: -10 },

  // Gear & Audio
  { id: 'headphones', name: 'Headphones', char: '🎧', code: '1f3a7', category: 'gear', width: 48, height: 48, defaultRotation: 8 },
  { id: 'camera', name: 'Camera', char: '📷', code: '1f4f7', category: 'gear', width: 48, height: 48, defaultRotation: -4 },
  { id: 'vinyl', name: 'Vinyl Disc', char: '💿', code: '1f4bf', category: 'gear', width: 50, height: 50, defaultRotation: 0 },
  { id: 'laptop', name: 'MacBook', char: '💻', code: '1f4bb', category: 'gear', width: 50, height: 50, defaultRotation: -8 },

  // Lifestyle & Drinks
  { id: 'coffee', name: 'Latte Cup', char: '☕', code: '2615', category: 'lifestyle', width: 46, height: 46, defaultRotation: -4 },
  { id: 'boba', name: 'Iced Drink', char: '🧋', code: '1f9cb', category: 'lifestyle', width: 46, height: 46, defaultRotation: 6 },
  { id: 'plant', name: 'Monstera', char: '🪴', code: '1fab4', category: 'lifestyle', width: 48, height: 48, defaultRotation: 4 },
  { id: 'pushpin', name: 'Dorm Pin', char: '📌', code: '1f4cc', category: 'lifestyle', width: 44, height: 44, defaultRotation: 14 },
  { id: 'martini', name: 'Martini', char: '🍸', code: '1f378', category: 'lifestyle', width: 46, height: 46, defaultRotation: -5 },
  { id: 'croissant', name: 'Bakery', char: '🥐', code: '1f950', category: 'lifestyle', width: 46, height: 46, defaultRotation: 8 },
  { id: 'pizza', name: 'Pizza', char: '🍕', code: '1f355', category: 'lifestyle', width: 46, height: 46, defaultRotation: -8 },

  // Vibes & Aesthetics
  { id: 'bow', name: 'Silk Bow', char: '🎀', code: '1f380', category: 'vibes', width: 46, height: 46, defaultRotation: -6 },
  { id: 'teddy', name: 'Teddy Bear', char: '🧸', code: '1f9f8', category: 'vibes', width: 46, height: 46, defaultRotation: 5 },
  { id: 'sparkles', name: 'Sparkles', char: '✨', code: '2728', category: 'vibes', width: 44, height: 44, defaultRotation: 0 },
  { id: 'saturn', name: 'Saturn', char: '🪐', code: '1fa90', category: 'vibes', width: 48, height: 48, defaultRotation: -12 },
  { id: 'letter', name: 'Airmail', char: '💌', code: '1f48c', category: 'vibes', width: 46, height: 46, defaultRotation: 7 },
  { id: 'cat', name: 'Cat', char: '🐱', code: '1f431', category: 'vibes', width: 46, height: 46, defaultRotation: 2 },
  { id: 'bolt', name: 'Lightning', char: '⚡', code: '26a1', category: 'vibes', width: 42, height: 42, defaultRotation: -6 },
  { id: 'candle', name: 'Candle', char: '🕯️', code: '1f56f', category: 'vibes', width: 44, height: 44, defaultRotation: 0 },
  { id: 'books', name: 'Books', char: '📚', code: '1f4da', category: 'vibes', width: 48, height: 48, defaultRotation: 5 },
  { id: 'skate', name: 'Skateboard', char: '🛹', code: '1f6f9', category: 'vibes', width: 50, height: 50, defaultRotation: 12 },
  { id: 'sneaker', name: 'Sneakers', char: '👟', code: '1f45f', category: 'vibes', width: 48, height: 48, defaultRotation: -6 },
];

interface IosEmojiProps {
  char: string;
  code: string;
  size?: number;
}

export const IosEmoji: React.FC<IosEmojiProps> = ({ char, code, size = 48 }) => {
  const [loadError, setLoadError] = useState(false);

  // If on iOS, native Text already renders Apple Color Emoji with native GPU vector fidelity!
  // On other platforms, load high-res Apple Emoji PNG with native text as fallback
  const applePngUrl = `https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64/${code}.png`;

  if (Platform.OS === 'ios' || loadError) {
    return (
      <View style={[styles.container, { width: size, height: size }]}>
        <Text style={[styles.nativeEmoji, { fontSize: size * 0.74 }]} allowFontScaling={false}>
          {char}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Image
        source={{ uri: applePngUrl }}
        style={{ width: size, height: size }}
        resizeMode="contain"
        onError={() => setLoadError(true)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  nativeEmoji: {
    textAlign: 'center',
    includeFontPadding: false,
  },
});
