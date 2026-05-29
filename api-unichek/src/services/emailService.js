const nodemailer = require('nodemailer');

/** Paleta UniCheck: azul institucional + verde confirmação */
const AZUL = '#1A4371';
const AZUL_CLARO = '#E8EEF5';
const VERDE = '#2E7D32';
const VERDE_LIMA = '#7CB342';
const VERDE_MENTA = '#E8F5E9';
const TEXTO = '#37474F';
const TEXTO_SEC = '#546E7A';

function trimEnv(v) {
    return String(v ?? '')
        .replace(/^\uFEFF/, '')
        .trim();
}

function criarTransporte() {
    const host = trimEnv(process.env.SMTP_HOST);
    if (!host) return null;

    const user = trimEnv(process.env.SMTP_USER);
    const pass = trimEnv(process.env.SMTP_PASS).replace(/\s+/g, '');
    const port = Number(process.env.SMTP_PORT || 587);
    const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true';

    const hostLc = host.toLowerCase();
    const forceGmail =
        hostLc.includes('gmail.com') || trimEnv(process.env.SMTP_SERVICE).toLowerCase() === 'gmail';

    if (!user || !pass) {
        console.error('[UniCheck mail] SMTP_HOST está definido, mas SMTP_USER ou SMTP_PASS está vazio no .env.');
        return null;
    }

    if (forceGmail) {
        return nodemailer.createTransport({
            service: 'gmail',
            auth: { user, pass },
        });
    }

    return nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        requireTLS: port === 587 && !secure,
    });
}

function remetentePadrao() {
    const smtpUser = trimEnv(process.env.SMTP_USER);
    return trimEnv(process.env.SMTP_FROM) || (smtpUser ? `UniCheck <${smtpUser}>` : 'UniCheck <noreply@localhost>');
}

