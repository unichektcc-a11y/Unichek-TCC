import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'unichek_login_salvo_';

function chave(tipo) {
  return `${PREFIX}${String(tipo || '').toLowerCase()}`;
}

export async function carregarLoginSalvo(tipo) {
  try {
    const raw = await AsyncStorage.getItem(chave(tipo));
    if (!raw) return null;
    const data = JSON.parse(raw);
    const ra = String(data?.ra || '').trim();
    if (!ra) return null;
    return { ra };
  } catch {
    return null;
  }
}

export async function salvarLoginSalvo(tipo, ra) {
  const t = String(ra || '').trim();
  if (!t) return;
  await AsyncStorage.setItem(chave(tipo), JSON.stringify({ ra: t }));
}

export async function limparLoginSalvo(tipo) {
  await AsyncStorage.removeItem(chave(tipo));
}
