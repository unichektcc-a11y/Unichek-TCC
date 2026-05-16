import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  ScrollView,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import { Picker } from '@react-native-picker/picker';

export default function GerenciarTurmas({ onBack }) {
  const [loading, setLoading] = useState(false);
  const [turmas, setTurmas] = useState([]);
  const [nomeAntigoSalvo, setNomeAntigoSalvo] = useState('');
  const [periodoOriginal, setPeriodoOriginal] = useState('');
  const [nomeTurma, setNomeTurma] = useState('');
  const [periodo, setPeriodo] = useState('Manhã');
  const [numSemestres, setNumSemestres] = useState(1);
  const [editandoId, setEditandoId] = useState(null);
  const [grupoAberto, setGrupoAberto] = useState(null);
  const scrollRef = useRef(null);

  const [modalAlunosVisivel, setModalAlunosVisivel] = useState(false);
  const [turmaAlunosPayload, setTurmaAlunosPayload] = useState(null); // { id, nome_turma }
  const [elencoLoading, setElencoLoading] = useState(false);
  const [elencoLista, setElencoLista] = useState([]);
  const [marcadosAlunos, setMarcadosAlunos] = useState({});
  const [buscaAlunosModal, setBuscaAlunosModal] = useState('');
  const [salvandoAlunos, setSalvandoAlunos] = useState(false);

  const irAoTopo = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    });
  };

  useEffect(() => {
    carregarDados();
  }, []);

  const carregarDados = async () => {
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/admin/turmas`);
      const data = await res.json();
      if (data.success) setTurmas(data.lista);
    } catch (e) {
      console.log(e);
    } finally {
      setLoading(false);
    }
  };

  const listaFiltradaModal = useMemo(() => {
    const q = buscaAlunosModal.trim().toLowerCase();
    if (!q) return elencoLista;
    const d = q.replace(/\D/g, '');
    return elencoLista.filter((a) => {
      const nome = String(a?.nome ?? '').toLowerCase();
      const ra = String(a?.ra ?? '').replace(/\s/g, '').toLowerCase();
      return nome.includes(q) || (d.length > 0 && ra.includes(d));
    });
  }, [elencoLista, buscaAlunosModal]);

  const abrirModalAlunos = useCallback(
    async (turmaLinha) => {
      const id = Number(turmaLinha?.id);
      if (!Number.isFinite(id)) return;
      setTurmaAlunosPayload({ id, nome_turma: turmaLinha.nome_turma || `#${id}` });
      setBuscaAlunosModal('');
      setMarcadosAlunos({});
      setElencoLista([]);
      setModalAlunosVisivel(true);
      setElencoLoading(true);
      try {
        const baseUrl = await getApiUrl();
        const res = await fetch(`${baseUrl}/admin/turmas/${id}/elenco-alunos-edicao`);
        const data = await res.json();
        if (!data.success) {
          Alert.alert('Turma', data.message || 'Não foi possível carregar o elenco.');
          setModalAlunosVisivel(false);
          return;
        }
        const lista = Array.isArray(data.lista) ? data.lista : [];
        setElencoLista(lista);
        const M = {};
        lista.forEach((row) => {
          if (row.nesta_turma && row.id != null) M[row.id] = true;
        });
        setMarcadosAlunos(M);
      } catch (e) {
        Alert.alert('Erro', 'Falha ao carregar alunos.');
        setModalAlunosVisivel(false);
      } finally {
        setElencoLoading(false);
      }
    },
    [],
  );

  const toggleMarcadoAluno = (idRow) => {
    const uid = Number(idRow);
    if (!Number.isFinite(uid)) return;
    setMarcadosAlunos((prev) => ({
      ...prev,
      [uid]: !prev[uid],
    }));
  };

  const salvarAlunosTurma = async () => {
    if (!turmaAlunosPayload?.id) return;
    const ids = Object.keys(marcadosAlunos)
      .map((k) => parseInt(k, 10))
      .filter((n) => marcadosAlunos[n] === true && Number.isFinite(n));
    setSalvandoAlunos(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/admin/turmas/${turmaAlunosPayload.id}/membros-alunos`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      let data = {};
      try {
        data = await res.json();
      } catch {
        Alert.alert('Servidor', 'Resposta inválida.');
        return;
      }
      if (!data.success) {
        Alert.alert('Turma', data.message || 'Não foi possível salvar.');
        return;
      }
      Alert.alert('Sucesso', data.message || 'Alunos atualizados.');
      setModalAlunosVisivel(false);
    } catch (e) {
      Alert.alert('Erro', 'Falha na conexão.');
    } finally {
      setSalvandoAlunos(false);
    }
  };

  const salvarTurmas = async () => {
    if (!nomeTurma) return Alert.alert('Erro', 'Nomeie a turma');
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();

      const url = editandoId ? `${baseUrl}/admin/turmas/GRUPO/editar` : `${baseUrl}/admin/turmas`;

      const corpo = {
        nome_turma: nomeTurma,
        periodo: periodo,
        semestres: numSemestres,
      };

      if (editandoId) {
        corpo.nomeAntigo = nomeAntigoSalvo;
        corpo.periodoAntigo = periodoOriginal;
      }

      const res = await fetch(url, {
        method: editandoId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      });

      const data = await res.json();

      if (data.success) {
        setNomeTurma('');
        setNumSemestres(1);
        setEditandoId(null);
        carregarDados();
        Alert.alert('Sucesso', data.message || 'Operação realizada!');
      } else {
        Alert.alert('Erro do Banco de Dados', data.message);
      }
    } catch (e) {
      Alert.alert('Erro no App', 'Falha na conexão: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  const excluirGrupo = (nomeBase, turno) => {
    Alert.alert('Atenção', `Excluir todas as turmas de ${nomeBase} (${turno})?`, [
      { text: 'Não' },
      {
        text: 'Sim',
        onPress: async () => {
          const baseUrl = await getApiUrl();
          await fetch(`${baseUrl}/admin/turmas/GRUPO/deletar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nomeBase, periodo: turno }),
          });
          carregarDados();
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack}>
          <MaterialCommunityIcons name="arrow-left" size={30} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Gestão de Turmas</Text>
        <View style={{ width: 30 }} />
      </View>

      <ScrollView ref={scrollRef} style={styles.content}>
        <View style={styles.avisoLista}>
          <MaterialCommunityIcons name="account-alert-outline" size={22} color="#1A4371" style={{ marginRight: 10 }} />
          <Text style={styles.avisoListaTxt}>
            <Text style={{ fontWeight: 'bold' }}>Utilizadores não são criados sozinhos pela API:</Text>
            cadastre alunos em «Usuários» ou rode no servidor{' '}
            <Text style={{ fontWeight: 'bold' }}>npm run seed:usuarios-demo</Text> dentro da pasta api-unichek (credenciais
            em api-unichek/credenciais-demo-usuarios.txt).
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{editandoId ? 'Editar Turma' : 'Gerar Novas Turmas'}</Text>

          <TextInput
            style={styles.input}
            placeholder="Nome Base (Ex: ADS)"
            value={nomeTurma}
            onChangeText={setNomeTurma}
          />

          <View style={styles.row}>
            {['Manhã', 'Tarde', 'Noite'].map((p) => (
              <TouchableOpacity key={p} style={[styles.miniBtn, periodo === p && styles.btnActive]} onPress={() => setPeriodo(p)}>
                <Text style={{ color: periodo === p ? '#FFF' : '#333' }}>{p}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Quantidade de Semestres:</Text>
          <View style={styles.pickerBox}>
            <Picker selectedValue={numSemestres} onValueChange={(v) => setNumSemestres(v)}>
              {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                <Picker.Item key={n} label={`${n} Semestre(s)`} value={n} />
              ))}
            </Picker>
          </View>

          <TouchableOpacity style={styles.btnSalvar} onPress={salvarTurmas}>
            <Text style={styles.btnSalvarText}>{editandoId ? 'SALVAR ALTERAÇÃO' : 'CRIAR EM LOTE'}</Text>
          </TouchableOpacity>

          {editandoId && (
            <TouchableOpacity
              onPress={() => {
                setEditandoId(null);
                setNomeTurma('');
              }}
              style={{ marginTop: 15, alignItems: 'center' }}
            >
              <Text style={{ color: '#B22222', fontWeight: 'bold' }}>Cancelar Edição</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={styles.subTitulo}>Grupos de Turmas</Text>

        {loading && turmas.length === 0 ? <ActivityIndicator size="large" color="#a52514" style={{ marginTop: 20 }} /> : null}

        {Array.from(new Set(turmas.map((t) => `${t.nome_turma.split(' - ')[0]}|${t.periodo}`)))
          .sort()
          .map((chave) => {
            const [nomeB, turno] = chave.split('|');
            const subs = turmas.filter((t) => t.nome_turma.startsWith(nomeB) && t.periodo === turno);
            const estaAberto = grupoAberto === chave;

            return (
              <View key={chave} style={styles.itemGrupoContainer}>
                <TouchableOpacity style={styles.itemLista} onPress={() => setGrupoAberto(estaAberto ? null : chave)}>
                  <View style={styles.iconCircle}>
                    <MaterialCommunityIcons name={estaAberto ? 'folder-open' : 'folder-table'} size={24} color="#FFF" />
                  </View>
                  <View style={{ flex: 1, marginLeft: 15 }}>
                    <Text style={styles.itemNome}>{nomeB}</Text>
                    <Text style={styles.itemSub}>{turno} | {subs.length} semestres</Text>
                  </View>

                  <TouchableOpacity
                    onPress={() => {
                      setEditandoId(subs[0].id);
                      setNomeTurma(nomeB);
                      setPeriodo(turno);
                      setNumSemestres(subs.length);

                      setNomeAntigoSalvo(nomeB);
                      setPeriodoOriginal(turno);
                      irAoTopo();
                    }}
                    style={{ marginRight: 15 }}
                  >
                    <MaterialCommunityIcons name="pencil" size={22} color="#1A4371" />
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => excluirGrupo(nomeB, turno)}>
                    <MaterialCommunityIcons name="folder-remove" size={24} color="#a52514" />
                  </TouchableOpacity>
                </TouchableOpacity>

                {estaAberto && (
                  <View style={styles.subLista}>
                    {subs
                      .sort((a, b) => a.nome_turma.localeCompare(b.nome_turma))
                      .map((s) => (
                        <View key={s.id} style={styles.subItemLinha}>
                          <View style={styles.subItemInfo}>
                            <MaterialCommunityIcons name="circle-small" size={20} color="#1A4371" />
                            <Text style={styles.subItemText}>{s.nome_turma}</Text>
                          </View>
                          <TouchableOpacity
                            style={styles.btnAlunosTurma}
                            onPress={() => abrirModalAlunos(s)}
                            accessibilityLabel="Editar alunos desta turma"
                          >
                            <MaterialCommunityIcons name="account-group-outline" size={20} color="#1A4371" />
                            <Text style={styles.btnAlunosTurmaTxt}>Alunos</Text>
                          </TouchableOpacity>
                        </View>
                      ))}
                  </View>
                )}
              </View>
            );
          })}
      </ScrollView>

      <Modal visible={modalAlunosVisivel} animationType="slide" transparent onRequestClose={() => setModalAlunosVisivel(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitulo}>Alunos da turma</Text>
              <TouchableOpacity onPress={() => setModalAlunosVisivel(false)} hitSlop={12}>
                <MaterialCommunityIcons name="close" size={26} color="#333" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSub}>{turmaAlunosPayload?.nome_turma || ''}</Text>
            <Text style={styles.modalAjuda}>
              Marque os alunos que pertencem a esta turma. Desmarcados saem apenas desta turma (ficam sem vínculo se não
              estiverem em outra). Ao marcar aluno de outra turma, ele é movido para esta.
            </Text>

            <TextInput
              style={styles.inputBuscaModal}
              placeholder="Buscar por nome ou RA"
              value={buscaAlunosModal}
              onChangeText={setBuscaAlunosModal}
              placeholderTextColor="#999"
            />

            {elencoLoading ? (
              <ActivityIndicator size="large" color="#a52514" style={{ padding: 24 }} />
            ) : (
              <ScrollView style={styles.modalLista} keyboardShouldPersistTaps="handled">
                {listaFiltradaModal.length === 0 ? (
                  <Text style={styles.vazioListaModal}>Nenhum aluno no sistema ou nada coincide com a busca.</Text>
                ) : (
                  listaFiltradaModal.map((a) => {
                    const marcado = !!marcadosAlunos[a.id];
                    const outra = a.id_turma && !a.nesta_turma && a.nome_turma_atual;
                    return (
                      <TouchableOpacity
                        key={a.id}
                        style={[styles.linhaCheck, marcado && styles.linhaCheckOn]}
                        onPress={() => toggleMarcadoAluno(a.id)}
                        activeOpacity={0.85}
                      >
                        <MaterialCommunityIcons name={marcado ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color="#1A4371" />
                        <View style={{ flex: 1, marginLeft: 10 }}>
                          <Text style={styles.linhaNome}>{a.nome}</Text>
                          <Text style={styles.linhaRa}>RA {a.ra || '—'}{outra ? ` · atual: ${a.nome_turma_atual}` : ''}</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            )}

            <TouchableOpacity style={styles.modalBtnSalvar} onPress={salvarAlunosTurma} disabled={salvandoAlunos || elencoLoading}>
              {salvandoAlunos ? <ActivityIndicator color="#FFF" /> : <Text style={styles.modalBtnSalvarTxt}>Guardar vínculos</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
  header: {
    backgroundColor: '#1A4371',
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  content: { flex: 1, padding: 15 },
  avisoLista: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#E3F2FD',
    padding: 14,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#90CAF9',
  },
  avisoListaTxt: { flex: 1, fontSize: 12, color: '#01579B', lineHeight: 18 },
  card: { backgroundColor: '#FFF', padding: 20, borderRadius: 15, elevation: 3, marginBottom: 25 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 15 },
  label: { fontSize: 14, color: '#666', marginBottom: 5, fontWeight: 'bold' },
  input: {
    backgroundColor: '#F9F9F9',
    padding: 15,
    borderRadius: 10,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#EEE',
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 15 },
  miniBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#EEE',
    marginHorizontal: 2,
    borderRadius: 8,
  },
  btnActive: { backgroundColor: '#1A4371' },
  pickerBox: { backgroundColor: '#F9F9F9', borderRadius: 10, borderWidth: 1, borderColor: '#EEE', marginBottom: 15 },
  btnSalvar: { backgroundColor: '#a52514', padding: 18, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  btnSalvarText: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  subTitulo: { fontSize: 16, fontWeight: 'bold', color: '#666', marginBottom: 10, marginLeft: 5 },
  itemGrupoContainer: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    marginBottom: 10,
    elevation: 1,
    overflow: 'hidden',
  },
  itemLista: { padding: 15, flexDirection: 'row', alignItems: 'center' },
  iconCircle: { backgroundColor: '#a52514', padding: 8, borderRadius: 10 },
  itemNome: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  itemSub: { fontSize: 13, color: '#888' },
  subLista: { backgroundColor: '#F0F4F8', paddingLeft: 12, paddingRight: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#E1E8EE' },
  subItemLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#DDE4EA',
  },
  subItemInfo: { flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0 },
  subItemText: { fontSize: 14, color: '#555', flexShrink: 1 },
  btnAlunosTurma: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: '#E8EAF6',
    borderRadius: 8,
    marginLeft: 8,
  },
  btnAlunosTurmaTxt: { marginLeft: 6, fontSize: 13, fontWeight: 'bold', color: '#1A4371' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    maxHeight: '88%',
    padding: 16,
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitulo: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  modalSub: { fontSize: 14, fontWeight: '600', color: '#1A4371', marginTop: 4 },
  modalAjuda: { fontSize: 12, color: '#666', marginTop: 10, lineHeight: 17 },
  inputBuscaModal: {
    marginTop: 12,
    backgroundColor: '#F5F5F5',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  modalLista: { marginTop: 10, maxHeight: 340 },
  vazioListaModal: { padding: 20, fontSize: 13, color: '#888', textAlign: 'center' },
  linhaCheck: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    marginBottom: 6,
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: '#EEE',
  },
  linhaCheckOn: { backgroundColor: '#E8F5E9', borderColor: '#A5D6A7' },
  linhaNome: { fontSize: 14, fontWeight: '600', color: '#333' },
  linhaRa: { fontSize: 12, color: '#777', marginTop: 2 },
  modalBtnSalvar: {
    marginTop: 14,
    backgroundColor: '#1A4371',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  modalBtnSalvarTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
});
