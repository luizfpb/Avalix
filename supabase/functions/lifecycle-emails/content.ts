// Texto dos lembretes do teste grátis (0063). Puro: recebe a linha da fila
// (lifecycle_email_queue) e devolve assunto, texto e HTML. Cada e-mail aponta
// um passo só, escolhido pelo que a conta ainda não fez; nada de lista de
// recursos. Tom de quem escreve à mão para uma pessoa.

export type LifecycleKind = 'boas_vindas' | 'dia3' | 'vespera'

export type Activation = {
  subjects: number
  assessments: number
  plans: number
  links: number
  logs: number
  student_logs: number
}

export type QueueRow = {
  org_id: string
  kind: LifecycleKind
  email: string
  owner_name: string
  org_name: string
  subject_term: string
  trial_ends_at: string | null
  activation: Partial<Activation> | null
}

export type LifecycleEmail = { subject: string; text: string; html: string }

const APP = 'https://avalixfit.com.br'

// Mesmo vocabulário de src/lib/subjectTerm.ts (a função roda no Deno e não
// importa o código do app).
const TERMS: Record<string, [string, string]> = {
  aluno: ['aluno', 'alunos'],
  cliente: ['cliente', 'clientes'],
  paciente: ['paciente', 'pacientes'],
  atleta: ['atleta', 'atletas'],
  avaliado: ['avaliado', 'avaliados'],
}

function n(a: Partial<Activation> | null, k: keyof Activation): number {
  return Number(a?.[k] ?? 0) || 0
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

function firstName(full: string): string {
  return full.trim().split(/\s+/)[0] ?? ''
}

function dateBr(iso: string | null): string {
  if (!iso) return ''
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(iso))
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

type Draft = { subject: string; paragraphs: string[]; cta: { label: string; url: string } }

function draft(row: QueueRow): Draft {
  const [one, many] = TERMS[row.subject_term] ?? TERMS.aluno
  const a = row.activation
  const subjects = n(a, 'subjects')
  const plans = n(a, 'plans')
  const links = n(a, 'links')
  const studentLogs = n(a, 'student_logs')

  if (row.kind === 'vespera') {
    const usage = [
      subjects > 0 ? plural(subjects, one, many) : null,
      n(a, 'assessments') > 0 ? plural(n(a, 'assessments'), 'avaliação', 'avaliações') : null,
      n(a, 'logs') > 0 ? plural(n(a, 'logs'), 'treino registrado', 'treinos registrados') : null,
    ].filter(Boolean) as string[]
    const resumo =
      usage.length > 0
        ? `Até aqui você tem ${usage.length === 1 ? usage[0] : `${usage.slice(0, -1).join(', ')} e ${usage.at(-1)}`} no Avalix.`
        : null
    return {
      subject: `Seu teste do Avalix termina ${row.trial_ends_at ? `em ${dateBr(row.trial_ends_at)}` : 'amanhã'}`,
      paragraphs: [
        ...(resumo ? [resumo] : []),
        'Nada é apagado quando o teste acaba. Sem assinatura, a conta fica só para leitura: você continua vendo tudo, mas não cria nem edita. Assinando, volta na hora.',
        'Dá para pagar com cartão ou Pix, mensal ou anual (o anual sai mais barato), e cancelar quando quiser.',
      ],
      cta: { label: 'Ver os planos', url: `${APP}/configuracoes/plano` },
    }
  }

  // boas-vindas e dia 3: o próximo passo que falta, nessa ordem
  if (subjects === 0) {
    return {
      subject: `Comece pelo primeiro ${one}`,
      paragraphs: [
        `Para o Avalix valer o seu tempo, o melhor começo é cadastrar um ${one} de verdade: nome, nascimento e contato bastam.`,
        `Se preferir só olhar antes, no Início dá para criar um ${one} de exemplo com avaliação e treino prontos.`,
      ],
      cta: { label: `Cadastrar o primeiro ${one}`, url: `${APP}/avaliados/novo` },
    }
  }
  if (plans === 0) {
    return {
      subject: 'Monte um treino em poucos minutos',
      paragraphs: [
        `Você já cadastrou ${plural(subjects, one, many)}. O próximo passo é montar um treino: do zero ou a partir de um modelo, e cada exercício do catálogo já vem com vídeo de execução.`,
      ],
      cta: { label: 'Abrir o Avalix', url: `${APP}/avaliados` },
    }
  }
  if (links === 0) {
    return {
      subject: `Mande o treino pelo link e veja o ${one} registrar`,
      paragraphs: [
        `O treino está pronto. Na ficha do ${one}, em Treinos, gere o link e mande pelo WhatsApp: ele abre no celular, sem login e sem instalar nada, marca as séries e as cargas, e você vê tudo no Início.`,
        'Vale testar você mesmo primeiro: abra o link no seu celular e marque uma série.',
      ],
      cta: { label: 'Abrir as fichas', url: `${APP}/avaliados` },
    }
  }
  if (studentLogs === 0) {
    return {
      subject: `O link já foi; falta o primeiro treino registrado`,
      paragraphs: [
        `Você já enviou ${plural(links, 'link de treino', 'links de treino')}. Quando o ${one} marcar as séries pelo celular, o treino aparece no seu Início em Últimos treinos, com a sensação dele no fim.`,
        `Se ninguém registrou ainda, uma mensagem curta lembrando de abrir o link costuma bastar.`,
      ],
      cta: { label: 'Ver o Início', url: `${APP}/dashboard` },
    }
  }
  return {
    subject: 'Um passo além: o relatório que você manda ao aluno',
    paragraphs: [
      `Seus ${many} já registram treino pelo link. Com isso o Avalix monta o relatório do mês de cada um: adesão, cargas que subiram e medidas, em PDF com o seu logo.`,
      'É o tipo de material que mostra o seu trabalho para quem paga por ele.',
    ],
    cta: { label: 'Abrir o Avalix', url: `${APP}/dashboard` },
  }
}

export function buildLifecycleEmail(row: QueueRow, signature: string): LifecycleEmail {
  const d = draft(row)
  const hello = firstName(row.owner_name) ? `Oi, ${firstName(row.owner_name)}!` : 'Oi!'
  const footer =
    'Você recebe este e-mail porque criou uma conta no Avalix e está no teste grátis. São no máximo três mensagens. ' +
    `Para não receber mais, desligue em Plano e cobrança: ${APP}/configuracoes/plano`

  const text = [hello, '', ...d.paragraphs.flatMap((p) => [p, '']), `${d.cta.label}: ${d.cta.url}`, '', signature, '', '--', footer].join('\n')

  const p = (s: string) => `<p style="margin:0 0 14px;line-height:1.55">${escapeHtml(s)}</p>`
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#f6f6f6;font-family:Arial,Helvetica,sans-serif;color:#18181b;font-size:15px">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;padding:28px">
${p(hello)}
${d.paragraphs.map(p).join('\n')}
<p style="margin:20px 0"><a href="${escapeHtml(d.cta.url)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px;font-weight:bold">${escapeHtml(d.cta.label)}</a></p>
${p(signature)}
</div>
<p style="max-width:520px;margin:16px auto 0;color:#71717a;font-size:12px;line-height:1.5">${escapeHtml(footer)}</p>
</body></html>`

  return { subject: d.subject, text, html }
}
