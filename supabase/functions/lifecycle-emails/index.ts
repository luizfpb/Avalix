// Liga o handler ao Deno, ao PostgREST (service role) e ao Resend.
// Segredos: LIFECYCLE_CRON_SECRET, RESEND_API_KEY, LIFECYCLE_FROM
// (ex.: "Avalix <contato@avalixfit.com.br>", domínio verificado no Resend) e,
// opcional, LIFECYCLE_SIGNATURE e LIFECYCLE_REPLY_TO. Aplicar a 0063 antes.
import { env, rpcService } from '../_shared/server.ts'
import { createLifecycleHandler } from './handler.ts'

async function send(message: { to: string; subject: string; text: string; html: string }): Promise<void> {
  const replyTo = Deno.env.get('LIFECYCLE_REPLY_TO')?.trim()
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env('RESEND_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env('LIFECYCLE_FROM'),
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  })
  if (!response.ok) throw new Error(`Resend respondeu ${response.status}`)
}

Deno.serve(createLifecycleHandler({ rpcService, env, send }))
