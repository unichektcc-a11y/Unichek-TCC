import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Linking,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import AppButton from '../../components/AppButton';

export default function BoletimAluno({ user, onBack }) {
  const { headerPadTop } = useEdgeToEdgeScreen(12);
  const [loading, setLoading] = useState(true);
  const [boletim, setBoletim] = useState(null);
  const [aba, setAba] = useState('provas');

  const carregar = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/aluno/${user.id}/boletim`);
      const data = await res.json();
      if (!data.success) {
        Alert.alert('Boletim', data.message || 'Não foi possível carregar.');
        return;
      }
      setBoletim(data.boletim || null);
    } catch {
      Alert.alert('Erro', 'Falha ao conectar com o servidor.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const abrirPdf = async (idMateria) => {
    try {
      const baseUrl = await getApiUrl();
      await Linking.openURL(`${baseUrl}/aluno/${user.id}/boletim/materias/${idMateria}/ementa-pdf`);
    } catch {
      Alert.alert('Ementa', 'Não foi possível abrir o PDF.');
    }
  };

  const materias = boletim?.materias || [];
  const mediaTrabalhosMateria = (m) => {
    const notas = (m.trabalhos || [])
      .map((t) => t.nota_zero_dez)
      .filter((n) => n != null && Number.isFinite(Number(n)))
      .map(Number);
    if (!notas.length) return null;
    return notas.reduce((acc, n) => acc + n, 0) / notas.length;
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack}>
          <MaterialCommunityIcons name="arrow-left" size={28} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Boletim</Text>
        <TouchableOpacity onPress={carregar}>
          <MaterialCommunityIcons name="refresh" size={23} color="#FFF" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#2E7D32" />
          <Text style={styles.loadingTxt}>Carregando boletim...</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.heroCard}>
            <MaterialCommunityIcons name="certificate-outline" size={30} color="#2E7D32" />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.heroTitle}>Semestre atual</Text>
              <Text style={styles.heroSub}>
                {boletim?.turma || 'Curso não definido'}{boletim?.turno_turma ? ` • ${boletim.turno_turma}` : ''}
              </Text>
            </View>
          </View>

          <View style={styles.resumoRow}>
            <View style={styles.resumoCard}>
              <Text style={styles.resumoNum}>{materias.length}</Text>
              <Text style={styles.resumoLab}>Matérias</Text>
            </View>
            <View style={styles.resumoCard}>
              <Text style={styles.resumoNum}>
                {materias.filter((m) => m.media != null).length}
              </Text>
              <Text style={styles.resumoLab}>Com nota</Text>
            </View>
          </View>

          <View style={styles.tabsRow}>
            <TouchableOpacity style={[styles.tabBtn, aba === 'provas' && styles.tabBtnAtiva]} onPress={() => setAba('provas')}>
              <Text style={[styles.tabTxt, aba === 'provas' && styles.tabTxtAtiva]}>Prova</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.tabBtn, aba === 'trabalhos' && styles.tabBtnAtiva]} onPress={() => setAba('trabalhos')}>
              <Text style={[styles.tabTxt, aba === 'trabalhos' && styles.tabTxtAtiva]}>Notas trab.</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.tabBtn, aba === 'ementas' && styles.tabBtnAtiva]} onPress={() => setAba('ementas')}>
              <Text style={[styles.tabTxt, aba === 'ementas' && styles.tabTxtAtiva]}>Ementas</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionTitle}>
            {aba === 'provas' ? 'Nota da prova (gabarito corrigido)' : aba === 'trabalhos' ? 'Notas de trabalho' : 'Matérias da grade'}
          </Text>
          {materias.length === 0 ? (
            <Text style={styles.emptyTxt}>Nenhuma matéria cadastrada na grade deste período.</Text>
          ) : (
            materias.map((m) => (
              <View key={m.id_materia} style={styles.materiaCard}>
                <View style={styles.materiaHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.materiaNome}>{m.nome_materia}</Text>
                    <Text style={styles.professorTxt}>
                      Professor: {m.nome_professor || 'Não definido'}
                    </Text>
                  </View>
                  <View style={styles.notaBox}>
                    <Text style={styles.notaNum}>{m.media != null ? Number(m.media).toFixed(1) : '--'}</Text>
                    <Text style={styles.notaLab}>média</Text>
                  </View>
                </View>

                <Text style={styles.metaTxt}>
                  Média da matéria: nota da prova corrigida (gabarito) e trabalhos lançados.
                </Text>

                {aba === 'provas' ? (
                  m.prova ? (
                    <View style={styles.provaUnicaBox}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.avaliacaoLabel}>Prova</Text>
                        <Text style={styles.avaliacaoTitulo} numberOfLines={3}>{m.prova.titulo || 'Prova'}</Text>
                        {m.total_correcoes > 1 ? (
                          <Text style={styles.provaHint}>Última correção publicada ({m.total_correcoes} no total).</Text>
                        ) : null}
                      </View>
                      <View style={styles.provaNotaCol}>
                        <Text style={styles.avaliacaoNota}>
                          {m.prova.nota_zero_dez != null ? Number(m.prova.nota_zero_dez).toFixed(1) : '--'}
                        </Text>
                        <Text style={styles.provaDataLab}>{m.prova.atualizado_em || ''}</Text>
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.emptyInline}>Ainda não há gabarito corrigido para esta matéria neste período.</Text>
                  )
                ) : null}

                {aba === 'trabalhos' ? (
                  <View style={styles.trabalhoResumoBox}>
                    <View>
                      <Text style={styles.avaliacaoLabel}>Notas de trabalho</Text>
                      <Text style={styles.trabalhoResumoSub}>
                        {(m.trabalhos || []).length} {(m.trabalhos || []).length === 1 ? 'trabalho lançado' : 'trabalhos lançados'}
                      </Text>
                    </View>
                    <Text style={styles.trabalhoNota}>
                      {mediaTrabalhosMateria(m) != null ? Number(mediaTrabalhosMateria(m)).toFixed(1) : '--'}
                    </Text>
                  </View>
                ) : null}

                {aba === 'ementas' ? (
                  <>
                    {m.conteudo_semestre ? (
                      <>
                        <Text style={styles.ementaTitulo}>Ementa</Text>
                        <Text style={styles.ementaTxt}>{m.conteudo_semestre}</Text>
                      </>
                    ) : null}
                    {m.conteudo_bimestre_1 || m.conteudo_bimestre_2 ? (
                      <>
                        <Text style={styles.ementaTitulo}>1º bimestre</Text>
                        <Text style={styles.ementaTxt}>{m.conteudo_bimestre_1 || 'Sem conteúdo cadastrado.'}</Text>
                        <Text style={styles.ementaTitulo}>2º bimestre</Text>
                        <Text style={styles.ementaTxt}>{m.conteudo_bimestre_2 || 'Sem conteúdo cadastrado.'}</Text>
                      </>
                    ) : null}
                    {m.tem_ementa_pdf ? (
                      <AppButton
                        title={m.ementa_pdf_nome || 'Abrir PDF da ementa'}
                        icon="file-pdf-box"
                        color="#B22222"
                        onPress={() => abrirPdf(m.id_materia)}
                        size="sm"
                        style={{ marginTop: 10 }}
                      />
                    ) : null}
                  </>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F8E9' },
  header: { backgroundColor: '#2E7D32', paddingBottom: 18, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  loadingBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingTxt: { marginTop: 10, color: '#558B2F' },
  content: { padding: 16, paddingBottom: 35 },
  heroCard: { backgroundColor: '#FFF', borderRadius: 18, padding: 16, flexDirection: 'row', alignItems: 'center', elevation: 2, marginBottom: 12 },
  heroTitle: { fontSize: 18, fontWeight: 'bold', color: '#263238' },
  heroSub: { fontSize: 13, color: '#607D8B', marginTop: 3 },
  resumoRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  resumoCard: { flex: 1, backgroundColor: '#FFF', borderRadius: 14, padding: 14, borderLeftWidth: 4, borderLeftColor: '#2E7D32', elevation: 1 },
  resumoNum: { fontSize: 23, fontWeight: 'bold', color: '#263238' },
  resumoLab: { fontSize: 12, color: '#78909C', marginTop: 2 },
  tabsRow: { flexDirection: 'row', backgroundColor: '#FFF', borderRadius: 14, padding: 4, marginBottom: 14, elevation: 1 },
  tabBtn: { flex: 1, borderRadius: 11, paddingVertical: 10, alignItems: 'center' },
  tabBtnAtiva: { backgroundColor: '#2E7D32' },
  tabTxt: { color: '#558B2F', fontSize: 12, fontWeight: '800' },
  tabTxtAtiva: { color: '#FFF' },
  sectionTitle: { color: '#33691E', fontSize: 15, fontWeight: '900', textTransform: 'uppercase', marginBottom: 10 },
  emptyTxt: { backgroundColor: '#FFF', borderRadius: 14, padding: 16, color: '#78909C', textAlign: 'center' },
  emptyInline: { color: '#78909C', backgroundColor: '#F1F8E9', borderRadius: 10, padding: 12, marginTop: 12, textAlign: 'center' },
  materiaCard: { backgroundColor: '#FFF', borderRadius: 16, padding: 14, marginBottom: 12, elevation: 2 },
  materiaHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  materiaNome: { color: '#263238', fontSize: 16, fontWeight: 'bold' },
  professorTxt: { color: '#607D8B', fontSize: 12, marginTop: 4 },
  notaBox: { minWidth: 58, alignItems: 'center', backgroundColor: '#E8F5E9', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 8 },
  notaNum: { color: '#2E7D32', fontSize: 18, fontWeight: 'bold' },
  notaLab: { color: '#558B2F', fontSize: 10, fontWeight: '800' },
  metaTxt: { color: '#78909C', fontSize: 12, marginTop: 8 },
  provaUnicaBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F1F8E9',
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#C8E6C9',
  },
  provaNotaCol: { alignItems: 'flex-end', marginLeft: 12 },
  provaDataLab: { color: '#78909C', fontSize: 10, marginTop: 4 },
  provaHint: { color: '#8D6E63', fontSize: 11, marginTop: 6 },
  avaliacaoLabel: { color: '#558B2F', fontSize: 11, fontWeight: '900', textTransform: 'uppercase' },
  avaliacaoNota: { color: '#2E7D32', fontSize: 26, fontWeight: 'bold' },
  avaliacaoTitulo: { color: '#455A64', fontSize: 14, fontWeight: '600', marginTop: 4 },
  trabalhoResumoBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F1F8E9', borderRadius: 12, padding: 14, marginTop: 12, borderWidth: 1, borderColor: '#C8E6C9' },
  trabalhoResumoSub: { color: '#607D8B', fontSize: 12, fontWeight: '700', marginTop: 4 },
  trabalhoLinha: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F1F8E9', borderRadius: 12, padding: 12, marginTop: 10 },
  trabalhoTitulo: { color: '#263238', fontWeight: 'bold', fontSize: 13 },
  trabalhoDesc: { color: '#78909C', fontSize: 12, marginTop: 2 },
  trabalhoNota: { color: '#2E7D32', fontSize: 17, fontWeight: 'bold', marginLeft: 10 },
  ementaTitulo: { color: '#2E7D32', fontWeight: '800', fontSize: 12, marginTop: 10 },
  ementaTxt: { color: '#455A64', fontSize: 13, lineHeight: 18, marginTop: 3 },
  pdfBtn: { marginTop: 12, backgroundColor: '#FFEBEE', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' },
  pdfTxt: { color: '#B22222', fontWeight: 'bold', marginLeft: 7, fontSize: 12, flex: 1 },
});
