import React from 'react';
import { StyleSheet, View, Image, TouchableOpacity, Text, Dimensions } from 'react-native';

const { width } = Dimensions.get('window');

export default function HomeScreen({ onNavigate }) {
  return (
    <View style={styles.container}>
      {/* Área da Logo */}
      <View style={styles.header}>
        <Image 
          source={require('../../../imgs/APPlogo1.png')} 
          style={styles.logo} 
        />
        <Text style={styles.titulo}>UniCheck</Text>
      </View>

      {/* Área dos Botões */}
      <View style={styles.menu}>
        <TouchableOpacity 
          style={[styles.botao, {backgroundColor: '#1A4371'}]} 
          onPress={() => onNavigate('LOGIN_PROFESSOR')}
        >
          <Text style={styles.botaoTexto}>Portal do Professor</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.botao, {backgroundColor: '#7DB643'}]} 
          onPress={() => onNavigate('LOGIN_ALUNO')}
        >
          <Text style={styles.botaoTexto}>Portal do Aluno</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={styles.adminLink} 
          onPress={() => onNavigate('LOGIN_ADMIN')}
        >
          <Text style={styles.adminTexto}>Acesso Administrativo</Text>
        </TouchableOpacity>
      </View>

      {/* Assinatura no Rodapé */}
      <Text style={styles.footer}>v1.0.2 - Desenvolvido pela Equipe UniCheck</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: '#F8F9FA', 
    alignItems: 'center', 
    justifyContent: 'space-between',
    paddingVertical: 50
  },
  header: {
    alignItems: 'center',
    marginTop: 40
  },
  logo: { 
    width: 180, 
    height: 180, 
    resizeMode: 'contain' 
  },
  titulo: { 
    fontSize: 40, 
    fontWeight: '900', 
    color: '#1A4371',
    letterSpacing: 1
  },
  subtitulo: {
    fontSize: 14,
    color: '#666',
    marginTop: -5,
    fontWeight: '500'
  },
  menu: {
    width: '100%',
    alignItems: 'center',
    paddingBottom: 20
  },
  botao: { 
    width: width * 0.85, 
    height: 65, 
    borderRadius: 15, 
    justifyContent: 'center', 
    alignItems: 'center', 
    marginBottom: 20,
    elevation: 5, // Sombra no Android
    shadowColor: '#000', // Sombra no iOS
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
  },
  botaoTexto: { 
    color: '#FFF', 
    fontWeight: 'bold', 
    fontSize: 18,
    textTransform: 'uppercase'
  },
  adminLink: { 
    marginTop: 10, 
    padding: 15 
  },
  adminTexto: { 
    color: '#B22222', 
    fontSize: 16, 
    textDecorationLine: 'underline', 
    fontWeight: '700' 
  },
  footer: { 
    color: '#ADB5BD', 
    fontSize: 12,
    fontWeight: '600'
  }
});