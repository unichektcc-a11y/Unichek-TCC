import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import { lerJsonResposta } from '../../utils/fetchJson';
import CalendarioAcademico from '../CalendarioAcademico';
import MateriaisAluno from './MateriaisAluno';
import CorrecoesProvaAluno from './CorrecoesProvaAluno';
import BoletimAluno from './BoletimAluno';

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

export default function HomeAluno({ user, onLogout }) {
  const greenTheme = {
    primary: '#2E7D32',
    secondary: '#4CAF50',
    background: '#F1F8E9',
    card: '#FFFFFF',
  };

  const [subtela, setSubtela] = useState('home');
  const [resumo, setResumo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const carregarResumo = useCallback(async (silencioso = false) => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    if (!silencioso) setLoading(true);
    try {
      const apiUrl = await getApiUrl();
      const r = await fetch(`${apiUrl}/aluno/${user.id}/resumo`);
      const { data } = await lerJsonResposta(r);
      if (data?.success && data.resumo) setResumo(data.resumo);
    } catch (err) {
      console.log('Falha ao carregar resumo do aluno:', err.message);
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

  const atalhosAluno = [
    { k: 'calendario', label: 'Agenda', icon: 'calendar-month', cor: '#5C6BC0' },
    { k: 'materiais', label: 'Materiais', icon: 'folder-file-outline', cor: '#F9A825' },
    { k: 'boletim', label: 'Boletim', icon: 'certificate-outline', cor: '#00897B' },
    { k: 'correcoes', label: 'Notas', icon: 'chart-box-outline', cor: '#7B1FA2' },
  ];

  const onAtalhoAluno = (k) => {
    if (k === 'calendario') {
      setSubtela('calendario');
      return;
    }
    if (k === 'materiais') {
      setSubtela('materiais');
      return;
    }
    if (k === 'boletim') {
      setSubtela('boletim');
      return;
    }
    if (k === 'correcoes') {
      setSubtela('correcoes');
    }
  };

  if (subtela === 'correcoes') {
    return <CorrecoesProvaAluno user={user} onBack={() => setSubtela('home')} />;
  }

  if (subtela === 'materiais') {
    return <MateriaisAluno user={user} onBack={() => setSubtela('home')} />;
  }

  if (subtela === 'boletim') {
    return <BoletimAluno user={user} onBack={() => setSubtela('home')} />;
  }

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

  const proximos = resumo?.proximos_eventos || [];
  const proxima = proximos[0];
  const diasProxima = proxima ? diasAteEvento(proxima.data_evento) : null;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={greenTheme.primary} />

      <View style={[styles.header, { backgroundColor: greenTheme.primary }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.welcomeText}>Olá,</Text>
          <Text style={styles.userName} numberOfLines={1}>{user?.nome || 'Aluno'}</Text>
          {resumo?.turma ? (
            <Text style={styles.userTurma} numberOfLines={1}>
              {resumo.turma}{resumo.turno_turma ? ` • ${resumo.turno_turma}` : ''}
            </Text>
          ) : null}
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
            colors={[greenTheme.primary]}
            tintColor={greenTheme.primary}
          />
        }
      >
        <Text style={[styles.atalhosTitulo, { color: greenTheme.secondary }]}>Atalhos</Text>
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.atalhosRow}
        >
          {atalhosAluno.map((a) => (
            <TouchableOpacity
              key={a.k}
              style={[styles.atalhoChip, { borderColor: `${a.cor}55` }]}
              onPress={() => onAtalhoAluno(a.k)}
              activeOpacity={0.88}
            >
              <View style={[styles.atalhoIconBg, { backgroundColor: `${a.cor}18` }]}>
                <MaterialCommunityIcons name={a.icon} size={22} color={a.cor} />
              </View>
              <Text style={[styles.atalhoChipTxt, { color: greenTheme.primary }]}>{a.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={styles.sectionTitle}>Visão geral</Text>

        {loading && !resumo ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={greenTheme.primary} />
          </View>
        ) : (
          <>
            <View style={styles.statsRow}>
              <View style={[styles.statCard, { borderLeftColor: '#00897B', flex: 1.05 }]}>
                <MaterialCommunityIcons name="file-chart-check-outline" size={22} color="#00897B" />
                <Text style={styles.statNumber}>{resumo?.total_correcoes_prova_publicadas ?? 0}</Text>
                <Text style={styles.statLabel}>Provas corrigidas</Text>
              </View>
              <View style={[styles.statCard, { borderLeftColor: '#7B1FA2', flex: 1.05 }]}>
                <MaterialCommunityIcons name="chart-timeline-variant" size={22} color="#7B1FA2" />
                <Text style={styles.statNumber}>
                  {resumo?.media_notas_correcoes != null ? Number(resumo.media_notas_correcoes).toFixed(1) : '—'}
                </Text>
                <Text style={styles.statLabel}>Média (correções)</Text>
              </View>
            </View>

            <View style={styles.statsRow}>
              <View style={[styles.statCard, { borderLeftColor: '#C62828' }]}>
                <MaterialCommunityIcons name="clipboard-text-outline" size={22} color="#C62828" />
                <Text style={styles.statNumber}>{resumo?.total_provas_futuras ?? 0}</Text>
                <Text style={styles.statLabel}>Provas marcadas</Text>
              </View>
              <View style={[styles.statCard, { borderLeftColor: greenTheme.secondary }]}>
                <MaterialCommunityIcons name="calendar-multiple-check" size={22} color={greenTheme.secondary} />
                <Text style={styles.statNumber}>{resumo?.total_eventos_futuros ?? 0}</Text>
                <Text style={styles.statLabel}>Eventos próximos</Text>
              </View>
            </View>

            {proxima ? (
              <View style={[styles.destaqueCard, { backgroundColor: '#FFEBEE', borderLeftColor: '#C62828' }]}>
                <MaterialCommunityIcons name="alert-circle-outline" size={22} color="#C62828" />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.destaqueLabel}>Próximo compromisso</Text>
                  <Text style={styles.destaqueTitulo} numberOfLines={1}>{proxima.titulo}</Text>
                  <Text style={styles.destaqueSub}>
                    {(TIPO_INFO[proxima.tipo] || TIPO_INFO.outro).label} • {formatarDataCurta(proxima.data_evento)}{proxima.hora ? ` às ${proxima.hora}` : ''} • {rotuloDias(diasProxima)}
                  </Text>
                </View>
              </View>
            ) : null}

            <View style={styles.panel}>
              <View style={styles.panelHeader}>
                <MaterialCommunityIcons name="calendar-check-outline" size={18} color={greenTheme.primary} />
                <Text style={styles.panelTitle}>Próximos compromissos</Text>
                <TouchableOpacity onPress={() => setSubtela('calendario')}>
                  <Text style={[styles.panelLink, { color: greenTheme.secondary }]}>Ver agenda</Text>
                </TouchableOpacity>
              </View>
              {proximos.length === 0 ? (
                <Text style={styles.emptyText}>Nenhum compromisso futuro publicado.</Text>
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
                          {info.label}{ev.hora ? ` • ${ev.hora}` : ''}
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
          </>
        )}

        <Text style={[styles.sectionTitle, { marginTop: 10 }]}>Sua Vida Acadêmica</Text>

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

        <TouchableOpacity style={styles.card} onPress={() => setSubtela('materiais')}>
          <View style={[styles.iconBox, { backgroundColor: greenTheme.background }]}>
            <MaterialCommunityIcons name="folder-file-outline" size={32} color={greenTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Materiais da turma</Text>
            <Text style={styles.cardSubtitle}>PDFs, Word, planilhas e outros arquivos enviados pelos professores.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => setSubtela('correcoes')}>
          <View style={[styles.iconBox, { backgroundColor: greenTheme.background }]}>
            <MaterialCommunityIcons name="chart-timeline-variant" size={32} color={greenTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Notas e gabaritos</Text>
            <Text style={styles.cardSubtitle}>
              Histórico de notas das provas corrigidas e acesso ao gabarito oficial com suas marcações.
            </Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={24} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => setSubtela('boletim')}>
          <View style={[styles.iconBox, { backgroundColor: greenTheme.background }]}>
            <MaterialCommunityIcons name="certificate-outline" size={32} color={greenTheme.secondary} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.cardTitle}>Boletim do semestre</Text>
            <Text style={styles.cardSubtitle}>
              Matérias da grade atual, professores, ementas e médias publicadas.
            </Text>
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
  userTurma: { color: '#FFF', fontSize: 12, opacity: 0.8, marginTop: 2 },
  logoutBtn: { backgroundColor: 'rgba(255,255,255,0.2)', padding: 8, borderRadius: 10 },

  menuContainer: { padding: 20, paddingBottom: 40 },

  atalhosTitulo: { fontSize: 13, fontWeight: '700', marginBottom: 10, letterSpacing: 0.4 },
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
        shadowColor: '#1B5E20',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 4,
      },
      android: { elevation: 2 },
    }),
  },
  atalhoIconBg: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center', marginRight: 10 },
  atalhoChipTxt: { fontSize: 14, fontWeight: '700' },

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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  statNumber: { fontSize: 22, fontWeight: 'bold', color: '#222', marginTop: 6 },
  statLabel: { fontSize: 12, color: '#666', marginTop: 2 },

  destaqueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderLeftWidth: 4,
    marginHorizontal: 4,
    marginBottom: 12,
  },
  destaqueLabel: { fontSize: 11, color: '#777', textTransform: 'uppercase', letterSpacing: 0.5 },
  destaqueTitulo: { fontSize: 15, fontWeight: 'bold', color: '#222', marginTop: 1 },
  destaqueSub: { fontSize: 12, color: '#555', marginTop: 2 },

  panel: {
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 14,
    marginHorizontal: 4,
    marginTop: 4,
    marginBottom: 12,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  panelHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  panelTitle: { flex: 1, marginLeft: 8, fontSize: 14, fontWeight: 'bold', color: '#1B5E20' },
  panelLink: { fontSize: 12, fontWeight: '600' },
  emptyText: { fontSize: 13, color: '#999', fontStyle: 'italic', paddingVertical: 6 },

  eventoLinha: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F0F0F5' },
  eventoIconBox: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginRight: 10 },
  eventoTitulo: { fontSize: 14, fontWeight: '600', color: '#222' },
  eventoSubtitulo: { fontSize: 12, color: '#777', marginTop: 1 },
  eventoData: { alignItems: 'flex-end', marginLeft: 8 },
  eventoDataNum: { fontSize: 14, fontWeight: 'bold' },
  eventoDataDias: { fontSize: 11, color: '#888', marginTop: 1 },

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
  iconBox: { width: 60, height: 60, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
  cardInfo: { flex: 1, marginLeft: 15 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  cardSubtitle: { fontSize: 13, color: '#777', marginTop: 2 },
});
