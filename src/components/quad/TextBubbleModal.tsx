import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  Keyboard,
  PanResponder,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type BubbleStyleType = 'speech' | 'dymo' | 'postit' | 'glow' | 'modern' | 'typewriter';
export type BubbleFillMode = 'solid' | 'transparent' | 'frosted' | 'outline' | 'lined';
export type BubbleAlignment = 'left' | 'center' | 'right';

export interface TextBubbleData {
  id?: string;
  text: string;
  style: BubbleStyleType;
  color: string;
  textColor: string;
  fillMode: BubbleFillMode;
  alignment: BubbleAlignment;
  fontSize?: number;
}

interface TextBubbleModalProps {
  visible: boolean;
  initialData?: TextBubbleData | null;
  onClose: () => void;
  onSave: (data: TextBubbleData) => void;
  onDelete?: (id: string) => void;
}

export const COLOR_PALETTE = [
  { id: 'black', bg: '#18181B', text: '#FFFFFF', name: 'Onyx' },
  { id: 'white', bg: '#FFFFFF', text: '#18181B', name: 'Chalk' },
  { id: 'yellow', bg: '#FEF08A', text: '#713F12', name: 'Canary' },
  { id: 'coral', bg: '#FECDD3', text: '#881337', name: 'Bubblegum' },
  { id: 'mint', bg: '#A7F3D0', text: '#064E3B', name: 'Mint' },
  { id: 'lavender', bg: '#DDD6FE', text: '#4C1D95', name: 'Lavender' },
  { id: 'sky', bg: '#BAE6FD', text: '#0C4A6E', name: 'Sky' },
  { id: 'orange', bg: '#FED7AA', text: '#7C2D12', name: 'Peach' },
];

export const STYLE_PRESETS: { id: BubbleStyleType; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'speech', label: 'Bubble', icon: 'chatbubble-ellipses-outline' },
  { id: 'dymo', label: 'Dymo Tape', icon: 'barcode-outline' },
  { id: 'postit', label: 'Post-It', icon: 'document-text-outline' },
  { id: 'glow', label: 'Neon Glow', icon: 'flash-outline' },
  { id: 'modern', label: 'Modern', icon: 'text-outline' },
  { id: 'typewriter', label: 'Typewriter', icon: 'newspaper-outline' },
];

