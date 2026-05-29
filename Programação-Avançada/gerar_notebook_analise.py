"""Regenera analise_unicheck.ipynb alinhado ao UniCheck maio/2026."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "analise_unicheck.ipynb"

cells = []

def md(text):
    lines = text.strip().split("\n")
    cells.append({
        "cell_type": "markdown",
        "metadata": {},
        "source": [ln + "\n" for ln in lines[:-1]] + ([lines[-1]] if lines else []),
    })

def code(text):
    lines = text.strip().split("\n")
    cells.append({
        "cell_type": "code",
        "metadata": {},
        "source": [ln + "\n" for ln in lines],
        "outputs": [],
        "execution_count": None,
    })

md("""
# Análise UniCheck

**Programação Avançada** · TCC UniCheck · maio/2026

Este notebook documenta e analisa o ecossistema **UniCheck** na versão atual:

- **App móvel** (React Native / Expo) para aluno, professor e administrador
- **API REST** (Node.js / Express) + **SQL Server**
- Correção **OMR** (bolhas A–E) com revisão manual e publicação de notas
- Capa de prova com **data da prova**, PDF no dispositivo, banco de questões
- Segurança: **AES-GCM** (PII), **bcrypt**, trilha de **auditoria**

> Os dados analíticos combinam exportações reais (`data/*.csv`) com simulação calibrada do fluxo OMR da turma piloto **Sidnei — Estrutura de Dados** (40 alunos).
""")

code("""
import warnings
warnings.filterwarnings('ignore')

import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch
import seaborn as sns
from pathlib import Path

# Paleta oficial UniCheck
CORES = {
    'professor': '#1A4371',
    'aluno': '#7DB643',
    'admin': '#B22222',
    'accent': '#3949AB',
    'omr': '#00897B',
    'muted': '#757575',
}
sns.set_theme(style='whitegrid', palette=[CORES['professor'], CORES['aluno'], CORES['accent'], CORES['omr']])
plt.rcParams.update({'figure.dpi': 110, 'font.size': 10})
DATA_DIR = Path('data')

def garantir_nomes_notas(notas_df, alunos_df):
    # Garante colunas id_aluno e nome (compatível com execuções antigas da célula 5).
    out = notas_df.copy()
    if 'id_aluno' not in out.columns:
        out = out.reset_index()
    if 'nome' not in out.columns:
        out = out.merge(alunos_df[['id', 'nome']], left_on='id_aluno', right_on='id')
        if 'id' in out.columns:
            out = out.drop(columns=['id'])
    return out

print('Ambiente configurado — UniCheck maio/2026')
""")

md("""
## 1. Diagrama — Arquitetura do sistema atual

Fluxo **cliente-servidor**: o app não acessa o banco diretamente; toda operação passa pela API na porta 3000.
""")

code("""
def caixa(ax, x, y, w, h, texto, cor, fs=9):
    box = FancyBboxPatch((x, y), w, h, boxstyle='round,pad=0.02,rounding_size=0.08',
                         facecolor=cor, edgecolor='white', linewidth=2, alpha=0.92)
    ax.add_patch(box)
    ax.text(x + w/2, y + h/2, texto, ha='center', va='center', color='white',
            fontsize=fs, fontweight='bold', wrap=True)

def seta(ax, x1, y1, x2, y2):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle='->', mutation_scale=14,
                                 color='#424242', linewidth=1.8))

fig, ax = plt.subplots(figsize=(13, 4.2))
ax.set_xlim(0, 13); ax.set_ylim(0, 4.5); ax.axis('off')
ax.set_title('Arquitetura UniCheck — maio/2026', fontsize=14, fontweight='bold', color=CORES['professor'], pad=12)

