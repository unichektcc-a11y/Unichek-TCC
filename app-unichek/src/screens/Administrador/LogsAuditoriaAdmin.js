import { useEdgeToEdgeScreen } from '../../hooks/useEdgeToEdgeScreen';
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';

const crimson = '#9A1F1F';
const crimsonLight = '#C62828';

const FILTROS = [
  { key: 'todas', label: 'Todas' },
  { key: 'usuario', label: 'Usuários' },
  { key: 'turma', label: 'Turmas' },
  { key: 'materia', label: 'Matérias' },
  { key: 'solicitacao', label: 'Solicitações' },
  { key: 'acesso', label: 'Acessos' },
  { key: 'material', label: 'Materiais' },
];

const ICONE_CATEGORIA = {
  usuario: { name: 'account-outline', cor: '#1A4371' },
  turma: { name: 'school-outline', cor: crimsonLight },
  materia: { name: 'book-open-page-variant', cor: '#2E7D32' },
  solicitacao: { name: 'clipboard-text-clock-outline', cor: '#F57C00' },
  acesso: { name: 'login', cor: '#5C6BC0' },
  material: { name: 'folder-file-outline', cor: '#00897B' },
  correcao: { name: 'file-check-outline', cor: '#6A1B9A' },
  sistema: { name: 'cog-outline', cor: '#455A64' },
};

function iconePara(categoria) {
  const k = String(categoria || '').toLowerCase();
  return ICONE_CATEGORIA[k] || ICONE_CATEGORIA.sistema;
}

function rotuloAcao(acao) {
  const a = String(acao || '').replace(/_/g, ' ');
  return a.charAt(0).toUpperCase() + a.slice(1);
}

export default function LogsAuditoriaAdmin({ onBack }) {
  const { headerPadTop } = useEdgeToEdgeScreen(12);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lista, setLista] = useState([]);
  const [total, setTotal] = useState(0);
  const [filtro, setFiltro] = useState('todas');
  const [aviso, setAviso] = useState(null);

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setLoading(true);
    setAviso(null);
    try {
      const baseUrl = await getApiUrl();
      const q = filtro !== 'todas' ? `?categoria=${encodeURIComponent(filtro)}&limite=100` : '?limite=100';
      const res = await fetch(`${baseUrl}/admin/auditoria-logs${q}`);
      const data = await res.json();
      if (data.success) {
        setLista(data.lista || []);
        setTotal(data.total ?? (data.lista || []).length);
      } else {
        setLista([]);
        setAviso(data.message || 'Não foi possível carregar os logs.');
      }
    } catch {
      setLista([]);
      setAviso('Falha de rede ao carregar auditoria.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filtro]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={crimson} />
      <View style={[styles.header, { paddingTop: headerPadTop }]}>
        <TouchableOpacity onPress={onBack} style={styles.hdrBtn} accessibilityLabel="Voltar">
          <MaterialCommunityIcons name="arrow-left" size={26} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.hdrTitle}>Logs de auditoria</Text>
        <View style={{ width: 44 }} />
      </View>

      <View style={styles.filtroWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtroRow}>
          {FILTROS.map((f) => {
            const ativo = filtro === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.filtroChip, ativo && styles.filtroChipAtivo]}
                onPress={() => setFiltro(f.key)}
                activeOpacity={0.85}
              >
                <Text style={[styles.filtroTxt, ativo && styles.filtroTxtAtivo]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <Text style={styles.totalLab}>
          {total} {total === 1 ? 'registro' : 'registros'}
          {filtro !== 'todas' ? ` · filtro: ${FILTROS.find((x) => x.key === filtro)?.label}` : ''}
        </Text>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={crimsonLight} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                carregar(true);
              }}
              colors={[crimson]}
              tintColor={crimson}
            />
          }
        >
          {aviso ? (
            <View style={styles.avisoBox}>
              <MaterialCommunityIcons name="alert-circle-outline" size={22} color="#E65100" />
              <Text style={styles.avisoTxt}>{aviso}</Text>
            </View>
          ) : null}

          {lista.length === 0 && !aviso ? (
            <Text style={styles.empty}>
              Nenhum evento registrado ainda. Cadastros, logins e alterações passam a aparecer aqui conforme o uso do app.
            </Text>
          ) : (
            lista.map((ev) => {
              const ic = iconePara(ev.categoria);
              return (
                <View key={String(ev.id)} style={styles.logCard}>
                  <View style={[styles.logIcon, { backgroundColor: `${ic.cor}18` }]}>
                    <MaterialCommunityIcons name={ic.name} size={24} color={ic.cor} />
                  </View>
                  <View style={styles.logBody}>
                    <View style={styles.logTop}>
                      <Text style={[styles.logCat, { color: ic.cor }]}>{rotuloAcao(ev.acao)}</Text>
                      <Text style={styles.logData}>{ev.dt_evento || '—'}</Text>
                    </View>
                    <Text style={styles.logDesc}>{ev.descricao}</Text>
                    {ev.nome_executor ? (
                      <View style={styles.execRow}>
                        <MaterialCommunityIcons name="account-outline" size={14} color="#888" />
                        <Text style={styles.execTxt}>
                          {ev.nome_executor}
                          {ev.tipo_executor ? ` · ${ev.tipo_executor}` : ''}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F8FA' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 16,
    paddingHorizontal: 8,
    backgroundColor: crimson,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    elevation: 8,
  },
  hdrBtn: { padding: 12 },
  hdrTitle: { flex: 1, color: '#FFF', fontSize: 17, fontWeight: '800', textAlign: 'center' },
  filtroWrap: {
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
    paddingVertical: 10,
  },
  filtroRow: { paddingHorizontal: 14, gap: 8 },
  filtroChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    marginRight: 8,
    backgroundColor: '#FAFAFA',
  },
  filtroChipAtivo: { backgroundColor: crimson, borderColor: crimson },
  filtroTxt: { fontSize: 12, fontWeight: '700', color: '#555' },
  filtroTxtAtivo: { color: '#FFF' },
  totalLab: { fontSize: 11, color: '#888', marginTop: 8, marginLeft: 16, fontWeight: '600' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { padding: 16, paddingBottom: 40 },
  avisoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFF3E0',
    padding: 14,
    borderRadius: 12,
    marginBottom: 14,
    gap: 10,
  },
  avisoTxt: { flex: 1, fontSize: 13, color: '#5D4037', lineHeight: 19 },
  empty: { fontSize: 14, color: '#888', textAlign: 'center', lineHeight: 22, marginTop: 24, paddingHorizontal: 12 },
  logCard: {
    flexDirection: 'row',
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#ECEFF1',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  logIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  logBody: { flex: 1 },
  logTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 },
  logCat: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4, flex: 1 },
  logData: { fontSize: 11, color: '#999', marginLeft: 8 },
  logDesc: { fontSize: 14, color: '#212121', lineHeight: 20, fontWeight: '500' },
  execRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 4 },
  execTxt: { fontSize: 12, color: '#666', flex: 1 },
});
