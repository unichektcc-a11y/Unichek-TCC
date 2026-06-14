import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { G, Path, Circle } from 'react-native-svg';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export function maxValor(items) {
  if (!items?.length) return 1;
  const m = Math.max(...items.map((i) => Number(i.valor) || 0));
  return m > 0 ? m : 1;
}

const TIPO_META = {
  pizza: { label: 'Pizza', icon: 'chart-pie', cor: '#6A1B9A' },
  torre: { label: 'Torre', icon: 'chart-bar', cor: '#C62828' },
  linha: { label: 'Linha', icon: 'chart-line', cor: '#3949AB' },
  area: { label: 'Área', icon: 'chart-areaspline', cor: '#00897B' },
  barra: { label: 'Barras', icon: 'chart-bar-stacked', cor: '#1A4371' },
  rosca: { label: 'Rosca', icon: 'chart-donut', cor: '#F57C00' },
};

export function PainelGrafico({ titulo, subtitulo, children, icone, tipo = 'barra', accent = '#C62828' }) {
  const meta = TIPO_META[tipo] || TIPO_META.barra;
  return (
    <View style={[styles.painel, { borderLeftColor: accent }]}>
      <View style={styles.painelHead}>
        <View style={[styles.painelIconWrap, { backgroundColor: `${accent}18` }]}>
          {icone ? (
            <MaterialCommunityIcons name={icone} size={22} color={accent} />
          ) : (
            <MaterialCommunityIcons name={meta.icon} size={22} color={accent} />
          )}
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.painelTitRow}>
            <Text style={styles.painelTit}>{titulo}</Text>
            <View style={[styles.tipoBadge, { backgroundColor: `${meta.cor}14` }]}>
              <MaterialCommunityIcons name={meta.icon} size={11} color={meta.cor} />
              <Text style={[styles.tipoBadgeTxt, { color: meta.cor }]}>{meta.label}</Text>
            </View>
          </View>
          {subtitulo ? <Text style={styles.painelSub}>{subtitulo}</Text> : null}
        </View>
      </View>
      {children ? <View style={styles.painelChart}>{children}</View> : null}
    </View>
  );
}

function polar(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function fatiaPath(cx, cy, r, startAngle, sweepAngle) {
  if (sweepAngle <= 0) return '';
  if (sweepAngle >= 359.99) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.001} ${cy - r} Z`;
  }
  const endAngle = startAngle + sweepAngle;
  const start = polar(cx, cy, r, startAngle);
  const end = polar(cx, cy, r, endAngle);
  const largeArc = sweepAngle > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y} Z`;
}

