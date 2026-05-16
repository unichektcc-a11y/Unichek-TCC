import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

export default class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn('[AppErrorBoundary]', error?.message || error, info?.componentStack);
    }
  }

  retry = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (error != null) {
      return (
        <View style={styles.wrap}>
          <Text style={styles.title}>Algo inesperado aconteceu</Text>
          <Text style={styles.body}>
            O app encontrou um erro na interface. Voltar atrás deve devolver você ao mesmo login; se continuar,
            feche o app por completo e abra novamente.
          </Text>
          {__DEV__ && error.message ? <Text style={styles.dev}>{error.message}</Text> : null}
          <TouchableOpacity style={styles.btn} onPress={this.retry} activeOpacity={0.85}>
            <Text style={styles.btnTxt}>Tentar de novo nesta sessão</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 28,
    backgroundColor: '#F5F5F5',
  },
  title: { fontSize: 18, fontWeight: '800', color: '#212121', marginBottom: 10 },
  body: { fontSize: 14, color: '#616161', lineHeight: 21, marginBottom: 18 },
  dev: { fontSize: 11, fontFamily: 'monospace', color: '#c62828', marginBottom: 14 },
  btn: { backgroundColor: '#3949AB', paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnTxt: { color: '#FFF', fontWeight: '700', fontSize: 15 },
});
