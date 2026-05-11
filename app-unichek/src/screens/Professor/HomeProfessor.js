import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import CriarProvaProfessor from './CriarProvaProfessor';
import BancoQuestoesProfessor from './BancoQuestoesProfessor';
import CorrigirProvaProfessor from './CorrigirProvaProfessor';
import CalendarioAcademico from '../CalendarioAcademico';

export default function HomeProfessor({ user, onLogout }) {
  // Tema Azul para o Professor
  const blueTheme = {
    primary: '#1A237E', // Azul Marinho escuro
    secondary: '#3949AB', // Azul vibrante
    background: '#E8EAF6', // Azul bem clarinho
    card: '#FFFFFF',
  };

  const [subtela, setSubtela] = useState('home');

  if (subtela === 'criarProva') {
    return (
      <CriarProvaProfessor
        user={user}
        onBack={() => setSubtela('home')}
      />
    );
  }

  if (subtela === 'bancoQuestoes') {
    return (
      <BancoQuestoesProfessor
        user={user}
        onBack={() => setSubtela('home')}
      />
    );
  }

  if (subtela === 'corrigirProva') {
    return (
      <CorrigirProvaProfessor
        user={user}
        onBack={() => setSubtela('home')}
      />
    );
  }

  if (subtela === 'calendario') {
    return (
      <CalendarioAcademico
        user={user}
        modo="professor"
        theme={{ primary: blueTheme.primary, secondary: blueTheme.secondary, pale: blueTheme.background }}
        onBack={() => setSubtela('home')}
      />
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={blueTheme.primary} />
      
      {/* HEADER PROFESSOR */}
      <View style={[styles.header, { backgroundColor: blueTheme.primary }]}>
        <View>
          <Text style={styles.welcomeText}>Bem-vindo, Professor(a)</Text>
          <Text style={styles.userName}>{user?.nome || 'Docente'}</Text>
        </View>
        <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
          <MaterialCommunityIcons name="logout" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.menuContainer}>
        <Text style={styles.sectionTitle}>Gestão Acadêmica</Text>

        {/* BOX: CORRIGIR PROVA */}
        <TouchableOpacity style={styles.card} onPress={() => setSubtela('calendario')}>
          <View style={[styles.iconBox, { backgroundColor: blueTheme.background }]}>
            <MaterialCommunityIcons name="calendar-month-outline" size={32} color={blueTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Calendário acadêmico</Text>
            <Text style={styles.cardSubtitle}>Lançar provas, trabalhos e atividades por turma.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity 
          style={styles.card} 
          onPress={() => setSubtela('corrigirProva')}
        >
          <View style={[styles.iconBox, { backgroundColor: blueTheme.background }]}>
            <MaterialCommunityIcons name="clipboard-check-outline" size={32} color={blueTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Corrigir Prova</Text>
            <Text style={styles.cardSubtitle}>Teste de leitura de bolhas (OMR) e nota da questão 1.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        {/* BOX: ELABORAR PROVA */}
        <TouchableOpacity 
          style={styles.card}
          onPress={() => setSubtela('criarProva')}
        >
          <View style={[styles.iconBox, { backgroundColor: blueTheme.background }]}>
            <MaterialCommunityIcons name="file-plus-outline" size={32} color={blueTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Elaborar Prova</Text>
            <Text style={styles.cardSubtitle}>Criar novas avaliações para suas turmas.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        {/* BOX: BANCO DE QUESTÕES */}
        <TouchableOpacity 
          style={styles.card}
          onPress={() => setSubtela('bancoQuestoes')}
        >
          <View style={[styles.iconBox, { backgroundColor: blueTheme.background }]}>
            <MaterialCommunityIcons name="database-edit-outline" size={32} color={blueTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Banco de Questões</Text>
            <Text style={styles.cardSubtitle}>Cadastre questões por matéria; elas entram no pool para provas aleatórias.</Text>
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
    elevation: 8,
  },
  welcomeText: { color: '#FFF', fontSize: 14, opacity: 0.8 },
  userName: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  logoutBtn: { backgroundColor: 'rgba(255,255,255,0.15)', padding: 10, borderRadius: 12 },
  
  menuContainer: { padding: 20 },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: '#555', marginBottom: 15, textTransform: 'uppercase', letterSpacing: 1 },
  
  card: {
    backgroundColor: '#FFF',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 18,
    borderRadius: 22,
    marginBottom: 15,
    elevation: 4,
    shadowColor: '#1A237E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
  },
  iconBox: {
    width: 65,
    height: 65,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardInfo: { flex: 1, marginLeft: 15 },
  cardTitle: { fontSize: 17, fontWeight: 'bold', color: '#1A237E' },
  cardSubtitle: { fontSize: 13, color: '#666', marginTop: 4 },
});