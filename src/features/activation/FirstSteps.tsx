import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Check, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Ruler } from '../../components/Ruler'
import { trackEvent } from '../../lib/track'
import { activationSteps, useOrgActivation, type ActivationStep } from './api'

const DISMISS_KEY = (orgId: string) => `avalix:primeiros-passos:${orgId}`

function readDismissed(orgId: string): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY(orgId)) === '1'
  } catch {
    return false
  }
}

// Caminho até o momento em que o app mostra a que veio: o aluno marca o
// treino no celular e o profissional vê no Início. Some sozinho quando tudo
// foi feito, ou quando o profissional dispensa (fica dispensado neste
// aparelho). Cada passo aponta para a tela onde ele acontece.
export function FirstSteps({
  orgId,
  firstSubjectId,
  labels,
}: {
  orgId: string
  // primeiro aluno da carteira, para os passos que acontecem dentro da ficha
  firstSubjectId: string | null
  labels: { singular: string }
}) {
  const { data } = useOrgActivation(orgId)
  const [dismissed, setDismissed] = useState(() => readDismissed(orgId))
  const steps = data ? activationSteps(data, labels) : null
  const done = steps?.filter((s) => s.done).length ?? 0
  const visible = !!steps && !dismissed && done < steps.length

  useEffect(() => {
    if (visible) trackEvent(orgId, 'onboarding_visto', { feitos: done })
    // uma vez por montagem; o número de passos feitos vai junto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, orgId])

  if (!visible || !steps) return null
  const next = steps.find((s) => !s.done) as ActivationStep

  function hrefFor(step: ActivationStep): string {
    const s = firstSubjectId
    switch (step.id) {
      case 'aluno':
        return '/avaliados/novo'
      case 'avaliacao':
        return s ? `/avaliados/${s}/avaliacoes/nova` : '/avaliados'
      case 'treino':
        return s ? `/avaliados/${s}/treinos/nova` : '/avaliados'
      default:
        return s ? `/avaliados/${s}` : '/avaliados'
    }
  }

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY(orgId), '1')
    } catch {
      // sem armazenamento: some só até recarregar
    }
    setDismissed(true)
    trackEvent(orgId, 'onboarding_dispensado', { feitos: done })
  }

  return (
    <section aria-labelledby="primeiros-passos-titulo" className="rounded-lg border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="primeiros-passos-titulo" className="text-lg font-semibold">
            Primeiros passos
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            <span className="num font-medium text-foreground">{done}</span> de {steps.length} feitos. O
            último é o que mais conta: ver o {labels.singular} registrar o treino pelo celular.
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
          aria-label="Dispensar primeiros passos"
          title="Dispensar"
        >
          <X className="size-4" />
        </button>
      </div>

      <Ruler className="mt-4" value={done} total={steps.length} label="Primeiros passos feitos" />

      <ol className="mt-4 grid gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map((step) => {
          const isNext = step === next
          return (
            <li key={step.id} className="flex items-start gap-2.5 lg:flex-col lg:gap-1.5">
              <span
                aria-hidden
                className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border text-[11px] ${
                  step.done
                    ? 'border-mark bg-mark text-white'
                    : isNext
                      ? 'border-foreground text-foreground'
                      : 'text-muted-foreground'
                }`}
              >
                {step.done ? <Check className="size-3" strokeWidth={3} /> : null}
              </span>
              <span className="min-w-0">
                <span
                  className={`block text-sm ${
                    step.done ? 'text-muted-foreground line-through decoration-muted-foreground/40' : 'font-medium'
                  }`}
                >
                  {step.label}
                  <span className="sr-only">{step.done ? ' (feito)' : ''}</span>
                </span>
                {isNext ? <span className="mt-0.5 block text-xs text-muted-foreground">{step.hint}</span> : null}
              </span>
            </li>
          )
        })}
      </ol>

      {next.id !== 'registro' ? (
        <Button asChild size="sm" className="mt-4">
          <Link to={hrefFor(next)} onClick={() => trackEvent(orgId, 'onboarding_passo_aberto', { passo: next.id })}>
            {next.label}
          </Link>
        </Button>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">
          Dica: abra você mesmo o link no seu celular e marque uma série de teste. Depois é só apagar a
          sessão na Execução.
        </p>
      )}
    </section>
  )
}
