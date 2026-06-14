import { useEffect } from 'react';
import { BackHandler } from 'react-native';

/**
 * Intercepta o botão voltar do Android (e equivalentes).
 * O handler deve retornar true se consumiu o evento (não sair do app).
 */
export function useHardwareBack(handler, enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (typeof handler !== 'function') return false;
      return handler() !== false;
    });
    return () => sub.remove();
  }, [handler, enabled]);
}
