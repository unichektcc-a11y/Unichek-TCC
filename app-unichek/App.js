import React, { useState, useCallback } from 'react';
import { StyleSheet, View, StatusBar, Alert, BackHandler } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AppErrorBoundary from './src/components/AppErrorBoundary';
import { useHardwareBack } from './src/hooks/useHardwareBack';

// --- 1. IMPORTAÇÕES DAS TELAS ---
import HomeScreen from './src/screens/Home/HomeScreen';
import LoginAdmin from './src/screens/Home/LoginAdmin';
import LoginProfessor from './src/screens/Home/LoginProfessor';
import LoginAluno from './src/screens/Home/LoginAluno';
import SolicitarAcesso from './src/screens/Home/SolicitarAcesso';
import EsqueciSenha from './src/screens/Home/EsqueciSenha';
import AlterarSenhaObrigatoria from './src/screens/Home/AlterarSenhaObrigatoria';

// Telas Administrativas
import GerenciarUsuarios from './src/screens/Administrador/GerenciarUsuarios';
import GerenciarMaterias from './src/screens/Administrador/GerenciarMaterias';
import GerenciarTurmas from './src/screens/Administrador/GerenciarTurmas';
import GerenciarGradeCurricular from './src/screens/Administrador/GerenciarGradeCurricular';
import DashboardAdmin from './src/screens/Administrador/DashboardAdmin';
import GraficosAdmin from './src/screens/Administrador/GraficosAdmin';
import LogsAuditoriaAdmin from './src/screens/Administrador/LogsAuditoriaAdmin';
import GerenciarSolicitacoes from './src/screens/Administrador/GerenciarSolicitacoes';

// Telas de Perfil (Aluno e Professor)
import HomeAluno from './src/screens/Aluno/HomeAluno';
import HomeProfessor from './src/screens/Professor/HomeProfessor';

function usuarioPrecisaDefinirSenha(user) {
  const v = user?.precisa_alterar_senha;
  return v === true || v === 1 || v === '1';
}

