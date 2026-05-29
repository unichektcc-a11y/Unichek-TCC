import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { carregarLoginSalvo, salvarLoginSalvo, limparLoginSalvo } from '../utils/savedLogin';

export function useLoginSalvo(tipo) {
  const [ra, setRa] = useState('');
  const [senha, setSenha] = useState('');
  const [salvarLogin, setSalvarLogin] = useState(false);
  const [raSalvo, setRaSalvo] = useState(false);

  useEffect(() => {
    let ativo = true;
    carregarLoginSalvo(tipo).then((saved) => {
      if (!ativo) return;
      if (saved?.ra) {
        setRa(saved.ra);
        setSalvarLogin(true);
        setRaSalvo(true);
      }
    });
    return () => {
      ativo = false;
    };
  }, [tipo]);

  const persistirAposLogin = async () => {
    const t = String(ra || '').trim();
    if (salvarLogin && t) {
      await salvarLoginSalvo(tipo, t);
      setRaSalvo(true);
    } else {
      await limparLoginSalvo(tipo);
      setRaSalvo(false);
    }
  };

  const trocarRa = () => {
    setRa('');
    setRaSalvo(false);
    setSalvarLogin(false);
  };

  return {
    ra,
    setRa,
    senha,
    setSenha,
    salvarLogin,
    setSalvarLogin,
    raSalvo,
    persistirAposLogin,
    trocarRa,
  };
}

export function LoginCamposAcesso({
  accentColor,
  ra,
  setRa,
  senha,
  setSenha,
  salvarLogin,
  setSalvarLogin,
  raSalvo,
  onTrocarRa,
  raPlaceholder = 'Seu RA',
  senhaPlaceholder = 'Sua Senha',
}) {
  return (
    <>
      {raSalvo && ra ? (
        <View style={[styles.raSalvoBox, { borderColor: accentColor }]}>
          <View style={styles.raSalvoLinha}>
            <MaterialCommunityIcons name="account-circle" size={24} color={accentColor} />
            <View style={styles.raSalvoTexto}>
              <Text style={styles.raSalvoLbl}>RA salvo</Text>
              <Text style={[styles.raSalvoVal, { color: accentColor }]}>{ra}</Text>
            </View>
          </View>
          <TouchableOpacity onPress={onTrocarRa} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={[styles.trocarRaTxt, { color: accentColor }]}>Trocar RA</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TextInput
          style={styles.input}
          placeholder={raPlaceholder}
          placeholderTextColor="#999"
          value={ra}
          onChangeText={setRa}
          maxLength={9}
          keyboardType="numeric"
          autoCapitalize="none"
        />
      )}

      <TextInput
        style={styles.input}
        placeholder={senhaPlaceholder}
        placeholderTextColor="#999"
        value={senha}
        onChangeText={setSenha}
        secureTextEntry
        autoFocus={raSalvo && !!ra}
      />

      <TouchableOpacity
        style={styles.salvarRow}
        onPress={() => setSalvarLogin((v) => !v)}
        activeOpacity={0.85}
      >
        <MaterialCommunityIcons
          name={salvarLogin ? 'checkbox-marked' : 'checkbox-blank-outline'}
          size={24}
          color={accentColor}
        />
        <Text style={styles.salvarTxt}>Salvar login (lembrar RA neste aparelho)</Text>
      </TouchableOpacity>
    </>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: '#FFF',
    padding: 18,
    borderRadius: 10,
    marginBottom: 15,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#DDD',
    fontSize: 16,
    color: '#212121',
  },
  raSalvoBox: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderRadius: 10,
    padding: 16,
    marginBottom: 15,
    elevation: 2,
  },
  raSalvoLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  raSalvoTexto: {
    flex: 1,
    marginLeft: 10,
  },
  raSalvoLbl: {
    fontSize: 12,
    color: '#757575',
    marginBottom: 2,
  },
  raSalvoVal: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  trocarRaTxt: {
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
    alignSelf: 'flex-start',
  },
  salvarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    paddingVertical: 4,
  },
  salvarTxt: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: '#424242',
  },
});
