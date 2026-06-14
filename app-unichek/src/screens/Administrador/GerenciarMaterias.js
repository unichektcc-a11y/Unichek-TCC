import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert, ScrollView, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import AppButton from '../../components/AppButton';

const ADMIN_COLOR = '#C62828';

export default function GerenciarMaterias({ onBack }) {
  const { headerPadTop } = useEdgeToEdgeScreen(12);
  const [loading, setLoading] = useState(false);
  const [materias, setMaterias] = useState([]);

  const [nomeMateria, setNomeMateria] = useState('');
  const [editandoId, setEditandoId] = useState(null);
  const [materiasSelecionadas, setMateriasSelecionadas] = useState([]);

  const scrollRef = useRef(null);

  const resumo = useMemo(() => ({
    materias: materias.length,
  }), [materias.length]);

  const irAoTopo = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    });
  };

  useEffect(() => { carregarDados(); }, []);

  const carregarDados = async () => {
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const resM = await fetch(`${baseUrl}/admin/materias`);
      const dataM = await resM.json();

      if (dataM.success) setMaterias(dataM.lista);
    } catch (e) { Alert.alert("Erro", "Falha ao carregar."); }
    finally { setLoading(false); }
  };

  const prepararEdicao = (m) => {
    setEditandoId(m.id);
    setNomeMateria(m.nome_materia);
    irAoTopo();
  };

  const cancelarEdicao = () => {
    setEditandoId(null);
    setNomeMateria('');
  };

  const salvar = async () => {
    if (!nomeMateria.trim()) {
      return Alert.alert("Erro", "Preencha o nome da matéria.");
    }
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      // Usando a rota v2 que criamos para múltiplos vínculos
      const url = editandoId ? `${baseUrl}/admin/materias/${editandoId}` : `${baseUrl}/admin/materias`;
      const metodo = editandoId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method: metodo,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          nome_materia: nomeMateria.trim(), 
          professores: [], 
          turmas: []
        })
      });
      const data = await res.json();
      if (data.success) {
        Alert.alert("Sucesso", "Matéria salva com sucesso!");
        cancelarEdicao();
        carregarDados();
      } else {
        Alert.alert("Falha", data.message || "Erro ao salvar.");
      }
    } catch (e) { Alert.alert("Erro", "Falha ao conectar com o servidor."); }
    finally { setLoading(false); }
  };

  const excluirMateria = (id) => {
    Alert.alert("Excluir", "Remover esta matéria? Provas, grades e vínculos relacionados também serão limpos.", [
      { text: "Não" },
      { text: "Sim", onPress: async () => {
        try {
          const baseUrl = await getApiUrl();
          const res = await fetch(`${baseUrl}/admin/materias/${id}`, { method: 'DELETE' });
          const data = await res.json();
          if (!data.success) {
            return Alert.alert("Falha", data.message || "Não foi possível excluir a matéria.");
          }
          Alert.alert("Sucesso", "Matéria excluída.");
          carregarDados();
        } catch {
          Alert.alert("Erro", "Falha ao conectar com o servidor.");
        }
      }}
    ]);
  };

  const toggleMateriaSelecionada = (id) => {
    const mid = Number(id);
    setMateriasSelecionadas((prev) =>
      prev.includes(mid) ? prev.filter((x) => x !== mid) : [...prev, mid],
    );
  };

  const excluirSelecionadas = () => {
    if (materiasSelecionadas.length === 0) {
      return Alert.alert("Excluir", "Selecione ao menos uma matéria.");
    }
    Alert.alert("Excluir em lote", `Remover ${materiasSelecionadas.length} matéria(s) selecionada(s)?`, [
      { text: "Não" },
      { text: "Sim", onPress: async () => {
        try {
          const baseUrl = await getApiUrl();
          const resultados = await Promise.all(
            materiasSelecionadas.map(async (id) => {
              const res = await fetch(`${baseUrl}/admin/materias/${id}`, { method: 'DELETE' });
              return res.json();
            })
          );
          const falha = resultados.find((r) => !r.success);
          if (falha) {
            return Alert.alert("Falha", falha.message || "Alguma matéria não pôde ser excluída.");
          }
          setMateriasSelecionadas([]);
          Alert.alert("Sucesso", "Matérias selecionadas excluídas.");
          carregarDados();
        } catch {
          Alert.alert("Erro", "Falha ao conectar com o servidor.");
        }
      }}
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack}><MaterialCommunityIcons name="arrow-left" size={30} color="#FFF" /></TouchableOpacity>
        <Text style={styles.headerTitle}>Gestão de Matérias</Text>
        <View style={{width: 30}} />
      </View>

      <ScrollView ref={scrollRef} style={styles.content}>
        <View style={styles.resumoGrid}>
          <View style={[styles.resumoCard, { borderLeftColor: '#2E7D32' }]}>
            <MaterialCommunityIcons name="bookshelf" size={22} color="#2E7D32" />
            <Text style={styles.resumoNum}>{resumo.materias}</Text>
            <Text style={styles.resumoLab}>Matérias</Text>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={styles.cardEyebrow}>Catálogo de matérias</Text>
              <Text style={styles.cardTitle}>{editandoId ? "Editar matéria" : "Nova matéria"}</Text>
            </View>
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>{editandoId ? 'Editando' : 'Cadastro'}</Text>
            </View>
          </View>
          <Text style={styles.helperText}>
            Cadastre apenas o nome da matéria. Professores ficam em Gestão de Cursos, e semestre/ementa ficam na Grade Curricular.
          </Text>
          <TextInput style={styles.input} placeholder="Nome da Matéria" value={nomeMateria} onChangeText={setNomeMateria} />

          <AppButton
            title={editandoId ? 'Atualizar' : 'Cadastrar'}
            icon="content-save-outline"
            color={ADMIN_COLOR}
            onPress={salvar}
            loading={loading}
            style={{ marginTop: 10 }}
          />
          {editandoId ? (
            <AppButton title="Cancelar edição" variant="ghost" color="#666" onPress={cancelarEdicao} fullWidth={false} style={{ marginTop: 12, alignSelf: 'center' }} />
          ) : null}
        </View>

        <Text style={styles.subTitulo}>Matérias cadastradas</Text>
        {materiasSelecionadas.length > 0 ? (
          <AppButton
            title={`Excluir ${materiasSelecionadas.length} selecionada(s)`}
            icon="trash-can-outline"
            variant="danger"
            onPress={excluirSelecionadas}
            style={{ marginBottom: 12 }}
          />
        ) : null}
        {materias.map(m => (
          <View key={m.id} style={[styles.cardMateria, materiasSelecionadas.includes(Number(m.id)) && styles.cardMateriaSelecionada]}>
            <TouchableOpacity onPress={() => toggleMateriaSelecionada(m.id)} style={{marginRight: 10}}>
              <MaterialCommunityIcons
                name={materiasSelecionadas.includes(Number(m.id)) ? "checkbox-marked" : "checkbox-blank-outline"}
                size={23}
                color={materiasSelecionadas.includes(Number(m.id)) ? "#B22222" : "#78909C"}
              />
            </TouchableOpacity>
            <View style={{flex:1}}>
              <Text style={styles.nomeMat}>{m.nome_materia}</Text>
              <Text style={styles.infoMat}>Vínculos definidos em cursos e grade curricular</Text>
            </View>
            <View style={styles.acoes}>
              <TouchableOpacity onPress={() => prepararEdicao(m)} style={{marginRight: 15}}>
                <MaterialCommunityIcons name="pencil" size={22} color="#1A4371" />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => excluirMateria(m.id)}>
                <MaterialCommunityIcons name="trash-can-outline" size={22} color="#B22222" />
              </TouchableOpacity>
            </View>
          </View>
        ))}
        <View style={{height: 30}} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
  header: { backgroundColor: '#1A4371', paddingBottom: 20, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  content: { padding: 15 },
  resumoGrid: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  resumoCard: { flex: 1, backgroundColor: '#FFF', borderRadius: 14, padding: 12, borderLeftWidth: 4, elevation: 2 },
  resumoNum: { fontSize: 22, fontWeight: 'bold', color: '#263238', marginTop: 6 },
  resumoLab: { fontSize: 11, color: '#78909C', fontWeight: '700' },
  card: { backgroundColor: '#FFF', padding: 20, borderRadius: 18, elevation: 4, marginBottom: 20 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  cardEyebrow: { color: '#1A4371', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  cardTitle: { fontSize: 20, fontWeight: 'bold', color: '#263238', marginTop: 2 },
  statusPill: { backgroundColor: '#E3F2FD', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  statusPillText: { color: '#1A4371', fontSize: 11, fontWeight: '800' },
  helperText: { color: '#78909C', fontSize: 13, lineHeight: 18, marginBottom: 14 },
  input: { backgroundColor: '#F9F9F9', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#EEE', marginBottom: 15 },
  collapseHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#F0F4F8', padding: 12, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#D1D9E0' },
  collapseTitle: { fontSize: 14, fontWeight: 'bold', color: '#1A4371' },
  collapseSub: { color: '#78909C', fontSize: 11, marginTop: 2 },
  boxScroll: { height: 150, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#EEE', borderRadius: 8, marginBottom: 15, overflow: 'hidden' },
  itemSelecao: { flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderBottomColor: '#F5F5F5' },
  textItem: { marginLeft: 10, fontSize: 13, color: '#444' },
  btnSalvar: { backgroundColor: '#a52514', padding: 18, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  btnText: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  subTitulo: { fontSize: 18, fontWeight: 'bold', color: '#263238', marginBottom: 10, marginLeft: 5 },
  cardMateria: { backgroundColor: '#FFF', padding: 15, borderRadius: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center', elevation: 1 },
  cardMateriaSelecionada: { backgroundColor: '#FFF8F8', borderWidth: 1, borderColor: '#B22222' },
  nomeMat: { fontSize: 15, fontWeight: 'bold', color: '#333' },
  infoMat: { fontSize: 11, color: '#78909C', marginTop: 3 },
  btnExcluirLote: { backgroundColor: '#B22222', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  btnExcluirLoteTxt: { color: '#FFF', fontWeight: 'bold', marginLeft: 7 },
  acoes: { flexDirection: 'row' }
});