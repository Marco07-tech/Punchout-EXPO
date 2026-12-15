import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BORDERS, FONTS, useTheme, type ThemeColors } from '../theme';

export interface BannerAction {
  label: string;
  onPress: () => void;
}

export interface BannerState {
  message: string;
  action?: BannerAction;
}

interface TimedBannerProps {
  message: string | null;
  action?: BannerAction;
  onDismiss?: () => void;
  topOffset: number;
}

/** Hook for managing a timed banner with an optional action button. */
export function useTimedBanner() {
  const [banner, setBanner] = useState<BannerState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissBanner = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setBanner(null);
  }, []);

  const showBanner = useCallback(
    (message: string, ms = 2500, action?: BannerAction) => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      setBanner({ message, action });
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setBanner(null);
      }, ms);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { banner, showBanner, dismissBanner };
}

/** Top notification banner with an optional action button. */
export function TimedBanner({
  message,
  action,
  onDismiss,
  topOffset,
}: TimedBannerProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  if (!message) return null;

  return (
    <View style={[styles.banner, { top: topOffset }]} accessibilityLiveRegion="polite">
      <Text style={styles.text}>{message}</Text>
      {action && (
        <Pressable
          onPress={() => {
            onDismiss?.();
            action.onPress();
          }}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          style={styles.actionBtn}
        >
          <Text style={styles.actionText}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    banner: {
      position: 'absolute',
      left: 0,
      right: 0,
      zIndex: 80,
      backgroundColor: theme.accent,
      borderBottomWidth: BORDERS.standard,
      borderBottomColor: theme.border,
      paddingVertical: 10,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    text: {
      fontFamily: FONTS.sansBold,
      fontSize: 13,
      color: theme.onAccent,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      textAlign: 'center',
    },
    actionBtn: {
      minHeight: 48,
      paddingHorizontal: 12,
      paddingVertical: 4,
      backgroundColor: theme.surface,
      borderWidth: 2,
      borderColor: theme.border,
      justifyContent: 'center',
    },
    actionText: {
      fontFamily: FONTS.sansBold,
      fontSize: 12,
      color: theme.text,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
  });
}
