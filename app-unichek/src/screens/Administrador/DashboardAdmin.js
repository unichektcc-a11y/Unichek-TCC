import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export default function DashboardAdmin({ nome, onVoltar, onNavigate }) {
  return (
    <View style={styles.container}>
      {/* Header com Saudação */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Olá, Admin</Text>
          <Text style={styles.userName}>{nome || 'Allan'}</Text>
        </View>
        <TouchableOpacity onPress={onVoltar} style={styles.btnLogout}>
          <MaterialCommunityIcons name="logout" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.menuGrid}>
        <Text style={styles.menuTitle}>Painel de Controle</Text>

        {/* Botão Gerenciar Usuários */}
        <TouchableOpacity 
          style={styles.card} 
          onPress={() => onNavigate('GERENCIAR_USER')}
        >
          <View style={[styles.iconBox, { backgroundColor: '#1A4371' }]}>
            <MaterialCommunityIcons name="account-group" size={32} color="#FFF" />
          </View>
          <Text style={styles.cardText}>Gestão de Usuários</Text>
          <Text style={styles.cardSub}>Admins, Profs e Alunos</Text>
        </TouchableOpacity>

        {/* Botão Gerenciar Turmas */}
        <TouchableOpacity 
          style={styles.card} 
          onPress={() => onNavigate('GERENCIAR_TURMAS')}
        >
          <View style={[styles.iconBox, { backgroundColor: '#a52514' }]}>
            <MaterialCommunityIcons name="school" size={32} color="#FFF" />
          </View>
          <Text style={styles.cardText}>Gestão de Turmas</Text>
          <Text style={styles.cardSub}>Cursos e Períodos</Text>
        </TouchableOpacity>

        {/* Botão Gerenciar Matérias */}
        <TouchableOpacity 
          style={styles.card} 
          onPress={() => onNavigate('GERENCIAR_MATERIAS')}
        >
          <View style={[styles.iconBox, { backgroundColor: '#7DB643' }]}>
            <MaterialCommunityIcons name="book-open-page-variant" size={32} color="#FFF" />
          </View>
          <Text style={styles.cardText}>Gestão de Matérias</Text>
          <Text style={styles.cardSub}>Grades e Disciplinas</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={styles.card} 
          onPress={() => onNavigate('GERENCIAR_SOLICITACOES')}
        >
          <View style={[styles.iconBox, { backgroundColor: '#ffd000' }]}>
            <MaterialCommunityIcons name="clipboard-text-clock" size={32} color="#FFF" />
          </View>
          <Text style={styles.cardText}>Solicitações Pendentes</Text>
          <Text style={styles.cardSub}>Aprovar acessos e senhas</Text>
        </TouchableOpacity>

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
  header: {
    backgroundColor: '#a52514',
    paddingTop: 60,
    paddingBottom: 30,
    paddingHorizontal: 25,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  greeting: { color: '#FFCDD2', fontSize: 16 },
  userName: { color: '#FFF', fontSize: 22, fontWeight: 'bold' },
  btnLogout: { backgroundColor: 'rgba(255,255,255,0.2)', padding: 10, borderRadius: 12 },
  menuGrid: { padding: 20 },
  menuTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 20, marginLeft: 5 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 20,
    padding: 20,
    marginBottom: 15,
    flexDirection: 'column',
    alignItems: 'flex-start',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  iconBox: { padding: 12, borderRadius: 15, marginBottom: 15 },
  cardText: { fontSize: 17, fontWeight: 'bold', color: '#333' },
  cardSub: { fontSize: 13, color: '#888', marginTop: 4 },
});