import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Modal,
  TextInput,
  Alert,
  Pressable,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { getApiUrl } from '../../config/api';
import AppButton from '../../components/AppButton';
import { htmlRelatorioAdmin, nomePdfRelatorio } from '../../utils/relatorioAdminHtml';
import { prepararPdfParaCompartilhar, sanitizarNomeArquivo } from '../../utils/nomeArquivoPdf';
import {
  PainelGrafico,
  GraficoPizza,
  GraficoTorre,
  GraficoLinha,
  GraficoBarrasHorizontais,
  GraficoEmpilhado,
  KpiMini,
  SecaoGraficos,
} from '../../components/AdminGraficos';

const crimson = '#9A1F1F';
const crimsonLight = '#C62828';
const bg = '#F0F4F8';

const CORES_NOTAS = ['#EF5350', '#FF7043', '#FFA726', '#66BB6A', '#2E7D32'];
const CORES_AGENDA = ['#3949AB', '#00897B', '#F57C00', '#6A1B9A', '#78909C'];

const ESCOPOS = [
  { key: 'geral', label: 'Geral', icon: 'file-chart-outline', desc: 'Todas as áreas' },
  { key: 'usuarios', label: 'Usuários', icon: 'account-group-outline', desc: 'Comunidade' },
  { key: 'provas', label: 'Provas', icon: 'file-document-outline', desc: 'Avaliações' },
  { key: 'notas', label: 'Notas', icon: 'chart-timeline-variant', desc: 'Correções OMR' },
  { key: 'agenda', label: 'Agenda', icon: 'calendar-month-outline', desc: 'Eventos' },
  { key: 'auditoria', label: 'Auditoria', icon: 'shield-search', desc: 'Logs' },
  { key: 'conteudo', label: 'Conteúdo', icon: 'database-outline', desc: 'Banco de questões' },
];

