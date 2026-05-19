import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
  Animated,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import { lerJsonResposta } from '../../utils/fetchJson';
import CriarProvaProfessor from './CriarProvaProfessor';
import BancoQuestoesProfessor from './BancoQuestoesProfessor';
import CorrigirProvaProfessor from './CorrigirProvaProfessor';
import CalendarioAcademico from '../CalendarioAcademico';
import MateriaisTurmaProfessor from './MateriaisTurmaProfessor';
import MediasTurmasProfessor from './MediasTurmasProfessor';
import LancamentoTrabalhosProfessor from './LancamentoTrabalhosProfessor';

const TIPO_INFO = {
  prova: { icone: 'clipboard-text-outline', cor: '#C62828', label: 'Prova' },
  trabalho: { icone: 'file-document-edit-outline', cor: '#1565C0', label: 'Trabalho' },
  atividade: { icone: 'pencil-outline', cor: '#6A1B9A', label: 'Atividade' },
  evento: { icone: 'calendar-star', cor: '#2E7D32', label: 'Evento' },
  outro: { icone: 'bookmark-outline', cor: '#455A64', label: 'Outro' },
};

function formatarDataCurta(yyyyMmDd) {
  if (!yyyyMmDd || typeof yyyyMmDd !== 'string') return '';
  const [a, m, d] = yyyyMmDd.split('-');
  if (!a || !m || !d) return yyyyMmDd;
  return `${d}/${m}`;
}

function diasAteEvento(yyyyMmDd) {
  if (!yyyyMmDd) return null;
  const [a, m, d] = yyyyMmDd.split('-').map((x) => parseInt(x, 10));
  if (!a || !m || !d) return null;
  const alvo = new Date(a, m - 1, d);
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const diffMs = alvo.getTime() - hoje.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

function rotuloDias(dias) {
  if (dias === null || Number.isNaN(dias)) return '';
  if (dias === 0) return 'Hoje';
  if (dias === 1) return 'Amanhã';
  if (dias < 0) return `${Math.abs(dias)}d atrás`;
  return `em ${dias}d`;
}

function saudacaoPorHora() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'Bom dia';
  if (h >= 12 && h < 18) return 'Boa tarde';
  if (h >= 18 && h < 23) return 'Boa noite';
  return 'Olá';
}