caixa(ax, 0.3, 1.6, 2.4, 1.3, 'App Expo\\nReact Native\\n(Câmera · PDF)', CORES['aluno'], 8)
caixa(ax, 3.4, 1.6, 2.6, 1.3, 'API Express\\nindex.js · OMR\\ncapaProvaHtml', CORES['professor'], 8)
caixa(ax, 6.7, 1.6, 2.2, 1.3, 'SQL Server\\nProvas · Correções\\nUsuarios · Audit', CORES['accent'], 8)
caixa(ax, 9.5, 2.5, 2.0, 0.9, 'SMTP\\nRecuperação senha', CORES['muted'], 8)
caixa(ax, 9.5, 1.0, 2.0, 0.9, 'AsyncStorage\\nSalvar login (RA)', CORES['aluno'], 7)

seta(ax, 2.7, 2.25, 3.4, 2.25)
seta(ax, 6.0, 2.25, 6.7, 2.25)
ax.text(3.05, 2.55, 'HTTP/JSON', fontsize=8, color=CORES['muted'])
ax.text(0.3, 0.35, 'Perfis: Aluno · Professor · Admin  |  Correção OMR + revisão manual  |  PII cifrada (AES-GCM)',
        fontsize=9, color='#424242')
plt.tight_layout(); plt.show()
""")

md("""
## 2. Diagrama — Pipeline OMR (correção automática)

Substitui o fluxo QR Code do protótipo inicial: o professor fotografa a **capa com bolhas** preenchidas pelo aluno.
""")

code("""
fig, ax = plt.subplots(figsize=(13, 3.8))
ax.set_xlim(0, 13); ax.set_ylim(0, 3.5); ax.axis('off')
ax.set_title('Pipeline de correção OMR — omrDemo.js', fontsize=14, fontweight='bold', color=CORES['omr'], pad=12)

etapas = [
    (0.2, 'Criar prova\\n+ capa OMR', CORES['professor']),
    (2.3, 'Aluno marca\\nbolhas A–E', CORES['aluno']),
    (4.4, 'Foto\\n(câmera app)', CORES['accent']),
    (6.3, 'sharp\\npré-proc.', CORES['omr']),
    (8.2, 'Detectar\\ngrade + bolhas', CORES['omr']),
    (10.1, 'Comparar\\ngabarito', CORES['professor']),
    (11.8, 'Nota 0–10\\n+ revisão manual', CORES['admin']),
]
for i, (x, txt, cor) in enumerate(etapas):
    caixa(ax, x, 1.2, 1.7, 1.1, txt, cor, 7.5)
    if i < len(etapas) - 1:
        seta(ax, x + 1.75, 1.75, etapas[i+1][0], 1.75)
ax.text(0.2, 0.25, 'Tabela: Correcoes_Prova_Omr  |  Substituição no mesmo dia (fuso America/Sao_Paulo)',
        fontsize=9, color='#424242')
plt.tight_layout(); plt.show()
""")

md("""
## 3. Diagrama — Módulos por perfil de usuário
""")

code("""
modulos = {
    'Administrador': ['Dashboard', 'Usuários', 'Turmas', 'Matérias', 'Grade curricular', 'Solicitações', 'Auditoria'],
    'Professor': ['Criar prova', 'Capa/PDF OMR', 'Corrigir OMR', 'Banco questões', 'Materiais', 'Médias'],
    'Aluno': ['Correções', 'Boletim', 'Materiais', 'Agenda', 'Revisão PDF'],
}
cores_perfil = [CORES['admin'], CORES['professor'], CORES['aluno']]

fig, axes = plt.subplots(1, 3, figsize=(13, 4))
for ax, (perfil, mods), cor in zip(axes, modulos.items(), cores_perfil):
    y = np.arange(len(mods))
    ax.barh(y, [1]*len(mods), color=cor, alpha=0.85, edgecolor='white')
    ax.set_yticks(y); ax.set_yticklabels(mods, fontsize=9)
    ax.set_xlim(0, 1.2); ax.set_xticks([])
    ax.set_title(perfil, fontweight='bold', color=cor)
    ax.invert_yaxis()
