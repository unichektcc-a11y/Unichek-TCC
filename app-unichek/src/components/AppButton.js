import React from 'react';
import { TouchableOpacity, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { buildButtonStyles, BTN_RADIUS_LG } from '../theme/appButtons';

const SIZES = {
  sm: { py: 10, px: 14, font: 13, icon: 16 },
  md: { py: 14, px: 20, font: 15, icon: 18 },
  lg: { py: 16, px: 22, font: 16, icon: 20 },
};

export default function AppButton({
  title,
  onPress,
  color = '#6A1B9A',
  variant = 'primary',
  icon,
  iconRight,
  loading = false,
  disabled = false,
  style,
  textStyle,
  size = 'md',
  fullWidth = true,
  children,
  activeOpacity = 0.85,
}) {
  const styles = buildButtonStyles(color);
  const dim = SIZES[size] || SIZES.md;
  const isDisabled = disabled || loading;

  let containerStyle = styles.primary;
  let labelStyle = styles.primaryText;

  if (variant === 'outline') {
    containerStyle = styles.outline;
    labelStyle = styles.outlineText;
  } else if (variant === 'ghost') {
    containerStyle = styles.ghost;
    labelStyle = styles.ghostText;
  } else if (variant === 'danger') {
    containerStyle = styles.danger;
    labelStyle = styles.dangerText;
  } else if (variant === 'link') {
    containerStyle = styles.link;
    labelStyle = styles.linkText;
  }

  const sizeStyle =
    variant === 'primary' || variant === 'danger'
      ? { paddingVertical: dim.py, paddingHorizontal: dim.px, borderRadius: BTN_RADIUS_LG }
      : variant === 'outline'
        ? { paddingVertical: dim.py - 2, paddingHorizontal: dim.px - 2 }
        : {};

  const content = children ?? (
    <>
      {loading ? (
        <ActivityIndicator color={variant === 'outline' || variant === 'ghost' || variant === 'link' ? color : '#FFF'} />
      ) : (
        <>
          {icon ? (
            <MaterialCommunityIcons
              name={icon}
              size={dim.icon}
              color={variant === 'outline' || variant === 'ghost' || variant === 'link' ? color : '#FFF'}
            />
          ) : null}
          {title ? <Text style={[labelStyle, { fontSize: dim.font }, textStyle]}>{title}</Text> : null}
          {iconRight ? (
            <MaterialCommunityIcons
              name={iconRight}
              size={dim.icon - 2}
              color={variant === 'outline' || variant === 'ghost' || variant === 'link' ? color : '#FFF'}
            />
          ) : null}
        </>
      )}
    </>
  );

  const stretch = fullWidth && variant !== 'ghost' && variant !== 'link';

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={activeOpacity}
      style={[
        containerStyle,
        sizeStyle,
        stretch && local.full,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {content}
    </TouchableOpacity>
  );
}

const local = StyleSheet.create({
  full: { width: '100%', alignSelf: 'center' },
});
