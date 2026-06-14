import { useEdgeToEdgeScreen } from '../hooks/useEdgeToEdgeScreen';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
  StatusBar,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AppButton from '../components/AppButton';
import { Picker } from '@react-native-picker/picker';
import { getApiUrl } from '../config/api';

async function lerRespostaFetch(res) {
  const text = await res.text();
  if (!text || !text.trim()) {
    return { okJson: false, status: res.status, data: {}, rawSnippet: '(resposta vazia)' };
  }
  try {
    return { okJson: true, status: res.status, data: JSON.parse(text), rawSnippet: '' };
  } catch {
    return {
      okJson: false,
      status: res.status,
      data: {},
      rawSnippet: text.trim().slice(0, 200),
    };
  }
}

const MESES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const COLS_SEMANA = 7;
const CALENDAR_H_MARGIN = 16;

const TIPOS_EVENTO = [
  { value: 'prova', label: 'Prova' },
  { value: 'trabalho', label: 'Trabalho' },
  { value: 'atividade', label: 'Atividade' },
  { value: 'evento', label: 'Evento escolar' },
  { value: 'outro', label: 'Outro' },
];

const ROTULO_TIPO = TIPOS_EVENTO.reduce((acc, x) => {
  acc[x.value] = x.label;
  return acc;
}, {});

function pad2(n) {
  return String(n).padStart(2, '0');
}

function hojeIso() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatarDataBR(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const [a, m, d] = dateStr.split('-');
  if (!a || !m || !d) return dateStr;
  return `${d}/${m}/${a}`;
}

function formatarDataCurta(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const [, m, d] = dateStr.split('-');
  if (!m || !d) return dateStr;
  return `${d}/${m}`;
}

function buildMonthCells(ano, mes) {
  const lastDay = new Date(ano, mes, 0).getDate();
  const first = new Date(ano, mes - 1, 1);
  const offsetDom = first.getDay(); // 0 = domingo — semana começa no domingo
  const cells = [];
  for (let i = 0; i < offsetDom; i += 1) cells.push({ key: `e-${i}`, empty: true });
  for (let d = 1; d <= lastDay; d += 1) {
    cells.push({
      key: `d-${d}`,
      empty: false,
      day: d,
      dateStr: `${ano}-${pad2(mes)}-${pad2(d)}`,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ key: `t-${cells.length}`, empty: true });
  }
  return cells;
}

