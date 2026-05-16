import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  ScrollView,
  Image,
} from 'react-native';
import { getApiUrl } from '../../config/api';

/** Evita expor o e-mail completo na tela após o envio do código. */
function mascararEmail(email) {
  const e = String(email || '').trim();
  const i = e.indexOf('@');
  if (i <= 0) return e || 'seu e-mail cadastrado';
  const local = e.slice(0, i);
  const domain = e.slice(i);
  if (local.length <= 2) return `${local.slice(0, 1)}***${domain}`;
  return `${local.slice(0, 2)}***${domain}`;
}

/**
 * 1) RA + e-mail → envio do código (sem criar pendência para o admin).
 * 2) Código correto → API marca e-mail confirmado e o pedido aparece para o administrador.
 */
export default function EsqueciSenha({ onBack }) {
  const [passo, setPasso] = useState(1);
  const [ra, setRa] = useState('');
  const [email, setEmail] = useState('');
  const [emailMascarado, setEmailMascarado] = useState('');
  const [codigo, setCodigo] = useState('');
  const [codigoDevHint, setCodigoDevHint] = useState(null);
  const [loading, setLoading] = useState(false);

  const solicitar = async () => {
    if (!ra.trim() || !email.trim()) {
      return Alert.alert('Atenção', 'Preencha RA e e-mail cadastrados.');
    }

    setLoading(true);
    setCodigoDevHint(null);
    try {
      const baseUrl = await getApiUrl();
      const response = await fetch(`${baseUrl}/recuperar-senha/solicitar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ra: ra.trim(),
          email: email.trim(),
        }),
      });

      const data = await response.json();

      if (!data.success) {
        return Alert.alert('Não foi possível continuar', data.message || 'Verifique os dados e tente novamente.');
      }

      setEmailMascarado(mascararEmail(email.trim()));
      if (data.codigo_desenvolvimento) {
        setCodigoDevHint(String(data.codigo_desenvolvimento));
      }
      setPasso(2);
    } catch (error) {
      Alert.alert('Erro', 'Falha na conexão com o servidor.');
    } finally {
      setLoading(false);
    }
  };

  const confirmarCodigo = async () => {
    const c = codigo.trim();
    if (!c) {
      return Alert.alert('Atenção', 'Informe o código recebido por e-mail.');
    }

    setLoading(true);
    try {
      const baseUrl = await getApiUrl();
      const response = await fetch(`${baseUrl}/recuperar-senha/confirmar-codigo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ra: ra.trim(), codigo: c }),
      });

      const data = await response.json();

      if (data.success) {
        Alert.alert('Concluído', data.message || 'Seu pedido foi enviado ao administrador.', [
          { text: 'OK', onPress: onBack },
        ]);
      } else {
        Alert.alert('Código', data.message || 'Não foi possível confirmar.');
      }
    } catch (error) {
      Alert.alert('Erro', 'Falha na conexão com o servidor.');
    } finally {
      setLoading(false);
    }
  };

  const voltarPasso = () => {
    setPasso(1);
    setCodigo('');
    setEmailMascarado('');
    setCodigoDevHint(null);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.logoContainer}>
        <Image source={require('../../../imgs/APPlogo1.png')} style={styles.logoPequena} />
      </View>

      <Text style={styles.titulo}>Recuperar senha</Text>

      {passo === 1 ? (
        <Text style={styles.subtitulo}>
          Informe o RA e o e-mail cadastrados na sua conta. Você receberá um código para confirmar sua identidade.
        </Text>
      ) : (
        <View style={styles.blocoAvisoEmail}>
          <Text style={styles.blocoAvisoEmailTitulo}>E-mail enviado</Text>
          <Text style={styles.blocoAvisoEmailTexto}>
            Enviamos um e-mail de verificação para{' '}
            <Text style={styles.emailDestaque}>{emailMascarado}</Text>.
          </Text>
          <Text style={styles.blocoAvisoEmailSub}>
            Digite o código recebido abaixo. Após confirmar, seu pedido será encaminhado ao administrador para redefinir a senha.
          </Text>
        </View>
      )}

      <View style={styles.form}>
        {passo === 1 ? (
          <>
            <Text style={styles.label}>RA</Text>
            <TextInput
              style={styles.input}
              placeholder="Digite seu RA"
              value={ra}
              maxLength={9}
              onChangeText={setRa}
              keyboardType="numeric"
            />

            <Text style={styles.label}>E-mail cadastrado</Text>
            <TextInput
              style={styles.input}
              placeholder="E-mail cadastrado na conta"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <TouchableOpacity style={styles.btn} onPress={solicitar} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.btnTxt}>CONTINUAR</Text>}
            </TouchableOpacity>
          </>
        ) : (
          <>
            <Text style={styles.label}>Código de verificação</Text>
            <TextInput
              style={styles.input}
              placeholder="6 dígitos"
              value={codigo}
              onChangeText={setCodigo}
              keyboardType="number-pad"
              maxLength={8}
            />
            {codigoDevHint ? (
              <Text style={styles.devHint}>Código (modo desenvolvimento): {codigoDevHint}</Text>
            ) : null}

            <TouchableOpacity style={styles.btn} onPress={confirmarCodigo} disabled={loading}>
              {loading ? <ActivityIndicator color="#FFF" /> : <Text style={styles.btnTxt}>CONFIRMAR CÓDIGO</Text>}
            </TouchableOpacity>

            <TouchableOpacity onPress={voltarPasso} style={styles.btnSec}>
              <Text style={styles.btnSecTxt}>Voltar e editar dados</Text>
            </TouchableOpacity>
          </>
        )}

        <TouchableOpacity onPress={onBack} style={styles.btnVoltar}>
          <Text style={styles.txtVoltar}>Voltar ao login</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: 30, justifyContent: 'center', backgroundColor: '#F5F5F5' },
  logoContainer: { alignItems: 'center', marginBottom: 10 },
  logoPequena: { width: 80, height: 80, resizeMode: 'contain' },
  titulo: { fontSize: 26, fontWeight: 'bold', color: '#ffd000', textAlign: 'left' },
  subtitulo: { fontSize: 15, color: '#78909C', marginBottom: 24, marginTop: 5, lineHeight: 22 },
  blocoAvisoEmail: {
    backgroundColor: '#FFFDE7',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#FFE082',
  },
  blocoAvisoEmailTitulo: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#F9A825',
    marginBottom: 10,
  },
  blocoAvisoEmailTexto: {
    fontSize: 15,
    color: '#455A64',
    lineHeight: 22,
  },
  emailDestaque: { fontWeight: 'bold', color: '#37474F' },
  blocoAvisoEmailSub: {
    fontSize: 14,
    color: '#546E7A',
    marginTop: 12,
    lineHeight: 20,
  },
  form: { width: '100%' },
  label: { fontSize: 14, fontWeight: 'bold', color: '#ffd000', marginBottom: 5, marginLeft: 5 },
  input: {
    backgroundColor: '#FFF',
    padding: 15,
    borderRadius: 10,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#CFD8DC',
  },
  devHint: {
    fontSize: 13,
    color: '#546E7A',
    marginBottom: 12,
    marginLeft: 5,
  },
  btn: {
    backgroundColor: '#ffd000',
    padding: 18,
    borderRadius: 10,
    alignItems: 'center',
    elevation: 3,
    marginTop: 10,
  },
  btnTxt: { color: '#FFF', fontWeight: 'bold', fontSize: 16 },
  btnSec: { marginTop: 14, alignItems: 'center' },
  btnSecTxt: { color: '#ffd000', fontSize: 15, textDecorationLine: 'underline' },
  btnVoltar: { marginTop: 20 },
  txtVoltar: { color: '#ffd000', textAlign: 'center', fontSize: 15, textDecorationLine: 'underline' },
});
