import { describe, expect, it, vi } from 'vitest'
import { createLifecycleHandler } from './handler'
import { buildLifecycleEmail, type QueueRow } from './content'

const base: QueueRow = {
  org_id: 'org-1',
  kind: 'boas_vindas',
  email: 'dona@estudio.test',
  owner_name: 'Camila Rocha',
  org_name: 'Estúdio',
  subject_term: 'aluno',
  trial_ends_at: '2026-12-06T15:00:00Z',
  activation: { subjects: 0, assessments: 0, plans: 0, links: 0, logs: 0, student_logs: 0 },
}

function env(name: string, fallback?: string): string {
  const vals: Record<string, string> = { LIFECYCLE_CRON_SECRET: 's3gredo' }
  const v = vals[name] ?? fallback
  if (!v) throw new Error(`variável ${name} não configurada`)
  return v
}

function post(auth?: string) {
  return new Request('https://x.test', { method: 'POST', headers: auth ? { authorization: auth } : {} })
}

describe('lifecycle-emails', () => {
  it('sem o segredo do agendador não manda nada', async () => {
    const rpcService = vi.fn()
    const res = await createLifecycleHandler({ rpcService, env, send: vi.fn() })(post('Bearer errado'))
    expect(res.status).toBe(401)
    expect(rpcService).not.toHaveBeenCalled()
  })

  it('manda cada lembrete da fila e marca só o que o provedor aceitou', async () => {
    const rows = [base, { ...base, org_id: 'org-2', email: 'falha@x.test', kind: 'vespera' as const }]
    const rpcService = vi.fn(async (fn: string) => (fn === 'lifecycle_email_queue' ? rows : null)) as unknown as <T>(fn: string, args: Record<string, unknown>) => Promise<T>
    const send = vi.fn(async (m: { to: string }) => {
      if (m.to === 'falha@x.test') throw new Error('recusado')
    })
    const res = await createLifecycleHandler({ rpcService, env, send })(post('Bearer s3gredo'))
    expect(await res.json()).toEqual({ sent: 1, failed: ['org-2:vespera'] })
    expect(rpcService).toHaveBeenCalledWith('mark_lifecycle_email_sent', { p_org: 'org-1', p_kind: 'boas_vindas' })
    expect(rpcService).not.toHaveBeenCalledWith('mark_lifecycle_email_sent', { p_org: 'org-2', p_kind: 'vespera' })
  })
})

describe('texto dos lembretes', () => {
  it('aponta o próximo passo que falta, no termo da organização', () => {
    const e = buildLifecycleEmail({ ...base, subject_term: 'cliente' }, 'Luiz, do Avalix')
    expect(e.subject).toBe('Comece pelo primeiro cliente')
    expect(e.text).toContain('Oi, Camila!')
    expect(e.text).toContain('https://avalixfit.com.br/avaliados/novo')
    expect(e.text).toContain('Para não receber mais')

    const link = buildLifecycleEmail(
      { ...base, activation: { subjects: 3, assessments: 1, plans: 1, links: 0, logs: 0, student_logs: 0 } },
      'x'
    )
    expect(link.subject).toBe('Mande o treino pelo link e veja o aluno registrar')
  })

  it('na véspera diz o que a conta tem e que nada é apagado', () => {
    const e = buildLifecycleEmail(
      { ...base, kind: 'vespera', activation: { subjects: 6, assessments: 1, plans: 2, links: 2, logs: 14, student_logs: 9 } },
      'x'
    )
    expect(e.subject).toBe('Seu teste do Avalix termina em 06/12')
    expect(e.text).toContain('Até aqui você tem 6 alunos, 1 avaliação e 14 treinos registrados no Avalix.')
    expect(e.text).toContain('Nada é apagado')
  })

  it('escapa o nome no HTML', () => {
    const e = buildLifecycleEmail({ ...base, owner_name: '<b>Ana</b>' }, 'x')
    expect(e.html).not.toContain('<b>Ana')
  })
})
