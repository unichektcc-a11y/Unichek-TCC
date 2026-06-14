import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Alert, ScrollView, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import { Picker } from '@react-native-picker/picker';
import AppButton from '../../components/AppButton';

const ADMIN_COLOR = '#B22222';

const PERFIS = [
  { key: 'admin', label: 'Admins', icon: 'shield-account', cor: ADMIN_COLOR },
  { key: 'professor', label: 'Professores', icon: 'account-tie', cor: '#1A4371' },
  { key: 'aluno', label: 'Alunos', icon: 'school', cor: '#7DB643' },
];

export default function GerenciarUsuarios({ onBack, dadosPrePreenchidos }) {
  const { headerPadTop } = useEdgeToEdgeScreen(12);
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

  const usuariosAtivos = useMemo(() => usuarios.filter((u) => u.ativo !== false), [usuarios]);
  const usuariosInativos = useMemo(() => usuarios.filter((u) => u.ativo === false), [usuarios]);

  const usuariosFiltrados = useMemo(() => {
    const q = buscaListaUsuarios.trim().toLowerCase();
    const base = usuariosAtivos;
    if (!q) return base;
    const qDigits = q.replace(/\D/g, '');
    return base.filter((u) => {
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
  }, [usuariosAtivos, buscaListaUsuarios]);

  const inativosFiltrados = useMemo(() => {
    const q = buscaListaUsuarios.trim().toLowerCase();
    if (!q) return usuariosInativos;
    const qDigits = q.replace(/\D/g, '');
    return usuariosInativos.filter((u) => {
      const nome = String(u.nome ?? '').toLowerCase();
      const ra = String(u.ra ?? '').replace(/\s/g, '').toLowerCase();
      const email = String(u.email ?? '').toLowerCase();
      return nome.includes(q) || (qDigits.length > 0 && ra.includes(qDigits)) || email.includes(q);
    });
  }, [usuariosInativos, buscaListaUsuarios]);

  const totaisPorPerfil = useMemo(() => {
    return PERFIS.reduce((acc, p) => {
      acc[p.key] = usuariosAtivos.filter((u) => u.tipo === p.key).length;
      return acc;
    }, {});
  }, [usuariosAtivos]);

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
            Alert.alert(
              'Sucesso',
              data.message || (data.reativado ? 'Usuário reativado!' : editandoId ? 'Usuário atualizado!' : 'Usuário cadastrado!'),
            );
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

  const inativarUsuario = (id, nome) => {
    Alert.alert('Inativar usuário', `Inativar "${nome}"? O cadastro permanece no sistema, mas não poderá fazer login.`, [
      { text: 'Cancelar' },
      {
        text: 'Inativar',
        style: 'destructive',
        onPress: async () => {
          try {
            const baseUrl = await getApiUrl();
            const res = await fetch(`${baseUrl}/admin/usuarios/${id}/inativar`, { method: 'POST' });
            const data = await res.json();
            if (!data.success) {
              return Alert.alert('Erro', data.message || 'Não foi possível inativar.');
            }
            setUsuariosSelecionados((prev) => prev.filter((x) => x !== Number(id)));
            await carregarDados();
          } catch {
            Alert.alert('Erro', 'Falha ao conectar com o servidor.');
          }
        },
      },
    ]);
  };

  const reativarUsuario = (id, nome) => {
    Alert.alert(
      'Reativar usuário',
      `Reativar "${nome}"? A senha será redefinida para 1234 (troca obrigatória no 1º login).`,
      [
        { text: 'Cancelar' },
        {
          text: 'Reativar',
          onPress: async () => {
            try {
              const baseUrl = await getApiUrl();
              const res = await fetch(`${baseUrl}/admin/usuarios/${id}/reativar`, { method: 'POST' });
              const data = await res.json();
              if (!data.success) {
                return Alert.alert('Erro', data.message || 'Não foi possível reativar.');
              }
              Alert.alert('Sucesso', data.message || 'Usuário reativado.');
              await carregarDados();
            } catch {
              Alert.alert('Erro', 'Falha ao conectar com o servidor.');
            }
          },
        },
      ],
    );
  };

  const excluirUsuario = (id, nome) => {
    Alert.alert('Excluir permanentemente', `Remover "${nome}" do banco? Esta ação não pode ser desfeita.`, [
      { text: 'Cancelar' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            const baseUrl = await getApiUrl();
            const res = await fetch(`${baseUrl}/admin/usuarios/${id}`, { method: 'DELETE' });
            const data = await res.json();
            if (!data.success) {
              return Alert.alert('Erro', data.message || 'Não foi possível excluir.');
            }
            await carregarDados();
          } catch {
            Alert.alert('Erro', 'Falha ao conectar com o servidor.');
          }
        },
      },
    ]);
  };

  const toggleUsuarioSelecionado = (id) => {
    const uid = Number(id);
    setUsuariosSelecionados((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid],
    );
  };

  const inativarUsuariosSelecionados = () => {
    if (usuariosSelecionados.length === 0) {
      return Alert.alert('Inativar', 'Selecione ao menos um usuário ativo.');
    }
    Alert.alert('Inativar em lote', `Inativar ${usuariosSelecionados.length} usuário(s)?`, [
      { text: 'Cancelar' },
      {
        text: 'Inativar',
        style: 'destructive',
        onPress: async () => {
          try {
            const baseUrl = await getApiUrl();
            const resultados = await Promise.all(
              usuariosSelecionados.map(async (id) => {
                const res = await fetch(`${baseUrl}/admin/usuarios/${id}/inativar`, { method: 'POST' });
                return res.json();
              }),
            );
            const falha = resultados.find((r) => !r.success);
            if (falha) {
              return Alert.alert('Falha', falha.message || 'Algum usuário não pôde ser inativado.');
            }
            setUsuariosSelecionados([]);
            await carregarDados();
            Alert.alert('Sucesso', 'Usuários inativados.');
          } catch {
            Alert.alert('Erro', 'Falha ao conectar com o servidor.');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: headerPadTop }]}>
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
          <View style={[styles.resumoCard, styles.resumoCardInativo]}>
            <MaterialCommunityIcons name="account-off-outline" size={22} color="#78909C" />
            <Text style={[styles.resumoNumero, { color: '#78909C' }]}>{usuariosInativos.length}</Text>
            <Text style={styles.resumoLabel}>Inativos</Text>
          </View>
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

          <AppButton
            title={editandoId ? 'Salvar alterações' : 'Cadastrar'}
            icon="content-save-outline"
            color={ADMIN_COLOR}
            onPress={salvar}
          />

          {editandoId ? (
            <AppButton title="Cancelar edição" variant="outline" color="#666" onPress={cancelarEdicao} style={{ marginTop: 10 }} />
          ) : null}
        </View>

        <View style={styles.listaHeader}>
          <View>
            <Text style={styles.listaTitulo}>Usuários cadastrados</Text>
            <Text style={styles.listaSub}>{usuariosFiltrados.length} ativo(s) · {usuariosInativos.length} inativo(s)</Text>
          </View>
        </View>
        {usuariosSelecionados.length > 0 ? (
          <AppButton
            title={`Inativar ${usuariosSelecionados.length} selecionado(s)`}
            icon="account-off-outline"
            variant="outline"
            color="#78909C"
            onPress={inativarUsuariosSelecionados}
            style={{ marginBottom: 12 }}
          />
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
                      <TouchableOpacity onPress={() => inativarUsuario(u.id, u.nome)}>
                        <MaterialCommunityIcons name="account-off-outline" size={24} color="#78909C" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            );
          })}
          </> 
        )}

        {usuariosInativos.length > 0 ? (
          <>
            <View style={[styles.listaHeader, { marginTop: 24 }]}>
              <View>
                <Text style={styles.listaTituloInativos}>Usuários inativos</Text>
                <Text style={styles.listaSubInativos}>
                  {inativosFiltrados.length} registro(s) · reativar ou excluir permanentemente
                </Text>
              </View>
            </View>

            {inativosFiltrados.map((u) => (
              <View key={`in-${u.id}`} style={styles.itemListaInativo}>
                <View style={[styles.avatar, styles.avatarInativo]}>
                  <Text style={styles.avatarTxt}>{u.tipo[0].toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.nomeUserInativo}>{u.nome}</Text>
                  <Text style={styles.raUserInativo}>
                    RA: {u.ra} · {u.tipo} · {u.nome_turma || 'Sem vínculo'}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <TouchableOpacity onPress={() => reativarUsuario(u.id, u.nome)} style={{ marginRight: 14 }}>
                    <MaterialCommunityIcons name="account-check-outline" size={24} color="#2E7D32" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => excluirUsuario(u.id, u.nome)}>
                    <MaterialCommunityIcons name="trash-can-outline" size={24} color="#B22222" />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </>
        ) : null}

        <View style={{height: 50}} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
  header: { backgroundColor: '#B22222', paddingBottom: 20, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: { color: '#FFF', fontSize: 20, fontWeight: 'bold' },
  content: { flex: 1, padding: 15 },
  resumoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  resumoCard: { flex: 1, minWidth: '45%', backgroundColor: '#FFF', borderRadius: 14, padding: 12, borderLeftWidth: 4, elevation: 2 },
  resumoCardInativo: { borderLeftColor: '#78909C', backgroundColor: '#F5F5F5' },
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
  listaTituloInativos: { color: '#78909C', fontSize: 17, fontWeight: 'bold' },
  listaSubInativos: { color: '#B0BEC5', fontSize: 12, marginTop: 2 },
  itemListaInativo: {
    backgroundColor: '#ECEFF1',
    padding: 12,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#CFD8DC',
  },
  avatarInativo: { backgroundColor: '#90A4AE' },
  nomeUserInativo: { fontSize: 15, fontWeight: '600', color: '#78909C' },
  raUserInativo: { fontSize: 11, color: '#B0BEC5' },
});