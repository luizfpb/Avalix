import type { ActivePlanSummary, LogSummary } from './api'
import { adherencePct, closedWeeksCutoff, effectivePlanStart, plannedSessionsToDate } from './progress'
import { daysSince, dueForReassessment } from '../../lib/reminders'

// dias sem treino registrado (com plano ativo) que pedem atenção do profissional
export const QUIET_DAYS = 10
export const LOW_ADHERENCE_RATIO = 0.5

export type CarteiraRow = {
  subjectId: string
  name: string
  lastAssessedAt: string | null
  reassessDue: boolean
  planName: string | null
  // id do plano ativo, para a linha levar direto à execução dele. Sem isto a
  // Carteira sabia que o aluno está sem treinar mas não sabia para onde apontar.
  planId: string | null
  adherencePct: number | null // null = sem plano ativo
  lastLogAt: string | null
  quiet: boolean // plano ativo mas sem treino registrado há QUIET_DAYS+
  attention: number // score de urgência (maior = mais urgente)
}

// Cruza alunos + última avaliação + plano ativo + execução numa linha por aluno
// ativo, ordenada por urgência. Puro e testável.
export function buildCarteira(input: {
  subjects: { id: string; full_name: string; is_active: boolean }[]
  lastAssessment: Record<string, string>
  activePlans: ActivePlanSummary[] // mais recente primeiro
  logSummary: Record<string, LogSummary>
  now: Date
  quietDays?: number
}): CarteiraRow[] {
  const quietDays = input.quietDays ?? QUIET_DAYS
  const planBySubject = new Map<string, ActivePlanSummary>()
  for (const p of input.activePlans) {
    if (!planBySubject.has(p.subjectId)) planBySubject.set(p.subjectId, p)
  }

  const rows: CarteiraRow[] = []
  for (const s of input.subjects) {
    if (!s.is_active) continue
    const lastAssessedAt = input.lastAssessment[s.id] ?? null
    const reassessDue = dueForReassessment(lastAssessedAt, input.now)
    const plan = planBySubject.get(s.id) ?? null

    let adherence: number | null = null
    let lastLogAt: string | null = null
    let quiet = false
    if (plan) {
      const summary = input.logSummary[plan.planId] ?? { count: 0, lastDate: null, firstDate: null }
      // Início real: quem recebeu o plano em janeiro e só apareceu em março
      // era cobrado desde janeiro, e entrava na lista de atenção por uma
      // ausência que nunca existiu.
      const startedOn = effectivePlanStart(plan.startsOn, summary.firstDate, plan.createdOn)
      // Denominador por semanas já fechadas: enquanto a primeira semana corre,
      // não há percentual a cobrar (null), em vez de 0%.
      const planned = plannedSessionsToDate(
        plan.weeks,
        plan.sessionsPerWeek,
        startedOn,
        input.now
      )
      // Numerador na mesma régua do denominador: as sessões da semana ainda
      // aberta (e as feitas depois do fim do mesociclo) saem da conta. Sem as
      // datas recentes (banco anterior à 0039), fica a contagem total.
      const cutoff = closedWeeksCutoff(startedOn, plan.weeks, input.now)
      const recentes = summary.recentDates
      const feitas = recentes && cutoff
        ? Math.max(0, summary.count - recentes.filter((d) => d.slice(0, 10) >= cutoff).length)
        : summary.count
      adherence = planned != null && planned > 0 ? adherencePct(feitas, planned) : null
      lastLogAt = summary.lastDate
      // Sem log nenhum, o silêncio conta a partir do início do plano — antes
      // era Infinity, então um plano criado no mesmo dia já entrava como "sem
      // treino recente" e ia para o topo da lista de atenção.
      const referencia = lastLogAt ?? startedOn
      const since = referencia ? daysSince(referencia, input.now) : 0
      quiet = since >= quietDays
    }

    const attention =
      (reassessDue ? 2 : 0) +
      (plan && quiet ? 2 : 0) +
      (adherence != null && adherence < LOW_ADHERENCE_RATIO ? 1 : 0)

    rows.push({
      subjectId: s.id,
      name: s.full_name,
      lastAssessedAt,
      reassessDue,
      planName: plan?.name ?? null,
      planId: plan?.planId ?? null,
      adherencePct: adherence,
      lastLogAt,
      quiet: !!(plan && quiet),
      attention,
    })
  }
  return rows.sort((a, b) => b.attention - a.attention || a.name.localeCompare(b.name))
}

// Treinos da semana corrente (segunda até hoje) somando toda a carteira, contra
// o que os planos ativos preveem para a semana inteira. É a régua do Início:
// diz se a semana está andando sem abrir aluno por aluno. Plano que ainda não
// começou fica fora das duas pontas, para não cobrar semana que não existe.
export function semanaDaCarteira(input: {
  activePlans: ActivePlanSummary[]
  logSummary: Record<string, LogSummary>
  now: Date
}): { feitos: number; previstos: number; desde: string } {
  const d = new Date(input.now.getFullYear(), input.now.getMonth(), input.now.getDate())
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  const desde = isoDia(d)
  const hojeIso = isoDia(input.now)
  const vistos = new Set<string>()
  let feitos = 0
  let previstos = 0
  for (const p of input.activePlans) {
    // um plano ativo por aluno: o mais recente, como em buildCarteira
    if (vistos.has(p.subjectId)) continue
    vistos.add(p.subjectId)
    if (p.startsOn && p.startsOn.slice(0, 10) > hojeIso) continue
    previstos += Math.max(0, p.sessionsPerWeek)
    const datas = input.logSummary[p.planId]?.recentDates ?? []
    feitos += datas.filter((x) => x.slice(0, 10) >= desde && x.slice(0, 10) <= hojeIso).length
  }
  return { feitos, previstos, desde }
}

// data local em AAAA-MM-DD, o formato de performed_at
function isoDia(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