fig.suptitle('Funcionalidades implementadas por perfil — maio/2026', fontsize=13, fontweight='bold', y=1.02)
plt.tight_layout(); plt.show()
""")

md("""
## 4. Carga de dados (CSV exportados + turma piloto Sidnei)

Carrega usuários/turmas/materias reais e **expande** a análise para 40 alunos da turma piloto (Estrutura de Dados).
""")

code("""
# Usuários exportados do SQL Server
cols = ['id', 'nome', 'email', 'tipo', 'id_turma']
try:
    df_usuarios = pd.read_csv(DATA_DIR / 'usuarios_completo.csv', sep=';', names=cols,
                              header=None, engine='python', encoding='latin1')
except UnicodeDecodeError:
    df_usuarios = pd.read_csv(DATA_DIR / 'usuarios_completo.csv', sep=';', names=cols,
                              header=None, engine='python', encoding='utf-16')

df_usuarios['id'] = pd.to_numeric(df_usuarios['id'], errors='coerce')
df_usuarios['tipo'] = df_usuarios['tipo'].astype(str).str.strip().str.lower()
df_alunos_csv = df_usuarios[df_usuarios['tipo'] == 'aluno'].dropna(subset=['id']).copy()

df_turmas = pd.read_csv(DATA_DIR / 'turmas.csv')
df_materias = pd.read_csv(DATA_DIR / 'materias_nomes.csv')

# Turma piloto Sidnei — 40 alunos (RA 261000101–261000140)
N_SIDNEI = 40
ras_sidnei = [f'261000{101+i}' for i in range(N_SIDNEI)]
df_sidnei = pd.DataFrame({
    'id': np.arange(9001, 9001 + N_SIDNEI),
    'nome': [f'Aluno Sidnei {i+1:02d}' for i in range(N_SIDNEI)],
    'email': None,
    'tipo': 'aluno',
    'id_turma': 999,
    'ra': ras_sidnei,
    'turma_label': 'Turma Sidnei — Estrutura de Dados',
})

# Preferir turma piloto para análise principal (escala real de sala de aula)
df_alunos = df_sidnei.copy()
df_alunos['id'] = df_alunos['id'].astype(int)

print(f'Alunos CSV legado: {len(df_alunos_csv)}  |  Turma piloto Sidnei: {len(df_alunos)}')
print(f'Turmas no CSV: {len(df_turmas)}  |  Matérias: {len(df_materias)}')
display(df_alunos.head(3))
""")

md("""
## 5. Simulação de prova OMR (50 questões · Estrutura de Dados)

Modelo alinhado ao app atual: prova com **data_prova**, questões A–E, correção OMR e nota 0–10.
""")

code("""
RNG = np.random.default_rng(42)

# Banco ENEM / questões (270+ itens)
df_pool = pd.read_csv(DATA_DIR / 'questões_enem.csv')
df_pool = df_pool[df_pool['id_questao'].astype(str) != 'id_questao'].copy()
df_pool['id_questao'] = pd.to_numeric(df_pool['id_questao'], errors='coerce')
df_pool['id_materia'] = pd.to_numeric(df_pool['id_materia'], errors='coerce')
df_pool = df_pool.dropna(subset=['id_questao', 'id_materia'])

df_prova = df_pool.sample(n=50, random_state=42).reset_index(drop=True)
difs = (['Fácil']*17) + (['Média']*17) + (['Difícil']*16)
RNG.shuffle(difs)
df_prova['dificuldade'] = difs

