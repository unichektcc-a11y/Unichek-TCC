import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert, ScrollView, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import { Picker } from '@react-native-picker/picker';

export default function GerenciarUsuarios({ onBack, dadosPrePreenchidos }) {
  const [loading, setLoading] = useState(false);
  const [usuarios, setUsuarios] = useState([]);
  const [turmas, setTurmas] = useState([]);
  
  // Estados do Formulário
  const [nome, setNome] = useState('');
  const [ra, setRa] = useState('');
  const [senha, setSenha] = useState('');
  const [tipo, setTipo] = useState('aluno');
  const [idTurma, setIdTurma] = useState(null);
  const [turmasProfessor, setTurmasProfessor] = useState([]);
  const [email, setEmail] = useState('');
  
  // Estado para controle de Edição
  const [editandoId, setEditandoId] = useState(null);
  const [buscaListaUsuarios, setBuscaListaUsuarios] = useState('');
  const scrollRef = useRef(null);

  const usuariosFiltrados = useMemo(() => {
    const q = buscaListaUsuarios.trim().toLowerCase();
    if (!q) return usuarios;
    const qDigits = q.replace(/\D/g, '');
    return usuarios.filter((u) => {
      const nome = String(u.nome ?? '').toLowerCase();
      const ra = String(u.ra ?? '').replace(/\s/g, '').toLowerCase();
      const email = String(u.email ?? '').toLowerCase();
      const tipoLabel = String(u.tipo ?? '').toLowerCase();
      const turma = String(u.nome_turma ?? '').toLowerCase();
      return (
        nome.includes(q) ||
        (qDigits.length > 0 && ra.includes(qDigits)) ||
        email.includes(q) ||
        tipoLabel.includes(q) ||
        turma.includes(q)
      );
    });
  }, [usuarios, buscaListaUsuarios]);

  const irAoTopo = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    });
  };

  useEffect(() => {
    // 1. Carrega a lista de usuários e turmas do banco
    carregarDados();

    // 2. Se vier dados da auditoria (card amarelo), preenche os inputs
    if (dadosPrePreenchidos) {
      setNome(dadosPrePreenchidos.nome || dadosPrePreenchidos.Nome || '');
      setRa(dadosPrePreenchidos.ra || dadosPrePreenchidos.RA || '');
      setEmail(dadosPrePreenchidos.email || dadosPrePreenchidos.Email || '');
      setTipo(dadosPrePreenchidos.tipo || dadosPrePreenchidos.Tipo_Perfil || 'aluno');
      
      console.log("Dados injetados com sucesso:", dadosPrePreenchidos);
    }
  }, [dadosPrePreenchidos]);

  const carregarDados = async () => {
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const [resU, resT] = await Promise.all([
        fetch(`${baseUrl}/admin/usuarios`),
        fetch(`${baseUrl}/admin/turmas`)
      ]);
      const dataU = await resU.json();
      const dataT = await resT.json();

      if (dataU.success) setUsuarios(dataU.lista);
      if (dataT.success) setTurmas(dataT.lista);
    } catch (e) { Alert.alert("Erro", "Falha ao carregar dados."); }
    finally { setLoading(false); }
  };

  const prepararEdicao = (u) => {
    setEditandoId(u.id);
    setNome(u.nome);
    setRa(u.ra);
    setSenha(''); // Senha em branco por segurança na edição
    setTipo(u.tipo);
    setIdTurma(u.id_turma || null);
    setTurmasProfessor(u.turmas_vinc || []);
    setEmail(u.email || '');
    irAoTopo();
  };

  const cancelarEdicao = () => {
    setEditandoId(null);
    setNome(''); setRa(''); setSenha(''); setTurmasProfessor([]); setIdTurma(null);
    setEmail('');
  };

  const toggleTurmaProfessor = (id) => {
    setTurmasProfessor(prev => 
      prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]
    );
  };

  const salvar = async () => {
    // 1. Verificação de trava (Se já estiver carregando, não faz nada)
    if (loading) return;

    // 2. Validação de campos obrigatórios
    if (!nome || !ra) {
        return Alert.alert("Atenção", "Nome e RA são obrigatórios.");
    }

    setLoading(true);
    console.log("Iniciando processo de salvar...");

    try {
        const baseUrl = await getApiUrl();
        
        // URL Dinâmica: Se tem ID, vai para a rota de edição, senão cadastro
        const url = editandoId 
            ? `${baseUrl}/admin/usuarios/${editandoId}` 
            : `${baseUrl}/admin/cadastrar`;

        const metodo = editandoId ? 'PUT' : 'POST';

        // Montagem do Objeto (Igual ao que o SQL espera)
        const dadosParaEnviar = {
            nome,
            ra,
            email,
            tipo,
            id_turma: tipo === 'aluno' ? idTurma : null,
            turmas_professor: tipo === 'professor' ? turmasProfessor : []
        };

        // Só envia a senha se o usuário digitou algo
        if (senha && senha.trim() !== "") {
            dadosParaEnviar.senha = senha;
        }

        console.log("Enviando dados para:", url, dadosParaEnviar);

        const response = await fetch(url, {
            method: metodo,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(dadosParaEnviar)
        });

        const data = await response.json();

        if (data.success) {
            Alert.alert("Sucesso", editandoId ? "Usuário atualizado!" : "Usuário cadastrado!");
            cancelarEdicao(); // Limpa os campos
            await carregarDados(); // Atualiza a lista embaixo
        } else {
            Alert.alert("Erro do Servidor", data.message || "Não foi possível salvar.");
        }

    } catch (error) {
        console.error("Erro na requisição salvar:", error);
        Alert.alert("Erro de Conexão", "Não foi possível alcançar o servidor UniCheck.");
    } finally {
        setLoading(false);
    }
};

  const excluirUsuario = (id) => {
    Alert.alert("Excluir", "Remover este usuário?", [
      { text: "Não" },
      { text: "Sim", onPress: async () => {
          const baseUrl = await getApiUrl();
          await fetch(`${baseUrl}/admin/usuarios/${id}`, { method: 'DELETE' });
          carregarDados();
      }}
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack}><MaterialCommunityIcons name="arrow-left" size={30} color="#FFF" /></TouchableOpacity>
        <Text style={styles.headerTitle}>Gestão de Usuários</Text>
        <View style={{width: 30}} />
      </View>

      <ScrollView ref={scrollRef} style={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{editandoId ? "Editar Usuário" : "Novo Cadastro"}</Text>
          <TextInput style={styles.input} placeholder="Nome Completo" value={nome} onChangeText={setNome} />
          <TextInput style={styles.input} placeholder="RA (Usuário)" value={ra} onChangeText={setRa} maxLength={9} keyboardType="numeric" />
          <TextInput 
            style={styles.input} 
            placeholder="E-mail (Ex: aluno@fatec.sp.gov.br)" 
            value={email} 
            onChangeText={setEmail} 
            keyboardType="email-address"
            autoCapitalize="none"
          />
          {!editandoId && (
            <Text style={styles.avisoSenhaPadrao}>
              Novos usuários recebem a senha inicial 1234 e devem trocá-la no primeiro acesso (ou após reset pelo administrador).
            </Text>
          )}
          {editandoId && (
            <TextInput
              style={styles.input}
              placeholder="Nova Senha (deixe vazio para manter)"
              secureTextEntry
              value={senha}
              onChangeText={setSenha}
            />
          )}

          <Text style={styles.label}>Tipo de Perfil:</Text>
          <View style={styles.pickerBox}>
            <Picker selectedValue={tipo} onValueChange={(v) => setTipo(v)}>
              <Picker.Item label="Aluno" value="aluno" />
              <Picker.Item label="Professor" value="professor" />
              <Picker.Item label="Administrador" value="admin" />
            </Picker>
          </View>

          {tipo === 'aluno' && (
            <View style={styles.pickerBox}>
              <Picker selectedValue={idTurma} onValueChange={(v) => setIdTurma(v)}>
                <Picker.Item label="Selecione a turma..." value={null} />
                {turmas.map(t => <Picker.Item key={t.id} label={`${t.nome_turma} (${t.periodo})`} value={t.id} />)}
              </Picker>
            </View>
          )}

          {tipo === 'professor' && (
            <View style={styles.multiSelectArea}>
              {turmas.map(t => (
                <TouchableOpacity 
                  key={t.id} 
                  style={[styles.chip, turmasProfessor.includes(t.id) && styles.chipActive]}
                  onPress={() => toggleTurmaProfessor(t.id)}
                >
                  <Text style={{color: turmasProfessor.includes(t.id) ? '#FFF' : '#333', fontSize: 11}}>{t.nome_turma}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <TouchableOpacity style={styles.btnSalvar} onPress={salvar}>
            <Text style={styles.btnSalvarText}>{editandoId ? "SALVAR ALTERAÇÕES" : "CADASTRAR"}</Text>
          </TouchableOpacity>

          {editandoId && (
            <TouchableOpacity style={[styles.btnSalvar, {backgroundColor: '#666', marginTop: 10}]} onPress={cancelarEdicao}>
              <Text style={styles.btnSalvarText}>CANCELAR EDIÇÃO</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.buscaListaBlock}>
          <Text style={styles.label}>Buscar na lista ({usuariosFiltrados.length} de {usuarios.length})</Text>
          <TextInput
            style={styles.inputBuscaLista}
            placeholder="Nome, RA, e-mail, tipo ou turma…"
            value={buscaListaUsuarios}
            onChangeText={setBuscaListaUsuarios}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        {loading ? <ActivityIndicator size="large" color="#B22222" /> : (
          <>
          {usuarios.length > 0 &&
          buscaListaUsuarios.trim() &&
          usuariosFiltrados.length === 0 ? (
            <Text style={styles.semResultadosBusca}>Nenhum usuário corresponde à pesquisa.</Text>
          ) : null}
          {['admin', 'professor', 'aluno'].map(tipoAtual => {
            const listaFiltrada = usuariosFiltrados.filter(u => u.tipo === tipoAtual);
            if (listaFiltrada.length === 0) return null;

            return (
              <View key={tipoAtual} style={{marginBottom: 20}}>
                <View style={styles.separadorContainer}>
                  <Text style={styles.separadorTexto}>{tipoAtual.toUpperCase()}S</Text>
                  <View style={styles.linha} />
                </View>

                {listaFiltrada.map(u => (
                  <View key={u.id} style={styles.itemLista}>
                    <View style={[styles.avatar, {backgroundColor: u.tipo === 'admin' ? '#B22222' : u.tipo === 'professor' ? '#1A4371' : '#7DB643'}]}>
                      <Text style={styles.avatarTxt}>{u.tipo[0].toUpperCase()}</Text>
                    </View>
                    <View style={{flex:1, marginLeft: 12}}>
                      <Text style={styles.nomeUser}>{u.nome}</Text>
                      <Text style={styles.raUser}>RA: {u.ra} | {u.nome_turma || 'Sem Vínculo'}</Text>
                    </View>
                    
                    <View style={{flexDirection: 'row'}}>
                      <TouchableOpacity onPress={() => prepararEdicao(u)} style={{marginRight: 15}}>
                        <MaterialCommunityIcons name="pencil-outline" size={24} color="#1A4371" />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => excluirUsuario(u.id)}>
                        <MaterialCommunityIcons name="trash-can-outline" size={24} color="#B22222" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            );
          })}
          </>
        )}
        <View style={{height: 50}} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
  header: { backgroundColor: '#B22222', paddingTop: 50, paddingBottom: 20, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  content: { flex: 1, padding: 15 },
  card: { backgroundColor: '#FFF', padding: 20, borderRadius: 15, elevation: 3, marginBottom: 25 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 15 },
  avisoSenhaPadrao: {
    fontSize: 13,
    color: '#555',
    marginBottom: 14,
    lineHeight: 19,
    paddingHorizontal: 4,
  },
  label: { fontSize: 14, color: '#666', marginBottom: 5, fontWeight: 'bold' },
  input: { backgroundColor: '#F9F9F9', padding: 15, borderRadius: 10, marginBottom: 15, borderWidth: 1, borderColor: '#EEE' },
  pickerBox: { backgroundColor: '#F9F9F9', borderRadius: 10, borderWidth: 1, borderColor: '#EEE', marginBottom: 15 },
  btnSalvar: { backgroundColor: '#B22222', padding: 18, borderRadius: 10, alignItems: 'center' },
  btnSalvarText: { color: '#FFF', fontWeight: 'bold' },
  multiSelectArea: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 15 },
  chip: { backgroundColor: '#EEE', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15, marginRight: 6, marginBottom: 6, borderWidth: 1, borderColor: '#DDD' },
  chipActive: { backgroundColor: '#B22222', borderColor: '#B22222' },
  separadorContainer: { flexDirection: 'row', alignItems: 'center', marginVertical: 10, paddingHorizontal: 5 },
  separadorTexto: { fontSize: 14, fontWeight: 'bold', color: '#B22222', marginRight: 10 },
  linha: { flex: 1, height: 1, backgroundColor: '#B22222', opacity: 0.3 },
  itemLista: { backgroundColor: '#FFF', padding: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', marginBottom: 8, elevation: 1 },
  avatar: { width: 35, height: 35, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  avatarTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 12 },
  nomeUser: { fontSize: 15, fontWeight: 'bold', color: '#333' },
  raUser: { fontSize: 11, color: '#888' },
  buscaListaBlock: { marginBottom: 8 },
  inputBuscaLista: {
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 10,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#B22222',
  },
  semResultadosBusca: {
    textAlign: 'center',
    color: '#888',
    fontStyle: 'italic',
    marginBottom: 16,
    paddingHorizontal: 8,
  },
});