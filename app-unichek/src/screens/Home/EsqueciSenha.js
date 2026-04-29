import React, { useState } from 'react';
import { StyleSheet, View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, ScrollView, Image } from 'react-native';
import { getApiUrl } from '../../config/api';

export default function EsqueciSenha({ onBack }) {
  const [ra, setRa] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRecuperar = async () => {
    if (!ra || !email) {
      return Alert.alert("Atenção", "Preencha o RA e o E-mail para continuar.");
    }

    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const response = await fetch(`${baseUrl}/solicitar-senha`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ra, email }),
      });

      const data = await response.json();

      if (data.success) {
        Alert.alert(
          "Solicitação Enviada", 
          "O administrador recebeu seu pedido. Sua senha será resetada para o padrão (123456) em breve."
        );
        onBack();
      } else {
        Alert.alert("Erro", data.message || "Dados não conferem.");
      }
    } catch (error) {
      Alert.alert("Erro", "Falha na conexão com o servidor.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.logoContainer}>
        <Image 
          source={require('../../../imgs/APPlogo1.png')} 
          style={styles.logoPequena} 
        />
      </View>

      <Text style={styles.titulo}>Recuperar Senha</Text>
      <Text style={styles.subtitulo}>
        Informe seus dados cadastrados. Após a análise, sua senha voltará a ser a padrão do sistema.
      </Text>

      <View style={styles.form}>
        <Text style={styles.label}>Seu RA</Text>
        <TextInput 
          style={styles.input} 
          placeholder="Digite seu RA" 
          value={ra}
          maxLength={9}
          onChangeText={setRa} 
          keyboardType="numeric" 
        />

        <Text style={styles.label}>E-mail Cadastrado</Text>
        <TextInput 
          style={styles.input} 
          placeholder="Email para Recuperação" 
          value={email} 
          onChangeText={setEmail} 
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <TouchableOpacity style={styles.btn} onPress={handleRecuperar} disabled={loading}>
          {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.btnTxt}>SOLICITAR RESET</Text>}
        </TouchableOpacity>

        <TouchableOpacity onPress={onBack} style={styles.btnVoltar}>
          <Text style={styles.txtVoltar}>Voltar ao Login</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 30, justifyContent: 'center', backgroundColor: '#F5F5F5' },
  logoContainer: { alignItems: 'center', marginBottom: 10 },
  logoPequena: { width: 80, height: 80, resizeMode: 'contain' },
  titulo: { fontSize: 26, fontWeight: 'bold', color: '#ffd000', textAlign: 'left' },
  subtitulo: { fontSize: 15, color: '#78909C', marginBottom: 30, marginTop: 5, lineHeight: 22 },
  form: { width: '100%' },
  label: { fontSize: 14, fontWeight: 'bold', color: '#ffd000', marginBottom: 5, marginLeft: 5 },
  input: { backgroundColor: '#FFF', padding: 15, borderRadius: 10, marginBottom: 15, borderWidth: 1, borderColor: '#CFD8DC' },
  btn: { backgroundColor: '#ffd000', padding: 18, borderRadius: 10, alignItems: 'center', elevation: 3, marginTop: 10 },
  btnTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  btnVoltar: { marginTop: 20 },
  txtVoltar: { color: '#ffd000', textAlign: 'center', fontSize: 15, textDecorationLine: 'underline' }
});