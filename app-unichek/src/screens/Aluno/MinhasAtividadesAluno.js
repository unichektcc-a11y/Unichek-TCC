import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  StatusBar,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getApiUrl } from '../../config/api';
import { lerJsonResposta } from '../../utils/fetchJson';

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

const ROTULO_TIPO = {
  prova: 'Prova',
  trabalho: 'Trabalho',
  atividade: 'Atividade',
  evento: 'Evento',
  outro: 'Outro',
};

function parseUid(user) {
  const n = Number.parseInt(user?.id, 10);
  return Number.isFinite(n) ? n : null;
}

function fmtData(iso) {
  if (!iso) return '';
  try {
    const d = new Date(String(iso).replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return String(iso);
  }
}

function opcaoTexto(q, L) {
  const k = `opcao_${L.toLowerCase()}`;
  return String(q[k] ?? '');
}

function tipoNorm(t) {
  return String(t || '')
    .trim()
    .toLowerCase();
}

export default function MinhasAtividadesAluno({ user, onBack }) {
  const green = { primary: '#2E7D32', secondary: '#4CAF50', pale: '#F1F8E9' };
  const uid = parseUid(user);

  const [aba, setAba] = useState('ativ');
  /** Filtro na lista: provas (tipo prova no calendário) vs ATVs (tipo atividade). */
  const [filtroTipo, setFiltroTipo] = useState('todas');
  const [loading, setLoading] = useState(true);
  const [listaAtiv, setListaAtiv] = useState([]);
  const [listaNotas, setListaNotas] = useState([]);
  const [fazendo, setFazendo] = useState(null);
  const [questoes, setQuestoes] = useState([]);
  const [eventoFazer, setEventoFazer] = useState(null);
  const [resp, setResp] = useState({});
  const [carregandoProva, setCarregandoProva] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const carregarListas = useCallback(async () => {
    if (uid == null) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const [r1, r2] = await Promise.all([
        fetch(`${baseUrl}/aluno/${uid}/atividades-online`),
        fetch(`${baseUrl}/aluno/${uid}/notas-atividades-online`),
      ]);
      const p1 = await lerJsonResposta(r1);
      const p2 = await lerJsonResposta(r2);
      if (!p1.okJson) {
        const aviso = p1.rawSnippet.trim().startsWith('<')
          ? `O servidor respondeu com HTML (HTTP ${p1.status}), não JSON. Reinicie a API ou confira o IP em api.js.`
          : `Resposta não é JSON (HTTP ${p1.status}):\n${p1.rawSnippet || '(vazio)'}`;
        Alert.alert('Atividades', aviso);
        setListaAtiv([]);
        setListaNotas([]);
        return;
      }
      if (!p2.okJson) {
        const aviso = p2.rawSnippet.trim().startsWith('<')
          ? `O servidor respondeu com HTML (HTTP ${p2.status}), não JSON.`
          : `Resposta não é JSON (HTTP ${p2.status}):\n${p2.rawSnippet || '(vazio)'}`;
        Alert.alert('Notas', aviso);
      }
      const j1 = p1.data;
      const j2 = p2.data;
      setListaAtiv(j1.success && Array.isArray(j1.lista) ? j1.lista : []);
      setListaNotas(j2.success && Array.isArray(j2.lista) ? j2.lista : []);
      if (!j1.success && j1.message) Alert.alert('Atividades', j1.message);
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha ao carregar.');
      setListaAtiv([]);
      setListaNotas([]);
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    carregarListas();
  }, [carregarListas]);

  const listaAtivFiltrada = useMemo(() => {
    if (filtroTipo === 'todas') return listaAtiv;
    return listaAtiv.filter((it) => tipoNorm(it.tipo) === filtroTipo);
  }, [listaAtiv, filtroTipo]);

  const listaNotasFiltrada = useMemo(() => {
    if (filtroTipo === 'todas') return listaNotas;
    return listaNotas.filter((n) => tipoNorm(n.tipo) === filtroTipo);
  }, [listaNotas, filtroTipo]);

  const abrirFazer = async (item) => {
    if (item.id_resultado) {
      Alert.alert('Concluída', `Você já respondeu. Nota: ${Number(item.nota).toFixed(1)}`);
      return;
    }
    const eid = Number(item.id);
    if (!Number.isFinite(eid) || uid == null) return;
    setFazendo(eid);
    setCarregandoProva(true);
    setResp({});
    setQuestoes([]);
    setEventoFazer(null);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/aluno/${uid}/atividades-online/${eid}/prova`);
      const parsed = await lerJsonResposta(res);
      if (!parsed.okJson) {
        Alert.alert(
          'Resposta inválida',
          parsed.rawSnippet.trim().startsWith('<')
            ? `HTML em vez de JSON (HTTP ${parsed.status}). Confira se a API Node está no ar.`
            : parsed.rawSnippet.slice(0, 200) || `HTTP ${parsed.status}`,
        );
        setFazendo(null);
        return;
      }
      const j = parsed.data;
      if (!res.ok || !j.success) {
        Alert.alert('Não foi possível abrir', j.message || `HTTP ${res.status}`);
        setFazendo(null);
        return;
      }
      setEventoFazer(j.evento);
      setQuestoes(Array.isArray(j.questoes) ? j.questoes : []);
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha na conexão.');
      setFazendo(null);
    } finally {
      setCarregandoProva(false);
    }
  };

  const voltarLista = () => {
    setFazendo(null);
    setQuestoes([]);
    setEventoFazer(null);
    setResp({});
  };

  const marcarLetra = (ordem, letra) => {
    setResp((r) => ({ ...r, [ordem]: letra }));
  };

  const enviarRespostas = async () => {
    if (!fazendo || uid == null || !questoes.length) return;
    const faltam = questoes.filter((q) => !resp[q.ordem]);
    if (faltam.length) {
      Alert.alert('Respostas', `Marque uma opção em todas as questões (faltam ${faltam.length}).`);
      return;
    }
    const arr = questoes.map((q) => ({ ordem: q.ordem, letra: resp[q.ordem] }));
    setEnviando(true);
    try {
      const baseUrl = await getApiUrl();
      const res = await fetch(`${baseUrl}/aluno/${uid}/atividades-online/${fazendo}/responder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ respostas: arr }),
      });
      const parsed = await lerJsonResposta(res);
      if (!parsed.okJson) {
        Alert.alert(
          'Resposta inválida',
          parsed.rawSnippet.trim().startsWith('<')
            ? `HTML em vez de JSON (HTTP ${parsed.status}).`
            : parsed.rawSnippet.slice(0, 200) || `HTTP ${parsed.status}`,
        );
        return;
      }
      const j = parsed.data;
      if (res.status === 409) {
        Alert.alert('Atividade', j.message || 'Você já concluiu esta atividade.');
        voltarLista();
        await carregarListas();
        return;
      }
      if (!res.ok || !j.success) {
        Alert.alert('Não enviado', j.message || `HTTP ${res.status}`);
        return;
      }
      const n = j.nota != null ? Number(j.nota) : 0;
      Alert.alert('Concluído', `Nota: ${n.toFixed(1)} (${j.qtd_acertos ?? 0}/${j.qtd_questoes ?? questoes.length} acertos).`);
      voltarLista();
      await carregarListas();
      setAba('notas');
    } catch (e) {
      Alert.alert('Erro', e?.message || 'Falha ao enviar.');
    } finally {
      setEnviando(false);
    }
  };

  if (uid == null) {
    return (
      <View style={styles.centered}>
        <Text style={styles.muted}>Sessão inválida.</Text>
        <TouchableOpacity onPress={onBack} style={styles.btnGhostOut}>
          <Text style={styles.btnGhostOutTxt}>Voltar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (fazendo != null) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={green.primary} />
        <View style={[styles.header, { backgroundColor: green.primary }]}>
          <TouchableOpacity onPress={voltarLista} style={styles.hdrBtn} disabled={enviando}>
            <MaterialCommunityIcons name="arrow-left" size={24} color="#FFF" />
          </TouchableOpacity>
          <Text style={styles.hdrTitle} numberOfLines={1}>
            {eventoFazer?.titulo || 'Atividade'}
          </Text>
          <View style={{ width: 44 }} />
        </View>
        {carregandoProva ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={green.secondary} />
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.scrollPad} keyboardShouldPersistTaps="handled">
            {eventoFazer ? (
              <Text style={styles.metaTxt}>
                {eventoFazer.nome_materia ? `${eventoFazer.nome_materia} · ` : ''}
                {eventoFazer.titulo_prova || 'Prova'}
              </Text>
            ) : null}
            {questoes.map((q) => (
              <View key={q.ordem} style={styles.cardQ}>
                <Text style={styles.qTit}>Questão {q.ordem}</Text>
                <Text style={styles.qEnun}>{q.enunciado}</Text>
                <View>
                  {LETRAS.map((L) => {
                    const marc = resp[q.ordem] === L;
                    const txt = opcaoTexto(q, L);
                    return (
                      <TouchableOpacity
                        key={L}
                        style={[styles.altBtn, marc && styles.altBtnMarc]}
                        onPress={() => marcarLetra(q.ordem, L)}
                        activeOpacity={0.85}
                      >
                        <Text style={[styles.altLetra, marc && styles.altLetraMarc]}>{L}</Text>
                        <Text style={[styles.altTxt, marc && styles.altTxtMarc]} numberOfLines={4}>
                          {txt}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ))}
            <TouchableOpacity
              style={[styles.btnEnviar, { backgroundColor: green.primary }, enviando && { opacity: 0.7 }]}
              onPress={enviarRespostas}
              disabled={enviando}
            >
              {enviando ? <ActivityIndicator color="#FFF" /> : <Text style={styles.btnEnviarTxt}>Enviar respostas</Text>}
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={green.primary} />
      <View style={[styles.header, { backgroundColor: green.primary }]}>
        <TouchableOpacity onPress={onBack} style={styles.hdrBtn}>
          <MaterialCommunityIcons name="arrow-left" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.hdrTitle}>Provas e atividades</Text>
        <View style={{ width: 44 }} />
      </View>

      <View style={[styles.abaBar, { backgroundColor: green.pale }]}>
        <TouchableOpacity
          style={[styles.abaCel, aba === 'ativ' && styles.abaCelAtiva]}
          onPress={() => setAba('ativ')}
        >
          <MaterialCommunityIcons name="clipboard-text-outline" size={20} color={aba === 'ativ' ? green.primary : '#666'} style={{ marginRight: 6 }} />
          <Text style={[styles.abaTxt, aba === 'ativ' && styles.abaTxtAtiva]}>Fazer</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.abaCel, aba === 'notas' && styles.abaCelAtiva]}
          onPress={() => setAba('notas')}
        >
          <MaterialCommunityIcons name="star-outline" size={20} color={aba === 'notas' ? green.primary : '#666'} style={{ marginRight: 6 }} />
          <Text style={[styles.abaTxt, aba === 'notas' && styles.abaTxtAtiva]}>Minhas notas</Text>
        </TouchableOpacity>
      </View>

      {!loading && (aba === 'ativ' || aba === 'notas') ? (
        <View style={styles.filtroBar}>
          <Text style={styles.filtroLab}>Mostrar:</Text>
          {[
            { key: 'todas', label: 'Todas' },
            { key: 'prova', label: 'Provas' },
            { key: 'atividade', label: 'ATVs' },
          ].map((f) => {
            const ativo = filtroTipo === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.filtroChip, ativo && { backgroundColor: green.primary, borderColor: green.primary }]}
                onPress={() => setFiltroTipo(f.key)}
                activeOpacity={0.85}
              >
                <Text style={[styles.filtroChipTxt, ativo && styles.filtroChipTxtAtiva]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={green.secondary} />
        </View>
      ) : aba === 'ativ' ? (
        <ScrollView contentContainerStyle={styles.scrollPad}>
          {listaAtiv.length === 0 ? (
            <Text style={styles.empty}>
              Nenhuma prova ou atividade online no momento. O professor marca «Atividade online» no calendário (tipos
              Prova ou Atividade) e escolhe a prova da turma.
            </Text>
          ) : listaAtivFiltrada.length === 0 ? (
            <Text style={styles.empty}>
              Nenhum item neste filtro. Use «Todas» ou escolha Provas (eventos tipo prova) ou ATVs (eventos tipo atividade).
            </Text>
          ) : (
            listaAtivFiltrada.map((it) => {
              const feito = !!(it.id_resultado != null && it.id_resultado !== '');
              const notaNum = it.nota != null ? Number(it.nota) : null;
              return (
                <View key={it.id} style={styles.linhaCard}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.linhaTop}>
                      <Text style={styles.linhaTipo}>{ROTULO_TIPO[it.tipo] || it.tipo}</Text>
                      {feito ? (
                        <View style={styles.tagFeita}>
                          <Text style={styles.tagFeitaTxt}>Nota {notaNum != null ? notaNum.toFixed(1) : '—'}</Text>
                        </View>
                      ) : (
                        <View style={styles.tagPend}>
                          <Text style={styles.tagPendTxt}>Pendente</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.linhaTit}>{it.titulo}</Text>
                    <Text style={styles.linhaSub}>
                      {it.data_evento || ''}
                      {it.hora ? ` · ${it.hora}` : ''}
                      {it.nome_materia ? ` · ${it.nome_materia}` : ''}
                    </Text>
                    {it.titulo_prova ? <Text style={styles.linhaProva}>Prova: {it.titulo_prova}</Text> : null}
                  </View>
                  {!feito ? (
                    <TouchableOpacity style={[styles.btnFazer, { borderColor: green.secondary }]} onPress={() => abrirFazer(it)}>
                      <Text style={[styles.btnFazerTxt, { color: green.primary }]}>Fazer</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollPad}>
          {listaNotas.length === 0 ? (
            <Text style={styles.empty}>Você ainda não tem notas de provas ou atividades online.</Text>
          ) : listaNotasFiltrada.length === 0 ? (
            <Text style={styles.empty}>Nenhuma nota neste filtro. Troque para «Todas», «Provas» ou «ATVs».</Text>
          ) : (
            listaNotasFiltrada.map((n) => (
              <View key={String(n.id_resultado)} style={styles.notaCard}>
                <View style={styles.notaTopo}>
                  <Text style={styles.notaTipoChip}>{ROTULO_TIPO[tipoNorm(n.tipo)] || (n.tipo ? String(n.tipo) : '—')}</Text>
                </View>
                <Text style={styles.notaTit}>{n.titulo_evento || 'Atividade'}</Text>
                <Text style={styles.notaSub}>
                  {n.nome_materia || ''}
                  {n.titulo_prova ? ` · ${n.titulo_prova}` : ''}
                </Text>
                <View style={styles.notaRow}>
                  <Text style={styles.notaVal}>{Number(n.nota).toFixed(1)}</Text>
                  <Text style={styles.notaDet}>
                    {n.qtd_acertos}/{n.qtd_questoes} acertos · {fmtData(n.dt_conclusao)}
                  </Text>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F9F9F9' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  muted: { color: '#888' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 16,
    paddingHorizontal: 8,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    elevation: 6,
  },
  hdrBtn: { padding: 10 },
  hdrTitle: { flex: 1, color: '#FFF', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  abaBar: { flexDirection: 'row', marginHorizontal: 12, marginTop: 10, borderRadius: 14, padding: 4 },
  abaCel: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
  },
  abaCelAtiva: { backgroundColor: '#FFF', elevation: 2 },
  abaTxt: { fontSize: 13, fontWeight: '600', color: '#666' },
  abaTxtAtiva: { color: '#1B5E20' },
  filtroBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  filtroLab: { fontSize: 13, fontWeight: '600', color: '#555', marginRight: 10 },
  filtroChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#C8E6C9',
    backgroundColor: '#FAFAFA',
    marginRight: 8,
    marginBottom: 4,
  },
  filtroChipTxt: { fontSize: 12, fontWeight: '700', color: '#424242' },
  filtroChipTxtAtiva: { color: '#FFF' },
  scrollPad: { padding: 16, paddingBottom: 40 },
  empty: { fontSize: 14, color: '#666', lineHeight: 21, textAlign: 'center', marginTop: 24 },
  linhaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#EEE',
  },
  linhaTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  linhaTipo: { fontSize: 11, fontWeight: 'bold', color: '#757575', textTransform: 'uppercase' },
  linhaTit: { fontSize: 16, fontWeight: 'bold', color: '#212121' },
  linhaSub: { fontSize: 12, color: '#757575', marginTop: 4 },
  linhaProva: { fontSize: 12, color: '#2E7D32', marginTop: 6, fontWeight: '600' },
  tagFeita: { backgroundColor: '#C8E6C9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  tagFeitaTxt: { fontSize: 11, fontWeight: 'bold', color: '#1B5E20' },
  tagPend: { backgroundColor: '#FFF3E0', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  tagPendTxt: { fontSize: 11, fontWeight: 'bold', color: '#E65100' },
  btnFazer: {
    marginLeft: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 2,
  },
  btnFazerTxt: { fontWeight: 'bold', fontSize: 14 },
  notaCard: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#4CAF50',
    elevation: 2,
  },
  notaTopo: { marginBottom: 6 },
  notaTipoChip: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: 'bold',
    color: '#2E7D32',
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  notaTit: { fontSize: 16, fontWeight: 'bold', color: '#212121' },
  notaSub: { fontSize: 13, color: '#666', marginTop: 4 },
  notaRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 10, justifyContent: 'space-between' },
  notaVal: { fontSize: 28, fontWeight: 'bold', color: '#2E7D32' },
  notaDet: { fontSize: 12, color: '#888', flex: 1, textAlign: 'right' },
  metaTxt: { fontSize: 14, color: '#555', marginBottom: 16, lineHeight: 20 },
  cardQ: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  qTit: { fontSize: 13, fontWeight: 'bold', color: '#2E7D32', marginBottom: 8 },
  qEnun: { fontSize: 15, color: '#212121', lineHeight: 22, marginBottom: 12 },
  altBtn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 10,
    padding: 10,
    backgroundColor: '#FAFAFA',
    marginBottom: 8,
  },
  altBtnMarc: { borderColor: '#2E7D32', borderWidth: 2, backgroundColor: '#F1F8E9' },
  altLetra: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#EEE',
    textAlign: 'center',
    lineHeight: 28,
    fontWeight: 'bold',
    color: '#424242',
    marginRight: 10,
    overflow: 'hidden',
  },
  altLetraMarc: { backgroundColor: '#2E7D32', color: '#FFF' },
  altTxt: { flex: 1, fontSize: 14, color: '#424242', lineHeight: 20 },
  altTxtMarc: { fontWeight: '600' },
  btnEnviar: {
    marginTop: 8,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
  },
  btnEnviarTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  btnGhostOut: { marginTop: 16, padding: 12 },
  btnGhostOutTxt: { color: '#2E7D32', fontWeight: '600', fontSize: 16 },
});
