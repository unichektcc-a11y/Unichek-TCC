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
const bg = '#F5F8FA';

const ATALHOS = [
  { navegar: 'GERENCIAR_USER', label: 'Usuários', sub: 'Cadastro e perfis', icon: 'account-group', cor: '#1A4371' },
  { navegar: 'GERENCIAR_TURMAS', label: 'Cursos', sub: 'Semestres e períodos', icon: 'school', cor: crimsonLight },
  { navegar: 'GERENCIAR_MATERIAS', label: 'Matérias', sub: 'Grades e vínculos', icon: 'book-open-page-variant', cor: '#2E7D32' },
  { navegar: 'GERENCIAR_GRADE_CURRICULAR', label: 'Grade curricular', sub: 'Montar, filtrar e editar', icon: 'table-account', cor: '#00897B' },
  { navegar: 'GERENCIAR_SOLICITACOES', label: 'Solicitações', sub: 'Acesso e senhas', icon: 'clipboard-text-clock', cor: '#F9A825' },
  { navegar: 'GERENCIAR_AUDITORIA', label: 'Auditoria', sub: 'Logs do sistema', icon: 'shield-search', cor: '#5C6BC0' },
];

const STATS_EXTRA = [
  { key: 'total_provas', label: 'Provas', icon: 'file-document-multiple-outline', cor: '#C62828' },
  { key: 'total_materiais_turma', label: 'Materiais', icon: 'folder-file-outline', cor: '#00897B' },
  { key: 'total_correcoes_omr', label: 'Correções OMR', icon: 'scan-helper', cor: '#6A1B9A' },
];

function iconeEvento(cat) {
  const k = String(cat || '').toLowerCase();
  const map = {
    usuario: 'account-outline',
    turma: 'school-outline',
    materia: 'book-outline',
    solicitacao: 'clipboard-alert-outline',
    acesso: 'login',
    material: 'folder-outline',
  };
  return map[k] || 'history';
}

