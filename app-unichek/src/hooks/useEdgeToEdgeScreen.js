import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Safe area superior — preenche a status bar com a cor do header ou fundo da tela.
 * Requer SafeAreaView no App com edges={['left','right','bottom']}.
 */
export function useEdgeToEdgeScreen(headerExtraPad = 12) {
  const insets = useSafeAreaInsets();
  return {
    insets,
    headerPadTop: insets.top + headerExtraPad,
    safeTop: insets.top,
    safeBottom: insets.bottom,
  };
}
