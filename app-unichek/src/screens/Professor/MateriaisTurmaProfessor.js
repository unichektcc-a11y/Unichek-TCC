import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  StatusBar,
  TextInput,
  Linking,
  Platform,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { getApiUrl } from '../../config/api';
import MaterialPreviewModal, { MaterialLocalPreview } from '../../components/MaterialPreviewModal';
import { textoPublicadoPor } from '../../utils/rotuloAutor';

function numId(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

const MIME_PICK = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'image/png',
  'image/jpeg',
];

export default function MateriaisTurmaProfessor({ user, onBack }) {
  const blueTheme = {
    primary: '#1A237E',
    secondary: '#3949AB',
    pale: '#E8EAF6',
  };

  const pid = numId(user?.id);
  const pidOk = Number.isFinite(pid);

  const [loading, setLoading] = useState(true);
  const [turmas, setTurmas] = useState([]);
  const [materias, setMaterias] = useState([]);
  const [turmaId, setTurmaId] = useState('');
  const [materiaId, setMateriaId] = useState('');
  const [lista, setLista] = useState([]);
  const [carregandoLista, setCarregandoLista] = useState(false);
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [arquivoPendente, setArquivoPendente] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [preview, setPreview] = useState(null);

  const turmaNum = numId(turmaId);
  const materiasTurma = useMemo(() => {
    if (!Number.isFinite(turmaNum)) return [];
    return materias.filter((m) => (m.turmas_ids || []).map(Number).includes(turmaNum));
  }, [materias, turmaNum]);

  const carregarBase = useCallback(async () => {
    if (!pidOk) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const [resMat, resTur] = await Promise.all([
        fetch(`${baseUrl}/admin/materias`),
        fetch(`${baseUrl}/professor/${pid}/turmas`),
      ]);
      const jMat = await resMat.json();
      const jTur = await resTur.json();
      const minhasMat = jMat.success
        ? jMat.lista.filter((m) => (m.professores_ids || []).some((fid) => Number(fid) === Number(pid)))
        : [];
      setMaterias(minhasMat);
      setTurmas(jTur.success ? jTur.lista : []);
      if (!jMat.success && jMat.message) Alert.alert('Aviso', jMat.message);
      if (!jTur.success && jTur.message) Alert.alert('Aviso', jTur.message);
    } catch {
      Alert.alert('Erro', 'Não foi possível carregar turmas e matérias.');
    } finally {
      setLoading(false);
    }
  }, [pid, pidOk]);

  const carregarMateriais = useCallback(async () => {
    if (!pidOk || !Number.isFinite(turmaNum)) {
      setLista([]);
      return;
    }
    setCarregandoLista(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/${pid}/turmas/${turmaNum}/materiais`);
      const data = await res.json();
      if (data.success) setLista(data.lista || []);
      else {
        setLista([]);
        if (data.message) Alert.alert('Materiais', data.message);
      }
    } catch {
      setLista([]);
      Alert.alert('Erro', 'Não foi possível listar os materiais.');
    } finally {
      setCarregandoLista(false);
    }
  }, [pid, pidOk, turmaNum]);

  useEffect(() => {
    carregarBase();
  }, [carregarBase]);

  useEffect(() => {
    setMateriaId('');
    carregarMateriais();
  }, [turmaId, carregarMateriais]);

  const escolherArquivo = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({
        type: MIME_PICK,
        copyToCacheDirectory: true,
      });
      if (r.canceled || !r.assets?.[0]) return;
      const a = r.assets[0];
      const size = a.size != null ? Number(a.size) : null;
      if (size != null && Number.isFinite(size) && size > 15 * 1024 * 1024) {
        Alert.alert('Arquivo grande', 'Escolha um arquivo de até 15 MB.');
        return;
      }
      const b64 = await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 });
      if (!b64 || b64.length < 20) {
        Alert.alert('Erro', 'Não foi possível ler o arquivo.');
        return;
      }
      setArquivoPendente({
        nome: a.name || 'documento',
        mime: a.mimeType || 'application/octet-stream',
        base64: b64,
      });
    } catch (e) {
      Alert.alert('Arquivo', e?.message || 'Falha ao selecionar o arquivo.');
    }
  };

  const publicar = async () => {
    const t = titulo.trim();
    if (!Number.isFinite(turmaNum)) {
      Alert.alert('Turma', 'Selecione a turma.');
      return;
    }
    if (!t) {
      Alert.alert('Título', 'Informe um título para o material.');
      return;
    }
    if (!arquivoPendente?.base64) {
      Alert.alert('Arquivo', 'Selecione um PDF ou documento Office.');
      return;
    }
    setEnviando(true);
    try {
      const baseUrl = await getApiUrl();
      const mid = materiaId ? numId(materiaId) : null;
      const body = {
        titulo: t,
        descricao: descricao.trim() || undefined,
        nome_arquivo: arquivoPendente.nome,
        mime_type: arquivoPendente.mime,
        arquivo_base64: arquivoPendente.base64,
      };
      if (Number.isFinite(mid)) body.id_materia = mid;
      const res = await fetch(`${baseUrl}/professor/${pid}/turmas/${turmaNum}/materiais`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const raw = await res.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        Alert.alert('Resposta', `Servidor não retornou JSON (HTTP ${res.status}).`);
        return;
      }
      if (data.success && res.ok) {
        Alert.alert('Publicado', data.message || 'Material disponível para a turma.');
        setTitulo('');
        setDescricao('');
        setArquivoPendente(null);
        await carregarMateriais();
      } else {
        Alert.alert('Não enviado', data.message || `HTTP ${res.status}`);
      }
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha na conexão.');
    } finally {
      setEnviando(false);
    }
  };

  const excluir = (item) => {
    if (Number(item.id_professor) !== Number(pid)) {
      Alert.alert('Permissão', 'Só quem publicou pode remover este material.');
      return;
    }
    Alert.alert('Remover', `Excluir “${item.titulo}”?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            const baseUrl = await getApiUrl();
            const res = await fetch(`${baseUrl}/professor/${pid}/materiais/${item.id}`, { method: 'DELETE' });
            const data = await res.json().catch(() => ({}));
            if (data.success) {
              await carregarMateriais();
            } else {
              Alert.alert('Erro', data.message || 'Não foi possível excluir.');
            }
          } catch {
            Alert.alert('Erro', 'Falha na conexão.');
          }
        },
      },
    ]);
  };

  const abrirPreviaServidor = async (item) => {
    try {
      const baseUrl = await getApiUrl();
      setPreview({
        url: `${baseUrl}/professor/${pid}/materiais/${item.id}/arquivo`,
        titulo: item.titulo,
        mimeType: item.mime_type,
        fileName: item.nome_arquivo,
      });
    } catch {
      Alert.alert('Prévia', 'Não foi possível montar o endereço do arquivo.');
    }
  };

  const abrirArquivo = async (item) => {
    try {
      const baseUrl = await getApiUrl();
      const url = `${baseUrl}/professor/${pid}/materiais/${item.id}/arquivo`;
      const ok = await Linking.canOpenURL(url);
      if (ok) await Linking.openURL(url);
      else Alert.alert('Download', 'Não foi possível abrir o link. Confira o endereço da API em api.js.');
    } catch {
      Alert.alert('Download', 'Não foi possível abrir o arquivo.');
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={blueTheme.primary} />
      <View style={[styles.header, { backgroundColor: blueTheme.primary }]}>
        <TouchableOpacity onPress={onBack} style={styles.headerBtn} accessibilityLabel="Voltar">
          <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Materiais da turma</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={blueTheme.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.lead}>
            Publique PDFs, Word, PowerPoint, Excel ou imagens para os alunos da turma verem e baixarem.
          </Text>

          <Text style={styles.label}>Turma</Text>
          <View style={styles.pickerWrap}>
            <Picker
              selectedValue={turmaId}
              onValueChange={(v) => setTurmaId(v)}
              style={styles.picker}
              itemStyle={Platform.OS === 'ios' ? { height: 140 } : undefined}
            >
              <Picker.Item label="— escolha a turma —" value="" />
              {turmas.map((t) => (
                <Picker.Item key={t.id} label={`${t.nome_turma} (${t.periodo})`} value={String(t.id)} />
              ))}
            </Picker>
          </View>

          <Text style={styles.label}>Matéria (opcional)</Text>
          <View style={styles.pickerWrap}>
            <Picker
              selectedValue={materiaId}
              onValueChange={(v) => setMateriaId(v)}
              style={styles.picker}
              enabled={Number.isFinite(turmaNum)}
            >
              <Picker.Item label="— sem etiqueta de matéria —" value="" />
              {materiasTurma.map((m) => (
                <Picker.Item key={m.id} label={m.nome_materia || `Matéria ${m.id}`} value={String(m.id)} />
              ))}
            </Picker>
          </View>

          <Text style={styles.label}>Título</Text>
          <TextInput
            style={styles.input}
            placeholder="Ex.: Lista de exercícios — unidade 3"
            placeholderTextColor="#999"
            value={titulo}
            onChangeText={setTitulo}
            maxLength={200}
          />

          <Text style={styles.label}>Descrição (opcional)</Text>
          <TextInput
            style={[styles.input, styles.inputMultiline]}
            placeholder="Observações para os alunos"
            placeholderTextColor="#999"
            value={descricao}
            onChangeText={setDescricao}
            multiline
            maxLength={500}
          />

          <TouchableOpacity style={styles.btnPick} onPress={escolherArquivo}>
            <MaterialCommunityIcons
              name="file-upload-outline"
              size={22}
              color={blueTheme.primary}
              style={{ marginRight: 10 }}
            />
            <Text style={styles.btnPickTxt}>{arquivoPendente ? arquivoPendente.nome : 'Escolher arquivo'}</Text>
          </TouchableOpacity>

          {arquivoPendente ? (
            <MaterialLocalPreview
              base64={arquivoPendente.base64}
              mime={arquivoPendente.mime}
              nome={arquivoPendente.nome}
              theme={{ primary: blueTheme.primary }}
            />
          ) : null}

          <TouchableOpacity
            style={[styles.btnPrimary, enviando && styles.btnDisabled]}
            onPress={publicar}
            disabled={enviando}
          >
            {enviando ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.btnPrimaryTxt}>Publicar material</Text>
            )}
          </TouchableOpacity>

          <Text style={styles.section}>Publicados nesta turma</Text>
          {carregandoLista ? (
            <ActivityIndicator color={blueTheme.secondary} style={{ marginVertical: 16 }} />
          ) : lista.length === 0 ? (
            <Text style={styles.empty}>Nenhum material ainda — ou selecione uma turma.</Text>
          ) : (
            lista.map((it) => {
              const meu = Number(it.id_professor) === Number(pid);
              return (
                <View key={it.id} style={styles.card}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTit}>{it.titulo}</Text>
                    {it.descricao ? <Text style={styles.cardDesc}>{it.descricao}</Text> : null}
                    <View style={styles.autorLinha}>
                      <MaterialCommunityIcons
                        name={meu ? 'account-check-outline' : 'account-tie-outline'}
                        size={15}
                        color={meu ? blueTheme.secondary : '#78909C'}
                      />
                      <Text style={[styles.autorTxt, meu && { color: blueTheme.primary }]} numberOfLines={1}>
                        {textoPublicadoPor(it.nome_professor, { voce: meu })}
                        {it.dt_publicacao ? ` · ${it.dt_publicacao}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      {it.nome_arquivo}
                      {it.nome_materia ? ` · ${it.nome_materia}` : ''}
                    </Text>
                  </View>
                  <View style={styles.cardActions}>
                    <TouchableOpacity onPress={() => abrirPreviaServidor(it)} style={styles.iconAct}>
                      <MaterialCommunityIcons name="eye-outline" size={22} color={blueTheme.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => abrirArquivo(it)} style={styles.iconAct}>
                      <MaterialCommunityIcons name="download" size={22} color={blueTheme.secondary} />
                    </TouchableOpacity>
                    {meu ? (
                      <TouchableOpacity onPress={() => excluir(it)} style={styles.iconAct}>
                        <MaterialCommunityIcons name="delete-outline" size={22} color="#C62828" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      <MaterialPreviewModal
        visible={Boolean(preview?.url)}
        onClose={() => setPreview(null)}
        fileUrl={preview?.url || ''}
        mimeType={preview?.mimeType || ''}
        fileName={preview?.fileName || ''}
        titulo={preview?.titulo || 'Prévia'}
        accent={blueTheme.primary}
        secondary={blueTheme.secondary}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9F9F9' },
  header: {
    paddingTop: 48,
    paddingBottom: 14,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  },
  headerBtn: { padding: 12 },
  headerTitle: { color: '#FFF', fontSize: 17, fontWeight: 'bold', flex: 1, textAlign: 'center' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { padding: 18, paddingBottom: 40 },
  lead: { fontSize: 14, color: '#555', lineHeight: 21, marginBottom: 16 },
  label: { fontSize: 12, fontWeight: '700', color: '#3949AB', marginBottom: 6, textTransform: 'uppercase' },
  pickerWrap: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    marginBottom: 14,
    overflow: 'hidden',
  },
  picker: { width: '100%' },
  input: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#222',
    marginBottom: 14,
  },
  inputMultiline: { minHeight: 80, textAlignVertical: 'top' },
  btnPick: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8EAF6',
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
  },
  btnPickTxt: { flex: 1, fontSize: 14, color: '#1A237E', fontWeight: '600' },
  btnPrimary: {
    backgroundColor: '#1A237E',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 22,
  },
  btnPrimaryTxt: { color: '#FFF', fontSize: 16, fontWeight: '700' },
  btnDisabled: { opacity: 0.6 },
  section: { fontSize: 15, fontWeight: 'bold', color: '#333', marginBottom: 10 },
  empty: { color: '#888', fontStyle: 'italic', marginBottom: 20 },
  card: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#EEE',
    alignItems: 'flex-start',
  },
  cardTit: { fontSize: 15, fontWeight: '700', color: '#1A237E' },
  cardDesc: { fontSize: 13, color: '#555', marginTop: 4, lineHeight: 18 },
  autorLinha: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 },
  autorTxt: { flex: 1, fontSize: 12, color: '#546E7A', fontWeight: '600' },
  cardMeta: { fontSize: 12, color: '#777', marginTop: 6 },
  cardData: { fontSize: 11, color: '#999', marginTop: 4 },
  cardActions: { flexDirection: 'column', marginLeft: 8 },
  iconAct: { padding: 8 },
});
