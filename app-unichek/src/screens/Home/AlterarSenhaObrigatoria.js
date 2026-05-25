import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
} from 'react-native';
import { getApiUrl } from '../../config/api';

/**
 * Primeiro acesso ou após reset: tela escurecida com cartão central (sem Modal — evita falha em alguns builds Expo/Android).
 */
export default function AlterarSenhaObrigatoria({
  perfilTipo,
  ra,
  senhaAtual,
  onConcluir,
  onCancelar,
}) {
  const [nova, setNova] = useState('');
  const [confirma, setConfirma] = useState('');
  const [loading, setLoading] = useState(false);

  const enviar = async () => {
    const n = nova.trim();
    if (n.length < 8 || !/[a-zA-Z]/.test(n) || !/[0-9]/.test(n)) {
      return Alert.alert(
        'Atenção',
        'A senha deve ter no mínimo 8 caracteres, com letras e números.',
      );
    }
    if (n !== confirma.trim()) {
      return Alert.alert('Atenção', 'Os dois campos precisam ser iguais. Confira a repetição da senha.');
    }

    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const response = await fetch(`${baseUrl}/auth/definir-nova-senha-obrigatoria`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ra,
          tipo: perfilTipo,
          senha_atual: senhaAtual,
          nova_senha: n,
        }),
      });
      const data = await response.json();
      if (data.success) {
        Alert.alert('Senha atualizada', 'Sua nova senha foi registrada com sucesso.');
        onConcluir(data.user);
      } else {
        Alert.alert('Não foi possível alterar', data.message || 'Tente novamente.');
      }
    } catch (e) {
      Alert.alert('Erro', 'Falha ao conectar ao servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.screenRoot}>
      <KeyboardAvoidingView
        style={styles.keyboardWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollInner}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <View style={styles.card}>
            <View style={styles.logoWrap}>
              <Image source={require('../../../imgs/APPlogo1.png')} style={styles.logo} />
            </View>
            <Text style={styles.titulo}>Crie sua senha</Text>
            <Text style={styles.sub}>
              Escolha uma senha de uso pessoal e confirme no segundo campo. Depois você entra no app normalmente.
            </Text>

            <Text style={styles.label}>Nova senha</Text>
            <TextInput
              style={styles.input}
              placeholder="Digite a senha desejada"
              placeholderTextColor="#90A4AE"
              secureTextEntry
              value={nova}
              onChangeText={setNova}
              editable={!loading}
            />

            <Text style={styles.label}>Repetir senha</Text>
            <TextInput
              style={styles.input}
              placeholder="Digite a mesma senha novamente"
              placeholderTextColor="#90A4AE"
              secureTextEntry
              value={confirma}
              onChangeText={setConfirma}
              editable={!loading}
            />

            <TouchableOpacity style={styles.btn} onPress={enviar} disabled={loading}>
              {loading ? (
                <ActivityIndicator color="#1A4371" />
              ) : (
                <Text style={styles.btnTxt}>CONFIRMAR</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity onPress={onCancelar} style={styles.link} disabled={loading}>
              <Text style={styles.linkTxt}>Sair e voltar ao início</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  /** Ocupa toda a área útil — não depende de Modal (mais confiável no Expo/Android). */
  screenRoot: {
    flex: 1,
    backgroundColor: 'rgba(33, 33, 33, 0.92)',
  },
  keyboardWrap: {
    flex: 1,
  },
  scrollInner: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 32,
  },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 18,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
  },
  logoWrap: { alignItems: 'center', marginBottom: 10 },
  logo: { width: 52, height: 52, resizeMode: 'contain' },
  titulo: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1A4371',
    textAlign: 'center',
    marginBottom: 8,
  },
  sub: {
    fontSize: 13,
    color: '#78909C',
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 18,
  },
  label: { fontSize: 12, fontWeight: 'bold', color: '#546E7A', marginBottom: 6, marginLeft: 2 },
  input: {
    backgroundColor: '#F5F5F5',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    fontSize: 15,
  },
  btn: {
    backgroundColor: '#ffd000',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 6,
  },
  btnTxt: { color: '#1A4371', fontWeight: 'bold', fontSize: 15 },
  link: { marginTop: 16, alignItems: 'center', paddingVertical: 8 },
  linkTxt: { color: '#a52514', fontSize: 14, textDecorationLine: 'underline' },
});
