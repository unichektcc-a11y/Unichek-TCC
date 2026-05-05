import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  Alert, 
  ActivityIndicator 
} from 'react-native';
import { getApiUrl } from '../../config/api';

export default function GerenciarSolicitacoes({ onBack, onAprovarComDados, dadosPrePreenchidos }) {
    const [acessos, setAcessos] = useState([]);
    const [senhas, setSenhas] = useState([]);
    const [loading, setLoading] = useState(true);

  // Busca os dados assim que a tela abre
  useEffect(() => {
    // 1. CHAME A FUNÇÃO AQUI PARA BUSCAR DO BANCO E PARAR O LOADING
    carregarPendencias(); 

    // 2. Lógica para preencher caso venha de uma navegação anterior
    if (dadosPrePreenchidos) {
      setNome(dadosPrePreenchidos.nome || dadosPrePreenchidos.Nome || '');
      setRa(dadosPrePreenchidos.ra || dadosPrePreenchidos.RA || '');
      setEmail(dadosPrePreenchidos.email || dadosPrePreenchidos.Email || '');
      
      if (typeof setTipo === 'function') {
        setTipo(dadosPrePreenchidos.tipo || dadosPrePreenchidos.Tipo_Perfil || 'aluno');
      }
    }
  }, [dadosPrePreenchidos]); //

  const carregarPendencias = async () => {
    setLoading(true); // Liga o carregamento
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
      console.log("Erro de rede:", error);
      Alert.alert('Erro', 'Falha na conexão com o UniCheck.');
    } finally {
      // ESTA LINHA É A ÚNICA QUE PARA O CARREGAMENTO INFINITO
      setLoading(false); 
    }
  };

  // Esta função envia os dados para o App.js, que por sua vez envia para o GerenciarUsuarios
  const handleAprovarAcesso = (item) => {
    if (onAprovarComDados) {
      onAprovarComDados({
        nome: item.nome || item.Nome,
        ra: item.ra || item.RA,
        email: item.email || item.Email,
        tipo: item.tipo || item.Tipo_Perfil
      });
    } else {
      Alert.alert("Erro", "Navegação não encontrada no App.js");
    }
  };

  // Card visual para Solicitação de Acesso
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
      
      <TouchableOpacity 
        style={styles.btnAprovar} 
        onPress={() => handleAprovarAcesso(item)}
      >
        <Text style={styles.btnAprovarTxt}>Aprovar e Ir para Cadastro</Text>
      </TouchableOpacity>
    </View>
  );

  // Card visual para Redefinição de Senha
  const renderItemSenha = ({ item }) => (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{item.nome || item.Nome}</Text>
      <Text style={styles.cardText}><Text style={styles.bold}>RA:</Text> {item.ra_usuario || item.RA_Usuario}</Text>
      <Text style={styles.cardText}>
        <Text style={styles.bold}>Pedido em:</Text> {item.data_pedido ? new Date(item.data_pedido).toLocaleDateString() : 'Recentemente'}
      </Text>
      
      <TouchableOpacity 
        style={styles.btnAtencao} 
        onPress={() => Alert.alert('Aviso', 'Funcionalidade de Reset de Senha em desenvolvimento.')}
      >
        <Text style={styles.btnAprovarTxt}>Resetar para Senha Padrão</Text>
      </TouchableOpacity>
    </View>
  );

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
      ) : (
        <FlatList
          data={[
            { type: 'header', title: 'Solicitações de Acesso' },
            ...acessos.map(a => ({ ...a, type: 'acesso' })),
            { type: 'header', title: 'Redefinições de Senha' },
            ...senhas.map(s => ({ ...s, type: 'senha' }))
          ]}
          keyExtractor={(item, index) => index.toString()}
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
          }}
          contentContainerStyle={{ paddingBottom: 30 }}
          ListEmptyComponent={
            <Text style={styles.emptyText}>Nenhuma solicitação pendente no momento.</Text>
          }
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
    paddingBottom: 5 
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
  btnAprovar: { backgroundColor: '#ffd000', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 15 },
  btnAtencao: { backgroundColor: '#FF5722', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 15 },
  btnAprovarTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 15 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 10, color: '#666' },
  emptyText: { textAlign: 'center', color: '#78909C', marginTop: 30, fontSize: 16 }
});