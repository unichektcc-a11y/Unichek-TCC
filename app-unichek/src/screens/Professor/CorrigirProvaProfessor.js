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
  TextInput,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getApiUrl } from '../../config/api';
import { lerJsonResposta } from '../../utils/fetchJson';
import { GabaritoOficialVersusLeitura, leiturasFromOmrQuestoes } from '../../components/OmrGabaritoPreview';

const LETRAS_ALT_MANUAL = ['A', 'B', 'C', 'D', 'E'];

function questoesComLeiturasManuais(questoesOmr, leiturasArr, gabaritoOficial) {
  if (!Array.isArray(questoesOmr) || !Array.isArray(leiturasArr) || !leiturasArr.length) {
    return questoesOmr;
  }
  return questoesOmr.map((q, i) => {
    const ord = Number(q.ordem) || i + 1;
    const idx = ord - 1;
    const leRaw = leiturasArr[idx];
    if (leRaw === undefined) return q;
    const leitura =
      leRaw === '?' ? '?' : String(leRaw).trim().toUpperCase().charAt(0);
    const gab = String(q.gabarito || gabaritoOficial[idx] || '')
      .trim()
      .toUpperCase()
      .charAt(0);
    const leituraValida = leitura !== '?' && LETRAS_ALT_MANUAL.includes(leitura);
    const acertou = leituraValida && leitura === gab;
    return {
      ...q,
      leitura,
      certeza: true,
      acertou,
      alerta_multi_marca: false,
      revisao_manual: true,
    };
  });
}

function calcularNotaDeQuestoes(questoes) {
  const n = questoes?.length || 0;
  if (!n) return { nota: 0, acertos: 0 };
  const acertos = questoes.filter((q) => q.acertou).length;
  return { nota: Math.round((acertos / n) * 1000) / 100, acertos };
}

function fmtNotaSlider(v) {
  return Number(v).toFixed(1).replace('.', ',');
}

function clampNota(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.min(10, Math.max(0, n)) * 10) / 10;
}

/** Controle de nota 0–10 sem dependência nativa (funciona em Expo Go / web). */
function NotaControleManual({ valor, onChange }) {
  const v = clampNota(valor);
  const menos = () => onChange(clampNota(v - 0.5));
  const mais = () => onChange(clampNota(v + 0.5));
  return (
    <View style={styles.notaControleRow}>
      <TouchableOpacity style={styles.notaControleBtn} onPress={menos} accessibilityLabel="Diminuir nota">
        <MaterialCommunityIcons name="minus" size={28} color="#1A237E" />
      </TouchableOpacity>
      <View style={styles.notaControleCentro}>
        <Text style={styles.sliderNotaValor}>{fmtNotaSlider(v)}</Text>
        <Text style={styles.notaControleSub}>/ 10</Text>
      </View>
      <TouchableOpacity style={styles.notaControleBtn} onPress={mais} accessibilityLabel="Aumentar nota">
        <MaterialCommunityIcons name="plus" size={28} color="#1A237E" />
      </TouchableOpacity>
    </View>
  );
}

/** Bolhas A–E tocáveis para correção manual questão a questão. */
function EditorLeituraQuestao({ ordem, leituraAtual, onEscolher }) {
  const atual = String(leituraAtual ?? '?').trim().toUpperCase().charAt(0);
  return (
    <View style={styles.editorBolhasRow}>
      {LETRAS_ALT_MANUAL.map((L) => {
        const sel = atual === L;
        return (
          <TouchableOpacity
            key={L}
            style={[styles.editorBolha, sel && styles.editorBolhaSel]}
            onPress={() => onEscolher(ordem, L)}
            accessibilityLabel={`Questão ${ordem}, alternativa ${L}`}
          >
            <Text style={[styles.editorBolhaTxt, sel && styles.editorBolhaTxtSel]}>{L}</Text>
          </TouchableOpacity>
        );
      })}
      <TouchableOpacity
        style={[styles.editorBolha, styles.editorBolhaInc, atual === '?' && styles.editorBolhaSelInc]}
        onPress={() => onEscolher(ordem, '?')}
        accessibilityLabel={`Questão ${ordem}, sem marcação`}
      >
        <Text style={[styles.editorBolhaTxt, atual === '?' && styles.editorBolhaTxtInc]}>?</Text>
      </TouchableOpacity>
    </View>
  );
}

/** Limite compatível com a API (~1 MB em base64 nas imagens extras do PDF). */
const LIMITE_CHARS_IMG_PDF_EXTRAS = 1_350_000;

// ---------------------------------------------------------------------------
// Guia amarelo da câmera (OMR) — ajuste manual aqui em CorrigirProvaProfessor.js
//
// 1) omrGuideAspectRatio → VERT_PAD_MM / ROW_MM / W_MM: proporcional à caixa pontilhada `.omr-gab-wrap`.
// 2) OMR_CAMERA_MAX_H / OMR_CAMERA_MAX_W: teto em % do preview (ph, pw).
// 3) OMR_CAMERA_GUIDE_SCALE: encolhe **altura e largura** juntos depois do cálculo (1 = sem encolher).
//    Para baixar só “um pouquinho” a altura mantendo o desenho, use ~0.95…0.99.
// ---------------------------------------------------------------------------
const OMR_CAMERA_MAX_W = 0.985;
const OMR_CAMERA_MAX_H = 0.94;
/** 1 = tamanho máximo; menor = moldura menor (altura e largura na mesma proporção). */
const OMR_CAMERA_GUIDE_SCALE = 1;

/**
 * Proporção (W÷H) da `.omr-gab-wrap` em A4: largura ~conteúdo útil da folha; altura = margens da tabela + linhas.
 * Quadrados nos cantos externos do tracejado; tabela com ~5 mm de folga para os fiduciais.
 */
