import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';

const LETRAS_ALT = ['A', 'B', 'C', 'D', 'E'];

/**
 * Monta vetor de leituras alinhado ao gabarito oficial (por índice da questão).
 * @param {unknown[]} questoes
 * @param {number} expectedLen
 * @returns {{ leituras: string[], certezas: boolean[] }}
 */
export function leiturasFromOmrQuestoes(questoes, expectedLen) {
  if (!Number.isFinite(expectedLen) || expectedLen < 1) {
    return { leituras: [], certezas: [] };
  }
  const leituras = Array.from({ length: expectedLen }, () => '?');
  const certezas = Array.from({ length: expectedLen }, () => true);
  if (!Array.isArray(questoes)) return { leituras, certezas };
  questoes.forEach((q) => {
    const i = Number(q?.ordem) - 1;
    if (i < 0 || i >= expectedLen) return;
    const raw = String(q?.leitura ?? '?').trim().toUpperCase();
    const ch = raw.charAt(0);
    leituras[i] = 'ABCDE'.includes(ch) ? ch : '?';
    certezas[i] = q?.certeza !== false && !q?.alerta_multi_marca;
  });
  return { leituras, certezas };
}

/**
 * Bolhas A–E com marcação (uso em preview de gabarito / correção).
 */
export function MiniGabaritoCorretoPreview({ alternativas, compact, certezas, narrow }) {
  if (!alternativas?.length) return null;
  const bubble = compact ? styles.gabPrevBubbleC : narrow ? styles.gabPrevBubbleNarrow : styles.gabPrevBubble;
  const qtxt = compact ? styles.gabPrevQC : narrow ? styles.gabPrevQNarrow : styles.gabPrevQ;
  const row = compact ? styles.gabPrevRowC : narrow ? styles.gabPrevRowNarrow : styles.gabPrevRow;

  return (
    <View style={[styles.gabPrevInner, compact && styles.gabPrevInnerC]}>
      <View
        style={[
          styles.gabPrevSingleCol,
          compact && styles.gabPrevSingleColCompact,
          narrow && styles.gabPrevSingleColStretch,
        ]}
      >
        {alternativas.map((gab, idx) => {
          const ordem = idx + 1;
          const g = String(gab || '?').toUpperCase().charAt(0);
          const uncertain = Array.isArray(certezas) && certezas[idx] === false;
          const markNormal = compact ? styles.gabPrevBubbleMarkedC : styles.gabPrevBubbleMarked;
          const markUncert = compact ? styles.gabPrevBubbleMarkedCUncert : styles.gabPrevBubbleMarkedUncert;
          return (
            <View key={ordem} style={row}>
              <Text style={qtxt}>{ordem}</Text>
              {LETRAS_ALT.map((L) => (
                <View key={L} style={[bubble, g === L && (uncertain ? markUncert : markNormal)]} />
              ))}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Gabarito oficial vs leitura (ex.: marcações do cartão fotografado ou correção registada).
 */
export function GabaritoOficialVersusLeitura({
  oficial,
  leituras,
  certezas,
  tituloDireita,
  placeholderDireita,
  scrollStyle,
}) {
  const hasLeituras = Array.isArray(leituras) && leituras.length > 0;
  const scrollSx = scrollStyle || styles.gabPrevHalfScroll;
  return (
    <View style={styles.gabPrevDualRow}>
      <View style={styles.gabPrevDualCol}>
        <Text style={styles.gabPrevHalfTit}>Oficial (cadastro)</Text>
        <ScrollView nestedScrollEnabled showsVerticalScrollIndicator style={scrollSx}>
          <MiniGabaritoCorretoPreview alternativas={oficial} narrow />
        </ScrollView>
      </View>
      <View style={styles.gabPrevDualCol}>
        <Text style={[styles.gabPrevHalfTit, styles.gabPrevHalfTitRead]}>
          {tituloDireita || 'Leitura na foto (app)'}
        </Text>
        {hasLeituras ? (
          <ScrollView nestedScrollEnabled showsVerticalScrollIndicator style={scrollSx}>
            <MiniGabaritoCorretoPreview alternativas={leituras} certezas={certezas} narrow />
          </ScrollView>
        ) : (
          <Text style={styles.gabPrevPlaceholder}>{placeholderDireita || '—'}</Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gabPrevDualRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  gabPrevDualCol: { flex: 1, minWidth: 0 },
  gabPrevHalfTit: {
    fontSize: 11,
    fontWeight: '800',
    color: '#3949AB',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  gabPrevHalfTitRead: { color: '#E65100' },
  gabPrevHalfScroll: { maxHeight: 320 },
  gabPrevPlaceholder: { fontSize: 12, color: '#888', lineHeight: 18, fontStyle: 'italic', paddingVertical: 8 },
  gabPrevInner: { paddingBottom: 4 },
  gabPrevInnerC: { paddingVertical: 2 },
  gabPrevSingleCol: {
    flexDirection: 'column',
    alignItems: 'stretch',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 292,
    gap: 0,
  },
  gabPrevSingleColCompact: { maxWidth: 220 },
  gabPrevSingleColStretch: {
    alignSelf: 'stretch',
    width: '100%',
    maxWidth: '100%',
  },
  gabPrevRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
  },
  gabPrevRowC: { marginBottom: 2, minHeight: 18 },
  gabPrevQ: { width: 26, fontSize: 12, fontWeight: '800', color: '#1A237E' },
  gabPrevQC: { width: 18, fontSize: 10, fontWeight: '800', color: '#ECEFF1' },
  gabPrevQNarrow: { width: 20, fontSize: 11, fontWeight: '800', color: '#1A237E' },
  gabPrevRowNarrow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  gabPrevBubbleNarrow: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#1e293b',
    marginHorizontal: 1,
    backgroundColor: '#fff',
  },
  gabPrevBubble: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#1e293b',
    marginHorizontal: 2,
    backgroundColor: '#fff',
  },
  gabPrevBubbleMarked: {
    backgroundColor: '#1e293b',
    borderColor: '#0f172a',
  },
  gabPrevBubbleMarkedUncert: {
    backgroundColor: '#EF6C00',
    borderColor: '#E65100',
  },
  gabPrevBubbleC: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#90A4AE',
    marginHorizontal: 1,
    backgroundColor: '#fff',
  },
  gabPrevBubbleMarkedC: {
    backgroundColor: '#1e293b',
    borderColor: '#ECEFF1',
  },
  gabPrevBubbleMarkedCUncert: {
    backgroundColor: '#EF6C00',
    borderColor: '#FFF3E0',
  },
});
