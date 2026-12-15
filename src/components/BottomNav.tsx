import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { floatingBarLayout } from '../logic/tabBar';
import { useStore } from '../state/StoreContext';
import {
  BORDERS,
  FONTS,
  HabitIcon,
  HardShadow,
  SHADOWS,
  useTheme,
  type ThemeColors,
} from '../theme';
import { DURATIONS, EASINGS, SPRINGS } from '../theme/motion';

interface BottomNavProps {
  bottomInset: number;
  activeTab?: 'home' | 'stats';
  visible?: boolean;
  onHome?: () => void;
  onAdd: () => void;
  onStats?: () => void;
}

interface TabLayout {
  x: number;
  width: number;
  height: number;
}

/** Floating brutalist bottom navigation bar with Home, Add (+), and Stats tabs. */
export function BottomNav({
  bottomInset,
  activeTab = 'home',
  visible = true,
  onHome,
  onAdd,
  onStats,
}: BottomNavProps) {
  const { theme } = useTheme();
  const { motionOn } = useStore();
  const { width: screenWidth } = useWindowDimensions();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [addPressed, setAddPressed] = useState(false);
  const [pressedTab, setPressedTab] = useState<'home' | 'stats' | null>(null);
  const homeScale = useSharedValue(1);
  const statsScale = useSharedValue(1);
  const [tabLayouts, setTabLayouts] = useState<{
    home: TabLayout | null;
    stats: TabLayout | null;
  }>({ home: null, stats: null });

  const layout = useMemo(
    () => floatingBarLayout({ bottom: bottomInset }, screenWidth),
    [bottomInset, screenWidth]
  );
  const styles = useMemo(() => createStyles(theme, layout.barHeight), [theme, layout.barHeight]);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Gate bar hide/show animation by motionOn only.
  const shouldShow = !keyboardOpen && (motionOn ? visible : true);
  const progress = useSharedValue(shouldShow ? 1 : 0);
  const indicatorX = useSharedValue(0);
  const addScale = useSharedValue(1);
  const hasPositionedRef = useRef(false);

  useEffect(() => {
    const target = shouldShow ? 1 : 0;
    cancelAnimation(progress);
    if (!motionOn) {
      progress.value = target;
      return;
    }
    progress.value = withTiming(target, {
      duration: DURATIONS.base,
      easing: EASINGS.easeOut,
    });
  }, [shouldShow, motionOn, progress]);

  const activeLayout = activeTab === 'home' ? tabLayouts.home : tabLayouts.stats;
  const activeWidth = activeLayout?.width ?? 0;
  const activeHeight = activeLayout?.height ?? 0;

  useEffect(() => {
    if (!activeLayout) return;
    cancelAnimation(indicatorX);
    if (!hasPositionedRef.current || !motionOn) {
      hasPositionedRef.current = true;
      indicatorX.value = activeLayout.x;
      return;
    }
    indicatorX.value = withSpring(activeLayout.x, SPRINGS.snappy);
  }, [activeLayout, motionOn, indicatorX]);

  useEffect(() => {
    cancelAnimation(addScale);
    if (!motionOn) {
      addScale.value = 1;
      return;
    }
    addScale.value = addPressed
      ? withTiming(0.94, { duration: DURATIONS.fast })
      : withSpring(1, SPRINGS.snappy);
  }, [addPressed, motionOn, addScale]);

  useEffect(() => {
    cancelAnimation(homeScale);
    cancelAnimation(statsScale);
    if (!motionOn) {
      homeScale.value = 1;
      statsScale.value = 1;
      return;
    }
    homeScale.value =
      pressedTab === 'home'
        ? withTiming(0.94, { duration: DURATIONS.fast })
        : withSpring(1, SPRINGS.snappy);
    statsScale.value =
      pressedTab === 'stats'
        ? withTiming(0.94, { duration: DURATIONS.fast })
        : withSpring(1, SPRINGS.snappy);
  }, [pressedTab, motionOn, homeScale, statsScale]);

  useEffect(() => {
    return () => {
      cancelAnimation(progress);
      cancelAnimation(indicatorX);
      cancelAnimation(addScale);
      cancelAnimation(homeScale);
      cancelAnimation(statsScale);
    };
  }, [progress, indicatorX, addScale, homeScale, statsScale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * (layout.barHeight + layout.bottomOffset + 24) }],
  }));

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.value }],
  }));

  const addAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: addScale.value }],
  }));

  const homeAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: homeScale.value }],
  }));

  const statsAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: statsScale.value }],
  }));

  const handleTabLayout = (tab: 'home' | 'stats') => (e: LayoutChangeEvent) => {
    const { x, width, height } = e.nativeEvent.layout;
    setTabLayouts((prev) => {
      const curr = prev[tab];
      if (curr && curr.x === x && curr.width === width && curr.height === height) {
        return prev;
      }
      return { ...prev, [tab]: { x, width, height } };
    });
  };

  const homeActive = activeTab === 'home';
  const statsActive = activeTab === 'stats';

  if (keyboardOpen) {
    return null;
  }

  return (
    <View
      pointerEvents="box-none"
      style={[styles.outer, { bottom: layout.bottomOffset }]}
    >
      <Animated.View
        pointerEvents={shouldShow ? 'box-none' : 'none'}
        style={[styles.animWrap, { width: layout.barWidth }, animStyle]}
      >
        <HardShadow offset={SHADOWS.md} style={styles.barShadow}>
          <View accessibilityRole="tablist" style={styles.bar}>
            {activeWidth > 0 && (
              <Animated.View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[
                  styles.indicator,
                  { width: activeWidth, height: activeHeight },
                  indicatorStyle,
                ]}
              />
            )}

            <Animated.View onLayout={handleTabLayout('home')} style={homeAnimStyle}>
              <Pressable
                onPress={homeActive ? undefined : onHome}
                onPressIn={() => setPressedTab('home')}
                onPressOut={() => setPressedTab(null)}
                accessibilityRole="tab"
                accessibilityLabel="Home"
                accessibilityState={{ selected: homeActive }}
                style={styles.navBtn}
              >
                <HabitIcon name="home" size={20} color={homeActive ? theme.onAccent : theme.text} />
                <Text maxFontSizeMultiplier={1.2} style={[styles.navLabel, homeActive && styles.navLabelActive]}>
                  HOME
                </Text>
              </Pressable>
            </Animated.View>

            <Animated.View style={[styles.addWrap, addAnimStyle]}>
              <HardShadow offset={SHADOWS.sm}>
                <Pressable
                  onPress={onAdd}
                  onPressIn={() => setAddPressed(true)}
                  onPressOut={() => setAddPressed(false)}
                  accessibilityRole="tab"
                  accessibilityLabel="Add habit"
                  accessibilityState={{ selected: false }}
                  style={styles.addBtn}
                >
                  <HabitIcon name="plus" size={26} color={theme.onAccent} />
                </Pressable>
              </HardShadow>
            </Animated.View>

            <Animated.View onLayout={handleTabLayout('stats')} style={statsAnimStyle}>
              <Pressable
                onPress={statsActive ? undefined : onStats}
                onPressIn={() => setPressedTab('stats')}
                onPressOut={() => setPressedTab(null)}
                accessibilityRole="tab"
                accessibilityLabel="Stats"
                accessibilityState={{ selected: statsActive }}
                style={styles.navBtn}
              >
                <HabitIcon name="stats" size={20} color={statsActive ? theme.onAccent : theme.text} />
                <Text maxFontSizeMultiplier={1.2} style={[styles.navLabel, statsActive && styles.navLabelActive]}>
                  STATS
                </Text>
              </Pressable>
            </Animated.View>
          </View>
        </HardShadow>
      </Animated.View>
    </View>
  );
}

function createStyles(theme: ThemeColors, barHeight: number) {
  return StyleSheet.create({
    outer: {
      position: 'absolute',
      left: 0,
      right: 0,
      alignItems: 'center',
    },
    animWrap: {
      alignItems: 'center',
    },
    barShadow: {
      width: '100%',
    },
    bar: {
      width: '100%',
      height: barHeight,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
      paddingHorizontal: 10,
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    indicator: {
      position: 'absolute',
      left: 0,
      backgroundColor: theme.accent,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
    },
    navBtn: {
      minWidth: 72,
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 4,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    },
    navLabel: {
      fontFamily: FONTS.sansBold,
      fontSize: 10,
      color: theme.text,
      letterSpacing: 0.6,
    },
    navLabelActive: {
      color: theme.onAccent,
    },
    addWrap: {
      marginTop: -16,
    },
    addBtn: {
      width: 54,
      height: 54,
      backgroundColor: theme.accent,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
