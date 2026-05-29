import React, { useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, Alert, ActivityIndicator, Image } from 'react-native';
import { getApiUrl } from '../../config/api';
import { LoginCamposAcesso, useLoginSalvo } from '../../components/LoginCamposAcesso';

const ACCENT = '#1A4371';

export default function LoginProfessor({ onBack, onLoginSucesso, onEsqueciSenha, onSolicitarAcesso }) {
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
    <View style={styles.container}>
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

      <TouchableOpacity style={styles.btn} onPress={handleLogin} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#FFF" />
        ) : (
          <Text style={styles.btnTxt}>ENTRAR NO SISTEMA</Text>
        )}
      </TouchableOpacity>

      <View style={styles.footerLinks}>
        <TouchableOpacity onPress={onEsqueciSenha}>
          <Text style={styles.linkText}>Esqueci minha senha</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={onSolicitarAcesso}>
          <Text style={styles.linkText}>Solicitar Acesso</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity onPress={onBack} style={styles.btnVoltar}>
        <Text style={styles.txtVoltar}>Voltar ao início</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 30, justifyContent: 'center', backgroundColor: '#F5F5F5' },
  logoContainer: { alignItems: 'center', marginBottom: 20 },
  logo: { width: 120, height: 120, resizeMode: 'contain' },
  titulo: { fontSize: 24, fontWeight: 'bold', color: ACCENT, textAlign: 'center', marginBottom: 30 },
  btn: { backgroundColor: ACCENT, padding: 20, borderRadius: 10, alignItems: 'center', elevation: 4, marginTop: 8 },
  btnTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 18 },
  btnVoltar: { marginTop: 25 },
  txtVoltar: { color: ACCENT, textAlign: 'center', textDecorationLine: 'underline', fontSize: 16 },
  footerLinks: {
    marginTop: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 10,
  },
  linkText: {
    color: ACCENT,
    fontSize: 13,
    textDecorationLine: 'underline',
  },
});