export default function HomeProfessor({ user, onLogout }) {
  const blueTheme = {
    primary: '#1A237E',
    secondary: '#3949AB',
    background: '#E8EAF6',
    card: '#FFFFFF',
  };

  const [subtela, setSubtela] = useState('home');
  const [resumo, setResumo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const dashOpacity = useRef(new Animated.Value(0)).current;
  const dashTranslate = useRef(new Animated.Value(16)).current;

  const animarPainel = useCallback(() => {
    dashOpacity.setValue(0);
    dashTranslate.setValue(16);
    Animated.parallel([
      Animated.timing(dashOpacity, {
        toValue: 1,
        duration: 480,
        useNativeDriver: true,
      }),
      Animated.spring(dashTranslate, {
        toValue: 0,
        tension: 50,
        friction: 9,
        useNativeDriver: true,
      }),
    ]).start();
  }, [dashOpacity, dashTranslate]);

  const carregarResumo = useCallback(async (silencioso = false) => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    if (!silencioso) setLoading(true);
    try {
      const apiUrl = await getApiUrl();
      const r = await fetch(`${apiUrl}/professor/${user.id}/resumo`);
      const { data } = await lerJsonResposta(r);
      if (data?.success && data.resumo) setResumo(data.resumo);
    } catch (err) {
      console.log('Falha ao carregar resumo do professor:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => {
    carregarResumo();
  }, [carregarResumo]);

  useEffect(() => {
    if (subtela === 'home') carregarResumo(true);
  }, [subtela, carregarResumo]);

  useEffect(() => {
    if (subtela !== 'home') return;
    if (loading) return;
    animarPainel();
  }, [subtela, loading, animarPainel]);

  if (subtela === 'criarProva') {
    return <CriarProvaProfessor user={user} onBack={() => setSubtela('home')} />;
  }
  if (subtela === 'bancoQuestoes') {
    return <BancoQuestoesProfessor user={user} onBack={() => setSubtela('home')} />;
  }
  if (subtela === 'corrigirProva') {
    return <CorrigirProvaProfessor user={user} onBack={() => setSubtela('home')} />;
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
  if (subtela === 'materiais') {
    return <MateriaisTurmaProfessor user={user} onBack={() => setSubtela('home')} />;
  }
  if (subtela === 'mediasTurmas') {
    return <MediasTurmasProfessor user={user} onBack={() => setSubtela('home')} />;
  }
  if (subtela === 'trabalhos') {
    return <LancamentoTrabalhosProfessor user={user} onBack={() => setSubtela('home')} />;
  }

  const totais = {
    provas: resumo?.total_provas ?? 0,
    questoes: resumo?.total_questoes_banco ?? 0,
    turmas: resumo?.total_turmas ?? 0,
    materias: resumo?.total_materias ?? 0,
  };
  const proximos = resumo?.proximos_eventos || [];
  const ultimas = resumo?.ultimas_provas || [];

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={blueTheme.primary} />

      <View style={[styles.header, { backgroundColor: blueTheme.primary }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.welcomeText}>
            {saudacaoPorHora()} — painel do docente
          </Text>
          <Text style={styles.userName} numberOfLines={1}>
            {user?.nome || 'Docente'}
          </Text>
          <Text style={styles.headerSubline} numberOfLines={2}>
            Tudo em um só lugar: agenda, materiais, médias, correção, provas e banco.
          </Text>
        </View>
        <TouchableOpacity onPress={onLogout} style={styles.logoutBtn}>
          <MaterialCommunityIcons name="logout" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.menuContainer}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              carregarResumo(true);
            }}
            colors={[blueTheme.primary]}
            tintColor={blueTheme.primary}
          />
        }
      >
        <Text style={styles.atalhosTitulo}>Atalhos</Text>
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.atalhosRow}
        >
          {[
            { k: 'calendario', label: 'Agenda', icon: 'calendar-month', cor: '#5C6BC0' },
            { k: 'materiais', label: 'Materiais', icon: 'folder-file-outline', cor: '#F9A825' },
            { k: 'trabalhos', label: 'Trabalhos', icon: 'file-document-edit-outline', cor: '#1565C0' },
            { k: 'mediasTurmas', label: 'Médias', icon: 'school-outline', cor: '#00695C' },
            { k: 'corrigirProva', label: 'Corrigir', icon: 'scan-helper', cor: '#00897B' },
            { k: 'criarProva', label: 'Nova prova', icon: 'file-plus', cor: '#C62828' },
            { k: 'bancoQuestoes', label: 'Banco', icon: 'database-plus', cor: '#6A1B9A' },
          ].map((a) => (
            <TouchableOpacity
              key={a.k}
              style={[styles.atalhoChip, { borderColor: `${a.cor}55` }]}
              onPress={() => setSubtela(a.k)}
              activeOpacity={0.88}
            >
              <View style={[styles.atalhoIconBg, { backgroundColor: `${a.cor}18` }]}>
                <MaterialCommunityIcons name={a.icon} size={22} color={a.cor} />
              </View>
              <Text style={styles.atalhoChipTxt}>{a.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={styles.sectionTitle}>Visão geral</Text>

        {loading && !resumo ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={blueTheme.primary} />
          </View>
        ) : (
          <Animated.View
            style={{
              opacity: dashOpacity,
              transform: [{ translateY: dashTranslate }],
            }}
          >
            <View style={styles.statsRow}>
              <View style={[styles.statCard, { borderLeftColor: blueTheme.secondary }]}>
                <MaterialCommunityIcons name="file-document-multiple-outline" size={22} color={blueTheme.secondary} />
                <Text style={styles.statNumber}>{totais.provas}</Text>
                <Text style={styles.statLabel}>Provas criadas</Text>
              </View>
              <View style={[styles.statCard, { borderLeftColor: '#5C6BC0' }]}>
                <MaterialCommunityIcons name="database-outline" size={22} color="#5C6BC0" />
                <Text style={styles.statNumber}>{totais.questoes}</Text>
                <Text style={styles.statLabel}>Questões no banco</Text>
              </View>
            </View>
            <View style={styles.statsRow}>
              <View style={[styles.statCard, { borderLeftColor: '#7E57C2' }]}>
                <MaterialCommunityIcons name="account-group-outline" size={22} color="#7E57C2" />
                <Text style={styles.statNumber}>{totais.turmas}</Text>
                <Text style={styles.statLabel}>Turmas atribuídas</Text>
              </View>
              <View style={[styles.statCard, { borderLeftColor: '#26A69A' }]}>
                <MaterialCommunityIcons name="book-open-variant" size={22} color="#26A69A" />
                <Text style={styles.statNumber}>{totais.materias}</Text>
                <Text style={styles.statLabel}>Matérias</Text>
              </View>
            </View>

            <View style={styles.panel}>
              <View style={styles.panelHeader}>
                <MaterialCommunityIcons name="calendar-check-outline" size={18} color={blueTheme.primary} />
                <Text style={styles.panelTitle}>Próximos compromissos</Text>
                <TouchableOpacity onPress={() => setSubtela('calendario')}>
                  <Text style={[styles.panelLink, { color: blueTheme.secondary }]}>Ver agenda</Text>
                </TouchableOpacity>
              </View>
              {proximos.length === 0 ? (
                <Text style={styles.emptyText}>Nenhum compromisso futuro lançado.</Text>
              ) : (
                proximos.map((ev) => {
                  const info = TIPO_INFO[ev.tipo] || TIPO_INFO.outro;
                  const dias = diasAteEvento(ev.data_evento);
                  return (
                    <View key={ev.id} style={styles.eventoLinha}>
                      <View style={[styles.eventoIconBox, { backgroundColor: `${info.cor}1A` }]}>
                        <MaterialCommunityIcons name={info.icone} size={20} color={info.cor} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.eventoTitulo} numberOfLines={1}>{ev.titulo}</Text>
                        <Text style={styles.eventoSubtitulo} numberOfLines={1}>
                          {info.label} • {ev.nome_turma || 'Turma'}{ev.hora ? ` • ${ev.hora}` : ''}
                        </Text>
                      </View>
                      <View style={styles.eventoData}>
                        <Text style={[styles.eventoDataNum, { color: info.cor }]}>{formatarDataCurta(ev.data_evento)}</Text>
                        <Text style={styles.eventoDataDias}>{rotuloDias(dias)}</Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>

            <View style={styles.panel}>
              <View style={styles.panelHeader}>
                <MaterialCommunityIcons name="history" size={18} color={blueTheme.primary} />
                <Text style={styles.panelTitle}>Últimas provas criadas</Text>
              </View>
              {ultimas.length === 0 ? (
                <Text style={styles.emptyText}>Você ainda não criou provas.</Text>
              ) : (
                ultimas.map((p) => (
                  <View key={p.id} style={styles.provaLinha}>
                    <MaterialCommunityIcons name="file-document-outline" size={18} color={blueTheme.secondary} />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={styles.provaTitulo} numberOfLines={1}>{p.titulo}</Text>
                      <Text style={styles.provaSubtitulo} numberOfLines={1}>
                        {(p.nome_materia || 'Matéria')} • {(p.nome_turma || 'Turma')}
                      </Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          </Animated.View>
        )}

        <Text style={[styles.sectionTitle, { marginTop: 10 }]}>Gestão Acadêmica</Text>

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

        <TouchableOpacity style={styles.card} onPress={() => setSubtela('materiais')}>
          <View style={[styles.iconBox, { backgroundColor: blueTheme.background }]}>
            <MaterialCommunityIcons name="folder-file-outline" size={32} color={blueTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Materiais da turma</Text>
            <Text style={styles.cardSubtitle}>Envie PDFs, Word, planilhas e outros arquivos para os alunos.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => setSubtela('mediasTurmas')}>
          <View style={[styles.iconBox, { backgroundColor: blueTheme.background }]}>
            <MaterialCommunityIcons name="chart-box-outline" size={32} color={blueTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Médias por turmas</Text>
            <Text style={styles.cardSubtitle}>
              Notas (0–10) por prova já corrigida por foto; conferir médias e ajustar manualmente quando fizer falta.
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => setSubtela('trabalhos')}>
          <View style={[styles.iconBox, { backgroundColor: blueTheme.background }]}>
            <MaterialCommunityIcons name="file-document-edit-outline" size={32} color={blueTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Notas de trabalhos</Text>
            <Text style={styles.cardSubtitle}>
              Lance trabalhos individuais com nome, aluno e nota para aparecer no boletim.
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => setSubtela('corrigirProva')}>
          <View style={[styles.iconBox, { backgroundColor: blueTheme.background }]}>
            <MaterialCommunityIcons name="clipboard-check-outline" size={32} color={blueTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Corrigir Prova</Text>
            <Text style={styles.cardSubtitle}>Teste de leitura de bolhas (OMR) e nota da questão 1.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => setSubtela('criarProva')}>
          <View style={[styles.iconBox, { backgroundColor: blueTheme.background }]}>
            <MaterialCommunityIcons name="file-plus-outline" size={32} color={blueTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Elaborar Prova</Text>
            <Text style={styles.cardSubtitle}>Criar novas avaliações para suas turmas.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => setSubtela('bancoQuestoes')}>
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
  welcomeText: { color: '#FFF', fontSize: 14, opacity: 0.88, fontWeight: '600' },
  userName: { color: '#FFF', fontSize: 20, fontWeight: 'bold', marginTop: 2 },
  headerSubline: { color: 'rgba(255,255,255,0.78)', fontSize: 12, marginTop: 8, lineHeight: 17, maxWidth: '92%' },
  logoutBtn: { backgroundColor: 'rgba(255,255,255,0.15)', padding: 10, borderRadius: 12 },

  menuContainer: { padding: 20, paddingBottom: 40 },

  atalhosTitulo: { fontSize: 13, fontWeight: '700', color: '#3949AB', marginBottom: 10, letterSpacing: 0.4 },
  atalhosRow: { paddingBottom: 6, gap: 10, paddingRight: 8 },
  atalhoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    marginRight: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#1A237E',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 4,
      },
      android: { elevation: 2 },
    }),
  },
  atalhoIconBg: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center', marginRight: 10 },
  atalhoChipTxt: { fontSize: 14, fontWeight: '700', color: '#1A237E' },

  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: '#555', marginBottom: 12, textTransform: 'uppercase', letterSpacing: 1 },

  loadingBox: { paddingVertical: 30, alignItems: 'center' },

  statsRow: { flexDirection: 'row', marginBottom: 12 },
  statCard: {
    flex: 1,
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 14,
    marginHorizontal: 4,
    borderLeftWidth: 4,
    elevation: 3,
    shadowColor: '#1A237E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  statNumber: { fontSize: 22, fontWeight: 'bold', color: '#1A237E', marginTop: 6 },
  statLabel: { fontSize: 12, color: '#666', marginTop: 2 },

  panel: {
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 14,
    marginHorizontal: 4,
    marginTop: 8,
    marginBottom: 12,
    elevation: 3,
    shadowColor: '#1A237E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  panelHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  panelTitle: { flex: 1, marginLeft: 8, fontSize: 14, fontWeight: 'bold', color: '#1A237E' },
  panelLink: { fontSize: 12, fontWeight: '600' },
  emptyText: { fontSize: 13, color: '#999', fontStyle: 'italic', paddingVertical: 6 },

  eventoLinha: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F0F0F5' },
  eventoIconBox: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginRight: 10 },
  eventoTitulo: { fontSize: 14, fontWeight: '600', color: '#222' },
  eventoSubtitulo: { fontSize: 12, color: '#777', marginTop: 1 },
  eventoData: { alignItems: 'flex-end', marginLeft: 8 },
  eventoDataNum: { fontSize: 14, fontWeight: 'bold' },
  eventoDataDias: { fontSize: 11, color: '#888', marginTop: 1 },

  provaLinha: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F0F0F5' },
  provaTitulo: { fontSize: 13, fontWeight: '600', color: '#222' },
  provaSubtitulo: { fontSize: 11, color: '#777', marginTop: 1 },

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
  iconBox: { width: 65, height: 65, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  cardInfo: { flex: 1, marginLeft: 15 },
  cardTitle: { fontSize: 17, fontWeight: 'bold', color: '#1A237E' },
  cardSubtitle: { fontSize: 13, color: '#666', marginTop: 4 },
});
