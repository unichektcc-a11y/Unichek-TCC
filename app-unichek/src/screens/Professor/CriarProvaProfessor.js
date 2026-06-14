import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useEffect, useState, useMemo, useCallback } from 'react';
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
  Modal,
  Linking,
  Image,
  useWindowDimensions,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as ImagePicker from 'expo-image-picker';
import { getApiUrl } from '../../config/api';
import { uriImagemQuestao, temImagemQuestao } from '../../utils/imagemQuestao';
import { lerJsonResposta } from '../../utils/fetchJson';
import { nomePdfProva, prepararPdfParaCompartilhar } from '../../utils/nomeArquivoPdf';
import { useHardwareBack } from '../../hooks/useHardwareBack';
import AppButton from '../../components/AppButton';
import { buildButtonStyles } from '../../theme/appButtons';

const LETRAS = ['A', 'B', 'C', 'D', 'E'];
const BTN_THEME = buildButtonStyles('#3949AB');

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

function normalizarTextoQuestao(s) {
  return String(s ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ');
}

function fingerprintQuestaoLocal(q) {
  const enun = normalizarTextoQuestao(q.enunciado);
  const partes = LETRAS.map((L) => normalizarTextoQuestao(q.alternativas?.[L]));
  const gab = String(q.alternativa_correta || 'A')
    .trim()
    .toUpperCase()
    .charAt(0);
  return `${enun}|${partes.join('|')}|${gab}`;
}

/** @returns {number[]} índices 0-based das questões repetidas */
function indicesQuestoesDuplicadas(questoes) {
  const vistos = new Map();
  const dup = new Set();
  questoes.forEach((q, i) => {
    if (!questaoCompleta(q)) return;
    const fp = fingerprintQuestaoLocal(q);
    if (vistos.has(fp)) {
      dup.add(i);
      dup.add(vistos.get(fp));
    } else {
      vistos.set(fp, i);
    }
  });
  return [...dup].sort((a, b) => a - b);
}

function resumoLinha(texto, max = 80) {
  const t = (texto || '').trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t || '—';
  return `${t.slice(0, max)}…`;
}

function palavrasConsultaBanco(buscaCruda) {
  const norm = normalizarTextoQuestao(buscaCruda);
  if (!norm) return [];
  return norm.split(/\s+/).filter(Boolean);
}

function textoBancoParaBusca(item) {
  const partes = [
    item.enunciado,
    item.opcao_a,
    item.opcao_b,
    item.opcao_c,
    item.opcao_d,
    item.opcao_e,
    item.nome_criador,
    String(item.id ?? ''),
    String(item.alternativa_correta ?? ''),
  ];
  return normalizarTextoQuestao(partes.join(' \n '));
}

function itemBancoCorrespondeBusca(item, palavras) {
  if (palavras.length === 0) return true;
  const haystack = textoBancoParaBusca(item);
  return palavras.every((w) => haystack.includes(w));
}

function resumoOpcaoPreview(texto, max = 220) {
  const t = String(texto || '').trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t || '—';
  return `${t.slice(0, max)}…`;
}

/** Alinha com GET /professor/.../pdf-completo?versao= */
function pdfVersaoQuery(versao) {
  if (versao === 'professor') return 'professor';
  if (versao === 'professor_sem_capa') return 'professor_sem_capa';
  return 'aluno';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function dataHojeIso() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isoParaDataBr(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso).trim())) return '';
  const [y, m, d] = String(iso).trim().split('-');
  return `${d}-${m}-${y}`;
}

