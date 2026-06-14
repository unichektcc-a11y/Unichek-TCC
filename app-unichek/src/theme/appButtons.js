import { Platform, StyleSheet } from 'react-native';

export const BTN_RADIUS = 12;
export const BTN_RADIUS_LG = 14;

export function shadowForColor(color) {
  return Platform.select({
    ios: {
      shadowColor: color,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.12,
      shadowRadius: 4,
    },
    android: { elevation: 2 },
  });
}

export function buildButtonStyles(color = '#6A1B9A') {
  return {
    primary: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: color,
      paddingVertical: 14,
      paddingHorizontal: 20,
      borderRadius: BTN_RADIUS_LG,
      gap: 8,
      ...shadowForColor(color),
    },
    primaryText: {
      color: '#FFF',
      fontWeight: '700',
      fontSize: 15,
    },
    outline: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 12,
      paddingHorizontal: 18,
      borderRadius: BTN_RADIUS,
      borderWidth: 1,
      borderColor: color,
      backgroundColor: '#FFF',
      gap: 6,
    },
    outlineText: {
      color,
      fontWeight: '600',
      fontSize: 14,
    },
    ghost: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 10,
      paddingHorizontal: 8,
      gap: 6,
    },
    ghostText: {
      color,
      fontSize: 14,
      fontWeight: '600',
    },
    danger: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#C62828',
      paddingVertical: 14,
      paddingHorizontal: 20,
      borderRadius: BTN_RADIUS_LG,
      gap: 8,
      ...Platform.select({
        ios: {
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: 0.1,
          shadowRadius: 3,
        },
        android: { elevation: 2 },
      }),
    },
    dangerText: {
      color: '#FFF',
      fontWeight: '700',
      fontSize: 14,
    },
    link: {
      paddingVertical: 8,
      paddingHorizontal: 4,
      alignItems: 'center',
    },
    linkText: {
      color,
      fontSize: 13,
      fontWeight: '600',
      textDecorationLine: 'underline',
    },
    disabled: {
      opacity: 0.45,
    },
  };
}

export const navCardStyles = StyleSheet.create({
  featured: {
    borderRadius: BTN_RADIUS_LG,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  default: {
    backgroundColor: '#FFF',
    borderRadius: BTN_RADIUS_LG,
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E8E8E8',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 3,
      },
      android: { elevation: 1 },
    }),
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxFeatured: {
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  textWrap: { flex: 1, marginHorizontal: 12 },
  titleFeatured: { fontSize: 16, fontWeight: '700', color: '#FFF' },
  subFeatured: { fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2, lineHeight: 16 },
  titleDefault: { fontSize: 15, fontWeight: '700', color: '#333' },
  subDefault: { fontSize: 12, color: '#888', marginTop: 2, lineHeight: 16 },
  badge: {
    backgroundColor: '#E65100',
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeTxt: { color: '#FFF', fontWeight: '700', fontSize: 12 },
});
