import {
  Canvas,
  Circle,
  Group,
  Image as SkiaImage,
  Skia,
  makeImageFromView,
  type SkImage,
} from '@shopify/react-native-skia';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {
  CAPTURE_TIMEOUT_MS,
  FALLBACK_FADE_MS,
  REVEAL_MS,
  maxRevealRadius,
  revealRadius,
} from '../../logic/pullCord';
import { useStore } from '../../state/StoreContext';
import { useTheme } from '../../theme';

export interface RevealProblem {
  time: string;
  message: string;
}

const MAX_REVEAL_PROBLEMS = 20;
const revealProblemLog: RevealProblem[] = [];

function recordRevealProblem(message: string): void {
  revealProblemLog.push({ time: new Date().toISOString(), message });
  if (revealProblemLog.length > MAX_REVEAL_PROBLEMS) {
    revealProblemLog.splice(0, revealProblemLog.length - MAX_REVEAL_PROBLEMS);
  }
  console.warn(`[ThemeReveal] ${message}`);
}

/** Return recent in-memory theme reveal capture/fallback diagnostics. */
export function getRevealProblems(): readonly RevealProblem[] {
  return revealProblemLog;
}

export interface RevealAnchor {
  x: number;
  y: number;
}

export interface ThemeRevealContextValue {
  isRevealing: boolean;
  triggerReveal: (
    anchor: RevealAnchor,
    applyTheme: () => Promise<boolean>
  ) => Promise<boolean>;
  cancelReveal: () => void;
}

const ThemeRevealContext = createContext<ThemeRevealContextValue | null>(null);

interface RevealSession {
  image: SkImage;
  anchor: RevealAnchor;
  maxRadius: number;
}

function waitTwoFrames(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });
}

type SnapshotTarget = React.Component<unknown, unknown> | null;

