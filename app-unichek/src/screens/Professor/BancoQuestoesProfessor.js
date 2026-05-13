import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { getApiUrl } from '../../config/api';
import { uriImagemQuestao } from '../../utils/imagemQuestao';

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

const TABS_CONFIG = [
  { key: 'enunciado', label: 'Enunciado', sub: 'comando + imagem', icon: 'text-box-outline' },
  { key: 'alternativas', label: 'Alternativas', sub: 'textos A a E', icon: 'format-list-bulleted' },
  { key: 'gabarito', label: 'Gabarito', sub: 'qual é a correta', icon: 'check-decagram-outline' },
];

const ALTURAS_IMAGEM = [
  { key: 'pequena', label: 'Pequena', subtitulo: 'até 90px', altura: 90 },
  { key: 'media', label: 'Média', subtitulo: 'até 160px', altura: 160 },
  { key: 'grande', label: 'Grande', subtitulo: 'até 240px', altura: 240 },
];

function alturaParaPx(chave) {
  const item = ALTURAS_IMAGEM.find((a) => a.key === chave);
  return item ? item.altura : 160;
}

const criarQuestaoEmBranco = () => ({
  enunciado: '',
  alternativas: { A: '', B: '', C: '', D: '', E: '' },
  alternativa_correta: 'A',
  imagem: null,
  imagem_altura: 'media',
});

