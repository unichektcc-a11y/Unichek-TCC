import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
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
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import AppButton from '../../components/AppButton';

const vermelho = '#B22222';
const azul = '#1A4371';
const amarelo = '#F9A825';

export default function GerenciarSolicitacoes({ onBack, onAprovarComDados }) {
  const { headerPadTop } = useEdgeToEdgeScreen(12);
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
        const pend = data.pendencias || {};
        setAcessos(pend.acesso ?? data.novosAcessos ?? []);
        setSenhas(pend.senha ?? data.resetsSenha ?? []);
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
    const payload = {
      id: item.id ?? item.Id,
      nome: item.nome || item.Nome,
      ra: item.ra || item.RA,
      email: item.email || item.Email,
      tipo: item.tipo || item.Tipo_Perfil,
    };
    if (onAprovarComDados) {
      onAprovarComDados(payload);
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
      <View style={styles.cardTop}>
        <View style={[styles.cardIcon, { backgroundColor: '#FFF8E1' }]}>
          <MaterialCommunityIcons name="account-plus-outline" size={24} color={amarelo} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{item.nome || item.Nome}</Text>
          <Text style={styles.cardCaption}>Novo cadastro aguardando vínculo administrativo</Text>
        </View>
      </View>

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

      <AppButton
        title="Completar cadastro (turma / vínculos)"
        icon="arrow-right-circle"
        color={azul}
        onPress={() => handleAprovarAcesso(item)}
        style={{ marginTop: 12 }}
      />
    </View>
  );

  const renderItemSenha = ({ item }) => (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={[styles.cardIcon, { backgroundColor: '#FBE9E7' }]}>
          <MaterialCommunityIcons name="lock-reset" size={24} color="#FF5722" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{item.nome || item.Nome}</Text>
          <Text style={styles.cardCaption}>Usuário confirmou e-mail e aguarda redefinição</Text>
        </View>
      </View>
      <Text style={styles.cardText}>
        <Text style={styles.bold}>RA:</Text> {item.ra_usuario || item.RA_Usuario}
      </Text>
      <Text style={styles.cardText}>
        <Text style={styles.bold}>Pedido em:</Text>{' '}
        {item.data_pedido ? new Date(item.data_pedido).toLocaleDateString() : 'Recentemente'}
      </Text>

      <AppButton
        title="Redefinir para senha padrão (1234)"
        icon="lock-reset"
        color="#FF5722"
        onPress={() => handleRedefinirSenha(item)}
        style={{ marginTop: 12 }}
      />
    </View>
  );

  const listData = [
    { type: 'header', title: 'Solicitações de Acesso', key: 'h-acesso' },
    ...acessos.map((a, i) => ({ ...a, type: 'acesso', key: `a-${a.id ?? i}` })),
    { type: 'header', title: 'Redefinições de Senha', key: 'h-senha' },
    ...senhas.map((s, i) => ({ ...s, type: 'senha', key: `s-${s.id ?? i}` })),
  ];

  const totalPendencias = acessos.length + senhas.length;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack} style={styles.backButton}>
          <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.titulo}>Solicitações</Text>
          <Text style={styles.subTitulo}>Aprovação de acesso e recuperação de senha</Text>
        </View>
        <TouchableOpacity onPress={carregarPendencias} style={styles.refreshBtn}>
          <MaterialCommunityIcons name="refresh" size={22} color="#FFF" />
        </TouchableOpacity>
      </View>

      <View style={styles.resumoRow}>
        <View style={[styles.resumoCard, { borderLeftColor: amarelo }]}>
          <MaterialCommunityIcons name="account-plus-outline" size={22} color={amarelo} />
          <Text style={styles.resumoNum}>{acessos.length}</Text>
          <Text style={styles.resumoLab}>Acessos</Text>
        </View>
        <View style={[styles.resumoCard, { borderLeftColor: '#FF5722' }]}>
          <MaterialCommunityIcons name="lock-reset" size={22} color="#FF5722" />
          <Text style={styles.resumoNum}>{senhas.length}</Text>
          <Text style={styles.resumoLab}>Senhas</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#ffd000" />
          <Text style={styles.loadingText}>Buscando pendências...</Text>
        </View>
      ) : totalPendencias === 0 ? (
        <View style={styles.emptyBox}>
          <MaterialCommunityIcons name="check-decagram-outline" size={38} color="#2E7D32" />
          <Text style={styles.emptyText}>Nenhuma solicitação pendente no momento.</Text>
          <Text style={styles.emptySub}>Quando alguém solicitar acesso ou recuperação, aparecerá aqui.</Text>
        </View>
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
  container: { flex: 1, backgroundColor: '#F5F5F5' },
  header: {
    backgroundColor: vermelho,
    paddingBottom: 18,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: { paddingRight: 14 },
  refreshBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  titulo: { fontSize: 23, fontWeight: 'bold', color: '#FFF' },
  subTitulo: { color: '#FFE8E8', marginTop: 2, fontSize: 12 },
  resumoRow: { flexDirection: 'row', gap: 12, padding: 16 },
  resumoCard: { flex: 1, backgroundColor: '#FFF', borderRadius: 15, padding: 14, borderLeftWidth: 4, elevation: 2 },
  resumoNum: { fontSize: 24, fontWeight: 'bold', color: '#263238', marginTop: 6 },
  resumoLab: { fontSize: 12, color: '#78909C', fontWeight: '700' },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: vermelho,
    marginTop: 20,
    marginBottom: 15,
    borderBottomWidth: 2,
    borderBottomColor: '#F2C5C5',
    paddingBottom: 5,
    marginHorizontal: 16,
  },
  card: {
    backgroundColor: '#FFF',
    padding: 20,
    borderRadius: 15,
    marginBottom: 15,
    marginHorizontal: 16,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  cardIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#333', marginBottom: 10 },
  cardCaption: { color: '#78909C', fontSize: 12, marginTop: -6 },
  infoRow: { flexDirection: 'row', marginBottom: 5 },
  cardText: { fontSize: 15, color: '#555' },
  bold: { fontWeight: 'bold', color: '#333' },
  btnAprovar: {
    backgroundColor: azul,
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 15,
  },
  btnAtencao: {
    backgroundColor: '#FF5722',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 15,
  },
  btnAprovarTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 15 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 10, color: '#666' },
  emptyBox: { margin: 16, backgroundColor: '#FFF', borderRadius: 16, padding: 24, alignItems: 'center', elevation: 2 },
  emptyText: { textAlign: 'center', color: '#263238', marginTop: 12, fontSize: 16, fontWeight: 'bold' },
  emptySub: { textAlign: 'center', color: '#78909C', marginTop: 6, fontSize: 13 },
});
