import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export default function AppChipButton({ label, icon, color = '#6A1B9A', onPress, style }) {
  return (
    <TouchableOpacity
      style={[styles.chip, { borderColor: `${color}44`, backgroundColor: '#FFF' }, style]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <View style={[styles.iconBg, { backgroundColor: `${color}14` }]}>
        <MaterialCommunityIcons name={icon} size={18} color={color} />
      </View>
      <Text style={[styles.label, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    marginRight: 8,
  },
  iconBg: {
    width: 30,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  label: { fontSize: 13, fontWeight: '600' },
});
