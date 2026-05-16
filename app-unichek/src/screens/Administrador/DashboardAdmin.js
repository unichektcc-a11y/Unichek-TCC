import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';

const crimson = '#9A1F1F';
const crimsonLight = '#C62828';
const bg = '#F5F8FA';

const ATALHOS = [
  { navegar: 'GERENCIAR_USER', label: 'Usuários', sub: 'Admins, professores e alunos', icon: 'account-group', cor: '#1A4371' },
  { navegar: 'GERENCIAR_TURMAS', label: 'Turmas', sub: 'Cursos e períodos', icon: 'school', cor: crimsonLight },
  { navegar: 'GERENCIAR_MATERIAS', label: 'Matérias', sub: 'Disciplinas e grades', icon: 'book-open-page-variant', cor: '#2E7D32' },
  { navegar: 'GERENCIAR_SOLICITACOES', label: 'Solicitações', sub: 'Acessos e redefinição de senhas', icon: 'clipboard-text-clock', cor: '#F9A825' },
];

export default function DashboardAdmin({ nome, onVoltar, onNavigate }) {
  const [resumo, setResumo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const carregarResumo = useCallback(async () => {
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/admin/dashboard-resumo`);
      const data = await res.json();
      setResumo(data.success ? data.resumo : null);
    } catch {
      setResumo(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    carregarResumo();
  }, [carregarResumo]);

  const totalPendentes =
    (resumo?.solicitacoes_acesso_pendentes ?? 0) + (resumo?.solicitacoes_senha_pendentes ?? 0);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={crimson} />
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting}>Painel institucional</Text>
          <Text style={styles.userName}>{nome?.trim() || 'Administrador'}</Text>
          <Text style={styles.headerSub}>Visão geral e atalhos para as rotinas mais usadas.</Text>
        </View>
        <TouchableOpacity onPress={onVoltar} style={styles.btnLogout}>
          <MaterialCommunityIcons name="logout" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              carregarResumo();
            }}
            colors={[crimson]}
            tintColor={crimson}
          />
        }
      >
        <Text style={styles.sectionTit}>Visão geral</Text>
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={crimsonLight} />
          </View>
        ) : (
          <View style={styles.resumoWrap}>
            <View style={[styles.heroCard, totalPendentes > 0 && styles.heroCardAlert]}>
              <MaterialCommunityIcons
                name={totalPendentes > 0 ? 'bell-alert-outline' : 'check-decagram-outline'}
                size={32}
                color={totalPendentes > 0 ? '#EF6C00' : '#2E7D32'}
              />
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={styles.heroTit}>{totalPendentes > 0 ? 'Existem pendências' : 'Nada urgente por aqui'}</Text>
                <Text style={styles.heroTxt}>
                  {totalPendentes > 0
                    ? `${totalPendentes} solicitação(ões) aguardando ação (acesso ou senha).`
                    : 'Nenhuma solicitação de acesso ou senha pendente no momento.'}
                </Text>
              </View>
            </View>

            <View style={styles.statGrid}>
              <View style={styles.statTile}>
                <Text style={styles.statVal}>{resumo?.total_usuarios ?? '—'}</Text>
                <Text style={styles.statLab}>Usuários</Text>
              </View>
              <View style={styles.statTile}>
                <Text style={styles.statVal}>{resumo?.total_turmas ?? '—'}</Text>
                <Text style={styles.statLab}>Turmas</Text>
              </View>
              <View style={styles.statTile}>
                <Text style={styles.statVal}>{resumo?.total_materias ?? '—'}</Text>
                <Text style={styles.statLab}>Matérias</Text>
              </View>
              <View style={styles.statTile}>
                <Text style={styles.statVal}>{resumo?.vinculos_professor_turma ?? '—'}</Text>
                <Text style={styles.statLab}>Vínculos prof.↔turma</Text>
              </View>
            </View>

            <View style={styles.breakdown}>
              <Text style={styles.breakdownTit}>Usuários por perfil</Text>
              <View style={styles.breakRow}>
                <Text style={styles.breakLab}>Administradores</Text>
                <Text style={styles.breakVal}>{resumo?.usuarios_admin ?? 0}</Text>
              </View>
              <View style={styles.breakRow}>
                <Text style={styles.breakLab}>Professores</Text>
                <Text style={styles.breakVal}>{resumo?.usuarios_professor ?? 0}</Text>
              </View>
              <View style={styles.breakRow}>
                <Text style={styles.breakLab}>Alunos</Text>
                <Text style={styles.breakVal}>{resumo?.usuarios_aluno ?? 0}</Text>
              </View>
              <View style={styles.breakRow}>
                <Text style={styles.breakLab}>Filas • acesso pendente</Text>
                <Text style={styles.breakVal}>{resumo?.solicitacoes_acesso_pendentes ?? 0}</Text>
              </View>
              <View style={styles.breakRow}>
                <Text style={styles.breakLab}>Filas • senha pendente</Text>
                <Text style={styles.breakVal}>{resumo?.solicitacoes_senha_pendentes ?? 0}</Text>
              </View>
            </View>
          </View>
        )}

        <Text style={styles.sectionTit}>Atalhos</Text>
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {ATALHOS.map((a) => (
            <TouchableOpacity
              key={a.navegar}
              style={[styles.chip, { borderColor: `${a.cor}66` }]}
              onPress={() => onNavigate(a.navegar)}
              activeOpacity={0.88}
            >
              <View style={[styles.chipIcon, { backgroundColor: `${a.cor}22` }]}>
                <MaterialCommunityIcons name={a.icon} size={22} color={a.cor} />
              </View>
              <Text style={[styles.chipTit, { color: crimson }]}>{a.label}</Text>
              <Text style={styles.chipSub}>{a.sub}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={[styles.sectionTit, { marginTop: 6 }]}>Ferramentas</Text>

        <TouchableOpacity style={styles.card} onPress={() => onNavigate('GERENCIAR_USER')} activeOpacity={0.9}>
          <View style={[styles.iconBox, { backgroundColor: '#1A4371' }]}>
            <MaterialCommunityIcons name="account-supervisor" size={30} color="#FFF" />
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardText}>Gestão de usuários</Text>
            <Text style={styles.cardSub}>Cadastro completo da comunidade UniCheck.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => onNavigate('GERENCIAR_TURMAS')} activeOpacity={0.9}>
          <View style={[styles.iconBox, { backgroundColor: crimsonLight }]}>
            <MaterialCommunityIcons name="google-classroom" size={28} color="#FFF" />
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardText}>Gestão de turmas</Text>
            <Text style={styles.cardSub}>Organização por curso e período letivo.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => onNavigate('GERENCIAR_MATERIAS')} activeOpacity={0.9}>
          <View style={[styles.iconBox, { backgroundColor: '#2E7D32' }]}>
            <MaterialCommunityIcons name="library-shelves" size={28} color="#FFF" />
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardText}>Gestão de matérias</Text>
            <Text style={styles.cardSub}>Disciplinas ligadas aos professores e turmas.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => onNavigate('GERENCIAR_SOLICITACOES')} activeOpacity={0.9}>
          <View style={[styles.iconBox, { backgroundColor: '#F57C00' }]}>
            <MaterialCommunityIcons name="inbox-multiple-outline" size={28} color="#FFF" />
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardText}>Solicitações pendentes</Text>
            <Text style={styles.cardSub}>Aprovar acessos e redefinições solicitadas pelos usuários.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#CCC" />
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: bg },
  header: {
    backgroundColor: crimson,
    paddingTop: Platform.OS === 'android' ? 48 : 56,
    paddingBottom: 28,
    paddingHorizontal: 22,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.15, shadowRadius: 14 },
      android: { elevation: 10 },
    }),
  },
  greeting: { color: '#FFCDD2', fontSize: 13, letterSpacing: 0.4, fontWeight: '600' },
  userName: { color: '#FFF', fontSize: 24, fontWeight: '800', marginTop: 4 },
  headerSub: { color: 'rgba(255,255,255,0.82)', fontSize: 13, marginTop: 10, maxWidth: 280, lineHeight: 18 },
  btnLogout: {
    marginTop: 4,
    backgroundColor: 'rgba(255,255,255,0.14)',
    padding: 11,
    borderRadius: 14,
  },
  body: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 44 },
  sectionTit: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: '#6D4C41',
    textTransform: 'uppercase',
    marginBottom: 12,
    marginLeft: 2,
  },
  loadingBox: { paddingVertical: 28, alignItems: 'center' },
  resumoWrap: { marginBottom: 8 },

  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E8EAF6',
    ...Platform.select({
      ios: { shadowColor: '#3E2723', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.07, shadowRadius: 8 },
      android: { elevation: 3 },
    }),
  },
  heroCardAlert: { borderColor: '#FFE082', backgroundColor: '#FFFDE7' },
  heroTit: { fontSize: 16, fontWeight: '800', color: '#333' },
  heroTxt: { fontSize: 13, color: '#666', marginTop: 6, lineHeight: 19 },

  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
    justifyContent: 'space-between',
  },
  statTile: {
    width: '48%',
    backgroundColor: '#FFF',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderLeftWidth: 4,
    borderLeftColor: crimsonLight,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  statVal: { fontSize: 22, fontWeight: '900', color: '#212121' },
  statLab: { fontSize: 12, color: '#757575', marginTop: 4, fontWeight: '600' },

  breakdown: {
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 22,
    borderWidth: 1,
    borderColor: '#EEE',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 5 },
      android: { elevation: 2 },
    }),
  },
  breakdownTit: { fontSize: 13, fontWeight: '700', color: '#5D4037', marginBottom: 12 },
  breakRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#EEE' },
  breakLab: { fontSize: 14, color: '#555', flex: 1 },
  breakVal: { fontSize: 14, fontWeight: '700', color: '#333' },

  chipsRow: { paddingBottom: 8, gap: 12, paddingRight: 8 },
  chip: {
    width: 148,
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 14,
    marginRight: 12,
    borderWidth: 1.5,
    ...Platform.select({
      ios: { shadowColor: crimson, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  chipIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  chipTit: { fontSize: 15, fontWeight: '800' },
  chipSub: { fontSize: 11, color: '#888', marginTop: 6, lineHeight: 15 },

  card: {
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECEFF1',
    ...Platform.select({
      ios: { shadowColor: '#263238', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 3 },
    }),
  },
  iconBox: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  cardTextWrap: { flex: 1, marginHorizontal: 14 },
  cardText: { fontSize: 17, fontWeight: 'bold', color: '#333' },
  cardSub: { fontSize: 13, color: '#888', marginTop: 3, lineHeight: 18 },
});
