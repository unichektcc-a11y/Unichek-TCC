import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Picker } from '@react-native-picker/picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { getApiUrl } from '../../config/api';
import AppButton from '../../components/AppButton';

const ADMIN_COLOR = '#B22222';

function baseCurso(nomeTurma) {
  return String(nomeTurma || '').split(' - ')[0].trim() || String(nomeTurma || '').trim();
}

function periodoNumero(nomeTurma) {
  const m = String(nomeTurma || '').match(/(\d+)\s*[°º]?\s*(Per|Sem|Bim)/i);
  return m ? Number(m[1]) : 0;
}

function unidadeCurso(nomeTurma) {
  const s = String(nomeTurma || '');
  if (/bimestre/i.test(s)) return 'bimestre';
  if (/semestre/i.test(s)) return 'semestre';
  return 'período';
}

export default function GerenciarGradeCurricular({ onBack, turmaInicialId }) {
  const { headerPadTop } = useEdgeToEdgeScreen(12);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [turmas, setTurmas] = useState([]);
  const [materias, setMaterias] = useState([]);
  const [cursoSel, setCursoSel] = useState('');
  const [turmaSelId, setTurmaSelId] = useState(null);
  const [materiasSelecionadas, setMateriasSelecionadas] = useState([]);
  const [nomeGrade, setNomeGrade] = useState('');
  const [periodicidade, setPeriodicidade] = useState('semestre');
  const [conteudos, setConteudos] = useState({});
  const [buscaMateria, setBuscaMateria] = useState('');
  const [abaAtiva, setAbaAtiva] = useState('montar');
  const [filtroCursoGrade, setFiltroCursoGrade] = useState('todos');
  const [buscaGrade, setBuscaGrade] = useState('');
  const [gradesSelecionadas, setGradesSelecionadas] = useState([]);

  const carregar = async () => {
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/admin/grade-curricular`);
      const data = await res.json();
      if (!data.success) {
        Alert.alert('Grade curricular', data.message || 'Não foi possível carregar.');
        return;
      }
      const listaTurmas = data.turmas || [];
      setTurmas(listaTurmas);
      setMaterias(data.materias || []);
      const turmaInicial = listaTurmas.find((t) => Number(t.id) === Number(turmaInicialId));
      const primeiroCurso = baseCurso(turmaInicial?.nome_turma || listaTurmas[0]?.nome_turma);
      setCursoSel(primeiroCurso);
      if (turmaInicial?.id) {
        setTurmaSelId(turmaInicial.id);
        setAbaAtiva('montar');
      }
    } catch {
      Alert.alert('Erro', 'Falha ao conectar com o servidor.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregar();
  }, [turmaInicialId]);

  const cursos = useMemo(() => {
    return [...new Set(turmas.map((t) => baseCurso(t.nome_turma)).filter(Boolean))].sort();
  }, [turmas]);

  const turmasDoCurso = useMemo(() => {
    return turmas
      .filter((t) => baseCurso(t.nome_turma) === cursoSel)
      .sort((a, b) => periodoNumero(a.nome_turma) - periodoNumero(b.nome_turma) || String(a.nome_turma).localeCompare(String(b.nome_turma)));
  }, [cursoSel, turmas]);

  const gradesCriadas = useMemo(() => {
    const q = buscaGrade.trim().toLowerCase();
    return turmas
      .filter((t) => (t.nome_grade && String(t.nome_grade).trim()) || (t.materias_ids || []).length > 0)
      .filter((t) => filtroCursoGrade === 'todos' || baseCurso(t.nome_turma) === filtroCursoGrade)
      .filter((t) => {
        if (!q) return true;
        const bateMateria = (t.materias_ids || []).some((id) => {
          const mat = materias.find((m) => Number(m.id) === Number(id));
          const c = t.conteudos?.[String(id)] || t.conteudos?.[id] || {};
          return (
            String(mat?.nome_materia || '').toLowerCase().includes(q) ||
            String(c.conteudo_semestre || '').toLowerCase().includes(q) ||
            String(c.conteudo_bimestre_1 || '').toLowerCase().includes(q) ||
            String(c.conteudo_bimestre_2 || '').toLowerCase().includes(q)
          );
        });
        return (
          String(t.nome_grade || '').toLowerCase().includes(q) ||
          String(t.nome_turma || '').toLowerCase().includes(q) ||
          baseCurso(t.nome_turma).toLowerCase().includes(q) ||
          String(t.periodo || '').toLowerCase().includes(q) ||
          bateMateria
        );
      })
      .sort((a, b) => baseCurso(a.nome_turma).localeCompare(baseCurso(b.nome_turma)) || periodoNumero(a.nome_turma) - periodoNumero(b.nome_turma));
  }, [buscaGrade, filtroCursoGrade, materias, turmas]);

  const turmaSel = useMemo(
    () => turmas.find((t) => Number(t.id) === Number(turmaSelId)) || turmasDoCurso[0] || null,
    [turmaSelId, turmas, turmasDoCurso],
  );

  const professoresDaTurma = useMemo(() => turmaSel?.professores || [], [turmaSel]);

  const materiasUsadasEmOutrosPeriodos = useMemo(() => {
    const usadas = new Map();
    const idAtual = Number(turmaSel?.id);
    turmasDoCurso.forEach((t) => {
      if (Number(t.id) === idAtual) return;
      (t.materias_ids || []).forEach((id) => {
        usadas.set(Number(id), t.nome_turma);
      });
    });
    return usadas;
  }, [turmaSel?.id, turmasDoCurso]);

  useEffect(() => {
    if (!turmasDoCurso.length) {
      setTurmaSelId(null);
      setMateriasSelecionadas([]);
      return;
    }
    const aindaExiste = turmasDoCurso.some((t) => Number(t.id) === Number(turmaSelId));
    if (!aindaExiste) {
      setTurmaSelId(turmasDoCurso[0].id);
    }
  }, [cursoSel, turmasDoCurso, turmaSelId]);

  useEffect(() => {
    setMateriasSelecionadas((turmaSel?.materias_ids || []).map(Number));
    setNomeGrade(turmaSel?.nome_grade || '');
    setPeriodicidade(turmaSel?.periodicidade === 'bimestre' ? 'bimestre' : 'semestre');
    setConteudos(turmaSel?.conteudos || {});
  }, [turmaSel?.id]);

  const materiasFiltradas = useMemo(() => {
    const q = buscaMateria.trim().toLowerCase();
    return materias
      .filter((m) => {
        const idMateria = Number(m.id);
        return materiasSelecionadas.includes(idMateria) || !materiasUsadasEmOutrosPeriodos.has(idMateria);
      })
      .filter((m) => !q || String(m.nome_materia || '').toLowerCase().includes(q));
  }, [buscaMateria, materias, materiasSelecionadas, materiasUsadasEmOutrosPeriodos]);

  const materiaPorId = useMemo(() => {
    const mapa = {};
    materias.forEach((m) => {
      mapa[Number(m.id)] = m;
    });
    return mapa;
  }, [materias]);

  const toggleMateria = (id) => {
    const mid = Number(id);
    setMateriasSelecionadas((prev) =>
      prev.includes(mid) ? prev.filter((x) => x !== mid) : [...prev, mid],
    );
  };

  const setConteudoMateria = (idMateria, campo, valor) => {
    const key = String(idMateria);
    setConteudos((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [campo]: valor,
      },
    }));
  };

  const anexarPdfEmenta = async (idMateria) => {
    try {
      const r = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (r.canceled) return;
      const arquivo = r.assets?.[0];
      if (!arquivo?.uri) return;
      const base64 = await FileSystem.readAsStringAsync(arquivo.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const key = String(idMateria);
      setConteudos((prev) => ({
        ...prev,
        [key]: {
          ...(prev[key] || {}),
          ementa_pdf_base64: base64,
          ementa_pdf_nome: arquivo.name || 'ementa.pdf',
          ementa_pdf_mime: 'application/pdf',
          tem_ementa_pdf: true,
          remover_ementa_pdf: false,
        },
      }));
    } catch {
      Alert.alert('Ementa em PDF', 'Não foi possível carregar o PDF.');
    }
  };

  const removerPdfEmenta = (idMateria) => {
    const key = String(idMateria);
    setConteudos((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        ementa_pdf_base64: '',
        ementa_pdf_nome: '',
        ementa_pdf_mime: '',
        tem_ementa_pdf: false,
        remover_ementa_pdf: true,
      },
    }));
  };

  const professorNome = (turma, idProfessor) => {
    const prof = (turma?.professores || []).find((p) => Number(p.id) === Number(idProfessor));
    return prof?.nome || '';
  };

  const editarGrade = (turma) => {
    setCursoSel(baseCurso(turma?.nome_turma));
    setTurmaSelId(turma.id);
    setAbaAtiva('montar');
  };

  const excluirGrade = (turma) => {
    Alert.alert(
      'Excluir grade',
      `Remover a grade curricular de ${turma.nome_turma}? A turma continua existindo.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              const baseUrl = await getApiUrl();
              const res = await fetch(`${baseUrl}/admin/grade-curricular/turmas/${turma.id}`, {
                method: 'DELETE',
              });
              const data = await res.json();
              if (!data.success) {
                return Alert.alert('Não foi possível excluir', data.message || 'Tente novamente.');
              }
              setTurmas((prev) =>
                prev.map((t) =>
                  Number(t.id) === Number(turma.id)
                    ? { ...t, materias_ids: [], nome_grade: '', periodicidade: 'semestre', conteudos: {} }
                    : t,
                ),
              );
              if (Number(turmaSelId) === Number(turma.id)) {
                setMateriasSelecionadas([]);
                setNomeGrade('');
                setPeriodicidade('semestre');
                setConteudos({});
              }
              Alert.alert('Sucesso', data.message || 'Grade removida.');
            } catch {
              Alert.alert('Erro', 'Falha ao conectar com o servidor.');
            }
          },
        },
      ],
    );
  };

  const toggleGradeSelecionada = (id) => {
    const gid = Number(id);
    setGradesSelecionadas((prev) =>
      prev.includes(gid) ? prev.filter((x) => x !== gid) : [...prev, gid],
    );
  };

  const excluirGradesSelecionadas = () => {
    if (gradesSelecionadas.length === 0) {
      return Alert.alert('Grades criadas', 'Selecione ao menos uma grade.');
    }
    Alert.alert('Excluir grades', `Remover ${gradesSelecionadas.length} grade(s) selecionada(s)?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            const baseUrl = await getApiUrl();
            const resultados = await Promise.all(
              gradesSelecionadas.map(async (id) => {
                const res = await fetch(`${baseUrl}/admin/grade-curricular/turmas/${id}`, { method: 'DELETE' });
                return res.json();
              }),
            );
            const falha = resultados.find((r) => !r.success);
            if (falha) {
              return Alert.alert('Falha', falha.message || 'Alguma grade não pôde ser removida.');
            }
            setTurmas((prev) =>
              prev.map((t) =>
                gradesSelecionadas.includes(Number(t.id))
                  ? { ...t, materias_ids: [], nome_grade: '', periodicidade: 'semestre', conteudos: {} }
                  : t,
              ),
            );
            setGradesSelecionadas([]);
            Alert.alert('Sucesso', 'Grades selecionadas removidas.');
          } catch {
            Alert.alert('Erro', 'Falha ao conectar com o servidor.');
          }
        },
      },
    ]);
  };

  const salvar = async () => {
    if (!turmaSel?.id) {
      return Alert.alert('Grade curricular', 'Selecione uma turma/semestre.');
    }
    setSalvando(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/admin/grade-curricular/turmas/${turmaSel.id}/materias`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          materias_ids: materiasSelecionadas,
          nome_grade: nomeGrade,
          periodicidade,
          conteudos,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        return Alert.alert('Não foi possível salvar', data.message || 'Tente novamente.');
      }
      setTurmas((prev) =>
        prev.map((t) =>
          Number(t.id) === Number(turmaSel.id)
            ? { ...t, materias_ids: materiasSelecionadas, nome_grade: nomeGrade, periodicidade, conteudos }
            : t,
        ),
      );
      Alert.alert('Sucesso', data.message || 'Grade curricular salva.');
    } catch {
      Alert.alert('Erro', 'Falha ao conectar com o servidor.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack}>
          <MaterialCommunityIcons name="arrow-left" size={30} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Grade Curricular</Text>
        <TouchableOpacity onPress={carregar}>
          <MaterialCommunityIcons name="refresh" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#1A4371" />
          <Text style={styles.loadingTxt}>Carregando grade...</Text>
        </View>
      ) : (
        <ScrollView style={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.heroCard}>
            <View style={styles.heroIcon}>
              <MaterialCommunityIcons name="table-account" size={28} color="#1A4371" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>Grade por semestre</Text>
              <Text style={styles.heroText}>
                Escolha o curso e o período. Depois marque quais matérias fazem parte daquela turma.
              </Text>
            </View>
          </View>

          <View style={styles.resumoGrid}>
            <View style={[styles.resumoCard, { borderLeftColor: '#1A4371' }]}>
              <Text style={styles.resumoNum}>{cursos.length}</Text>
              <Text style={styles.resumoLab}>Cursos</Text>
            </View>
            <View style={[styles.resumoCard, { borderLeftColor: '#B22222' }]}>
              <Text style={styles.resumoNum}>{turmas.length}</Text>
              <Text style={styles.resumoLab}>Semestres</Text>
            </View>
            <View style={[styles.resumoCard, { borderLeftColor: '#2E7D32' }]}>
              <Text style={styles.resumoNum}>{materias.length}</Text>
              <Text style={styles.resumoLab}>Matérias</Text>
            </View>
          </View>

          <View style={styles.abaSlider}>
            {[
              { key: 'montar', label: 'Montar grade', icon: 'table-edit' },
              { key: 'criadas', label: 'Grades criadas', icon: 'view-carousel-outline' },
              { key: 'visualizar', label: 'Visualizar', icon: 'book-open-variant' },
            ].map((aba) => {
              const ativa = abaAtiva === aba.key;
              return (
                <TouchableOpacity
                  key={aba.key}
                  style={[styles.abaBtn, ativa && styles.abaBtnOn]}
                  onPress={() => setAbaAtiva(aba.key)}
                >
                  <MaterialCommunityIcons name={aba.icon} size={18} color={ativa ? '#FFF' : '#1A4371'} />
                  <Text style={[styles.abaBtnTxt, ativa && styles.abaBtnTxtOn]}>{aba.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {abaAtiva === 'criadas' ? (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View>
                  <Text style={styles.cardEyebrow}>Grades criadas</Text>
                  <Text style={styles.cardTitle}>Editar ou excluir</Text>
                </View>
                <View style={styles.totalPill}>
                  <Text style={styles.totalPillTxt}>{gradesCriadas.length} grade(s)</Text>
                </View>
              </View>
              {gradesSelecionadas.length > 0 ? (
                <AppButton
                  title={`Excluir ${gradesSelecionadas.length} selecionada(s)`}
                  icon="trash-can-outline"
                  variant="danger"
                  onPress={excluirGradesSelecionadas}
                  style={{ marginBottom: 10 }}
                />
              ) : null}

              <Text style={styles.sliderLabel}>Filtrar por curso</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtroSlider}>
                {[{ key: 'todos', label: 'Todos' }, ...cursos.map((c) => ({ key: c, label: c }))].map((c) => {
                  const ativo = filtroCursoGrade === c.key;
                  return (
                    <TouchableOpacity
                      key={c.key}
                      style={[styles.filtroChip, ativo && styles.filtroChipOn]}
                      onPress={() => setFiltroCursoGrade(c.key)}
                    >
                      <Text style={[styles.filtroChipTxt, ativo && styles.filtroChipTxtOn]}>{c.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <TextInput
                style={styles.inputBuscaGrade}
                placeholder="Pesquisar por nome da grade, curso, semestre ou período..."
                value={buscaGrade}
                onChangeText={setBuscaGrade}
                autoCapitalize="none"
              />

              {gradesCriadas.length === 0 ? (
                <Text style={styles.emptyTxt}>Nenhuma grade criada para este filtro.</Text>
              ) : (
                <View style={styles.gradeLista}>
                  {gradesCriadas.map((g) => {
                    const curso = baseCurso(g.nome_turma);
                    const n = periodoNumero(g.nome_turma);
                    const selecionada = gradesSelecionadas.includes(Number(g.id));
                    return (
                      <View key={g.id} style={[styles.gradeCard, selecionada && styles.gradeCardSelecionada]}>
                        <TouchableOpacity style={styles.gradeSelectRow} onPress={() => toggleGradeSelecionada(g.id)}>
                          <MaterialCommunityIcons
                            name={selecionada ? 'checkbox-marked' : 'checkbox-blank-outline'}
                            size={23}
                            color={selecionada ? '#B22222' : '#78909C'}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.gradeCurso}>{curso}</Text>
                            <Text style={styles.gradeNome} numberOfLines={2}>
                              {g.nome_grade || g.nome_turma}
                            </Text>
                          </View>
                        </TouchableOpacity>
                        <Text style={styles.gradeMeta}>
                          {n ? `${n}º ${unidadeCurso(g.nome_turma)}` : g.nome_turma} · {(g.materias_ids || []).length} matéria(s)
                        </Text>
                        <Text style={styles.gradeMeta}>
                          Conteúdo por {g.periodicidade === 'bimestre' ? 'bimestres' : 'semestre'}
                        </Text>
                        <View style={styles.gradeAcoes}>
                          <TouchableOpacity style={styles.gradeBtnEdit} onPress={() => editarGrade(g)}>
                            <MaterialCommunityIcons name="pencil" size={16} color="#FFF" />
                            <Text style={styles.gradeBtnTxt}>Editar</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.gradeBtnDel} onPress={() => excluirGrade(g)}>
                            <MaterialCommunityIcons name="trash-can-outline" size={16} color="#B22222" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          ) : abaAtiva === 'visualizar' ? (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View>
                  <Text style={styles.cardEyebrow}>Visualização</Text>
                  <Text style={styles.cardTitle}>Grades e ementas</Text>
                </View>
                <View style={styles.totalPill}>
                  <Text style={styles.totalPillTxt}>{gradesCriadas.length} grade(s)</Text>
                </View>
              </View>

              <Text style={styles.sliderLabel}>Filtrar por curso</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtroSlider}>
                {[{ key: 'todos', label: 'Todos' }, ...cursos.map((c) => ({ key: c, label: c }))].map((c) => {
                  const ativo = filtroCursoGrade === c.key;
                  return (
                    <TouchableOpacity
                      key={c.key}
                      style={[styles.filtroChip, ativo && styles.filtroChipOn]}
                      onPress={() => setFiltroCursoGrade(c.key)}
                    >
                      <Text style={[styles.filtroChipTxt, ativo && styles.filtroChipTxtOn]}>{c.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <TextInput
                style={styles.inputBuscaGrade}
                placeholder="Pesquisar grade, matéria, curso ou período..."
                value={buscaGrade}
                onChangeText={setBuscaGrade}
                autoCapitalize="none"
              />

              {gradesCriadas.length === 0 ? (
                <Text style={styles.emptyTxt}>Nenhuma grade criada para visualizar.</Text>
              ) : (
                <View style={styles.gradeLista}>
                  {gradesCriadas.map((g) => {
                    const ids = (g.materias_ids || []).map(Number);
                    return (
                      <View key={g.id} style={styles.visualGradeCard}>
                        <Text style={styles.gradeCurso}>{baseCurso(g.nome_turma)}</Text>
                        <Text style={styles.gradeNome}>{g.nome_grade || g.nome_turma}</Text>
                        <Text style={styles.gradeMeta}>{g.nome_turma} · {g.periodo}</Text>
                        {ids.length === 0 ? (
                          <Text style={styles.emptyTxt}>Sem matérias vinculadas.</Text>
                        ) : (
                          ids.map((idMateria) => {
                            const mat = materiaPorId[idMateria];
                            const c = g.conteudos?.[String(idMateria)] || g.conteudos?.[idMateria] || {};
                            const nomeProf = professorNome(g, c.id_professor);
                            return (
                              <View key={idMateria} style={styles.ementaCard}>
                                <Text style={styles.ementaMateria}>{mat?.nome_materia || `Matéria #${idMateria}`}</Text>
                                <Text style={styles.ementaProfessor}>
                                  Professor: {nomeProf || 'Não definido'}
                                </Text>
                                {c.tem_ementa_pdf || c.ementa_pdf_nome ? (
                                  <Text style={styles.ementaPdf}>PDF: {c.ementa_pdf_nome || 'ementa.pdf'}</Text>
                                ) : null}
                                {g.periodicidade === 'bimestre' ? (
                                  <>
                                    <Text style={styles.ementaTitulo}>1º bimestre</Text>
                                    <Text style={styles.ementaTexto}>{c.conteudo_bimestre_1 || 'Sem ementa cadastrada.'}</Text>
                                    <Text style={styles.ementaTitulo}>2º bimestre</Text>
                                    <Text style={styles.ementaTexto}>{c.conteudo_bimestre_2 || 'Sem ementa cadastrada.'}</Text>
                                  </>
                                ) : (
                                  <>
                                    <Text style={styles.ementaTitulo}>Semestre</Text>
                                    <Text style={styles.ementaTexto}>{c.conteudo_semestre || 'Sem ementa cadastrada.'}</Text>
                                  </>
                                )}
                              </View>
                            );
                          })
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          ) : (
          <>
          <View style={styles.card}>
            <Text style={styles.cardEyebrow}>1. Curso</Text>
            <View style={styles.pickerBox}>
              <Picker selectedValue={cursoSel} onValueChange={(v) => setCursoSel(v)}>
                {cursos.map((c) => (
                  <Picker.Item key={c} label={c} value={c} />
                ))}
              </Picker>
            </View>

            <Text style={styles.cardEyebrow}>Nome da grade</Text>
            <TextInput
              style={styles.inputPadrao}
              placeholder="Ex.: Grade ADS 1º Semestre 2026"
              value={nomeGrade}
              onChangeText={setNomeGrade}
            />

            <Text style={styles.cardEyebrow}>Organização dos conteúdos</Text>
            <View style={styles.tipoRow}>
              {[
                { key: 'semestre', label: 'Semestre' },
                { key: 'bimestre', label: 'Bimestres' },
              ].map((op) => {
                const ativo = periodicidade === op.key;
                return (
                  <TouchableOpacity
                    key={op.key}
                    style={[styles.tipoBtn, ativo && styles.tipoBtnOn]}
                    onPress={() => setPeriodicidade(op.key)}
                  >
                    <Text style={[styles.tipoBtnTxt, ativo && styles.tipoBtnTxtOn]}>{op.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.cardEyebrow}>2. Semestre / turma</Text>
            <View style={styles.semestreGrid}>
              {turmasDoCurso.map((t) => {
                const ativo = Number(t.id) === Number(turmaSel?.id);
                const n = periodoNumero(t.nome_turma);
                return (
                  <TouchableOpacity
                    key={t.id}
                    style={[styles.semestreChip, ativo && styles.semestreChipOn]}
                    onPress={() => setTurmaSelId(t.id)}
                    activeOpacity={0.85}
                  >
                    <Text style={[styles.semestreChipTit, ativo && styles.semestreChipTitOn]}>
                      {n ? `${n}º` : t.nome_turma}
                    </Text>
                    <Text style={[styles.semestreChipSub, ativo && styles.semestreChipSubOn]}>
                      {t.periodo || 'Período'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View>
                <Text style={styles.cardEyebrow}>3. Matérias da grade</Text>
                <Text style={styles.cardTitle}>{turmaSel?.nome_turma || 'Selecione uma turma'}</Text>
              </View>
              <View style={styles.totalPill}>
                <Text style={styles.totalPillTxt}>{materiasSelecionadas.length} selecionada(s)</Text>
              </View>
            </View>

            <TextInput
              style={styles.inputBusca}
              placeholder="Buscar matéria..."
              value={buscaMateria}
              onChangeText={setBuscaMateria}
              autoCapitalize="none"
            />
            <Text style={styles.helperText}>
              Matérias já usadas em outro semestre deste curso ficam ocultas aqui para não repetir na grade.
            </Text>

            {materiasFiltradas.length === 0 ? (
              <Text style={styles.emptyTxt}>Nenhuma matéria encontrada.</Text>
            ) : (
              materiasFiltradas.map((m) => {
                const marcado = materiasSelecionadas.includes(Number(m.id));
                const c = conteudos[String(m.id)] || {};
                return (
                  <View
                    key={m.id}
                    style={[styles.materiaCard, marcado && styles.materiaCardOn]}
                  >
                    <TouchableOpacity
                      style={styles.materiaRow}
                      onPress={() => toggleMateria(m.id)}
                      activeOpacity={0.85}
                    >
                      <MaterialCommunityIcons
                        name={marcado ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'}
                        size={24}
                        color={marcado ? '#2E7D32' : '#78909C'}
                      />
                      <Text style={styles.materiaNome}>{m.nome_materia}</Text>
                    </TouchableOpacity>

                    {marcado ? (
                      <View style={styles.conteudoBox}>
                        <Text style={styles.conteudoLabel}>Professor da matéria nesta grade</Text>
                        <View style={styles.pickerProfessorBox}>
                          <Picker
                            selectedValue={c.id_professor || null}
                            onValueChange={(valor) => setConteudoMateria(m.id, 'id_professor', valor)}
                          >
                            <Picker.Item label="Selecione o professor..." value={null} />
                            {professoresDaTurma.map((p) => (
                              <Picker.Item key={p.id} label={p.nome} value={p.id} />
                            ))}
                          </Picker>
                        </View>
                        {professoresDaTurma.length === 0 ? (
                          <Text style={styles.avisoProfessorGrade}>
                            Nenhum professor vinculado a este curso. Cadastre em Gestão de Cursos &gt; Prof.
                          </Text>
                        ) : null}
                        <Text style={styles.conteudoLabel}>PDF da ementa</Text>
                        <View style={styles.pdfRow}>
                          <AppButton
                            title={c.ementa_pdf_nome || c.tem_ementa_pdf ? 'Trocar PDF' : 'Anexar PDF'}
                            icon="file-pdf-box"
                            variant="outline"
                            color="#B22222"
                            onPress={() => anexarPdfEmenta(m.id)}
                            style={{ flex: 1 }}
                            size="sm"
                          />
                          {c.ementa_pdf_nome || c.tem_ementa_pdf ? (
                            <AppButton
                              title=""
                              icon="close"
                              variant="outline"
                              color="#B22222"
                              onPress={() => removerPdfEmenta(m.id)}
                              fullWidth={false}
                              size="sm"
                              style={{ marginLeft: 8, width: 48, paddingHorizontal: 0 }}
                            />
                          ) : null}
                        </View>
                        {c.ementa_pdf_nome || c.tem_ementa_pdf ? (
                          <Text style={styles.pdfNome}>{c.ementa_pdf_nome || 'PDF anexado'}</Text>
                        ) : null}
                        {periodicidade === 'bimestre' ? (
                          <>
                            <Text style={styles.conteudoLabel}>Conteúdo do 1º bimestre</Text>
                            <TextInput
                              style={styles.inputConteudo}
                              value={c.conteudo_bimestre_1 || ''}
                              onChangeText={(txt) => setConteudoMateria(m.id, 'conteudo_bimestre_1', txt)}
                              placeholder="Ex.: Introdução, conceitos básicos, atividades avaliativas..."
                              multiline
                            />
                            <Text style={styles.conteudoLabel}>Conteúdo do 2º bimestre</Text>
                            <TextInput
                              style={styles.inputConteudo}
                              value={c.conteudo_bimestre_2 || ''}
                              onChangeText={(txt) => setConteudoMateria(m.id, 'conteudo_bimestre_2', txt)}
                              placeholder="Ex.: Continuação do conteúdo, projeto, revisão..."
                              multiline
                            />
                          </>
                        ) : (
                          <>
                            <Text style={styles.conteudoLabel}>Conteúdo do semestre</Text>
                            <TextInput
                              style={styles.inputConteudo}
                              value={c.conteudo_semestre || ''}
                              onChangeText={(txt) => setConteudoMateria(m.id, 'conteudo_semestre', txt)}
                              placeholder="Ex.: Ementa, objetivos, tópicos principais e avaliações..."
                              multiline
                            />
                          </>
                        )}
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}

            <AppButton
              title="Salvar grade deste semestre"
              icon="content-save-check"
              color={ADMIN_COLOR}
              onPress={salvar}
              loading={salvando}
              style={{ marginTop: 10 }}
            />
          </View>
          </>
          )}

          <View style={{ height: 35 }} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
  header: {
    backgroundColor: '#1A4371',
    paddingBottom: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  loadingBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingTxt: { color: '#78909C', marginTop: 10 },
  content: { flex: 1, padding: 15 },
  heroCard: {
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 2,
    marginBottom: 14,
  },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: '#E3F2FD',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  heroTitle: { color: '#263238', fontSize: 18, fontWeight: 'bold' },
  heroText: { color: '#78909C', fontSize: 13, lineHeight: 18, marginTop: 3 },
  resumoGrid: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  resumoCard: { flex: 1, backgroundColor: '#FFF', borderRadius: 14, padding: 12, borderLeftWidth: 4, elevation: 2 },
  resumoNum: { fontSize: 22, fontWeight: 'bold', color: '#263238' },
  resumoLab: { fontSize: 11, color: '#78909C', fontWeight: '700', marginTop: 2 },
  abaSlider: { flexDirection: 'row', backgroundColor: '#E8EEF5', borderRadius: 16, padding: 5, marginBottom: 14 },
  abaBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, borderRadius: 12 },
  abaBtnOn: { backgroundColor: '#1A4371' },
  abaBtnTxt: { color: '#1A4371', fontSize: 12, fontWeight: '800' },
  abaBtnTxtOn: { color: '#FFF' },
  card: { backgroundColor: '#FFF', padding: 18, borderRadius: 18, elevation: 3, marginBottom: 16 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 12 },
  cardEyebrow: { color: '#1A4371', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 },
  cardTitle: { color: '#263238', fontSize: 18, fontWeight: 'bold' },
  pickerBox: { backgroundColor: '#F9F9F9', borderRadius: 10, borderWidth: 1, borderColor: '#EEE', marginBottom: 14 },
  inputPadrao: { backgroundColor: '#F9F9F9', padding: 13, borderRadius: 10, borderWidth: 1, borderColor: '#EEE', marginBottom: 14 },
  tipoRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  tipoBtn: { flex: 1, backgroundColor: '#F2F4F7', borderWidth: 1, borderColor: '#E0E0E0', borderRadius: 12, padding: 12, alignItems: 'center' },
  tipoBtnOn: { backgroundColor: '#1A4371', borderColor: '#1A4371' },
  tipoBtnTxt: { color: '#455A64', fontWeight: '800' },
  tipoBtnTxtOn: { color: '#FFF' },
  semestreGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  semestreChip: { minWidth: 72, padding: 10, borderRadius: 14, backgroundColor: '#F2F4F7', borderWidth: 1, borderColor: '#E0E0E0', alignItems: 'center' },
  semestreChipOn: { backgroundColor: '#1A4371', borderColor: '#1A4371' },
  semestreChipTit: { color: '#263238', fontWeight: 'bold', fontSize: 15 },
  semestreChipTitOn: { color: '#FFF' },
  semestreChipSub: { color: '#78909C', fontSize: 11, marginTop: 2 },
  semestreChipSubOn: { color: '#DDEBFF' },
  totalPill: { backgroundColor: '#E8F5E9', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  totalPillTxt: { color: '#2E7D32', fontSize: 11, fontWeight: '800' },
  sliderLabel: { color: '#78909C', fontSize: 12, fontWeight: '800', marginBottom: 8 },
  filtroSlider: { gap: 8, paddingRight: 8, paddingBottom: 12 },
  filtroChip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: '#F2F4F7', borderWidth: 1, borderColor: '#E0E0E0' },
  filtroChipOn: { backgroundColor: '#1A4371', borderColor: '#1A4371' },
  filtroChipTxt: { color: '#455A64', fontWeight: '800', fontSize: 12 },
  filtroChipTxtOn: { color: '#FFF' },
  inputBuscaGrade: { backgroundColor: '#F9F9F9', padding: 13, borderRadius: 10, borderWidth: 1, borderColor: '#EEE', marginBottom: 12 },
  gradeLista: { gap: 10 },
  gradeCard: { backgroundColor: '#F8FAFC', borderRadius: 16, borderWidth: 1, borderColor: '#E1E8EE', padding: 14 },
  gradeCardSelecionada: { borderColor: '#B22222', backgroundColor: '#FFF8F8' },
  gradeSelectRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  gradeCurso: { color: '#1A4371', fontSize: 11, fontWeight: '900', textTransform: 'uppercase', marginBottom: 6 },
  gradeNome: { color: '#263238', fontSize: 16, fontWeight: 'bold', minHeight: 40 },
  gradeMeta: { color: '#78909C', fontSize: 12, marginTop: 4 },
  gradeAcoes: { flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 8 },
  gradeBtnEdit: { flex: 1, backgroundColor: '#1A4371', borderRadius: 10, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  gradeBtnTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 12 },
  gradeBtnDel: { width: 42, height: 38, borderRadius: 10, backgroundColor: '#FFEBEE', alignItems: 'center', justifyContent: 'center' },
  btnExcluirLote: { backgroundColor: '#B22222', borderRadius: 12, paddingVertical: 11, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginBottom: 12 },
  btnExcluirLoteTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 12 },
  visualGradeCard: { backgroundColor: '#F8FAFC', borderRadius: 16, borderWidth: 1, borderColor: '#E1E8EE', padding: 14, marginBottom: 12 },
  ementaCard: { marginTop: 10, backgroundColor: '#FFF', borderRadius: 12, borderWidth: 1, borderColor: '#E8EEF5', padding: 12 },
  ementaMateria: { color: '#263238', fontWeight: 'bold', fontSize: 15, marginBottom: 8 },
  ementaProfessor: { color: '#6A1B9A', fontSize: 12, fontWeight: '800', marginBottom: 6 },
  ementaPdf: { color: '#B22222', fontSize: 12, fontWeight: '800', marginBottom: 6 },
  ementaTitulo: { color: '#1A4371', fontSize: 12, fontWeight: '800', marginTop: 6 },
  ementaTexto: { color: '#607D8B', fontSize: 13, lineHeight: 18, marginTop: 3 },
  inputBusca: { backgroundColor: '#F9F9F9', padding: 13, borderRadius: 10, borderWidth: 1, borderColor: '#EEE', marginBottom: 12 },
  materiaCard: { borderRadius: 12, borderWidth: 1, borderColor: '#EEF1F5', marginBottom: 10, backgroundColor: '#FFF', overflow: 'hidden' },
  materiaCardOn: { backgroundColor: '#FBFFF7', borderColor: '#C5E1A5' },
  materiaRow: { flexDirection: 'row', alignItems: 'center', padding: 13 },
  materiaNome: { marginLeft: 10, color: '#37474F', fontWeight: '600', flex: 1 },
  conteudoBox: { paddingHorizontal: 13, paddingBottom: 13 },
  conteudoLabel: { color: '#2E7D32', fontSize: 12, fontWeight: '800', marginBottom: 6, marginTop: 4 },
  pickerProfessorBox: { backgroundColor: '#FFF', borderWidth: 1, borderColor: '#DCD6EA', borderRadius: 10, marginBottom: 8 },
  avisoProfessorGrade: { color: '#B22222', fontSize: 12, marginBottom: 8 },
  pdfRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  btnPdf: { flex: 1, borderWidth: 1, borderColor: '#FFCDD2', backgroundColor: '#FFF8F8', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  btnPdfTxt: { color: '#B22222', fontWeight: 'bold', marginLeft: 6, fontSize: 12 },
  btnPdfRemove: { width: 40, height: 40, borderRadius: 10, backgroundColor: '#FFEBEE', alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  pdfNome: { color: '#78909C', fontSize: 12, marginBottom: 8 },
  inputConteudo: {
    minHeight: 76,
    textAlignVertical: 'top',
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#DCE7D3',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    color: '#37474F',
  },
  emptyTxt: { textAlign: 'center', color: '#78909C', padding: 16 },
  btnSalvar: { marginTop: 10, backgroundColor: '#B22222', borderRadius: 12, padding: 16, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  btnSalvarTxt: { color: '#FFF', fontWeight: 'bold' },
});
