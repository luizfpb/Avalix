// Edge Function `lifecycle-emails`: lê a fila da 0063 (lifecycle_email_queue),
// manda cada lembrete e marca como enviado. Chamada uma vez por dia pelo
// agendador (pg_cron + pg_net, ver docs/LEMBRETES_EMAIL.md), com um segredo
// próprio no cabeçalho: sem ele, ninguém de fora dispara e-mail.
//
// Marca como enviado só o que o provedor aceitou. Falha de um e-mail não
// trava os outros; o que falhou volta na próxima execução, se ainda couber na
// janela daquele lembrete.
import { HttpError, json } from '../_shared/http.ts'
import { buildLifecycleEmail, type QueueRow } from './content.ts'

export type LifecycleDeps = {
  rpcService: <T>(fn: string, args: Record<string, unknown>) => Promise<T>
  env: (name: string, fallback?: string) => string
  send: (message: { to: string; subject: string; text: string; html: string }) => Promise<void>
}

export function createLifecycleHandler(deps: LifecycleDeps) {
  return async (req: Request): Promise<Response> => {
    try {
      if (req.method !== 'POST') throw new HttpError(405, 'use POST')
      const secret = deps.env('LIFECYCLE_CRON_SECRET')
      const given = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
      if (given !== secret) throw new HttpError(401, 'não autorizado')

      const signature = deps.env('LIFECYCLE_SIGNATURE', 'Luiz, do Avalix')
      const rows = (await deps.rpcService<QueueRow[]>('lifecycle_email_queue', {})) ?? []
      let sent = 0
      const failed: string[] = []
      for (const row of rows) {
        try {
          const email = buildLifecycleEmail(row, signature)
          await deps.send({ to: row.email, ...email })
          await deps.rpcService('mark_lifecycle_email_sent', { p_org: row.org_id, p_kind: row.kind })
          sent++
        } catch {
          // sem e-mail nem nome no log: só a organização e o tipo
          failed.push(`${row.org_id}:${row.kind}`)
        }
      }
      return json({ sent, failed })
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500
      return json({ error: error instanceof Error ? error.message : 'erro' }, status)
    }
  }
}