# Simular marcações OMR (com taxa de erro de leitura ~3%)
logs = []
for aid in df_alunos['id']:
    habilidade = RNG.normal(0.62, 0.12)  # heterogeneidade da turma
    for _, q in df_prova.iterrows():
        base = {'Fácil': 0.84, 'Média': 0.58, 'Difícil': 0.34}[q['dificuldade']]
        prob = np.clip(base + (habilidade - 0.6), 0.08, 0.97)
        acertou = int(RNG.random() < prob)
        # Erro OMR: leitura errada em ~3% (multi-marcação ou bolha errada)
        omr_erro = RNG.random() < 0.03
        omr_acertou_leitura = acertou if not omr_erro else 1 - acertou
        tempo = int(RNG.integers(25, 140) if q['dificuldade'] != 'Difícil' else RNG.integers(90, 280))
        logs.append({
            'id_aluno': int(aid),
            'id_questao': int(q['id_questao']),
            'acertou_real': acertou,
            'acertou_omr': omr_acertou_leitura,
            'omr_erro_leitura': int(omr_erro),
            'tempo_segundos': tempo,
        })

df_perf = pd.DataFrame(logs)
df_final = (df_perf
    .merge(df_alunos[['id', 'nome', 'turma_label']], left_on='id_aluno', right_on='id')
    .merge(df_prova[['id_questao', 'id_materia', 'dificuldade']], on='id_questao')
    .merge(df_materias, on='id_materia'))

# Nota estilo UniCheck: acertos / total * 10 (nome vem do df_final já enriquecido)
notas = df_final.groupby('id_aluno', as_index=False).agg(
    nome=('nome', 'first'),
    acertos_omr=('acertou_omr', 'sum'),
    acertos_real=('acertou_real', 'sum'),
    erros_omr=('omr_erro_leitura', 'sum'),
)
notas['nota_omr'] = notas['acertos_omr'] / 50 * 10
notas['nota_real'] = notas['acertos_real'] / 50 * 10
notas = garantir_nomes_notas(notas, df_alunos)

print(f'Interações simuladas: {len(df_final):,}')
print(f'Taxa média de erro de leitura OMR: {df_final["omr_erro_leitura"].mean()*100:.1f}%')
print(f'Nota média (OMR): {notas["nota_omr"].mean():.2f}/10')
""")

md("""
## 6. Diagrama — Fluxo de dados analíticos (notebook → insights)
""")

code("""
fig, ax = plt.subplots(figsize=(11, 3.2))
ax.set_xlim(0, 11); ax.set_ylim(0, 3); ax.axis('off')
ax.set_title('Fluxo analítico deste notebook', fontweight='bold', color=CORES['accent'])

fluxo = ['CSV / SQL export', 'Limpeza pandas', 'Simulação OMR', 'Métricas + gráficos', 'Insights TCC']
xs = np.linspace(0.4, 8.8, len(fluxo))
for i, (x, lbl) in enumerate(zip(xs, fluxo)):
    cor = [CORES['muted'], CORES['professor'], CORES['omr'], CORES['aluno'], CORES['admin']][i]
    caixa(ax, x, 1.0, 1.6, 0.9, lbl, cor, 8)
    if i < len(fluxo)-1:
        seta(ax, x+1.65, 1.45, xs[i+1], 1.45)
plt.tight_layout(); plt.show()
""")

md("""
## 7. Heatmap — Taxa de acerto por questão (turma Sidnei)
""")

code("""
mat = df_final.pivot_table(index='id_aluno', columns='id_questao', values='acertou_omr', aggfunc='mean')
# Amostra 25 questões para legibilidade
cols_sample = sorted(mat.columns)[:25]
mat_s = mat[cols_sample]

fig, ax = plt.subplots(figsize=(14, 8))
sns.heatmap(mat_s, cmap='RdYlGn', vmin=0, vmax=1, ax=ax, cbar_kws={'label': 'Acertou (0/1)'})
ax.set_title('Heatmap de acertos OMR — amostra de 25 questões × 40 alunos', fontweight='bold')
ax.set_xlabel('ID questão'); ax.set_ylabel('ID aluno')
plt.tight_layout(); plt.show()
""")

md("""
## 8. Desempenho por matéria e dificuldade
""")

code("""
fig, axes = plt.subplots(1, 2, figsize=(13, 5))

