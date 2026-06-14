import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Picker } from '@react-native-picker/picker';
import { getApiUrl } from '../../config/api';
import AppButton from '../../components/AppButton';

const PROFESSOR_COLOR = '#1A237E';

function numId(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

export default function LancamentoTrabalhosProfessor({ user, onBack }) {
  const { headerPadTop } = useEdgeToEdgeScreen(12);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [materias, setMaterias] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [alunos, setAlunos] = useState([]);
  const [trabalhos, setTrabalhos] = useState([]);
  const [idMateria, setIdMateria] = useState('');
  const [idTurma, setIdTurma] = useState('');
  const [idAluno, setIdAluno] = useState('');
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [nota, setNota] = useState('');

  const pid = numId(user?.id);
  const turmasDaMateria = useMemo(() => {
    const m = materias.find((x) => Number(x.id) === Number(idMateria));
    const ids = new Set((m?.turmas_ids || []).map(Number));
    return turmas.filter((t) => ids.has(Number(t.id)));
  }, [idMateria, materias, turmas]);

  const carregar = useCallback(async () => {
    if (!Number.isFinite(pid)) return;
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const [rm, rt, rw] = await Promise.all([
        fetch(`${baseUrl}/professor/${pid}/materias`),
        fetch(`${baseUrl}/professor/${pid}/turmas`),
        fetch(`${baseUrl}/professor/${pid}/trabalhos`),
      ]);
      const jm = await rm.json();
      const jt = await rt.json();
      const jw = await rw.json();
      setMaterias(jm.success ? jm.lista || [] : []);
      setTurmas(jt.success ? jt.lista || [] : []);
      setTrabalhos(jw.success ? jw.lista || [] : []);
    } catch {
      Alert.alert('Erro', 'Falha ao carregar dados.');
    } finally {
      setLoading(false);
    }
  }, [pid]);

  const carregarAlunos = useCallback(async () => {
    if (!Number.isFinite(pid) || !idTurma) {
      setAlunos([]);
      return;
    }
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/${pid}/turmas/${idTurma}/alunos`);
      const data = await res.json();
      setAlunos(data.success ? data.lista || [] : []);
    } catch {
      setAlunos([]);
    }
  }, [idTurma, pid]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    setIdAluno('');
    carregarAlunos();
  }, [carregarAlunos]);

  const salvar = async () => {
    const notaNum = Number(String(nota).replace(',', '.'));
    if (!idMateria || !idTurma || !idAluno || !titulo.trim()) {
      return Alert.alert('Trabalho', 'Selecione matéria, turma, aluno e informe o nome do trabalho.');
    }
    if (!Number.isFinite(notaNum) || notaNum < 0 || notaNum > 10) {
      return Alert.alert('Nota', 'Informe uma nota entre 0 e 10.');
    }
    setSalvando(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/professor/${pid}/trabalhos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id_materia: Number(idMateria),
          id_turma: Number(idTurma),
          id_aluno: Number(idAluno),
          titulo: titulo.trim(),
          descricao: descricao.trim(),
          nota_zero_dez: notaNum,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        return Alert.alert('Não salvo', data.message || 'Tente novamente.');
      }
      setTitulo('');
      setDescricao('');
      setNota('');
      setIdAluno('');
      await carregar();
      Alert.alert('Sucesso', data.message || 'Nota lançada.');
    } catch {
      Alert.alert('Erro', 'Falha ao conectar.');
    } finally {
      setSalvando(false);
    }
  };

  const excluir = (item) => {
    Alert.alert('Remover trabalho', `Excluir "${item.titulo}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            const baseUrl = await getApiUrl();
            const res = await fetch(`${baseUrl}/professor/${pid}/trabalhos/${item.id}`, { method: 'DELETE' });
            const data = await res.json();
            if (!data.success) return Alert.alert('Erro', data.message || 'Não foi possível excluir.');
            await carregar();
          } catch {
            Alert.alert('Erro', 'Falha ao conectar.');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack}>
          <MaterialCommunityIcons name="arrow-left" size={28} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notas de Trabalhos</Text>
        <TouchableOpacity onPress={carregar}>
          <MaterialCommunityIcons name="refresh" size={23} color="#FFF" />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#1A237E" />
          <Text style={styles.loadingTxt}>Carregando...</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Lançar trabalho individual</Text>
            <Text style={styles.label}>Matéria</Text>
            <View style={styles.pickerBox}>
              <Picker selectedValue={idMateria} onValueChange={(v) => { setIdMateria(v); setIdTurma(''); }}>
                <Picker.Item label="Selecione..." value="" />
                {materias.map((m) => <Picker.Item key={m.id} label={m.nome_materia} value={m.id} />)}
              </Picker>
            </View>

            <Text style={styles.label}>Curso / semestre da grade</Text>
            <View style={styles.pickerBox}>
              <Picker selectedValue={idTurma} onValueChange={setIdTurma}>
                <Picker.Item label="Selecione..." value="" />
                {turmasDaMateria.map((t) => <Picker.Item key={t.id} label={`${t.nome_turma} (${t.periodo})`} value={t.id} />)}
              </Picker>
            </View>

            <Text style={styles.label}>Aluno</Text>
            <View style={styles.pickerBox}>
              <Picker selectedValue={idAluno} onValueChange={setIdAluno}>
                <Picker.Item label="Selecione..." value="" />
                {alunos.map((a) => <Picker.Item key={a.id} label={`${a.nome} - RA ${a.ra || '-'}`} value={a.id} />)}
              </Picker>
            </View>

            <TextInput style={styles.input} placeholder="Nome do trabalho" value={titulo} onChangeText={setTitulo} />
            <TextInput style={styles.input} placeholder="Descrição (opcional)" value={descricao} onChangeText={setDescricao} />
            <TextInput style={styles.input} placeholder="Nota de 0 a 10" value={nota} onChangeText={setNota} keyboardType="decimal-pad" />

            <AppButton title="Lançar nota" icon="content-save-outline" color={PROFESSOR_COLOR} onPress={salvar} loading={salvando} />
          </View>

          <Text style={styles.sectionTitle}>Trabalhos lançados</Text>
          {trabalhos.length === 0 ? (
            <Text style={styles.emptyTxt}>Nenhuma nota de trabalho lançada.</Text>
          ) : trabalhos.map((t) => (
            <View key={t.id} style={styles.trabalhoCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.trabalhoTitulo}>{t.titulo}</Text>
                <Text style={styles.trabalhoSub}>{t.nome_aluno} · {t.nome_materia}</Text>
                <Text style={styles.trabalhoSub}>{t.nome_turma} ({t.turno_turma})</Text>
              </View>
              <View style={styles.notaBox}>
                <Text style={styles.notaTxt}>{Number(t.nota_zero_dez).toFixed(1)}</Text>
              </View>
              <TouchableOpacity onPress={() => excluir(t)} style={styles.btnDel}>
                <MaterialCommunityIcons name="trash-can-outline" size={21} color="#C62828" />
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F6FF' },
  header: { backgroundColor: '#1A237E', paddingBottom: 18, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: '#FFF', fontSize: 19, fontWeight: 'bold' },
  loadingBox: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingTxt: { marginTop: 10, color: '#3949AB' },
  content: { padding: 16, paddingBottom: 35 },
  card: { backgroundColor: '#FFF', borderRadius: 18, padding: 16, marginBottom: 18, elevation: 2 },
  cardTitle: { color: '#1A237E', fontSize: 18, fontWeight: 'bold', marginBottom: 12 },
  label: { color: '#455A64', fontSize: 12, fontWeight: '800', marginBottom: 5 },
  pickerBox: { borderWidth: 1, borderColor: '#DDE3F5', borderRadius: 10, backgroundColor: '#FAFAFF', marginBottom: 12 },
  input: { borderWidth: 1, borderColor: '#DDE3F5', borderRadius: 10, padding: 12, backgroundColor: '#FAFAFF', marginBottom: 12 },
  btnSalvar: { backgroundColor: '#1A237E', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  btnTxt: { color: '#FFF', fontWeight: 'bold' },
  sectionTitle: { color: '#1A237E', fontWeight: '900', fontSize: 14, textTransform: 'uppercase', marginBottom: 10 },
  emptyTxt: { backgroundColor: '#FFF', borderRadius: 14, padding: 16, color: '#78909C', textAlign: 'center' },
  trabalhoCard: { backgroundColor: '#FFF', borderRadius: 14, padding: 13, marginBottom: 10, flexDirection: 'row', alignItems: 'center', elevation: 1 },
  trabalhoTitulo: { color: '#263238', fontWeight: 'bold', fontSize: 14 },
  trabalhoSub: { color: '#78909C', fontSize: 12, marginTop: 2 },
  notaBox: { backgroundColor: '#E8EAF6', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, marginHorizontal: 8 },
  notaTxt: { color: '#1A237E', fontWeight: 'bold', fontSize: 16 },
  btnDel: { width: 38, height: 38, borderRadius: 10, backgroundColor: '#FFEBEE', alignItems: 'center', justifyContent: 'center' },
});
