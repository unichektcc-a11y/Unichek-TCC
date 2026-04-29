import React, { useState } from 'react'; 
import { StyleSheet, View, StatusBar } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

// 1. Importações da pasta HOME
import HomeScreen from './src/screens/Home/HomeScreen';
import LoginAdmin from './src/screens/Home/LoginAdmin';
import LoginProfessor from './src/screens/Home/LoginProfessor';
import LoginAluno from './src/screens/Home/LoginAluno';
import SolicitarAcesso from './src/screens/Home/SolicitarAcesso';
import EsqueciSenha from './src/screens/Home/EsqueciSenha';

// 2. Importações da pasta ADMINISTRADOR e LOGIN
import GerenciarUsuarios from './src/screens/Administrador/GerenciarUsuarios';
import GerenciarMaterias from './src/screens/Administrador/GerenciarMaterias';
import GerenciarTurmas from './src/screens/Administrador/GerenciarTurmas';
import DashboardAdmin from './src/screens/Administrador/DashboardAdmin';

export default function App() {
  const [telaAtual, setTelaAtual] = useState('HOME');
  const [usuarioLogado, setUsuarioLogado] = useState('');

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      
      <View style={{ flex: 1 }}>
        
        {/* TELA INICIAL */}
        {telaAtual === 'HOME' && (
          <HomeScreen onNavigate={(tela) => setTelaAtual(tela)} />
        )}

        {/* LOGINS - Note que agora passamos onSolicitarAcesso em todos */}
        {telaAtual === 'LOGIN_ADMIN' && (
          <LoginAdmin 
            onBack={() => setTelaAtual('HOME')} 
            onSolicitarAcesso={() => setTelaAtual('SOLICITAR_ACESSO')}
            onEsqueciSenha={() => setTelaAtual('ESQUECI_SENHA')}
            onLoginSucesso={(user) => {
              setUsuarioLogado(user.nome);
              setTelaAtual('DASHBOARD_ADM'); 
            }}
          />
        )}

        {telaAtual === 'LOGIN_PROFESSOR' && (
          <LoginProfessor 
            onBack={() => setTelaAtual('HOME')} 
            onSolicitarAcesso={() => setTelaAtual('SOLICITAR_ACESSO')}
            onEsqueciSenha={() => setTelaAtual('ESQUECI_SENHA')}
            onLoginSucesso={(user) => {
              setUsuarioLogado(user.nome);
              setTelaAtual('HOME'); // Ajuste conforme sua rota de prof
            }}
          />
        )}

        {telaAtual === 'LOGIN_ALUNO' && (
          <LoginAluno 
            onBack={() => setTelaAtual('HOME')} 
            onSolicitarAcesso={() => setTelaAtual('SOLICITAR_ACESSO')}
            onEsqueciSenha={() => setTelaAtual('ESQUECI_SENHA')}
            onLoginSucesso={(user) => {
              setUsuarioLogado(user.nome);
              setTelaAtual('HOME'); // Ajuste conforme sua rota de aluno
            }}
          />
        )}

        {/* TELA DE SOLICITAR ACESSO */}
        {telaAtual === 'SOLICITAR_ACESSO' && (
          <SolicitarAcesso onBack={() => setTelaAtual('HOME')} />
        )}

        {/* TELA DE RECUPERAR SENHA */}
        {telaAtual === 'ESQUECI_SENHA' && (
          <EsqueciSenha onBack={() => setTelaAtual('HOME')} />
        )}

        {/* DASHBOARD DO ADMIN */}
        {telaAtual === 'DASHBOARD_ADM' && (
          <DashboardAdmin 
            nome={usuarioLogado} 
            onVoltar={() => {
              setTelaAtual('HOME');
              setUsuarioLogado('');
            }} 
            onNavigate={(tela) => setTelaAtual(tela)}
          />
        )}

        {/* TELAS DE GERENCIAMENTO */}
        {telaAtual === 'GERENCIAR_USER' && (
          <GerenciarUsuarios onBack={() => setTelaAtual('DASHBOARD_ADM')} />
        )}

        {telaAtual === 'GERENCIAR_TURMAS' && (
          <GerenciarTurmas onBack={() => setTelaAtual('DASHBOARD_ADM')} />
        )}

        {telaAtual === 'GERENCIAR_MATERIAS' && (
          <GerenciarMaterias onBack={() => setTelaAtual('DASHBOARD_ADM')} />
        )}

      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
});