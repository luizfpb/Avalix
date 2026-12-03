# Lembretes do teste grátis por e-mail (0063)

Três e-mails, no máximo, para o dono da conta durante o teste de 14 dias:

| Lembrete      | Quando                                  | O que diz                                   |
|---------------|-----------------------------------------|---------------------------------------------|
| `boas_vindas` | de 20 h a 3 dias depois do cadastro     | o próximo passo que a conta ainda não fez   |
| `dia3`        | de 3 a 6 dias depois do cadastro        | o próximo passo (ou o relatório do mês)     |
| `vespera`     | o teste termina nas próximas 36 h       | o que a conta já tem, e que nada é apagado  |

- A fila é `public.lifecycle_email_queue()` (só service_role). Cada conta recebe cada lembrete uma vez (`app.lifecycle_emails`).
- Quem já assinou não entra, porque a fila só olha contas com `status = 'trial'`.
- Quem desligou os lembretes também não entra. O interruptor fica em Plano e cobrança (`organizations.lifecycle_emails`), e o rodapé de todo e-mail explica como desligar.
- O texto fica em `supabase/functions/lifecycle-emails/content.ts`. Os testes estão em `handler.test.ts`.
- O envio é feito pelo Resend. Só é marcado como enviado o que o Resend aceitou.

## Ativar (uma vez)

1. Crie a conta no Resend, verifique o domínio `avalixfit.com.br` (registros DNS na Cloudflare) e gere uma API key.
2. Aplique a migration 0063 no SQL Editor.
3. Escolha um segredo longo para o agendador (ex.: gerado por um gerenciador de senhas) e grave os segredos:

```cmd
npx supabase secrets set RESEND_API_KEY=COLE_A_CHAVE LIFECYCLE_FROM="Avalix <contato@avalixfit.com.br>" LIFECYCLE_REPLY_TO=contato@avalixfit.com.br LIFECYCLE_CRON_SECRET=COLE_O_SEGREDO
```

4. Publique a função:

```cmd
npx supabase functions deploy lifecycle-emails --no-verify-jwt --use-api
```

5. Agende a chamada diária (10h de Brasília = 13h UTC) no SQL Editor. Antes, ative as extensões `pg_cron` e `pg_net` em Database → Extensions.

```sql
select cron.schedule(
  'lembretes-do-teste',
  '0 13 * * *',
  $$
  select net.http_post(
    url := 'https://SEU-PROJETO.supabase.co/functions/v1/lifecycle-emails',
    headers := jsonb_build_object('Authorization', 'Bearer COLE_O_SEGREDO', 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  );
  $$
);
```

Para testar na hora, sem esperar o agendador:

```cmd
curl -X POST https://SEU-PROJETO.supabase.co/functions/v1/lifecycle-emails -H "Authorization: Bearer COLE_O_SEGREDO"
```

A resposta é `{"sent": N, "failed": [...]}`. Em `failed` aparecem só a organização e o tipo do lembrete.

## Ler o funil

No SQL Editor (a view fica fora da API):

```sql
select * from app.funil_ativacao order by criada_em desc;
```

Ela traz uma linha por organização, com a data de cada passo (primeiro aluno, avaliação, treino, link e primeiro registro do aluno), o status da assinatura e quantas vezes a conta abriu os planos e iniciou o pagamento.

Os eventos crus ficam em `public.product_events`. Eles não têm nome, e-mail nem dado de saúde: só o evento e propriedades pequenas.
