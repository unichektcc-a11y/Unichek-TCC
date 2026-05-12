import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert, ScrollView, ActivityIndicator } from 'react-native';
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
  const [grupoAberto, setGrupoAberto] = useState(null); // <--- PARA EXPANDIR A LISTA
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
      const res = await fetch(`${baseUrl}/admin/turmas`);
      const data = await res.json();
      if (data.success) setTurmas(data.lista);
    } catch (e) { console.log(e); }
    finally { setLoading(false); }
  };

const salvarTurmas = async () => {
    if (!nomeTurma) return Alert.alert("Erro", "Nomeie a turma");
    setLoading(true);
    try {
        const baseUrl = await getApiUrl();
        
        const url = editandoId 
            ? `${baseUrl}/admin/turmas/GRUPO/editar` 
            : `${baseUrl}/admin/turmas`;
        
        const corpo = { 
            nome_turma: nomeTurma, 
            periodo: periodo, 
            semestres: numSemestres 
        };

        if (editandoId) {
            corpo.nomeAntigo = nomeAntigoSalvo;
            corpo.periodoAntigo = periodoOriginal;
        }

        const res = await fetch(url, {
            method: editandoId ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(corpo)
        });

        const data = await res.json();
        
        // Se o Node.js disser que deu certo:
        if (data.success) {
            setNomeTurma(''); 
            setNumSemestres(1);
            setEditandoId(null);
            carregarDados();
            Alert.alert("Sucesso", data.message || "Operação realizada!");
        } else {
            // SE O NODE.JS RECUSAR, ELE VAI MOSTRAR O MOTIVO AQUI:
            Alert.alert("Erro do Banco de Dados", data.message);
        }
    } catch (e) { 
        // Se o App não conseguir nem achar o servidor:
        Alert.alert("Erro no App", "Falha na conexão: " + e.message); 
    } finally { 
        setLoading(false); 
    }
};

  const excluirGrupo = (nomeBase, turno) => {
    Alert.alert("Atenção", `Excluir todas as turmas de ${nomeBase} (${turno})?`, [
      { text: "Não" },
      { text: "Sim", onPress: async () => {
          const baseUrl = await getApiUrl();
          await fetch(`${baseUrl}/admin/turmas/GRUPO/deletar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nomeBase, periodo: turno })
          });
          carregarDados();
      }}
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack}><MaterialCommunityIcons name="arrow-left" size={30} color="#FFF" /></TouchableOpacity>
        <Text style={styles.headerTitle}>Gestão de Turmas</Text>
        <View style={{width: 30}} />
      </View>

      <ScrollView ref={scrollRef} style={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{editandoId ? 'Editar Turma' : 'Gerar Novas Turmas'}</Text>
          
          <TextInput 
            style={styles.input} 
            placeholder="Nome Base (Ex: ADS)" 
            value={nomeTurma} 
            onChangeText={setNomeTurma} 
          />
          
          <View style={styles.row}>
            {['Manhã', 'Tarde', 'Noite'].map(p => (
              <TouchableOpacity key={p} style={[styles.miniBtn, periodo === p && styles.btnActive]} onPress={() => setPeriodo(p)}>
                <Text style={{color: periodo === p ? '#FFF' : '#333'}}>{p}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Agora o seletor de semestres aparece também na edição */}
          <Text style={styles.label}>Quantidade de Semestres:</Text>
          <View style={styles.pickerBox}>
            <Picker selectedValue={numSemestres} onValueChange={v => setNumSemestres(v)}>
              {Array.from({length: 20}, (_, i) => i + 1).map(n => (
                <Picker.Item key={n} label={`${n} Semestre(s)`} value={n} />
              ))}
            </Picker>
          </View>

          <TouchableOpacity style={styles.btnSalvar} onPress={salvarTurmas}>
            <Text style={styles.btnSalvarText}>{editandoId ? 'SALVAR ALTERAÇÃO' : 'CRIAR EM LOTE'}</Text>
          </TouchableOpacity>

          {editandoId && (
            <TouchableOpacity onPress={() => {setEditandoId(null); setNomeTurma('');}} style={{marginTop: 15, alignItems: 'center'}}>
              <Text style={{color: '#B22222', fontWeight: 'bold'}}>Cancelar Edição</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={styles.subTitulo}>Grupos de Turmas</Text>

        {Array.from(new Set(turmas.map(t => `${t.nome_turma.split(' - ')[0]}|${t.periodo}`))).sort().map(chave => {
          const [nomeB, turno] = chave.split('|');
          const subs = turmas.filter(t => t.nome_turma.startsWith(nomeB) && t.periodo === turno);
          const estaAberto = grupoAberto === chave;
          
          return (
            <View key={chave} style={styles.itemGrupoContainer}>
              <TouchableOpacity 
                style={styles.itemLista} 
                onPress={() => setGrupoAberto(estaAberto ? null : chave)}
              >
                <View style={styles.iconCircle}>
                  <MaterialCommunityIcons name={estaAberto ? "folder-open" : "folder-table"} size={24} color="#FFF" />
                </View>
                <View style={{flex:1, marginLeft: 15}}>
                  <Text style={styles.itemNome}>{nomeB}</Text>
                  <Text style={styles.itemSub}>{turno} | {subs.length} semestres</Text>
                </View>
                
                <TouchableOpacity 
                  onPress={() => {
                    setEditandoId(subs[0].id); 
                    setNomeTurma(nomeB);
                    setPeriodo(turno);
                    setNumSemestres(subs.length);
    
                    // --- IMPORTANTE: Guardar os valores originais aqui ---
                    setNomeAntigoSalvo(nomeB);
                    setPeriodoOriginal(turno);
                    irAoTopo();
                  }}
                  style={{marginRight: 15}}
                >
                  <MaterialCommunityIcons name="pencil" size={22} color="#1A4371" />
                </TouchableOpacity>

                <TouchableOpacity onPress={() => excluirGrupo(nomeB, turno)}>
                  <MaterialCommunityIcons name="folder-remove" size={24} color="#a52514" />
                </TouchableOpacity>
              </TouchableOpacity>

              {/* LISTA DE SEMESTRES (SUBCLASSE) */}
              {estaAberto && (
                <View style={styles.subLista}>
                  {subs.sort((a, b) => a.nome_turma.localeCompare(b.nome_turma)).map((s, index) => (
                    <View key={s.id} style={styles.subItem}>
                      <MaterialCommunityIcons name="circle-small" size={20} color="#1A4371" />
                      <Text style={styles.subItemText}>{s.nome_turma}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
  header: { backgroundColor: '#1A4371', paddingTop: 50, paddingBottom: 20, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  content: { flex: 1, padding: 15 },
  card: { backgroundColor: '#FFF', padding: 20, borderRadius: 15, elevation: 3, marginBottom: 25 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 15 },
  label: { fontSize: 14, color: '#666', marginBottom: 5, fontWeight: 'bold' },
  input: { backgroundColor: '#F9F9F9', padding: 15, borderRadius: 10, marginBottom: 15, borderWidth: 1, borderColor: '#EEE' },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 15 },
  miniBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', backgroundColor: '#EEE', marginHorizontal: 2, borderRadius: 8 },
  btnActive: { backgroundColor: '#1A4371' },
  pickerBox: { backgroundColor: '#F9F9F9', borderRadius: 10, borderWidth: 1, borderColor: '#EEE', marginBottom: 15 },
  btnSalvar: { backgroundColor: '#a52514', padding: 18, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  btnSalvarText: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  subTitulo: { fontSize: 16, fontWeight: 'bold', color: '#666', marginBottom: 10, marginLeft: 5 },
  itemGrupoContainer: { backgroundColor: '#FFF', borderRadius: 12, marginBottom: 10, elevation: 1, overflow: 'hidden' },
  itemLista: { padding: 15, flexDirection: 'row', alignItems: 'center' },
  iconCircle: { backgroundColor: '#a52514', padding: 8, borderRadius: 10 },
  itemNome: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  itemSub: { fontSize: 13, color: '#888' },
  subLista: { backgroundColor: '#F0F4F8', paddingLeft: 20, paddingVertical: 5, borderTopWidth: 1, borderTopColor: '#E1E8EE' },
  subItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  subItemText: { fontSize: 14, color: '#555' }
});