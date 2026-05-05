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

// 2. Importações da pasta ADMINISTRADOR
import GerenciarUsuarios from './src/screens/Administrador/GerenciarUsuarios';
import GerenciarMaterias from './src/screens/Administrador/GerenciarMaterias';
import GerenciarTurmas from './src/screens/Administrador/GerenciarTurmas';
import DashboardAdmin from './src/screens/Administrador/DashboardAdmin';
import GerenciarSolicitacoes from './src/screens/Administrador/GerenciarSolicitacoes';

export default function App() {
  const [telaAtual, setTelaAtual] = useState('HOME');
  const [usuarioLogado, setUsuarioLogado] = useState('');
  const [dadosSolicitacao, setDadosSolicitacao] = useState(null);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      
      <View style={{ flex: 1 }}>
        
        {/* --- FLUXO DE TELAS INICIAIS --- */}
        {telaAtual === 'HOME' && (
          <HomeScreen onNavigate={(tela) => setTelaAtual(tela)} />
        )}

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
              setTelaAtual('HOME'); 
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
              setTelaAtual('HOME'); 
            }}
          />
        )}

        {/* --- TELAS DE SUPORTE --- */}
        {telaAtual === 'SOLICITAR_ACESSO' && (
          <SolicitarAcesso onBack={() => setTelaAtual('HOME')} />
        )}

        {telaAtual === 'ESQUECI_SENHA' && (
          <EsqueciSenha onBack={() => setTelaAtual('HOME')} />
        )}

        {/* --- FLUXO ADMINISTRATIVO --- */}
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

        {/* AUDITORIA: Lista de solicitações pendentes */}
        {telaAtual === 'GERENCIAR_SOLICITACOES' && (
          <GerenciarSolicitacoes 
            onBack={() => setTelaAtual('DASHBOARD_ADM')} 
            onAprovarComDados={(dados) => {
              setDadosSolicitacao(dados); 
              setTelaAtual('GERENCIAR_USER'); 
            }}
          />
        )}

        {/* GESTÃO: Cadastro final de usuários (com preenchimento automático) */}
        {telaAtual === 'GERENCIAR_USER' && (
          <GerenciarUsuarios 
            onBack={() => {
              setTelaAtual('DASHBOARD_ADM');
              setDadosSolicitacao(null);
            }} 
            dadosPrePreenchidos={dadosSolicitacao} 
          />
        )}

        {/* OUTROS GERENCIAMENTOS */}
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