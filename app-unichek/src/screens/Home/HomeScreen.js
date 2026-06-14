import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React from 'react';
import { StyleSheet, View, Image, Text, Dimensions } from 'react-native';
import AppButton from '../../components/AppButton';

const { width } = Dimensions.get('window');

export default function HomeScreen({ onNavigate }) {
  const { safeTop } = useEdgeToEdgeScreen(0);
  return (
    <View style={[styles.container, { paddingTop: safeTop }]}>
      <View style={styles.header}>
        <Image source={require('../../../imgs/APPlogo1.png')} style={styles.logo} />
        <Text style={styles.titulo}>UniCheck</Text>
      </View>

      <View style={styles.menu}>
        <AppButton
          title="Portal do Professor"
          color="#1A4371"
          onPress={() => onNavigate('LOGIN_PROFESSOR')}
          fullWidth={false}
          style={styles.menuBtn}
        />
        <AppButton
          title="Portal do Aluno"
          color="#2E7D32"
          onPress={() => onNavigate('LOGIN_ALUNO')}
          fullWidth={false}
          style={styles.menuBtn}
        />
        <AppButton
          title="Acesso Administrativo"
          variant="outline"
          color="#B22222"
          onPress={() => onNavigate('LOGIN_ADMIN')}
          fullWidth={false}
          style={[styles.menuBtn, styles.menuBtnLast]}
        />
      </View>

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
    paddingHorizontal: 24,
    paddingBottom: 20,
  },
  menuBtn: {
    width: width * 0.85,
    alignSelf: 'center',
    marginBottom: 12,
  },
  menuBtnLast: {
    marginBottom: 0,
  },
  footer: { 
    color: '#ADB5BD', 
    fontSize: 12,
    fontWeight: '600'
  }
});