function escapeHtml(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * Layout base para e-mails transacionais (azul + verde).
 * @param {object} op
 * @param {string} op.badge - frase curta em caixa alta
 * @param {string} op.titulo - título principal
 * @param {string} op.corpoHtml - HTML já com dados escapados onde necessário
 */
function htmlLayoutUniCheck({ badge, titulo, corpoHtml }) {
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${AZUL_CLARO};font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${AZUL_CLARO};padding:28px 14px;">
    <tr><td align="center">
      <table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(26,67,113,0.12);">
        <tr>
          <td style="background:linear-gradient(128deg,${AZUL} 0%,#2563a8 42%,${VERDE} 88%,${VERDE_LIMA} 100%);padding:26px 28px;">
            <div style="color:rgba(232,245,233,0.95);font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">${escapeHtml(badge)}</div>
            <div style="color:#ffffff;font-size:24px;font-weight:800;margin-top:10px;line-height:1.25;letter-spacing:-0.3px;">${escapeHtml(titulo)}</div>
            <div style="height:4px;width:56px;background:linear-gradient(90deg,${VERDE_LIMA},#a5d6a7);border-radius:2px;margin-top:14px;"></div>
          </td>
        </tr>
        <tr>
          <td style="padding:32px 28px 28px;font-size:15px;line-height:1.65;color:${TEXTO};">
            ${corpoHtml}
          </td>
        </tr>
        <tr>
          <td style="padding:18px 28px;background:${VERDE_MENTA};border-top:1px solid #c8e6c9;font-size:12px;color:${TEXTO_SEC};line-height:1.5;">
            <strong style="color:${VERDE};">UniCheck</strong> — mensagem automática. Não responda este e-mail.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

async function enviarMailNotificacao({ para, assunto, texto, html }) {
    const host = trimEnv(process.env.SMTP_HOST);
    const from = remetentePadrao();

    if (!para || !String(para).trim()) {
        return { ok: false, skipped: true, error: 'sem destinatário' };
    }

    if (!host) {
        console.warn('[UniCheck mail] SMTP_HOST ausente — notificação não enviada:', assunto);
        return { ok: false, skipped: true };
    }

    const transporte = criarTransporte();
    if (!transporte) {
        console.warn('[UniCheck mail] Transporte SMTP indisponível —', assunto);
        return { ok: false, skipped: true };
    }

    try {
        await transporte.sendMail({
            from,
            to: String(para).trim(),
            subject: assunto,
            text: texto,
            html,
        });
        return { ok: true };
    } catch (e) {
        console.error('[UniCheck mail] Falha ao enviar (' + assunto + '):', e.message);
        if (e.response) console.error('[UniCheck mail] Resposta SMTP:', e.response);
        return { ok: false, error: e.message };
    }
}

/** Chamado de redefinição de senha resolvido pelo administrador. */
async function enviarEmailChamadoSenhaResolvido({ para, nome }) {
    if (!trimEnv(process.env.SMTP_HOST)) {
        console.warn('[UniCheck mail] SMTP ausente — e-mail “chamado resolvido” não enviado.');
        return { ok: true, skipped: true };
    }

    const n = nome || 'usuário';
    const assunto = 'UniCheck — sua solicitação de senha foi atendida';
    const texto = [
        `Olá, ${n}!`,
        '',
        'Seu chamado de recuperação de senha foi resolvido pela equipe administrativa.',
        'Sua senha foi redefinida para o padrão do sistema. No próximo login, você será orientado a criar uma nova senha.',
        '',
        'Se você não solicitou esta alteração, entre em contato com o administrador imediatamente.',
        '',
        '— UniCheck',
    ].join('\n');

    const corpoHtml = `
      <p style="margin:0 0 16px;">Olá, <strong style="color:${AZUL};">${escapeHtml(n)}</strong>,</p>
      <p style="margin:0 0 16px;">Boas notícias: <strong style="color:${VERDE};">seu chamado foi resolvido</strong> e a equipe já processou sua solicitação de senha.</p>
      <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;margin:22px 0;background:${AZUL_CLARO};border-radius:12px;border-left:4px solid ${VERDE_LIMA};">
        <tr><td style="padding:18px 20px;">
          <div style="font-size:13px;font-weight:700;color:${AZUL};text-transform:uppercase;letter-spacing:0.5px;">Próximo passo</div>
          <p style="margin:8px 0 0;font-size:15px;color:${TEXTO};line-height:1.55;">Sua senha foi ajustada ao padrão do sistema (1234). Ao entrar no aplicativo, <strong>defina uma nova senha</strong> quando solicitado — isso mantém sua conta segura.</p>
        </td></tr>
      </table>
      <p style="margin:0;font-size:14px;color:${TEXTO_SEC};">Se você não pediu essa redefinição, avise o administrador da instituição.</p>`;

    const html = htmlLayoutUniCheck({
        badge: 'Chamado encerrado',
        titulo: 'Senha atualizada pelo administrador',
        corpoHtml,
    });

    return enviarMailNotificacao({ para, assunto, texto, html });
}

function rotuloTipoPerfil(tipo) {
    const t = String(tipo || '').toLowerCase();
    if (t === 'admin') return 'Administrador';
    if (t === 'professor') return 'Professor';
    if (t === 'aluno') return 'Aluno';
    return tipo || 'Usuário';
}

/** Novo cadastro / acesso liberado após solicitação. */
async function enviarEmailAcessoUniCheckCriado({ para, nome, ra, tipo, senhaPadrao = '1234' }) {
    if (!trimEnv(process.env.SMTP_HOST)) {
        console.warn('[UniCheck mail] SMTP ausente — e-mail “acesso criado” não enviado.');
        return { ok: true, skipped: true };
    }

    const n = nome || 'usuário';
    const perfil = rotuloTipoPerfil(tipo);
    const assunto = 'UniCheck — seu acesso foi criado';
    const texto = [
        `Olá, ${n}!`,
        '',
        'Seu pedido de acesso ao UniCheck foi aprovado e sua conta foi criada conforme o e-mail cadastrado.',
        `RA: ${ra}`,
        `Perfil: ${perfil}`,
        '',
        `Sua senha inicial é: ${senhaPadrao}`,
        'No primeiro acesso o sistema poderá pedir que você altere essa senha por uma nova, por segurança.',
        '',
        '— UniCheck',
    ].join('\n');

    const corpoHtml = `
      <p style="margin:0 0 16px;">Olá, <strong style="color:${AZUL};">${escapeHtml(n)}</strong>,</p>
      <p style="margin:0 0 18px;">Seu pedido de <strong style="color:${VERDE};">novo acesso</strong> foi concluído. A conta foi criada usando <strong>este endereço de e-mail</strong> como cadastro oficial.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;border-radius:12px;overflow:hidden;border:1px solid #c5d4e8;">
        <tr>
          <td style="padding:14px 18px;background:#f1f8e9;width:38%;font-size:13px;font-weight:700;color:${VERDE};">RA</td>
          <td style="padding:14px 18px;background:#ffffff;font-size:15px;color:${TEXTO};font-weight:600;">${escapeHtml(String(ra || '—'))}</td>
        </tr>
        <tr>
          <td style="padding:14px 18px;background:${VERDE_MENTA};font-size:13px;font-weight:700;color:${VERDE};">Perfil</td>
          <td style="padding:14px 18px;background:#fafafa;font-size:15px;color:${TEXTO};">${escapeHtml(perfil)}</td>
        </tr>
        <tr>
          <td style="padding:14px 18px;background:${AZUL_CLARO};font-size:13px;font-weight:700;color:${AZUL};">Senha inicial</td>
          <td style="padding:14px 18px;background:#ffffff;font-size:22px;color:${AZUL};font-weight:800;letter-spacing:6px;font-family:Consolas,monospace;">${escapeHtml(senhaPadrao)}</td>
        </tr>
      </table>
      <p style="margin:0 0 14px;font-size:15px;color:${TEXTO};">Use o <strong>RA</strong> e a <strong>senha inicial</strong> acima para entrar no app. Depois, se o sistema solicitar, cadastre uma <strong>nova senha</strong> pessoal.</p>
      <p style="margin:0;font-size:14px;color:${TEXTO_SEC};">Bem-vindo ao UniCheck.</p>`;

    const html = htmlLayoutUniCheck({
        badge: 'Acesso liberado',
        titulo: 'Sua conta UniCheck está pronta',
        corpoHtml,
    });

    return enviarMailNotificacao({ para, assunto, texto, html });
}

/**
 * E-mail de verificação no fluxo "esqueci a senha".
 * @returns {{ ok: boolean, skipped?: boolean, error?: string }}
 */
async function enviarCodigoRecuperacaoSenha({ para, nome, codigo }) {
    if (!trimEnv(process.env.SMTP_HOST)) {
        console.warn(
            '[UniCheck mail] SMTP_HOST não configurado — código de recuperação (somente servidor):',
            codigo,
            'para',
            para,
        );
        return { ok: true, skipped: true };
    }

    const n = nome || 'usuário';
    const assunto = 'UniCheck — confirme seu e-mail para redefinir a senha';

    const texto = [
        `Olá, ${n}!`,
        '',
        'Recebemos um pedido para redefinir a sua senha no UniCheck.',
        `Seu código de verificação é: ${codigo}`,
        'Ele expira em 30 minutos.',
        '',
        'Se você não pediu isso, ignore este e-mail.',
        '',
        '— Equipe UniCheck',
    ].join('\n');

    const corpoHtml = `
      <p style="margin:0 0 14px;">Olá, <strong style="color:${AZUL};">${escapeHtml(n)}</strong>,</p>
      <p style="margin:0 0 20px;color:${TEXTO};">Use o código abaixo para confirmar que este e-mail é seu. Depois da confirmação, um administrador poderá redefinir sua senha.</p>
      <div style="text-align:center;margin:26px 0;">
        <span style="display:inline-block;font-size:26px;font-weight:800;letter-spacing:10px;color:${AZUL};background:linear-gradient(180deg,${VERDE_MENTA},${AZUL_CLARO});padding:16px 30px;border-radius:12px;border:2px solid ${VERDE_LIMA};">${escapeHtml(String(codigo))}</span>
      </div>
      <p style="margin:0;font-size:13px;color:${TEXTO_SEC};">Válido por <strong>30 minutos</strong>. Se você não solicitou, ignore esta mensagem.</p>`;

    const html = htmlLayoutUniCheck({
        badge: 'Verificação',
        titulo: 'Código de segurança',
        corpoHtml,
    });

    return enviarMailNotificacao({ para, assunto, texto, html });
}

module.exports = {
    enviarCodigoRecuperacaoSenha,
    enviarEmailChamadoSenhaResolvido,
    enviarEmailAcessoUniCheckCriado,
    criarTransporte,
};
