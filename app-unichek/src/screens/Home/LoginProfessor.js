import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useState } from 'react';
import { StyleSheet, View, Text, Alert, Image } from 'react-native';
import { getApiUrl } from '../../config/api';
import { LoginCamposAcesso, useLoginSalvo } from '../../components/LoginCamposAcesso';
import AppButton from '../../components/AppButton';

const ACCENT = '#1A4371';

export default function LoginProfessor({ onBack, onLoginSucesso, onEsqueciSenha, onSolicitarAcesso }) {
  const { safeTop } = useEdgeToEdgeScreen(0);
  const login = useLoginSalvo('professor');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    const ra = login.ra.trim();
    if (!ra || !login.senha) {
      return Alert.alert('Aviso', login.raSalvo ? 'Informe sua senha.' : 'Preencha os dados do professor.');
    }

    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const response = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ra, senha: login.senha, tipo: 'professor' }),
      });

      const data = await response.json();

      if (data.success) {
        await login.persistirAposLogin();
        onLoginSucesso(data.user, { senhaDigitada: login.senha });
      } else if (data.codigo === 'usuario_inativo') {
        Alert.alert('Conta inativa', data.message || 'Use "Solicitar acesso" na tela inicial para pedir reativação.');
      } else {
        Alert.alert('Erro', data.message || 'RA ou senha de professor incorretos.');
      }
    } catch (error) {
      console.error(error);
      Alert.alert('Erro', 'Não foi possível conectar ao servidor. Verifique sua rede.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: safeTop }]}>
      <View style={styles.logoContainer}>
        <Image source={require('../../../imgs/APPlogo1.png')} style={styles.logo} />
      </View>

      <Text style={styles.titulo}>Portal do Professor</Text>

      <LoginCamposAcesso
        accentColor={ACCENT}
        ra={login.ra}
        setRa={login.setRa}
        senha={login.senha}
        setSenha={login.setSenha}
        salvarLogin={login.salvarLogin}
        setSalvarLogin={login.setSalvarLogin}
        raSalvo={login.raSalvo}
        onTrocarRa={login.trocarRa}
        raPlaceholder="RA do Professor"
        senhaPlaceholder="Senha"
      />

      <View style={styles.actions}>
        <AppButton title="Entrar" color={ACCENT} onPress={handleLogin} loading={loading} />

        <View style={styles.footerLinks}>
          <AppButton title="Esqueci minha senha" variant="link" color={ACCENT} onPress={onEsqueciSenha} fullWidth={false} />
          <AppButton title="Solicitar acesso" variant="link" color={ACCENT} onPress={onSolicitarAcesso} fullWidth={false} />
        </View>

        <AppButton title="Voltar ao início" variant="ghost" color={ACCENT} onPress={onBack} fullWidth={false} style={styles.voltar} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 30, justifyContent: 'center', backgroundColor: '#F5F5F5' },
  logoContainer: { alignItems: 'center', marginBottom: 20 },
  logo: { width: 120, height: 120, resizeMode: 'contain' },
  titulo: { fontSize: 24, fontWeight: 'bold', color: ACCENT, textAlign: 'center', marginBottom: 30 },
  actions: { width: '100%', alignItems: 'center', marginTop: 8 },
  footerLinks: {
    marginTop: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
  },
  voltar: { marginTop: 12 },
});
