"""
UniCheck BI — painel interativo (Streamlit + Plotly)
Execute: streamlit run app.py
"""
import streamlit as st
import plotly.express as px
import plotly.graph_objects as go
import pandas as pd

from dados import CORES, carregar_datasets

st.set_page_config(
    page_title="UniCheck BI",
    page_icon="📊",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.markdown(
    """
    <style>
    .block-container { padding-top: 1.2rem; }
    div[data-testid="stMetric"] {
        background: #F5F7FF; border-radius: 10px; padding: 12px;
        border-left: 4px solid #3949AB;
    }
    </style>
    """,
    unsafe_allow_html=True,
)


@st.cache_data(show_spinner="Carregando dados analíticos…")
def load(recarregar=False):
    return carregar_datasets(recarregar=recarregar)


def kpi_card(label, value, delta=None):
    st.metric(label, value, delta=delta)


def pagina_visao_geral(pacote, df_f):
    meta = pacote["meta"]
    st.title("Visão geral")
    st.caption(f"{meta['turma']} · {meta['atualizado']} · dados simulados OMR + CSV")

    c1, c2, c3, c4, c5, c6 = st.columns(6)
    with c1:
        kpi_card("Alunos", meta["n_alunos"])
    with c2:
        kpi_card("Questões", meta["n_questoes"])
    with c3:
        kpi_card("Média acertos", f"{meta['media_acertos_pct']:.1f}%")
    with c4:
        kpi_card("Nota média", f"{meta['media_nota']:.2f}/10")
    with c5:
        kpi_card("Aprovados (≥60)", f"{meta['aprovados']}/{meta['n_alunos']}")
    with c6:
        kpi_card("Erro OMR", f"{meta['taxa_erro_omr_pct']:.1f}%")

    st.divider()
    left, right = st.columns(2)

    with left:
        por_dif = (
            df_f.groupby("dificuldade", as_index=False)["acertou_omr"]
            .mean()
            .sort_values("dificuldade", key=lambda s: s.map({"Fácil": 0, "Média": 1, "Difícil": 2}))
        )
        fig = px.bar(
            por_dif,
            x="dificuldade",
            y="acertou_omr",
            title="Taxa de acerto por dificuldade",
            color="dificuldade",
            color_discrete_map={"Fácil": CORES["aluno"], "Média": CORES["accent"], "Difícil": CORES["admin"]},
        )
        fig.update_layout(yaxis_tickformat=".0%", showlegend=False, yaxis_title="Acertos")
        st.plotly_chart(fig, use_container_width=True)

    with right:
        notas = pacote["notas"]
        fig = px.histogram(
            notas,
            x="nota_pct",
            nbins=12,
            title="Distribuição de notas (0–100)",
            color_discrete_sequence=[CORES["aluno"]],
        )
        fig.add_vline(x=60, line_dash="dash", line_color=CORES["admin"], annotation_text="Média 60")
        st.plotly_chart(fig, use_container_width=True)


def pagina_turma(pacote, df_f):
    st.title("Desempenho da turma")
    notas = pacote["notas"].sort_values("nota_pct", ascending=False)

    c1, c2 = st.columns([1.2, 1])
    with c1:
        fig = px.bar(
            notas.head(20),
            x="nota_pct",
            y="nome",
            orientation="h",
            title="Ranking de notas (top 20)",
            color="aprovado",
            color_discrete_map={True: CORES["aluno"], False: CORES["admin"]},
        )
        fig.update_layout(yaxis={"categoryorder": "total ascending"}, xaxis_title="Nota (0–100)")
        st.plotly_chart(fig, use_container_width=True)

    with c2:
        st.subheader("Boletim")
        show = notas[["nome", "ra", "nota_pct", "erros_omr", "status"]].rename(
            columns={
                "nome": "Aluno",
                "ra": "RA",
                "nota_pct": "Nota",
                "erros_omr": "Erros OMR",
                "status": "Status",
            }
        )
        st.dataframe(show, use_container_width=True, height=420)

    st.subheader("Tempo médio × nota")
    fig = px.scatter(
        notas,
        x="tempo_medio",
        y="nota_pct",
        hover_data=["nome", "ra"],
        color="aprovado",
        color_discrete_map={True: CORES["professor"], False: CORES["admin"]},
        title="Relação tempo médio de resposta e nota final",
    )
    st.plotly_chart(fig, use_container_width=True)


def pagina_questoes(pacote, df_f):
    st.title("Análise por questão e matéria")

    por_mat = df_f.groupby("nome_materia", as_index=False).agg(
        taxa_acerto=("acertou_omr", "mean"),
        n_questoes=("id_questao", "nunique"),
    )
    fig = px.bar(
        por_mat.sort_values("taxa_acerto"),
        x="taxa_acerto",
        y="nome_materia",
        orientation="h",
        title="Taxa de acerto por matéria",
        color="taxa_acerto",
        color_continuous_scale=["#B22222", "#7DB643"],
    )
    fig.update_layout(xaxis_tickformat=".0%", coloraxis_showscale=False)
    st.plotly_chart(fig, use_container_width=True)

    st.subheader("Heatmap — acertos por questão (amostra)")
    n_cols = st.slider("Questões no heatmap", 10, 50, 25)
    mat = df_f.pivot_table(index="nome", columns="id_questao", values="acertou_omr", aggfunc="mean")
    cols = sorted(mat.columns)[:n_cols]
    fig = px.imshow(
        mat[cols],
        aspect="auto",
        color_continuous_scale="RdYlGn",
        title=f"Alunos × questões (primeiras {n_cols})",
        labels=dict(x="ID questão", y="Aluno", color="Acertou"),
    )
    st.plotly_chart(fig, use_container_width=True)

    por_questao = (
        df_f.groupby(["id_questao", "dificuldade", "nome_materia"], as_index=False)["acertou_omr"]
        .mean()
        .sort_values("acertou_omr")
    )
    st.subheader("Questões mais difíceis")
    st.dataframe(
        por_questao.head(15).rename(
            columns={
                "id_questao": "Questão",
                "dificuldade": "Dificuldade",
                "nome_materia": "Matéria",
                "acertou_omr": "Taxa acerto",
            }
        ),
        use_container_width=True,
    )


def pagina_omr(pacote, df_f):
    st.title("Qualidade da correção OMR")
    notas = pacote["notas"]

    c1, c2 = st.columns(2)
    with c1:
        fig = px.scatter(
            notas,
            x="nota_real",
            y="nota_omr",
            hover_data=["nome"],
            title="Nota OMR vs gabarito real",
            color_discrete_sequence=[CORES["omr"]],
        )
        mx = max(notas["nota_real"].max(), notas["nota_omr"].max()) + 0.3
        fig.add_trace(
            go.Scatter(x=[0, mx], y=[0, mx], mode="lines", name="Ideal", line=dict(dash="dash", color=CORES["admin"]))
        )
        fig.update_layout(xaxis_title="Nota real", yaxis_title="Nota OMR")
        st.plotly_chart(fig, use_container_width=True)

    with c2:
        erros = df_f.groupby("nome")["omr_erro_leitura"].sum().reset_index()
        fig = px.histogram(
            erros,
            x="omr_erro_leitura",
            title="Erros de leitura OMR por aluno (simulado ~3%)",
            color_discrete_sequence=[CORES["omr"]],
        )
        st.plotly_chart(fig, use_container_width=True)

    corr = notas["nota_real"].corr(notas["nota_omr"])
    st.info(f"Correlação nota real × OMR: **{corr:.3f}** — quanto mais próximo de 1, melhor a leitura automática.")


def pagina_sistema(_pacote, _df_f):
    st.title("Evolução do sistema UniCheck")
    comparativo = pd.DataFrame(
        {
            "Aspecto": ["Plataforma", "Correção", "Folha resposta", "Login", "Segurança", "Data prova"],
            "TCC original": ["Web", "QR Code", "QR/aluno", "Manual", "—", "dt_criacao"],
            "Maio/2026": ["App Expo", "OMR", "Capa unificada", "Salvar RA", "AES-GCM", "data_prova"],
        }
    )
    st.dataframe(comparativo, use_container_width=True, hide_index=True)

    eixos = pd.DataFrame(
        {
            "Eixo": ["Mobile", "OMR", "Admin", "LGPD", "UX login", "Analytics"],
            "Maturidade": [5, 4.5, 4.5, 4, 4, 3.5],
        }
    )
    fig = px.bar(
        eixos,
        x="Maturidade",
        y="Eixo",
        orientation="h",
        title="Maturidade por eixo (maio/2026)",
        color="Eixo",
        color_discrete_sequence=[CORES["aluno"], CORES["omr"], CORES["admin"], CORES["accent"], CORES["professor"], CORES["muted"]],
    )
    fig.update_layout(showlegend=False, xaxis_range=[0, 5.5])
    st.plotly_chart(fig, use_container_width=True)

    st.markdown(
        """
        **Integração futura:** exportar `Correcoes_Prova_Omr` da API Node.js e substituir a simulação
        por dados reais — o BI já está preparado para filtros dinâmicos.
        """
    )


def main():
    with st.sidebar:
        st.markdown("## 📊 UniCheck BI")
        st.caption("Business Intelligence · TCC · Ciência de Dados")
        pagina = st.radio(
            "Navegação",
            ["Visão geral", "Turma", "Questões", "OMR", "Sistema"],
            label_visibility="collapsed",
        )
        st.divider()
        if st.button("Recarregar dados"):
            st.cache_data.clear()
            st.rerun()
        st.caption("Fonte: `data/*.csv` + simulação turma Sidnei")

    pacote = load()
    df_f = pacote["df_final"]

    with st.sidebar:
        st.subheader("Filtros")
        materias = sorted(df_f["nome_materia"].dropna().unique())
        sel_mat = st.multiselect("Matéria", materias, default=materias)
        difs = ["Fácil", "Média", "Difícil"]
        sel_dif = st.multiselect("Dificuldade", difs, default=difs)
        alunos = sorted(df_f["nome"].dropna().unique())
        sel_aluno = st.multiselect("Aluno", alunos, default=alunos)

    df_f = df_f[
        df_f["nome_materia"].isin(sel_mat)
        & df_f["dificuldade"].isin(sel_dif)
        & df_f["nome"].isin(sel_aluno)
    ]
    notas_f = pacote["notas"][pacote["notas"]["nome"].isin(sel_aluno)].copy()
    pacote_f = {**pacote, "notas": notas_f}

    if pagina == "Visão geral":
        pagina_visao_geral(pacote_f, df_f)
    elif pagina == "Turma":
        pagina_turma(pacote_f, df_f)
    elif pagina == "Questões":
        pagina_questoes(pacote_f, df_f)
    elif pagina == "OMR":
        pagina_omr(pacote_f, df_f)
    else:
        pagina_sistema(pacote_f, df_f)


if __name__ == "__main__":
    main()
