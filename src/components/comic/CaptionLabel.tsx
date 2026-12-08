import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { BORDERS, FONTS, HardShadow, useTheme, type ThemeColors } from '../../theme';

interface CaptionLabelProps {
  label: string;
  style?: StyleProp<ViewStyle>;
}

/** Comic caption box for section headers; crisp rectangle, 2px border, small shadow. */
export const CaptionLabel = memo(function CaptionLabel({ label, style }: CaptionLabelProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <HardShadow offset={2} style={[styles.shadow, style]}>
      <View style={styles.box}>
        <Text maxFontSizeMultiplier={1.2} style={styles.text}>
          {label}
        </Text>
      </View>
    </HardShadow>
  );
});

function createStyles(theme: ThemeColors) {
  return StyleSheet.create({
    shadow: {
      alignSelf: 'flex-start',
    },
    box: {
      backgroundColor: theme.captionBg,
      borderWidth: BORDERS.tag,
      borderColor: theme.border,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    text: {
      fontFamily: FONTS.sansBold,
      fontSize: 11,
      color: theme.captionText,
      textTransform: 'uppercase',
      letterSpacing: 0.7,
    },
  });
}