/** Gráfico de pizza / rosca com legenda lateral */
export function GraficoPizza({ dados, tamanho = 156, rosca = true }) {
  if (!dados?.length) {
    return <Text style={styles.vazio}>Sem dados para exibir.</Text>;
  }
  const total = dados.reduce((a, d) => a + (Number(d.valor) || 0), 0);
  if (total <= 0) {
    return <Text style={styles.vazio}>Sem dados para exibir.</Text>;
  }

  let angulo = 0;
  const fatias = dados.map((item) => {
    const v = Number(item.valor) || 0;
    const sweep = (v / total) * 360;
    const fatia = { ...item, startAngle: angulo, sweepAngle: sweep, pct: Math.round((v / total) * 100) };
    angulo += sweep;
    return fatia;
  });

  const cx = tamanho / 2;
  const cy = tamanho / 2;
  const r = tamanho / 2;
  const furo = rosca ? r * 0.52 : 0;

  return (
    <View style={styles.pizzaWrap}>
      <View style={[styles.pizzaCircle, { width: tamanho, height: tamanho }]}>
        <Svg width={tamanho} height={tamanho}>
          <G>
            {fatias.map((f, i) => (
              <Path
                key={`${f.label}-${i}`}
                d={fatiaPath(cx, cy, r, f.startAngle, f.sweepAngle)}
                fill={f.cor || '#78909C'}
              />
            ))}
            {rosca ? <Circle cx={cx} cy={cy} r={furo} fill="#FFF" /> : null}
          </G>
        </Svg>
        {rosca ? (
          <View
            style={[
              styles.pizzaFuro,
              {
                width: furo * 2,
                height: furo * 2,
                borderRadius: furo,
                top: cy - furo,
                left: cx - furo,
              },
            ]}
            pointerEvents="none"
          >
            <Text style={styles.pizzaFuroVal}>{total}</Text>
            <Text style={styles.pizzaFuroLab}>total</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.pizzaLegenda}>
        {fatias.map((f, i) => (
          <View key={`leg-${i}`} style={styles.pizzaLegItem}>
            <View style={[styles.pizzaLegDot, { backgroundColor: f.cor || '#78909C' }]} />
            <View style={{ flex: 1 }}>
              <Text style={styles.pizzaLegTit} numberOfLines={1}>{f.label}</Text>
              <Text style={styles.pizzaLegSub}>
                {f.valor} · {f.pct}%
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Torres / barras verticais com grade de fundo */
export function GraficoTorre({ dados, cor = '#C62828', altura = 140, suffix = '' }) {
  if (!dados?.length) {
    return <Text style={styles.vazio}>Sem dados para exibir.</Text>;
  }
  const max = maxValor(dados);
  const linhasGrade = [0.25, 0.5, 0.75, 1];
  const barAreaH = altura;

  return (
    <View style={styles.torreWrap}>
      <View style={[styles.torreChart, { height: barAreaH }]}>
        {linhasGrade.map((g) => (
          <View
            key={g}
            style={[styles.torreGrid, { bottom: `${g * 100}%`, borderStyle: g === 0 ? 'solid' : 'dashed' }]}
          />
        ))}
        <View style={styles.torreBarsRow}>
          {dados.map((item, i) => {
            const v = Number(item.valor) || 0;
            const hPct = Math.max(6, (v / max) * 92);
            const barCor = item.cor || cor;
            return (
              <View key={`${item.label}-${i}`} style={styles.torreCol}>
                <Text style={styles.torreVal} numberOfLines={1}>
                  {v}
                  {suffix}
                </Text>
                <View style={styles.torreBarTrack}>
                  <View style={[styles.torreBarOuter, { height: `${hPct}%` }]}>
                    <View style={[styles.torreBar, { backgroundColor: barCor }]} />
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      </View>
      <View style={styles.torreLabelsRow}>
        {dados.map((item, i) => (
          <Text key={`lab-${i}`} style={styles.torreLab} numberOfLines={2}>
            {item.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Linha com pontos e área sombreada */
export function GraficoLinha({ dados, cor = '#3949AB', altura = 130 }) {
  if (!dados?.length) {
    return <Text style={styles.vazio}>Sem dados para exibir.</Text>;
  }
  const max = maxValor(dados);
  const chartH = altura - 28;

  const pontos = dados.map((item, i) => {
    const v = Number(item.valor) || 0;
    const yPct = max > 0 ? 1 - v / max : 1;
    const xPct = dados.length > 1 ? i / (dados.length - 1) : 0.5;
    return { ...item, v, yPct, xPct };
  });

  return (
    <View style={{ minHeight: altura + 40 }}>
      <View style={[styles.linhaChart, { height: altura }]}>
        {pontos.map((p, i) => (
          <View
            key={`area-${i}`}
            style={[
              styles.linhaAreaCol,
              {
                left: `${(i / Math.max(dados.length - 1, 1)) * 100}%`,
                width: `${100 / Math.max(dados.length, 1)}%`,
                height: (1 - p.yPct) * chartH + 14,
                backgroundColor: `${cor}14`,
              },
            ]}
          />
        ))}
        {[0.25, 0.5, 0.75].map((g) => (
          <View key={g} style={[styles.linhaGrid, { top: `${g * 100}%` }]} />
        ))}
        {pontos.map((p, i) => {
          if (i === 0) return null;
          const prev = pontos[i - 1];
          const x1 = `${prev.xPct * 100}%`;
          const y1 = prev.yPct * chartH + 14;
          const x2 = `${p.xPct * 100}%`;
          const y2 = p.yPct * chartH + 14;
          const dx = p.xPct - prev.xPct;
          const dy = y2 - y1;
          const widthPct = Math.abs(dx) * 100;
          const angle = (Math.atan2(dy, dx * 300) * 180) / Math.PI;
          return (
            <View
              key={`ln-${i}`}
              style={[
                styles.linhaSeg,
                {
                  left: x1,
                  top: y1,
                  width: `${Math.max(widthPct, 2)}%`,
                  backgroundColor: cor,
                  transform: [{ rotate: `${angle}deg` }],
                },
              ]}
            />
          );
        })}
        {pontos.map((p, i) => (
          <View
            key={`pt-${i}`}
            style={[
              styles.linhaPonto,
              {
                left: `${p.xPct * 100}%`,
                top: p.yPct * chartH + 8,
                backgroundColor: cor,
                marginLeft: -7,
              },
            ]}
          >
            <View style={styles.linhaPontoInner} />
          </View>
        ))}
      </View>
      <View style={styles.linhaLabels}>
        {pontos.map((p, i) => (
          <Text key={`lb-${i}`} style={styles.linhaLab} numberOfLines={1}>
            {p.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function GraficoBarrasHorizontais({ dados, cor = '#1A4371', suffix = '', showPct = false }) {
  if (!dados?.length) {
    return <Text style={styles.vazio}>Sem dados para exibir.</Text>;
  }
  const max = maxValor(dados);
  return (
    <View style={styles.hWrap}>
      {dados.map((item, i) => {
        const v = Number(item.valor) || 0;
        const pct = Math.max(4, Math.round((v / max) * 100));
        const barCor = item.cor || cor;
        return (
          <View key={`${item.label}-${i}`} style={styles.hRow}>
            <Text style={styles.hLab} numberOfLines={2}>
              {item.label}
            </Text>
            <View style={styles.hTrack}>
              <View style={[styles.hFill, { width: `${pct}%`, backgroundColor: barCor }]}>
                <View style={[styles.hFillShine, { backgroundColor: `${barCor}55` }]} />
              </View>
            </View>
            <Text style={styles.hVal}>
              {v}
              {suffix}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** Barras empilhadas horizontais (100%) — ideal para percentuais */
export function GraficoEmpilhado({ dados, suffix = '%' }) {
  if (!dados?.length) {
    return <Text style={styles.vazio}>Sem dados para exibir.</Text>;
  }
  return (
    <View style={styles.hWrap}>
      {dados.map((item, i) => {
        const v = Number(item.valor) || 0;
        const barCor = item.cor || '#78909C';
        return (
          <View key={`${item.label}-${i}`} style={styles.hRow}>
            <Text style={styles.hLab} numberOfLines={2}>
              {item.label}
            </Text>
            <View style={styles.hTrack}>
              <View style={[styles.hFill, { width: `${Math.min(100, Math.max(2, v))}%`, backgroundColor: barCor }]} />
            </View>
            <Text style={styles.hVal}>
              {v}
              {suffix}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function KpiMini({ label, valor, cor = '#C62828', suffix = '', icon = 'chart-box-outline' }) {
  return (
    <View style={[styles.kpiMini, { borderColor: `${cor}33` }]}>
      <View style={[styles.kpiIconWrap, { backgroundColor: `${cor}14` }]}>
        <MaterialCommunityIcons name={icon} size={18} color={cor} />
      </View>
      <Text style={[styles.kpiMiniVal, { color: cor }]}>
        {valor ?? '—'}
        {suffix}
      </Text>
      <Text style={styles.kpiMiniLab}>{label}</Text>
    </View>
  );
}

export function SecaoGraficos({ titulo, subtitulo }) {
  return (
    <View style={styles.secaoHead}>
      <Text style={styles.secaoTit}>{titulo}</Text>
      {subtitulo ? <Text style={styles.secaoSub}>{subtitulo}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  painel: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#ECEFF1',
    borderLeftWidth: 4,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    overflow: 'hidden',
  },
  painelHead: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 0 },
  painelIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  painelTitRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  painelTit: { fontSize: 15, fontWeight: '700', color: '#263238', flexShrink: 1 },
  painelSub: { fontSize: 12, color: '#90A4AE', marginTop: 4, lineHeight: 17 },
  painelChart: { marginTop: 16, paddingTop: 4, overflow: 'hidden' },
  tipoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 4,
  },
  tipoBadgeTxt: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  vazio: { fontSize: 13, color: '#B0BEC5', fontStyle: 'italic', paddingVertical: 16, textAlign: 'center' },

  pizzaWrap: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  pizzaCircle: { position: 'relative', flexShrink: 0 },
  pizzaFuro: {
    position: 'absolute',
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pizzaFuroVal: { fontSize: 18, fontWeight: '900', color: '#37474F' },
  pizzaFuroLab: { fontSize: 9, color: '#90A4AE', fontWeight: '600' },
  pizzaLegenda: { flex: 1, marginLeft: 14, gap: 10, paddingVertical: 4 },
  pizzaLegItem: { flexDirection: 'row', alignItems: 'center' },
  pizzaLegDot: { width: 12, height: 12, borderRadius: 6, marginRight: 8 },
  pizzaLegTit: { fontSize: 13, fontWeight: '700', color: '#455A64' },
  pizzaLegSub: { fontSize: 11, color: '#90A4AE', marginTop: 1 },

  torreWrap: { marginTop: 0 },
  torreChart: {
    position: 'relative',
    overflow: 'hidden',
  },
  torreBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: '100%',
    paddingHorizontal: 2,
  },
  torreGrid: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderColor: '#ECEFF1',
  },
  torreCol: { flex: 1, alignItems: 'center', marginHorizontal: 2, height: '100%' },
  torreVal: {
    fontSize: 10,
    fontWeight: '700',
    color: '#546E7A',
    height: 16,
    lineHeight: 16,
    textAlign: 'center',
    marginBottom: 2,
  },
  torreBarTrack: {
    flex: 1,
    width: '72%',
    justifyContent: 'flex-end',
    minHeight: 0,
  },
  torreBarOuter: { width: '100%', minHeight: 4, justifyContent: 'flex-end' },
  torreBar: { flex: 1, borderTopLeftRadius: 6, borderTopRightRadius: 6, minHeight: 4 },
  torreLabelsRow: {
    flexDirection: 'row',
    marginTop: 10,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: '#F5F5F5',
  },
  torreLab: {
    flex: 1,
    fontSize: 9,
    color: '#78909C',
    textAlign: 'center',
    minHeight: 28,
    fontWeight: '600',
    paddingHorizontal: 2,
    lineHeight: 13,
  },

  linhaChart: { position: 'relative', marginHorizontal: 4 },
  linhaGrid: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderColor: '#ECEFF1', borderStyle: 'dashed' },
  linhaAreaCol: { position: 'absolute', bottom: 0, opacity: 0.9 },
  linhaSeg: { position: 'absolute', height: 3, borderRadius: 2, transformOrigin: 'left center' },
  linhaPonto: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#FFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  linhaPontoInner: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#FFF' },
  linhaLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, paddingHorizontal: 2, paddingTop: 4 },
  linhaLab: { fontSize: 10, color: '#78909C', flex: 1, textAlign: 'center', fontWeight: '600', lineHeight: 14 },

  hWrap: { gap: 14, paddingVertical: 4 },
  hRow: { flexDirection: 'row', alignItems: 'center', minHeight: 28 },
  hLab: { width: 92, fontSize: 12, color: '#546E7A', fontWeight: '600', lineHeight: 16 },
  hTrack: {
    flex: 1,
    height: 12,
    backgroundColor: '#ECEFF1',
    borderRadius: 6,
    overflow: 'hidden',
    marginHorizontal: 8,
  },
  hFill: { height: '100%', borderRadius: 6, overflow: 'hidden' },
  hFillShine: { position: 'absolute', top: 0, left: 0, right: 0, height: '45%' },
  hVal: { width: 48, fontSize: 12, fontWeight: '800', color: '#37474F', textAlign: 'right' },

  kpiMini: {
    flex: 1,
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  kpiIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  kpiMiniVal: { fontSize: 20, fontWeight: '900' },
  kpiMiniLab: { fontSize: 10, color: '#888', marginTop: 4, textAlign: 'center', fontWeight: '600', lineHeight: 13 },

  secaoHead: { marginTop: 12, marginBottom: 14, paddingTop: 4 },
  secaoTit: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: '#6D4C41',
    textTransform: 'uppercase',
  },
  secaoSub: { fontSize: 12, color: '#90A4AE', marginTop: 4 },
});
