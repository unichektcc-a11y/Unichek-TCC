import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  Alert,
  Modal,
  TextInput,
  RefreshControl,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import AppButton from '../../components/AppButton';

const PROFESSOR_COLOR = '#1A237E';

function numId(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function fmtNota(n) {
  if (n == null || n === '') return '—';
  const x = Number(n);
  if (!Number.isFinite(x)) return '—';
  return String(Number(x.toFixed(2))).replace('.', ',');
}

/** Aceita vírgula ou ponto */
function parseNotaDigitada(txt) {
  const t = String(txt || '').trim().replace(',', '.');
  const n = parseFloat(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

export default function MediasTurmasProfessor({ user, onBack }) {
  const { headerPadTop } = useEdgeToEdgeScreen(12);
  const blueTheme = { primary: '#1A237E', secondary: '#3949AB', pale: '#E8EAF6' };
  const pid = numId(user?.id);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [turmas, setTurmas] = useState([]);
  const [abertoId, setAbertoId] = useState(null);

  const [modalAberto, setModalAberto] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [inputNota, setInputNota] = useState('');
  const [salvando, setSalvando] = useState(false);

  const recalcularMediaTurma = (correcoes) => {
    if (!Array.isArray(correcoes) || correcoes.length === 0) return null;
    const soma = correcoes.reduce((acc, c) => acc + Number(c.nota_zero_dez ?? 0), 0);
    return Math.round((soma / correcoes.length) * 100) / 100;
  };

  const carregar = useCallback(
    async (silencioso) => {
      if (!Number.isFinite(pid)) {
        setLoading(false);
        return;
      }
      if (!silencioso) setLoading(true);
      try {
        const baseUrl = await getApiUrl();
        const r = await fetch(`${baseUrl}/professor/${pid}/medias-correcoes-omr`);
        const data = await r.json();
        if (!data.success) {
          Alert.alert('Aviso', data.message || 'Não foi possível carregar as médias.');
          setTurmas([]);
          return;
        }
        setTurmas(Array.isArray(data.turmas) ? data.turmas : []);
      } catch {
        Alert.alert('Erro', 'Falha de rede.');
        setTurmas([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [pid],
  );

  useEffect(() => {
    carregar(false);
  }, [carregar]);

  const abrirEditar = (cor) => {
    setEditItem(cor);
    setInputNota(String(cor.nota_zero_dez != null ? Number(cor.nota_zero_dez).toFixed(2).replace('.', ',') : ''));
    setModalAberto(true);
  };

  const fecharModal = () => {
    if (salvando) return;
    setModalAberto(false);
    setEditItem(null);
    setInputNota('');
  };

  const salvarNota = async () => {
    const nz = parseNotaDigitada(inputNota);
    if (!Number.isFinite(nz) || nz < 0 || nz > 10) {
      Alert.alert('Nota', 'Use um valor entre 0 e 10 (ex.: 7,5).');
      return;
    }
    if (!editItem?.id_correcao || !Number.isFinite(pid)) return;
    setSalvando(true);
    try {
      const baseUrl = await getApiUrl();
      const r = await fetch(`${baseUrl}/professor/${pid}/correcoes-omr/${editItem.id_correcao}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nota_zero_dez: nz }),
      });
      let data = {};
      try {
        data = await r.json();
      } catch {
        /* ignore */
      }
      if (!r.ok || !data.success) {
        Alert.alert('Não foi possível salvar', data.message || `HTTP ${r.status}`);
        return;
      }
      const nfc = data.nota_confiavel_zero_dez != null ? data.nota_confiavel_zero_dez : nz;
      setTurmas((prev) =>
        prev.map((t) => {
          const correcoes = (t.correcoes || []).map((c) =>
            c.id_correcao === editItem.id_correcao
              ? { ...c, nota_zero_dez: nz, nota_confiavel_zero_dez: nfc }
              : c,
          );
          return {
            ...t,
            correcoes,
            media_nota_zero_dez: recalcularMediaTurma(correcoes),
          };
        }),
      );
      fecharModal();
      Alert.alert('Salvo', data.message || 'Nota atualizada para o aluno.');
    } catch {
      Alert.alert('Erro', 'Falha na conexão.');
    } finally {
      setSalvando(false);
    }
  };

  if (!Number.isFinite(pid)) {
    return (
      <View style={styles.centered}>
        <Text style={styles.muted}>Sessão inválida.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={blueTheme.primary} />
      <View style={[styles.header, { backgroundColor: blueTheme.primary , paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack} style={styles.headerBtn} accessibilityLabel="Voltar">
          <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Médias por turmas</Text>
        <View style={{ width: 44 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={blueTheme.secondary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                carregar(true);
              }}
              colors={[blueTheme.primary]}
              tintColor={blueTheme.primary}
            />
          }
        >
          <Text style={styles.intro}>
            Médias calculadas a partir das correções por foto (OMR) já enviadas aos alunos. Você pode ajustar a nota
            manualmente quando fizer sentido pedagógico — o aluno vê o valor atualizado em «Notas e gabaritos».
          </Text>

          {turmas.length === 0 ? (
            <Text style={styles.vazio}>Nenhuma turma vinculada ao seu cadastro.</Text>
          ) : (
            turmas.map((t) => {
              const aberto = abertoId === t.id_turma;
              const lista = t.correcoes || [];
              return (
                <View key={String(t.id_turma)} style={styles.cardTurma}>
                  <TouchableOpacity
                    style={styles.cardTurmaHead}
                    onPress={() => setAbertoId(aberto ? null : t.id_turma)}
                    activeOpacity={0.9}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.turmaNome}>{t.nome_turma || 'Turma'}</Text>
                      <Text style={styles.turmaMeta}>
                        {t.turno_turma || ''}
                        {t.total_correcoes > 0
                          ? ` · ${t.total_correcoes} correção(ões) publicada(s)`
                          : ' · nenhuma correção ainda'}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', marginRight: 6 }}>
                      <Text style={styles.mediaLabel}>Média (0–10)</Text>
                      <Text style={styles.mediaVal}>
                        {t.media_nota_zero_dez != null ? fmtNota(t.media_nota_zero_dez) : '—'}
                      </Text>
                    </View>
                    <MaterialCommunityIcons name={aberto ? 'chevron-up' : 'chevron-down'} size={24} color="#757575" />
                  </TouchableOpacity>

                  {aberto && (
                    <View style={styles.detalhe}>
                      {lista.length === 0 ? (
                        <Text style={styles.semLinhas}>
                          Publique correções em «Corrigir prova» para ver notas e médias desta turma.
                        </Text>
                      ) : (
                        lista.map((c) => (
                          <View key={String(c.id_correcao)} style={styles.linhaCorr}>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={styles.alunoNome} numberOfLines={1}>
                                {c.nome_aluno || 'Aluno'}
                              </Text>
                              <Text style={styles.provaTit} numberOfLines={2}>
                                {c.titulo_prova || 'Prova'}
                                {c.nome_materia ? ` · ${c.nome_materia}` : ''}
                              </Text>
                              <Text style={styles.raTxt}>RA {c.ra_aluno || '—'}</Text>
                            </View>
                            <View style={styles.linhaCorrDir}>
                              <Text style={styles.notaAtual}>{fmtNota(c.nota_zero_dez)}</Text>
                              <TouchableOpacity
                                style={styles.btnEdit}
                                onPress={() => abrirEditar(c)}
                                accessibilityLabel="Editar nota"
                              >
                                <MaterialCommunityIcons name="pencil-outline" size={22} color={blueTheme.secondary} />
                              </TouchableOpacity>
                            </View>
                          </View>
                        ))
                      )}
                    </View>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      <Modal transparent visible={modalAberto} animationType="fade" onRequestClose={fecharModal}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTit}>Ajustar nota</Text>
            {editItem ? (
              <Text style={styles.modalSub} numberOfLines={3}>
                {editItem.nome_aluno} — {editItem.titulo_prova}
              </Text>
            ) : null}
            <Text style={styles.modalLab}>Nova nota (0 a 10)</Text>
            <TextInput
              style={styles.modalInput}
              value={inputNota}
              onChangeText={setInputNota}
              keyboardType="decimal-pad"
              editable={!salvando}
              placeholder="ex.: 7,5"
            />
            <Text style={styles.modalHint}>
              A nota «confiável» exibida ao aluno será alinhada a este valor junto com a alteração principal.
            </Text>
            <View style={styles.modalBts}>
              <AppButton title="Cancelar" variant="ghost" color={PROFESSOR_COLOR} onPress={fecharModal} disabled={salvando} fullWidth={false} style={{ flex: 1 }} />
              <AppButton title="Salvar" icon="content-save-outline" color={PROFESSOR_COLOR} onPress={salvarNota} loading={salvando} disabled={salvando} style={{ flex: 1, marginLeft: 12 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  muted: { color: '#888' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerBtn: { padding: 12 },
  headerTitle: { color: '#FFF', fontSize: 17, fontWeight: 'bold', flex: 1, textAlign: 'center' },
  scroll: { padding: 16, paddingBottom: 32 },
  intro: { fontSize: 13, color: '#424242', lineHeight: 20, marginBottom: 16 },
  vazio: { fontSize: 14, color: '#888', fontStyle: 'italic', textAlign: 'center', marginTop: 24 },
  cardTurma: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    marginBottom: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  cardTurmaHead: { flexDirection: 'row', alignItems: 'center', padding: 14 },
  turmaNome: { fontSize: 16, fontWeight: '700', color: '#1A237E' },
  turmaMeta: { fontSize: 12, color: '#666', marginTop: 4 },
  mediaLabel: { fontSize: 10, fontWeight: '700', color: '#757575', textTransform: 'uppercase' },
  mediaVal: { fontSize: 20, fontWeight: '800', color: '#3949AB', marginTop: 2 },
  detalhe: { borderTopWidth: 1, borderTopColor: '#E8EAF6', paddingHorizontal: 12, paddingBottom: 12 },
  semLinhas: { fontSize: 13, color: '#9E9E9E', fontStyle: 'italic', paddingVertical: 10 },
  linhaCorr: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#EEE',
  },
  alunoNome: { fontSize: 15, fontWeight: '600', color: '#212121' },
  provaTit: { fontSize: 12, color: '#616161', marginTop: 3 },
  raTxt: { fontSize: 11, color: '#9E9E9E', marginTop: 4 },
  linhaCorrDir: { flexDirection: 'row', alignItems: 'center', marginLeft: 8 },
  notaAtual: { fontSize: 18, fontWeight: '800', color: '#2E7D32', minWidth: 48, textAlign: 'right' },
  btnEdit: { padding: 8, marginLeft: 4 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 20,
  },
  modalTit: { fontSize: 18, fontWeight: 'bold', color: '#1A237E' },
  modalSub: { fontSize: 13, color: '#555', marginTop: 8, lineHeight: 18 },
  modalLab: { fontSize: 13, fontWeight: '600', color: '#555', marginTop: 16 },
  modalInput: {
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    marginTop: 8,
    color: '#111',
  },
  modalHint: { fontSize: 11, color: '#757575', marginTop: 8, lineHeight: 16 },
  modalBts: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 20 },
  modalBtnGhost: { paddingVertical: 12, paddingHorizontal: 16 },
  modalBtnGhostTxt: { color: '#666', fontWeight: '600', fontSize: 15 },
  modalBtnPri: {
    backgroundColor: '#1A237E',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    minWidth: 100,
    alignItems: 'center',
  },
  modalBtnPriTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 15 },
});
