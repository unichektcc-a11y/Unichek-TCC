import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import CalendarioAcademico from '../CalendarioAcademico';

export default function HomeAluno({ user, onLogout }) {
  // Cores do tema Verde
  const greenTheme = {
    primary: '#2E7D32', // Verde escuro (Header)
    secondary: '#4CAF50', // Verde médio (Ícones)
    background: '#F1F8E9', // Verde bem clarinho (Fundo)
    card: '#FFFFFF',
  };

  const [subtela, setSubtela] = useState('home');

  if (subtela === 'calendario') {
    return (
      <CalendarioAcademico
        user={user}
        modo="aluno"
        theme={{ primary: greenTheme.primary, secondary: greenTheme.secondary, pale: greenTheme.background }}
        onBack={() => setSubtela('home')}
      />
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={greenTheme.primary} />
      
      {/* HEADER */}
      <View style={[styles.header, { backgroundColor: greenTheme.primary }]}>
        <View>
          <Text style={styles.welcomeText}>Olá,</Text>
          <Text style={styles.userName}>{user?.nome || 'Aluno'}</Text>
        </View>
        <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
          <MaterialCommunityIcons name="logout" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.menuContainer}>
        <Text style={styles.sectionTitle}>Sua Vida Acadêmica</Text>

        {/* BOX: CALENDÁRIO DE PROVAS */}
        <TouchableOpacity style={styles.card} onPress={() => setSubtela('calendario')}>
          <View style={[styles.iconBox, { backgroundColor: greenTheme.background }]}>
            <MaterialCommunityIcons name="calendar-clock" size={32} color={greenTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Calendário acadêmico</Text>
            <Text style={styles.cardSubtitle}>Provas, trabalhos e atividades divulgadas pelos professores.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        {/* BOX: ACESSO AO GABARITO */}
        <TouchableOpacity 
          style={styles.card}
          onPress={() => alert('Em breve: Gabaritos')}
        >
          <View style={[styles.iconBox, { backgroundColor: greenTheme.background }]}>
            <MaterialCommunityIcons name="file-check-outline" size={32} color={greenTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Acesso ao Gabarito</Text>
            <Text style={styles.cardSubtitle}>Veja as respostas das avaliações.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        {/* BOX: HISTÓRICO DE NOTAS */}
        <TouchableOpacity 
          style={styles.card}
          onPress={() => alert('Em breve: Histórico de Notas')}
        >
          <View style={[styles.iconBox, { backgroundColor: greenTheme.background }]}>
            <MaterialCommunityIcons name="chart-box-outline" size={32} color={greenTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Histórico de Notas</Text>
            <Text style={styles.cardSubtitle}>Consulte seu desempenho semestral.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9F9F9' },
  header: {
    paddingTop: 50,
    paddingBottom: 30,
    paddingHorizontal: 25,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 5,
  },
  welcomeText: { color: '#FFF', fontSize: 16, opacity: 0.9 },
  userName: { color: '#FFF', fontSize: 22, fontWeight: 'bold' },
  logoutBtn: { backgroundColor: 'rgba(255,255,255,0.2)', padding: 8, borderRadius: 10 },
  
  menuContainer: { padding: 20 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 20, marginLeft: 5 },
  
  card: {
    backgroundColor: '#FFF',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderRadius: 20,
    marginBottom: 15,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  iconBox: {
    width: 60,
    height: 60,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardInfo: { flex: 1, marginLeft: 15 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  cardSubtitle: { fontSize: 13, color: '#777', marginTop: 2 },
});