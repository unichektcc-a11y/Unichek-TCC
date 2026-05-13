import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Modal,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getApiUrl } from '../../config/api';

// ---------------------------------------------------------------------------
// Guia amarelo da câmera (OMR) — ajuste manual aqui em CorrigirProvaProfessor.js
//
// 1) omrGuideAspectRatio → W_MM / H_MM: controla o **formato** (mais largo ou mais alto).
// 2) OMR_CAMERA_MAX_H / OMR_CAMERA_MAX_W: teto em % do preview (ph, pw).
// 3) OMR_CAMERA_GUIDE_SCALE: encolhe **altura e largura** juntos depois do cálculo (1 = sem encolher).
//    Para baixar só “um pouquinho” a altura mantendo o desenho, use ~0.95…0.99.
// ---------------------------------------------------------------------------
const OMR_CAMERA_MAX_W = 0.985;
const OMR_CAMERA_MAX_H = 0.94;
/** 1 = tamanho máximo; menor = moldura menor (altura e largura na mesma proporção). */
const OMR_CAMERA_GUIDE_SCALE = 0.95;

/**
 * Largura/altura da caixa tracejada OMR na capa (área dos fiduciais), em função do nº de questões.
 * W_MM calibrado mais estreito que a folha “cheia” para bater com o enquadramento real na câmera.
 */
function omrGuideAspectRatio(numQuestoes) {
  const q = Math.max(1, Math.min(Number(numQuestoes) || 10, 120));
  const rows = Math.ceil(q / 2);
  const W_MM = 118;
  const H_MM = 17 + 14 + rows * 8.35;
  return W_MM / H_MM;
}

/** Maior retângulo de proporção fixa dentro do preview; prioriza altura útil, depois limita largura. */
function computeOmrGuideFrame(pw, ph, numQuestoes) {
  if (pw < 80 || ph < 80) return null;
  const aspect = omrGuideAspectRatio(numQuestoes);
  const maxW = pw * OMR_CAMERA_MAX_W;
  const maxH = ph * OMR_CAMERA_MAX_H;
  let frameH = maxH;
  let frameW = frameH * aspect;
  if (frameW > maxW) {
    frameW = maxW;
    frameH = frameW / aspect;
  }
  frameW *= OMR_CAMERA_GUIDE_SCALE;
  frameH *= OMR_CAMERA_GUIDE_SCALE;
  const left = (pw - frameW) / 2;
  const top = (ph - frameH) / 2;
  return { frameW, frameH, left, top };
}

const LETRAS_ALT = ['A', 'B', 'C', 'D', 'E'];

/**
 * Monta vetor de leituras alinhado ao gabarito oficial (por índice da questão).
 * @param {unknown[]} questoes
 * @param {number} expectedLen
 * @returns {{ leituras: string[], certezas: boolean[] }}
 */
function leiturasFromOmrQuestoes(questoes, expectedLen) {
  if (!Number.isFinite(expectedLen) || expectedLen < 1) {
    return { leituras: [], certezas: [] };
  }
  const leituras = Array.from({ length: expectedLen }, () => '?');
  const certezas = Array.from({ length: expectedLen }, () => true);
  if (!Array.isArray(questoes)) return { leituras, certezas };
  questoes.forEach((q) => {
    const i = Number(q?.ordem) - 1;
    if (i < 0 || i >= expectedLen) return;
    const raw = String(q?.leitura ?? '?').trim().toUpperCase();
    const ch = raw.charAt(0);
    leituras[i] = 'ABCDE'.includes(ch) ? ch : '?';
    certezas[i] = q?.certeza !== false && !q?.alerta_multi_marca;
  });
  return { leituras, certezas };
}

/**
 * Bolhas A–E com a alternativa correta preenchida (como na capa impressa).
 * @param {{ alternativas: string[], compact?: boolean, certezas?: boolean[] }} p
 */
