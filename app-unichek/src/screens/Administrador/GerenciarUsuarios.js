import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert, ScrollView, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import { Picker } from '@react-native-picker/picker';

const PERFIS = [
  { key: 'admin', label: 'Admins', icon: 'shield-account', cor: '#B22222' },
  { key: 'professor', label: 'Professores', icon: 'account-tie', cor: '#1A4371' },
  { key: 'aluno', label: 'Alunos', icon: 'school', cor: '#7DB643' },
];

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
  const [email, setEmail] = useState('');
  
  // Estado para controle de Edição
  const [editandoId, setEditandoId] = useState(null);
  const [idSolicitacaoAcesso, setIdSolicitacaoAcesso] = useState(null);
  const [buscaListaUsuarios, setBuscaListaUsuarios] = useState('');
  const [usuariosSelecionados, setUsuariosSelecionados] = useState([]);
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

  const totaisPorPerfil = useMemo(() => {
    return PERFIS.reduce((acc, p) => {
      acc[p.key] = usuarios.filter((u) => u.tipo === p.key).length;
      return acc;
    }, {});
  }, [usuarios]);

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
      const sid = dadosPrePreenchidos.id ?? dadosPrePreenchidos.Id;
      setIdSolicitacaoAcesso(sid != null ? Number(sid) : null);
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
    setIdSolicitacaoAcesso(null);
    setEmail(u.email || '');
    irAoTopo();
  };

  const cancelarEdicao = () => {
    setEditandoId(null);
    setIdSolicitacaoAcesso(null);
    setNome(''); setRa(''); setSenha(''); setIdTurma(null);
    setEmail('');
  };

  const salvar = async () => {
    // 1. Verificação de trava (Se já estiver carregando, não faz nada)
    if (loading) return;

    if (!nome.trim() || !ra.trim()) {
        return Alert.alert("Atenção", "Nome e RA são obrigatórios.");
    }
    if (tipo === 'aluno' && !idTurma) {
        return Alert.alert("Atenção", "Selecione a turma do aluno.");
    }
    setLoading(true);

    try {
        const baseUrl = await getApiUrl();
        
        // URL Dinâmica: Se tem ID, vai para a rota de edição, senão cadastro
        const url = editandoId
            ? `${baseUrl}/admin/usuarios/${editandoId}`
            : `${baseUrl}/admin/usuarios`;

        const metodo = editandoId ? 'PUT' : 'POST';

        const dadosParaEnviar = {
            nome,
            ra,
            email,
            tipo,
            id_turma: tipo === 'aluno' ? idTurma : null,
            turmas_professor: [],
        };
        if (!editandoId && idSolicitacaoAcesso) {
            dadosParaEnviar.id_solicitacao_acesso = idSolicitacaoAcesso;
        }

        // Só envia a senha se o usuário digitou algo
        if (senha && senha.trim() !== "") {
            dadosParaEnviar.senha = senha;
        }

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

  const toggleUsuarioSelecionado = (id) => {
    const uid = Number(id);
    setUsuariosSelecionados((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid],
    );
  };

  const excluirUsuariosSelecionados = () => {
    if (usuariosSelecionados.length === 0) {
      return Alert.alert("Excluir", "Selecione ao menos um usuário.");
    }
    Alert.alert("Excluir em lote", `Remover ${usuariosSelecionados.length} usuário(s) selecionado(s)?`, [
      { text: "Não" },
      { text: "Sim", onPress: async () => {
        try {
          const baseUrl = await getApiUrl();
          const resultados = await Promise.all(
            usuariosSelecionados.map(async (id) => {
              const res = await fetch(`${baseUrl}/admin/usuarios/${id}`, { method: 'DELETE' });
              return res.json();
            })
          );
          const falha = resultados.find((r) => !r.success);
          if (falha) {
            return Alert.alert("Falha", falha.message || "Algum usuário não pôde ser excluído.");
          }
          setUsuariosSelecionados([]);
          await carregarDados();
          Alert.alert("Sucesso", "Usuários selecionados excluídos.");
        } catch {
          Alert.alert("Erro", "Falha ao conectar com o servidor.");
        }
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
        <View style={styles.resumoGrid}>
          {PERFIS.map((p) => (
            <View key={p.key} style={[styles.resumoCard, { borderLeftColor: p.cor }]}>
              <MaterialCommunityIcons name={p.icon} size={22} color={p.cor} />
              <Text style={styles.resumoNumero}>{totaisPorPerfil[p.key] || 0}</Text>
              <Text style={styles.resumoLabel}>{p.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View>
              <Text style={styles.cardEyebrow}>
                {idSolicitacaoAcesso ? 'Aprovação de acesso' : editandoId ? 'Atualização cadastral' : 'Novo registro'}
              </Text>
              <Text style={styles.cardTitle}>{editandoId ? 'Editar usuário' : 'Cadastrar usuário'}</Text>
            </View>
            <View style={[styles.statusPill, editandoId ? styles.statusPillEdit : styles.statusPillNew]}>
              <Text style={styles.statusPillText}>{editandoId ? 'Editando' : 'Cadastro'}</Text>
            </View>
          </View>
          {!editandoId && idSolicitacaoAcesso ? (
            <Text style={styles.avisoSolicitacao}>
              Solicitação #{idSolicitacaoAcesso}: confira os dados, defina turma/vínculos e finalize o cadastro.
            </Text>
          ) : null}
          <Text style={styles.stepTitle}>1. Dados de identificação</Text>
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
            <>
              <TextInput
                style={styles.input}
                placeholder="Nova senha (vazio = não altera)"
                secureTextEntry
                value={senha}
                onChangeText={setSenha}
              />
              <Text style={styles.avisoSenhaPadrao}>
                Se informar nova senha: mínimo 8 caracteres, com letras e números.
              </Text>
            </>
          )}

          <Text style={styles.stepTitle}>2. Perfil e vínculos</Text>
          <Text style={styles.label}>Tipo de Perfil:</Text>
          <View style={styles.pickerBox}>
            <Picker selectedValue={tipo} onValueChange={(v) => setTipo(v)}>
              <Picker.Item label="Aluno" value="aluno" />
              <Picker.Item label="Professor" value="professor" />
              <Picker.Item label="Administrador" value="admin" />
            </Picker>
          </View>

          {tipo === 'aluno' && (
            <>
            <Text style={styles.helperText}>Aluno precisa estar vinculado a uma turma.</Text>
            <View style={styles.pickerBox}>
              <Picker selectedValue={idTurma} onValueChange={(v) => setIdTurma(v)}>
                <Picker.Item label="Selecione a turma..." value={null} />
                {turmas.map(t => <Picker.Item key={t.id} label={`${t.nome_turma} (${t.periodo})`} value={t.id} />)}
              </Picker>
            </View>
            </>
          )}

          {tipo === 'professor' && (
            <Text style={styles.helperText}>
              O vínculo do professor com cursos/semestres agora é definido em Gestão de Cursos.
            </Text>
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

        <View style={styles.listaHeader}>
          <View>
            <Text style={styles.listaTitulo}>Usuários cadastrados</Text>
            <Text style={styles.listaSub}>{usuariosFiltrados.length} de {usuarios.length} registro(s)</Text>
          </View>
        </View>
        {usuariosSelecionados.length > 0 ? (
          <TouchableOpacity style={styles.btnExcluirLote} onPress={excluirUsuariosSelecionados}>
            <MaterialCommunityIcons name="trash-can-outline" size={18} color="#FFF" />
            <Text style={styles.btnExcluirLoteTxt}>Excluir {usuariosSelecionados.length} selecionado(s)</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.buscaListaBlock}>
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
          {PERFIS.map(perfil => {
            const listaFiltrada = usuariosFiltrados.filter(u => u.tipo === perfil.key);
            if (listaFiltrada.length === 0) return null;

            return (
              <View key={perfil.key} style={{marginBottom: 20}}>
                <View style={styles.separadorContainer}>
                  <Text style={[styles.separadorTexto, { color: perfil.cor }]}>{perfil.label.toUpperCase()}</Text>
                  <View style={styles.linha} />
                </View>

                {listaFiltrada.map(u => (
                  <View key={u.id} style={[styles.itemLista, usuariosSelecionados.includes(Number(u.id)) && styles.itemListaSelecionado]}>
                    <TouchableOpacity onPress={() => toggleUsuarioSelecionado(u.id)} style={{marginRight: 10}}>
                      <MaterialCommunityIcons
                        name={usuariosSelecionados.includes(Number(u.id)) ? "checkbox-marked" : "checkbox-blank-outline"}
                        size={23}
                        color={usuariosSelecionados.includes(Number(u.id)) ? "#B22222" : "#78909C"}
                      />
                    </TouchableOpacity>
                    <View style={[styles.avatar, {backgroundColor: perfil.cor}]}>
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
  resumoGrid: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  resumoCard: { flex: 1, backgroundColor: '#FFF', borderRadius: 14, padding: 12, borderLeftWidth: 4, elevation: 2 },
  resumoNumero: { fontSize: 22, fontWeight: 'bold', color: '#263238', marginTop: 6 },
  resumoLabel: { fontSize: 11, color: '#78909C', fontWeight: '700' },
  card: { backgroundColor: '#FFF', padding: 20, borderRadius: 18, elevation: 3, marginBottom: 25 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  cardEyebrow: { fontSize: 11, color: '#B22222', fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  cardTitle: { fontSize: 20, fontWeight: 'bold', color: '#263238', marginTop: 2 },
  statusPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  statusPillNew: { backgroundColor: '#E8F5E9' },
  statusPillEdit: { backgroundColor: '#E3F2FD' },
  statusPillText: { color: '#263238', fontSize: 11, fontWeight: '800' },
  stepTitle: { fontSize: 13, color: '#263238', fontWeight: '800', marginBottom: 10, marginTop: 4 },
  avisoSenhaPadrao: {
    fontSize: 13,
    color: '#555',
    marginBottom: 14,
    lineHeight: 19,
    paddingHorizontal: 4,
  },
  avisoSolicitacao: {
    fontSize: 13,
    color: '#1A4371',
    backgroundColor: '#E8F0FA',
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  label: { fontSize: 14, color: '#666', marginBottom: 5, fontWeight: 'bold' },
  helperText: { color: '#78909C', fontSize: 12, marginBottom: 8 },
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
  itemListaSelecionado: { backgroundColor: '#FFF8F8', borderWidth: 1, borderColor: '#B22222' },
  avatar: { width: 35, height: 35, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  avatarTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 12 },
  nomeUser: { fontSize: 15, fontWeight: 'bold', color: '#333' },
  raUser: { fontSize: 11, color: '#888' },
  listaHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  listaTitulo: { color: '#263238', fontSize: 18, fontWeight: 'bold' },
  listaSub: { color: '#78909C', fontSize: 12, marginTop: 2 },
  btnExcluirLote: { backgroundColor: '#B22222', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  btnExcluirLoteTxt: { color: '#FFF', fontWeight: 'bold', marginLeft: 7 },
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