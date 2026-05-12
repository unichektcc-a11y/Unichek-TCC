import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert, ScrollView, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';

export default function GerenciarMaterias({ onBack }) {
  const [loading, setLoading] = useState(false);
  const [materias, setMaterias] = useState([]);
  const [professores, setProfessores] = useState([]);
  const [turmas, setTurmas] = useState([]);

  const [nomeMateria, setNomeMateria] = useState('');
  const [profsSelecionados, setProfsSelecionados] = useState([]);
  const [turmasSelecionadas, setTurmasSelecionadas] = useState([]);
  const [editandoId, setEditandoId] = useState(null);

  const [mostrarProfs, setMostrarProfs] = useState(false);
  const [mostrarTurmas, setMostrarTurmas] = useState(false);
  const scrollRef = useRef(null);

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
      const [resM, resU, resT] = await Promise.all([
        fetch(`${baseUrl}/admin/materias`),
        fetch(`${baseUrl}/admin/usuarios`),
        fetch(`${baseUrl}/admin/turmas`)
      ]);
      const dataM = await resM.json();
      const dataU = await resU.json();
      const dataT = await resT.json();

      if (dataM.success) setMaterias(dataM.lista);
      if (dataU.success) setProfessores(dataU.lista.filter(u => u.tipo === 'professor'));
      if (dataT.success) setTurmas(dataT.lista);
    } catch (e) { Alert.alert("Erro", "Falha ao carregar."); }
    finally { setLoading(false); }
  };

  const toggleItem = (id, lista, setLista) => {
    setLista(lista.includes(id) ? lista.filter(i => i !== id) : [...lista, id]);
  };

  const prepararEdicao = (m) => {
    setEditandoId(m.id);
    setNomeMateria(m.nome_materia);
    // IMPORTANTE: Sua API deve retornar esses IDs como arrays
    setProfsSelecionados(m.professores_ids || []);
    setTurmasSelecionadas(m.turmas_ids || []);
    setMostrarProfs(true);
    setMostrarTurmas(true);
    irAoTopo();
  };

  const cancelarEdicao = () => {
    setEditandoId(null);
    setNomeMateria('');
    setProfsSelecionados([]);
    setTurmasSelecionadas([]);
    setMostrarProfs(false);
    setMostrarTurmas(false);
  };

  const salvar = async () => {
    if (!nomeMateria || profsSelecionados.length === 0 || turmasSelecionadas.length === 0) {
      return Alert.alert("Erro", "Preencha o nome e selecione os vínculos.");
    }
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      // Usando a rota v2 que criamos para múltiplos vínculos
      const url = editandoId ? `${baseUrl}/admin/materias/v2/${editandoId}` : `${baseUrl}/admin/materias/v2`;
      const metodo = editandoId ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method: metodo,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          nome_materia: nomeMateria, 
          professores: profsSelecionados, 
          turmas: turmasSelecionadas 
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
    Alert.alert("Excluir", "Remover esta grade?", [
      { text: "Não" },
      { text: "Sim", onPress: async () => {
          const baseUrl = await getApiUrl();
          await fetch(`${baseUrl}/admin/materias/${id}`, { method: 'DELETE' });
          carregarDados();
      }}
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack}><MaterialCommunityIcons name="arrow-left" size={30} color="#FFF" /></TouchableOpacity>
        <Text style={styles.headerTitle}>Gestão de Grades</Text>
        <View style={{width: 30}} />
      </View>

      <ScrollView ref={scrollRef} style={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{editandoId ? "Editar Grade" : "Nova Grade"}</Text>
          <TextInput style={styles.input} placeholder="Nome da Matéria" value={nomeMateria} onChangeText={setNomeMateria} />

          {/* SELETOR PROFESSORES */}
          <TouchableOpacity style={styles.collapseHeader} onPress={() => setMostrarProfs(!mostrarProfs)}>
            <Text style={styles.collapseTitle}>Professores ({profsSelecionados.length})</Text>
            <MaterialCommunityIcons name={mostrarProfs ? "chevron-up" : "chevron-down"} size={24} color="#1A4371" />
          </TouchableOpacity>
          {mostrarProfs && (
            <View style={styles.boxScroll}>
              <ScrollView nestedScrollEnabled={true}>
                {professores.map(p => (
                  <TouchableOpacity key={p.id} style={styles.itemSelecao} onPress={() => toggleItem(p.id, profsSelecionados, setProfsSelecionados)}>
                    <MaterialCommunityIcons name={profsSelecionados.includes(p.id) ? "checkbox-marked" : "checkbox-blank-outline"} size={22} color="#1A4371" />
                    <Text style={styles.textItem}>{p.nome}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* SELETOR TURMAS */}
          <TouchableOpacity style={styles.collapseHeader} onPress={() => setMostrarTurmas(!mostrarTurmas)}>
            <Text style={styles.collapseTitle}>Turmas ({turmasSelecionadas.length})</Text>
            <MaterialCommunityIcons name={mostrarTurmas ? "chevron-up" : "chevron-down"} size={24} color="#1A4371" />
          </TouchableOpacity>
          {mostrarTurmas && (
            <View style={styles.boxScroll}>
              <ScrollView nestedScrollEnabled={true}>
                {turmas.map(t => (
                  <TouchableOpacity key={t.id} style={styles.itemSelecao} onPress={() => toggleItem(t.id, turmasSelecionadas, setTurmasSelecionadas)}>
                    <MaterialCommunityIcons name={turmasSelecionadas.includes(t.id) ? "checkbox-marked" : "checkbox-blank-outline"} size={22} color="#1A4371" />
                    <Text style={styles.textItem}>{t.nome_turma} ({t.periodo})</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          <TouchableOpacity style={styles.btnSalvar} onPress={salvar}>
            {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.btnText}>{editandoId ? "ATUALIZAR" : "CADASTRAR"}</Text>}
          </TouchableOpacity>
          {editandoId && <TouchableOpacity onPress={cancelarEdicao} style={{marginTop:12, alignItems:'center'}}><Text style={{color:'#666', fontWeight:'bold'}}>Cancelar Edição</Text></TouchableOpacity>}
        </View>

        <Text style={styles.subTitulo}>Grades Ativas</Text>
        {materias.map(m => (
          <View key={m.id} style={styles.cardMateria}>
            <View style={{flex:1}}>
              <Text style={styles.nomeMat}>{m.nome_materia}</Text>
              <Text style={styles.infoMat}>Vínculos: {m.turmas_nomes || 'Nenhuma'}</Text>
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
  header: { backgroundColor: '#1A4371', paddingTop: 50, paddingBottom: 20, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  content: { padding: 15 },
  card: { backgroundColor: '#FFF', padding: 20, borderRadius: 15, elevation: 4, marginBottom: 20 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 15 },
  input: { backgroundColor: '#F9F9F9', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#EEE', marginBottom: 15 },
  collapseHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#F0F4F8', padding: 12, borderRadius: 8, marginBottom: 10, borderWidth: 1, borderColor: '#D1D9E0' },
  collapseTitle: { fontSize: 14, fontWeight: 'bold', color: '#1A4371' },
  boxScroll: { height: 150, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#EEE', borderRadius: 8, marginBottom: 15, overflow: 'hidden' },
  itemSelecao: { flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderBottomColor: '#F5F5F5' },
  textItem: { marginLeft: 10, fontSize: 13, color: '#444' },
  btnSalvar: { backgroundColor: '#a52514', padding: 18, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  btnText: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  subTitulo: { fontSize: 16, fontWeight: 'bold', color: '#666', marginBottom: 10, marginLeft: 5 },
  cardMateria: { backgroundColor: '#FFF', padding: 15, borderRadius: 12, marginBottom: 10, flexDirection: 'row', alignItems: 'center', elevation: 1 },
  nomeMat: { fontSize: 15, fontWeight: 'bold', color: '#333' },
  infoMat: { fontSize: 11, color: '#888', marginTop: 3 },
  acoes: { flexDirection: 'row' }
});