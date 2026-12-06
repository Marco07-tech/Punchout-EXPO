import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BORDERS, COLORS, FONTS, HabitIcon, HardShadow, SHADOWS } from '../theme';

interface BottomNavProps {
  bottomInset: number;
  activeTab?: 'home' | 'stats';
  onHome?: () => void;
  onAdd: () => void;
  onStats?: () => void;
  onSettings?: () => void;
  onComingSoon?: () => void;
}

/** Fixed bottom navigation bar matching the original Home/Add/Stats/Settings tabs. */
export function BottomNav({
  bottomInset,
  activeTab = 'home',
  onHome,
  onAdd,
  onStats,
  onSettings,
  onComingSoon,
}: BottomNavProps) {
  const homeActive = activeTab === 'home';
  const statsActive = activeTab === 'stats';

  const homeBtn = (
    <Pressable
      onPress={homeActive ? undefined : onHome}
      accessibilityRole="button"
      accessibilityLabel="Home"
      accessibilityState={{ selected: homeActive }}
      style={[styles.navBtn, homeActive && styles.navBtnActive]}
    >
      <HabitIcon name="home" size={20} />
      <Text maxFontSizeMultiplier={1.3} style={styles.navLabel}>
        HOME
      </Text>
    </Pressable>
  );

  const statsBtn = (
    <Pressable
      onPress={statsActive ? undefined : onStats ?? onComingSoon}
      accessibilityRole="button"
      accessibilityLabel="Stats"
      accessibilityState={{ selected: statsActive }}
      style={[styles.navBtn, statsActive && styles.navBtnActive]}
    >
      <HabitIcon name="stats" size={20} />
      <Text maxFontSizeMultiplier={1.3} style={styles.navLabel}>
        STATS
      </Text>
    </Pressable>
  );

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(12, bottomInset) }]}>
      {homeActive ? <HardShadow offset={SHADOWS.sm}>{homeBtn}</HardShadow> : homeBtn}

      <HardShadow offset={SHADOWS.md} style={styles.addWrap}>
        <Pressable
          onPress={onAdd}
          accessibilityRole="button"
          accessibilityLabel="Add habit"
          style={styles.addBtn}
        >
          <HabitIcon name="plus" size={28} />
        </Pressable>
      </HardShadow>

      {statsActive ? <HardShadow offset={SHADOWS.sm}>{statsBtn}</HardShadow> : statsBtn}

      <Pressable
        onPress={onSettings ?? onComingSoon}
        accessibilityRole="button"
        accessibilityLabel={onSettings ? 'Settings' : 'Settings (coming soon)'}
        style={[styles.navBtn, !onSettings && styles.inactiveBtn]}
      >
        <HabitIcon name="user" size={20} />
        <Text maxFontSizeMultiplier={1.3} style={styles.navLabel}>
          SETTINGS
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    paddingTop: 10,
    paddingHorizontal: 12,
    backgroundColor: COLORS.paper,
    borderTopWidth: BORDERS.headerBottom,
    borderTopColor: COLORS.ink,
  },
  navBtn: {
    minWidth: 64,
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderWidth: BORDERS.standard,
    borderColor: 'transparent',
  },
  navBtnActive: {
    backgroundColor: COLORS.blue,
    borderColor: COLORS.ink,
  },
  inactiveBtn: {
    opacity: 0.65,
  },
  navLabel: {
    fontFamily: FONTS.sansBold,
    fontSize: 10,
    color: COLORS.ink,
    letterSpacing: 0.6,
  },
  addWrap: {
    marginTop: -28,
  },
  addBtn: {
    width: 58,
    height: 58,
    backgroundColor: COLORS.blue,
    borderWidth: BORDERS.standard,
    borderColor: COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