function dataBrParaIso(br) {
  const t = String(br || '').trim();
  if (!/^\d{2}-\d{2}-\d{4}$/.test(t)) return null;
  const [d, m, y] = t.split('-').map((x) => parseInt(x, 10));
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${pad2(m)}-${pad2(d)}`;
  const dt = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return null;
  if (dt.getFullYear() !== y || dt.getMonth() + 1 !== m || dt.getDate() !== d) return null;
  return iso;
}

/** Máscara DD-MM-AAAA: só dígitos, hífens inseridos automaticamente. */
function mascararDataBrInput(text) {
  const digits = String(text ?? '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
}

function validarDataProvaIso(iso) {
  return !!iso && /^\d{4}-\d{2}-\d{2}$/.test(String(iso).trim());
}

function isoParaDate(iso) {
  const [y, m, d] = String(iso).trim().split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

function dateParaIso(dt) {
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function fmtDataProva(p) {
  const dp = p?.data_prova;
  if (dp && /^\d{4}-\d{2}-\d{2}$/.test(String(dp).trim())) {
    return isoParaDataBr(String(dp).trim());
  }
  const raw = p?.dt_criacao;
  if (!raw) return '';
  try {
    return new Date(raw).toLocaleDateString('pt-BR');
  } catch {
    return String(raw);
  }
}

export default function CriarProvaProfessor({ user, onBack }) {
  const { headerPadTop } = useEdgeToEdgeScreen(8);
  const { width: windowWidth } = useWindowDimensions();
  const previewImgMaxW = Math.max(200, Math.min(windowWidth - 56, 520));

  const blueTheme = {
    primary: '#1A237E',
    secondary: '#3949AB',
    pale: '#E8EAF6',
  };

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [materias, setMaterias] = useState([]);
  const [turmasProfessor, setTurmasProfessor] = useState([]);
  const [provasExistentes, setProvasExistentes] = useState([]);

  const [titulo, setTitulo] = useState('');
  const [dataProvaIso, setDataProvaIso] = useState(dataHojeIso);
  const [dataProvaInput, setDataProvaInput] = useState(() => isoParaDataBr(dataHojeIso()));
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [datePickerTemp, setDatePickerTemp] = useState(() => isoParaDate(dataHojeIso()));
  const [materiaId, setMateriaId] = useState(null);
  const [turmaId, setTurmaId] = useState(null);

  const [questoes, setQuestoes] = useState(() => [criarQuestaoEmBranco()]);
  const [idxEditando, setIdxEditando] = useState(0);
  const [editorTab, setEditorTab] = useState('enunciado');
  const [montagemModo, setMontagemModo] = useState('manual');
  const [qtdSorteio, setQtdSorteio] = useState('10');
  const [bancoLista, setBancoLista] = useState([]);
  const [bancoSelecionados, setBancoSelecionados] = useState([]);
  const [carregandoBancoLista, setCarregandoBancoLista] = useState(false);
  const [buscaBancoSelecao, setBuscaBancoSelecao] = useState('');
  const [provaPdfModal, setProvaPdfModal] = useState(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [gerandoCapa, setGerandoCapa] = useState(false);
  const [abaElaborar, setAbaElaborar] = useState('nova');
  const [mostrarTodasProvasList, setMostrarTodasProvasList] = useState(false);
  const [excluindoId, setExcluindoId] = useState(null);

  // Pré-visualização da prova: dados completos vindos da API e versão escolhida.
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewProva, setPreviewProva] = useState(null);
  const [previewQuestoes, setPreviewQuestoes] = useState([]);
  const [previewVersao, setPreviewVersao] = useState('professor');

  const pidNum = numId(user?.id);
  const pid = Number.isFinite(pidNum) ? pidNum : null;

  const turmasOpcoes = useMemo(() => {
    if (materiaId == null) return [];
    const m = materias.find((x) => mesmoId(x.id, materiaId));
    if (!m || !Array.isArray(m.turmas_ids)) return [];
    const setIds = new Set(m.turmas_ids.map((id) => numId(id)).filter(Number.isFinite));
    return turmasProfessor.filter((t) => setIds.has(numId(t.id)));
  }, [materiaId, materias, turmasProfessor]);

  useEffect(() => {
    const maxIdx = Math.max(0, questoes.length - 1);
    setIdxEditando((prev) => (questoes.length === 0 ? 0 : Math.min(prev, maxIdx)));
  }, [questoes.length]);

  const idxSeguro = Math.min(Math.max(0, idxEditando), Math.max(0, questoes.length - 1));
  const questaoCorrente = questoes[idxSeguro] ?? criarQuestaoEmBranco();

  const provasNaLista = useMemo(() => {
    if (mostrarTodasProvasList) return provasExistentes;
    return provasExistentes.slice(0, 3);
  }, [provasExistentes, mostrarTodasProvasList]);

  const capaPath = useCallback((idProva) => {
    if (!Number.isFinite(pid) || !Number.isFinite(numId(idProva))) return null;
    return `/professor/${pid}/provas/${numId(idProva)}/capa`;
  }, [pid]);

  const abrirCapaNoNavegador = useCallback(
    async (idProva) => {
      const path = capaPath(idProva);
      if (!path) return;
      try {
        const baseUrl = await getApiUrl();
        const url = `${baseUrl.replace(/\/$/, '')}${path}`;
        const supported = await Linking.canOpenURL(url);
        if (supported) await Linking.openURL(url);
        else Alert.alert('Capa', `Abra no navegador:\n${url}`);
      } catch (e) {
        Alert.alert('Capa', e?.message || 'Não foi possível abrir o link.');
      }
    },
    [capaPath],
  );

  const gerarPdfCapaOmR = useCallback(
    async (idProva) => {
      if (!Number.isFinite(pid)) return;
      const idp = numId(idProva);
      if (!Number.isFinite(idp)) return;

      if (Platform.OS === 'web') {
        await abrirCapaNoNavegador(idp);
        setProvaPdfModal(null);
        return;
      }

      setGerandoCapa(true);
      try {
        const baseUrl = await getApiUrl();
        const res = await fetch(`${baseUrl}${capaPath(idp)}`);
        const raw = await res.text();
        const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
        if (!res.ok) {
          let msg = `HTTP ${res.status}`;
          try {
            const j = JSON.parse(raw);
            if (j.message) msg = j.message;
          } catch {
            /* ignore */
          }
          Alert.alert('Capa', msg);
          return;
        }
        if (!ct.includes('text/html')) {
          Alert.alert('Capa', 'Resposta inesperada do servidor (não é HTML).');
          return;
        }

        const printOpts = {
          html: raw,
          width: 595,
          height: 842,
        };
        if (Platform.OS === 'android') {
          printOpts.textZoom = 100;
        }
        if (Platform.OS === 'ios') {
          printOpts.margins = { left: 8, right: 8, top: 8, bottom: 8 };
        }

        let uri;
        try {
          const out = await Print.printToFileAsync(printOpts);
          uri = out?.uri;
        } catch (pe) {
          Alert.alert('Capa', pe?.message || String(pe));
          return;
        }
        if (!uri) {
          Alert.alert('Capa', 'Não foi possível gerar o arquivo.');
          return;
        }

        try {
          const pode = await Sharing.isAvailableAsync();
          if (pode) {
            await Sharing.shareAsync(uri, {
              mimeType: 'application/pdf',
              UTI: Platform.OS === 'ios' ? 'com.adobe.pdf' : undefined,
              dialogTitle: 'Salvar ou compartilhar capa (PDF)',
            });
          } else {
            Alert.alert('Capa gerada', uri);
          }
        } catch (se) {
          Alert.alert('Capa', `PDF criado em:\n${uri}\n\n${se?.message || se}`);
        }
        setProvaPdfModal(null);
      } catch (e) {
        Alert.alert('Capa', e?.message || 'Falha na conexão.');
      } finally {
        setGerandoCapa(false);
      }
    },
    [pid, capaPath, abrirCapaNoNavegador],
  );

  const carregarTudo = useCallback(async () => {
    if (pid == null) return;
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const [resMat, resTur, resProvas] = await Promise.all([
        fetch(`${baseUrl}/professor/${pid}/materias`),
        fetch(`${baseUrl}/professor/${pid}/turmas`),
        fetch(`${baseUrl}/professor/${pid}/provas`),
      ]);
      const jMat = (await lerJsonResposta(resMat)).data || {};
      const jTur = (await lerJsonResposta(resTur)).data || {};
      const jProv = (await lerJsonResposta(resProvas)).data || {};

      setMaterias(jMat.success ? jMat.lista || [] : []);

      const turOk = jTur.success ? jTur.lista : [];
      setTurmasProfessor(turOk);

      if (jProv.success) setProvasExistentes(jProv.lista);
      else setProvasExistentes([]);

      if (!jTur.success || !jProv.success || !jMat.success) {
        const er = [!jMat.success && jMat.message, !jTur.success && jTur.message, !jProv.success && jProv.message].filter(Boolean);
        if (er.length) Alert.alert('Aviso', er[0]);
      }
    } catch {
      Alert.alert('Erro', 'Não foi possível carregar os dados.');
    } finally {
      setLoading(false);
    }
  }, [pid]);

  useEffect(() => {
    carregarTudo();
  }, [carregarTudo]);

  useEffect(() => {
    setTurmaId(null);
    if (turmasOpcoes.length === 1) setTurmaId(turmasOpcoes[0].id);
  }, [turmasOpcoes]);

  useEffect(() => {
    setBancoSelecionados([]);
    setBuscaBancoSelecao('');
  }, [materiaId]);

  const carregarBancoLista = useCallback(async () => {
    const mid = numId(materiaId);
    if (!Number.isFinite(pid) || !Number.isFinite(mid)) {
      setBancoLista([]);
      return;
    }
    setCarregandoBancoLista(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/${pid}/banco-questoes?id_materia=${mid}`);
      const data = await res.json();
      setBancoLista(data.success ? data.lista || [] : []);
      if (!data.success && data.message) Alert.alert('Banco de questões', data.message);
    } catch {
      setBancoLista([]);
      Alert.alert('Erro', 'Não foi possível carregar o banco desta matéria.');
    } finally {
      setCarregandoBancoLista(false);
    }
  }, [pid, materiaId]);

  useEffect(() => {
    if (montagemModo === 'banco_escolha' && materiaId != null) {
      carregarBancoLista();
    }
  }, [montagemModo, materiaId, carregarBancoLista]);

  const palavrasBuscaBanco = useMemo(() => palavrasConsultaBanco(buscaBancoSelecao), [buscaBancoSelecao]);

  const bancoListaFiltrada = useMemo(() => {
    if (palavrasBuscaBanco.length === 0) return bancoLista;
    return bancoLista.filter((it) => itemBancoCorrespondeBusca(it, palavrasBuscaBanco));
  }, [bancoLista, palavrasBuscaBanco]);

  const toggleQuestaoBanco = (idRaw) => {
    const id = numId(idRaw);
    if (!Number.isFinite(id)) return;
    setBancoSelecionados((prev) => {
      const idx = prev.findIndex((x) => mesmoId(x, id));
      if (idx >= 0) return prev.filter((x) => !mesmoId(x, id));
      if (prev.length >= 200) {
        Alert.alert('Limite', 'Máximo de 200 questões por prova.');
        return prev;
      }
      return [...prev, id];
    });
  };

  const limparSelecaoBanco = () => setBancoSelecionados([]);

  const ordemQuestaoBanco = (idRaw) => {
    const id = numId(idRaw);
    const idx = bancoSelecionados.findIndex((x) => mesmoId(x, id));
    return idx >= 0 ? idx + 1 : null;
  };

  const voltarHardware = useCallback(() => {
    if (provaPdfModal) {
      setProvaPdfModal(null);
      return true;
    }
    if (showDatePicker) {
      setShowDatePicker(false);
      return true;
    }
    onBack();
    return true;
  }, [provaPdfModal, showDatePicker, onBack]);

  useHardwareBack(voltarHardware);

  const atualizarQuestao = (patch) => {
    setQuestoes((prev) =>
      prev.map((q, i) => {
        if (i !== idxEditando) return q;
        return { ...q, ...patch(q) };
      }),
    );
  };

  const setEnunciado = (texto) =>
    atualizarQuestao(() => ({ enunciado: texto }));

  const setOpcaoTexto = (letra, texto) =>
    atualizarQuestao((q) => ({
      alternativas: { ...q.alternativas, [letra]: texto },
    }));

  const setGabarito = (letra) => atualizarQuestao(() => ({ alternativa_correta: letra }));

  const setAlturaImagem = (chave) => atualizarQuestao(() => ({ imagem_altura: chave }));
  const removerImagem = () => atualizarQuestao(() => ({ imagem: null }));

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
      atualizarQuestao(() => ({ imagem: dataUrl }));
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha ao abrir a galeria.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idxEditando]);

  const selecionarIndiceQuestao = (i) => {
    setIdxEditando(i);
    setEditorTab('enunciado');
  };

  const adicionarQuestao = () => {
    if (!questaoCompleta(questaoCorrente)) {
      Alert.alert('Atenção', 'Finalize a questão atual (enunciado, alternativas e gabarito) antes de adicionar outra.');
      return;
    }
    setQuestoes((prev) => {
      const next = [...prev, criarQuestaoEmBranco()];
      setIdxEditando(next.length - 1);
      setEditorTab('enunciado');
      return next;
    });
  };

  const removerQuestao = (index) => {
    if (questoes.length <= 1) return;
    Alert.alert(
      'Remover questão',
      `Confirma excluir a questão ${index + 1} desta lista?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Remover',
          style: 'destructive',
          onPress: () => {
            const next = questoes.filter((_, i) => i !== index);
            setQuestoes(next);
            setIdxEditando((was) => {
              if (index < was) return was - 1;
              if (index === was) return Math.max(0, Math.min(was, next.length - 1));
              return was;
            });
          },
        },
      ],
    );
  };

  const irProximaEtapa = () => {
    if (!(questaoCorrente.enunciado || '').trim()) {
      Alert.alert('Enunciado', 'Digite o comando ou enunciado da questão nesta primeira etapa.');
      return;
    }
    setEditorTab('alternativas');
  };

  const irGabarito = () => {
    const faltam = LETRAS.filter((L) => !(questaoCorrente.alternativas[L] || '').trim());
    if (faltam.length) {
      Alert.alert('Alternativas', `Preencha o texto das opções ${faltam.join(', ')}.`);
      return;
    }
    setEditorTab('gabarito');
  };

  const etapaIdx = editorTab === 'enunciado' ? 0 : editorTab === 'alternativas' ? 1 : 2;

  const resetDataProvaHoje = () => {
    const iso = dataHojeIso();
    setDataProvaIso(iso);
    setDataProvaInput(isoParaDataBr(iso));
    setDatePickerTemp(isoParaDate(iso));
  };

  const onDataProvaInputChange = (text) => {
    const masked = mascararDataBrInput(text);
    setDataProvaInput(masked);
    const iso = dataBrParaIso(masked);
    if (iso) {
      setDataProvaIso(iso);
      setDatePickerTemp(isoParaDate(iso));
    } else {
      setDataProvaIso('');
    }
  };

  const abrirCalendarioDataProva = () => {
    const baseIso = validarDataProvaIso(dataProvaIso) ? dataProvaIso : dataHojeIso();
    setDatePickerTemp(isoParaDate(baseIso));
    setShowDatePicker(true);
  };

  const onDataProvaPickerChange = (event, selectedDate) => {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
      if (event.type === 'dismissed' || !selectedDate) return;
      const iso = dateParaIso(selectedDate);
      setDataProvaIso(iso);
      setDataProvaInput(isoParaDataBr(iso));
      setDatePickerTemp(selectedDate);
      return;
    }
    if (selectedDate) setDatePickerTemp(selectedDate);
  };

  const confirmarDataProvaIos = () => {
    const iso = dateParaIso(datePickerTemp);
    setDataProvaIso(iso);
    setDataProvaInput(isoParaDataBr(iso));
    setShowDatePicker(false);
  };

  const enviarProva = async () => {
    const t = titulo.trim();
    const mid = numId(materiaId);
    const tid = numId(turmaId);
    if (!t || materiaId == null || turmaId == null || !Number.isFinite(mid) || !Number.isFinite(tid)) {
      Alert.alert('Atenção', 'Escolha a matéria, a turma (compatível entre si) e o título da prova.');
      return;
    }
    if (!Number.isFinite(pid)) {
      Alert.alert('Sessão', 'Faça login novamente.');
      return;
    }
    if (!validarDataProvaIso(dataProvaIso)) {
      Alert.alert('Atenção', 'Informe a data da prova no formato DD-MM-AAAA (ex.: 28-05-2026).');
      return;
    }
    const incompletas = questoes.filter((q) => !questaoCompleta(q));
    if (incompletas.length) {
      Alert.alert(
        'Questões incompletas',
        'Toda questão precisa ter enunciado, as cinco alternativas escritas e o gabarito marcado.',
      );
      return;
    }
    const dups = indicesQuestoesDuplicadas(questoes);
    if (dups.length) {
      Alert.alert(
        'Questões repetidas',
        `As questões ${dups.map((i) => i + 1).join(', ')} são iguais (mesmo enunciado e alternativas). Remova ou altere a duplicata antes de salvar.`,
      );
      return;
    }

    setSaving(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/provas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_professor: pid,
          id_materia: mid,
          id_turma: tid,
          titulo: t,
          data_prova: dataProvaIso.trim(),
          questoes: questoes.map((q) => ({
            enunciado: q.enunciado.trim(),
            alternativa_correta: (q.alternativa_correta || 'A').toUpperCase().trim(),
            alternativas: LETRAS.reduce((acc, L) => {
              acc[L] = (q.alternativas[L] || '').trim();
              return acc;
            }, {}),
            imagem: q.imagem || null,
            imagem_altura: q.imagem ? (q.imagem_altura || 'media') : null,
          })),
        }),
      });

      const raw = await res.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        Alert.alert(
          'Resposta inválida',
          `Servidor não retornou JSON (HTTP ${res.status}). Reinicie a API ou confira o IP em api.js.\n${raw.slice(0, 280)}`,
        );
        return;
      }

      if (data.success && res.ok) {
        const idNova = data.id_prova;
        const botoes = [];
        if (Number.isFinite(numId(idNova))) {
          botoes.push({
            text: 'Capa OMR (folha resposta)',
            onPress: () => {
              gerarPdfCapaOmR(idNova);
            },
          });
        }
        botoes.push({ text: 'OK' });
        Alert.alert('Sucesso', data.message || 'Prova criada.', botoes);
        setTitulo('');
        resetDataProvaHoje();
        setMateriaId(null);
        setTurmaId(null);
        setQuestoes([criarQuestaoEmBranco()]);
        setIdxEditando(0);
        setEditorTab('enunciado');
        await carregarTudo();
      } else {
        const msg =
          data.message ||
          (res.status ? `Servidor HTTP ${res.status}` : '') ||
          'Tente novamente.';
        Alert.alert('Não foi possível salvar', msg);
      }
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha na conexão com o servidor.');
    } finally {
      setSaving(false);
    }
  };

  const enviarProvaAleatoria = async () => {
    const t = titulo.trim();
    const mid = numId(materiaId);
    const tid = numId(turmaId);
    const n = parseInt(String(qtdSorteio).trim(), 10);
    if (!t || materiaId == null || turmaId == null || !Number.isFinite(mid) || !Number.isFinite(tid)) {
      Alert.alert('Atenção', 'Escolha a matéria, a turma e o título da prova.');
      return;
    }
    if (!Number.isFinite(pid)) {
      Alert.alert('Sessão', 'Faça login novamente.');
      return;
    }
    if (!validarDataProvaIso(dataProvaIso)) {
      Alert.alert('Atenção', 'Informe a data da prova no formato DD-MM-AAAA (ex.: 28-05-2026).');
      return;
    }
    if (!Number.isFinite(n) || n < 1 || n > 200) {
      Alert.alert('Quantidade', 'Informe um número entre 1 e 200 de questões a sortear.');
      return;
    }

    setSaving(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/provas/aleatoria`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_professor: pid,
          id_materia: mid,
          id_turma: tid,
          titulo: t,
          data_prova: dataProvaIso.trim(),
          quantidade_questoes: n,
        }),
      });
      const raw = await res.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        Alert.alert(
          'Resposta inválida',
          `Servidor não retornou JSON (HTTP ${res.status}). Reinicie a API ou confira o IP em api.js.\n${raw.slice(0, 280)}`,
        );
        return;
      }
      if (data.success && res.ok) {
        const idNova = data.id_prova;
        const botoes = [];
        if (Number.isFinite(numId(idNova))) {
          botoes.push({
            text: 'Capa OMR (folha resposta)',
            onPress: () => {
              gerarPdfCapaOmR(idNova);
            },
          });
        }
        botoes.push({ text: 'OK' });
        Alert.alert('Sucesso', data.message || 'Prova criada.', botoes);
        setTitulo('');
        resetDataProvaHoje();
        setMateriaId(null);
        setTurmaId(null);
        setQuestoes([criarQuestaoEmBranco()]);
        setIdxEditando(0);
        setEditorTab('enunciado');
        await carregarTudo();
      } else {
        const msg =
          data.message ||
          (res.status ? `Servidor HTTP ${res.status}` : '') ||
          'Tente novamente.';
        Alert.alert('Não foi possível gerar a prova', msg);
      }
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha na conexão com o servidor.');
    } finally {
      setSaving(false);
    }
  };

  const enviarProvaBancoSelecionada = async () => {
    const t = titulo.trim();
    const mid = numId(materiaId);
    const tid = numId(turmaId);
    if (!t || materiaId == null || turmaId == null || !Number.isFinite(mid) || !Number.isFinite(tid)) {
      Alert.alert('Atenção', 'Escolha a matéria, a turma e o título da prova.');
      return;
    }
    if (!Number.isFinite(pid)) {
      Alert.alert('Sessão', 'Faça login novamente.');
      return;
    }
    if (!validarDataProvaIso(dataProvaIso)) {
      Alert.alert('Atenção', 'Informe a data da prova no formato DD-MM-AAAA (ex.: 28-05-2026).');
      return;
    }
    if (bancoSelecionados.length < 1) {
      Alert.alert('Seleção', 'Marque ao menos uma questão do banco para montar a prova.');
      return;
    }

    setSaving(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/provas/banco-selecionada`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_professor: pid,
          id_materia: mid,
          id_turma: tid,
          titulo: t,
          data_prova: dataProvaIso.trim(),
          ids_questoes_banco: bancoSelecionados,
        }),
      });
      const raw = await res.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        Alert.alert(
          'Resposta inválida',
          `Servidor não retornou JSON (HTTP ${res.status}). Reinicie a API ou confira o IP em api.js.\n${raw.slice(0, 280)}`,
        );
        return;
      }
      if (data.success && res.ok) {
        const idNova = data.id_prova;
        const botoes = [];
        if (Number.isFinite(numId(idNova))) {
          botoes.push({
            text: 'Capa OMR (folha resposta)',
            onPress: () => {
              gerarPdfCapaOmR(idNova);
            },
          });
        }
        botoes.push({ text: 'OK' });
        Alert.alert('Sucesso', data.message || 'Prova criada.', botoes);
        setTitulo('');
        resetDataProvaHoje();
        setMateriaId(null);
        setTurmaId(null);
        setQuestoes([criarQuestaoEmBranco()]);
        setBancoSelecionados([]);
        setBuscaBancoSelecao('');
        setIdxEditando(0);
        setEditorTab('enunciado');
        await carregarTudo();
      } else {
        const msg =
          data.message ||
          (res.status ? `Servidor HTTP ${res.status}` : '') ||
          'Tente novamente.';
        Alert.alert('Não foi possível criar a prova', msg);
      }
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha na conexão com o servidor.');
    } finally {
      setSaving(false);
    }
  };

  const fmtData = (d) => {
    if (!d) return '';
    try {
      const x = new Date(d);
      return x.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    } catch {
      return String(d);
    }
  };

  const excluirProva = (p) => {
    if (!Number.isFinite(pid)) return;
    Alert.alert(
      'Excluir prova',
      `Remover permanentemente "${p.titulo}"? As questões desta prova também serão apagadas.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            const idp = numId(p.id);
            if (!Number.isFinite(idp)) return;
            setExcluindoId(p.id);
            try {
              const baseUrl = await getApiUrl();
              const res = await fetch(`${baseUrl}/professor/${pid}/provas/${idp}`, { method: 'DELETE' });
              const raw = await res.text();
              let data = {};
              try {
                const limpo = raw.replace(/^\uFEFF/, '').trim();
                data = limpo ? JSON.parse(limpo) : {};
              } catch {
                Alert.alert('Erro', 'Resposta inválida do servidor ao excluir.');
                return;
              }
              if (res.ok && data.success) {
                if (provaPdfModal && numId(provaPdfModal.id) === idp) setProvaPdfModal(null);
                setMostrarTodasProvasList(false);
                await carregarTudo();
              } else {
                Alert.alert('Não foi possível excluir', data.message || `HTTP ${res.status}`);
              }
            } catch (e) {
              Alert.alert('Erro', e?.message || 'Falha na conexão.');
            } finally {
              setExcluindoId(null);
            }
          },
        },
      ],
    );
  };

  const carregarPreview = useCallback(
    async (prova) => {
      if (!prova || !Number.isFinite(pid)) return;
      const idProva = numId(prova.id);
      if (!Number.isFinite(idProva)) return;
      setPreviewLoading(true);
      setPreviewProva(null);
      setPreviewQuestoes([]);
      try {
        const baseUrl = await getApiUrl();
        const res = await fetch(`${baseUrl}/professor/${pid}/provas/${idProva}`);
        const raw = await res.text();
        let data = {};
        try {
          const limpo = raw.replace(/^\uFEFF/, '').trim();
          data = limpo ? JSON.parse(limpo) : {};
        } catch {
          const amostra = raw.replace(/^\uFEFF/, '').trim().slice(0, 220);
          Alert.alert(
            'Pré-visualização',
            `Resposta inválida do servidor (HTTP ${res.status}).\n\n${amostra || '(vazio)'}`,
          );
          setProvaPdfModal(null);
          return;
        }
        if (!res.ok || !data.success) {
          Alert.alert('Pré-visualização', data.message || `HTTP ${res.status}`);
          setProvaPdfModal(null);
          return;
        }
        setPreviewProva(data.prova || prova);
        setPreviewQuestoes(Array.isArray(data.questoes) ? data.questoes : []);
      } catch (e) {
        Alert.alert('Pré-visualização', e?.message || 'Falha na conexão.');
        setProvaPdfModal(null);
      } finally {
        setPreviewLoading(false);
      }
    },
    [pid],
  );

  const abrirPreviewProva = useCallback(
    (prova) => {
      setProvaPdfModal(prova);
      setPreviewVersao('professor');
      carregarPreview(prova);
    },
    [carregarPreview],
  );

  const fecharPreview = () => {
    if (gerandoPdf || gerandoCapa) return;
    setProvaPdfModal(null);
    setPreviewProva(null);
    setPreviewQuestoes([]);
    setPreviewLoading(false);
  };

  const gerarPdfProvaCompleto = async (versao) => {
    if (!provaPdfModal || !Number.isFinite(pid)) return;
    const idProva = numId(provaPdfModal.id);
    if (!Number.isFinite(idProva)) return;

    if (Platform.OS === 'web') {
      try {
        const baseUrl = await getApiUrl();
        const url = `${baseUrl.replace(/\/$/, '')}/professor/${pid}/provas/${idProva}/pdf-completo?versao=${pdfVersaoQuery(versao)}`;
        const supported = await Linking.canOpenURL(url);
        if (supported) await Linking.openURL(url);
        else Alert.alert('PDF', `Abra no navegador:\n${url}`);
      } catch (e) {
        Alert.alert('PDF', e?.message || 'Falha ao abrir o link.');
      }
      return;
    }

    setGerandoPdf(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(
        `${baseUrl}/professor/${pid}/provas/${idProva}/pdf-completo?versao=${pdfVersaoQuery(versao)}`,
      );
      const raw = await res.text();
      const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const j = JSON.parse(raw);
          if (j.message) msg = j.message;
        } catch {
          /* ignore */
        }
        Alert.alert('PDF', msg);
        return;
      }
      if (!ct.includes('text/html')) {
        Alert.alert('PDF', 'Resposta inesperada do servidor (não é HTML).');
        return;
      }

      const printOpts = {
        html: raw,
        width: 595,
        height: 842,
      };
      if (Platform.OS === 'android') {
        printOpts.textZoom = 100;
      }
      if (Platform.OS === 'ios') {
        printOpts.margins = { left: 8, right: 8, top: 8, bottom: 8 };
      }

      let uri;
      try {
        const out = await Print.printToFileAsync(printOpts);
        uri = out?.uri;
      } catch (pe) {
        const msg = pe?.message || String(pe);
        Alert.alert('Falha ao gerar PDF', msg);
        return;
      }
      if (!uri) {
        Alert.alert('PDF', 'O gerador não devolveu o caminho do arquivo.');
        return;
      }

      const tituloPdf = previewProva?.titulo || provaPdfModal?.titulo || 'Prova';
      try {
        uri = await prepararPdfParaCompartilhar(uri, nomePdfProva(tituloPdf));
      } catch {
        /* mantém URI original se falhar a cópia */
      }

      try {
        const pode = await Sharing.isAvailableAsync();
        if (pode) {
          await Sharing.shareAsync(uri, {
            mimeType: 'application/pdf',
            UTI: Platform.OS === 'ios' ? 'com.adobe.pdf' : undefined,
            dialogTitle:
              versao === 'professor'
                ? 'Salvar ou compartilhar PDF (com gabarito na capa)'
                : versao === 'professor_sem_capa'
                  ? 'Salvar ou compartilhar PDF (referência — capa em branco)'
                  : 'Salvar ou compartilhar PDF (sem gabarito — prova)',
          });
        } else {
          Alert.alert('PDF gerado', uri);
        }
      } catch (se) {
        Alert.alert('PDF', `Arquivo:\n${uri}\n\n${se?.message || se}`);
      }
    } catch (e) {
      Alert.alert('PDF', e?.message || 'Falha inesperada.');
    } finally {
      setGerandoPdf(false);
    }
  };

  if (pid == null || !Number.isFinite(pid)) {
    return (
      <View style={styles.centered}>
        <Text style={styles.muted}>Sessão inválida. Faça login novamente.</Text>
      </View>
    );
  }

  const renderPainelEtapa = () => {
    if (editorTab === 'enunciado') {
      const alturaPx = alturaParaPx(questaoCorrente.imagem_altura);
      return (
        <>
          <Text style={styles.etapaTitulo}>1 — Elabore o enunciado</Text>
          <Text style={styles.etapaAjuda}>Descreva o comando avaliativo. Depois você preenche alternativas e marca a correta.</Text>
          <TextInput
            style={[styles.input, styles.textAreaGrande]}
            placeholder="Ex.: Assinale a alternativa que apresenta corretamente o conceito de…"
            placeholderTextColor="#999"
            multiline
            textAlignVertical="top"
            value={questaoCorrente.enunciado}
            onChangeText={setEnunciado}
          />

          <View style={styles.imgBlocoTituloLinha}>
            <MaterialCommunityIcons name="image-outline" size={18} color={blueTheme.secondary} />
            <Text style={styles.imgBlocoTitulo}>Imagem da questão (opcional)</Text>
          </View>
          <Text style={styles.imgBlocoAjuda}>
            Anexe uma figura ou esquema. Escolha o tamanho de exibição para a imagem não ficar enorme na prova.
          </Text>

          {questaoCorrente.imagem ? (
            <View style={styles.imgPreviewWrap}>
              <Image
                source={{ uri: uriImagemQuestao(questaoCorrente.imagem) || questaoCorrente.imagem }}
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
              const sel = questaoCorrente.imagem_altura === a.key;
              return (
                <TouchableOpacity
                  key={a.key}
                  style={[styles.alturaChip, sel && styles.alturaChipSel]}
                  onPress={() => setAlturaImagem(a.key)}
                  activeOpacity={0.85}
                  disabled={!questaoCorrente.imagem}
                >
                  <Text
                    style={[
                      styles.alturaChipTit,
                      sel && styles.alturaChipTitSel,
                      !questaoCorrente.imagem && styles.alturaChipDis,
                    ]}
                  >
                    {a.label}
                  </Text>
                  <Text style={[styles.alturaChipSub, !questaoCorrente.imagem && styles.alturaChipDis]}>{a.subtitulo}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <AppButton title="Continuar para alternativas" variant="outline" iconRight="arrow-right" color="#3949AB" onPress={irProximaEtapa} style={{ marginTop: 14 }} />
        </>
      );
    }

    if (editorTab === 'alternativas') {
      return (
        <>
          <Text style={styles.etapaTitulo}>2 — Redija as alternativas</Text>
          <Text style={styles.etapaAjuda}>Cada opção será exibida com a letra (A–E) na folha ou no app do aluno.</Text>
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
                value={questaoCorrente.alternativas[letra]}
                onChangeText={(txt) => setOpcaoTexto(letra, txt)}
              />
            </View>
          ))}
          <View style={styles.rowBtnsInferior}>
            <AppButton title="Voltar ao enunciado" variant="ghost" icon="chevron-left" color="#3949AB" onPress={() => setEditorTab('enunciado')} fullWidth={false} />
          </View>
          <AppButton title="Continuar para o gabarito" variant="outline" iconRight="arrow-right" color="#3949AB" onPress={irGabarito} style={{ marginTop: 14 }} />
        </>
      );
    }

    /* gabarito */
    return (
      <>
        <Text style={styles.etapaTitulo}>3 — Escolha a alternativa correta</Text>
        <Text style={styles.etapaAjuda}>Toque na opção correspondente ao gabarito oficial desta questão.</Text>
        <View style={styles.enunciadoResumoCaixa}>
          <Text style={styles.enunciadoResumoTit}>Enunciado</Text>
          <Text style={styles.enunciadoResumoTxt}>{resumoLinha(questaoCorrente.enunciado, 220)}</Text>
        </View>
        <View style={styles.gabaritoLista}>
          {LETRAS.map((letra) => {
            const marcada = questaoCorrente.alternativa_correta === letra;
            const txt = questaoCorrente.alternativas[letra];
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
        <AppButton title="Revisar alternativas" variant="ghost" icon="chevron-left" color="#3949AB" onPress={() => setEditorTab('alternativas')} fullWidth={false} />
      </>
    );
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor={blueTheme.primary} />

        <View style={[styles.header, { backgroundColor: blueTheme.primary , paddingTop: headerPadTop }]}>
          <TouchableOpacity onPress={onBack} style={styles.headerBtn} accessibilityLabel="Voltar">
            <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Provas objetivas</Text>
          <View style={{ width: 44 }} />
        </View>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={blueTheme.secondary} />
            <Text style={styles.loadingTxt}>Carregando…</Text>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <View style={styles.abaBar}>
              <TouchableOpacity
                style={[styles.abaCel, abaElaborar === 'nova' && styles.abaCelAtiva]}
                onPress={() => setAbaElaborar('nova')}
                activeOpacity={0.9}
              >
                <MaterialCommunityIcons
                  name="file-document-plus-outline"
                  size={20}
                  color={abaElaborar === 'nova' ? '#1A237E' : '#757575'}
                  style={{ marginRight: 6 }}
                />
                <Text style={[styles.abaCelTxt, abaElaborar === 'nova' && styles.abaCelTxtAtiva]}>Nova prova</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.abaCel, abaElaborar === 'minhas' && styles.abaCelAtiva]}
                onPress={() => setAbaElaborar('minhas')}
                activeOpacity={0.9}
              >
                <MaterialCommunityIcons
                  name="format-list-bulleted"
                  size={20}
                  color={abaElaborar === 'minhas' ? '#1A237E' : '#757575'}
                  style={{ marginRight: 6 }}
                />
                <Text style={[styles.abaCelTxt, abaElaborar === 'minhas' && styles.abaCelTxtAtiva]}>Minhas provas</Text>
              </TouchableOpacity>
            </View>
            {abaElaborar === 'nova' ? (
              <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
            {materias.length === 0 && (
              <Text style={styles.banner}>
                Nenhuma matéria vinculada ao seu cadastro. Peça ao administrador para incluir suas disciplinas.
              </Text>
            )}

            {turmasProfessor.length === 0 && materias.length > 0 && (
              <Text style={styles.banner}>
                Você ainda não possui turmas atribuídas. O administrador precisa vinculá-lo a turmas.
              </Text>
            )}

            <Text style={[styles.sectionHeading, { marginTop: 4 }]}>Dados da prova</Text>
            <Text style={styles.label}>Título</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex.: Avaliação 1 — UniCheck"
              placeholderTextColor="#999"
              value={titulo}
              onChangeText={setTitulo}
            />

            <Text style={styles.label}>Data da prova</Text>
            <View style={styles.dataProvaRow}>
              <TextInput
                style={[styles.input, styles.dataProvaInput]}
                placeholder="DD-MM-AAAA"
                placeholderTextColor="#999"
                value={dataProvaInput}
                onChangeText={onDataProvaInputChange}
                autoCapitalize="none"
                keyboardType="numeric"
                maxLength={10}
              />
              <TouchableOpacity
                style={styles.dataProvaCalBtn}
                onPress={abrirCalendarioDataProva}
                accessibilityLabel="Selecionar data no calendário"
                activeOpacity={0.85}
              >
                <MaterialCommunityIcons name="calendar" size={24} color="#3949AB" />
              </TouchableOpacity>
            </View>
            <Text style={styles.hint}>Dia da avaliação — aparece na capa OMR (formato DD-MM-AAAA).</Text>

            {showDatePicker && Platform.OS === 'android' && (
              <DateTimePicker
                value={datePickerTemp}
                mode="date"
                display="default"
                onChange={onDataProvaPickerChange}
              />
            )}

            {showDatePicker && Platform.OS === 'ios' && (
              <Modal transparent animationType="slide" visible={showDatePicker}>
                <View style={styles.datePickerOverlay}>
                  <View style={styles.datePickerSheet}>
                    <View style={styles.datePickerBar}>
                      <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                        <Text style={styles.datePickerCancel}>Cancelar</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={confirmarDataProvaIos}>
                        <Text style={styles.datePickerOk}>Confirmar</Text>
                      </TouchableOpacity>
                    </View>
                    <DateTimePicker
                      value={datePickerTemp}
                      mode="date"
                      display="spinner"
                      onChange={onDataProvaPickerChange}
                      locale="pt-BR"
                    />
                  </View>
                </View>
              </Modal>
            )}

            <Text style={styles.label}>Matéria</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
              {materias.map((m) => {
                const sel = mesmoId(materiaId, m.id);
                return (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.chip, sel && styles.chipSelected]}
                    onPress={() => setMateriaId(m.id)}
                  >
                    <Text style={[styles.chipTxt, sel && styles.chipTxtSelected]}>{m.nome_materia}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.label}>Turma</Text>
            {turmasOpcoes.length === 0 ? (
              <Text style={styles.hint}>{materiaId ? 'Escolha outra matéria ou revise vínculos de turmas.' : 'Primeiro escolha a matéria.'}</Text>
            ) : (
              turmasOpcoes.map((tuma) => {
                const sel = mesmoId(turmaId, tuma.id);
                return (
                  <TouchableOpacity
                    key={tuma.id}
                    style={[styles.turmaRow, sel && styles.turmaRowSelected]}
                    onPress={() => setTurmaId(tuma.id)}
                  >
                    <Text style={[styles.turmaNome, sel && styles.turmaNomeSelected]}>{tuma.nome_turma}</Text>
                    <Text style={styles.turno}>{tuma.periodo}</Text>
                  </TouchableOpacity>
                );
              })
            )}

            <Text style={[styles.sectionHeading, { marginTop: 24 }]}>Como montar a prova</Text>
            <View style={styles.modoRow}>
              <TouchableOpacity
                style={[styles.modoChip, montagemModo === 'manual' && styles.modoChipSel]}
                onPress={() => setMontagemModo('manual')}
                activeOpacity={0.9}
              >
                <MaterialCommunityIcons
                  name="pencil-outline"
                  size={22}
                  color={montagemModo === 'manual' ? blueTheme.primary : '#9E9E9E'}
                />
                <Text style={[styles.modoChipTit, montagemModo === 'manual' && styles.modoChipTitSel]}>Manual</Text>
                <Text style={styles.modoChipSub}>Você redige cada questão nesta tela.</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modoChip, montagemModo === 'banco_escolha' && styles.modoChipSel]}
                onPress={() => setMontagemModo('banco_escolha')}
                activeOpacity={0.9}
              >
                <MaterialCommunityIcons
                  name="checkbox-multiple-marked-outline"
                  size={22}
                  color={montagemModo === 'banco_escolha' ? blueTheme.primary : '#9E9E9E'}
                />
                <Text style={[styles.modoChipTit, montagemModo === 'banco_escolha' && styles.modoChipTitSel]}>
                  Selecionar do banco
                </Text>
                <Text style={styles.modoChipSub}>Escolha questões já cadastradas na matéria.</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modoChip, montagemModo === 'sorteio' && styles.modoChipSel]}
                onPress={() => setMontagemModo('sorteio')}
                activeOpacity={0.9}
              >
                <MaterialCommunityIcons
                  name="shuffle-variant"
                  size={22}
                  color={montagemModo === 'sorteio' ? blueTheme.primary : '#9E9E9E'}
                />
                <Text style={[styles.modoChipTit, montagemModo === 'sorteio' && styles.modoChipTitSel]}>Do banco</Text>
                <Text style={styles.modoChipSub}>Sorteio aleatório automático (sem repetir).</Text>
              </TouchableOpacity>
            </View>

            {montagemModo === 'sorteio' ? (
              <>
                <Text style={[styles.sectionHeading, { marginTop: 8 }]}>Sorteio</Text>
                <Text style={styles.hint}>
                  O sistema escolhe questões aleatórias entre todas as que existem no banco desta matéria (de qualquer professor).
                  Cadastre mais em &quot;Banco de Questões&quot; no menu principal.
                </Text>
                <Text style={styles.label}>Quantidade de questões</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ex.: 10"
                  placeholderTextColor="#999"
                  keyboardType="number-pad"
                  value={qtdSorteio}
                  onChangeText={setQtdSorteio}
                />
              </>
            ) : montagemModo === 'banco_escolha' ? (
              <>
                <Text style={[styles.sectionHeading, { marginTop: 8 }]}>Questões do banco</Text>
                {!materiaId ? (
                  <Text style={styles.hint}>Escolha a matéria acima para listar as questões disponíveis.</Text>
                ) : (
                  <>
                    <Text style={styles.hint}>
                      Toque para marcar/desmarcar. A ordem de seleção define a ordem na prova (Q1, Q2…). Cadastre novas
                      questões em &quot;Banco de Questões&quot; no menu principal.
                    </Text>
                    <View style={styles.bancoSelResumo}>
                      <Text style={styles.bancoSelResumoTxt}>
                        {bancoSelecionados.length} selecionada(s)
                        {bancoLista.length > 0 ? ` · ${bancoLista.length} no banco desta matéria` : ''}
                      </Text>
                      {bancoSelecionados.length > 0 ? (
                        <TouchableOpacity onPress={limparSelecaoBanco} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                          <Text style={styles.bancoSelLimpar}>Limpar</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    {bancoSelecionados.length > 0 ? (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bancoOrdemWrap}>
                        {bancoSelecionados.map((idQ, idx) => {
                          const item = bancoLista.find((b) => mesmoId(b.id, idQ));
                          return (
                            <View key={`sel-${idQ}`} style={styles.bancoOrdemChip}>
                              <Text style={styles.bancoOrdemNum}>Q{idx + 1}</Text>
                              <Text style={styles.bancoOrdemEnun} numberOfLines={2}>
                                {resumoLinha(item?.enunciado, 48)}
                              </Text>
                            </View>
                          );
                        })}
                      </ScrollView>
                    ) : null}
                    <View style={styles.buscaBancoLinha}>
                      <MaterialCommunityIcons name="magnify" size={22} color="#9E9E9E" />
                      <TextInput
                        style={styles.buscaBancoInput}
                        value={buscaBancoSelecao}
                        onChangeText={setBuscaBancoSelecao}
                        placeholder="Pesquisar enunciado, autor ou nº da questão…"
                        placeholderTextColor="#9E9E9E"
                        autoCorrect={false}
                        autoCapitalize="none"
                      />
                      {buscaBancoSelecao.length > 0 ? (
                        <TouchableOpacity onPress={() => setBuscaBancoSelecao('')}>
                          <MaterialCommunityIcons name="close-circle" size={22} color="#BDBDBD" />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    {carregandoBancoLista ? (
                      <ActivityIndicator style={{ marginVertical: 24 }} color={blueTheme.secondary} />
                    ) : bancoLista.length === 0 ? (
                      <Text style={styles.emptyList}>
                        Nenhuma questão no banco desta matéria. Cadastre em Banco de Questões.
                      </Text>
                    ) : bancoListaFiltrada.length === 0 ? (
                      <Text style={styles.emptyList}>Nenhuma questão coincide com a pesquisa.</Text>
                    ) : (
                      bancoListaFiltrada.slice(0, 50).map((item) => {
                        const ordem = ordemQuestaoBanco(item.id);
                        const marcada = ordem != null;
                        return (
                          <TouchableOpacity
                            key={item.id}
                            style={[styles.bancoSelItem, marcada && styles.bancoSelItemMarcada]}
                            onPress={() => toggleQuestaoBanco(item.id)}
                            activeOpacity={0.85}
                          >
                            <View style={[styles.bancoSelCheck, marcada && styles.bancoSelCheckMarcada]}>
                              {marcada ? (
                                <Text style={styles.bancoSelCheckNum}>{ordem}</Text>
                              ) : (
                                <MaterialCommunityIcons name="checkbox-blank-outline" size={22} color="#BDBDBD" />
                              )}
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={styles.bancoSelEnun} numberOfLines={3}>
                                {resumoLinha(item.enunciado, 160)}
                              </Text>
                              <Text style={styles.bancoSelMeta}>
                                #{item.id} · {item.nome_criador || 'Professor'} · gabarito{' '}
                                {String(item.alternativa_correta || '?').toUpperCase().charAt(0)}
                                {temImagemQuestao(item) ? ' · com figura' : ''}
                              </Text>
                            </View>
                          </TouchableOpacity>
                        );
                      })
                    )}
                    {bancoListaFiltrada.length > 50 ? (
                      <Text style={styles.hint}>Mostrando 50 de {bancoListaFiltrada.length} resultados. Refine a pesquisa.</Text>
                    ) : null}
                  </>
                )}
              </>
            ) : (
              <>
                <Text style={[styles.sectionHeading, { marginTop: 8 }]}>Montar questões</Text>
                <Text style={styles.hint}>
                  Use as três etapas: enunciado, depois as alternativas e, por fim, o gabarito. Você pode trocar de aba a qualquer
                  momento.
                </Text>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.qChipsWrap}>
                  {questoes.map((q, idx) => {
                    const sel = idx === idxEditando;
                    const ok = questaoCompleta(q);
                    return (
                      <TouchableOpacity
                        key={`q-chip-${idx}`}
                        style={[styles.qChip, sel && styles.qChipSel]}
                        onPress={() => selecionarIndiceQuestao(idx)}
                      >
                        <Text style={[styles.qChipTxt, sel && styles.qChipTxtSel]}>{`Q${idx + 1}`}</Text>
                        <MaterialCommunityIcons
                          name={ok ? 'check-circle' : 'circle-outline'}
                          size={18}
                          color={ok ? '#2E7D32' : '#9E9E9E'}
                        />
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity style={styles.qChipNovo} onPress={adicionarQuestao}>
                    <MaterialCommunityIcons name="plus" size={20} color="#FFF" />
                    <Text style={styles.qChipNovoTxt}>Nova</Text>
                  </TouchableOpacity>
                </ScrollView>

                {questoes.length > 1 && (
                  <TouchableOpacity style={styles.btnRemEsta} onPress={() => removerQuestao(idxEditando)}>
                    <MaterialCommunityIcons name="delete-outline" size={22} color="#c62828" />
                    <Text style={styles.btnRemEstaTxt}>Remover esta questão</Text>
                  </TouchableOpacity>
                )}

                <Text style={[styles.miniProgresso]}>{`Etapa ${etapaIdx + 1} de 3`}</Text>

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
              </>
            )}

            <TouchableOpacity
              style={[styles.primaryBtn, saving && styles.primaryBtnDisabled]}
              onPress={
                montagemModo === 'manual'
                  ? enviarProva
                  : montagemModo === 'banco_escolha'
                    ? enviarProvaBancoSelecionada
                    : enviarProvaAleatoria
              }
              disabled={saving || materias.length === 0}
            >
              {saving ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.primaryBtnTxt}>
                  {montagemModo === 'manual'
                    ? 'Salvar prova inteira'
                    : montagemModo === 'banco_escolha'
                      ? `Criar prova (${bancoSelecionados.length} questão(ões))`
                      : 'Gerar prova aleatória'}
                </Text>
              )}
            </TouchableOpacity>
              </ScrollView>
            ) : (
              <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
                {materias.length === 0 && (
                  <Text style={styles.banner}>
                    Nenhuma matéria vinculada ao seu cadastro. Peça ao administrador para incluir suas disciplinas.
                  </Text>
                )}
                {turmasProfessor.length === 0 && materias.length > 0 && (
                  <Text style={styles.banner}>
                    Você ainda não possui turmas atribuídas. O administrador precisa vinculá-lo a turmas.
                  </Text>
                )}
                <Text style={styles.sectionHeading}>Suas provas</Text>
                <Text style={styles.hint}>
                  Por padrão aparecem as <Text style={{ fontWeight: 'bold' }}>3 mais recentes</Text>. Toque na prova para gerar
                  PDF; use o ícone da lixeira para excluir.
                </Text>
                {provasExistentes.length === 0 ? (
                  <Text style={styles.emptyList}>Nenhuma prova registrada até o momento.</Text>
                ) : (
                  provasNaLista.map((p) => (
                    <View key={p.id} style={styles.provaLinhaGerir}>
                      <TouchableOpacity style={styles.provaLinhaMain} onPress={() => abrirPreviewProva(p)} activeOpacity={0.88}>
                        <MaterialCommunityIcons
                          name="file-document-outline"
                          size={22}
                          color={blueTheme.secondary}
                          style={{ marginRight: 12 }}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.provaTitulo}>{p.titulo}</Text>
                          <Text style={styles.provaMeta}>
                            {p.nome_materia} · {p.nome_turma} ({p.turno_turma})
                          </Text>
                          <Text style={styles.provaMetaDim}>Data: {fmtDataProva(p)}</Text>
                          <Text style={styles.provaToquePdf}>Pré-visualizar / baixar PDF</Text>
                        </View>
                        <MaterialCommunityIcons name="chevron-right" size={22} color="#BDBDBD" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.btnTrashWrap}
                        onPress={() => excluirProva(p)}
                        disabled={excluindoId === p.id}
                        accessibilityLabel="Excluir prova"
                      >
                        {excluindoId === p.id ? (
                          <ActivityIndicator size="small" color="#c62828" />
                        ) : (
                          <MaterialCommunityIcons name="trash-can-outline" size={24} color="#c62828" />
                        )}
                      </TouchableOpacity>
                    </View>
                  ))
                )}
                {provasExistentes.length > 3 ? (
                  <TouchableOpacity
                    style={styles.btnMostrarMais}
                    onPress={() => setMostrarTodasProvasList((v) => !v)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.btnMostrarMaisTxt}>
                      {mostrarTodasProvasList
                        ? 'Mostrar menos'
                        : `Mostrar mais (${provasExistentes.length} no total)`}
                    </Text>
                    <MaterialCommunityIcons
                      name={mostrarTodasProvasList ? 'chevron-up' : 'chevron-down'}
                      size={22}
                      color="#3949AB"
                    />
                  </TouchableOpacity>
                ) : null}
              </ScrollView>
            )}
          </View>
        )}
      </View>

      <Modal
        visible={provaPdfModal != null}
        transparent
        animationType="slide"
        onRequestClose={fecharPreview}
      >
        <View style={styles.previewBackdrop}>
          <View style={styles.previewSheet}>
            <View style={styles.previewHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.previewSubLabel}>Pré-visualizando prova</Text>
                <Text style={styles.previewTitulo} numberOfLines={2}>
                  {provaPdfModal?.titulo || 'Prova'}
                </Text>
                {provaPdfModal && (
                  <Text style={styles.previewMeta}>
                    {provaPdfModal.nome_materia} · {provaPdfModal.nome_turma} ({provaPdfModal.turno_turma})
                  </Text>
                )}
                {provaPdfModal && (
                  <Text style={styles.previewMetaDim}>Data: {fmtDataProva(previewProva || provaPdfModal)}</Text>
                )}
              </View>
              <TouchableOpacity
                style={styles.previewBtnFechar}
                onPress={fecharPreview}
                disabled={gerandoPdf || gerandoCapa}
              >
                <MaterialCommunityIcons name="close" size={24} color="#1A237E" />
              </TouchableOpacity>
            </View>

            <View style={styles.versaoBar}>
              <TouchableOpacity
                style={[styles.versaoChip, previewVersao === 'professor' && styles.versaoChipSel]}
                onPress={() => setPreviewVersao('professor')}
                activeOpacity={0.85}
              >
                <MaterialCommunityIcons
                  name="account-tie-outline"
                  size={18}
                  color={previewVersao === 'professor' ? '#1A237E' : '#9E9E9E'}
                />
                <Text style={[styles.versaoChipTxt, previewVersao === 'professor' && styles.versaoChipTxtSel]}>
                  Professor (gabarito)
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.versaoChip, previewVersao === 'aluno' && styles.versaoChipSel]}
                onPress={() => setPreviewVersao('aluno')}
                activeOpacity={0.85}
              >
                <MaterialCommunityIcons
                  name="account-school-outline"
                  size={18}
                  color={previewVersao === 'aluno' ? '#1A237E' : '#9E9E9E'}
                />
                <Text style={[styles.versaoChipTxt, previewVersao === 'aluno' && styles.versaoChipTxtSel]}>
                  Aluno (em branco)
                </Text>
              </TouchableOpacity>
            </View>

            {previewLoading ? (
              <View style={styles.previewCentral}>
                <ActivityIndicator size="large" color="#3949AB" />
                <Text style={styles.previewCentralTxt}>Carregando questões…</Text>
              </View>
            ) : (
              <ScrollView style={styles.previewScroll} contentContainerStyle={styles.previewScrollContent}>
                <View style={styles.previewCapaCard}>
                  <View style={styles.previewCapaHeader}>
                    <MaterialCommunityIcons name="card-account-details-outline" size={20} color="#FFF" />
                    <Text style={styles.previewCapaHeaderTxt}>
                      Capa de prova{previewVersao === 'professor' ? ' (com gabarito preenchido)' : ' (em branco para o aluno)'}
                    </Text>
                  </View>
                  <Text style={styles.previewCapaTit}>{previewProva?.titulo || provaPdfModal?.titulo || 'Prova'}</Text>
                  <View style={styles.previewMetaRow}>
                    <Text style={styles.previewMetaLabel}>Matéria</Text>
                    <Text style={styles.previewMetaVal}>{previewProva?.nome_materia || provaPdfModal?.nome_materia || '—'}</Text>
                  </View>
                  <View style={styles.previewMetaRow}>
                    <Text style={styles.previewMetaLabel}>Turma</Text>
                    <Text style={styles.previewMetaVal}>
                      {previewProva?.nome_turma || provaPdfModal?.nome_turma || '—'} (
                      {previewProva?.turno_turma || provaPdfModal?.turno_turma || '—'})
                    </Text>
                  </View>
                  <Text style={styles.previewCapaInstr}>
                    {previewVersao === 'professor'
                      ? 'A bolha preenchida indica a alternativa correta de cada questão (uso interno do professor).'
                      : 'O aluno escreve nome e RA no topo e marca uma bolha por questão no gabarito.'}
                  </Text>
                  <View style={styles.previewBolhasGrid}>
                    {previewQuestoes.map((q, i) => {
                      const correta = String(q.alternativa_correta || '').toUpperCase().charAt(0);
                      return (
                        <View key={`b-${i}`} style={styles.previewBolhaLinha}>
                          <Text style={styles.previewBolhaQ}>Q{i + 1}</Text>
                          {LETRAS.map((L) => {
                            const marcada = previewVersao === 'professor' && L === correta;
                            return (
                              <View key={L} style={styles.previewBolhaCol}>
                                <View style={[styles.previewBolha, marcada && styles.previewBolhaMarcada]} />
                                <Text style={styles.previewBolhaLbl}>{L}</Text>
                              </View>
                            );
                          })}
                        </View>
                      );
                    })}
                    {previewQuestoes.length === 0 && (
                      <Text style={styles.previewVazioTxt}>Esta prova ainda não tem questões registradas.</Text>
                    )}
                  </View>
                </View>

                <Text style={styles.previewSecaoTit}>Caderno de questões</Text>
                {previewQuestoes.length === 0 ? (
                  <Text style={styles.previewVazioTxt}>—</Text>
                ) : (
                  previewQuestoes.map((q, i) => {
                    const correta = String(q.alternativa_correta || '').toUpperCase().charAt(0);
                    const altPx = alturaParaPx(q.imagem_altura);
                    const uriImg = q.imagem ? uriImagemQuestao(q.imagem) || q.imagem : null;
                    return (
                      <View key={`q-${i}`} style={styles.previewQuestao}>
                        <Text style={styles.previewQuestaoNum}>Questão {i + 1}</Text>
                        <Text style={styles.previewQuestaoEnun}>{q.enunciado}</Text>
                        {uriImg ? (
                          <Image
                            source={{ uri: uriImg }}
                            style={[
                              styles.previewQuestaoImg,
                              { width: previewImgMaxW, maxWidth: '100%', height: altPx, minHeight: 64 },
                            ]}
                            resizeMode="contain"
                          />
                        ) : null}
                        {LETRAS.map((L, k) => {
                          const txt = [q.opcao_a, q.opcao_b, q.opcao_c, q.opcao_d, q.opcao_e][k];
                          const isCorreta = previewVersao === 'professor' && L === correta;
                          return (
                            <View
                              key={`q-${i}-${L}`}
                              style={[styles.previewAlt, isCorreta && styles.previewAltCorreta]}
                            >
                              <Text style={[styles.previewAltLetra, isCorreta && styles.previewAltLetraCorreta]}>
                                {L})
                              </Text>
                              <Text style={[styles.previewAltTxt, isCorreta && styles.previewAltTxtCorreta]}>
                                {resumoOpcaoPreview(txt, 240)}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    );
                  })
                )}

                {previewVersao === 'professor' && previewQuestoes.length > 0 && (
                  <View style={styles.previewGabaritoCard}>
                    <Text style={styles.previewGabaritoTit}>Gabarito completo (uso interno)</Text>
                    <View style={styles.previewGabaritoLista}>
                      {previewQuestoes.map((q, i) => (
                        <View key={`g-${i}`} style={styles.previewGabaritoChip}>
                          <Text style={styles.previewGabaritoChipTxt}>
                            Q{i + 1}: <Text style={styles.previewGabaritoChipResp}>{String(q.alternativa_correta || '').toUpperCase().charAt(0) || '—'}</Text>
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </ScrollView>
            )}

            <View style={styles.previewFooter}>
              <TouchableOpacity
                style={[styles.previewBtnPdf, (gerandoPdf || previewLoading) && styles.primaryBtnDisabled]}
                onPress={() => gerarPdfProvaCompleto(previewVersao)}
                disabled={gerandoPdf || previewLoading || previewQuestoes.length === 0}
              >
                {gerandoPdf ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <>
                    <MaterialCommunityIcons name="file-pdf-box" size={22} color="#FFF" style={{ marginRight: 8 }} />
                    <Text style={styles.previewBtnPdfTxt}>
                      Baixar PDF — {previewVersao === 'professor' ? 'Professor' : 'Aluno'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.previewBtnCapa, (gerandoCapa || previewLoading) && styles.primaryBtnDisabled]}
                onPress={() => provaPdfModal && gerarPdfCapaOmR(provaPdfModal.id)}
                disabled={gerandoCapa || previewLoading}
              >
                {gerandoCapa ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <>
                    <MaterialCommunityIcons
                      name="card-account-details-outline"
                      size={20}
                      color="#FFF"
                      style={{ marginRight: 6 }}
                    />
                    <Text style={styles.previewBtnCapaTxt}>Apenas capa OMR</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  abaBar: {
    flexDirection: 'row',
    backgroundColor: '#E8EAF6',
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 4,
    borderRadius: 14,
    padding: 4,
  },
  abaCel: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
  },
  abaCelAtiva: { backgroundColor: '#FFF', elevation: 2, shadowColor: '#1A237E', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  abaCelTxt: { fontSize: 13, fontWeight: '600', color: '#757575' },
  abaCelTxtAtiva: { color: '#1A237E' },
  scrollContent: { padding: 20, paddingBottom: 48 },
  loadingTxt: { marginTop: 12, color: '#555' },
  banner: {
    backgroundColor: '#FFF3E0',
    color: '#5D4037',
    padding: 14,
    borderRadius: 12,
    marginBottom: 16,
    fontSize: 14,
    overflow: 'hidden',
  },
  sectionHeading: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#424242',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  emptyList: { color: '#888', marginBottom: 8, fontStyle: 'italic' },
  provaLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 14,
    marginBottom: 10,
    elevation: 2,
    shadowColor: '#1A237E',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  provaLinhaTxt: { flex: 1 },
  provaTitulo: { fontSize: 16, fontWeight: 'bold', color: '#1A237E' },
  provaMeta: { fontSize: 13, color: '#616161', marginTop: 4 },
  provaMetaDim: { fontSize: 11, color: '#9E9E9E', marginTop: 2 },
  provaToquePdf: { fontSize: 11, color: '#3949AB', marginTop: 6, fontWeight: '600' },
  provaLinhaGerir: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: '#FFF',
    borderRadius: 14,
    marginBottom: 10,
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#1A237E',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    borderWidth: 1,
    borderColor: '#EEEEEE',
  },
  provaLinhaMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 6,
  },
  btnTrashWrap: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderLeftWidth: 1,
    borderLeftColor: '#EEEEEE',
    minWidth: 52,
  },
  btnMostrarMais: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    marginTop: 6,
    marginBottom: 8,
  },
  btnMostrarMaisTxt: { color: '#3949AB', fontWeight: 'bold', fontSize: 15, marginRight: 6 },
  label: { fontSize: 13, fontWeight: '600', color: '#424242', marginBottom: 6 },
  hint: { fontSize: 13, color: '#757575', marginBottom: 10 },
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
  dataProvaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  dataProvaInput: {
    flex: 1,
    marginBottom: 0,
    marginRight: 10,
  },
  dataProvaCalBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#E8EAF6',
    borderWidth: 1,
    borderColor: '#C5CAE9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  datePickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  datePickerSheet: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 24,
  },
  datePickerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
  },
  datePickerCancel: { fontSize: 16, color: '#757575' },
  datePickerOk: { fontSize: 16, fontWeight: '700', color: '#3949AB' },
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
  turmaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#FFF',
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  turmaRowSelected: { borderColor: '#3949AB', backgroundColor: '#E8EAF6' },
  turmaNome: { fontSize: 15, color: '#333', flex: 1, paddingRight: 8 },
  turmaNomeSelected: { fontWeight: 'bold', color: '#1A237E' },
  turno: { fontSize: 13, color: '#888' },
  modoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 8,
    justifyContent: 'space-between',
    gap: 8,
  },
  modoChip: {
    width: '31%',
    minWidth: 100,
    flexGrow: 1,
    backgroundColor: '#FFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    padding: 10,
    minHeight: 108,
  },
  modoChipSel: { borderColor: '#3949AB', backgroundColor: '#E8EAF6', borderWidth: 2 },
  modoChipTit: { fontSize: 15, fontWeight: 'bold', color: '#616161', marginTop: 6 },
  modoChipTitSel: { color: '#1A237E' },
  modoChipSub: { fontSize: 11, color: '#888', marginTop: 4, lineHeight: 15 },

  bancoSelResumo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    marginTop: 4,
  },
  bancoSelResumoTxt: { fontSize: 13, fontWeight: '700', color: '#3949AB' },
  bancoSelLimpar: { fontSize: 13, fontWeight: '700', color: '#c62828' },
  bancoOrdemWrap: { marginBottom: 10, flexGrow: 0 },
  bancoOrdemChip: {
    width: 140,
    backgroundColor: '#E8EAF6',
    borderRadius: 12,
    padding: 10,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#C5CAE9',
  },
  bancoOrdemNum: { fontSize: 12, fontWeight: '800', color: '#1A237E', marginBottom: 4 },
  bancoOrdemEnun: { fontSize: 11, color: '#546E7A', lineHeight: 15 },
  buscaBancoLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    paddingHorizontal: 10,
    marginBottom: 10,
    minHeight: 46,
    gap: 6,
  },
  buscaBancoInput: { flex: 1, paddingVertical: 8, fontSize: 14, color: '#212121' },
  bancoSelItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    padding: 12,
    marginBottom: 8,
  },
  bancoSelItemMarcada: { borderColor: '#3949AB', backgroundColor: '#F5F7FF' },
  bancoSelCheck: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  bancoSelCheckMarcada: { backgroundColor: '#3949AB', borderColor: '#3949AB' },
  bancoSelCheckNum: { color: '#FFF', fontWeight: '800', fontSize: 14 },
  bancoSelEnun: { fontSize: 14, color: '#212121', lineHeight: 20, fontWeight: '500' },
  bancoSelMeta: { fontSize: 11, color: '#9E9E9E', marginTop: 6 },

  qChipsWrap: { marginVertical: 8, flexGrow: 0 },
  qChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginRight: 10,
    minHeight: 40,
  },
  qChipSel: { borderColor: '#3949AB', backgroundColor: '#E8EAF6' },
  qChipTxt: { fontSize: 14, fontWeight: '600', color: '#616161', marginRight: 6 },
  qChipTxtSel: { color: '#1A237E' },
  qChipNovo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3949AB',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginRight: 10,
  },
  qChipNovoTxt: { color: '#FFF', fontWeight: 'bold', marginLeft: 4, fontSize: 13 },
  btnRemEsta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8, marginBottom: 10 },
  btnRemEstaTxt: { color: '#c62828', marginLeft: 6, fontSize: 14 },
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
  textAreaGrande: { minHeight: 140 },
  btnOutline: { ...BTN_THEME.outline, marginTop: 14 },
  btnOutlineTxt: BTN_THEME.outlineText,
  btnGhost: BTN_THEME.ghost,
  btnGhostTxt: BTN_THEME.ghostText,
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
  rowBtnsInferior: { marginTop: 4, marginBottom: 4 },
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
  imgPreview: { width: '100%', borderRadius: 8, backgroundColor: '#FFF' },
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

  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  previewSheet: {
    backgroundColor: '#F5F7FF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    height: '92%',
    paddingTop: 12,
    elevation: 10,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E3F0',
  },
  previewSubLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#7986CB',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  previewTitulo: { fontSize: 18, fontWeight: '800', color: '#1A237E', marginTop: 2 },
  previewMeta: { fontSize: 13, color: '#424242', marginTop: 4 },
  previewMetaDim: { fontSize: 11, color: '#9E9E9E', marginTop: 2 },
  previewBtnFechar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFF',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 2,
  },
  versaoBar: {
    flexDirection: 'row',
    paddingHorizontal: 18,
    paddingVertical: 10,
    gap: 8,
  },
  versaoChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 22,
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#E0E3F0',
  },
  versaoChipSel: { borderColor: '#3949AB', backgroundColor: '#E8EAF6', borderWidth: 2 },
  versaoChipTxt: { fontSize: 12, fontWeight: '600', color: '#9E9E9E', marginLeft: 6 },
  versaoChipTxtSel: { color: '#1A237E' },
  previewCentral: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  previewCentralTxt: { color: '#5C6BC0', marginTop: 12, fontSize: 13 },
  previewScroll: { flex: 1 },
  previewScrollContent: { padding: 16, paddingBottom: 28 },
  previewCapaCard: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E0E3F0',
    padding: 14,
    marginBottom: 14,
  },
  previewCapaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A237E',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    marginBottom: 12,
  },
  previewCapaHeaderTxt: { color: '#FFF', fontSize: 12, fontWeight: '700', marginLeft: 6, flex: 1 },
  previewCapaTit: { fontSize: 16, fontWeight: '800', color: '#1A237E', marginBottom: 8 },
  previewMetaRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  previewMetaLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#7986CB',
    textTransform: 'uppercase',
    width: 64,
  },
  previewMetaVal: { fontSize: 13, color: '#212121', flex: 1 },
  previewCapaInstr: {
    fontSize: 11,
    color: '#5C6BC0',
    fontStyle: 'italic',
    marginTop: 8,
    marginBottom: 8,
  },
  previewBolhasGrid: {
    backgroundColor: '#F5F7FF',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: '#E0E3F0',
  },
  previewBolhaLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#EEEEEE',
  },
  previewBolhaQ: { fontSize: 11, fontWeight: '700', color: '#1A237E', width: 32 },
  previewBolhaCol: { flex: 1, alignItems: 'center' },
  previewBolha: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#1e293b',
    backgroundColor: '#FFF',
  },
  previewBolhaMarcada: {
    backgroundColor: '#1e293b',
    borderColor: '#0f172a',
  },
  previewBolhaLbl: { fontSize: 9, color: '#757575', marginTop: 2 },
  previewVazioTxt: { color: '#9E9E9E', fontStyle: 'italic', textAlign: 'center', padding: 12 },
  previewSecaoTit: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1A237E',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginTop: 4,
  },
  previewQuestao: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#3949AB',
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#EEEEEE',
  },
  previewQuestaoNum: {
    fontSize: 11,
    fontWeight: '800',
    color: '#3949AB',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  previewQuestaoEnun: { fontSize: 13, color: '#212121', lineHeight: 18, marginBottom: 8 },
  previewQuestaoImg: {
    width: '100%',
    borderRadius: 8,
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    marginBottom: 8,
  },
  previewAlt: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: 6,
    marginBottom: 2,
  },
  previewAltCorreta: {
    backgroundColor: 'rgba(46, 125, 50, 0.10)',
    borderWidth: 1,
    borderColor: '#2E7D32',
    borderStyle: 'dashed',
  },
  previewAltLetra: { fontSize: 13, fontWeight: '800', color: '#1A237E', width: 22 },
  previewAltLetraCorreta: { color: '#1B5E20' },
  previewAltTxt: { fontSize: 12, color: '#424242', flex: 1, lineHeight: 17 },
  previewAltTxtCorreta: { color: '#1B5E20', fontWeight: '600' },
  previewGabaritoCard: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3949AB',
    borderStyle: 'dashed',
    padding: 12,
    marginTop: 6,
  },
  previewGabaritoTit: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1A237E',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  previewGabaritoLista: { flexDirection: 'row', flexWrap: 'wrap' },
  previewGabaritoChip: {
    backgroundColor: '#F5F7FF',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 6,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: '#E0E3F0',
  },
  previewGabaritoChipTxt: { fontSize: 11, color: '#424242', fontWeight: '600' },
  previewGabaritoChipResp: { color: '#1A237E', fontWeight: '800' },
  previewFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 18,
    backgroundColor: '#FFF',
    borderTopWidth: 1,
    borderTopColor: '#E0E3F0',
  },
  previewBtnPdf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#c62828',
    paddingVertical: 14,
    borderRadius: 12,
  },
  previewBtnPdfTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 15 },
  previewBtnCapa: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#00695C',
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 8,
  },
  previewBtnCapaTxt: { color: '#FFF', fontWeight: '600', fontSize: 13 },
});
