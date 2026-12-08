import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BORDERS, FONTS, HardShadow, LIGHT_COLORS, SHADOWS, ThemeContext, type ThemeColors } from '../theme';

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Root crash boundary. Catches unexpected render errors without touching
 * AsyncStorage and offers an on-brand Restart action.
 */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught UI error:', error, info.componentStack);
  }

  private handleRestart = (): void => {
    this.setState({ hasError: false });
    try {
      router.replace('/');
    } catch {
      // If router is not ready, clearing error state re-mounts the tree.
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <ThemeContext.Consumer>
        {(ctx) => {
          const theme = ctx?.theme ?? LIGHT_COLORS;
          const styles = createStyles(theme);
          return (
            <View style={styles.screen}>
              <HardShadow offset={SHADOWS.lg}>
                <View style={styles.card}>
                  <Text style={styles.subtitle}>PUNCHOUT</Text>
                  <Text style={styles.title}>Something went wrong</Text>
                  <Text style={styles.note}>
                    Your saved habits and history are safe on this device.
                  </Text>
                  <HardShadow offset={SHADOWS.md} style={styles.btnWrap}>
                    <Pressable
                      onPress={this.handleRestart}
                      accessibilityRole="button"
                      accessibilityLabel="Restart app"
                      style={({ pressed }) => [styles.btn, pressed && styles.pressed]}
                    >
                      <Text style={styles.btnText}>Restart</Text>
                    </Pressable>
                  </HardShadow>
                </View>
              </HardShadow>
            </View>
          );
        }}
      </ThemeContext.Consumer>
    );
  }
}

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.bg,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    card: {
      backgroundColor: theme.surface,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      padding: 20,
      maxWidth: 360,
      width: '100%',
    },
    subtitle: {
      fontFamily: FONTS.monoBold,
      fontSize: 11,
      letterSpacing: 1.2,
      color: theme.textMuted,
    },
    title: {
      fontFamily: FONTS.sansBold,
      fontSize: 22,
      color: theme.text,
      marginTop: 6,
    },
    note: {
      fontFamily: FONTS.sans,
      fontSize: 14,
      lineHeight: 20,
      color: theme.text,
      marginTop: 10,
    },
    btnWrap: {
      marginTop: 18,
    },
    btn: {
      minHeight: 44,
      backgroundColor: theme.accent,
      borderWidth: BORDERS.standard,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 18,
      paddingVertical: 12,
    },
    btnText: {
      fontFamily: FONTS.sansBold,
      fontSize: 15,
      color: theme.onAccent,
    },
    pressed: {
      transform: [{ translateX: 2 }, { translateY: 2 }],
    },
  });
}
