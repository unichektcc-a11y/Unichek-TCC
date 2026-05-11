import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  StatusBar,
  Image,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { getApiUrl } from '../../config/api';

function numId(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

export default function CorrigirProvaProfessor({ user, onBack }) {
  const blueTheme = {
    primary: '#1A237E',
    secondary: '#3949AB',
    pale: '#E8EAF6',
  };

  const [loading, setLoading] = useState(true);
  const [provas, setProvas] = useState([]);
  const [provaSel, setProvaSel] = useState(null);
  const [fotoUri, setFotoUri] = useState(null);
  const [fotoMime, setFotoMime] = useState('image/jpeg');
  const [enviando, setEnviando] = useState(false);
  const [ultimoResultado, setUltimoResultado] = useState(null);

  const pid = numId(user?.id);
  const pidOk = Number.isFinite(pid);

  const carregar = useCallback(async () => {
    if (!pidOk) return;
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/${pid}/provas`);
      const data = await res.json();
      setProvas(data.success ? data.lista || [] : []);
      if (!data.success && data.message) Alert.alert('Aviso', data.message);
    } catch {
      Alert.alert('Erro', 'Não foi possível carregar as provas.');
      setProvas([]);
    } finally {
      setLoading(false);
    }
  }, [pid, pidOk]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const pedirCamera = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permissão', 'É preciso permitir o uso da câmera para fotografar o cartão.');
      return;
    }
    const r = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (!r.canceled && r.assets?.[0]?.uri) {
      const a = r.assets[0];
      setFotoUri(a.uri);
      setFotoMime(a.mimeType || 'image/jpeg');
      setUltimoResultado(null);
    }
  };

  const pedirGaleria = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permissão', 'É preciso permitir o acesso à galeria.');
      return;
    }
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (!r.canceled && r.assets?.[0]?.uri) {
      const a = r.assets[0];
      setFotoUri(a.uri);
      setFotoMime(a.mimeType || 'image/jpeg');
      setUltimoResultado(null);
    }
  };

  const enviarTesteOmr = async () => {
    if (!provaSel || !fotoUri || !pidOk) {
      Alert.alert('Atenção', 'Escolha uma prova e uma foto antes de analisar.');
      return;
    }
    const idProva = numId(provaSel.id);
    if (!Number.isFinite(idProva)) return;

    setEnviando(true);
    setUltimoResultado(null);
    try {
      const baseUrl = await getApiUrl();
      const form = new FormData();
      const nomeArq = fotoUri.split('/').pop() || 'cartao.jpg';
      const ext = fotoMime === 'image/png' ? 'png' : 'jpg';
      form.append('foto', {
        uri: fotoUri,
        name: nomeArq.includes('.') ? nomeArq : `cartao.${ext}`,
        type: fotoMime || 'image/jpeg',
      });

      const res = await fetch(`${baseUrl}/professor/${pid}/provas/${idProva}/omr-teste`, {
        method: 'POST',
        body: form,
      });
      const raw = await res.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        Alert.alert('Servidor', `Resposta não JSON (HTTP ${res.status}).`);
        return;
      }
      if (!data.success) {
        Alert.alert('Análise', data.message || `Erro HTTP ${res.status}`);
        return;
      }
      setUltimoResultado(data);
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha ao enviar a imagem.');
    } finally {
      setEnviando(false);
    }
  };

  if (!pidOk) {
    return (
      <View style={styles.centered}>
        <Text style={styles.muted}>Sessão inválida.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={blueTheme.primary} />
      <View style={[styles.header, { backgroundColor: blueTheme.primary }]}>
        <TouchableOpacity onPress={onBack} style={styles.headerBtn} accessibilityLabel="Voltar">
          <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Corrigir prova (teste OMR)</Text>
        <View style={{ width: 44 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={blueTheme.secondary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.aviso}>
            <MaterialCommunityIcons name="flask-outline" size={22} color="#5D4037" style={{ marginRight: 10 }} />
            <Text style={styles.avisoTxt}>
              <Text style={{ fontWeight: 'bold' }}>Laboratório:</Text> a API olha a faixa central da foto, divide em 5
              colunas (A–E) e escolhe a mais escura (tinta). Por ora só comparamos com a{' '}
              <Text style={{ fontWeight: 'bold' }}>questão 1</Text> da prova selecionada. Use folha branca, boa luz e
              preencha <Text style={{ fontWeight: 'bold' }}>uma</Text> bolha com caneta preta na linha do meio da foto.
            </Text>
          </View>

          <Text style={styles.section}>1. Prova (gabarito Q1)</Text>
          {provas.length === 0 ? (
            <Text style={styles.hint}>Nenhuma prova sua. Crie uma em &quot;Elaborar prova&quot;.</Text>
          ) : (
            provas.slice(0, 15).map((p) => {
              const sel = provaSel?.id === p.id;
              return (
                <TouchableOpacity
                  key={p.id}
                  style={[styles.provaRow, sel && styles.provaRowSel]}
                  onPress={() => {
                    setProvaSel(p);
                    setUltimoResultado(null);
                  }}
                >
                  <MaterialCommunityIcons
                    name={sel ? 'radiobox-marked' : 'radiobox-blank'}
                    size={22}
                    color={sel ? blueTheme.secondary : '#9E9E9E'}
                  />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.provaTit}>{p.titulo}</Text>
                    <Text style={styles.provaSub}>
                      {p.nome_materia} · {p.nome_turma}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}

          <Text style={styles.section}>2. Foto do cartão (linha de bolhas no centro)</Text>
          <View style={styles.rowBtns}>
            <TouchableOpacity style={[styles.secBtn, { borderColor: blueTheme.secondary }]} onPress={pedirCamera}>
              <MaterialCommunityIcons name="camera" size={22} color={blueTheme.secondary} />
              <Text style={[styles.secBtnTxt, { color: blueTheme.secondary }]}>Câmera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.secBtn, { borderColor: blueTheme.secondary }]} onPress={pedirGaleria}>
              <MaterialCommunityIcons name="image-multiple" size={22} color={blueTheme.secondary} />
              <Text style={[styles.secBtnTxt, { color: blueTheme.secondary }]}>Galeria</Text>
            </TouchableOpacity>
          </View>
          {fotoUri ? (
            <Image source={{ uri: fotoUri }} style={styles.preview} resizeMode="contain" />
          ) : (
            <Text style={styles.hint}>Nenhuma imagem selecionada.</Text>
          )}

          <TouchableOpacity
            style={[styles.btnPrincipal, (!provaSel || !fotoUri || enviando) && styles.btnDisabled]}
            onPress={enviarTesteOmr}
            disabled={!provaSel || !fotoUri || enviando}
          >
            {enviando ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <>
                <MaterialCommunityIcons name="chart-bubble" size={22} color="#FFF" style={{ marginRight: 8 }} />
                <Text style={styles.btnPrincipalTxt}>Analisar imagem (teste)</Text>
              </>
            )}
          </TouchableOpacity>

          {ultimoResultado && (
            <View style={styles.resultCard}>
              <Text style={styles.resultTit}>Resultado do teste</Text>
              <Text style={styles.resultLinha}>{ultimoResultado.mensagem}</Text>
              <Text style={styles.resultLinha}>
                Contraste entre colunas: {ultimoResultado.omr?.contrast ?? '—'} (maior = mais confiável)
              </Text>
              <Text style={styles.resultLinha}>
                Médias de cinza A–E:{' '}
                {(ultimoResultado.omr?.leituras || [])
                  .map((x) => `${x.letra}:${x.media}`)
                  .join('  ')}
              </Text>
              <Text style={styles.resultDestaque}>
                Gabarito Q1: {ultimoResultado.gabarito_questao_1} · Leitura: {ultimoResultado.omr?.escolhida}
                {ultimoResultado.omr?.certeza ? '' : ' (incerta)'}
              </Text>
              <Text style={styles.resultNota}>
                Nota demo (só Q1): {ultimoResultado.nota_demo_uma_questao}/10 —{' '}
                {ultimoResultado.acertou_questao_1 ? 'acertou' : 'não acertou ou leitura incerta'}
              </Text>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9F9F9' },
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
  headerTitle: { color: '#FFF', fontSize: 16, fontWeight: 'bold', flex: 1, textAlign: 'center' },
  scroll: { padding: 18, paddingBottom: 40 },
  aviso: {
    flexDirection: 'row',
    backgroundColor: '#FFF3E0',
    padding: 14,
    borderRadius: 14,
    marginBottom: 18,
    alignItems: 'flex-start',
  },
  avisoTxt: { flex: 1, color: '#5D4037', fontSize: 13, lineHeight: 20 },
  section: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#555',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
    marginTop: 8,
  },
  hint: { color: '#888', fontSize: 13, marginBottom: 12, fontStyle: 'italic' },
  provaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  provaRowSel: { borderColor: '#3949AB', backgroundColor: '#E8EAF6' },
  provaTit: { fontSize: 15, fontWeight: 'bold', color: '#1A237E' },
  provaSub: { fontSize: 12, color: '#666', marginTop: 4 },
  rowBtns: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  secBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginHorizontal: 4,
    borderRadius: 12,
    borderWidth: 2,
    backgroundColor: '#FFF',
  },
  secBtnTxt: { marginLeft: 8, fontWeight: 'bold' },
  preview: { width: '100%', height: 220, backgroundColor: '#EEE', borderRadius: 12, marginBottom: 14 },
  btnPrincipal: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1A237E',
    paddingVertical: 15,
    borderRadius: 14,
    marginTop: 8,
  },
  btnDisabled: { opacity: 0.45 },
  btnPrincipalTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  resultCard: {
    marginTop: 20,
    backgroundColor: '#FFF',
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E8EAF6',
  },
  resultTit: { fontSize: 16, fontWeight: 'bold', color: '#1A237E', marginBottom: 10 },
  resultLinha: { fontSize: 13, color: '#424242', marginBottom: 8, lineHeight: 20 },
  resultDestaque: { fontSize: 14, fontWeight: 'bold', color: '#3949AB', marginTop: 6 },
  resultNota: { fontSize: 15, fontWeight: 'bold', color: '#2E7D32', marginTop: 10 },
});