function MiniGabaritoCorretoPreview({ alternativas, compact, certezas }) {
  if (!alternativas?.length) return null;
  const half = Math.ceil(alternativas.length / 2);
  const bubble = compact ? styles.gabPrevBubbleC : styles.gabPrevBubble;
  const qtxt = compact ? styles.gabPrevQC : styles.gabPrevQ;
  const row = compact ? styles.gabPrevRowC : styles.gabPrevRow;

  const col = (start, end) =>
    alternativas.slice(start, end).map((gab, i) => {
      const ordem = start + i + 1;
      const idx = ordem - 1;
      const g = String(gab || '?').toUpperCase().charAt(0);
      const uncertain = Array.isArray(certezas) && certezas[idx] === false;
      const markNormal = compact ? styles.gabPrevBubbleMarkedC : styles.gabPrevBubbleMarked;
      const markUncert = compact ? styles.gabPrevBubbleMarkedCUncert : styles.gabPrevBubbleMarkedUncert;
      return (
        <View key={ordem} style={row}>
          <Text style={qtxt}>{ordem}</Text>
          {LETRAS_ALT.map((L) => (
            <View
              key={L}
              style={[bubble, g === L && (uncertain ? markUncert : markNormal)]}
            />
          ))}
        </View>
      );
    });

  return (
    <View style={[styles.gabPrevInner, compact && styles.gabPrevInnerC]}>
      <View style={[styles.gabPrevCols, compact && styles.gabPrevColsCompact]}>
        <View style={[styles.gabPrevCol, compact ? styles.gabPrevColFixed : styles.gabPrevColGrow]}>
          {col(0, half)}
        </View>
        <View style={[styles.gabPrevCol, compact ? styles.gabPrevColFixed : styles.gabPrevColGrow]}>
          {col(half, alternativas.length)}
        </View>
      </View>
    </View>
  );
}