function omrGuideAspectRatio(numQuestoes) {
  const q = Math.max(1, Math.min(Number(numQuestoes) || 10, 120));
  const W_MM = 182;
  const VERT_PAD_MM = 10.5;
  const ROW_MM = 10.15;
  const H_MM = VERT_PAD_MM + q * ROW_MM;
  return W_MM / Math.max(H_MM, 28);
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

/** @param {{ frameW: number, frameH: number, left: number, top: number }} p */
function OmrCameraGuideOverlay({ frameW, frameH, left, top }) {
  const dim = 'rgba(0,0,0,0.52)';
  const L = 28;
  const t = 4;
  const yellow = '#FFEB3B';
  const fid = 14;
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
            top: 0,
            left: 0,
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
            top: 0,
            right: 0,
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
            bottom: 0,
            left: 0,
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
            bottom: 0,
            right: 0,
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

  const [loadingTurmas, setLoadingTurmas] = useState(true);
  const [turmaBusy, setTurmaBusy] = useState(false);
  const [turmas, setTurmas] = useState([]);
  const [turmaSel, setTurmaSel] = useState(null);
  const [provas, setProvas] = useState([]);
  const [alunos, setAlunos] = useState([]);
  const [provaSel, setProvaSel] = useState(null);
  const [alunoSel, setAlunoSel] = useState(null);
  const [fotoUri, setFotoUri] = useState(null);
  const [fotoMime, setFotoMime] = useState('image/jpeg');
  /** Base64 cru (sem prefixo) — envio JSON para a API, mais estável que multipart no Android/iOS. */
  const [fotoBase64, setFotoBase64] = useState(null);
  const [enviandoAnalise, setEnviandoAnalise] = useState(false);
  const [enviandoRegistro, setEnviandoRegistro] = useState(false);
  const [ultimoResultado, setUltimoResultado] = useState(null);
  /** lista | pesquisa — filtro de alunos */
  const [abaAluno, setAbaAluno] = useState('lista');
  const [filtroAluno, setFiltroAluno] = useState('');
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
  /** Figura opcional no PDF entre gabaritos e lista detalhada das questões. */
  const [imagemPdfMeio, setImagemPdfMeio] = useState(null); // { uri, dataUrl }
  /** auto | manual — revisão após análise OMR */
  const [modoRevisao, setModoRevisao] = useState('auto');
  const [leiturasManuais, setLeiturasManuais] = useState(null);
  const [notaSlider, setNotaSlider] = useState(0);
  /** Quando true, a nota vem do slider e não só da contagem de acertos. */
  const [notaSliderOverride, setNotaSliderOverride] = useState(false);
  /** Prazo de substituição (mesmo dia da publicação). */
  const [statusCorrecao, setStatusCorrecao] = useState(null);
  const [statusCorrecaoLoad, setStatusCorrecaoLoad] = useState(false);

  const pid = numId(user?.id);
  const pidOk = Number.isFinite(pid);

  const carregarStatusCorrecao = useCallback(async () => {
    const tid = numId(turmaSel?.id);
    const idProva = numId(provaSel?.id);
    const aid = numId(alunoSel?.id);
    if (!pidOk || !Number.isFinite(tid) || !Number.isFinite(idProva) || !Number.isFinite(aid)) {
      setStatusCorrecao(null);
      return;
    }
    setStatusCorrecaoLoad(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(
        `${baseUrl}/professor/${pid}/turmas/${tid}/provas/${idProva}/correcao-omr-aluno/${aid}`,
      );
      const { data } = await lerJsonResposta(res);
      setStatusCorrecao(data?.success ? data : null);
    } catch {
      setStatusCorrecao(null);
    } finally {
      setStatusCorrecaoLoad(false);
    }
  }, [pid, pidOk, turmaSel?.id, provaSel?.id, alunoSel?.id]);

  const carregarTurmas = useCallback(async () => {
    if (!pidOk) return;
    setLoadingTurmas(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/${pid}/turmas`);
      const { data } = await lerJsonResposta(res);
      setTurmas(data.success ? data.lista || [] : []);
      if (!data.success && data.message) Alert.alert('Aviso', data.message);
    } catch {
      Alert.alert('Erro', 'Não foi possível carregar suas turmas.');
      setTurmas([]);
    } finally {
      setLoadingTurmas(false);
    }
  }, [pid, pidOk]);

  useEffect(() => {
    carregarTurmas();
  }, [carregarTurmas]);

  useEffect(() => {
    if (!pidOk || !turmaSel?.id) {
      setTurmaBusy(false);
      setProvas([]);
      setAlunos([]);
      setProvaSel(null);
      setAlunoSel(null);
      setUltimoResultado(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setTurmaBusy(true);
      try {
        const baseUrl = await getApiUrl();
        const tid = numId(turmaSel.id);
        const [rProvas, rAlunos] = await Promise.all([
          fetch(`${baseUrl}/professor/${pid}/turmas/${tid}/provas`),
          fetch(`${baseUrl}/professor/${pid}/turmas/${tid}/alunos`),
        ]);
        const { data: dataP } = await lerJsonResposta(rProvas);
        const { data: dataA } = await lerJsonResposta(rAlunos);
        if (cancelled) return;
        setProvas(dataP.success ? dataP.lista || [] : []);
        setAlunos(dataA.success ? dataA.lista || [] : []);
        setProvaSel(null);
        setAlunoSel(null);
        setUltimoResultado(null);
        if (!dataP.success && dataP.message) Alert.alert('Provas', dataP.message);
        if (!dataA.success && dataA.message) Alert.alert('Alunos', dataA.message);
      } catch {
        if (!cancelled) {
          setProvas([]);
          setAlunos([]);
        }
      } finally {
        if (!cancelled) setTurmaBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pid, pidOk, turmaSel?.id]);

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
        const { data } = await lerJsonResposta(res);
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

  useEffect(() => {
    void carregarStatusCorrecao();
  }, [carregarStatusCorrecao]);

  const resultadoComManual = useMemo(() => {
    if (!ultimoResultado?.questoes?.length) return ultimoResultado;
    if (modoRevisao !== 'manual' && !notaSliderOverride) return ultimoResultado;
    if (!leiturasManuais?.length && !notaSliderOverride) return ultimoResultado;
    const questoesAjust = questoesComLeiturasManuais(
      ultimoResultado.questoes,
      leiturasManuais,
      gabaritoOficial,
    );
    const { nota: notaCalc, acertos } = calcularNotaDeQuestoes(questoesAjust);
    const notaFinal = notaSliderOverride ? notaSlider : notaCalc;
    const n = questoesAjust.length;
    return {
      ...ultimoResultado,
      questoes: questoesAjust,
      acertos,
      nota_zero_dez: notaFinal,
      nota_confiavel_zero_dez: notaFinal,
      total_leituras_confiaveis: n,
      acertos_leituras_confiaveis: acertos,
      revisao_manual_preview: true,
    };
  }, [ultimoResultado, leiturasManuais, gabaritoOficial, notaSlider, notaSliderOverride, modoRevisao]);

  const leituraNaFoto = useMemo(() => {
    const len = gabaritoOficial.length;
    if (!len) return { leituras: [], certezas: [] };
    const base = resultadoComManual?.questoes ?? ultimoResultado?.questoes;
    return leiturasFromOmrQuestoes(base, len);
  }, [gabaritoOficial, resultadoComManual, ultimoResultado]);

  const liveOmrPreviewUri = useMemo(() => {
    const p = liveOmrResult?.omr_preview;
    return p?.retificado?.imagem || p?.entrada?.imagem || null;
  }, [liveOmrResult]);

  const alunosVisiveis = useMemo(() => {
    const q = filtroAluno.trim().toLowerCase();
    if (!q) return alunos;
    return alunos.filter((a) => {
      const nome = String(a?.nome ?? '').toLowerCase();
      const ra = String(a?.ra ?? '').toLowerCase();
      return nome.includes(q) || ra.includes(q.replace(/\s/g, ''));
    });
  }, [alunos, filtroAluno]);

  const temResultadoAnalise =
    ultimoResultado?.success === true &&
    Array.isArray(ultimoResultado?.questoes) &&
    ultimoResultado.questoes.length > 0;

  /** Compatível com trechos que só escondiam UI após gravar — agora permite editar e sobrescrever. */
  const analiseJaFeitaSemGravar = temResultadoAnalise;

  const bloqueadoSubstituicao =
    statusCorrecao?.existe === true && statusCorrecao?.pode_substituir_hoje === false;

  const podePublicarCorrecao = temResultadoAnalise && !bloqueadoSubstituicao;

  useEffect(() => {
    setUltimoResultado(null);
    setImagemPdfMeio(null);
    setModoRevisao('auto');
    setLeiturasManuais(null);
    setNotaSliderOverride(false);
  }, [fotoUri]);

  useEffect(() => {
    if (!ultimoResultado?.questoes?.length) {
      setLeiturasManuais(null);
      setModoRevisao('auto');
      setNotaSliderOverride(false);
      return;
    }
    const { leituras } = leiturasFromOmrQuestoes(ultimoResultado.questoes, ultimoResultado.questoes.length);
    setLeiturasManuais(leituras);
    const { nota } = calcularNotaDeQuestoes(ultimoResultado.questoes);
    setNotaSlider(
      ultimoResultado.nota_confiavel_zero_dez != null
        ? Number(ultimoResultado.nota_confiavel_zero_dez)
        : ultimoResultado.nota_zero_dez != null
          ? Number(ultimoResultado.nota_zero_dez)
          : nota,
    );
    setNotaSliderOverride(false);
    setModoRevisao('auto');
  }, [ultimoResultado?.questoes, ultimoResultado?.gravado]);

  const escolherLeituraManual = useCallback(
    (ordem, letra) => {
      setLeiturasManuais((prev) => {
        const len = gabaritoOficial.length || ultimoResultado?.questoes?.length || 0;
        const arr = Array.isArray(prev) && prev.length === len ? [...prev] : Array.from({ length: len }, () => '?');
        const idx = Number(ordem) - 1;
        if (idx >= 0 && idx < arr.length) arr[idx] = letra;
        const questoesTmp = questoesComLeiturasManuais(ultimoResultado?.questoes || [], arr, gabaritoOficial);
        const { nota } = calcularNotaDeQuestoes(questoesTmp);
        if (!notaSliderOverride) setNotaSlider(nota);
        return arr;
      });
    },
    [gabaritoOficial, ultimoResultado?.questoes, notaSliderOverride],
  );

  const revisaoManualParaApi = useMemo(() => {
    if (!analiseJaFeitaSemGravar || !leiturasManuais?.length) return null;
    if (modoRevisao !== 'manual' && !notaSliderOverride) return null;
    return {
      leituras: leiturasManuais,
      nota_zero_dez: clampNota(notaSlider),
    };
  }, [analiseJaFeitaSemGravar, leiturasManuais, modoRevisao, notaSliderOverride, notaSlider]);

  const ativarModoManual = useCallback(() => {
    const qs = ultimoResultado?.questoes;
    if (!qs?.length) return;
    const n = qs.length;
    const { leituras } = leiturasFromOmrQuestoes(qs, n);
    setLeiturasManuais(leituras);
    const ajust = questoesComLeiturasManuais(qs, leituras, gabaritoOficial);
    const { nota } = calcularNotaDeQuestoes(ajust);
    setNotaSlider(nota);
    setNotaSliderOverride(false);
    setModoRevisao('manual');
  }, [ultimoResultado?.questoes, gabaritoOficial]);

  const escolherImagemPdfMeio = useCallback(async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.72,
        base64: true,
      });
      if (r.canceled) return;
      const a = r.assets[0];
      const mime = a.mimeType && String(a.mimeType).startsWith('image/') ? a.mimeType : 'image/jpeg';
      if (!a.base64) {
        Alert.alert('Imagem', 'Não foi possível processar o arquivo. Tente outra foto.');
        return;
      }
      const dataUrl = `data:${mime};base64,${a.base64}`;
      if (dataUrl.length > LIMITE_CHARS_IMG_PDF_EXTRAS) {
        Alert.alert(
          'Imagem grande demais',
          'Use uma foto mais leve ou outro recorte (limite aproximado de 1 MB em base64).',
        );
        return;
      }
      setImagemPdfMeio({ uri: a.uri, dataUrl });
    } catch (e) {
      Alert.alert('Imagem', e?.message || 'Falha ao abrir a galeria.');
    }
  }, []);

  const postOmrTesteJson = useCallback(
    async (base64SemPrefixo, mime, opts = {}) => {
      const idProva = numId(provaSel?.id);
      if (!pidOk || !Number.isFinite(idProva)) {
        throw new Error('Escolha uma prova na tela principal.');
      }
      const baseUrl = await getApiUrl();
      const url = `${baseUrl}/professor/${pid}/provas/${idProva}/omr-teste`;
      const mimeFix = mime && String(mime).startsWith('image/') ? mime : 'image/jpeg';
      const payload = { imagem: `data:${mimeFix};base64,${base64SemPrefixo}` };
      if (opts.usar_ia === false) payload.usar_ia = false;
      else if (opts.usar_ia === true || opts.forcar_ia) {
        payload.usar_ia = true;
        if (opts.forcar_ia) payload.forcar_ia = true;
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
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
      const data = await postOmrTesteJson(b64, photo?.mimeType || 'image/jpeg', { usar_ia: false });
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

  const analisarImagemOmr = async () => {
    const idProva = numId(provaSel?.id);
    if (!pidOk || !fotoUri) {
      Alert.alert('Atenção', 'Escolha uma prova e uma foto do gabarito antes de analisar.');
      return;
    }
    if (!Number.isFinite(idProva) || !provaSel) {
      Alert.alert('Atenção', 'Escolha a prova desta turma.');
      return;
    }

    setEnviandoAnalise(true);
    setUltimoResultado(null);
    try {
      let data;
      if (fotoBase64) {
        data = await postOmrTesteJson(fotoBase64, fotoMime, { usar_ia: true });
      } else {
        const baseUrl = await getApiUrl();
        const url = `${baseUrl}/professor/${pid}/provas/${idProva}/omr-teste?usar_ia=true`;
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
      Alert.alert('Erro', e?.message || 'Falha ao analisar a imagem.');
    } finally {
      setEnviandoAnalise(false);
    }
  };

  const enviarRegistrarCorrecaoAluno = async () => {
    const tid = numId(turmaSel?.id);
    const aid = numId(alunoSel?.id);
    const idProva = numId(provaSel?.id);
    if (!pidOk || !fotoUri) {
      Alert.alert('Atenção', 'Selecione a foto da capa (gabarito) antes de enviar ao aluno.');
      return;
    }
    if (!Number.isFinite(tid) || !turmaSel) {
      Alert.alert('Atenção', 'Escolha a turma.');
      return;
    }
    if (!Number.isFinite(idProva) || !provaSel) {
      Alert.alert('Atenção', 'Escolha a prova desta turma.');
      return;
    }
    if (!Number.isFinite(aid) || !alunoSel) {
      Alert.alert('Atenção', 'Escolha o aluno que fez esta prova.');
      return;
    }
    if (bloqueadoSubstituicao) {
      Alert.alert(
        'Prazo encerrado',
        statusCorrecao?.mensagem ||
          'Esta correção só pode ser alterada no mesmo dia em que foi publicada.',
      );
      return;
    }
    if (!temResultadoAnalise) {
      Alert.alert(
        'Analise primeiro',
        'Use «Analisar gabarito» para conferir a leitura antes de registrar a nota no sistema.',
      );
      return;
    }

    setEnviandoRegistro(true);
    try {
      let data;
      const baseUrl = await getApiUrl();
      const url = `${baseUrl}/professor/${pid}/turmas/${tid}/provas/${idProva}/registrar-correcao-aluno/${aid}`;

      const extrasPayload = {};
      if (imagemPdfMeio?.dataUrl) extrasPayload.imagem_pdf_meio = imagemPdfMeio.dataUrl;

      if (fotoBase64) {
        const mimeFix = fotoMime && String(fotoMime).startsWith('image/') ? fotoMime : 'image/jpeg';
        const bodyJson = {
          imagem: `data:${mimeFix};base64,${fotoBase64}`,
          usar_ia: true,
          ...extrasPayload,
          ...(revisaoManualParaApi ? { revisao_manual: revisaoManualParaApi } : {}),
        };
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(bodyJson),
        });
        const raw = await res.text();
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          Alert.alert('Servidor', `Resposta não JSON (HTTP ${res.status}).`);
          return;
        }
        if (!data.success) {
          if (data.codigo === 'correcao_fora_do_prazo' || res.status === 403) {
            void carregarStatusCorrecao();
          }
          Alert.alert('Correção', data.message || `Erro HTTP ${res.status}`);
          return;
        }
      } else {
        const form = new FormData();
        const nomeArq = fotoUri.split('/').pop() || 'cartao.jpg';
        const ext = fotoMime === 'image/png' ? 'png' : 'jpg';
        form.append('foto', {
          uri: fotoUri,
          name: nomeArq.includes('.') ? nomeArq : `cartao.${ext}`,
          type: fotoMime || 'image/jpeg',
        });
        form.append('usar_ia', 'true');
        const extrasForm = { ...extrasPayload };
        if (revisaoManualParaApi) {
          extrasForm.revisao_manual = revisaoManualParaApi;
          form.append('revisao_manual', JSON.stringify(revisaoManualParaApi));
        }
        if (Object.keys(extrasForm).length) {
          form.append('extras', JSON.stringify(extrasForm));
        }
        const res = await fetch(url, { method: 'POST', body: form });
        const raw = await res.text();
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          Alert.alert('Servidor', `Resposta não JSON (HTTP ${res.status}).`);
          return;
        }
        if (!data.success) {
          if (data.codigo === 'correcao_fora_do_prazo' || res.status === 403) {
            void carregarStatusCorrecao();
          }
          Alert.alert('Correção', data.message || `Erro HTTP ${res.status}`);
          return;
        }
      }
      setUltimoResultado(data);
      void carregarStatusCorrecao();
      if (data.gravado) {
        const subst = data.correcao_substituida;
        let msg = subst
          ? 'Correção anterior deste aluno nesta prova foi substituída. O aluno vê a nota e o gabarito atualizados.'
          : 'Nota e gabarito ficam disponíveis para o aluno na área dele.';
        if (data.revisao_manual_aplicada) {
          msg = subst
            ? 'Correção manual aplicada e registro anterior substituído.'
            : 'Correção manual aplicada. O aluno já pode consultar.';
        }
        Alert.alert(subst ? 'Atualizado' : 'Salvo', msg);
      }
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha ao enviar a imagem.');
    } finally {
      setEnviandoRegistro(false);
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
        <Text style={styles.headerTitle}>Correção por foto (OMR)</Text>
        <View style={{ width: 44 }} />
      </View>

      {loadingTurmas ? (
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
              amarelo (quadrados nos <Text style={{ fontWeight: 'bold' }}>cantos externos</Text> da moldura tracejada,
              mesma largura útil da folha que nome/RA). Na câmera, só aparece a pré-visualização que o servidor
              monta a partir da foto. Folha reta, luz uniforme, bolhas bem preenchidas com caneta escura.
            </Text>
          </View>

          <View style={styles.avisoLegal}>
            <MaterialCommunityIcons name="information-outline" size={22} color="#01579B" style={{ marginRight: 10 }} />
            <Text style={styles.avisoLegalTxt}>
              <Text style={{ fontWeight: 'bold' }}>Fluxo turma → prova → aluno.</Text> Selecione a turma e a prova,
              fotografe ou escolha a imagem da tabela do gabarito e toque em <Text style={{ fontWeight: 'bold' }}>Analisar gabarito</Text>
              para ver a nota calculada pela leitura. Depois escolha o aluno e use <Text style={{ fontWeight: 'bold' }}>Salvar correção para o aluno</Text>
              para gravar na área dele.
            </Text>
          </View>

          <Text style={styles.section}>1. Turma</Text>
          {turmas.length === 0 ? (
            <Text style={styles.hint}>Nenhuma turma atribuída a você.</Text>
          ) : (
            turmas.map((t) => {
              const sel = turmaSel?.id === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.provaRow, sel && styles.provaRowSel]}
                  onPress={() => {
                    setTurmaSel(t);
                  }}
                >
                  <MaterialCommunityIcons
                    name={sel ? 'radiobox-marked' : 'radiobox-blank'}
                    size={22}
                    color={sel ? blueTheme.secondary : '#9E9E9E'}
                  />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.provaTit}>{t.nome_turma}</Text>
                    <Text style={styles.provaSub}>{t.periodo || 'Turma'}</Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}

          {turmaBusy ? (
            <View style={{ alignItems: 'center', paddingVertical: 14 }}>
              <ActivityIndicator color={blueTheme.secondary} />
              <Text style={[styles.hint, { marginTop: 8 }]}>Carregando provas e alunos...</Text>
            </View>
          ) : turmaSel ? (
            <>
              <Text style={styles.section}>2. Prova (desta turma)</Text>
              {provas.length === 0 ? (
                <Text style={styles.hint}>Nenhuma prova desta turma. Crie em &quot;Elaborar prova&quot; vinculando esta turma.</Text>
              ) : (
                provas.map((p) => {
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
                        <Text style={styles.provaSub}>{p.nome_materia}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}

              <Text style={styles.section}>3. Aluno</Text>
              {alunos.length === 0 ? (
                <Text style={styles.hint}>Nenhum aluno cadastrado nesta turma.</Text>
              ) : (
                <>
                  <View style={styles.alunoAbaWrap}>
                    <TouchableOpacity
                      style={[styles.alunoAba, abaAluno === 'lista' && styles.alunoAbaSel]}
                      onPress={() => {
                        setAbaAluno('lista');
                        setFiltroAluno('');
                      }}
                    >
                      <Text style={[styles.alunoAbaTxt, abaAluno === 'lista' && styles.alunoAbaTxtSel]}>Todos</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.alunoAba, abaAluno === 'pesquisa' && styles.alunoAbaSel]}
                      onPress={() => setAbaAluno('pesquisa')}
                    >
                      <Text style={[styles.alunoAbaTxt, abaAluno === 'pesquisa' && styles.alunoAbaTxtSel]}>Pesquisar</Text>
                    </TouchableOpacity>
                  </View>
                  {abaAluno === 'pesquisa' ? (
                    <TextInput
                      style={styles.alunoBuscaInput}
                      placeholder="Nome ou RA do aluno"
                      placeholderTextColor="#9E9E9E"
                      value={filtroAluno}
                      onChangeText={setFiltroAluno}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  ) : null}
                  {(abaAluno === 'pesquisa' ? alunosVisiveis : alunos).length === 0 ? (
                    <Text style={styles.hint}>
                      Nenhum aluno encontrado{filtroAluno.trim() ? ' com este filtro' : ''}.
                    </Text>
                  ) : (
                    (abaAluno === 'pesquisa' ? alunosVisiveis : alunos).map((a) => {
                      const sel = alunoSel?.id === a.id;
                      return (
                        <TouchableOpacity
                          key={a.id}
                          style={[styles.provaRow, sel && styles.provaRowSel]}
                          onPress={() => {
                            setAlunoSel(a);
                          }}
                        >
                          <MaterialCommunityIcons
                            name={sel ? 'radiobox-marked' : 'radiobox-blank'}
                            size={22}
                            color={sel ? blueTheme.secondary : '#9E9E9E'}
                          />
                          <View style={{ flex: 1, marginLeft: 10 }}>
                            <Text style={styles.provaTit}>{a.nome}</Text>
                            <Text style={styles.provaSub}>RA {a.ra || '—'}</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })
                  )}
                </>
              )}
            </>
          ) : (
            <Text style={styles.hint}>Primeiro escolha uma turma para listar provas e alunos.</Text>
          )}

          {alunoSel && provaSel && statusCorrecaoLoad ? (
            <ActivityIndicator style={{ marginVertical: 8 }} color={blueTheme.secondary} />
          ) : null}
          {alunoSel && provaSel && !statusCorrecaoLoad && statusCorrecao?.existe ? (
            <View
              style={[
                styles.prazoBloqueioBox,
                statusCorrecao.pode_substituir_hoje && styles.prazoOkBox,
              ]}
            >
              <MaterialCommunityIcons
                name={statusCorrecao.pode_substituir_hoje ? 'calendar-check' : 'lock-clock'}
                size={22}
                color={statusCorrecao.pode_substituir_hoje ? '#1565C0' : '#C62828'}
              />
              <Text
                style={[
                  styles.prazoBloqueioTxt,
                  statusCorrecao.pode_substituir_hoje && styles.prazoOkTxt,
                ]}
              >
                {statusCorrecao.mensagem ||
                  (statusCorrecao.pode_substituir_hoje
                    ? 'Correção publicada hoje — ainda pode substituir até o fim do dia.'
                    : 'Correção já publicada — substituição não permitida após o dia da publicação.')}
                {statusCorrecao.nota_zero_dez != null
                  ? ` Nota: ${fmtNotaSlider(statusCorrecao.nota_zero_dez)}.`
                  : ''}
              </Text>
            </View>
          ) : null}

          {provaSel ? (
            <View style={styles.gabPrevCard}>
              <Text style={styles.gabPrevCardTit}>Gabarito (oficial × leitura desta foto)</Text>
              {gabaritoOficialLoad ? (
                <ActivityIndicator style={{ marginVertical: 16 }} color={blueTheme.secondary} />
              ) : gabaritoOficial.length > 0 ? (
                <GabaritoOficialVersusLeitura
                  oficial={gabaritoOficial}
                  leituras={
                    Array.isArray(resultadoComManual?.questoes) && resultadoComManual.questoes.length > 0
                      ? leituraNaFoto.leituras
                      : Array.isArray(ultimoResultado?.questoes) && ultimoResultado.questoes.length > 0
                        ? leituraNaFoto.leituras
                        : undefined
                  }
                  certezas={leituraNaFoto.certezas}
                  tituloDireita={
                    modoRevisao === 'manual' ? 'Leitura (ajuste manual)' : 'Leitura na foto (app)'
                  }
                  placeholderDireita="Depois que você analisar o gabarito (botão «Analisar gabarito»), aparece aqui o que foi lido nesta foto."
                />
              ) : (
                <Text style={styles.hint}>Não foi possível carregar as respostas desta prova.</Text>
              )}
            </View>
          ) : null}

          <Text style={styles.section}>Foto da tabela do gabarito (bolhas A–E visíveis)</Text>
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
            style={[
              styles.btnAnalisar,
              (!provaSel || !fotoUri || enviandoAnalise || turmaBusy) && styles.btnDisabled,
            ]}
            onPress={analisarImagemOmr}
            disabled={!provaSel || !fotoUri || enviandoAnalise || turmaBusy}
          >
            {enviandoAnalise ? (
              <ActivityIndicator color="#1A237E" />
            ) : (
              <>
                <MaterialCommunityIcons name="text-search" size={22} color="#1A237E" style={{ marginRight: 8 }} />
                <Text style={styles.btnAnalisarTxt}>Analisar gabarito</Text>
              </>
            )}
          </TouchableOpacity>
          <Text style={[styles.hint, { marginTop: -4, marginBottom: 14 }]}>
            Confira na caixa Gabarito (oficial × leitura). Para ajustar nota ou marcações, use a aba{' '}
            <Text style={{ fontWeight: 'bold', fontStyle: 'normal' }}>Corrigir manualmente</Text> após analisar.
            Depois, salve com «Salvar correção para o aluno».
          </Text>

          {ultimoResultado && (
            <View style={styles.resultCard}>
              <Text style={styles.resultTit}>
                {ultimoResultado.gravado
                  ? 'Correção publicada (pode substituir salvando de novo)'
                  : 'Resultado da leitura'}
              </Text>
              {bloqueadoSubstituicao ? (
                <View style={styles.prazoBloqueioBox}>
                  <MaterialCommunityIcons name="lock-clock" size={22} color="#C62828" />
                  <Text style={styles.prazoBloqueioTxt}>
                    {statusCorrecao?.mensagem ||
                      'Correção já publicada em outro dia. Não é mais possível substituir a nota deste aluno nesta prova.'}
                    {statusCorrecao?.nota_zero_dez != null
                      ? ` Nota atual: ${fmtNotaSlider(statusCorrecao.nota_zero_dez)}.`
                      : ''}
                  </Text>
                </View>
              ) : statusCorrecao?.existe && statusCorrecao?.pode_substituir_hoje ? (
                <Text style={styles.resultSubstituiHint}>
                  Correção publicada hoje
                  {statusCorrecao.data_correcao_formatada
                    ? ` (${statusCorrecao.data_correcao_formatada})`
                    : ''}
                  . Você ainda pode substituir até o fim do dia — analise de novo e use «Atualizar correção».
                </Text>
              ) : null}

              {ultimoResultado.leitura_ia_aplicada ? (
                <View style={styles.iaBanner}>
                  <MaterialCommunityIcons name="robot-outline" size={22} color="#1565C0" />
                  <Text style={styles.iaBannerTxt}>
                    {ultimoResultado.leitura_ia_modo === 'fallback'
                      ? `Leitura assistida por IA (${ultimoResultado.leitura_ia_modelo || 'Gemini'}) em ${ultimoResultado.leitura_ia_questoes_ajustadas ?? 0} questão(ões) incertas do scanner.`
                      : `Leitura por IA (${ultimoResultado.leitura_ia_modelo || 'Gemini'}) em todas as ${ultimoResultado.leitura_ia_questoes_ajustadas ?? ultimoResultado.total_questoes ?? 0} questões.`}{' '}
                    Confira antes de salvar.
                  </Text>
                </View>
              ) : ultimoResultado.leitura_ia_erro ? (
                <View style={[styles.iaBanner, styles.iaBannerWarn]}>
                  <MaterialCommunityIcons name="robot-off-outline" size={22} color="#E65100" />
                  <Text style={styles.iaBannerTxt}>
                    IA indisponível nesta análise: {ultimoResultado.leitura_ia_erro}
                  </Text>
                </View>
              ) : null}

              {analiseJaFeitaSemGravar && !bloqueadoSubstituicao ? (
                <View style={styles.revisaoAbaWrap}>
                  <TouchableOpacity
                    style={[styles.revisaoAba, modoRevisao === 'auto' && styles.revisaoAbaSel]}
                    onPress={() => setModoRevisao('auto')}
                  >
                    <MaterialCommunityIcons
                      name="camera-outline"
                      size={18}
                      color={modoRevisao === 'auto' ? '#1A237E' : '#666'}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.revisaoAbaTxt, modoRevisao === 'auto' && styles.revisaoAbaTxtSel]}>
                      Leitura automática
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.revisaoAba, modoRevisao === 'manual' && styles.revisaoAbaSel]}
                    onPress={ativarModoManual}
                  >
                    <MaterialCommunityIcons
                      name="gesture-tap"
                      size={18}
                      color={modoRevisao === 'manual' ? '#1A237E' : '#666'}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.revisaoAbaTxt, modoRevisao === 'manual' && styles.revisaoAbaTxtSel]}>
                      Corrigir manualmente
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {(() => {
                const res = resultadoComManual || ultimoResultado;
                return (
                  <>
              <Text style={styles.resultNota}>
                {modoRevisao === 'manual' || res.revisao_manual_preview ? (
                  <>
                    Nota para salvar:{' '}
                    <Text style={styles.resultNotaDestaque}>
                      {fmtNotaSlider(notaSliderOverride ? notaSlider : res.nota_confiavel_zero_dez ?? res.nota_zero_dez)}
                    </Text>
                    /10 — {res.acertos_leituras_confiaveis ?? res.acertos ?? 0}/
                    {res.total_leituras_confiaveis ?? res.total_questoes ?? 0} acertos
                    {notaSliderOverride ? ' (nota ajustada no controle)' : ''}
                  </>
                ) : res.nota_confiavel_zero_dez != null ? (
                  <>
                    Nota (0–10) só com leitura confiável:{' '}
                    <Text style={styles.resultNotaDestaque}>{res.nota_confiavel_zero_dez}</Text>
                    {' — '}
                    {res.acertos_leituras_confiaveis ?? 0}/{res.total_leituras_confiaveis ?? 0} acertos
                  </>
                ) : (
                  <>
                    Nota confiável: <Text style={styles.resultNotaMuted}>—</Text> (nenhuma questão com leitura segura
                    nesta foto)
                  </>
                )}
              </Text>
              {modoRevisao !== 'manual' &&
              !res.revisao_manual_preview &&
              res.nota_zero_dez != null &&
              res.nota_confiavel_zero_dez != null &&
              (res.total_leituras_confiaveis ?? 0) < (res.total_questoes ?? 0) ? (
                <Text style={styles.resultNotaSec}>
                  Referência (todas as {res.total_questoes} questões, inclui incertas):{' '}
                  {res.nota_zero_dez}/10 — {res.acertos ?? 0}/{res.total_questoes ?? 0} acertos
                </Text>
              ) : null}
              {modoRevisao === 'manual' && analiseJaFeitaSemGravar ? (
                <View style={styles.sliderNotaBox}>
                  <Text style={styles.sliderNotaTit}>Nota final (0 a 10)</Text>
                  <NotaControleManual
                    valor={notaSlider}
                    onChange={(v) => {
                      setNotaSlider(v);
                      setNotaSliderOverride(true);
                    }}
                  />
                  <TouchableOpacity
                    style={styles.sliderResetBtn}
                    onPress={() => {
                      const q = questoesComLeiturasManuais(
                        ultimoResultado.questoes,
                        leiturasManuais,
                        gabaritoOficial,
                      );
                      const { nota } = calcularNotaDeQuestoes(q);
                      setNotaSlider(nota);
                      setNotaSliderOverride(false);
                    }}
                  >
                    <Text style={styles.sliderResetTxt}>Recalcular pela marcação das questões</Text>
                  </TouchableOpacity>
                  <Text style={styles.sliderNotaHint}>
                    Toque em A–E (ou ?) em cada questão abaixo, ou arraste o controle para definir a nota que o aluno
                    verá.
                  </Text>
                </View>
              ) : null}
              {(ultimoResultado.questoes_sem_marca_detectada ?? 0) > 0 && modoRevisao !== 'manual' ? (
                <Text style={styles.resultLinhaAviso}>
                  {ultimoResultado.questoes_sem_marca_detectada} questão(ões) sem marca detectada (?).
                </Text>
              ) : null}
              {(ultimoResultado.questoes_multi_marca ?? 0) > 0 && modoRevisao !== 'manual' ? (
                <Text style={styles.resultLinhaAviso}>
                  {ultimoResultado.questoes_multi_marca} questão(ões) com possíveis múltiplas marcações — conferir
                  folha (tratadas como ?).
                </Text>
              ) : null}
                  </>
                );
              })()}

              {ultimoResultado.omr_preview?.retificado?.imagem ? (
                <View style={styles.previewOmrWrap}>
                  <Text style={styles.questoesTit}>Área que o servidor usa para ler (retificada)</Text>
                  <Image
                    source={{ uri: ultimoResultado.omr_preview.retificado.imagem }}
                    style={styles.previewOmrImg}
                    resizeMode="contain"
                  />
                </View>
              ) : ultimoResultado.omr_preview?.entrada?.imagem ? (
                <View style={styles.previewOmrWrap}>
                  <Text style={styles.questoesTit}>Foto recebida (retificado não disponível)</Text>
                  <Image
                    source={{ uri: ultimoResultado.omr_preview.entrada.imagem }}
                    style={styles.previewOmrImg}
                    resizeMode="contain"
                  />
                </View>
              ) : null}

              {Array.isArray(ultimoResultado.questoes) && ultimoResultado.questoes.length > 0 ? (
                <View style={styles.questoesWrap}>
                  <Text style={styles.questoesTit}>Por questão</Text>

                  {analiseJaFeitaSemGravar ? (
                    <View style={styles.pdfExtrasBox}>
                      <Text style={styles.pdfExtrasTit}>Figuras extras no gabarito corrigido (PDF)</Text>
                      <Text style={styles.pdfExtrasHint}>
                        A foto tirada/enviada aqui já entra automaticamente no PDF do aluno. Opcionalmente, adicione uma
                        figura geral antes do detalhe das questões.
                      </Text>
                      <TouchableOpacity style={styles.btnMiniOutline} onPress={escolherImagemPdfMeio}>
                        <MaterialCommunityIcons name="image-plus-outline" size={22} color="#3949AB" />
                        <Text style={styles.btnMiniOutlineTxt}>Imagem antes do texto das questões (PDF)</Text>
                      </TouchableOpacity>
                      {imagemPdfMeio ? (
                        <View style={styles.miniPrevRow}>
                          <Image source={{ uri: imagemPdfMeio.uri }} style={styles.miniPrevImg} resizeMode="cover" />
                          <TouchableOpacity hitSlop={8} onPress={() => setImagemPdfMeio(null)}>
                            <Text style={styles.miniLink}>Remover figura global</Text>
                          </TouchableOpacity>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  {(resultadoComManual?.questoes || ultimoResultado.questoes).map((q) => (
                    <View key={q.ordem} style={styles.questaoBlocPdf}>
                      <View style={styles.questaoRow}>
                        <Text style={styles.questaoOrdem}>Q{q.ordem}</Text>
                        <Text style={styles.questaoDet}>
                          {modoRevisao === 'manual'
                            ? `marcação ${q.leitura === '?' ? '?' : q.leitura}`
                            : q.alerta_multi_marca
                              ? 'possíveis múltiplas marcas (?)'
                              : q.leitura === '?'
                                ? 'sem marca detectada (?)'
                                : `leu ${q.leitura}`}
                          {modoRevisao !== 'manual' && !q.certeza ? ' (incerta)' : ''} · gabarito {q.gabarito}
                        </Text>
                        <Text
                          style={[
                            styles.questaoFlag,
                            q.leitura === '?' || (modoRevisao !== 'manual' && (!q.certeza || q.alerta_multi_marca))
                              ? styles.questaoIncerto
                              : q.acertou
                                ? styles.questaoOk
                                : styles.questaoErr,
                          ]}
                        >
                          {q.leitura === '?' || (modoRevisao !== 'manual' && (!q.certeza || q.alerta_multi_marca))
                            ? '…'
                            : q.acertou
                              ? '✓'
                              : '✗'}
                        </Text>
                      </View>
                      {modoRevisao === 'manual' && analiseJaFeitaSemGravar ? (
                        <EditorLeituraQuestao
                          ordem={q.ordem}
                          leituraAtual={
                            leiturasManuais?.[Number(q.ordem) - 1] ?? q.leitura
                          }
                          onEscolher={escolherLeituraManual}
                        />
                      ) : null}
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

          <TouchableOpacity
            style={[
              styles.btnPrincipal,
              (!turmaSel ||
                !provaSel ||
                !alunoSel ||
                !fotoUri ||
                !podePublicarCorrecao ||
                enviandoRegistro ||
                turmaBusy ||
                statusCorrecaoLoad) &&
                styles.btnDisabled,
            ]}
            onPress={enviarRegistrarCorrecaoAluno}
            disabled={
              !turmaSel ||
              !provaSel ||
              !alunoSel ||
              !fotoUri ||
              !podePublicarCorrecao ||
              enviandoRegistro ||
              turmaBusy ||
              statusCorrecaoLoad
            }
          >
            {enviandoRegistro ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <>
                <MaterialCommunityIcons
                  name={ultimoResultado?.gravado ? 'content-save-edit-outline' : 'cloud-upload-outline'}
                  size={22}
                  color="#FFF"
                  style={{ marginRight: 8 }}
                />
                <Text style={styles.btnPrincipalTxt}>
                  {bloqueadoSubstituicao
                    ? 'Substituição não permitida (prazo encerrado)'
                    : ultimoResultado?.gravado || statusCorrecao?.existe
                      ? 'Atualizar correção do aluno'
                      : 'Salvar correção para o aluno'}
                </Text>
              </>
            )}
          </TouchableOpacity>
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
              Enquadre a folha para os <Text style={{ fontWeight: 'bold' }}>quatro quadrados pretos</Text> coincidirem com
              os cantos do guia amarelo (nos extremos da moldura tracejada, largura da área do gabarito na folha). Abaixo:
              só a pré-visualização que o servidor gera a cada ~1 s (prova selecionada e internet).
            </Text>
            {liveOmrPollErro ? <Text style={styles.camInstrErro}>{liveOmrPollErro}</Text> : null}
          </View>
          <View style={styles.camOmrStrip}>
            {liveOmrPreviewUri ? (
              <Image source={{ uri: liveOmrPreviewUri }} style={styles.camOmrStripImg} resizeMode="contain" />
            ) : (
              <Text style={styles.camOmrStripPlaceholder}>
                {provaSel && pidOk
                  ? 'A prévia OMR aparece aqui após a primeira foto enviada (~1 s).'
                  : 'Selecione uma prova na tela anterior para ativar a prévia.'}
              </Text>
            )}
            {liveOmrEnviando ? (
              <View style={styles.camOmrStripOverlay}>
                <ActivityIndicator color="#FFEB3B" size="large" />
              </View>
            ) : null}
          </View>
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
    backgroundColor: '#E3F2FD',
    padding: 14,
    borderRadius: 14,
    marginBottom: 18,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: '#90CAF9',
  },
  avisoLegalTxt: { flex: 1, color: '#01579B', fontSize: 13, lineHeight: 20 },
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
    marginTop: 16,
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
  resultSubstituiHint: {
    fontSize: 13,
    color: '#1565C0',
    lineHeight: 20,
    marginBottom: 12,
    backgroundColor: '#E3F2FD',
    padding: 10,
    borderRadius: 10,
  },
  prazoBloqueioBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFEBEE',
    borderWidth: 1,
    borderColor: '#EF9A9A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  prazoBloqueioTxt: { flex: 1, fontSize: 13, color: '#B71C1C', lineHeight: 20 },
  prazoOkBox: { backgroundColor: '#E3F2FD', borderColor: '#90CAF9' },
  prazoOkTxt: { color: '#0D47A1' },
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
  pdfExtrasBox: {
    marginBottom: 14,
    padding: 12,
    backgroundColor: '#F5F7FF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#C5CAE9',
  },
  pdfExtrasTit: { fontSize: 13, fontWeight: 'bold', color: '#1A237E', marginBottom: 8 },
  pdfExtrasHint: { fontSize: 12, color: '#546E7A', lineHeight: 18, marginBottom: 12 },
  btnMiniOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#3949AB',
    backgroundColor: '#FFF',
    marginBottom: 8,
    gap: 8,
  },
  btnMiniOutlineTxt: { fontSize: 13, fontWeight: '600', color: '#3949AB' },
  miniPrevRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4, gap: 12 },
  miniPrevImg: { width: 72, height: 72, borderRadius: 8, backgroundColor: '#EEE', borderWidth: 1, borderColor: '#E0E0E0' },
  miniLink: { fontSize: 13, color: '#C62828', fontWeight: '600' },
  questaoBlocPdf: { marginBottom: 10 },
  camModalRoot: { flex: 1, backgroundColor: '#000' },
  camInstrWrap: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 6 },
  camOmrStrip: {
    height: 118,
    backgroundColor: '#0a0a0a',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#333',
    position: 'relative',
    justifyContent: 'center',
  },
  camOmrStripImg: { width: '100%', height: '100%' },
  camOmrStripPlaceholder: {
    textAlign: 'center',
    color: '#888',
    fontSize: 12,
    paddingHorizontal: 16,
    lineHeight: 18,
  },
  camOmrStripOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  camPreviewWrap: { flex: 1, backgroundColor: '#000' },
  camInstr: { color: '#fff', fontSize: 14, textAlign: 'center', lineHeight: 21 },
  camInstrErro: {
    color: '#FFAB91',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
  },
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
  alunoAbaWrap: {
    flexDirection: 'row',
    marginBottom: 10,
    backgroundColor: '#EEE',
    borderRadius: 10,
    padding: 4,
    alignSelf: 'stretch',
  },
  alunoAba: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  alunoAbaSel: { backgroundColor: '#FFF' },
  alunoAbaTxt: { fontSize: 14, color: '#666', fontWeight: '600' },
  alunoAbaTxtSel: { color: '#1A237E' },
  alunoBuscaInput: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
    fontSize: 15,
    color: '#333',
  },
  btnAnalisar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8EAF6',
    paddingVertical: 15,
    borderRadius: 14,
    marginTop: 8,
    borderWidth: 2,
    borderColor: '#3949AB',
  },
  btnAnalisarTxt: { color: '#1A237E', fontWeight: 'bold', fontSize: 16 },
  iaBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#E3F2FD',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#90CAF9',
    gap: 10,
  },
  iaBannerWarn: { backgroundColor: '#FFF3E0', borderColor: '#FFCC80' },
  iaBannerTxt: { flex: 1, fontSize: 13, color: '#0D47A1', lineHeight: 20 },
  revisaoAbaWrap: {
    flexDirection: 'row',
    marginBottom: 14,
    backgroundColor: '#E8EAF6',
    borderRadius: 12,
    padding: 4,
  },
  revisaoAba: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 10,
  },
  revisaoAbaSel: { backgroundColor: '#FFF', elevation: 1, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4 },
  revisaoAbaTxt: { fontSize: 12, fontWeight: '600', color: '#666', flexShrink: 1 },
  revisaoAbaTxtSel: { color: '#1A237E' },
  sliderNotaBox: {
    marginTop: 12,
    marginBottom: 8,
    padding: 14,
    backgroundColor: '#F5F7FF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#C5CAE9',
  },
  sliderNotaTit: { fontSize: 12, fontWeight: '800', color: '#3949AB', textTransform: 'uppercase', letterSpacing: 0.4 },
  sliderNotaValor: { fontSize: 32, fontWeight: 'bold', color: '#1A237E', textAlign: 'center' },
  notaControleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
    gap: 16,
  },
  notaControleBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFF',
    borderWidth: 2,
    borderColor: '#3949AB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notaControleCentro: { alignItems: 'center', minWidth: 100 },
  notaControleSub: { fontSize: 13, color: '#757575', marginTop: 2 },
  sliderResetBtn: { alignSelf: 'center', marginTop: 10, paddingVertical: 6 },
  sliderResetTxt: { fontSize: 13, color: '#3949AB', fontWeight: '600' },
  sliderNotaHint: { fontSize: 12, color: '#546E7A', lineHeight: 18, marginTop: 10 },
  editorBolhasRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingLeft: 46,
    paddingBottom: 10,
    paddingTop: 4,
  },
  editorBolha: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#B0BEC5',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF',
  },
  editorBolhaSel: { borderColor: '#3949AB', backgroundColor: '#3949AB' },
  editorBolhaInc: { borderStyle: 'dashed' },
  editorBolhaSelInc: { borderColor: '#E65100', backgroundColor: '#FFF3E0' },
  editorBolhaTxt: { fontSize: 14, fontWeight: 'bold', color: '#546E7A' },
  editorBolhaTxtSel: { color: '#FFF' },
  editorBolhaTxtInc: { color: '#E65100', fontWeight: 'bold' },
});