async function captureRootWithTimeout(
  rootRef: React.RefObject<React.ComponentRef<typeof View> | null>,
  timeoutMs: number
): Promise<SkImage | null> {
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const capturePromise = makeImageFromView(
    rootRef as unknown as React.RefObject<SnapshotTarget>
  )
    .then((img) => {
      if (timedOut && img) {
        try {
          img.dispose();
        } catch {
          // Ignore disposal error on late image
        }
        return null;
      }
      return img;
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      recordRevealProblem(`Snapshot capture failed: ${msg}`);
      return null;
    });

  const timeoutPromise = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      recordRevealProblem(`Snapshot capture timed out after ${timeoutMs} ms`);
      resolve(null);
    }, timeoutMs);
  });

  try {
    return await Promise.race([capturePromise, timeoutPromise]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

/**
 * Provides the full-screen Skia circular theme reveal over the app root view.
 * Captures the previous theme before switching, then expands a circular hole
 * from the pull-cord anchor to reveal the new theme underneath.
 */
export function ThemeRevealProvider({ children }: { children: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  const { theme } = useTheme();
  const { motionOn } = useStore();

  const rootRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const revealingRef = useRef(false);
  const sessionIdRef = useRef(0);

  const [session, setSession] = useState<RevealSession | null>(null);
  const [fallbackBg, setFallbackBg] = useState<string | null>(null);

  const revealStarted = useSharedValue(0);
  const revealProgress = useSharedValue(0);
  const fallbackOpacity = useSharedValue(0);

  // Dispose the SkImage only after the Canvas holding it has unmounted.
  useEffect(() => {
    const img = session?.image;
    return () => {
      if (img) {
        try {
          img.dispose();
        } catch {
          // Ignore if already disposed
        }
      }
    };
  }, [session]);

  const cancelReveal = useCallback(() => {
    sessionIdRef.current += 1;
    revealingRef.current = false;
    cancelAnimation(revealProgress);
    cancelAnimation(fallbackOpacity);
    revealStarted.set(0);
    revealProgress.set(0);
    fallbackOpacity.set(0);
    setSession(null);
    setFallbackBg(null);
  }, [fallbackOpacity, revealProgress, revealStarted]);

  const finishReveal = useCallback((id: number) => {
    if (sessionIdRef.current !== id) return;
    revealingRef.current = false;
    revealStarted.set(0);
    revealProgress.set(0);
    setSession(null);
  }, [revealProgress, revealStarted]);

  const finishFallback = useCallback((id: number) => {
    if (sessionIdRef.current !== id) return;
    revealingRef.current = false;
    fallbackOpacity.set(0);
    setFallbackBg(null);
  }, [fallbackOpacity]);

  const triggerReveal = useCallback(
    async (
      anchor: RevealAnchor,
      applyTheme: () => Promise<boolean>
    ): Promise<boolean> => {
      if (revealingRef.current) {
        return false;
      }

      if (!motionOn) {
        return applyTheme();
      }

      const id = ++sessionIdRef.current;
      revealingRef.current = true;
      const previousBg = theme.bg;

      const snapshot = await captureRootWithTimeout(rootRef, CAPTURE_TIMEOUT_MS);
      if (sessionIdRef.current !== id) {
        if (snapshot) {
          try {
            snapshot.dispose();
          } catch {
            // Ignore
          }
        }
        return false;
      }

      if (!snapshot) {
        // Fallback: short cross-fade if snapshot failed or timed out.
        setFallbackBg(previousBg);
        fallbackOpacity.set(1);
        const ok = await applyTheme();
        if (sessionIdRef.current !== id || !ok) {
          cancelReveal();
          return ok;
        }
        await waitTwoFrames();
        if (sessionIdRef.current !== id) return ok;
        fallbackOpacity.set(
          withTiming(
            0,
            { duration: FALLBACK_FADE_MS, easing: Easing.out(Easing.quad) },
            (finished) => {
              if (finished) {
                runOnJS(finishFallback)(id);
              }
            }
          )
        );
        return ok;
      }

      const maxRadius = maxRevealRadius(anchor.x, anchor.y, width, height);
      revealStarted.set(0);
      revealProgress.set(0);
      setSession({ image: snapshot, anchor, maxRadius });

      // Apply and persist theme immediately without waiting for animation.
      const savePromise = applyTheme();
      void savePromise.then((saved) => {
        if (!saved && sessionIdRef.current === id) {
          cancelReveal();
        }
      });

      await waitTwoFrames();
      if (sessionIdRef.current !== id) {
        cancelReveal();
        return false;
      }

      revealStarted.set(1);
      revealProgress.set(
        withTiming(
          1,
          { duration: REVEAL_MS, easing: Easing.linear },
          (finished) => {
            if (finished) {
              runOnJS(finishReveal)(id);
            }
          }
        )
      );

      return await savePromise;
    },
    [
      cancelReveal,
      fallbackOpacity,
      finishFallback,
      finishReveal,
      height,
      motionOn,
      revealProgress,
      revealStarted,
      theme.bg,
      width,
    ]
  );

  const activeAnchorX = session?.anchor.x ?? 0;
  const activeAnchorY = session?.anchor.y ?? 0;
  const activeMaxRadius = session?.maxRadius ?? 0;

  const clipPath = useDerivedValue(() => {
    if (revealStarted.value === 0 || activeMaxRadius <= 0) {
      return Skia.Path.Make();
    }
    const r = revealRadius(revealProgress.value, activeMaxRadius);
    return Skia.Path.Circle(activeAnchorX, activeAnchorY, r);
  }, [activeAnchorX, activeAnchorY, activeMaxRadius]);

  const ringRadius = useDerivedValue(() => {
    if (revealStarted.value === 0 || activeMaxRadius <= 0) {
      return 0;
    }
    return revealRadius(revealProgress.value, activeMaxRadius);
  }, [activeMaxRadius]);

  const ringOpacity = useDerivedValue(() => {
    if (revealStarted.value === 0) return 0;
    return Math.max(0, (1 - revealProgress.value) * 0.8);
  });

  const fallbackStyle = useAnimatedStyle(() => ({
    opacity: fallbackOpacity.value,
  }));

  const value = useMemo<ThemeRevealContextValue>(
    () => ({
      isRevealing: session !== null || fallbackBg !== null,
      triggerReveal,
      cancelReveal,
    }),
    [session, fallbackBg, triggerReveal, cancelReveal]
  );

  const memoChildren = useMemo(() => children, [children]);

  return (
    <ThemeRevealContext.Provider value={value}>
      <View ref={rootRef} collapsable={false} style={styles.root}>
        {memoChildren}
      </View>

      {session !== null && (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.overlay}
        >
          <Canvas style={styles.canvas}>
            <Group clip={clipPath} invertClip>
              <SkiaImage
                image={session.image}
                x={0}
                y={0}
                width={width}
                height={height}
                fit="cover"
              />
            </Group>
            <Circle
              cx={session.anchor.x}
              cy={session.anchor.y}
              r={ringRadius}
              style="stroke"
              strokeWidth={2}
              color={theme.accent}
              opacity={ringOpacity}
            />
          </Canvas>
        </View>
      )}

      {fallbackBg !== null && (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.overlay, { backgroundColor: fallbackBg }, fallbackStyle]}
        />
      )}
    </ThemeRevealContext.Provider>
  );
}

/** Access the root theme reveal controller. */
export function useThemeReveal(): ThemeRevealContextValue {
  const ctx = useContext(ThemeRevealContext);
  if (!ctx) {
    throw new Error('useThemeReveal must be used inside a ThemeRevealProvider');
  }
  return ctx;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 9999,
  },
  canvas: {
    flex: 1,
  },
});
