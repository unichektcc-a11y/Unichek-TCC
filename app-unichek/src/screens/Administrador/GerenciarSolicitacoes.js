import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { getApiUrl } from '../../config/api';

export default function GerenciarSolicitacoes({ onBack, onAprovarComDados }) {
  const [acessos, setAcessos] = useState([]);
  const [senhas, setSenhas] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    carregarPendencias();
  }, []);

  const carregarPendencias = async () => {
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const response = await fetch(`${baseUrl}/admin/pendencias`);
      const data = await response.json();

      if (data.success) {
        setAcessos(data.novosAcessos);
        setSenhas(data.resetsSenha);
      } else {
        Alert.alert('Erro', 'O servidor não retornou dados válidos.');
      }
    } catch (error) {
      console.log('Erro de rede:', error);
      Alert.alert('Erro', 'Falha na conexão com o UniCheck.');
    } finally {
      setLoading(false);
    }
  };

  const handleAprovarAcesso = (item) => {
    if (onAprovarComDados) {
      onAprovarComDados({
        nome: item.nome || item.Nome,
        ra: item.ra || item.RA,
        email: item.email || item.Email,
        tipo: item.tipo || item.Tipo_Perfil,
      });
    } else {
      Alert.alert('Erro', 'Navegação não encontrada no App.js');
    }
  };

  const handleRedefinirSenha = (item) => {
    const id = item.id ?? item.Id;
    if (id == null) {
      return Alert.alert('Erro', 'Registro sem identificador; não foi possível redefinir.');
    }

    Alert.alert(
      'Redefinir senha',
      'A senha volta para o padrão 1234 e o usuário precisará definir uma nova senha ao entrar. Confirma?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Redefinir',
          style: 'destructive',
          onPress: async () => {
            try {
              const baseUrl = await getApiUrl();
              const response = await fetch(`${baseUrl}/admin/solicitacoes-senha/${id}/redefinir`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
              });
              const data = await response.json();
              if (data.success) {
                Alert.alert('Feito', data.message || 'Senha redefinida.');
                await carregarPendencias();
              } else {
                Alert.alert('Não foi possível', data.message || 'Tente novamente.');
              }
            } catch (e) {
              Alert.alert('Erro', 'Falha na conexão com o servidor.');
            }
          },
        },
      ],
    );
  };

  const renderItemAcesso = ({ item }) => (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{item.nome || item.Nome}</Text>

      <View style={styles.infoRow}>
        <Text style={styles.cardText}>
          <Text style={styles.bold}>RA:</Text> {item.ra || item.RA}
        </Text>
      </View>

      <View style={styles.infoRow}>
        <Text style={styles.cardText}>
          <Text style={styles.bold}>E-mail:</Text> {item.email || item.Email}
        </Text>
      </View>

      <View style={styles.infoRow}>
        <Text style={styles.cardText}>
          <Text style={styles.bold}>Perfil:</Text> {item.tipo || item.Tipo_Perfil}
        </Text>
      </View>

      <TouchableOpacity style={styles.btnAprovar} onPress={() => handleAprovarAcesso(item)}>
        <Text style={styles.btnAprovarTxt}>Aprovar e Ir para Cadastro</Text>
      </TouchableOpacity>
    </View>
  );

  const renderItemSenha = ({ item }) => (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{item.nome || item.Nome}</Text>
      <Text style={styles.cardText}>
        <Text style={styles.bold}>RA:</Text> {item.ra_usuario || item.RA_Usuario}
      </Text>
      <Text style={styles.cardText}>
        <Text style={styles.bold}>Pedido em:</Text>{' '}
        {item.data_pedido ? new Date(item.data_pedido).toLocaleDateString() : 'Recentemente'}
      </Text>

      <TouchableOpacity style={styles.btnAtencao} onPress={() => handleRedefinirSenha(item)}>
        <Text style={styles.btnAprovarTxt}>Redefinir para senha padrão (1234)</Text>
      </TouchableOpacity>
    </View>
  );

  const listData = [
    { type: 'header', title: 'Solicitações de Acesso', key: 'h-acesso' },
    ...acessos.map((a, i) => ({ ...a, type: 'acesso', key: `a-${a.id ?? i}` })),
    { type: 'header', title: 'Redefinições de Senha', key: 'h-senha' },
    ...senhas.map((s, i) => ({ ...s, type: 'senha', key: `s-${s.id ?? i}` })),
  ];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backButton}>
          <Text style={styles.txtVoltar}>{'< Voltar'}</Text>
        </TouchableOpacity>
        <Text style={styles.titulo}>Painel Admin</Text>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#ffd000" />
          <Text style={styles.loadingText}>Buscando pendências...</Text>
        </View>
      ) : acessos.length === 0 && senhas.length === 0 ? (
        <Text style={styles.emptyText}>Nenhuma solicitação pendente no momento.</Text>
      ) : (
        <FlatList
          data={listData}
          keyExtractor={(item) => item.key}
          renderItem={({ item }) => {
            if (item.type === 'header') {
              return <Text style={styles.sectionTitle}>{item.title}</Text>;
            }
            if (item.type === 'acesso') {
              return renderItemAcesso({ item });
            }
            if (item.type === 'senha') {
              return renderItemSenha({ item });
            }
            return null;
          }}
          contentContainerStyle={{ paddingBottom: 30 }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5', paddingHorizontal: 20, paddingTop: 50 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 25 },
  backButton: { paddingRight: 15 },
  txtVoltar: { fontSize: 16, color: '#a52514', fontWeight: 'bold' },
  titulo: { fontSize: 24, fontWeight: 'bold', color: '#333' },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#ffd000',
    marginTop: 20,
    marginBottom: 15,
    borderBottomWidth: 2,
    borderBottomColor: '#ffd000',
    paddingBottom: 5,
  },
  card: {
    backgroundColor: '#FFF',
    padding: 20,
    borderRadius: 15,
    marginBottom: 15,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 10 },
  infoRow: { flexDirection: 'row', marginBottom: 5 },
  cardText: { fontSize: 15, color: '#555' },
  bold: { fontWeight: 'bold', color: '#333' },
  btnAprovar: {
    backgroundColor: '#ffd000',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 15,
  },
  btnAtencao: {
    backgroundColor: '#FF5722',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 15,
  },
  btnAprovarTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 15 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 10, color: '#666' },
  emptyText: { textAlign: 'center', color: '#78909C', marginTop: 30, fontSize: 16 },
});