function numId(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function mesmoId(a, b) {
  return Number(a) === Number(b);
}

function questaoCompleta(q) {
  if (!(q.enunciado || '').trim()) return false;
  if (!(String(q.alternativa_correta || '').toUpperCase().trim())) return false;
  return LETRAS.every((L) => (q.alternativas[L] || '').trim());
}

function resumoLinha(texto, max = 80) {
  const t = (texto || '').trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t || '—';
  return `${t.slice(0, max)}…`;
}

export default function BancoQuestoesProfessor({ user, onBack }) {
  const blueTheme = {
    primary: '#1A237E',
    secondary: '#3949AB',
    pale: '#E8EAF6',
  };

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [materias, setMaterias] = useState([]);
  const [materiaId, setMateriaId] = useState(null);
  const [listaBanco, setListaBanco] = useState([]);
  const [totalBanco, setTotalBanco] = useState(0);
  const [carregandoLista, setCarregandoLista] = useState(false);

  const [questao, setQuestao] = useState(() => criarQuestaoEmBranco());
  const [editorTab, setEditorTab] = useState('enunciado');

  const pidNum = numId(user?.id);
  const pid = Number.isFinite(pidNum) ? pidNum : null;

  const carregarMaterias = useCallback(async () => {
    if (pid == null) return;
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const resMat = await fetch(`${baseUrl}/admin/materias`);
      const jMat = await resMat.json();
      const minhasMat = jMat.success
        ? jMat.lista.filter((m) =>
            (m.professores_ids || []).some((fid) => Number(fid) === Number(pid)),
          )
        : [];
      setMaterias(minhasMat);
      if (!jMat.success && jMat.message) Alert.alert('Aviso', jMat.message);
    } catch {
      Alert.alert('Erro', 'Não foi possível carregar as matérias.');
    } finally {
      setLoading(false);
    }
  }, [pid]);

  const carregarBanco = useCallback(async () => {
    if (pid == null || materiaId == null) {
      setListaBanco([]);
      setTotalBanco(0);
      return;
    }
    const mid = numId(materiaId);
    if (!Number.isFinite(mid)) return;
    setCarregandoLista(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/${pid}/banco-questoes?id_materia=${mid}`);
      const data = await res.json();
      if (data.success) {
        setListaBanco(data.lista || []);
        setTotalBanco(typeof data.total === 'number' ? data.total : (data.lista || []).length);
      } else {
        setListaBanco([]);
        setTotalBanco(0);
        if (data.message) Alert.alert('Banco de questões', data.message);
      }
    } catch {
      Alert.alert('Erro', 'Não foi possível carregar o banco desta matéria.');
    } finally {
      setCarregandoLista(false);
    }
  }, [pid, materiaId]);

  useEffect(() => {
    carregarMaterias();
  }, [carregarMaterias]);

  useEffect(() => {
    carregarBanco();
  }, [carregarBanco]);

  const setEnunciado = (texto) => setQuestao((q) => ({ ...q, enunciado: texto }));

  const setOpcaoTexto = (letra, texto) =>
    setQuestao((q) => ({
      ...q,
      alternativas: { ...q.alternativas, [letra]: texto },
    }));

  const setGabarito = (letra) => setQuestao((q) => ({ ...q, alternativa_correta: letra }));

  const setAlturaImagem = (chave) =>
    setQuestao((q) => ({ ...q, imagem_altura: chave }));

  const removerImagem = () => setQuestao((q) => ({ ...q, imagem: null }));

  const escolherImagem = useCallback(async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permissão necessária', 'Habilite o acesso à galeria para anexar uma imagem à questão.');
        return;
      }
      const r = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.5,
        base64: true,
        allowsEditing: false,
      });
      if (r.canceled || !r.assets?.[0]) return;
      const a = r.assets[0];
      const mime = a.mimeType || 'image/jpeg';
      const b64 = a.base64;
      if (!b64) {
        Alert.alert('Erro', 'Não foi possível ler a imagem escolhida.');
        return;
      }
      const dataUrl = `data:${mime};base64,${b64}`;
      if (dataUrl.length > 1_400_000) {
        Alert.alert(
          'Imagem grande demais',
          'Escolha uma imagem com resolução menor (até cerca de 1 MB em base64).',
        );
        return;
      }
      setQuestao((q) => ({ ...q, imagem: dataUrl }));
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha ao abrir a galeria.');
    }
  }, []);

  const irProximaEtapa = () => {
    if (!(questao.enunciado || '').trim()) {
      Alert.alert('Enunciado', 'Digite o comando ou enunciado da questão.');
      return;
    }
    setEditorTab('alternativas');
  };

  const irGabarito = () => {
    const faltam = LETRAS.filter((L) => !(questao.alternativas[L] || '').trim());
    if (faltam.length) {
      Alert.alert('Alternativas', `Preencha o texto das opções ${faltam.join(', ')}.`);
      return;
    }
    setEditorTab('gabarito');
  };

  const salvarNoBanco = async () => {
    const mid = numId(materiaId);
    if (materiaId == null || !Number.isFinite(mid)) {
      Alert.alert('Matéria', 'Escolha a matéria à qual esta questão pertence.');
      return;
    }
    if (!Number.isFinite(pid)) {
      Alert.alert('Sessão', 'Faça login novamente.');
      return;
    }
    if (!questaoCompleta(questao)) {
      Alert.alert(
        'Questão incompleta',
        'Preencha enunciado, as cinco alternativas e o gabarito antes de salvar no banco.',
      );
      return;
    }

    setSaving(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/banco-questoes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_professor: pid,
          id_materia: mid,
          questoes: [
            {
              enunciado: questao.enunciado.trim(),
              alternativa_correta: (questao.alternativa_correta || 'A').toUpperCase().trim(),
              alternativas: LETRAS.reduce((acc, L) => {
                acc[L] = (questao.alternativas[L] || '').trim();
                return acc;
              }, {}),
              imagem: questao.imagem || null,
              imagem_altura: questao.imagem ? (questao.imagem_altura || 'media') : null,
            },
          ],
        }),
      });
      const raw = await res.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        Alert.alert('Resposta inválida', `Servidor não retornou JSON (HTTP ${res.status}).\n${raw.slice(0, 280)}`);
        return;
      }
      if (data.success && res.ok) {
        Alert.alert('Salvo', data.message || 'Questão adicionada ao banco.');
        setQuestao(criarQuestaoEmBranco());
        setEditorTab('enunciado');
        await carregarBanco();
      } else {
        Alert.alert('Não foi possível salvar', data.message || `HTTP ${res.status}`);
      }
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha na conexão.');
    } finally {
      setSaving(false);
    }
  };

  const fmtData = (d) => {
    if (!d) return '';
    try {
      return new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    } catch {
      return String(d);
    }
  };

  const etapaIdx = editorTab === 'enunciado' ? 0 : editorTab === 'alternativas' ? 1 : 2;

  const renderPainelEtapa = () => {
    if (editorTab === 'enunciado') {
      const alturaPx = alturaParaPx(questao.imagem_altura);
      return (
        <>
          <Text style={styles.etapaTitulo}>1 — Elabore o enunciado</Text>
          <Text style={styles.etapaAjuda}>
            As questões ficam no banco da matéria escolhida. Outros professores da mesma disciplina poderão reutilizá-las ao
            montar provas aleatórias.
          </Text>
          <TextInput
            style={[styles.input, styles.textAreaGrande]}
            placeholder="Ex.: Assinale a alternativa correta sobre…"
            placeholderTextColor="#999"
            multiline
            textAlignVertical="top"
            value={questao.enunciado}
            onChangeText={setEnunciado}
          />

          <View style={styles.imgBlocoTituloLinha}>
            <MaterialCommunityIcons name="image-outline" size={18} color={blueTheme.secondary} />
            <Text style={styles.imgBlocoTitulo}>Imagem da questão (opcional)</Text>
          </View>
          <Text style={styles.imgBlocoAjuda}>
            Anexe uma figura ou esquema. Escolha o tamanho de exibição para que a imagem não fique enorme.
          </Text>

          {questao.imagem ? (
            <View style={styles.imgPreviewWrap}>
              <Image
                source={{ uri: uriImagemQuestao(questao.imagem) || questao.imagem }}
                style={[styles.imgPreview, { height: alturaPx, minHeight: 72 }]}
                resizeMode="contain"
              />
              <View style={styles.imgPreviewActions}>
                <TouchableOpacity style={styles.imgBtnTrocar} onPress={escolherImagem}>
                  <MaterialCommunityIcons name="image-edit-outline" size={18} color="#1A237E" />
                  <Text style={styles.imgBtnTrocarTxt}>Trocar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.imgBtnRemover} onPress={removerImagem}>
                  <MaterialCommunityIcons name="trash-can-outline" size={18} color="#c62828" />
                  <Text style={styles.imgBtnRemoverTxt}>Remover</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity style={styles.imgBtnSelecionar} onPress={escolherImagem}>
              <MaterialCommunityIcons name="image-plus" size={22} color="#3949AB" />
              <Text style={styles.imgBtnSelecionarTxt}>Adicionar imagem da galeria</Text>
            </TouchableOpacity>
          )}

          <Text style={styles.alturaLabel}>Tamanho de exibição</Text>
          <View style={styles.alturaRow}>
            {ALTURAS_IMAGEM.map((a) => {
              const sel = questao.imagem_altura === a.key;
              return (
                <TouchableOpacity
                  key={a.key}
                  style={[styles.alturaChip, sel && styles.alturaChipSel]}
                  onPress={() => setAlturaImagem(a.key)}
                  activeOpacity={0.85}
                  disabled={!questao.imagem}
                >
                  <Text style={[styles.alturaChipTit, sel && styles.alturaChipTitSel, !questao.imagem && styles.alturaChipDis]}>
                    {a.label}
                  </Text>
                  <Text style={[styles.alturaChipSub, !questao.imagem && styles.alturaChipDis]}>{a.subtitulo}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity style={styles.btnOutline} onPress={irProximaEtapa}>
            <Text style={styles.btnOutlineTxt}>Continuar para alternativas</Text>
            <MaterialCommunityIcons name="chevron-right" size={22} color={blueTheme.secondary} />
          </TouchableOpacity>
        </>
      );
    }
    if (editorTab === 'alternativas') {
      return (
        <>
          <Text style={styles.etapaTitulo}>2 — Redija as alternativas</Text>
          <Text style={styles.etapaAjuda}>Cada opção será exibida com a letra (A–E).</Text>
          {LETRAS.map((letra) => (
            <View key={letra} style={styles.opLinha}>
              <View style={[styles.opBadge, { backgroundColor: blueTheme.pale }]}>
                <Text style={[styles.opBadgeTxt, { color: blueTheme.primary }]}>{letra}</Text>
              </View>
              <TextInput
                style={[styles.input, styles.inputOpcao]}
                placeholder={`Texto da alternativa ${letra}`}
                placeholderTextColor="#999"
                multiline
                maxLength={500}
                value={questao.alternativas[letra]}
                onChangeText={(txt) => setOpcaoTexto(letra, txt)}
              />
            </View>
          ))}
          <TouchableOpacity style={styles.btnGhost} onPress={() => setEditorTab('enunciado')}>
            <MaterialCommunityIcons name="chevron-left" size={22} color={blueTheme.secondary} />
            <Text style={styles.btnGhostTxt}>Voltar ao enunciado</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.btnOutline} onPress={irGabarito}>
            <Text style={styles.btnOutlineTxt}>Continuar para o gabarito</Text>
            <MaterialCommunityIcons name="chevron-right" size={22} color={blueTheme.secondary} />
          </TouchableOpacity>
        </>
      );
    }
    return (
      <>
        <Text style={styles.etapaTitulo}>3 — Escolha a alternativa correta</Text>
        <View style={styles.enunciadoResumoCaixa}>
          <Text style={styles.enunciadoResumoTit}>Enunciado</Text>
          <Text style={styles.enunciadoResumoTxt}>{resumoLinha(questao.enunciado, 220)}</Text>
        </View>
        <View style={styles.gabaritoLista}>
          {LETRAS.map((letra) => {
            const marcada = questao.alternativa_correta === letra;
            const txt = questao.alternativas[letra];
            return (
              <TouchableOpacity
                key={letra}
                style={[styles.gabaritoOpcao, marcada && styles.gabaritoOpcaoMarcada]}
                onPress={() => setGabarito(letra)}
                activeOpacity={0.85}
              >
                <View style={[styles.gabaritoCirculo, marcada && styles.gabaritoCirculoMarcado]}>
                  <Text style={[styles.gabaritoCirculoTxt, marcada && styles.gabaritoCirculoTxtMarcado]}>{letra}</Text>
                </View>
                <View style={styles.gabaritoTxtWrap}>
                  <Text style={[styles.gabaritoLinhaTit, marcada && styles.destaqueTxt]} numberOfLines={3}>
                    {resumoLinha(txt, 180)}
                  </Text>
                  {marcada && (
                    <View style={styles.tagCorreta}>
                      <MaterialCommunityIcons name="check-bold" size={14} color="#1B5E20" />
                      <Text style={styles.tagCorretaTxt}>Correta</Text>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        <TouchableOpacity style={styles.btnGhost} onPress={() => setEditorTab('alternativas')}>
          <MaterialCommunityIcons name="chevron-left" size={22} color={blueTheme.secondary} />
          <Text style={styles.btnGhostTxt}>Revisar alternativas</Text>
        </TouchableOpacity>
      </>
    );
  };

  if (pid == null || !Number.isFinite(pid)) {
    return (
      <View style={styles.centered}>
        <Text style={styles.muted}>Sessão inválida. Faça login novamente.</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor={blueTheme.primary} />

        <View style={[styles.header, { backgroundColor: blueTheme.primary }]}>
          <TouchableOpacity onPress={onBack} style={styles.headerBtn} accessibilityLabel="Voltar">
            <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Banco de questões</Text>
          <View style={{ width: 44 }} />
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={blueTheme.secondary} />
            <Text style={styles.loadingTxt}>Carregando…</Text>
          </View>
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent}>
            {materias.length === 0 && (
              <Text style={styles.banner}>
                Nenhuma matéria vinculada ao seu cadastro. Peça ao administrador para incluir suas disciplinas.
              </Text>
            )}

            <Text style={styles.sectionHeading}>Matéria do banco</Text>
            <Text style={styles.hint}>
              O banco é por disciplina: todas as questões da matéria entram no mesmo pool, alimentado ao longo do tempo pelos
              professores.
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
              {materias.map((m) => {
                const sel = mesmoId(materiaId, m.id);
                return (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.chip, sel && styles.chipSelected]}
                    onPress={() => {
                      setMateriaId(m.id);
                      setEditorTab('enunciado');
                    }}
                  >
                    <Text style={[styles.chipTxt, sel && styles.chipTxtSelected]}>{m.nome_materia}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {materiaId != null && (
              <View style={styles.resumoBanco}>
                <MaterialCommunityIcons name="database-outline" size={22} color={blueTheme.secondary} />
                <Text style={styles.resumoBancoTxt}>
                  {carregandoLista ? 'Atualizando…' : `${totalBanco} questão(ões) no banco desta matéria`}
                </Text>
              </View>
            )}

            {materiaId != null && listaBanco.length > 0 && (
              <>
                <Text style={[styles.sectionHeading, { marginTop: 20 }]}>Últimas cadastradas</Text>
                {listaBanco.slice(0, 12).map((item) => (
                  <View key={item.id} style={styles.itemBanco}>
                    <Text style={styles.itemBancoEnun} numberOfLines={2}>
                      {resumoLinha(item.enunciado, 120)}
                    </Text>
                    <Text style={styles.itemBancoMeta}>
                      {item.nome_criador || 'Professor'} · {fmtData(item.dt_criacao)}
                    </Text>
                  </View>
                ))}
                {totalBanco > 12 && (
                  <Text style={styles.hintLista}>Mostrando 12 das {totalBanco} (use “Elaborar prova” para sortear).</Text>
                )}
              </>
            )}

            <Text style={[styles.sectionHeading, { marginTop: 24 }]}>Nova questão para o banco</Text>
            {materiaId == null ? (
              <Text style={styles.hint}>Selecione uma matéria acima para elaborar e salvar questões.</Text>
            ) : (
              <>
                <Text style={styles.miniProgresso}>{`Etapa ${etapaIdx + 1} de 3`}</Text>
                <View style={styles.tabStrip}>
                  {TABS_CONFIG.map((tc) => {
                    const active = tc.key === editorTab;
                    return (
                      <TouchableOpacity
                        key={tc.key}
                        style={[styles.tabCelula, active && styles.tabCelulaAtiva]}
                        onPress={() => setEditorTab(tc.key)}
                        activeOpacity={0.92}
                      >
                        <MaterialCommunityIcons
                          name={tc.icon}
                          size={20}
                          color={active ? blueTheme.secondary : '#9E9E9E'}
                        />
                        <Text style={[styles.tabLabel, active && styles.tabLabelAtiva]} numberOfLines={1}>
                          {tc.label}
                        </Text>
                        <Text style={styles.tabSub} numberOfLines={1}>
                          {tc.sub}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={styles.etapaPainel}>{renderPainelEtapa()}</View>
                <TouchableOpacity
                  style={[styles.primaryBtn, saving && styles.primaryBtnDisabled]}
                  onPress={salvarNoBanco}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFF" />
                  ) : (
                    <Text style={styles.primaryBtnTxt}>Salvar no banco da matéria</Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: '#F9F9F9' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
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
  headerTitle: { color: '#FFF', fontSize: 18, fontWeight: 'bold' },
  scrollContent: { padding: 20, paddingBottom: 48 },
  loadingTxt: { marginTop: 12, color: '#555' },
  banner: {
    backgroundColor: '#FFF3E0',
    color: '#5D4037',
    padding: 14,
    borderRadius: 12,
    marginBottom: 16,
    fontSize: 14,
  },
  sectionHeading: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#424242',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  hint: { fontSize: 13, color: '#757575', marginBottom: 10 },
  hintLista: { fontSize: 12, color: '#9E9E9E', marginTop: 6, fontStyle: 'italic' },
  chipsRow: { marginBottom: 14 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    marginRight: 10,
    marginBottom: 6,
  },
  chipSelected: { borderColor: '#3949AB', backgroundColor: '#E8EAF6' },
  chipTxt: { color: '#424242', fontSize: 14 },
  chipTxtSelected: { fontWeight: 'bold', color: '#1A237E' },
  resumoBanco: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8EAF6',
    marginBottom: 8,
  },
  resumoBancoTxt: { marginLeft: 10, flex: 1, fontSize: 14, color: '#424242', fontWeight: '600' },
  itemBanco: {
    backgroundColor: '#FFF',
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#EEEEEE',
  },
  itemBancoEnun: { fontSize: 14, color: '#212121', fontWeight: '600' },
  itemBancoMeta: { fontSize: 11, color: '#9E9E9E', marginTop: 6 },
  miniProgresso: { fontSize: 12, color: '#757575', marginBottom: 8, textAlign: 'center' },
  tabStrip: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E8EAF6',
    overflow: 'hidden',
    marginBottom: 14,
  },
  tabCelula: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
    minWidth: 0,
  },
  tabCelulaAtiva: { borderBottomColor: '#3949AB', backgroundColor: '#F5F7FF' },
  tabLabel: { fontSize: 11, fontWeight: '600', color: '#757575', marginTop: 2 },
  tabLabelAtiva: { color: '#1A237E' },
  tabSub: { fontSize: 9, color: '#9E9E9E', marginTop: 1 },
  etapaPainel: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EEEEEE',
    marginBottom: 14,
    minHeight: 120,
  },
  etapaTitulo: { fontSize: 17, fontWeight: 'bold', color: '#1A237E', marginBottom: 6 },
  etapaAjuda: { fontSize: 13, color: '#757575', marginBottom: 12, lineHeight: 19 },
  input: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#212121',
  },
  textAreaGrande: { minHeight: 140 },
  btnOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#3949AB',
    marginTop: 14,
    backgroundColor: '#FAFBFF',
  },
  btnOutlineTxt: { color: '#3949AB', fontWeight: 'bold', fontSize: 15, marginRight: 6 },
  opLinha: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  opBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    marginTop: 6,
  },
  opBadgeTxt: { fontWeight: 'bold', fontSize: 16 },
  inputOpcao: { flex: 1, textAlignVertical: 'top', minHeight: 64 },
  btnGhost: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingVertical: 10,
    marginTop: 4,
  },
  btnGhostTxt: { color: '#3949AB', fontSize: 15, fontWeight: '600', marginLeft: 2 },
  enunciadoResumoCaixa: {
    backgroundColor: '#F5F7FF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#3949AB',
  },
  enunciadoResumoTit: { fontSize: 11, fontWeight: 'bold', color: '#7986CB', textTransform: 'uppercase', marginBottom: 4 },
  enunciadoResumoTxt: { fontSize: 14, color: '#424242', lineHeight: 20 },
  gabaritoLista: {},
  gabaritoOpcao: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    backgroundColor: '#FAFAFA',
    marginBottom: 10,
  },
  gabaritoOpcaoMarcada: { borderColor: '#3949AB', borderWidth: 2, backgroundColor: '#E8EAF6' },
  gabaritoCirculo: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EEE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  gabaritoCirculoMarcado: { backgroundColor: '#3949AB' },
  gabaritoCirculoTxt: { fontWeight: 'bold', color: '#424242', fontSize: 16 },
  gabaritoCirculoTxtMarcado: { color: '#FFF' },
  gabaritoTxtWrap: { flex: 1 },
  gabaritoLinhaTit: { fontSize: 14, color: '#424242', lineHeight: 20 },
  destaqueTxt: { fontWeight: '600', color: '#1A237E' },
  tagCorreta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: '#C8E6C9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagCorretaTxt: { color: '#1B5E20', fontSize: 11, fontWeight: 'bold', marginLeft: 4 },
  primaryBtn: {
    backgroundColor: '#1A237E',
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnDisabled: { opacity: 0.65 },
  primaryBtnTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  muted: { color: '#888' },

  imgBlocoTituloLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 4,
  },
  imgBlocoTitulo: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#1A237E',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginLeft: 6,
  },
  imgBlocoAjuda: { fontSize: 12, color: '#757575', marginBottom: 10, lineHeight: 17 },
  imgBtnSelecionar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3949AB',
    borderStyle: 'dashed',
    backgroundColor: '#F5F7FF',
    marginBottom: 12,
  },
  imgBtnSelecionarTxt: { color: '#3949AB', fontWeight: '600', fontSize: 14, marginLeft: 8 },
  imgPreviewWrap: {
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    padding: 8,
    marginBottom: 12,
  },
  imgPreview: {
    width: '100%',
    borderRadius: 8,
    backgroundColor: '#FFF',
  },
  imgPreviewActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  imgBtnTrocar: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 12 },
  imgBtnTrocarTxt: { color: '#1A237E', fontWeight: '600', fontSize: 13, marginLeft: 4 },
  imgBtnRemover: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 12 },
  imgBtnRemoverTxt: { color: '#c62828', fontWeight: '600', fontSize: 13, marginLeft: 4 },
  alturaLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#424242',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  alturaRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  alturaChip: {
    flex: 1,
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    paddingVertical: 10,
    paddingHorizontal: 6,
    marginHorizontal: 4,
    alignItems: 'center',
  },
  alturaChipSel: { borderColor: '#3949AB', borderWidth: 2, backgroundColor: '#E8EAF6' },
  alturaChipTit: { fontSize: 13, fontWeight: '700', color: '#616161' },
  alturaChipTitSel: { color: '#1A237E' },
  alturaChipSub: { fontSize: 10, color: '#9E9E9E', marginTop: 2 },
  alturaChipDis: { color: '#BDBDBD' },
});