const PERIODOS = [
  { key: 'tudo', label: 'Todo histórico' },
  { key: 'hoje', label: 'Hoje' },
  { key: 'dia', label: 'Dia' },
  { key: 'mes', label: 'Mês' },
  { key: 'ano', label: 'Ano' },
  { key: 'intervalo', label: 'Intervalo' },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function isoHoje() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isoMesAtual() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

function parseIsoData(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return new Date();
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function dataParaIso(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export default function GraficosAdmin({ onBack }) {
  const { headerPadTop } = useEdgeToEdgeScreen();
  const [dados, setDados] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [erro, setErro] = useState(null);

  const [modalRelatorio, setModalRelatorio] = useState(false);
  const [escopoRel, setEscopoRel] = useState('geral');
  const [periodoRel, setPeriodoRel] = useState('mes');
  const [dataRel, setDataRel] = useState(isoHoje());
  const [mesRel, setMesRel] = useState(isoMesAtual());
  const [anoRel, setAnoRel] = useState(String(new Date().getFullYear()));
  const [inicioRel, setInicioRel] = useState(`${isoMesAtual()}-01`);
  const [fimRel, setFimRel] = useState(isoHoje());
  const [gerandoRel, setGerandoRel] = useState(false);
  const [pickerCampo, setPickerCampo] = useState(null);

  const paramsRelatorio = useMemo(() => {
    const p = new URLSearchParams();
    p.set('escopo', escopoRel);
    p.set('periodo', periodoRel);
    if (periodoRel === 'dia') p.set('data', dataRel);
    if (periodoRel === 'mes') p.set('mes', mesRel);
    if (periodoRel === 'ano') p.set('ano', anoRel);
    if (periodoRel === 'intervalo') {
      p.set('data_inicio', inicioRel);
      p.set('data_fim', fimRel);
    }
    return p.toString();
  }, [escopoRel, periodoRel, dataRel, mesRel, anoRel, inicioRel, fimRel]);

  const gerarRelatorio = useCallback(async () => {
    setGerandoRel(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/admin/relatorio?${paramsRelatorio}`);
      const json = await res.json();
      if (!json.success || !json.relatorio) {
        Alert.alert('Relatório', json.message || 'Não foi possível gerar o relatório.');
        return;
      }

      const html = htmlRelatorioAdmin(json.relatorio);
      const printOpts = { html, base64: false };
      if (Platform.OS === 'ios') printOpts.width = 595;

      const out = await Print.printToFileAsync(printOpts);
      const nome = sanitizarNomeArquivo(nomePdfRelatorio(json.relatorio).replace(/\.pdf$/i, '')) + '.pdf';
      const uri = await prepararPdfParaCompartilhar(out.uri, nome);

      setModalRelatorio(false);

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Compartilhar relatório UniCheck',
          UTI: 'com.adobe.pdf',
        });
      } else {
        Alert.alert('Relatório gerado', `PDF salvo em:\n${uri}`);
      }
    } catch (e) {
      Alert.alert('Erro', e.message || 'Falha ao gerar o PDF do relatório.');
    } finally {
      setGerandoRel(false);
    }
  }, [paramsRelatorio]);

  const onPickerChange = (event, selected) => {
    if (Platform.OS === 'android' && event?.type === 'dismissed') {
      setPickerCampo(null);
      return;
    }
    if (!selected || !pickerCampo) {
      setPickerCampo(null);
      return;
    }
    const iso = dataParaIso(selected);
    if (pickerCampo === 'dia') setDataRel(iso);
    if (pickerCampo === 'inicio') setInicioRel(iso);
    if (pickerCampo === 'fim') setFimRel(iso);
    if (Platform.OS === 'android') setPickerCampo(null);
  };

  const carregar = useCallback(async () => {
    try {
      setErro(null);
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/admin/dashboard-graficos`);
      const json = await res.json();
      if (json.success) {
        setDados(json.graficos);
      } else {
        setDados(null);
        setErro(json.message || 'Não foi possível carregar os gráficos.');
      }
    } catch {
      setDados(null);
      setErro('Falha de conexão com a API.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const kpis = dados?.kpis || {};

  const distNotas = (dados?.distribuicao_notas || []).map((r, i) => ({
    ...r,
    cor: r.cor || CORES_NOTAS[i % CORES_NOTAS.length],
  }));

  const agendaTipos = (dados?.agenda_por_tipo || []).map((r, i) => ({
    ...r,
    cor: CORES_AGENDA[i % CORES_AGENDA.length],
  }));

  const mediaMateria = (dados?.media_nota_por_materia || []).map((r) => ({
    ...r,
    cor: r.valor >= 6 ? '#2E7D32' : r.valor >= 4 ? '#FFA726' : '#EF5350',
  }));

  const aprovacaoTurma = (dados?.taxa_aprovacao_por_turma || []).map((r) => ({
    ...r,
    cor: r.valor >= 70 ? '#2E7D32' : r.valor >= 50 ? '#FFA726' : '#EF5350',
  }));

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={crimson} />
      <View style={[styles.header, { paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack} style={styles.headerBtn} accessibilityLabel="Voltar">
          <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Indicadores e gráficos</Text>
          <Text style={styles.headerSub}>Painéis analíticos · dados em tempo real</Text>
        </View>
        <View style={styles.headerBadge}>
          <MaterialCommunityIcons name="chart-multiple" size={20} color="#FFF" />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              carregar();
            }}
            colors={[crimson]}
            tintColor={crimson}
          />
        }
      >
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={crimsonLight} size="large" />
            <Text style={styles.loadingTxt}>Montando painéis…</Text>
          </View>
        ) : erro ? (
          <View style={styles.erroBox}>
            <MaterialCommunityIcons name="chart-line-variant" size={48} color="#B0BEC5" />
            <Text style={styles.erroTxt}>{erro}</Text>
            <AppButton title="Tentar novamente" icon="refresh" color={crimsonLight} onPress={carregar} style={{ marginTop: 18 }} />
          </View>
        ) : (
          <>
            <View style={styles.heroCard}>
              <MaterialCommunityIcons name="poll" size={32} color="#6A1B9A" />
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={styles.heroTit}>Centro de inteligência</Text>
                <Text style={styles.heroSub}>
                  Gráficos de pizza, torre, linha e barras sobre usuários, provas, notas e auditoria.
                </Text>
              </View>
            </View>

            <AppButton
              title="Gerar relatório PDF"
              icon="file-export-outline"
              iconRight="chevron-right"
              color="#6A1B9A"
              onPress={() => setModalRelatorio(true)}
              style={{ marginBottom: 14 }}
            />

            <View style={styles.kpiRow}>
              <KpiMini
                label="Média geral OMR"
                valor={kpis.media_geral_notas != null ? kpis.media_geral_notas.toFixed(1) : '—'}
                cor="#6A1B9A"
                icon="star-outline"
              />
              <KpiMini
                label="Correções OMR"
                valor={kpis.total_correcoes ?? 0}
                cor={crimsonLight}
                icon="scan-helper"
              />
              <KpiMini
                label="Questões no banco"
                valor={kpis.total_questoes_banco ?? 0}
                cor="#00897B"
                icon="database-outline"
              />
              <KpiMini
                label="Usuários inativos"
                valor={kpis.usuarios_inativos ?? 0}
                cor="#78909C"
                icon="account-off-outline"
              />
            </View>

            <SecaoGraficos titulo="Comunidade" subtitulo="Quem usa o UniCheck" />

            <PainelGrafico
              titulo="Comunidade por perfil"
              subtitulo="Alunos, professores e administradores"
              icone="account-group-outline"
              tipo="pizza"
              accent="#6A1B9A"
            >
              <GraficoPizza dados={dados?.usuarios_por_perfil} rosca />
            </PainelGrafico>

            <PainelGrafico
              titulo="Alunos por turma"
              subtitulo="Turmas com mais matriculados"
              icone="school-outline"
              tipo="torre"
              accent="#7CB342"
            >
              <GraficoTorre dados={dados?.alunos_por_turma} cor="#7CB342" altura={130} />
            </PainelGrafico>

            <SecaoGraficos titulo="Acadêmico" subtitulo="Provas, notas e desempenho" />

            <PainelGrafico
              titulo="Provas criadas por mês"
              subtitulo="Últimos 6 meses"
              icone="file-document-outline"
              tipo="linha"
              accent={crimsonLight}
            >
              <GraficoLinha dados={dados?.provas_por_mes} cor={crimsonLight} />
            </PainelGrafico>

            <PainelGrafico
              titulo="Correções OMR por mês"
              subtitulo="Volume de gabaritos processados"
              icone="chart-timeline-variant"
              tipo="area"
              accent="#3949AB"
            >
              <GraficoLinha dados={dados?.correcoes_por_mes} cor="#3949AB" altura={140} />
            </PainelGrafico>

            <PainelGrafico
              titulo="Distribuição de notas"
              subtitulo="Faixas de desempenho (0 a 10)"
              icone="chart-histogram"
              tipo="torre"
              accent="#F57C00"
            >
              <GraficoTorre dados={distNotas} altura={135} />
            </PainelGrafico>

            <PainelGrafico
              titulo="Média de notas por matéria"
              subtitulo="Desempenho por disciplina"
              icone="book-open-page-variant"
              tipo="barra"
              accent="#2E7D32"
            >
              <GraficoBarrasHorizontais dados={mediaMateria} />
            </PainelGrafico>

            <PainelGrafico
              titulo="Taxa de aprovação por turma"
              subtitulo="Percentual com nota ≥ 6,0"
              icone="check-decagram-outline"
              tipo="barra"
              accent="#00897B"
            >
              <GraficoEmpilhado dados={aprovacaoTurma} suffix="%" />
            </PainelGrafico>

            <PainelGrafico
              titulo="Provas mais corrigidas"
              subtitulo="Ranking por volume de gabaritos"
              icone="trophy-outline"
              tipo="torre"
              accent="#3949AB"
            >
              <GraficoTorre
                dados={(dados?.provas_mais_corrigidas || []).slice(0, 6)}
                cor="#3949AB"
                altura={120}
              />
            </PainelGrafico>

            <SecaoGraficos titulo="Conteúdo e sistema" subtitulo="Banco, agenda e auditoria" />

            <PainelGrafico
              titulo="Banco de questões por matéria"
              subtitulo="Questões reutilizáveis cadastradas"
              icone="database-outline"
              tipo="pizza"
              accent="#00897B"
            >
              <GraficoPizza
                dados={(dados?.questoes_banco_por_materia || []).slice(0, 6).map((r, i) => ({
                  ...r,
                  cor: CORES_AGENDA[i % CORES_AGENDA.length],
                }))}
                rosca
                tamanho={148}
              />
            </PainelGrafico>

            <PainelGrafico
              titulo="Agenda por tipo de evento"
              subtitulo="Provas, atividades e compromissos"
              icone="calendar-month-outline"
              tipo="torre"
              accent="#3949AB"
            >
              <GraficoTorre dados={agendaTipos} altura={130} />
            </PainelGrafico>

            <PainelGrafico
              titulo="Auditoria — últimos 7 dias"
              subtitulo="Eventos do sistema por categoria"
              icone="shield-search"
              tipo="barra"
              accent="#5C6BC0"
            >
              <GraficoBarrasHorizontais dados={dados?.auditoria_por_categoria} cor="#5C6BC0" />
            </PainelGrafico>

            <View style={styles.rodape}>
              <MaterialCommunityIcons name="information-outline" size={16} color="#90A4AE" />
              <Text style={styles.rodapeTxt}>Puxe para baixo para atualizar os dados.</Text>
            </View>
          </>
        )}
      </ScrollView>

      <Modal visible={modalRelatorio} animationType="slide" transparent onRequestClose={() => !gerandoRel && setModalRelatorio(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => !gerandoRel && setModalRelatorio(false)}>
          <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHead}>
              <MaterialCommunityIcons name="file-chart-outline" size={28} color="#6A1B9A" />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.modalTit}>Gerar relatório</Text>
                <Text style={styles.modalSub}>Geral ou por área · filtre por dia, mês, ano ou intervalo</Text>
              </View>
              <TouchableOpacity onPress={() => !gerandoRel && setModalRelatorio(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <MaterialCommunityIcons name="close" size={24} color="#78909C" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              <Text style={styles.modalLab}>Tipo de relatório</Text>
              <View style={styles.chipsGrid}>
                {ESCOPOS.map((e) => {
                  const sel = escopoRel === e.key;
                  return (
                    <TouchableOpacity
                      key={e.key}
                      style={[styles.chipEscopo, sel && styles.chipEscopoSel]}
                      onPress={() => setEscopoRel(e.key)}
                      activeOpacity={0.88}
                    >
                      <MaterialCommunityIcons name={e.icon} size={20} color={sel ? '#FFF' : '#6A1B9A'} />
                      <Text style={[styles.chipEscopoTxt, sel && styles.chipEscopoTxtSel]}>{e.label}</Text>
                      <Text style={[styles.chipEscopoSub, sel && { color: 'rgba(255,255,255,0.8)' }]}>{e.desc}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.modalLab}>Período</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.periodoRow}>
                {PERIODOS.map((p) => {
                  const sel = periodoRel === p.key;
                  return (
                    <TouchableOpacity
                      key={p.key}
                      style={[styles.chipPeriodo, sel && styles.chipPeriodoSel]}
                      onPress={() => setPeriodoRel(p.key)}
                    >
                      <Text style={[styles.chipPeriodoTxt, sel && styles.chipPeriodoTxtSel]}>{p.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {periodoRel === 'dia' ? (
                <View style={styles.campoBloco}>
                  <Text style={styles.campoLbl}>Data (AAAA-MM-DD)</Text>
                  <View style={styles.campoRow}>
                    <TextInput style={styles.inp} value={dataRel} onChangeText={setDataRel} placeholder="2026-06-01" autoCapitalize="none" />
                    <TouchableOpacity style={styles.inpBtn} onPress={() => setPickerCampo('dia')}>
                      <MaterialCommunityIcons name="calendar" size={22} color="#6A1B9A" />
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {periodoRel === 'mes' ? (
                <View style={styles.campoBloco}>
                  <Text style={styles.campoLbl}>Mês (AAAA-MM)</Text>
                  <TextInput style={styles.inp} value={mesRel} onChangeText={setMesRel} placeholder="2026-06" autoCapitalize="none" />
                </View>
              ) : null}

              {periodoRel === 'ano' ? (
                <View style={styles.campoBloco}>
                  <Text style={styles.campoLbl}>Ano</Text>
                  <TextInput style={styles.inp} value={anoRel} onChangeText={setAnoRel} placeholder="2026" keyboardType="number-pad" maxLength={4} />
                </View>
              ) : null}

              {periodoRel === 'intervalo' ? (
                <>
                  <View style={styles.campoBloco}>
                    <Text style={styles.campoLbl}>Data inicial</Text>
                    <View style={styles.campoRow}>
                      <TextInput style={styles.inp} value={inicioRel} onChangeText={setInicioRel} placeholder="2026-06-01" autoCapitalize="none" />
                      <TouchableOpacity style={styles.inpBtn} onPress={() => setPickerCampo('inicio')}>
                        <MaterialCommunityIcons name="calendar-start" size={22} color="#6A1B9A" />
                      </TouchableOpacity>
                    </View>
                  </View>
                  <View style={styles.campoBloco}>
                    <Text style={styles.campoLbl}>Data final</Text>
                    <View style={styles.campoRow}>
                      <TextInput style={styles.inp} value={fimRel} onChangeText={setFimRel} placeholder="2026-06-30" autoCapitalize="none" />
                      <TouchableOpacity style={styles.inpBtn} onPress={() => setPickerCampo('fim')}>
                        <MaterialCommunityIcons name="calendar-end" size={22} color="#6A1B9A" />
                      </TouchableOpacity>
                    </View>
                  </View>
                </>
              ) : null}

              {escopoRel === 'usuarios' && periodoRel !== 'tudo' ? (
                <Text style={styles.avisoPeriodo}>
                  Usuários: o relatório mostra o quadro atual da comunidade (cadastro sem data no sistema).
                </Text>
              ) : null}
            </ScrollView>

            <AppButton
              title="Exportar PDF"
              icon="file-pdf-box"
              color="#6A1B9A"
              onPress={gerarRelatorio}
              loading={gerandoRel}
              style={{ marginTop: 16 }}
            />
            <AppButton title="Cancelar" variant="ghost" color="#78909C" onPress={() => setModalRelatorio(false)} disabled={gerandoRel} fullWidth={false} style={{ alignSelf: 'center', marginTop: 4 }} />
          </Pressable>
        </Pressable>
      </Modal>

      {pickerCampo && Platform.OS === 'android' ? (
        <DateTimePicker
          value={parseIsoData(pickerCampo === 'dia' ? dataRel : pickerCampo === 'inicio' ? inicioRel : fimRel)}
          mode="date"
          display="default"
          onChange={onPickerChange}
        />
      ) : null}

      {pickerCampo && Platform.OS === 'ios' ? (
        <Modal transparent animationType="fade" visible={!!pickerCampo}>
          <View style={styles.pickerIosWrap}>
            <View style={styles.pickerIosBox}>
              <DateTimePicker
                value={parseIsoData(pickerCampo === 'dia' ? dataRel : pickerCampo === 'inicio' ? inicioRel : fimRel)}
                mode="date"
                display="spinner"
                onChange={onPickerChange}
              />
              <AppButton title="OK" color="#6A1B9A" onPress={() => setPickerCampo(null)} size="sm" />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: bg },
  header: {
    backgroundColor: crimson,
    paddingBottom: 18,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    zIndex: 2,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 6 },
      android: { elevation: 4 },
    }),
  },
  headerBtn: { padding: 10, marginRight: 4 },
  headerTitle: { color: '#FFF', fontSize: 21, fontWeight: '800' },
  headerSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 4 },
  headerBadge: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    padding: 10,
    borderRadius: 14,
  },
  body: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 44 },
  loadingBox: { paddingVertical: 56, alignItems: 'center' },
  loadingTxt: { marginTop: 14, color: '#78909C', fontSize: 14, fontWeight: '600' },
  erroBox: { paddingVertical: 48, alignItems: 'center' },
  erroTxt: { marginTop: 14, color: '#78909C', textAlign: 'center', lineHeight: 22, paddingHorizontal: 24 },
  erroBtn: {
    marginTop: 18,
    backgroundColor: crimsonLight,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 12,
    elevation: 2,
  },
  erroBtnTxt: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E1BEE7',
    elevation: 2,
  },
  heroTit: { fontSize: 16, fontWeight: '800', color: '#4A148C' },
  heroSub: { fontSize: 12, color: '#7B1FA2', marginTop: 4, lineHeight: 18 },
  kpiRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  rodape: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 16,
    marginTop: 4,
  },
  rodapeTxt: { fontSize: 12, color: '#90A4AE' },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 24,
    maxHeight: '92%',
  },
  modalHead: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 16 },
  modalTit: { fontSize: 18, fontWeight: '800', color: '#212121' },
  modalSub: { fontSize: 12, color: '#78909C', marginTop: 4, lineHeight: 17 },
  modalLab: {
    fontSize: 12,
    fontWeight: '800',
    color: '#6A1B9A',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 10,
    marginTop: 4,
  },
  chipsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chipEscopo: {
    width: '31%',
    minWidth: 96,
    backgroundColor: '#F3E5F5',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1.5,
    borderColor: '#E1BEE7',
    alignItems: 'center',
  },
  chipEscopoSel: { backgroundColor: '#6A1B9A', borderColor: '#6A1B9A' },
  chipEscopoTxt: { fontSize: 12, fontWeight: '800', color: '#6A1B9A', marginTop: 4 },
  chipEscopoTxtSel: { color: '#FFF' },
  chipEscopoSub: { fontSize: 9, color: '#9C27B0', marginTop: 2, textAlign: 'center' },
  periodoRow: { gap: 8, paddingBottom: 8 },
  chipPeriodo: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#ECEFF1',
    marginRight: 8,
  },
  chipPeriodoSel: { backgroundColor: crimsonLight },
  chipPeriodoTxt: { fontSize: 13, fontWeight: '700', color: '#546E7A' },
  chipPeriodoTxtSel: { color: '#FFF' },
  campoBloco: { marginBottom: 12 },
  campoLbl: { fontSize: 12, fontWeight: '600', color: '#546E7A', marginBottom: 6 },
  campoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inp: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#212121',
    backgroundColor: '#FAFAFA',
  },
  inpBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#F3E5F5',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E1BEE7',
  },
  avisoPeriodo: { fontSize: 11, color: '#F57C00', lineHeight: 16, marginBottom: 8, fontStyle: 'italic' },
  pickerIosWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: 24 },
  pickerIosBox: { backgroundColor: '#FFF', borderRadius: 16, padding: 16 },
});
