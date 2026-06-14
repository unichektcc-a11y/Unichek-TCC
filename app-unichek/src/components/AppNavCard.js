import React from 'react';
import { TouchableOpacity, View, Text } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { navCardStyles, shadowForColor } from '../theme/appButtons';

export default function AppNavCard({
  title,
  subtitle,
  icon,
  color = '#6A1B9A',
  featured = false,
  onPress,
  badge,
  style,
  activeOpacity = 0.85,
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={activeOpacity}
      style={[
        featured ? navCardStyles.featured : navCardStyles.default,
        featured && { backgroundColor: color, ...shadowForColor(color) },
        style,
      ]}
    >
      <View
        style={[
          navCardStyles.iconBox,
          featured ? navCardStyles.iconBoxFeatured : { backgroundColor: `${color}18` },
        ]}
      >
        <MaterialCommunityIcons name={icon} size={22} color={featured ? '#FFF' : color} />
      </View>

      <View style={navCardStyles.textWrap}>
        <Text style={featured ? navCardStyles.titleFeatured : navCardStyles.titleDefault}>{title}</Text>
        {subtitle ? (
          <Text style={featured ? navCardStyles.subFeatured : navCardStyles.subDefault}>{subtitle}</Text>
        ) : null}
      </View>

      {badge != null && badge !== 0 ? (
        <View style={navCardStyles.badge}>
          <Text style={navCardStyles.badgeTxt}>{badge}</Text>
        </View>
      ) : (
        <MaterialCommunityIcons
          name="chevron-right"
          size={22}
          color={featured ? 'rgba(255,255,255,0.75)' : '#CCC'}
        />
      )}
    </TouchableOpacity>
  );
}
