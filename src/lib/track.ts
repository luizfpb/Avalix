import { supabase } from './supabase'

// Eventos de produto (0063): o que não dá para tirar das tabelas do próprio
// app, como "copiou o link" ou "abriu a tela de planos". Vai para o banco do
// Avalix, sem ferramenta de terceiros, e nunca leva nome, e-mail ou dado de
// saúde: só o nome do evento e, quando muito, um identificador de passo.
//
// Nunca atrapalha o uso: falha de rede ou banco antigo (sem a RPC) é ignorada.
export type ProductEvent =
  | 'onboarding_visto'
  | 'onboarding_passo_aberto'
  | 'onboarding_dispensado'
  | 'link_treino_copiado'
  | 'link_treino_whatsapp'
  | 'planos_vistos'
  | 'checkout_iniciado'
  | 'relatorio_mensal_gerado'

export function trackEvent(
  orgId: string | null | undefined,
  event: ProductEvent,
  props: Record<string, string | number | boolean> = {}
): void {
  if (!orgId) return
  try {
    void Promise.resolve(
      supabase.rpc('track_event' as never, { p_org: orgId, p_event: event, p_props: props } as never)
    ).catch(() => {})
  } catch {
    // cliente sem rpc (testes) ou erro síncrono: telemetria nunca derruba a tela
  }
}
