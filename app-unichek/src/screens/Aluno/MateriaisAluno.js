import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  Alert,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import MaterialPreviewModal from '../../components/MaterialPreviewModal';
import { textoPublicadoPor } from '../../utils/rotuloAutor';

function numId(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

export default function MateriaisAluno({ user, onBack }) {
  const { headerPadTop } = useEdgeToEdgeScreen(12);
  const greenTheme = {
    primary: '#2E7D32',
    secondary: '#4CAF50',
    pale: '#F1F8E9',
  };

  const aid = numId(user?.id);
  const aidOk = Number.isFinite(aid);

  const [loading, setLoading] = useState(true);
  const [lista, setLista] = useState([]);
  const [aviso, setAviso] = useState(null);
  const [preview, setPreview] = useState(null);

  const carregar = useCallback(async () => {
    if (!aidOk) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setAviso(null);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/aluno/${aid}/materiais`);
      const data = await res.json();
      if (data.success) {
        setLista(data.lista || []);
        setAviso(data.message || null);
      } else {
        setLista([]);
        Alert.alert('Materiais', data.message || 'Não foi possível carregar.');
      }
    } catch {
      setLista([]);
      Alert.alert('Erro', 'Não foi possível conectar ao servidor.');
    } finally {
      setLoading(false);
    }
  }, [aid, aidOk]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const abrirPrevia = async (item) => {
    try {
      const baseUrl = await getApiUrl();
      setPreview({
        url: `${baseUrl}/aluno/${aid}/materiais/${item.id}/arquivo`,
        titulo: item.titulo,
        mimeType: item.mime_type,
        fileName: item.nome_arquivo,
      });
    } catch {
      Alert.alert('Prévia', 'Não foi possível abrir a pré-visualização.');
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={greenTheme.primary} />
      <View style={[styles.header, { backgroundColor: greenTheme.primary , paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack} style={styles.headerBtn} accessibilityLabel="Voltar">
          <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Materiais</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={greenTheme.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.lead}>
            Toque em um item para pré-visualizar (imagem, PDF ou texto). Word/Excel/PowerPoint: abra com «Baixar» na
            prévia. Arquivos publicados pelos professores da sua turma.
          </Text>
          {aviso ? <Text style={styles.aviso}>{aviso}</Text> : null}
          {lista.length === 0 ? (
            <Text style={styles.empty}>Nenhum material disponível no momento.</Text>
          ) : (
            lista.map((it) => (
              <TouchableOpacity key={it.id} style={styles.card} onPress={() => abrirPrevia(it)} activeOpacity={0.85}>
                <View style={[styles.iconBox, { backgroundColor: greenTheme.pale }]}>
                  <MaterialCommunityIcons name="file-document-outline" size={28} color={greenTheme.secondary} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.cardTit}>{it.titulo}</Text>
                  {it.descricao ? (
                    <Text style={styles.cardDesc} numberOfLines={2}>
                      {it.descricao}
                    </Text>
                  ) : null}
                  <View style={styles.autorLinha}>
                    <MaterialCommunityIcons name="account-tie-outline" size={15} color="#558B2F" />
                    <Text style={styles.autorTxt} numberOfLines={1}>
                      {textoPublicadoPor(it.nome_professor)}
                      {it.dt_publicacao ? ` · ${it.dt_publicacao}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {it.nome_arquivo}
                    {it.nome_materia ? ` · ${it.nome_materia}` : ''}
                  </Text>
                  <Text style={styles.cardHint}>Toque para pré-visualizar · use o botão no topo da prévia para baixar</Text>
                </View>
                <MaterialCommunityIcons name="eye-outline" size={26} color={greenTheme.secondary} />
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      )}

      <MaterialPreviewModal
        visible={Boolean(preview?.url)}
        onClose={() => setPreview(null)}
        fileUrl={preview?.url || ''}
        mimeType={preview?.mimeType || ''}
        fileName={preview?.fileName || ''}
        titulo={preview?.titulo || 'Prévia'}
        accent={greenTheme.primary}
        secondary={greenTheme.secondary}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9F9F9' },
  header: {
    paddingBottom: 14,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22,
  },
  headerBtn: { padding: 12 },
  headerTitle: { color: '#FFF', fontSize: 17, fontWeight: 'bold', flex: 1, textAlign: 'center' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { padding: 18, paddingBottom: 40 },
  lead: { fontSize: 14, color: '#555', lineHeight: 21, marginBottom: 12 },
  aviso: { fontSize: 13, color: '#E65100', marginBottom: 12, lineHeight: 19 },
  empty: { color: '#888', fontStyle: 'italic', marginTop: 8 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E8F5E9',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  iconBox: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  cardTit: { fontSize: 16, fontWeight: '700', color: '#1B5E20' },
  cardDesc: { fontSize: 13, color: '#555', marginTop: 4, lineHeight: 18 },
  autorLinha: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 },
  autorTxt: { flex: 1, fontSize: 12, color: '#33691E', fontWeight: '600' },
  cardMeta: { fontSize: 12, color: '#777', marginTop: 6 },
  cardHint: { fontSize: 11, color: '#81C784', marginTop: 6, fontWeight: '600' },
  cardData: { fontSize: 11, color: '#999', marginTop: 4 },
});
