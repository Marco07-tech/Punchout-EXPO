import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BORDERS, COLORS, FONTS } from '../theme';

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

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 80,
    backgroundColor: COLORS.blue,
    borderBottomWidth: BORDERS.standard,
    borderBottomColor: COLORS.ink,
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
    color: COLORS.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    textAlign: 'center',
  },
  actionBtn: {
    minHeight: 36,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: COLORS.white,
    borderWidth: 2,
    borderColor: COLORS.ink,
    justifyContent: 'center',
  },
  actionText: {
    fontFamily: FONTS.sansBold,
    fontSize: 12,
    color: COLORS.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