function chunkWeeks(cells) {
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

function corTipo(tipo) {
  switch (tipo) {
    case 'prova':
      return '#C62828';
    case 'trabalho':
      return '#1565C0';
    case 'atividade':
      return '#2E7D32';
    case 'evento':
      return '#6A1B9A';
    default:
      return '#546E7A';
  }
}

function iconeTipo(tipo) {
  switch (tipo) {
    case 'prova':
      return 'clipboard-text-outline';
    case 'trabalho':
      return 'file-document-edit-outline';
    case 'atividade':
      return 'pencil-outline';
    case 'evento':
      return 'calendar-star';
    default:
      return 'bookmark-outline';
  }
}

export default function CalendarioAcademico({ user, onBack, theme, modo }) {
  const { headerPadTop } = useEdgeToEdgeScreen(12);
  const { width: windowWidth } = useWindowDimensions();
  const cellSize = Math.floor((windowWidth - CALENDAR_H_MARGIN * 2) / COLS_SEMANA);
  const podeEditar = modo === 'professor';
  const primary = theme?.primary || '#1A237E';
  const secondary = theme?.secondary || '#3949AB';
  const pale = theme?.pale || '#E8EAF6';

  const hoje = new Date();
  const [anoVer, setAnoVer] = useState(hoje.getFullYear());
  const [mesVer, setMesVer] = useState(hoje.getMonth() + 1);
  const [loading, setLoading] = useState(true);
  const [lista, setLista] = useState([]);
  const [turmasProfessor, setTurmasProfessor] = useState([]);

  const [modalDia, setModalDia] = useState(null);
  const [modalForm, setModalForm] = useState(false);

  const [tipoNovo, setTipoNovo] = useState('prova');
  const [turmaNovoId, setTurmaNovoId] = useState(0);
  const [tituloNovo, setTituloNovo] = useState('');
  const [descNovo, setDescNovo] = useState('');
  const [horaNovo, setHoraNovo] = useState('');
  const [dataFormStr, setDataFormStr] = useState('');
  const [salvando, setSalvando] = useState(false);

  const parsedUserId = parseInt(user?.id, 10);
  const uid = Number.isFinite(parsedUserId) ? parsedUserId : null;

  const carregarMes = useCallback(async () => {
    if (uid === null) {
      Alert.alert(
        'Sessão',
        'Usuário sem identificador válido — faça login novamente ou confira os dados cadastrais.',
      );
      setLoading(false);
      setLista([]);
      return;
    }
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const url = `${baseUrl}/usuario/${encodeURIComponent(uid)}/agenda?ano=${anoVer}&mes=${mesVer}`;
      const res = await fetch(url);
      const { okJson, status, data: j, rawSnippet } = await lerRespostaFetch(res);

      if (!okJson) {
        Alert.alert(
          'Calendário',
          rawSnippet.includes('<')
            ? `O servidor respondeu com HTML (${status}), não JSON. Reinicie o Node da API ou confira se o IP/porta estão certos (${baseUrl}).`
            : `Resposta não é JSON (HTTP ${status}): ${rawSnippet || '(vazio)'}\nConfira URL: ${url}`,
        );
        setLista([]);
        return;
      }

      if (status === 503 || !j.success) {
        setLista([]);
        Alert.alert(
          status === 503 ? 'Calendário' : 'Aviso',
          j.message || 'Não foi possível obter os eventos deste mês.',
        );
        return;
      }

      setLista(Array.isArray(j.lista) ? j.lista : []);
    } catch (e) {
      const nome = typeof e?.message === 'string' ? e.message : String(e || '');
      const ehRede =
        nome.includes('Network request failed') ||
        nome.includes('Failed to fetch') ||
        nome.includes('ECONNREFUSED') ||
        nome.includes('ETIMEDOUT');
      Alert.alert(
        ehRede ? 'Conexão' : 'Calendário',
        ehRede
          ? 'Não alcançou o servidor HTTP. Celular e PC na mesma Wi‑Fi; IP em api.js igual ao IPv4 da máquina que roda a API (porta 3000); servidor Node iniciado.'
          : `Não foi possível carregar: ${nome}`,
      );
      setLista([]);
    } finally {
      setLoading(false);
    }
  }, [uid, anoVer, mesVer]);

  const carregarTurmasProf = useCallback(async () => {
    if (!podeEditar || !uid) return;
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/${uid}/turmas`);
      const j = await res.json();
      if (j.success && Array.isArray(j.lista)) {
        setTurmasProfessor(j.lista);
        if (j.lista.length === 1) setTurmaNovoId(j.lista[0].id);
        else setTurmaNovoId(0);
      }
    } catch {
      setTurmasProfessor([]);
    }
  }, [podeEditar, uid]);

  useEffect(() => {
    carregarMes();
  }, [carregarMes]);

  useEffect(() => {
    carregarTurmasProf();
  }, [carregarTurmasProf]);

  const porData = useMemo(() => {
    const m = {};
    for (const ev of lista) {
      const k = ev.data_evento;
      if (!m[k]) m[k] = [];
      m[k].push(ev);
    }
    return m;
  }, [lista]);

  const cells = useMemo(() => buildMonthCells(anoVer, mesVer), [anoVer, mesVer]);
  const weeks = useMemo(() => chunkWeeks(cells), [cells]);

  const mudarMes = (delta) => {
    let m = mesVer + delta;
    let a = anoVer;
    if (m > 12) {
      m = 1;
      a += 1;
    } else if (m < 1) {
      m = 12;
      a -= 1;
    }
    setMesVer(m);
    setAnoVer(a);
  };

  const abrirDia = (dateStr) => {
    setModalDia(dateStr);
  };

  const abrirNovoParaData = (dateStr) => {
    setDataFormStr(dateStr);
    setTipoNovo('prova');
    setTituloNovo('');
    setDescNovo('');
    setHoraNovo('');
    if (turmasProfessor.length === 1) setTurmaNovoId(turmasProfessor[0].id);
    else setTurmaNovoId(0);
    setModalForm(true);
    setModalDia(null);
  };

  const excluirEvento = async (ev) => {
    if (!uid) return;
    Alert.alert('Remover', `Excluir «${ev.titulo}»?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            const baseUrl = await getApiUrl();
            const res = await fetch(
              `${baseUrl}/professor/agenda/eventos/${ev.id}?id_professor=${uid}`,
              { method: 'DELETE' },
            );
            const j = await res.json();
            if (j.success) {
              await carregarMes();
              const restantes = (porData[ev.data_evento] || []).filter((x) => x.id !== ev.id);
              if (restantes.length === 0 && modalDia === ev.data_evento) setModalDia(null);
            } else {
              Alert.alert('Erro', j.message || 'Não foi possível excluir.');
            }
          } catch {
            Alert.alert('Erro', 'Falha ao excluir o evento.');
          }
        },
      },
    ]);
  };

  const salvarNovo = async () => {
    if (!uid || !tituloNovo.trim() || !dataFormStr.trim()) {
      Alert.alert('Formulário', 'Preencha título e data.');
      return;
    }
    if (!turmaNovoId || turmaNovoId <= 0) {
      Alert.alert('Turma', 'Selecione a turma.');
      return;
    }
    setSalvando(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/agenda/eventos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_professor: uid,
          id_turma: turmaNovoId,
          tipo: tipoNovo,
          titulo: tituloNovo.trim(),
          descricao: descNovo.trim(),
          data_evento: dataFormStr.trim(),
          hora: horaNovo.trim(),
        }),
      });
      const j = await res.json();
      if (res.ok && j.success) {
        setModalForm(false);
        await carregarMes();
        const [yy, mm, dd] = dataFormStr.split('-').map((x) => parseInt(x, 10));
        if (!Number.isNaN(yy)) {
          setAnoVer(yy);
          setMesVer(mm);
        }
      } else {
        Alert.alert('Erro', j.message || 'Não foi possível salvar.');
      }
    } catch {
      Alert.alert('Erro', 'Falha ao conectar ao servidor.');
    } finally {
      setSalvando(false);
    }
  };

  const eventosModalDia = modalDia ? porData[modalDia] || [] : [];
  const hojeStr = hojeIso();
  const eventosHoje = porData[hojeStr] || [];
  const proximosEventos = useMemo(() => {
    return [...lista]
      .filter((ev) => ev.data_evento >= hojeStr)
      .sort((a, b) => {
        const da = `${a.data_evento || ''} ${a.hora || ''}`;
        const db = `${b.data_evento || ''} ${b.hora || ''}`;
        return da.localeCompare(db);
      })
      .slice(0, 4);
  }, [hojeStr, lista]);
  const totaisPorTipo = useMemo(() => {
    return lista.reduce((acc, ev) => {
      const k = ev.tipo || 'outro';
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {});
  }, [lista]);

  const semTurmaAluno =
    !podeEditar && (!user?.id_turma || user.id_turma === null);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={primary} />

      <View style={[styles.header, { backgroundColor: primary , paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack} style={styles.hdrBtn}>
          <MaterialCommunityIcons name="arrow-left" size={24} color="#FFF" />
        </TouchableOpacity>
        <View style={styles.hdrTextBox}>
          <Text style={styles.hdrTitle}>Calendário acadêmico</Text>
          <Text style={styles.hdrSub}>{podeEditar ? 'Organize avaliações e atividades da turma' : 'Acompanhe provas, trabalhos e eventos do curso'}</Text>
        </View>
        <TouchableOpacity onPress={carregarMes} style={styles.hdrBtn}>
          <MaterialCommunityIcons name="refresh" size={22} color="#FFF" />
        </TouchableOpacity>
      </View>

      {semTurmaAluno ? (
        <View style={styles.avisoTurma}>
          <MaterialCommunityIcons name="school-outline" size={40} color={secondary} />
          <Text style={styles.avisoTxt}>
            Você ainda não está vinculado a uma turma. Quando o administrador associar sua turma, os compromissos aparecerão aqui.
          </Text>
        </View>
      ) : null}

      <View style={[styles.heroCard, { borderColor: `${secondary}22` }]}>
        <View style={[styles.heroIcon, { backgroundColor: pale }]}>
          <MaterialCommunityIcons name="calendar-check-outline" size={28} color={secondary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.heroTitle, { color: primary }]}>
            {eventosHoje.length ? `${eventosHoje.length} compromisso(s) hoje` : 'Nenhum compromisso hoje'}
          </Text>
          <Text style={styles.heroSub}>
            {lista.length} evento(s) em {MESES_PT[mesVer - 1].toLowerCase()}.
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.todayBtn, { backgroundColor: `${secondary}16` }]}
          onPress={() => {
            const d = new Date();
            setAnoVer(d.getFullYear());
            setMesVer(d.getMonth() + 1);
          }}
        >
          <Text style={[styles.todayBtnTxt, { color: secondary }]}>Hoje</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.toolbar, { borderBottomColor: pale }]}>
        <TouchableOpacity onPress={() => mudarMes(-1)} style={styles.navMes}>
          <MaterialCommunityIcons name="chevron-left" size={28} color={primary} />
        </TouchableOpacity>
        <Text style={[styles.titMes, { color: primary }]}>
          {MESES_PT[mesVer - 1]} {anoVer}
        </Text>
        <TouchableOpacity onPress={() => mudarMes(1)} style={styles.navMes}>
          <MaterialCommunityIcons name="chevron-right" size={28} color={primary} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={{ paddingBottom: podeEditar ? 100 : 24 }}>
        {loading ? (
          <ActivityIndicator style={{ marginTop: 28 }} color={secondary} />
        ) : (
          <>
            <View style={[styles.calendarioWrap, { width: cellSize * COLS_SEMANA }]}>
            <View style={styles.rowDias}>
              {DIAS_SEMANA.map((d) => (
                <Text key={d} style={[styles.diaSemLabel, { width: cellSize }]}>
                  {d}
                </Text>
              ))}
            </View>
            <View style={styles.grid}>
              {weeks.map((week, wi) => (
                <View key={`week-${wi}`} style={styles.weekRow}>
                  {week.map((cell) => {
                if (cell.empty) {
                  return <View key={cell.key} style={[styles.celulaVazia, { width: cellSize, height: cellSize }]} />;
                }
                const tem = porData[cell.dateStr]?.length || 0;
                const marcado =
                  anoVer === hoje.getFullYear() &&
                  mesVer === hoje.getMonth() + 1 &&
                  cell.day === hoje.getDate();
                const eventosDia = porData[cell.dateStr] || [];
                return (
                  <TouchableOpacity
                    key={cell.key}
                    style={[
                      styles.celula,
                      { width: cellSize, height: cellSize },
                      marcado && { borderColor: secondary, borderWidth: 2, backgroundColor: `${secondary}10` },
                      tem > 0 && !marcado && { backgroundColor: '#FFFFFF', borderColor: `${secondary}33` },
                    ]}
                    activeOpacity={0.7}
                    onPress={() => abrirDia(cell.dateStr)}
                  >
                    <Text style={[styles.numDia, { color: primary }]}>{cell.day}</Text>
                    {tem > 0 ? (
                      <View style={styles.pontinhos}>
                        {eventosDia.slice(0, 3).map((ev) => (
                          <View
                            key={ev.id}
                            style={[styles.ponto, { backgroundColor: corTipo(ev.tipo) }]}
                          />
                        ))}
                      </View>
                    ) : null}
                    {tem > 3 ? <Text style={styles.maisEventos}>+{tem - 3}</Text> : null}
                  </TouchableOpacity>
                );
                  })}
                </View>
              ))}
            </View>
            </View>

            <View style={styles.proximosBox}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.secTitle, { color: secondary }]}>Próximos compromissos</Text>
                <Text style={styles.secHint}>{proximosEventos.length ? 'Toque no dia para detalhes' : 'Agenda livre'}</Text>
              </View>
              {proximosEventos.length === 0 ? (
                <View style={styles.emptyPanel}>
                  <MaterialCommunityIcons name="calendar-blank-outline" size={28} color="#90A4AE" />
                  <Text style={styles.emptyPanelTxt}>Nenhum evento futuro neste mês.</Text>
                </View>
              ) : (
                proximosEventos.map((ev) => (
                  <TouchableOpacity
                    key={ev.id}
                    style={[styles.nextCard, { borderLeftColor: corTipo(ev.tipo) }]}
                    activeOpacity={0.85}
                    onPress={() => abrirDia(ev.data_evento)}
                  >
                    <View style={[styles.nextIcon, { backgroundColor: `${corTipo(ev.tipo)}18` }]}>
                      <MaterialCommunityIcons name={iconeTipo(ev.tipo)} size={21} color={corTipo(ev.tipo)} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.nextTitle} numberOfLines={1}>{ev.titulo}</Text>
                      <Text style={styles.nextMeta} numberOfLines={1}>
                        {ROTULO_TIPO[ev.tipo] || 'Evento'} · {formatarDataCurta(ev.data_evento)}{ev.hora ? ` · ${ev.hora}` : ''}
                      </Text>
                      <Text style={styles.nextTurma} numberOfLines={1}>{ev.nome_turma || 'Turma'}{ev.turno_turma ? ` · ${ev.turno_turma}` : ''}</Text>
                    </View>
                    <MaterialCommunityIcons name="chevron-right" size={22} color="#B0BEC5" />
                  </TouchableOpacity>
                ))
              )}
            </View>

            <View style={styles.legendaBox}>
              <Text style={[styles.secTitle, { color: secondary }]}>Tipos do mês</Text>
              <View style={styles.legLinhas}>
                {TIPOS_EVENTO.map((t) => (
                  <View key={t.value} style={[styles.legItem, { borderColor: `${corTipo(t.value)}22` }]}>
                    <View style={[styles.legBol, { backgroundColor: corTipo(t.value) }]} />
                    <Text style={styles.legTxt}>{t.label}</Text>
                    <Text style={[styles.legCount, { color: corTipo(t.value) }]}>{totaisPorTipo[t.value] || 0}</Text>
                  </View>
                ))}
              </View>
            </View>
          </>
        )}
      </ScrollView>

      {podeEditar ? (
        <TouchableOpacity
          style={[styles.fab, { backgroundColor: secondary }]}
          activeOpacity={0.85}
          onPress={() => {
            const mesmoMes =
              anoVer === hoje.getFullYear() && mesVer === hoje.getMonth() + 1;
            const ultimo = new Date(anoVer, mesVer, 0).getDate();
            const dia = mesmoMes ? Math.min(hoje.getDate(), ultimo) : 1;
            const d = `${anoVer}-${pad2(mesVer)}-${pad2(dia)}`;
            abrirNovoParaData(d);
          }}
          disabled={turmasProfessor.length === 0}
        >
          <MaterialCommunityIcons name="plus" size={30} color="#FFF" />
        </TouchableOpacity>
      ) : null}

      {/* Modal lista do dia */}
      <Modal transparent animationType="fade" visible={!!modalDia} onRequestClose={() => setModalDia(null)}>
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setModalDia(null)} />
          <View style={styles.sheet}>
            <Text style={[styles.sheetTitle, { color: primary }]}>
              {modalDia ? formatarDataBR(modalDia) : ''}
            </Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {eventosModalDia.length === 0 ? (
                <Text style={styles.sheetEmpty}>Nada agendado neste dia.</Text>
              ) : (
                eventosModalDia.map((ev) => (
                  <View key={ev.id} style={[styles.evCard, { borderLeftColor: corTipo(ev.tipo) }]}>
                    <View style={[styles.evIcon, { backgroundColor: `${corTipo(ev.tipo)}18` }]}>
                      <MaterialCommunityIcons name={iconeTipo(ev.tipo)} size={20} color={corTipo(ev.tipo)} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.evTipo}>{ROTULO_TIPO[ev.tipo] || ev.tipo}</Text>
                      <Text style={styles.evTit}>{ev.titulo}</Text>
                      <Text style={styles.evTurma}>{ev.nome_turma}{ev.turno_turma ? ` · ${ev.turno_turma}` : ''}</Text>
                      {ev.hora ? <Text style={styles.evHora}>{ev.hora}</Text> : null}
                      {ev.descricao ? <Text style={styles.evDesc}>{ev.descricao}</Text> : null}
                    </View>
                    {podeEditar && Number(ev.id_professor) === Number(uid) ? (
                      <TouchableOpacity onPress={() => excluirEvento(ev)} hitSlop={12}>
                        <MaterialCommunityIcons name="trash-can-outline" size={22} color="#B71C1C" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))
              )}
            </ScrollView>
            {podeEditar && turmasProfessor.length > 0 ? (
              <AppButton title="Lançar nesta data" icon="calendar-plus" color={secondary} onPress={() => modalDia && abrirNovoParaData(modalDia)} style={{ marginTop: 10 }} />
            ) : null}
            <AppButton title="Fechar" variant="ghost" color={primary} onPress={() => setModalDia(null)} fullWidth={false} style={{ alignSelf: 'center', marginTop: 4 }} />
          </View>
        </View>
      </Modal>

      {/* Modal formulário novo */}
      <Modal transparent animationType="slide" visible={modalForm} onRequestClose={() => !salvando && setModalForm(false)}>
        <View style={[styles.modalOverlay, styles.modalCenter]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.formWrap}>
            <Text style={[styles.formTit, { color: primary }]}>Novo lançamento</Text>
            <Text style={styles.formHint}>Visível para todos os alunos da turma selecionada.</Text>

            <Text style={styles.lab}>Data (AAAA-MM-DD)</Text>
            <TextInput
              style={styles.inp}
              value={dataFormStr}
              onChangeText={setDataFormStr}
              placeholder="2026-05-15"
              placeholderTextColor="#999"
              autoCapitalize="none"
            />

            <Text style={styles.lab}>Turma</Text>
            <View style={[styles.inpPick, turmasProfessor.length === 0 ? { opacity: 0.5 } : {}]}>
              <Picker selectedValue={turmaNovoId} enabled={turmasProfessor.length > 0} onValueChange={setTurmaNovoId}>
                <Picker.Item label="— selecione —" value={0} color="#333" />
                {turmasProfessor.map((t) => (
                  <Picker.Item key={t.id} label={`${t.nome_turma} (${t.periodo})`} value={t.id} color="#333" />
                ))}
              </Picker>
            </View>

            <Text style={styles.lab}>Tipo</Text>
            <View style={styles.inpPick}>
              <Picker selectedValue={tipoNovo} onValueChange={setTipoNovo}>
                {TIPOS_EVENTO.map((t) => (
                  <Picker.Item key={t.value} label={t.label} value={t.value} color="#333" />
                ))}
              </Picker>
            </View>

            <Text style={styles.lab}>Título</Text>
            <TextInput
              style={styles.inp}
              value={tituloNovo}
              onChangeText={setTituloNovo}
              placeholder="Prova de Matemática P1"
            />

            <Text style={styles.lab}>Descrição (opcional)</Text>
            <TextInput
              style={[styles.inp, styles.inpMult]}
              value={descNovo}
              onChangeText={setDescNovo}
              multiline
              placeholder="Conteúdo, sala, observações..."
            />

            <Text style={styles.lab}>Horário (opcional, HH:MM)</Text>
            <TextInput
              style={styles.inp}
              value={horaNovo}
              onChangeText={setHoraNovo}
              placeholder="14:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />

            <AppButton title="Salvar" icon="content-save-outline" color={secondary} onPress={salvarNovo} loading={salvando} disabled={salvando} style={{ marginTop: 10 }} />
            <AppButton title="Cancelar" variant="ghost" color={primary} onPress={() => !salvando && setModalForm(false)} fullWidth={false} style={{ alignSelf: 'center', marginTop: 4 }} />
          </ScrollView>
        </View>
      </Modal>

      {podeEditar && turmasProfessor.length === 0 && !loading ? (
        <View style={styles.bandaAviso}>
          <MaterialCommunityIcons name="alert-outline" size={18} color="#B71C1C" />
          <Text style={styles.bandaTxt}>Cadastre-se em pelo menos uma turma para poder lançar eventos.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F4F7FB' },
  header: {
    paddingBottom: 20,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    elevation: 6,
  },
  hdrBtn: { padding: 10, borderRadius: 12 },
  hdrTextBox: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  hdrTitle: { color: '#FFF', fontSize: 19, fontWeight: '800' },
  hdrSub: { color: 'rgba(255,255,255,0.78)', fontSize: 12, marginTop: 4, textAlign: 'center' },

  heroCard: {
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 10,
    backgroundColor: '#FFF',
    borderRadius: 20,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
  },
  heroIcon: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  heroTitle: { fontSize: 16, fontWeight: '900' },
  heroSub: { color: '#78909C', fontSize: 12, marginTop: 3 },
  todayBtn: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, marginLeft: 8 },
  todayBtnTxt: { fontSize: 12, fontWeight: '900' },

  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    backgroundColor: '#F4F7FB',
  },
  titMes: { fontSize: 18, fontWeight: '900' },
  navMes: { padding: 6, borderRadius: 12, backgroundColor: '#FFF' },

  body: { flex: 1 },

  rowDias: {
    flexDirection: 'row',
  },
  calendarioWrap: {
    alignSelf: 'center',
    marginTop: 12,
  },
  diaSemLabel: {
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '900',
    color: '#78909C',
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  grid: {
    backgroundColor: '#FFF',
    borderRadius: 18,
    paddingVertical: 4,
    elevation: 2,
    overflow: 'hidden',
  },
  weekRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
  },
  celulaVazia: {
    backgroundColor: 'transparent',
  },
  celula: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#ECEFF1',
    backgroundColor: '#FFF',
  },
  numDia: { fontSize: 14, fontWeight: '900' },
  pontinhos: {
    flexDirection: 'row',
    gap: 3,
    marginTop: 4,
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  ponto: { width: 6, height: 6, borderRadius: 3 },
  maisEventos: { color: '#78909C', fontSize: 9, fontWeight: '800', marginTop: 2 },

  proximosBox: { marginHorizontal: 16, marginTop: 18 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  secTitle: { fontSize: 13, fontWeight: '900', letterSpacing: 0.8, textTransform: 'uppercase' },
  secHint: { color: '#90A4AE', fontSize: 11, fontWeight: '700' },
  emptyPanel: { backgroundColor: '#FFF', borderRadius: 16, padding: 18, alignItems: 'center', elevation: 1 },
  emptyPanelTxt: { color: '#78909C', fontSize: 13, marginTop: 6, fontWeight: '700' },
  nextCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 13,
    marginBottom: 10,
    borderLeftWidth: 5,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 1,
  },
  nextIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  nextTitle: { color: '#263238', fontSize: 14, fontWeight: '900' },
  nextMeta: { color: '#546E7A', fontSize: 12, fontWeight: '700', marginTop: 3 },
  nextTurma: { color: '#90A4AE', fontSize: 11, marginTop: 2 },

  legendaBox: { marginHorizontal: 16, marginTop: 12 },
  legLinhas: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  legItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', borderWidth: 1, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 10 },
  legBol: { width: 10, height: 10, borderRadius: 5, marginRight: 6 },
  legTxt: { fontSize: 12, color: '#455A64', fontWeight: '800' },
  legCount: { fontSize: 12, fontWeight: '900', marginLeft: 7 },

  fab: {
    position: 'absolute',
    bottom: 28,
    right: 22,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalCenter: {
    justifyContent: 'center',
    paddingHorizontal: 16,
  },

  sheet: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
    maxHeight: '75%',
  },
  sheetTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 12 },
  sheetEmpty: { color: '#888', marginVertical: 20, textAlign: 'center' },
  evCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FAFAFA',
    marginBottom: 10,
    borderLeftWidth: 5,
    gap: 8,
  },
  evIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  evTipo: { fontSize: 11, fontWeight: '800', color: '#666', textTransform: 'uppercase' },
  evTit: { fontSize: 16, fontWeight: 'bold', color: '#222', marginTop: 2 },
  evTurma: { fontSize: 13, color: '#555', marginTop: 4 },
  evHora: { fontSize: 13, fontWeight: '600', color: '#1565C0' },
  evDesc: { fontSize: 13, color: '#666', marginTop: 6, lineHeight: 18 },
  btnPrim: {
    marginTop: 10,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  btnPrimTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  btnGhost: { paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  btnGhostTxt: { fontWeight: '600', fontSize: 15 },

  formWrap: { backgroundColor: '#FFF', borderRadius: 20, padding: 20 },
  formTit: { fontSize: 20, fontWeight: 'bold' },
  formHint: { fontSize: 13, color: '#666', marginBottom: 16, marginTop: 6 },

  lab: { fontSize: 12, fontWeight: '600', color: '#555', marginTop: 10, marginBottom: 4 },
  inp: {
    borderWidth: 1,
    borderColor: '#DDD',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    color: '#222',
    backgroundColor: '#FFF',
  },
  inpMult: { minHeight: 80, textAlignVertical: 'top' },
  inpPick: { borderWidth: 1, borderColor: '#DDD', borderRadius: 12, overflow: 'hidden' },

  avisoTurma: { padding: 22, alignItems: 'center', gap: 10 },
  avisoTxt: { textAlign: 'center', color: '#455A64', lineHeight: 20, paddingHorizontal: 12 },

  bandaAviso: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFEBEE',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#FFCDD2',
  },
  bandaTxt: { flex: 1, fontSize: 12, color: '#B71C1C', lineHeight: 16 },
});