export default function DashboardAdmin({ nome, onVoltar, onNavigate }) {
  const [resumo, setResumo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const carregarResumo = useCallback(async () => {
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/admin/dashboard-resumo`);
      const data = await res.json();
      setResumo(data.success ? data.resumo : null);
    } catch {
      setResumo(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    carregarResumo();
  }, [carregarResumo]);

  const totalPendentes =
    (resumo?.solicitacoes_acesso_pendentes ?? 0) + (resumo?.solicitacoes_senha_pendentes ?? 0);

  const totalUsuarios = resumo?.total_usuarios ?? 0;
  const perfis = [
    { lab: 'Alunos', val: resumo?.usuarios_aluno ?? 0, cor: '#7CB342' },
    { lab: 'Professores', val: resumo?.usuarios_professor ?? 0, cor: '#1A4371' },
    { lab: 'Admins', val: resumo?.usuarios_admin ?? 0, cor: crimsonLight },
  ];

  const audit = resumo?.auditoria;
  const ultimos = audit?.ultimos_eventos || [];

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={crimson} />
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting}>Painel institucional</Text>
          <Text style={styles.userName}>{nome?.trim() || 'Administrador'}</Text>
          <Text style={styles.headerSub}>Visão ao vivo · atalhos e trilha de auditoria</Text>
        </View>
        <TouchableOpacity onPress={onVoltar} style={styles.btnLogout}>
          <MaterialCommunityIcons name="logout" size={24} color="#FFF" />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              carregarResumo();
            }}
            colors={[crimson]}
            tintColor={crimson}
          />
        }
      >
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={crimsonLight} size="large" />
          </View>
        ) : (
          <>
            <View style={[styles.heroCard, totalPendentes > 0 && styles.heroCardAlert]}>
              <View style={[styles.heroBadge, totalPendentes > 0 && styles.heroBadgeAlert]}>
                <MaterialCommunityIcons
                  name={totalPendentes > 0 ? 'bell-ring-outline' : 'check-decagram-outline'}
                  size={28}
                  color={totalPendentes > 0 ? '#EF6C00' : '#2E7D32'}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={styles.heroTit}>
                  {totalPendentes > 0 ? `${totalPendentes} pendência(s)` : 'Operação tranquila'}
                </Text>
                <Text style={styles.heroTxt}>
                  {totalPendentes > 0
                    ? 'Solicitações de acesso ou senha aguardando sua ação.'
                    : 'Nenhuma fila urgente no momento.'}
                </Text>
                {totalPendentes > 0 ? (
                  <TouchableOpacity style={styles.heroBtn} onPress={() => onNavigate('GERENCIAR_SOLICITACOES')}>
                    <Text style={styles.heroBtnTxt}>Resolver agora</Text>
                    <MaterialCommunityIcons name="arrow-right" size={16} color="#FFF" />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            <View style={styles.statGrid}>
              {[
                { val: resumo?.total_usuarios, lab: 'Usuários', cor: '#1A4371', icon: 'account-multiple' },
                { val: resumo?.total_turmas, lab: 'Cursos/semestres', cor: crimsonLight, icon: 'google-classroom' },
                { val: resumo?.total_materias, lab: 'Matérias', cor: '#2E7D32', icon: 'bookshelf' },
                { val: resumo?.vinculos_professor_turma, lab: 'Vínculos', cor: '#F57C00', icon: 'link-variant' },
              ].map((s) => (
                <View key={s.lab} style={[styles.statTile, { borderLeftColor: s.cor }]}>
                  <MaterialCommunityIcons name={s.icon} size={20} color={s.cor} />
                  <Text style={styles.statVal}>{s.val ?? '—'}</Text>
                  <Text style={styles.statLab}>{s.lab}</Text>
                </View>
              ))}
            </View>

            <View style={styles.rowExtra}>
              {STATS_EXTRA.map((s) => (
                <View key={s.key} style={[styles.statMini, { borderColor: `${s.cor}44` }]}>
                  <MaterialCommunityIcons name={s.icon} size={18} color={s.cor} />
                  <Text style={[styles.statMiniVal, { color: s.cor }]}>{resumo?.[s.key] ?? 0}</Text>
                  <Text style={styles.statMiniLab}>{s.label}</Text>
                </View>
              ))}
            </View>

            <View style={styles.painel}>
              <Text style={styles.painelTit}>Comunidade por perfil</Text>
              {perfis.map((p) => {
                const pct = totalUsuarios > 0 ? Math.round((p.val / totalUsuarios) * 100) : 0;
                return (
                  <View key={p.lab} style={styles.barRow}>
                    <Text style={styles.barLab}>{p.lab}</Text>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: p.cor }]} />
                    </View>
                    <Text style={styles.barVal}>{p.val}</Text>
                  </View>
                );
              })}
              <View style={styles.filaRow}>
                <Text style={styles.filaLab}>Fila acesso</Text>
                <Text style={[styles.filaVal, (resumo?.solicitacoes_acesso_pendentes ?? 0) > 0 && styles.filaValAlert]}>
                  {resumo?.solicitacoes_acesso_pendentes ?? 0}
                </Text>
              </View>
              <View style={styles.filaRow}>
                <Text style={styles.filaLab}>Fila senha</Text>
                <Text style={[styles.filaVal, (resumo?.solicitacoes_senha_pendentes ?? 0) > 0 && styles.filaValAlert]}>
                  {resumo?.solicitacoes_senha_pendentes ?? 0}
                </Text>
              </View>
            </View>

            <TouchableOpacity style={styles.auditBanner} onPress={() => onNavigate('GERENCIAR_AUDITORIA')} activeOpacity={0.9}>
              <View style={styles.auditBannerLeft}>
                <MaterialCommunityIcons name="shield-search" size={32} color="#5C6BC0" />
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <Text style={styles.auditBannerTit}>Logs de auditoria</Text>
                  <Text style={styles.auditBannerSub}>
                    {audit?.disponivel
                      ? `${audit.eventos_hoje ?? 0} evento(s) hoje · cadastros, logins e movimentações`
                      : 'Execute migrate-auditoria na API para ativar'}
                  </Text>
                </View>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={26} color="#999" />
            </TouchableOpacity>

            {audit?.disponivel && ultimos.length > 0 ? (
              <View style={styles.painel}>
                <View style={styles.painelHead}>
                  <Text style={styles.painelTit}>Atividade recente</Text>
                  <TouchableOpacity onPress={() => onNavigate('GERENCIAR_AUDITORIA')}>
                    <Text style={styles.verTudo}>Ver tudo</Text>
                  </TouchableOpacity>
                </View>
                {ultimos.slice(0, 5).map((ev) => (
                  <View key={String(ev.id)} style={styles.evLinha}>
                    <MaterialCommunityIcons name={iconeEvento(ev.categoria)} size={18} color="#78909C" />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={styles.evDesc} numberOfLines={2}>{ev.descricao}</Text>
                      <Text style={styles.evMeta}>
                        {ev.nome_executor || 'Sistema'} · {ev.dt_evento}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        )}

        <Text style={styles.sectionTit}>Atalhos</Text>
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {ATALHOS.map((a) => {
            const badge =
              a.navegar === 'GERENCIAR_SOLICITACOES' && totalPendentes > 0 ? totalPendentes : null;
            return (
              <TouchableOpacity
                key={a.navegar}
                style={[styles.chip, { borderColor: `${a.cor}66` }]}
                onPress={() => onNavigate(a.navegar)}
                activeOpacity={0.88}
              >
                {badge ? (
                  <View style={styles.chipBadge}>
                    <Text style={styles.chipBadgeTxt}>{badge}</Text>
                  </View>
                ) : null}
                <View style={[styles.chipIcon, { backgroundColor: `${a.cor}22` }]}>
                  <MaterialCommunityIcons name={a.icon} size={22} color={a.cor} />
                </View>
                <Text style={[styles.chipTit, { color: crimson }]}>{a.label}</Text>
                <Text style={styles.chipSub}>{a.sub}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={[styles.sectionTit, { marginTop: 6 }]}>Ferramentas</Text>

        <TouchableOpacity style={styles.card} onPress={() => onNavigate('GERENCIAR_AUDITORIA')} activeOpacity={0.9}>
          <View style={[styles.iconBox, { backgroundColor: '#5C6BC0' }]}>
            <MaterialCommunityIcons name="shield-search" size={28} color="#FFF" />
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardText}>Auditoria e rastreabilidade</Text>
            <Text style={styles.cardSub}>Histórico de cadastros, alterações, logins e publicações no app.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => onNavigate('GERENCIAR_USER')} activeOpacity={0.9}>
          <View style={[styles.iconBox, { backgroundColor: '#1A4371' }]}>
            <MaterialCommunityIcons name="account-supervisor" size={30} color="#FFF" />
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardText}>Gestão de usuários</Text>
            <Text style={styles.cardSub}>Cadastro completo da comunidade UniCheck.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => onNavigate('GERENCIAR_TURMAS')} activeOpacity={0.9}>
          <View style={[styles.iconBox, { backgroundColor: crimsonLight }]}>
            <MaterialCommunityIcons name="google-classroom" size={28} color="#FFF" />
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardText}>Gestão de cursos</Text>
            <Text style={styles.cardSub}>Organização por curso e período letivo.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => onNavigate('GERENCIAR_MATERIAS')} activeOpacity={0.9}>
          <View style={[styles.iconBox, { backgroundColor: '#2E7D32' }]}>
            <MaterialCommunityIcons name="library-shelves" size={28} color="#FFF" />
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardText}>Gestão de matérias</Text>
            <Text style={styles.cardSub}>Disciplinas do catálogo usadas nas grades curriculares.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => onNavigate('GERENCIAR_GRADE_CURRICULAR')} activeOpacity={0.9}>
          <View style={[styles.iconBox, { backgroundColor: '#00897B' }]}>
            <MaterialCommunityIcons name="table-account" size={28} color="#FFF" />
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardText}>Grade curricular</Text>
            <Text style={styles.cardSub}>Montar grades, filtrar criadas e organizar conteúdos.</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#CCC" />
        </TouchableOpacity>

        <TouchableOpacity style={styles.card} onPress={() => onNavigate('GERENCIAR_SOLICITACOES')} activeOpacity={0.9}>
          <View style={[styles.iconBox, { backgroundColor: '#F57C00' }]}>
            <MaterialCommunityIcons name="inbox-multiple-outline" size={28} color="#FFF" />
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardText}>Solicitações pendentes</Text>
            <Text style={styles.cardSub}>Aprovar acessos e redefinições solicitadas pelos usuários.</Text>
          </View>
          {totalPendentes > 0 ? (
            <View style={styles.cardBadge}>
              <Text style={styles.cardBadgeTxt}>{totalPendentes}</Text>
            </View>
          ) : (
            <MaterialCommunityIcons name="chevron-right" size={26} color="#CCC" />
          )}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: bg },
  header: {
    backgroundColor: crimson,
    paddingTop: Platform.OS === 'android' ? 48 : 56,
    paddingBottom: 28,
    paddingHorizontal: 22,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.15, shadowRadius: 14 },
      android: { elevation: 10 },
    }),
  },
  greeting: { color: '#FFCDD2', fontSize: 13, letterSpacing: 0.4, fontWeight: '600' },
  userName: { color: '#FFF', fontSize: 24, fontWeight: '800', marginTop: 4 },
  headerSub: { color: 'rgba(255,255,255,0.82)', fontSize: 13, marginTop: 10, maxWidth: 280, lineHeight: 18 },
  btnLogout: { marginTop: 4, backgroundColor: 'rgba(255,255,255,0.14)', padding: 11, borderRadius: 14 },
  body: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 44 },
  sectionTit: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: '#6D4C41',
    textTransform: 'uppercase',
    marginBottom: 12,
    marginLeft: 2,
    marginTop: 8,
  },
  loadingBox: { paddingVertical: 40, alignItems: 'center' },

  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E8EAF6',
    elevation: 3,
  },
  heroCardAlert: { borderColor: '#FFE082', backgroundColor: '#FFFDE7' },
  heroBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBadgeAlert: { backgroundColor: '#FFF3E0' },
  heroTit: { fontSize: 17, fontWeight: '800', color: '#333' },
  heroTxt: { fontSize: 13, color: '#666', marginTop: 6, lineHeight: 19 },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: crimsonLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginTop: 10,
    gap: 4,
  },
  heroBtnTxt: { color: '#FFF', fontWeight: '700', fontSize: 13 },

  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10, justifyContent: 'space-between' },
  statTile: {
    width: '48%',
    backgroundColor: '#FFF',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderLeftWidth: 4,
    elevation: 2,
  },
  statVal: { fontSize: 22, fontWeight: '900', color: '#212121', marginTop: 6 },
  statLab: { fontSize: 11, color: '#757575', marginTop: 2, fontWeight: '600' },

  rowExtra: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  statMini: {
    flex: 1,
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  statMiniVal: { fontSize: 18, fontWeight: '900', marginTop: 4 },
  statMiniLab: { fontSize: 10, color: '#888', marginTop: 2, textAlign: 'center', fontWeight: '600' },

  painel: {
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#EEE',
    elevation: 2,
  },
  painelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  painelTit: { fontSize: 14, fontWeight: '800', color: '#5D4037' },
  verTudo: { fontSize: 12, fontWeight: '700', color: crimsonLight },
  barRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  barLab: { width: 88, fontSize: 13, color: '#555', fontWeight: '600' },
  barTrack: { flex: 1, height: 8, backgroundColor: '#ECEFF1', borderRadius: 4, overflow: 'hidden', marginHorizontal: 8 },
  barFill: { height: '100%', borderRadius: 4 },
  barVal: { width: 28, fontSize: 13, fontWeight: '800', color: '#333', textAlign: 'right' },
  filaRow: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#EEE', marginTop: 4 },
  filaLab: { fontSize: 13, color: '#666' },
  filaVal: { fontSize: 14, fontWeight: '800', color: '#333' },
  filaValAlert: { color: '#E65100' },

  auditBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8EAF6',
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#C5CAE9',
  },
  auditBannerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  auditBannerTit: { fontSize: 15, fontWeight: '800', color: '#283593' },
  auditBannerSub: { fontSize: 12, color: '#5C6BC0', marginTop: 4, lineHeight: 17 },

  evLinha: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#EEE',
  },
  evDesc: { fontSize: 13, color: '#212121', fontWeight: '500', lineHeight: 18 },
  evMeta: { fontSize: 11, color: '#999', marginTop: 4 },

  chipsRow: { paddingBottom: 8, gap: 12, paddingRight: 8 },
  chip: {
    width: 132,
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 14,
    marginRight: 12,
    borderWidth: 1.5,
    position: 'relative',
    elevation: 2,
  },
  chipBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#E65100',
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    zIndex: 1,
  },
  chipBadgeTxt: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  chipIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  chipTit: { fontSize: 14, fontWeight: '800' },
  chipSub: { fontSize: 10, color: '#888', marginTop: 4, lineHeight: 14 },

  card: {
    backgroundColor: '#FFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECEFF1',
    elevation: 3,
  },
  iconBox: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  cardTextWrap: { flex: 1, marginHorizontal: 14 },
  cardText: { fontSize: 16, fontWeight: 'bold', color: '#333' },
  cardSub: { fontSize: 12, color: '#888', marginTop: 3, lineHeight: 17 },
  cardBadge: {
    backgroundColor: '#E65100',
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  cardBadgeTxt: { color: '#FFF', fontWeight: '800', fontSize: 13 },
});
