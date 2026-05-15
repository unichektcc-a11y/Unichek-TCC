import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Image,
  Linking,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { File, Paths } from 'expo-file-system';

const MAX_TEXT_PREVIEW = 120_000;
const MAX_PDF_BASE64_CHARS = 1_800_000;

/** Decodifica base64 → string UTF-8 sem `escape` (não existe no Hermes). */
function utf8FromBase64(b64) {
  if (!b64 || typeof globalThis.atob !== 'function') return '';
  try {
    const bin = globalThis.atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) bytes[i] = bin.charCodeAt(i) & 0xff;
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
    return bin;
  } catch {
    return '';
  }
}

/** @param {string} mime @param {string} [nomeArquivo] */
export function previewKindFromMime(mime, nomeArquivo = '') {
  const ext = (nomeArquivo || '').split('.').pop()?.toLowerCase() || '';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) return 'image';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'txt') return 'text';
  if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].includes(ext)) return 'office';

  const m = String(mime || '').toLowerCase().split(';')[0].trim();
  if (m.startsWith('image/')) return 'image';
  if (m === 'application/pdf' || m.includes('pdf')) return 'pdf';
  if (m === 'text/plain' || (m.startsWith('text/') && !m.includes('html'))) return 'text';
  if (
    m.includes('wordprocessing') ||
    m.includes('msword') ||
    m.includes('spreadsheet') ||
    m.includes('excel') ||
    m.includes('presentation') ||
    m.includes('powerpoint')
  ) {
    return 'office';
  }
  return 'none';
}

/**
 * Pré-visualização de material (URL GET que devolve o binário).
 * Imagens e PDF (WebView); texto; Office só mensagem + baixar.
 */