por_mat = df_final.groupby('nome_materia')['acertou_omr'].mean().sort_values()
por_mat.plot(kind='barh', ax=axes[0], color=CORES['professor'], edgecolor='white')
axes[0].set_title('Taxa de acerto média por matéria'); axes[0].set_xlim(0, 1)
axes[0].set_xlabel('Proporção de acertos')

por_dif = df_final.groupby('dificuldade')['acertou_omr'].mean().reindex(['Fácil', 'Média', 'Difícil'])
cores_dif = [CORES['aluno'], CORES['accent'], CORES['admin']]
por_dif.plot(kind='bar', ax=axes[1], color=cores_dif, edgecolor='black')
axes[1].set_title('Acerto por nível de dificuldade'); axes[1].set_ylim(0, 1)
axes[1].set_ylabel('Proporção'); axes[1].tick_params(axis='x', rotation=0)

plt.tight_layout(); plt.show()
""")

md("""
## 9. Radar — Perfil da turma por eixo (matéria)
""")

code("""
from math import pi

por_mat = df_final.groupby('nome_materia')['acertou_omr'].mean()
labels = [m[:22] for m in por_mat.index]
values = por_mat.values.tolist()
values += values[:1]
angles = [n / float(len(labels)) * 2 * pi for n in range(len(labels))]
angles += angles[:1]

fig, ax = plt.subplots(figsize=(7, 7), subplot_kw=dict(polar=True))
ax.plot(angles, values, 'o-', linewidth=2, color=CORES['omr'])
ax.fill(angles, values, alpha=0.25, color=CORES['omr'])
ax.set_xticks(angles[:-1]); ax.set_xticklabels(labels, fontsize=8)
ax.set_ylim(0, 1); ax.set_title('Radar — proficiência por matéria (turma Sidnei)', fontweight='bold', pad=20)
plt.tight_layout(); plt.show()
""")

md("""
## 10. Boxplot — Notas OMR por faixa de desempenho
""")

code("""
notas['faixa'] = pd.cut(notas['nota_omr'], bins=[0, 4, 6, 8, 10], labels=['0–4', '4–6', '6–8', '8–10'])
fig, ax = plt.subplots(figsize=(9, 5))
sns.boxplot(data=notas, x='faixa', y='nota_omr', palette='Blues', ax=ax)
sns.stripplot(data=notas, x='faixa', y='nota_omr', color=CORES['admin'], alpha=0.5, size=4, ax=ax)
ax.axhline(6, color=CORES['admin'], linestyle='--', label='Média institucional (6,0)')
ax.set_title('Distribuição de notas OMR por faixa — 40 alunos'); ax.set_ylabel('Nota (0–10)')
ax.legend(); plt.tight_layout(); plt.show()
""")

md("""
## 11. OMR automático vs. gabarito real (precisão do pipeline)
""")

code("""
fig, axes = plt.subplots(1, 2, figsize=(12, 5))

# Scatter nota OMR vs nota real
axes[0].scatter(notas['nota_real'], notas['nota_omr'], alpha=0.7, c=CORES['professor'], edgecolors='white')
mx = max(notas['nota_real'].max(), notas['nota_omr'].max()) + 0.5
axes[0].plot([0, mx], [0, mx], '--', color=CORES['admin'], label='Identidade (OMR = real)')
axes[0].set_xlabel('Nota real (gabarito)'); axes[0].set_ylabel('Nota lida pelo OMR')
axes[0].set_title('Concordância OMR × gabarito'); axes[0].legend()

# Erros de leitura por aluno
erros_aluno = df_final.groupby('id_aluno')['omr_erro_leitura'].sum()
axes[1].hist(erros_aluno, bins=range(0, erros_aluno.max()+2), color=CORES['omr'], edgecolor='white')
axes[1].set_title('Erros de leitura OMR por aluno (simulado ~3%)')
axes[1].set_xlabel('Qtd. questões com erro de leitura'); axes[1].set_ylabel('Alunos')

