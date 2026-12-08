import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BORDERS, FONTS, HabitIcon, HardShadow, SHADOWS, useTheme, type ThemeColors } from '../theme';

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
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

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
      <HabitIcon name="home" size={20} color={homeActive ? theme.onAccent : theme.text} />
      <Text maxFontSizeMultiplier={1.3} style={[styles.navLabel, homeActive && styles.navLabelActive]}>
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
      <HabitIcon name="stats" size={20} color={statsActive ? theme.onAccent : theme.text} />
      <Text maxFontSizeMultiplier={1.3} style={[styles.navLabel, statsActive && styles.navLabelActive]}>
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
          <HabitIcon name="plus" size={28} color={theme.onAccent} />
        </Pressable>
      </HardShadow>

      {statsActive ? <HardShadow offset={SHADOWS.sm}>{statsBtn}</HardShadow> : statsBtn}

      <Pressable
        onPress={onSettings ?? onComingSoon}
        accessibilityRole="button"
        accessibilityLabel={onSettings ? 'Settings' : 'Settings (coming soon)'}
        style={[styles.navBtn, !onSettings && styles.inactiveBtn]}
      >
        <HabitIcon name="user" size={20} color={theme.text} />
        <Text maxFontSizeMultiplier={1.3} style={styles.navLabel}>
          SETTINGS
        </Text>
      </Pressable>
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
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
      backgroundColor: theme.bg,
      borderTopWidth: BORDERS.headerBottom,
      borderTopColor: theme.border,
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
      backgroundColor: theme.accent,
      borderColor: theme.border,
    },
    inactiveBtn: {
      opacity: 0.65,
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
      marginTop: -28,
    },
    addBtn: {
      width: 58,
      height: 58,
      backgroundColor: theme.accent,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