/** @param {{ frameW: number, frameH: number, left: number, top: number }} p */
function OmrCameraGuideOverlay({ frameW, frameH, left, top }) {
  const dim = 'rgba(0,0,0,0.52)';
  const L = 28;
  const t = 4;
  const yellow = '#FFEB3B';
  const fid = 12;
  return (
    <>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top, backgroundColor: dim }} />
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: top + frameH,
          bottom: 0,
          backgroundColor: dim,
        }}
      />
      <View style={{ position: 'absolute', left: 0, top, width: left, height: frameH, backgroundColor: dim }} />
      <View
        style={{
          position: 'absolute',
          left: left + frameW,
          top,
          right: 0,
          height: frameH,
          backgroundColor: dim,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left,
          top,
          width: frameW,
          height: frameH,
          borderWidth: 2,
          borderColor: 'rgba(255, 235, 120, 0.92)',
        }}
      />
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left, top, width: frameW, height: frameH }}
      >
        <View style={{ position: 'absolute', top: 0, left: 0, width: L, height: t, backgroundColor: yellow }} />
        <View style={{ position: 'absolute', top: 0, left: 0, width: t, height: L, backgroundColor: yellow }} />
        <View style={{ position: 'absolute', top: 0, right: 0, width: L, height: t, backgroundColor: yellow }} />
        <View style={{ position: 'absolute', top: 0, right: 0, width: t, height: L, backgroundColor: yellow }} />
        <View style={{ position: 'absolute', bottom: 0, left: 0, width: L, height: t, backgroundColor: yellow }} />
        <View style={{ position: 'absolute', bottom: 0, left: 0, width: t, height: L, backgroundColor: yellow }} />
        <View style={{ position: 'absolute', bottom: 0, right: 0, width: L, height: t, backgroundColor: yellow }} />
        <View style={{ position: 'absolute', bottom: 0, right: 0, width: t, height: L, backgroundColor: yellow }} />
        <View
          style={{
            position: 'absolute',
            top: 6,
            left: 6,
            width: fid,
            height: fid,
            backgroundColor: '#0f172a',
            borderWidth: 1.5,
            borderColor: '#fff',
          }}
        />
        <View
          style={{
            position: 'absolute',
            top: 6,
            right: 6,
            width: fid,
            height: fid,
            backgroundColor: '#0f172a',
            borderWidth: 1.5,
            borderColor: '#fff',
          }}
        />
        <View
          style={{
            position: 'absolute',
            bottom: 6,
            left: 6,
            width: fid,
            height: fid,
            backgroundColor: '#0f172a',
            borderWidth: 1.5,
            borderColor: '#fff',
          }}
        />
        <View
          style={{
            position: 'absolute',
            bottom: 6,
            right: 6,
            width: fid,
            height: fid,
            backgroundColor: '#0f172a',
            borderWidth: 1.5,
            borderColor: '#fff',
          }}
        />
      </View>
    </>
  );
}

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
  /** Base64 cru (sem prefixo) — envio JSON para a API, mais estável que multipart no Android/iOS. */
  const [fotoBase64, setFotoBase64] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [ultimoResultado, setUltimoResultado] = useState(null);
  const cameraRef = useRef(null);
  const previewOmrBusyRef = useRef(false);
  const [camModal, setCamModal] = useState(false);
  const [camReady, setCamReady] = useState(false);
  const [fotoCapturando, setFotoCapturando] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [camPreviewLayout, setCamPreviewLayout] = useState({ w: 0, h: 0 });
  const [gabaritoOficial, setGabaritoOficial] = useState([]);
  const [gabaritoOficialLoad, setGabaritoOficialLoad] = useState(false);
  /** Resposta do último POST /omr-teste a partir da câmera (prévia automática a cada 1 s no modal). */
  const [liveOmrResult, setLiveOmrResult] = useState(null);
  /** Erro da última tentativa de prévia (não dispara alerta a cada segundo). */
  const [liveOmrPollErro, setLiveOmrPollErro] = useState(null);
  /** Indica envio da prévia em curso (não bloqueia o obturador). */
  const [liveOmrEnviando, setLiveOmrEnviando] = useState(false);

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

  useEffect(() => {
    if (!camModal) setCamPreviewLayout({ w: 0, h: 0 });
  }, [camModal]);

  useEffect(() => {
    setLiveOmrResult(null);
    setLiveOmrPollErro(null);
  }, [provaSel?.id]);

  useEffect(() => {
    if (!pidOk || !provaSel?.id) {
      setGabaritoOficial([]);
      return;
    }
    let cancelled = false;
    (async () => {
      setGabaritoOficialLoad(true);
      try {
        const baseUrl = await getApiUrl();
        const idProva = numId(provaSel.id);
        const res = await fetch(`${baseUrl}/professor/${pid}/provas/${idProva}`);
        const data = await res.json();
        if (cancelled) return;
        if (data.success && Array.isArray(data.questoes)) {
          setGabaritoOficial(
            data.questoes.map((q) => String(q?.alternativa_correta || '?').trim().toUpperCase().charAt(0)),
          );
        } else {
          setGabaritoOficial([]);
        }
      } catch {
        if (!cancelled) setGabaritoOficial([]);
      } finally {
        if (!cancelled) setGabaritoOficialLoad(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pid, pidOk, provaSel?.id]);

  const leituraNaFoto = useMemo(() => {
    const len = gabaritoOficial.length;
    if (!len) return { leituras: [], certezas: [] };
    return leiturasFromOmrQuestoes(ultimoResultado?.questoes, len);
  }, [gabaritoOficial, ultimoResultado]);

  const leituraPreviaCamera = useMemo(() => {
    const len = gabaritoOficial.length;
    if (!len) return { leituras: [], certezas: [] };
    return leiturasFromOmrQuestoes(liveOmrResult?.questoes, len);
  }, [gabaritoOficial, liveOmrResult]);

  const postOmrTesteJson = useCallback(
    async (base64SemPrefixo, mime) => {
      const idProva = numId(provaSel?.id);
      if (!pidOk || !Number.isFinite(idProva)) {
        throw new Error('Escolha uma prova na tela principal.');
      }
      const baseUrl = await getApiUrl();
      const url = `${baseUrl}/professor/${pid}/provas/${idProva}/omr-teste`;
      const mimeFix = mime && String(mime).startsWith('image/') ? mime : 'image/jpeg';
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ imagem: `data:${mimeFix};base64,${base64SemPrefixo}` }),
      });
      const raw = await res.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        throw new Error(`Resposta não JSON (HTTP ${res.status}).`);
      }
      if (!data.success) {
        throw new Error(data.message || `Erro HTTP ${res.status}`);
      }
      return data;
    },
    [pid, pidOk, provaSel?.id],
  );

  const pedirCamera = async () => {
    const perm = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
    if (!perm?.granted) {
      Alert.alert('Permissão', 'É preciso permitir o uso da câmera para fotografar o cartão.');
      return;
    }
    setCamReady(false);
    setLiveOmrResult(null);
    setLiveOmrPollErro(null);
    setCamModal(true);
  };

  const rodarPreviewOmrCamera = useCallback(async () => {
    if (!cameraRef.current || !camReady) return;
    if (!provaSel || !pidOk) return;
    if (previewOmrBusyRef.current) return;
    previewOmrBusyRef.current = true;
    setLiveOmrEnviando(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.52,
        shutterSound: false,
      });
      const b64 = photo?.base64;
      if (!b64) return;
      const data = await postOmrTesteJson(b64, photo?.mimeType || 'image/jpeg');
      setLiveOmrResult(data);
      setLiveOmrPollErro(null);
    } catch (e) {
      setLiveOmrPollErro(e?.message || 'Falha na prévia OMR');
    } finally {
      previewOmrBusyRef.current = false;
      setLiveOmrEnviando(false);
    }
  }, [camReady, provaSel, pidOk, postOmrTesteJson]);

  const OMR_PREVIA_INTERVALO_MS = 1000;

  useEffect(() => {
    if (!camModal || !camReady || !provaSel || !pidOk) return undefined;
    const id = setInterval(() => {
      void rodarPreviewOmrCamera();
    }, OMR_PREVIA_INTERVALO_MS);
    void rodarPreviewOmrCamera();
    return () => clearInterval(id);
  }, [camModal, camReady, provaSel?.id, pidOk, rodarPreviewOmrCamera]);

  useEffect(() => {
    if (!camModal) previewOmrBusyRef.current = false;
  }, [camModal]);

  const tirarFotoComGuiaOmr = async () => {
    if (!cameraRef.current || !camReady) return;
    setFotoCapturando(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ base64: true, quality: 0.92 });
      if (photo?.uri) {
        setFotoUri(photo.uri);
        setFotoMime(photo.mimeType || 'image/jpeg');
        setFotoBase64(photo.base64 || null);
        setUltimoResultado(null);
        setLiveOmrResult(null);
        setLiveOmrPollErro(null);
        setCamModal(false);
      }
    } catch (e) {
      Alert.alert('Câmera', e?.message || 'Não foi possível capturar a foto.');
    } finally {
      setFotoCapturando(false);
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
      quality: 0.92,
      base64: true,
    });
    if (!r.canceled && r.assets?.[0]?.uri) {
      const a = r.assets[0];
      setFotoUri(a.uri);
      setFotoMime(a.mimeType || 'image/jpeg');
      setFotoBase64(a.base64 || null);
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
      let data;
      if (fotoBase64) {
        data = await postOmrTesteJson(fotoBase64, fotoMime);
      } else {
        const baseUrl = await getApiUrl();
        const url = `${baseUrl}/professor/${pid}/provas/${idProva}/omr-teste`;
        const form = new FormData();
        const nomeArq = fotoUri.split('/').pop() || 'cartao.jpg';
        const ext = fotoMime === 'image/png' ? 'png' : 'jpg';
        form.append('foto', {
          uri: fotoUri,
          name: nomeArq.includes('.') ? nomeArq : `cartao.${ext}`,
          type: fotoMime || 'image/jpeg',
        });
        const res = await fetch(url, { method: 'POST', body: form });
        const raw = await res.text();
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
      }
      setUltimoResultado(data);
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha ao enviar a imagem.');
    } finally {
      setEnviando(false);
    }
  };

  const numQGuia =
    provaSel && Number(provaSel.total_questoes) > 0 ? Number(provaSel.total_questoes) : 10;
  const omrCamGuide = camModal ? computeOmrGuideFrame(camPreviewLayout.w, camPreviewLayout.h, numQGuia) : null;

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
        <Text style={styles.headerTitle}>Correção por foto (laboratório)</Text>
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
              <Text style={{ fontWeight: 'bold' }}>Como fotografar:</Text> use o botão Câmera: aparece um guia na tela —
              encaixe os <Text style={{ fontWeight: 'bold' }}>quatro quadrados pretos</Text> da capa nos cantos do retângulo
              (eles ficam numa faixa clara fora das tabelas). Folha reta, luz uniforme, bolhas bem preenchidas com caneta
              escura.
            </Text>
          </View>

          <View style={styles.avisoLegal}>
            <MaterialCommunityIcons name="shield-alert-outline" size={22} color="#B71C1C" style={{ marginRight: 10 }} />
            <Text style={styles.avisoLegalTxt}>
              <Text style={{ fontWeight: 'bold' }}>Não é nota oficial.</Text> Esta tela é um laboratório de leitura
              automática. Só use nota para decisão real após conferência humana ou outro processo aprovado pela
              instituição.
            </Text>
          </View>

          <Text style={styles.section}>1. Prova</Text>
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

          {provaSel ? (
            <View style={styles.gabPrevCard}>
              <Text style={styles.gabPrevCardTit}>Gabarito</Text>
              {gabaritoOficialLoad ? (
                <ActivityIndicator style={{ marginVertical: 16 }} color={blueTheme.secondary} />
              ) : gabaritoOficial.length > 0 ? (
                <View style={styles.gabPrevStack}>
                  <View style={styles.gabPrevBlock}>
                    <Text style={styles.gabPrevHalfTit}>Oficial (cadastro)</Text>
                    <ScrollView
                      style={styles.gabPrevHalfScroll}
                      nestedScrollEnabled
                      showsVerticalScrollIndicator
                    >
                      <MiniGabaritoCorretoPreview alternativas={gabaritoOficial} compact={false} />
                    </ScrollView>
                  </View>
                  <View style={styles.gabPrevBlock}>
                    <Text style={[styles.gabPrevHalfTit, styles.gabPrevHalfTitRead]}>Leitura na foto (app)</Text>
                    {Array.isArray(ultimoResultado?.questoes) && ultimoResultado.questoes.length > 0 ? (
                      <ScrollView
                        style={styles.gabPrevHalfScroll}
                        nestedScrollEnabled
                        showsVerticalScrollIndicator
                      >
                        <MiniGabaritoCorretoPreview
                          alternativas={leituraNaFoto.leituras}
                          certezas={leituraNaFoto.certezas}
                          compact={false}
                        />
                      </ScrollView>
                    ) : (
                      <Text style={styles.gabPrevPlaceholder}>
                        Use &quot;Analisar imagem (teste)&quot; para ver aqui o que o app leu.
                      </Text>
                    )}
                  </View>
                </View>
              ) : (
                <Text style={styles.hint}>Não foi possível carregar as respostas desta prova.</Text>
              )}
            </View>
          ) : null}

          <Text style={styles.section}>2. Foto do gabarito (tabelas de bolhas visíveis)</Text>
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
              <Text style={styles.resultNota}>
                {ultimoResultado.nota_confiavel_zero_dez != null ? (
                  <>
                    Nota (0–10) só com leitura confiável:{' '}
                    <Text style={styles.resultNotaDestaque}>{ultimoResultado.nota_confiavel_zero_dez}</Text>
                    {' — '}
                    {ultimoResultado.acertos_leituras_confiaveis ?? 0}/
                    {ultimoResultado.total_leituras_confiaveis ?? 0} acertos
                  </>
                ) : (
                  <>
                    Nota confiável: <Text style={styles.resultNotaMuted}>—</Text> (nenhuma questão com leitura segura
                    nesta foto)
                  </>
                )}
              </Text>
              {ultimoResultado.nota_zero_dez != null &&
              ultimoResultado.nota_confiavel_zero_dez != null &&
              (ultimoResultado.total_leituras_confiaveis ?? 0) < (ultimoResultado.total_questoes ?? 0) ? (
                <Text style={styles.resultNotaSec}>
                  Referência (todas as {ultimoResultado.total_questoes} questões, inclui incertas):{' '}
                  {ultimoResultado.nota_zero_dez}/10 — {ultimoResultado.acertos ?? 0}/
                  {ultimoResultado.total_questoes ?? 0} acertos
                </Text>
              ) : null}
              {(ultimoResultado.questoes_sem_marca_detectada ?? 0) > 0 ? (
                <Text style={styles.resultLinhaAviso}>
                  {ultimoResultado.questoes_sem_marca_detectada} questão(ões) sem marca detectada (?).
                </Text>
              ) : null}
              {(ultimoResultado.questoes_multi_marca ?? 0) > 0 ? (
                <Text style={styles.resultLinhaAviso}>
                  {ultimoResultado.questoes_multi_marca} questão(ões) com possíveis múltiplas marcações — conferir
                  folha (tratadas como ?).
                </Text>
              ) : null}

              {ultimoResultado.omr_preview?.entrada?.imagem ? (
                <View style={styles.previewOmrWrap}>
                  <Text style={styles.questoesTit}>Imagens (servidor)</Text>
                  <Image
                    source={{ uri: ultimoResultado.omr_preview.entrada.imagem }}
                    style={styles.previewOmrImg}
                    resizeMode="contain"
                  />
                  {ultimoResultado.omr_preview.retificado?.imagem ? (
                    <Image
                      source={{ uri: ultimoResultado.omr_preview.retificado.imagem }}
                      style={[styles.previewOmrImg, { marginTop: 10 }]}
                      resizeMode="contain"
                    />
                  ) : null}
                </View>
              ) : null}

              {Array.isArray(ultimoResultado.questoes) && ultimoResultado.questoes.length > 0 ? (
                <View style={styles.questoesWrap}>
                  <Text style={styles.questoesTit}>Por questão</Text>
                  {ultimoResultado.questoes.map((q) => (
                    <View key={q.ordem} style={styles.questaoRow}>
                      <Text style={styles.questaoOrdem}>Q{q.ordem}</Text>
                      <Text style={styles.questaoDet}>
                        {q.alerta_multi_marca
                          ? 'possíveis múltiplas marcas (?)'
                          : q.leitura === '?'
                            ? 'sem marca detectada (?)'
                            : `leu ${q.leitura}`}
                        {!q.certeza ? ' (incerta)' : ''} · gabarito {q.gabarito}
                      </Text>
                      <Text
                        style={[
                          styles.questaoFlag,
                          q.leitura === '?' || !q.certeza || q.alerta_multi_marca
                            ? styles.questaoIncerto
                            : q.acertou
                              ? styles.questaoOk
                              : styles.questaoErr,
                        ]}
                      >
                        {q.leitura === '?' || !q.certeza || q.alerta_multi_marca ? '…' : q.acertou ? '✓' : '✗'}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <>
                  <Text style={styles.resultLinha}>
                    Contraste Q1: {ultimoResultado.omr?.contrast ?? '—'} (maior = mais confiável)
                  </Text>
                  {ultimoResultado.omr?.faixa_escolhida ? (
                    <Text style={styles.resultLinha}>
                      Faixa vertical (Q1): {ultimoResultado.omr.faixa_escolhida}
                    </Text>
                  ) : null}
                  <Text style={styles.resultDestaque}>
                    Gabarito Q1: {ultimoResultado.gabarito_questao_1} · Leitura: {ultimoResultado.omr?.escolhida}
                    {ultimoResultado.omr?.certeza ? '' : ' (incerta)'}
                  </Text>
                </>
              )}
            </View>
          )}
        </ScrollView>
      )}

      <Modal
        visible={camModal}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => !fotoCapturando && setCamModal(false)}
      >
        <SafeAreaView style={styles.camModalRoot} edges={['top', 'bottom', 'left', 'right']}>
          <View style={styles.camInstrWrap}>
            <Text style={styles.camInstr}>
              Alinhe os quadrados pretos da capa com os cantos do guia amarelo. A prévia OMR é enviada ao servidor
              automaticamente a cada 1 segundo e aparece no mini gabarito (prova selecionada e internet).
            </Text>
            {liveOmrPollErro ? <Text style={styles.camInstrErro}>{liveOmrPollErro}</Text> : null}
          </View>
          {gabaritoOficial.length > 0 ? (
            <View style={styles.camGabaritoCardWrap}>
              <View style={[styles.gabPrevCard, styles.camGabaritoCard]}>
                <Text style={styles.gabPrevCardTit}>Gabarito</Text>
                <View style={styles.gabPrevStack}>
                  <View style={styles.gabPrevBlock}>
                    <Text style={styles.gabPrevHalfTit}>Oficial (cadastro)</Text>
                    <ScrollView
                      style={styles.gabPrevHalfScroll}
                      nestedScrollEnabled
                      showsVerticalScrollIndicator
                    >
                      <MiniGabaritoCorretoPreview alternativas={gabaritoOficial} compact={false} />
                    </ScrollView>
                  </View>
                  <View style={styles.gabPrevBlock}>
                    <Text style={[styles.gabPrevHalfTit, styles.gabPrevHalfTitRead]}>
                      {liveOmrResult
                        ? `Prévia (câmera agora)${liveOmrEnviando ? ' · atualizando…' : ''}`
                        : 'Leitura na foto (app)'}
                    </Text>
                    {liveOmrResult && leituraPreviaCamera.leituras.length > 0 ? (
                      <ScrollView
                        style={styles.gabPrevHalfScroll}
                        nestedScrollEnabled
                        showsVerticalScrollIndicator
                      >
                        <MiniGabaritoCorretoPreview
                          alternativas={leituraPreviaCamera.leituras}
                          certezas={leituraPreviaCamera.certezas}
                          compact={false}
                        />
                      </ScrollView>
                    ) : Array.isArray(ultimoResultado?.questoes) && ultimoResultado.questoes.length > 0 ? (
                      <ScrollView
                        style={styles.gabPrevHalfScroll}
                        nestedScrollEnabled
                        showsVerticalScrollIndicator
                      >
                        <MiniGabaritoCorretoPreview
                          alternativas={leituraNaFoto.leituras}
                          certezas={leituraNaFoto.certezas}
                          compact={false}
                        />
                      </ScrollView>
                    ) : (
                      <Text style={styles.gabPrevPlaceholder}>
                        {!provaSel || !pidOk
                          ? 'Selecione uma prova na tela principal para ativar a prévia automática.'
                          : 'Aguarde: a prévia atualiza a cada 1 s com o enquadramento atual da câmera.'}
                      </Text>
                    )}
                  </View>
                </View>
              </View>
            </View>
          ) : null}
          <View
            style={styles.camPreviewWrap}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              setCamPreviewLayout({ w: width, h: height });
            }}
          >
            <CameraView
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              facing="back"
              mode="picture"
              flash="off"
              animateShutter={false}
              onCameraReady={() => setCamReady(true)}
            />
            {omrCamGuide ? <OmrCameraGuideOverlay {...omrCamGuide} /> : null}
          </View>
          <View style={styles.camBar}>
            <TouchableOpacity
              style={styles.camBarBtn}
              onPress={() => setCamModal(false)}
              disabled={fotoCapturando}
              accessibilityLabel="Fechar câmera"
            >
              <Text style={styles.camBarBtnTxt}>Cancelar</Text>
            </TouchableOpacity>
            <View style={styles.camBarCenter}>
              <TouchableOpacity
                style={[styles.camShutter, (!camReady || fotoCapturando) && styles.camShutterDisabled]}
                onPress={tirarFotoComGuiaOmr}
                disabled={!camReady || fotoCapturando}
                accessibilityLabel="Capturar foto"
              >
                {fotoCapturando ? (
                  <ActivityIndicator color="#1A237E" />
                ) : (
                  <MaterialCommunityIcons name="camera" size={32} color="#1A237E" />
                )}
              </TouchableOpacity>
            </View>
            <View style={{ width: 88 }} />
          </View>
        </SafeAreaView>
      </Modal>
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
  avisoLegal: {
    flexDirection: 'row',
    backgroundColor: '#FFEBEE',
    padding: 14,
    borderRadius: 14,
    marginBottom: 18,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: '#FFCDD2',
  },
  avisoLegalTxt: { flex: 1, color: '#B71C1C', fontSize: 13, lineHeight: 20 },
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
  resultNotaDestaque: { fontSize: 17, color: '#1B5E20' },
  resultNotaMuted: { fontWeight: 'normal', color: '#757575', fontSize: 15 },
  resultNotaSec: { fontSize: 12, color: '#757575', marginTop: 6, lineHeight: 18 },
  resultLinhaAviso: { fontSize: 13, color: '#E65100', marginTop: 6, lineHeight: 20 },
  previewOmrWrap: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#E8EAF6',
  },
  previewOmrImg: {
    width: '100%',
    height: 220,
    backgroundColor: '#ECEFF1',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD8DC',
  },
  questoesWrap: { marginTop: 14, borderTopWidth: 1, borderTopColor: '#E8EAF6', paddingTop: 12 },
  questoesTit: { fontSize: 12, fontWeight: 'bold', color: '#555', marginBottom: 8, textTransform: 'uppercase' },
  questaoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 6,
    backgroundColor: '#FAFAFA',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EEE',
  },
  questaoOrdem: { width: 36, fontWeight: 'bold', color: '#1A237E', fontSize: 14 },
  questaoDet: { flex: 1, fontSize: 13, color: '#424242' },
  questaoFlag: { fontSize: 18, fontWeight: 'bold', marginLeft: 6 },
  questaoOk: { color: '#2E7D32' },
  questaoErr: { color: '#C62828' },
  questaoIncerto: { color: '#F57C00' },
  camModalRoot: { flex: 1, backgroundColor: '#000' },
  camInstrWrap: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10 },
  camInstr: { color: '#fff', fontSize: 14, textAlign: 'center', lineHeight: 21 },
  camInstrErro: {
    color: '#FFAB91',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
  },
  camPreviewWrap: { flex: 1, backgroundColor: '#000' },
  camBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#000',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#333',
  },
  camBarBtn: { paddingVertical: 10, paddingHorizontal: 8, minWidth: 88 },
  camBarBtnTxt: { color: '#FFEB3B', fontSize: 16, fontWeight: '600' },
  camBarCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  camShutter: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFEB3B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#fff',
  },
  camShutterDisabled: { opacity: 0.4 },
  gabPrevCard: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E8EAF6',
  },
  gabPrevCardTit: { fontSize: 15, fontWeight: 'bold', color: '#1A237E', marginBottom: 10 },
  gabPrevStack: { flexDirection: 'column', gap: 16 },
  gabPrevBlock: { width: '100%' },
  gabPrevHalfTit: {
    fontSize: 11,
    fontWeight: '800',
    color: '#3949AB',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  gabPrevHalfTitRead: { color: '#E65100' },
  gabPrevHalfScroll: { maxHeight: 280 },
  gabPrevPlaceholder: { fontSize: 12, color: '#888', lineHeight: 18, fontStyle: 'italic', paddingVertical: 8 },
  gabPrevInner: { paddingBottom: 4 },
  gabPrevInnerC: { paddingVertical: 2 },
  gabPrevCols: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  gabPrevColsCompact: { gap: 8 },
  gabPrevCol: { minWidth: 0 },
  gabPrevColGrow: { flex: 1 },
  gabPrevColFixed: { width: 112 },
  gabPrevRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
  },
  gabPrevRowC: { marginBottom: 2, minHeight: 18 },
  gabPrevQ: { width: 26, fontSize: 12, fontWeight: '800', color: '#1A237E' },
  gabPrevQC: { width: 18, fontSize: 10, fontWeight: '800', color: '#ECEFF1' },
  gabPrevBubble: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#1e293b',
    marginHorizontal: 2,
    backgroundColor: '#fff',
  },
  gabPrevBubbleMarked: {
    backgroundColor: '#1e293b',
    borderColor: '#0f172a',
  },
  gabPrevBubbleMarkedUncert: {
    backgroundColor: '#EF6C00',
    borderColor: '#E65100',
  },
  gabPrevBubbleC: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#90A4AE',
    marginHorizontal: 1,
    backgroundColor: '#fff',
  },
  gabPrevBubbleMarkedC: {
    backgroundColor: '#1e293b',
    borderColor: '#ECEFF1',
  },
  gabPrevBubbleMarkedCUncert: {
    backgroundColor: '#EF6C00',
    borderColor: '#FFF3E0',
  },
  camGabaritoCardWrap: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 4,
    flexShrink: 0,
    backgroundColor: '#000',
  },
  camGabaritoCard: {
    marginBottom: 0,
    marginTop: 0,
  },
});