export default function MaterialPreviewModal({
  visible,
  onClose,
  fileUrl,
  mimeType,
  fileName = '',
  titulo = 'Prévia',
  accent = '#1A237E',
  secondary = '#3949AB',
}) {
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const bodyH = Math.max(220, Math.floor(winH * 0.62));

  const [loadingText, setLoadingText] = useState(false);
  const [textBody, setTextBody] = useState('');
  const [textErr, setTextErr] = useState(null);
  const [mediaErr, setMediaErr] = useState(null);
  const [pdfErr, setPdfErr] = useState(false);
  const [localMediaUri, setLocalMediaUri] = useState(null);
  const [preparingMedia, setPreparingMedia] = useState(false);

  const kind = previewKindFromMime(mimeType, fileName);

  const reset = useCallback(() => {
    setLoadingText(false);
    setTextBody('');
    setTextErr(null);
    setMediaErr(null);
    setPdfErr(false);
    setLocalMediaUri(null);
    setPreparingMedia(false);
  }, []);

  useEffect(() => {
    if (!visible || !fileUrl) {
      reset();
      return;
    }
    reset();
    if (kind !== 'text') return undefined;

    let cancelled = false;
    setLoadingText(true);
    (async () => {
      try {
        const res = await fetch(fileUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const t = await res.text();
        if (cancelled) return;
        setTextBody(t.length > MAX_TEXT_PREVIEW ? `${t.slice(0, MAX_TEXT_PREVIEW)}\n\n… (texto truncado)` : t);
      } catch (e) {
        if (!cancelled) setTextErr(e?.message || 'Não foi possível carregar o texto.');
      } finally {
        if (!cancelled) setLoadingText(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, fileUrl, kind, reset]);

  /** PDF/imagem: baixa para cache e abre em file:// — WebView costuma falhar com http direto no Android. */
  useEffect(() => {
    if (!visible || !fileUrl) return undefined;
    if (kind !== 'pdf' && kind !== 'image') return undefined;

    let cancelled = false;
    setPreparingMedia(true);
    setLocalMediaUri(null);
    setPdfErr(false);
    setMediaErr(null);

    const extGuess =
      kind === 'pdf'
        ? 'pdf'
        : (() => {
            const e = (fileName || '').split('.').pop()?.toLowerCase();
            if (e && ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(e)) return e === 'jpg' ? 'jpeg' : e;
            const m = String(mimeType || '').toLowerCase();
            if (m.includes('png')) return 'png';
            if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
            return 'img';
          })();

    (async () => {
      try {
        const safeName = `unichek-prev-${Date.now()}.${extGuess}`.replace(/[^a-z0-9._-]/gi, '_');
        const dest = new File(Paths.cache, safeName);
        const out = await File.downloadFileAsync(fileUrl, dest);
        if (cancelled) return;
        setLocalMediaUri(out.uri);
      } catch (e) {
        if (!cancelled) {
          if (kind === 'pdf') setPdfErr(true);
          else setMediaErr(e?.message || 'Não foi possível baixar para prévia.');
        }
      } finally {
        if (!cancelled) setPreparingMedia(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visible, fileUrl, kind, fileName, mimeType]);

  const abrirDownload = () => {
    if (fileUrl) Linking.openURL(fileUrl).catch(() => {});
  };

  const renderBody = () => {
    if (kind === 'image') {
      if (preparingMedia || !localMediaUri) {
        return (
          <View style={[styles.mediaWrap, { height: bodyH, justifyContent: 'center' }]}>
            <ActivityIndicator color={accent} size="large" />
            <Text style={[styles.hintSmall, { marginTop: 12 }]}>Carregando prévia…</Text>
          </View>
        );
      }
      return (
        <View style={[styles.mediaWrap, { height: bodyH }]}>
          {mediaErr ? (
            <Text style={styles.hint}>{mediaErr}</Text>
          ) : (
            <Image
              source={{ uri: localMediaUri }}
              style={styles.imageFull}
              resizeMode="contain"
              onError={() => setMediaErr('Não foi possível exibir a imagem.')}
            />
          )}
        </View>
      );
    }
    if (kind === 'pdf') {
      if (preparingMedia || !localMediaUri) {
        return (
          <View style={[styles.mediaWrap, { height: bodyH, justifyContent: 'center' }]}>
            <ActivityIndicator color={accent} size="large" />
            <Text style={[styles.hintSmall, { marginTop: 12 }]}>Preparando PDF…</Text>
          </View>
        );
      }
      return (
        <View style={[styles.mediaWrap, { height: bodyH }]}>
          {pdfErr ? (
            <View style={styles.fallbackCol}>
              <MaterialCommunityIcons name="file-pdf-box" size={48} color={secondary} />
              <Text style={styles.hint}>Prévia do PDF indisponível neste aparelho.</Text>
              <Text style={styles.hintSmall}>Use «Baixar» para abrir em outro app.</Text>
            </View>
          ) : (
            <WebView
              source={{ uri: localMediaUri }}
              style={{ width: '100%', height: bodyH, backgroundColor: '#EEE' }}
              onError={() => setPdfErr(true)}
              onHttpError={() => setPdfErr(true)}
              originWhitelist={['*']}
              {...Platform.select({
                android: {
                  allowFileAccess: true,
                  mixedContentMode: 'always',
                  domStorageEnabled: true,
                },
                default: {
                  domStorageEnabled: true,
                },
              })}
              startInLoadingState
              renderLoading={() => (
                <View style={styles.webLoading}>
                  <ActivityIndicator color={accent} size="large" />
                </View>
              )}
            />
          )}
        </View>
      );
    }
    if (kind === 'text') {
      if (loadingText) {
        return (
          <View style={[styles.mediaWrap, { height: bodyH, justifyContent: 'center' }]}>
            <ActivityIndicator color={accent} size="large" />
          </View>
        );
      }
      if (textErr) {
        return (
          <View style={[styles.mediaWrap, { height: bodyH, justifyContent: 'center', padding: 16 }]}>
            <Text style={styles.hint}>{textErr}</Text>
          </View>
        );
      }
      return (
        <ScrollView style={[styles.textScroll, { maxHeight: bodyH }]} nestedScrollEnabled>
          <Text style={styles.monoText} selectable>
            {textBody || '(vazio)'}
          </Text>
        </ScrollView>
      );
    }
    if (kind === 'office') {
      return (
        <View style={[styles.mediaWrap, { height: bodyH, justifyContent: 'center', padding: 20 }]}>
          <MaterialCommunityIcons name="file-word-outline" size={56} color={secondary} />
          <Text style={styles.officeTit}>Word / Excel / PowerPoint</Text>
          <Text style={styles.hint}>
            A pré-visualização embutida não está disponível para este tipo de arquivo. Baixe e abra no
            aplicativo instalado (Office, Google Docs, etc.).
          </Text>
        </View>
      );
    }
    return (
      <View style={[styles.mediaWrap, { height: bodyH, justifyContent: 'center', padding: 20 }]}>
        <MaterialCommunityIcons name="file-question-outline" size={52} color="#999" />
        <Text style={styles.hint}>Pré-visualização não disponível para este formato.</Text>
        <Text style={styles.hintSmall}>{fileName || mimeType || 'Arquivo'}</Text>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={[styles.toolbar, { borderBottomColor: `${accent}22` }]}>
          <TouchableOpacity onPress={onClose} style={styles.toolBtn} accessibilityLabel="Fechar prévia">
            <MaterialCommunityIcons name="close" size={26} color={accent} />
          </TouchableOpacity>
          <Text style={[styles.toolbarTit, { color: accent }]} numberOfLines={1}>
            {titulo}
          </Text>
          <TouchableOpacity onPress={abrirDownload} style={styles.toolBtn} accessibilityLabel="Baixar arquivo">
            <MaterialCommunityIcons name="download" size={24} color={secondary} />
          </TouchableOpacity>
        </View>
        {fileName ? (
          <Text style={styles.subNome} numberOfLines={1}>
            {fileName}
          </Text>
        ) : null}
        <View style={styles.bodyFlex}>{renderBody()}</View>
        <TouchableOpacity style={[styles.btnBaixar, { backgroundColor: accent }]} onPress={abrirDownload}>
          <MaterialCommunityIcons name="file-download-outline" size={20} color="#FFF" style={{ marginRight: 8 }} />
          <Text style={styles.btnBaixarTxt}>Baixar / abrir fora do app</Text>
        </TouchableOpacity>
        <View style={{ height: Math.max(insets.bottom, 12) }} />
      </View>
    </Modal>
  );
}

/** Prévia local antes do upload (base64 + mime). */
export function MaterialLocalPreview({ base64, mime, nome, maxPdfChars = MAX_PDF_BASE64_CHARS, theme }) {
  const primary = theme?.primary || '#1A237E';
  const m = String(mime || '').toLowerCase();
  const kind = previewKindFromMime(mime, nome);

  if (kind === 'image' && base64) {
    const uri = `data:${m.split(';')[0] || 'image/jpeg'};base64,${base64}`;
    return (
      <View style={styles.localBox}>
        <Text style={[styles.localTit, { color: primary }]}>Prévia</Text>
        <Image source={{ uri }} style={styles.localImage} resizeMode="contain" />
      </View>
    );
  }
  if (kind === 'pdf' && base64) {
    if (base64.length > maxPdfChars) {
      return (
        <View style={styles.localBox}>
          <Text style={[styles.localTit, { color: primary }]}>Prévia</Text>
          <Text style={styles.hint}>PDF grande demais para prévia aqui; após publicar use o ícone de olho na lista.</Text>
        </View>
      );
    }
    const uri = `data:application/pdf;base64,${base64}`;
    return (
      <View style={styles.localBox}>
        <Text style={[styles.localTit, { color: primary }]}>Prévia</Text>
        <WebView source={{ uri }} style={styles.localWeb} scrollEnabled />
      </View>
    );
  }
  if (kind === 'text' && base64) {
    const decoded = utf8FromBase64(base64);
    const snippet = decoded.slice(0, 6000);
    return (
      <View style={styles.localBox}>
        <Text style={[styles.localTit, { color: primary }]}>Prévia (trecho)</Text>
        <ScrollView style={styles.localTextScroll} nestedScrollEnabled>
          <Text style={styles.monoText} selectable>
            {snippet || '(não foi possível decodificar o texto neste aparelho)'}
            {decoded.length > 6000 ? '\n\n…' : ''}
          </Text>
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={styles.localBox}>
      <Text style={[styles.localTit, { color: primary }]}>Prévia</Text>
      <Text style={styles.hintSmall}>
        {nome} — prévia embutida só para imagem, PDF e texto. Para Office, confira o arquivo e publique; depois use
        «olho» na lista.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FAFAFA' },
  bodyFlex: { flex: 1, minHeight: 120 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toolBtn: { padding: 10 },
  toolbarTit: { flex: 1, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  subNome: { fontSize: 12, color: '#666', paddingHorizontal: 16, paddingTop: 6, paddingBottom: 4 },
  mediaWrap: { marginHorizontal: 12, marginTop: 8, backgroundColor: '#FFF', borderRadius: 12, overflow: 'hidden' },
  imageFull: { width: '100%', height: '100%' },
  webview: { flex: 1, backgroundColor: '#EEE' },
  webLoading: { ...StyleSheet.absoluteFillObject, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F5F5' },
  textScroll: { marginHorizontal: 12, marginTop: 8, backgroundColor: '#FFF', borderRadius: 12, padding: 12 },
  monoText: {
    ...Platform.select({
      ios: { fontFamily: 'Menlo' },
      android: { fontFamily: 'monospace' },
      default: { fontFamily: 'monospace' },
    }),
    fontSize: 13,
    color: '#222',
    lineHeight: 20,
  },
  hint: { fontSize: 14, color: '#555', textAlign: 'center', lineHeight: 21 },
  hintSmall: { fontSize: 12, color: '#888', textAlign: 'center', marginTop: 8 },
  officeTit: { fontSize: 17, fontWeight: '700', color: '#333', textAlign: 'center', marginTop: 12 },
  fallbackCol: { alignItems: 'center', justifyContent: 'center', padding: 16, flex: 1 },
  btnBaixar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 16,
    marginTop: 14,
    paddingVertical: 14,
    borderRadius: 12,
  },
  btnBaixarTxt: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  localBox: {
    marginTop: 10,
    padding: 12,
    backgroundColor: '#FFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E8EAF6',
  },
  localTit: { fontSize: 12, fontWeight: '800', marginBottom: 8, textTransform: 'uppercase' },
  localImage: { width: '100%', height: 200, backgroundColor: '#F5F5F5', borderRadius: 8 },
  localWeb: { width: '100%', height: 240, backgroundColor: '#EEE', borderRadius: 8 },
  localTextScroll: { maxHeight: 160, backgroundColor: '#F9F9F9', borderRadius: 8, padding: 8 },
});
