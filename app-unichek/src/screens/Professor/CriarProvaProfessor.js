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
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { getApiUrl } from '../../config/api';

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

const TABS_CONFIG = [
  { key: 'enunciado', label: 'Enunciado', sub: 'comando da questão', icon: 'text-box-outline' },
  { key: 'alternativas', label: 'Alternativas', sub: 'textos A a E', icon: 'format-list-bulleted' },
  { key: 'gabarito', label: 'Gabarito', sub: 'qual é a correta', icon: 'check-decagram-outline' },
];

const criarQuestaoEmBranco = () => ({
  enunciado: '',
  alternativas: { A: '', B: '', C: '', D: '', E: '' },
  alternativa_correta: 'A',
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

function escapeHtml(s) {
  if (s == null || s === undefined) return '';
  const t = String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  return t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function truncarPdf(s, max) {
  const t = String(s ?? '');
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function fmtDataPdf(d) {
  if (!d) return '';
  try {
    return new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return String(d);
  }
}

function montarHtmlProvaPdf(prova, questoes) {
  const dataFmt = prova?.dt_criacao ? fmtDataPdf(prova.dt_criacao) : '';
  const lista = (Array.isArray(questoes) ? questoes : []).slice(0, 80);
  const blocos = lista
    .map((q, i) => {
      const n = i + 1;
      const textos = [q.opcao_a, q.opcao_b, q.opcao_c, q.opcao_d, q.opcao_e];
      const opts = LETRAS.map((L, k) => {
        const t = textos[k] != null ? truncarPdf(textos[k], 480) : '';
        return `<div class="alt"><span class="letra">${L})</span> <span>${escapeHtml(t)}</span></div>`;
      }).join('');
      return `
      <div class="questao">
        <div class="qtitle">Questão ${n}</div>
        <div class="enun">${escapeHtml(truncarPdf(q.enunciado, 900))}</div>
        <div class="alts">${opts}</div>
      </div>`;
    })
    .join('');
  const gabarito = lista
    .map((q, i) => {
      const g = String(q.alternativa_correta || '').trim().charAt(0) || '—';
      return `<span>Q${i + 1}: ${escapeHtml(g)}</span>`;
    })
    .join(' &nbsp;|&nbsp; ');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<style>
body{font-family:sans-serif;margin:24px;color:#222;font-size:11pt;}
h1{font-size:16pt;color:#1A237E;margin-bottom:4px;}
.meta{color:#555;font-size:10pt;margin-bottom:20px;}
.questao{page-break-inside:avoid;margin-bottom:22px;border-left:3px solid #3949AB;padding-left:12px;}
.qtitle{font-weight:bold;color:#3949AB;margin-bottom:6px;}
.enun{line-height:1.45;margin-bottom:10px;}
.alt{margin:4px 0;line-height:1.35;}
.letra{font-weight:bold;display:inline-block;min-width:22px;}
.gab{margin-top:28px;padding-top:12px;border-top:1px solid #ccc;font-size:10pt;}
.gab h2{font-size:11pt;color:#1A237E;margin-bottom:8px;}
</style></head><body>
<h1>${escapeHtml(prova?.titulo || 'Prova')}</h1>
<div class="meta">${escapeHtml(prova?.nome_materia || '')} · ${escapeHtml(prova?.nome_turma || '')} (${escapeHtml(
    prova?.turno_turma || '',
  )})${dataFmt ? ` · ${escapeHtml(dataFmt)}` : ''}</div>
${blocos}
<div class="gab"><h2>Gabarito (professor)</h2><div>${gabarito || '—'}</div></div>
</body></html>`;
}

export default function CriarProvaProfessor({ user, onBack }) {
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
  const [materiaId, setMateriaId] = useState(null);
  const [turmaId, setTurmaId] = useState(null);

  const [questoes, setQuestoes] = useState(() => [criarQuestaoEmBranco()]);
  const [idxEditando, setIdxEditando] = useState(0);
  const [editorTab, setEditorTab] = useState('enunciado');
  const [montagemModo, setMontagemModo] = useState('manual');
  const [qtdSorteio, setQtdSorteio] = useState('10');
  const [provaPdfModal, setProvaPdfModal] = useState(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [gerandoCapa, setGerandoCapa] = useState(false);
  const [abaElaborar, setAbaElaborar] = useState('nova');
  const [mostrarTodasProvasList, setMostrarTodasProvasList] = useState(false);
  const [excluindoId, setExcluindoId] = useState(null);

  const pidNum = numId(user?.id);
  const pid = Number.isFinite(pidNum) ? pidNum : null;

  const turmasOpcoes = useMemo(() => {
    if (materiaId == null) return [];
    const m = materias.find((x) => mesmoId(x.id, materiaId));
    if (!m || !Array.isArray(m.turmas_ids)) return [];
    const setIds = new Set(m.turmas_ids.map((id) => numId(id)).filter(Number.isFinite));
    return turmasProfessor.filter((t) => setIds.has(numId(t.id)));
  }, [materiaId, materias, turmasProfessor]);

  const questaoCorrente = questoes[idxEditando];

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
        fetch(`${baseUrl}/admin/materias`),
        fetch(`${baseUrl}/professor/${pid}/turmas`),
        fetch(`${baseUrl}/professor/${pid}/provas`),
      ]);
      const jMat = await resMat.json();
      const jTur = await resTur.json();
      const jProv = await resProvas.json();

      const minhasMat = jMat.success
        ? jMat.lista.filter((m) =>
            (m.professores_ids || []).some((fid) => Number(fid) === Number(pid)),
          )
        : [];
      setMaterias(minhasMat);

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
    const incompletas = questoes.filter((q) => !questaoCompleta(q));
    if (incompletas.length) {
      Alert.alert(
        'Questões incompletas',
        'Toda questão precisa ter enunciado, as cinco alternativas escritas e o gabarito marcado.',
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
          questoes: questoes.map((q) => ({
            enunciado: q.enunciado.trim(),
            alternativa_correta: (q.alternativa_correta || 'A').toUpperCase().trim(),
            alternativas: LETRAS.reduce((acc, L) => {
              acc[L] = (q.alternativas[L] || '').trim();
              return acc;
            }, {}),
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

  const gerarPdfProva = async () => {
    if (!provaPdfModal || !Number.isFinite(pid)) return;
    const idProva = numId(provaPdfModal.id);
    if (!Number.isFinite(idProva)) return;

    if (Platform.OS === 'web') {
      Alert.alert('PDF', 'Geração de PDF pelo app está disponível no Android ou iOS. No navegador use imprimir a partir do sistema.');
      return;
    }

    setGerandoPdf(true);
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
          'Resposta inválida do servidor',
          `HTTP ${res.status}. A API não devolveu JSON (confira se a API foi reiniciada).\n\nInício da resposta:\n${amostra || '(vazio)'}`,
        );
        return;
      }
      if (!res.ok || !data.success) {
        Alert.alert('Não foi possível carregar', data.message || `HTTP ${res.status}`);
        return;
      }
      const questoes = data.questoes || [];
      if (questoes.length === 0) {
        Alert.alert('PDF', 'Esta prova ainda não possui questões registradas.');
        return;
      }
      const html = montarHtmlProvaPdf(data.prova, questoes);

      const printOpts = {
        html,
        width: 595,
        height: 842,
      };
      if (Platform.OS === 'android') {
        printOpts.textZoom = 100;
      }
      if (Platform.OS === 'ios') {
        printOpts.margins = { left: 18, right: 18, top: 18, bottom: 18 };
      }

      let uri;
      try {
        const out = await Print.printToFileAsync(printOpts);
        uri = out?.uri;
      } catch (pe) {
        const msg = pe?.message || String(pe);
        Alert.alert(
          'Falha ao gerar PDF',
          `${msg}\n\nSe estiver no Expo Go, teste em build de desenvolvimento ou atualize o app Expo.`,
        );
        return;
      }
      if (!uri) {
        Alert.alert('PDF', 'O gerador não devolveu o caminho do arquivo. Tente novamente.');
        return;
      }

      try {
        const pode = await Sharing.isAvailableAsync();
        if (pode) {
          const shareOpts =
            Platform.OS === 'ios'
              ? {
                  mimeType: 'application/pdf',
                  UTI: 'com.adobe.pdf',
                  dialogTitle: 'Salvar ou compartilhar PDF',
                }
              : { mimeType: 'application/pdf', dialogTitle: 'Salvar ou compartilhar PDF' };
          await Sharing.shareAsync(uri, shareOpts);
        } else {
          Alert.alert(
            'PDF gerado',
            `Compartilhamento indisponível neste ambiente.\n\nArquivo:\n${uri}`,
          );
        }
      } catch (se) {
        Alert.alert(
          'PDF criado',
          `O PDF foi gerado, mas o menu de compartilhamento falhou.\n\nArquivo:\n${uri}\n\nDetalhe: ${se?.message || se}`,
        );
      }
      setProvaPdfModal(null);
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
            <TouchableOpacity style={styles.btnGhost} onPress={() => setEditorTab('enunciado')}>
              <MaterialCommunityIcons name="chevron-left" size={22} color={blueTheme.secondary} />
              <Text style={styles.btnGhostTxt}>Voltar ao enunciado</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.btnOutline} onPress={irGabarito}>
            <Text style={styles.btnOutlineTxt}>Continuar para o gabarito</Text>
            <MaterialCommunityIcons name="chevron-right" size={22} color={blueTheme.secondary} />
          </TouchableOpacity>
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
        <TouchableOpacity style={styles.btnGhost} onPress={() => setEditorTab('alternativas')}>
          <MaterialCommunityIcons name="chevron-left" size={22} color={blueTheme.secondary} />
          <Text style={styles.btnGhostTxt}>Revisar alternativas</Text>
        </TouchableOpacity>
      </>
    );
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor={blueTheme.primary} />

        <View style={[styles.header, { backgroundColor: blueTheme.primary }]}>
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
                <Text style={styles.modoChipSub}>Sorteia questões já cadastradas na matéria.</Text>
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
              onPress={montagemModo === 'manual' ? enviarProva : enviarProvaAleatoria}
              disabled={saving || materias.length === 0}
            >
              {saving ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.primaryBtnTxt}>
                  {montagemModo === 'manual' ? 'Salvar prova inteira' : 'Gerar prova aleatória'}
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
                      <TouchableOpacity style={styles.provaLinhaMain} onPress={() => setProvaPdfModal(p)} activeOpacity={0.88}>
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
                          <Text style={styles.provaMetaDim}>{fmtData(p.dt_criacao)}</Text>
                          <Text style={styles.provaToquePdf}>PDF / capa OMR</Text>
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
        animationType="fade"
        onRequestClose={() => !gerandoPdf && !gerandoCapa && setProvaPdfModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitulo}>Prova</Text>
            {provaPdfModal && (
              <>
                <Text style={styles.modalProvaNome}>{provaPdfModal.titulo}</Text>
                <Text style={styles.modalProvaMeta}>
                  {provaPdfModal.nome_materia} · {provaPdfModal.nome_turma} ({provaPdfModal.turno_turma})
                </Text>
                <Text style={styles.modalProvaMetaDim}>{fmtData(provaPdfModal.dt_criacao)}</Text>
              </>
            )}
            <Text style={styles.modalAjuda}>
              Gera um PDF com enunciados, alternativas e gabarito (professor), ou a capa OMR com dados da prova e
              quadradinhos para o aluno preencher.
            </Text>
            <TouchableOpacity
              style={[styles.modalBtnPdf, (gerandoPdf || gerandoCapa) && styles.primaryBtnDisabled]}
              onPress={gerarPdfProva}
              disabled={gerandoPdf || gerandoCapa}
            >
              {gerandoPdf ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <>
                  <MaterialCommunityIcons name="file-pdf-box" size={22} color="#FFF" style={{ marginRight: 8 }} />
                  <Text style={styles.modalBtnPdfTxt}>PDF da prova (professor)</Text>
                </>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modalBtnCapa, (gerandoPdf || gerandoCapa) && styles.primaryBtnDisabled]}
              onPress={() => provaPdfModal && gerarPdfCapaOmR(provaPdfModal.id)}
              disabled={gerandoPdf || gerandoCapa}
            >
              {gerandoCapa ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <>
                  <MaterialCommunityIcons name="card-account-details-outline" size={22} color="#FFF" style={{ marginRight: 8 }} />
                  <Text style={styles.modalBtnCapaTxt}>Capa OMR (alunos)</Text>
                </>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.modalBtnFechar}
              onPress={() => !gerandoPdf && !gerandoCapa && setProvaPdfModal(null)}
              disabled={gerandoPdf || gerandoCapa}
            >
              <Text style={styles.modalBtnFecharTxt}>Fechar</Text>
            </TouchableOpacity>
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 22,
    elevation: 8,
  },
  modalTitulo: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#757575',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  modalProvaNome: { fontSize: 18, fontWeight: 'bold', color: '#1A237E' },
  modalProvaMeta: { fontSize: 14, color: '#616161', marginTop: 8, lineHeight: 20 },
  modalProvaMetaDim: { fontSize: 12, color: '#9E9E9E', marginTop: 4 },
  modalAjuda: { fontSize: 13, color: '#757575', marginTop: 16, lineHeight: 19 },
  modalBtnPdf: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#c62828',
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 18,
  },
  modalBtnPdfTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  modalBtnCapa: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#00695C',
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 10,
  },
  modalBtnCapaTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  modalBtnFechar: { alignItems: 'center', paddingVertical: 14, marginTop: 8 },
  modalBtnFecharTxt: { color: '#3949AB', fontSize: 16, fontWeight: '600' },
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
    marginBottom: 8,
    justifyContent: 'space-between',
  },
  modoChip: {
    width: '48%',
    backgroundColor: '#FFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    padding: 12,
    minHeight: 100,
  },
  modoChipSel: { borderColor: '#3949AB', backgroundColor: '#E8EAF6', borderWidth: 2 },
  modoChipTit: { fontSize: 15, fontWeight: 'bold', color: '#616161', marginTop: 6 },
  modoChipTitSel: { color: '#1A237E' },
  modoChipSub: { fontSize: 11, color: '#888', marginTop: 4, lineHeight: 15 },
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
  rowBtnsInferior: { marginTop: 4, marginBottom: 4 },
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
});
