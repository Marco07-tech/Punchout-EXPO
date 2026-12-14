import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from './ThemeContext';

export type IconName =
  | 'drop'
  | 'gym'
  | 'book'
  | 'code'
  | 'home'
  | 'plus'
  | 'stats'
  | 'user'
  | 'settings'
  | 'flame'
  | 'receipt'
  | 'info'
  | 'pencil'
  | 'trash';

interface HabitIconProps {
  name: string;
  color?: string;
  size?: number;
}

/**
 * Crisp geometric icons matching the original SVG symbols without extra dependencies.
 */
export function HabitIcon({ name, color: colorProp, size = 22 }: HabitIconProps) {
  const { theme } = useTheme();
  const color = colorProp ?? theme.text;
  const s = size;
  const stroke = Math.max(2, Math.round(s * 0.1));

  switch (name) {
    case 'drop':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.56,
              height: s * 0.68,
              borderWidth: stroke,
              borderColor: color,
              borderBottomLeftRadius: s * 0.28,
              borderBottomRightRadius: s * 0.28,
              borderTopLeftRadius: s * 0.06,
              borderTopRightRadius: s * 0.28,
              transform: [{ rotate: '-45deg' }],
            }}
          />
        </View>
      );

    case 'gym':
      return (
        <View style={[styles.box, { width: s, height: s, flexDirection: 'row' }]}>
          <View style={{ width: stroke, height: s * 0.3, backgroundColor: color, marginRight: 2 }} />
          <View style={{ width: stroke, height: s * 0.55, backgroundColor: color }} />
          <View style={{ width: s * 0.42, height: stroke, backgroundColor: color }} />
          <View style={{ width: stroke, height: s * 0.55, backgroundColor: color }} />
          <View style={{ width: stroke, height: s * 0.3, backgroundColor: color, marginLeft: 2 }} />
        </View>
      );

    case 'book':
      return (
        <View style={[styles.box, { width: s, height: s, flexDirection: 'row', gap: 1 }]}>
          <View
            style={{
              width: s * 0.38,
              height: s * 0.64,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
          <View
            style={{
              width: s * 0.38,
              height: s * 0.64,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
        </View>
      );

    case 'code':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <Text style={{ color, fontSize: s * 0.62, fontWeight: '700', lineHeight: s * 0.78 }}>
            {'</>'}
          </Text>
        </View>
      );

    case 'home':
      return (
        <View style={[styles.box, { width: s, height: s, gap: 2 }]}>
          <View style={{ flexDirection: 'row', gap: 2 }}>
            <View style={{ width: s * 0.3, height: s * 0.3, borderWidth: stroke, borderColor: color }} />
            <View style={{ width: s * 0.3, height: s * 0.3, borderWidth: stroke, borderColor: color }} />
          </View>
          <View style={{ flexDirection: 'row', gap: 2 }}>
            <View style={{ width: s * 0.3, height: s * 0.3, borderWidth: stroke, borderColor: color }} />
            <View style={{ width: s * 0.3, height: s * 0.3, borderWidth: stroke, borderColor: color }} />
          </View>
        </View>
      );

    case 'plus':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View style={{ position: 'absolute', width: s * 0.65, height: stroke + 1, backgroundColor: color }} />
          <View style={{ position: 'absolute', width: stroke + 1, height: s * 0.65, backgroundColor: color }} />
        </View>
      );

    case 'stats':
      return (
        <View
          style={[
            styles.box,
            { width: s, height: s, flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingBottom: 2 },
          ]}
        >
          <View style={{ width: stroke + 1, height: s * 0.36, backgroundColor: color }} />
          <View style={{ width: stroke + 1, height: s * 0.68, backgroundColor: color }} />
          <View style={{ width: stroke + 1, height: s * 0.52, backgroundColor: color }} />
        </View>
      );

    case 'user':
      return (
        <View style={[styles.box, { width: s, height: s, gap: 2 }]}>
          <View
            style={{
              width: s * 0.36,
              height: s * 0.36,
              borderRadius: s * 0.18,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
          <View
            style={{
              width: s * 0.62,
              height: s * 0.28,
              borderWidth: stroke,
              borderBottomWidth: 0,
              borderColor: color,
            }}
          />
        </View>
      );

    case 'settings': {
      const ringSize = s * 0.56;
      const toothLen = s * 0.84;
      const toothThick = Math.max(2, stroke);
      const ringStroke = Math.max(3, Math.round(s * 0.16));
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View style={{ position: 'absolute', width: toothThick, height: toothLen, backgroundColor: color }} />
          <View style={{ position: 'absolute', width: toothLen, height: toothThick, backgroundColor: color }} />
          <View
            style={{
              position: 'absolute',
              width: toothThick,
              height: toothLen,
              backgroundColor: color,
              transform: [{ rotate: '45deg' }],
            }}
          />
          <View
            style={{
              position: 'absolute',
              width: toothThick,
              height: toothLen,
              backgroundColor: color,
              transform: [{ rotate: '-45deg' }],
            }}
          />
          <View
            style={{
              width: ringSize,
              height: ringSize,
              borderRadius: ringSize / 2,
              borderWidth: ringStroke,
              borderColor: color,
            }}
          />
        </View>
      );
    }

    case 'flame':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <Text style={{ color, fontSize: s * 0.85, fontWeight: '700', lineHeight: s }}>
            ▲
          </Text>
        </View>
      );

    case 'receipt':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.56,
              height: s * 0.72,
              borderWidth: stroke,
              borderColor: color,
              justifyContent: 'center',
              paddingHorizontal: 2,
              gap: 2,
            }}
          >
            <View style={{ height: stroke, backgroundColor: color }} />
            <View style={{ height: stroke, backgroundColor: color, width: '70%' }} />
          </View>
        </View>
      );

    case 'back':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <Text style={{ color, fontSize: s * 0.85, fontWeight: '700', lineHeight: s }}>
            ←
          </Text>
        </View>
      );

    case 'pencil':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <Text style={{ color, fontSize: s * 0.78, fontWeight: '700', lineHeight: s }}>
            ✎
          </Text>
        </View>
      );

    case 'trash':
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.52,
              height: stroke,
              backgroundColor: color,
              marginBottom: 2,
            }}
          />
          <View
            style={{
              width: s * 0.44,
              height: s * 0.5,
              borderWidth: stroke,
              borderTopWidth: 0,
              borderColor: color,
            }}
          />
        </View>
      );

    default:
      return (
        <View style={[styles.box, { width: s, height: s }]}>
          <View
            style={{
              width: s * 0.68,
              height: s * 0.68,
              borderWidth: stroke,
              borderColor: color,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color, fontSize: s * 0.48, fontWeight: '700', lineHeight: s * 0.55 }}>i</Text>
          </View>
        </View>
      );
  }
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
