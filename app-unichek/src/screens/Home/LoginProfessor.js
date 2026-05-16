import React, { useState } from 'react';
import { StyleSheet, View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, Image } from 'react-native';
import { getApiUrl } from '../../config/api'; 

export default function LoginProfessor({ onBack, onLoginSucesso, onEsqueciSenha, onSolicitarAcesso }) {
  const [ra, setRa] = useState(''); 
  const [senha, setSenha] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!ra || !senha) return Alert.alert("Aviso", "Preencha os dados do Professor");

    setLoading(true);
    try {
      const baseUrl = await getApiUrl(); 
      const response = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ra, senha, tipo: 'professor' }),
      });

      const data = await response.json();

      if (data.success) {
        onLoginSucesso(data.user, { senhaDigitada: senha });
      } else {
        Alert.alert("Erro", data.message || "RA ou Senha de Professor incorretos.");
      }
    } catch (error) {
      console.error(error);
      Alert.alert("Erro", "Não foi possível conectar ao servidor. Verifique sua rede.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.logoContainer}>
        <Image 
          source={require('../../../imgs/APPlogo1.png')} 
          style={styles.logo} 
        />
      </View>

      <Text style={styles.titulo}>Portal do Professor</Text>
      
      <TextInput 
        style={styles.input} 
        placeholder="RA do Professor" 
        value={ra} 
        onChangeText={setRa}
        maxLength={9}
        keyboardType="numeric" 
      />
      
      <TextInput 
        style={styles.input} 
        placeholder="Senha" 
        value={senha} 
        onChangeText={setSenha} 
        secureTextEntry 
      />

      <TouchableOpacity style={styles.btn} onPress={handleLogin} disabled={loading}>
        {loading ? (
          <ActivityIndicator color="#FFF" />
        ) : (
          <Text style={styles.btnTxt}>ENTRAR NO SISTEMA</Text>
        )}
      </TouchableOpacity>

      {/* Links de suporte padronizados */}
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
  titulo: { fontSize: 24, fontWeight: 'bold', color: '#1A4371', textAlign: 'center', marginBottom: 30 },
  input: { backgroundColor: '#FFF', padding: 18, borderRadius: 10, marginBottom: 15, elevation: 2, borderWidth: 1, borderColor: '#DDD' },
  btn: { backgroundColor: '#1A4371', padding: 20, borderRadius: 10, alignItems: 'center', elevation: 4 },
  btnTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 18 },
  btnVoltar: { marginTop: 25 },
  txtVoltar: { color: '#1A4371', textAlign: 'center', textDecorationLine: 'underline', fontSize: 16 },
  footerLinks: {
    marginTop: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 10,
  },
  linkText: {
    color: '#1A4371', 
    fontSize: 13,
    textDecorationLine: 'underline',
  },
});