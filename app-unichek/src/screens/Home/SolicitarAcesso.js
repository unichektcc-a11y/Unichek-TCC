import React, { useState } from 'react';
import { StyleSheet, View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, ScrollView, Image } from 'react-native'; // <--- Adicionei Image aqui
import { Picker } from '@react-native-picker/picker'; 
import { getApiUrl } from '../../config/api';

export default function SolicitarAcesso({ onBack }) {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [ra, setRa] = useState('');
  const [tipo, setTipo] = useState('aluno');
  const [loading, setLoading] = useState(false);

  const handleSolicitar = async () => {
    const nomeT = nome.trim();
    const emailT = email.trim();
    const raT = ra.trim();
    if (!nomeT || !emailT || !raT) {
      return Alert.alert("Atenção", "Por favor, preencha nome, e-mail e RA.");
    }

    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const response = await fetch(`${baseUrl}/solicitar-acesso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: nomeT, ra: raT, email: emailT, tipo }),
      });

      const data = await response.json();

      if (data.success) {
        Alert.alert("Sucesso!", "Sua solicitação foi enviada. Aguarde a aprovação de um administrador.");
        onBack(); 
      } else {
        Alert.alert("Erro", data.message || "Não foi possível enviar a solicitação.");
      }
    } catch (error) {
      Alert.alert("Erro", "Falha na conexão com o servidor.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Coloquei a Logo dentro do ScrollView para não dar erro de retorno */}
      <View style={styles.logoContainer}>
        <Image 
          source={require('../../../imgs/APPlogo1.png')} 
          style={styles.logoPequena} 
        />
      </View>
      
      <Text style={styles.titulo}>Solicitar Acesso</Text>
      <Text style={styles.subtitulo}>Informe seus dados para análise do administrador.</Text>

      <View style={styles.form}>
        <Text style={styles.label}>Nome Completo</Text>
        <TextInput 
          style={styles.input} 
          placeholder="Ex: Allan Schuster Bill" 
          value={nome} 
          onChangeText={setNome} 
        />

        <Text style={styles.label}>E-mail Acadêmico</Text>
        <TextInput 
          style={styles.input} 
          placeholder="Email para Recuperação" 
          value={email} 
          onChangeText={setEmail} 
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <Text style={styles.label}>RA (Registro Acadêmico)</Text>
        <TextInput 
          style={styles.input} 
          placeholder="Somente números" 
          value={ra} 
          onChangeText={setRa}
          maxLength={9}
          keyboardType="numeric" 
        />

        <Text style={styles.label}>Tipo de Perfil</Text>
        <View style={styles.pickerContainer}>
          <Picker
            selectedValue={tipo}
            onValueChange={(itemValue) => setTipo(itemValue)}
            style={styles.picker}
          >
            <Picker.Item label="Aluno" value="aluno" />
            <Picker.Item label="Professor" value="professor" />
          </Picker>
        </View>

        <TouchableOpacity style={styles.btn} onPress={handleSolicitar} disabled={loading}>
          {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.btnTxt}>ENVIAR SOLICITAÇÃO</Text>}
        </TouchableOpacity>

        <TouchableOpacity onPress={onBack} style={styles.btnVoltar}>
          <Text style={styles.txtVoltar}>Cancelar e Voltar</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 30, justifyContent: 'center', backgroundColor: '#F5F5F5' },
  logoContainer: { alignItems: 'center', marginBottom: 10 },
  logoPequena: { width: 80, height: 80, resizeMode: 'contain' },
  titulo: { fontSize: 28, fontWeight: 'bold', color: '#ffd000', textAlign: 'left' },
  subtitulo: { fontSize: 16, color: '#78909C', marginBottom: 30, marginTop: 5 },
  form: { width: '100%' },
  label: { fontSize: 14, fontWeight: 'bold', color: '#ffd000', marginBottom: 5, marginLeft: 5 },
  input: { backgroundColor: '#FFF', padding: 15, borderRadius: 10, marginBottom: 15, borderWidth: 1, borderColor: '#CFD8DC' },
  pickerContainer: { backgroundColor: '#FFF', borderRadius: 10, marginBottom: 25, borderWidth: 1, borderColor: '#CFD8DC', overflow: 'hidden' },
  picker: { height: 55, width: '100%' },
  btn: { backgroundColor: '#ffd000', padding: 18, borderRadius: 10, alignItems: 'center', elevation: 3 },
  btnTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  btnVoltar: { marginTop: 20 },
  txtVoltar: { color: '#ffd000', textAlign: 'center', fontSize: 15, textDecorationLine: 'underline' }
});