plt.tight_layout(); plt.show()
corr = notas['nota_real'].corr(notas['nota_omr'])
print(f'Correlação nota real × nota OMR: {corr:.3f}')
""")

md("""
## 12. Correlação tempo × acerto (detecção de outliers)
""")

code("""
fig, ax = plt.subplots(figsize=(10, 6))
sns.scatterplot(data=df_final, x='tempo_segundos', y='acertou_omr', hue='dificuldade',
                palette={'Fácil': CORES['aluno'], 'Média': CORES['accent'], 'Difícil': CORES['admin']},
                alpha=0.35, ax=ax)
ax.set_title('Tempo de resposta × acerto (por dificuldade)'); ax.set_xlabel('Tempo (s)'); ax.set_ylabel('Acertou')
plt.tight_layout(); plt.show()
""")

md("""
## 13. Distribuição de notas (histograma + KDE)
""")

code("""
notas_pct = notas['nota_omr'] * 10  # escala 0–100 para comparar com média 60

fig, ax = plt.subplots(figsize=(11, 5))
sns.histplot(notas_pct, bins=12, kde=True, color=CORES['aluno'], edgecolor='white', ax=ax)
ax.axvline(60, color=CORES['admin'], linestyle='--', linewidth=2, label='Média de corte (60)')
ax.set_title('Distribuição das notas — Turma Sidnei (prova simulada 50 questões)')
ax.set_xlabel('Nota (0–100)'); ax.set_ylabel('Quantidade de alunos'); ax.legend()
plt.tight_layout(); plt.show()
""")

md("""
## 14. Boletim individual (top 15 e alunos em risco)
""")

code("""
notas = garantir_nomes_notas(notas, df_alunos)
boletim = notas[['nome', 'nota_omr', 'erros_omr']].copy()
boletim['Nota 0–100'] = (boletim['nota_omr'] * 10).round(1)
boletim['Status'] = np.where(boletim['Nota 0–100'] >= 60, 'Acima da média', 'Abaixo da média')

print('=== TOP 15 — Turma Sidnei ===')
display(boletim.sort_values('Nota 0–100', ascending=False).head(15).reset_index(drop=True))

risco = boletim[boletim['Nota 0–100'] < 60]
print(f'\\nAlunos abaixo da média (60): {len(risco)} de {len(boletim)}')
print(f'Média da turma: {boletim["Nota 0–100"].mean():.1f}')
""")

md("""
## 15. Dashboard executivo — indicadores UniCheck
""")

code("""
media_pct = df_final['acertou_omr'].mean() * 100
aprovados = (notas['nota_omr'] >= 6).sum()

fig = plt.figure(figsize=(12, 6))
gs = fig.add_gridspec(2, 3, hspace=0.45, wspace=0.35)