export const TextBubbleModal: React.FC<TextBubbleModalProps> = ({
  visible,
  initialData,
  onClose,
  onSave,
  onDelete,
}) => {
  const insets = useSafeAreaInsets();
  const inputRef = useRef<any>(null);

  const [text, setText] = useState('');
  const [selectedStyle, setSelectedStyle] = useState<BubbleStyleType>('speech');
  const [selectedColor, setSelectedColor] = useState(COLOR_PALETTE[0]);
  const [fillMode, setFillMode] = useState<BubbleFillMode>('solid');
  const [alignment, setAlignment] = useState<BubbleAlignment>('center');
  const [fontSize, setFontSize] = useState<number>(20);
  const [isUppercase, setIsUppercase] = useState<boolean>(false);
  const [showColorStrip, setShowColorStrip] = useState<boolean>(true);

  // Exact Keyboard Height Tracking for Android & iOS
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Sync initial data when modal opens
  useEffect(() => {
    if (visible) {
      if (initialData) {
        setText(initialData.text || '');
        setSelectedStyle(initialData.style || 'speech');
        const matched = COLOR_PALETTE.find((c) => c.bg.toLowerCase() === initialData.color?.toLowerCase());
        setSelectedColor(matched || COLOR_PALETTE[0]);
        setFillMode(initialData.fillMode || 'solid');
        setAlignment(initialData.alignment || 'center');
        setFontSize(initialData.fontSize || 20);
        setIsUppercase(initialData.style === 'dymo');
      } else {
        setText('');
        setSelectedStyle('speech');
        setSelectedColor(COLOR_PALETTE[0]);
        setFillMode('solid');
        setAlignment('center');
        setFontSize(20);
        setIsUppercase(false);
      }
      setShowColorStrip(true);

      // Auto-focus after modal enters
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [visible, initialData]);

  // Instagram-style Vertical Font Size Slider PanResponder (left side)
  const sliderHeight = 220;
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        handleSliderTouch(evt.nativeEvent.locationY);
      },
      onPanResponderMove: (evt) => {
        handleSliderTouch(evt.nativeEvent.locationY);
      },
    })
  ).current;

  const handleSliderTouch = (locationY: number) => {
    // 0 is top (max font 34), sliderHeight is bottom (min font 14)
    const clampedY = Math.max(0, Math.min(sliderHeight, locationY));
    const ratio = 1 - clampedY / sliderHeight; // 0 (bottom) to 1 (top)
    const nextSize = Math.round(14 + ratio * 20); // 14px to 34px
    setFontSize(nextSize);
  };

  // Smart Fill Modes available per style
  const getAvailableFillModes = (style: BubbleStyleType): BubbleFillMode[] => {
    switch (style) {
      case 'speech':
        return ['solid', 'outline'];
      case 'postit':
        return ['solid', 'lined'];
      case 'dymo':
        return ['solid', 'frosted'];
      case 'glow':
        return ['transparent', 'solid'];
      case 'typewriter':
        return ['solid', 'transparent'];
      case 'modern':
      default:
        return ['solid', 'frosted', 'transparent'];
    }
  };

  // Toggle Background Fill Mode ([A] icon like Instagram)
  const handleToggleFillMode = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    const available = getAvailableFillModes(selectedStyle);
    const currentIndex = available.indexOf(fillMode);
    const nextIndex = (currentIndex + 1) % available.length;
    setFillMode(available[nextIndex]);
    inputRef.current?.focus();
  };

  // Toggle Alignment
  const handleToggleAlignment = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    if (alignment === 'center') setAlignment('left');
    else if (alignment === 'left') setAlignment('right');
    else setAlignment('center');
    inputRef.current?.focus();
  };

  // Toggle Uppercase
  const handleToggleUppercase = () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    setIsUppercase((prev) => !prev);
    inputRef.current?.focus();
  };

  const handleSelectStyle = (styleId: BubbleStyleType) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    setSelectedStyle(styleId);

    const available = getAvailableFillModes(styleId);

    // Smart Preset Defaults
    if (styleId === 'dymo') {
      setSelectedColor(COLOR_PALETTE[0]); // Black embossed tape
      setFillMode('solid');
      setIsUppercase(true);
    } else if (styleId === 'postit') {
      if (selectedColor.id === 'black') {
        setSelectedColor(COLOR_PALETTE[2]); // Default canary sticky note
      }
      setFillMode('solid');
      setIsUppercase(false);
    } else if (styleId === 'glow') {
      if (selectedColor.id === 'black') {
        setSelectedColor(COLOR_PALETTE[3]); // Default vibrant bubblegum neon
      }
      setFillMode('transparent'); // Floating radiant bare neon
      setIsUppercase(false);
    } else if (styleId === 'speech') {
      setFillMode('solid');
      setIsUppercase(false);
    } else {
      if (!available.includes(fillMode)) {
        setFillMode(available[0]);
      }
      setIsUppercase(false);
    }
    inputRef.current?.focus();
  };

  const handleSelectColor = (item: typeof COLOR_PALETTE[0]) => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
    setSelectedColor(item);
    inputRef.current?.focus();
  };

  const handleDone = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      onClose();
      return;
    }

    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {}

    const finalText = isUppercase ? trimmed.toUpperCase() : trimmed;

    let calculatedTextColor = '#FFFFFF';
    if (selectedStyle === 'postit') {
      calculatedTextColor = selectedColor.id === 'black' ? '#713F12' : selectedColor.text;
    } else if (selectedStyle === 'typewriter') {
      calculatedTextColor = fillMode === 'solid' ? '#1E293B' : (selectedColor.bg === '#18181B' ? '#FFFFFF' : selectedColor.bg);
    } else if (selectedStyle === 'dymo') {
      calculatedTextColor = fillMode === 'frosted' ? (selectedColor.bg === '#FFFFFF' ? '#18181B' : selectedColor.bg) : '#FFFFFF';
    } else if (selectedStyle === 'glow') {
      calculatedTextColor = '#FFFFFF';
    } else if (selectedStyle === 'modern') {
      calculatedTextColor = fillMode === 'solid' ? selectedColor.text : (fillMode === 'frosted' ? '#FFFFFF' : (selectedColor.bg === '#18181B' ? '#FFFFFF' : selectedColor.bg));
    } else if (selectedStyle === 'speech') {
      calculatedTextColor = fillMode === 'outline' ? '#FFFFFF' : selectedColor.text;
    }

    onSave({
      id: initialData?.id,
      text: finalText,
      style: selectedStyle,
      color: selectedColor.bg,
      textColor: calculatedTextColor,
      fillMode,
      alignment,
      fontSize,
    });
    onClose();
  };

  if (!visible) return null;

  // Font family based on style preset
  const getPreviewFontFamily = () => {
    if (selectedStyle === 'dymo' || selectedStyle === 'typewriter') {
      return Platform.OS === 'ios' ? 'Courier' : 'monospace';
    }
    return Platform.OS === 'ios' ? 'System' : 'sans-serif';
  };

  // Bubble container styling in live preview
  const getPreviewContainerStyle = () => {
    switch (selectedStyle) {
      case 'dymo':
        return {
          backgroundColor: fillMode === 'frosted' ? '#FFFFFF' : (selectedColor.bg === '#FFFFFF' ? '#18181B' : selectedColor.bg),
          paddingVertical: 10,
          paddingHorizontal: 18,
          borderRadius: 4,
          borderWidth: 1,
          borderColor: fillMode === 'frosted' ? 'rgba(0, 0, 0, 0.15)' : 'rgba(255, 255, 255, 0.28)',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.35,
          shadowRadius: 8,
          elevation: 6,
        };
      case 'postit':
        const postitPaperColor = selectedColor.id === 'black' ? '#FEF08A' : selectedColor.bg;
        return {
          backgroundColor: postitPaperColor,
          paddingVertical: 20,
          paddingHorizontal: 22,
          borderRadius: 2,
          minHeight: 135,
          shadowColor: '#000',
          shadowOffset: { width: 2, height: 6 },
          shadowOpacity: 0.28,
          shadowRadius: 10,
          elevation: 5,
          transform: [{ rotate: '-1.5deg' }],
        };
      case 'glow':
        const neonColor = selectedColor.bg === '#18181B' ? '#C084FC' : selectedColor.bg;
        if (fillMode === 'solid') {
          // Midnight Acrylic Backplate
          return {
            backgroundColor: '#0B0D13',
            paddingVertical: 12,
            paddingHorizontal: 20,
            borderRadius: 20,
            borderWidth: 2,
            borderColor: neonColor,
            shadowColor: neonColor,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 0.95,
            shadowRadius: 18,
            elevation: 8,
          };
        }
        // Floating Radiant Bare Neon
        return {
          backgroundColor: 'transparent',
          paddingVertical: 12,
          paddingHorizontal: 16,
          borderRadius: 0,
          borderWidth: 0,
        };
      case 'modern':
        if (fillMode === 'solid') {
          return {
            backgroundColor: selectedColor.bg,
            paddingVertical: 10,
            paddingHorizontal: 18,
            borderRadius: 16,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.2,
            shadowRadius: 8,
            elevation: 4,
          };
        }
        if (fillMode === 'frosted') {
          // Refined Premium Frosted Glass Capsule
          return {
            backgroundColor: 'rgba(255, 255, 255, 0.18)',
            paddingVertical: 10,
            paddingHorizontal: 18,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.35)',
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.25,
            shadowRadius: 8,
            elevation: 4,
          };
        }
        // Clean Floating Text
        return {
          backgroundColor: 'transparent',
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: 0,
          borderWidth: 0,
        };
      case 'typewriter':
        if (fillMode === 'solid') {
          return {
            backgroundColor: '#FAF8F5',
            paddingVertical: 12,
            paddingHorizontal: 16,
            borderRadius: 3,
            borderLeftWidth: 4,
            borderLeftColor: selectedColor.bg,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 3 },
            shadowOpacity: 0.15,
            shadowRadius: 6,
            elevation: 3,
          };
        }
        return {
          backgroundColor: 'transparent',
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderLeftWidth: 0,
        };
      case 'speech':
      default:
        if (fillMode === 'outline') {
          return {
            backgroundColor: 'transparent',
            paddingVertical: 12,
            paddingHorizontal: 20,
            borderRadius: 22,
            borderWidth: 2.5,
            borderColor: selectedColor.bg === '#18181B' ? '#FFFFFF' : selectedColor.bg,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.2,
            shadowRadius: 8,
            elevation: 4,
          };
        }
        return {
          backgroundColor: selectedColor.bg,
          paddingVertical: 12,
          paddingHorizontal: 20,
          borderRadius: 22,
          borderWidth: selectedColor.id === 'white' ? 1 : 0,
          borderColor: 'rgba(0, 0, 0, 0.08)',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.25,
          shadowRadius: 12,
          elevation: 5,
        };
    }
  };

  // Determine text color in live preview
  const getPreviewTextColor = () => {
    if (selectedStyle === 'postit') {
      return selectedColor.id === 'black' ? '#713F12' : selectedColor.text;
    }
    if (selectedStyle === 'typewriter') {
      return fillMode === 'solid' ? '#1E293B' : (selectedColor.bg === '#18181B' ? '#FFFFFF' : selectedColor.bg);
    }
    if (selectedStyle === 'dymo') {
      return fillMode === 'frosted' ? (selectedColor.bg === '#FFFFFF' ? '#18181B' : selectedColor.bg) : '#FFFFFF';
    }
    if (selectedStyle === 'glow') {
      return '#FFFFFF';
    }
    if (selectedStyle === 'modern') {
      if (fillMode === 'frosted') return '#FFFFFF'; // Luminous white in frosted glass!
      if (fillMode === 'transparent') return selectedColor.bg === '#18181B' ? '#FFFFFF' : selectedColor.bg;
      return selectedColor.text;
    }
    if (selectedStyle === 'speech') {
      return fillMode === 'outline' ? '#FFFFFF' : selectedColor.text;
    }
    return selectedColor.text;
  };

  // Calculate slider thumb position: 0 is top (fontSize 34), sliderHeight is bottom (fontSize 14)
  const sliderRatio = Math.max(0, Math.min(1, (fontSize - 14) / 20)); // 0 to 1
  const thumbTop = (1 - sliderRatio) * (sliderHeight - 18);

  // Exact bottom offset calculation:
  // On Android with 3-button navigation, insets.bottom is ~48px and keyboard sits above it.
  // We account for the navigation bar plus clearance so the bottom action buttons are never sliced in half.
  const bottomNavGap = Platform.OS === 'android' ? Math.max(insets.bottom, 28) + 12 : 8;
  const accessoryDockPaddingBottom =
    keyboardHeight > 0
      ? keyboardHeight + bottomNavGap
      : Math.max(insets.bottom, 16);

  return (
    <Modal visible={visible} animationType="fade" transparent statusBarTranslucent>
      <StatusBar barStyle="light-content" />
      <View style={styles.modalBackdrop}>
        {/* 1. Instagram-Style Clean Top Header: (×) Discard, Delete (if editing), & Done */}
        <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
          {/* Discard / Close Button */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={onClose}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={styles.iconCircleBtn}
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {/* Delete Button (when editing an existing bubble) */}
            {Boolean(initialData?.id) && onDelete && (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => {
                  try {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  } catch {}
                  onDelete(initialData!.id!);
                  onClose();
                }}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                style={styles.deleteCircleBtn}
                accessibilityLabel="Delete text bubble"
              >
                <Ionicons name="trash-outline" size={19} color="#EF4444" />
              </TouchableOpacity>
            )}

            {/* Done Button */}
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleDone}
              style={styles.doneBtn}
            >
              <Text style={styles.doneBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 2. Left Rail: Instagram-Style Vertical Font-Size Slider (Aligned with Right Color Rail) */}
        <View style={[styles.leftSliderContainer, { top: insets.top + 72 }]}>
          <View {...panResponder.panHandlers} style={[styles.sliderTrack, { height: sliderHeight }]}>
            <View style={styles.sliderRail} />
            <View style={[styles.sliderThumb, { top: thumbTop }]} />
          </View>
        </View>

        {/* 3. Right Rail: Vertical Quick-Color Swatch Strip (Matched in Size and Alignment) */}
        {showColorStrip && (
          <View style={[styles.rightColorContainer, { top: insets.top + 72 }]}>
            <View style={styles.verticalColorColumn}>
              {COLOR_PALETTE.map((c) => {
                const isSelected = selectedColor.id === c.id;
                return (
                  <TouchableOpacity
                    key={c.id}
                    activeOpacity={0.8}
                    onPress={() => handleSelectColor(c)}
                    style={[
                      styles.verticalColorWrap,
                      isSelected && styles.verticalColorWrapActive,
                    ]}
                    hitSlop={{ top: 3, bottom: 3, left: 3, right: 3 }}
                  >
                    <View style={[styles.verticalColorDot, { backgroundColor: c.bg }]} />
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* 4. Center Live Text Canvas Area (Balanced margins) */}
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => inputRef.current?.focus()}
          style={styles.centerCanvasContainer}
        >
          <View style={[styles.previewBubbleContainer, getPreviewContainerStyle()]}>
            {/* Speech Bubble Comic Tail */}
            {selectedStyle === 'speech' && (
              <View
                style={[
                  styles.speechBubbleTail,
                  {
                    borderTopColor:
                      fillMode === 'outline'
                        ? (selectedColor.bg === '#18181B' ? '#FFFFFF' : selectedColor.bg)
                        : selectedColor.bg,
                  },
                ]}
              />
            )}

            {/* Post-It Pin Graphic */}
            {selectedStyle === 'postit' && (
              <View style={styles.postitPin}>
                <View style={styles.postitPinHead} />
              </View>
            )}

            {/* Post-It Lined Paper Rule Lines */}
            {selectedStyle === 'postit' && fillMode === 'lined' && (
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <View style={[styles.ruledLine, { top: 40 }]} />
                <View style={[styles.ruledLine, { top: 68 }]} />
                <View style={[styles.ruledLine, { top: 96 }]} />
                <View style={[styles.ruledLine, { top: 124 }]} />
              </View>
            )}

            {/* Live Interactive TextInput */}
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={setText}
              placeholder="Type your thought..."
              placeholderTextColor="rgba(156, 163, 175, 0.7)"
              multiline
              autoCorrect
              textAlign={alignment}
              style={[
                styles.mainTextInput,
                {
                  fontSize,
                  fontFamily: getPreviewFontFamily(),
                  color: getPreviewTextColor(),
                  letterSpacing: selectedStyle === 'dymo' ? 2.5 : 0,
                  textTransform: isUppercase ? 'uppercase' : 'none',
                  textShadowColor:
                    selectedStyle === 'glow'
                      ? (selectedColor.bg === '#18181B' ? '#C084FC' : selectedColor.bg)
                      : (fillMode === 'frosted' || (selectedStyle === 'modern' && fillMode === 'transparent')
                          ? 'rgba(0,0,0,0.45)'
                          : undefined),
                  textShadowOffset: selectedStyle === 'glow' ? { width: 0, height: 0 } : { width: 0, height: 1 },
                  textShadowRadius: selectedStyle === 'glow' ? 14 : 3,
                },
              ]}
            />
          </View>
        </TouchableOpacity>

        {/* 5. Instagram-Style Accessory Dock (Riding Directly Above Keyboard on Android & iOS) */}
        <View
          style={[
            styles.accessoryDockWrapper,
            {
              paddingBottom: accessoryDockPaddingBottom,
            },
          ]}
        >
          {/* Row 1: Font Style Presets Horizontal Carousel */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            contentContainerStyle={styles.stylesScrollContent}
            style={styles.stylesScrollView}
          >
            {STYLE_PRESETS.map((preset) => {
              const isSelected = selectedStyle === preset.id;
              return (
                <TouchableOpacity
                  key={preset.id}
                  activeOpacity={0.75}
                  onPress={() => handleSelectStyle(preset.id)}
                  style={[
                    styles.stylePresetPill,
                    isSelected && styles.stylePresetPillActive,
                  ]}
                >
                  <Ionicons
                    name={preset.icon}
                    size={13}
                    color={isSelected ? '#18181B' : '#F4F4F5'}
                  />
                  <Text
                    style={[
                      styles.stylePresetLabel,
                      isSelected && styles.stylePresetLabelActive,
                    ]}
                  >
                    {preset.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Row 2: Instagram-Style Action Controls Bar */}
          <View style={styles.actionControlsBar}>
            {/* Color Palette Toggle Button */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                try {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                } catch {}
                setShowColorStrip((prev) => !prev);
                inputRef.current?.focus();
              }}
              style={[
                styles.actionControlBtn,
                showColorStrip && styles.actionControlBtnActive,
              ]}
            >
              <View style={[styles.colorPreviewDot, { backgroundColor: selectedColor.bg }]} />
            </TouchableOpacity>

            {/* Fill Mode [A] Button */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleToggleFillMode}
              style={[
                styles.actionControlBtn,
                fillMode !== 'transparent' && styles.actionControlBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.fillModeIconText,
                  fillMode !== 'transparent' && styles.fillModeIconTextActive,
                ]}
              >
                A
              </Text>
            </TouchableOpacity>

            {/* Alignment Toggle Button */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleToggleAlignment}
              style={styles.actionControlBtn}
            >
              <Ionicons
                name={
                  alignment === 'left'
                    ? 'menu-outline'
                    : alignment === 'right'
                    ? 'reorder-four-outline'
                    : 'reorder-three-outline'
                }
                size={18}
                color="#FFFFFF"
              />
            </TouchableOpacity>

            {/* Case Transform [aA] Button */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleToggleUppercase}
              style={[
                styles.actionControlBtn,
                isUppercase && styles.actionControlBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.caseToggleText,
                  isUppercase && styles.caseToggleTextActive,
                ]}
              >
                {isUppercase ? 'AA' : 'Aa'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(9, 9, 11, 0.95)',
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    zIndex: 10,
  },
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  doneBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4,
  },
  doneBtnText: {
    color: '#18181B',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  // Left-Side Vertical Font-Size Slider (Instagram-Style)
  leftSliderContainer: {
    position: 'absolute',
    left: 14,
    zIndex: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderTrack: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  sliderRail: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2.5,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  sliderThumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#18181B',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 5,
  },

  // Right-Side Vertical Quick-Color Swatch Strip
  rightColorContainer: {
    position: 'absolute',
    right: 14,
    zIndex: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verticalColorColumn: {
    height: 220,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(24, 24, 27, 0.72)',
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  verticalColorWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  verticalColorWrapActive: {
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.2 }],
  },
  verticalColorDot: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },

  // Center Canvas Area (Symmetrical margins left & right)
  centerCanvasContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 48,
  },
  previewBubbleContainer: {
    maxWidth: '92%',
    minWidth: 150,
    position: 'relative',
  },
  speechBubbleTail: {
    position: 'absolute',
    bottom: -10,
    left: 24,
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 10,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  postitPin: {
    position: 'absolute',
    top: -8,
    alignSelf: 'center',
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postitPinHead: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#FEF2F2',
  },
  ruledLine: {
    position: 'absolute',
    left: 18,
    right: 18,
    height: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.08)',
  },
  mainTextInput: {
    fontWeight: '700',
    lineHeight: 28,
    minHeight: 36,
    padding: 0,
  },

  // Instagram-Style Keyboard Accessory Toolbar
  accessoryDockWrapper: {
    zIndex: 30,
    backgroundColor: 'rgba(9, 9, 11, 0.98)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    paddingTop: 8,
  },
  stylesScrollView: {
    marginBottom: 8,
  },
  stylesScrollContent: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  stylePresetPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  stylePresetPillActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  stylePresetLabel: {
    color: '#F4F4F5',
    fontSize: 12.5,
    fontWeight: '600',
  },
  stylePresetLabelActive: {
    color: '#18181B',
    fontWeight: '800',
  },

  // Action Controls Bar
  actionControlsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingVertical: 4,
    marginBottom: 8,
  },
  actionControlBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  actionControlBtnActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  colorPreviewDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  fillModeIconText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    textDecorationLine: 'underline',
  },
  fillModeIconTextActive: {
    color: '#18181B',
  },
  caseToggleText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  caseToggleTextActive: {
    color: '#18181B',
  },
});
