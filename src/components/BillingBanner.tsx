import { Link, useLocation } from 'react-router'
import { useOrganization } from '../features/organization/context'
import { useOrgBilling } from '../features/billing/api'
import { billingBanner } from '../features/billing/rules'
import { subjectTermLabels } from '../lib/subjectTerm'
import { useOrgActivation } from '../features/activation/api'

const TONES = {
  info: 'border-primary/25 bg-primary/5',
  warn: 'border-warning/35 bg-warning/10',
  danger: 'border-destructive/35 bg-destructive/10',
} as const

// Faixa do topo: teste acabando, pagamento em atraso, conta só leitura ou
// limite do plano. Some na própria tela do plano, que já mostra tudo isso.
export function BillingBanner() {
  const { organization } = useOrganization()
  const { data } = useOrgBilling(organization?.id)
  const location = useLocation()
  // Só pesa no aviso dos últimos dias do teste; nos outros casos nem é lida.
  const { data: activation } = useOrgActivation(data?.status === 'trial' ? organization?.id : null)
  if (!data || location.pathname === '/configuracoes/plano') return null
  const labels = subjectTermLabels(organization?.subject_term)
  const banner = billingBanner(data, new Date(), labels.plural, activation, labels.singular)
  if (!banner) return null

  // Aviso que não pede ação agora (teste com folga): uma linha discreta, sem
  // caixa, para não disputar o topo de toda tela com o conteúdo.
  if (banner.tone === 'note') {
    return (
      <p role="status" className="mb-6 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span>{banner.text}</span>
        {data.can_manage ? (
          <Link to="/configuracoes/plano" className="font-medium text-foreground underline decoration-foreground/30 underline-offset-[3px] hover:decoration-foreground">
            {banner.cta}
          </Link>
        ) : null}
      </p>
    )
  }

  return (
    <div
      role={banner.tone === 'danger' ? 'alert' : 'status'}
      className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm ${TONES[banner.tone]}`}
    >
      <span className="lg:min-w-0 lg:flex-1">{banner.text}</span>
      {data.can_manage ? (
        <Link
          to="/configuracoes/plano"
          className="shrink-0 rounded-md bg-primary-solid px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary-solid/90"
        >
          {banner.cta}
        </Link>
      ) : (
        <span className="text-xs text-muted-foreground">Avise o dono da organização.</span>
      )}
    </div>
  )
}