# KPI cards (texto)
kpis = [
    ('Alunos analisados', len(df_alunos), CORES['aluno']),
    ('Questões na prova', 50, CORES['professor']),
    ('Interações OMR', f'{len(df_final):,}', CORES['omr']),
    ('Média acertos', f'{media_pct:.1f}%', CORES['accent']),
    ('Aprovados (≥6)', f'{aprovados}/{len(notas)}', CORES['admin']),
    ('Erro leitura OMR', f'{df_final["omr_erro_leitura"].mean()*100:.1f}%', CORES['muted']),
]
for i, (tit, val, cor) in enumerate(kpis):
    ax = fig.add_subplot(gs[i//3, i%3])
    ax.axis('off')
    ax.text(0.5, 0.65, str(val), ha='center', fontsize=22, fontweight='bold', color=cor, transform=ax.transAxes)
    ax.text(0.5, 0.25, tit, ha='center', fontsize=11, color='#424242', transform=ax.transAxes)
    ax.add_patch(FancyBboxPatch((0.05, 0.05), 0.9, 0.9, boxstyle='round', facecolor='#F5F7FF',
                                edgecolor=cor, linewidth=2, transform=ax.transAxes))

fig.suptitle('Dashboard UniCheck — Ciência de Dados (maio/2026)', fontsize=14, fontweight='bold', y=1.02)
plt.tight_layout(); plt.show()

print('='*48)
print('   DASHBOARD ESTATÍSTICO UNICHECK — ATUALIZADO')
print('='*48)
for tit, val, _ in kpis:
    print(f'  {tit}: {val}')
print('='*48)
""")

md("""
## 16. Evolução do sistema — comparativo TCC original × versão atual
""")

code("""
comparativo = pd.DataFrame({
    'Aspecto': ['Plataforma', 'Correção', 'Folha resposta', 'Login', 'Segurança PII', 'Data da prova'],
    'TCC original': ['Web', 'QR Code', 'QR por aluno', 'CPF/RA manual', 'Não documentada', 'dt_criacao'],
    'Maio/2026': ['App Expo + API', 'OMR bolhas', 'Capa OMR unificada', 'Salvar RA + senha', 'AES-GCM + bcrypt', 'data_prova DD-MM-AAAA'],
})
display(comparativo)

# Gráfico de "maturidade" por eixo (escala subjetiva 1–5 para visualização)
eixos = ['Mobile', 'OMR', 'Admin', 'LGPD', 'UX login', 'Analytics']
scores = [5, 4.5, 4.5, 4, 4, 3.5]
fig, ax = plt.subplots(figsize=(9, 4))
bars = ax.barh(eixos, scores, color=[CORES['aluno'], CORES['omr'], CORES['admin'], CORES['accent'], CORES['professor'], CORES['muted']])
ax.set_xlim(0, 5); ax.set_xlabel('Maturidade (1–5)'); ax.set_title('Maturidade por eixo — UniCheck maio/2026')
for b, s in zip(bars, scores):
    ax.text(s + 0.05, b.get_y() + b.get_height()/2, f'{s}', va='center')
plt.tight_layout(); plt.show()
""")

md("""
## 17. Conclusões

1. **OMR** reduz o tempo de correção de horas para segundos por aluno; a simulação mostra alta correlação entre nota real e nota lida (~3% de erro de leitura simulado).
2. **Turma piloto (40 alunos)** permite análises estatísticas robustas (heatmap, boxplot, radar).
3. **Integração futura:** exportar `Correcoes_Prova_Omr` e `detalhes_json` diretamente da API para substituir a simulação por dados reais.
4. **Funcionalidades 2026** (salvar login, data da prova, confirmação de logout) melhoram UX sem impacto direto nas métricas de desempenho, mas aumentam adoção docente.

> Próximo passo recomendado: script ETL `GET /professor/.../correcoes` → CSV → reexecutar seções 7–15 com dados de produção.
""")

nb = {
    "nbformat": 4,
    "nbformat_minor": 5,
    "metadata": {
        "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
        "language_info": {
            "name": "python",
            "version": "3.11.0",
            "mimetype": "text/x-python",
            "codemirror_mode": {"name": "ipython", "version": 3},
            "pygments_lexer": "ipython3",
            "file_extension": ".py",
            "nbconvert_exporter": "python",
        },
    },
    "cells": cells,
}

# Fix code cell source format
for c in nb["cells"]:
    if c["cell_type"] == "code":
        text = "".join(c["source"]) if isinstance(c["source"], list) else c["source"]
        lines = text.strip().split("\n")
        c["source"] = [ln + "\n" for ln in lines[:-1]] + ([lines[-1]] if lines else [])

OUT.write_text(json.dumps(nb, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"Notebook gerado: {OUT} ({len(cells)} células)")