export default function App() {
  const [telaAtual, setTelaAtual] = useState('HOME');
  const [usuarioLogado, setUsuarioLogado] = useState(null);
  const [dadosSolicitacao, setDadosSolicitacao] = useState(null);
  const [senhaDoLoginParaTroca, setSenhaDoLoginParaTroca] = useState(null);
  const [gradeTurmaInicial, setGradeTurmaInicial] = useState(null);

  const handleLogout = useCallback(() => {
    Alert.alert('Sair da conta', 'Deseja realmente sair da conta?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Sair',
        style: 'destructive',
        onPress: () => {
          setUsuarioLogado(null);
          setSenhaDoLoginParaTroca(null);
          setTelaAtual('HOME');
        },
      },
    ]);
  }, []);

  const irHomePorTipo = (user) => {
    const t = String(user?.tipo || '').toLowerCase();
    if (t === 'admin') setTelaAtual('DASHBOARD_ADM');
    else if (t === 'professor') setTelaAtual('HOME_PROFESSOR');
    else setTelaAtual('HOME_ALUNO');
  };

  const voltarTelaApp = useCallback(() => {
    switch (telaAtual) {
      case 'HOME':
        Alert.alert('Sair do UniCheck', 'Deseja fechar o aplicativo?', [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Sair', onPress: () => BackHandler.exitApp() },
        ]);
        return true;
      case 'LOGIN_ADMIN':
      case 'LOGIN_PROFESSOR':
      case 'LOGIN_ALUNO':
      case 'SOLICITAR_ACESSO':
      case 'ESQUECI_SENHA':
        setTelaAtual('HOME');
        return true;
      case 'ALTERAR_SENHA_OBRIGATORIA':
        handleLogout();
        return true;
      case 'DASHBOARD_ADM':
        handleLogout();
        return true;
      case 'GERENCIAR_SOLICITACOES':
      case 'GERENCIAR_USER':
      case 'GERENCIAR_TURMAS':
      case 'GERENCIAR_MATERIAS':
      case 'GERENCIAR_GRADE_CURRICULAR':
      case 'GERENCIAR_AUDITORIA':
      case 'GRAFICOS_ADMIN':
        if (telaAtual === 'GERENCIAR_USER') setDadosSolicitacao(null);
        if (telaAtual === 'GERENCIAR_GRADE_CURRICULAR') setGradeTurmaInicial(null);
        setTelaAtual('DASHBOARD_ADM');
        return true;
      default:
        return false;
    }
  }, [telaAtual, handleLogout]);

  const backHandlerAppAtivo = !['HOME_PROFESSOR', 'HOME_ALUNO'].includes(telaAtual);
  useHardwareBack(voltarTelaApp, backHandlerAppAtivo);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
        <StatusBar barStyle="dark-content" />

        <AppErrorBoundary>
        <View style={{ flex: 1 }}>
        
        {/* --- FLUXO DE TELAS INICIAIS --- */}
        {telaAtual === 'HOME' && (
          <HomeScreen onNavigate={(tela) => setTelaAtual(tela)} />
        )}

        {/* --- LOGIN ADMINISTRADOR --- */}
        {telaAtual === 'LOGIN_ADMIN' && (
          <LoginAdmin 
            onBack={() => setTelaAtual('HOME')} 
            onSolicitarAcesso={() => setTelaAtual('SOLICITAR_ACESSO')}
            onEsqueciSenha={() => setTelaAtual('ESQUECI_SENHA')}
            onLoginSucesso={(user, meta) => {
              const senhaUsada = meta?.senhaDigitada ?? '';
              if (usuarioPrecisaDefinirSenha(user) && senhaUsada.length > 0) {
                setUsuarioLogado(user);
                setSenhaDoLoginParaTroca(senhaUsada);
                setTelaAtual('ALTERAR_SENHA_OBRIGATORIA');
                return;
              }
              setUsuarioLogado(user);
              setTelaAtual('DASHBOARD_ADM');
            }}
          />
        )}

        {/* --- LOGIN PROFESSOR --- */}
        {telaAtual === 'LOGIN_PROFESSOR' && (
          <LoginProfessor 
            onBack={() => setTelaAtual('HOME')} 
            onSolicitarAcesso={() => setTelaAtual('SOLICITAR_ACESSO')}
            onEsqueciSenha={() => setTelaAtual('ESQUECI_SENHA')}
            onLoginSucesso={(user, meta) => {
              const senhaUsada = meta?.senhaDigitada ?? '';
              if (usuarioPrecisaDefinirSenha(user) && senhaUsada.length > 0) {
                setUsuarioLogado(user);
                setSenhaDoLoginParaTroca(senhaUsada);
                setTelaAtual('ALTERAR_SENHA_OBRIGATORIA');
                return;
              }
              setUsuarioLogado(user);
              setTelaAtual('HOME_PROFESSOR');
            }}
          />
        )}

        {/* --- LOGIN ALUNO --- */}
        {telaAtual === 'LOGIN_ALUNO' && (
          <LoginAluno 
            onBack={() => setTelaAtual('HOME')} 
            onSolicitarAcesso={() => setTelaAtual('SOLICITAR_ACESSO')}
            onEsqueciSenha={() => setTelaAtual('ESQUECI_SENHA')}
            onLoginSucesso={(user, meta) => {
              const senhaUsada = meta?.senhaDigitada ?? '';
              if (usuarioPrecisaDefinirSenha(user) && senhaUsada.length > 0) {
                setUsuarioLogado(user);
                setSenhaDoLoginParaTroca(senhaUsada);
                setTelaAtual('ALTERAR_SENHA_OBRIGATORIA');
                return;
              }
              setUsuarioLogado(user);
              setTelaAtual('HOME_ALUNO');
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

        {telaAtual === 'ALTERAR_SENHA_OBRIGATORIA' && usuarioLogado && senhaDoLoginParaTroca && (
          <AlterarSenhaObrigatoria
            perfilTipo={usuarioLogado.tipo}
            ra={usuarioLogado.ra}
            senhaAtual={senhaDoLoginParaTroca}
            onConcluir={(userAtualizado) => {
              setUsuarioLogado(userAtualizado);
              setSenhaDoLoginParaTroca(null);
              irHomePorTipo(userAtualizado);
            }}
            onCancelar={handleLogout}
          />
        )}

        {/* --- ÁREA DO PROFESSOR (AZUL) --- */}
        {telaAtual === 'HOME_PROFESSOR' && (
          <HomeProfessor 
            user={usuarioLogado} 
            onLogout={handleLogout} 
          />
        )}

        {/* --- ÁREA DO ALUNO (VERDE) --- */}
        {telaAtual === 'HOME_ALUNO' && (
          <HomeAluno 
            user={usuarioLogado} 
            onLogout={handleLogout} 
          />
        )}

        {/* --- FLUXO ADMINISTRATIVO --- */}
        {telaAtual === 'DASHBOARD_ADM' && (
          <DashboardAdmin 
            nome={usuarioLogado?.nome} 
            onVoltar={handleLogout} 
            onNavigate={(tela) => {
              if (tela === 'GERENCIAR_GRADE_CURRICULAR') setGradeTurmaInicial(null);
              setTelaAtual(tela);
            }}
          />
        )}

        {telaAtual === 'GERENCIAR_SOLICITACOES' && (
          <GerenciarSolicitacoes 
            onBack={() => setTelaAtual('DASHBOARD_ADM')} 
            onAprovarComDados={(dados) => {
              setDadosSolicitacao(dados); 
              setTelaAtual('GERENCIAR_USER'); 
            }}
          />
        )}

        {telaAtual === 'GERENCIAR_USER' && (
          <GerenciarUsuarios 
            onBack={() => {
              setTelaAtual('DASHBOARD_ADM');
              setDadosSolicitacao(null);
            }} 
            dadosPrePreenchidos={dadosSolicitacao} 
          />
        )}

        {telaAtual === 'GERENCIAR_TURMAS' && (
          <GerenciarTurmas
            onBack={() => setTelaAtual('DASHBOARD_ADM')}
            onAbrirGrade={(turma) => {
              setGradeTurmaInicial(turma?.id ?? null);
              setTelaAtual('GERENCIAR_GRADE_CURRICULAR');
            }}
          />
        )}

        {telaAtual === 'GERENCIAR_MATERIAS' && (
          <GerenciarMaterias onBack={() => setTelaAtual('DASHBOARD_ADM')} />
        )}

        {telaAtual === 'GERENCIAR_GRADE_CURRICULAR' && (
          <GerenciarGradeCurricular
            turmaInicialId={gradeTurmaInicial}
            onBack={() => {
              setGradeTurmaInicial(null);
              setTelaAtual('DASHBOARD_ADM');
            }}
          />
        )}

        {telaAtual === 'GERENCIAR_AUDITORIA' && (
          <LogsAuditoriaAdmin onBack={() => setTelaAtual('DASHBOARD_ADM')} />
        )}

        {telaAtual === 'GRAFICOS_ADMIN' && (
          <GraficosAdmin onBack={() => setTelaAtual('DASHBOARD_ADM')} />
        )}

        </View>
        </AppErrorBoundary>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F5F5' },
});
