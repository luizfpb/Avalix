import type { SetHistoryPoint } from '../workout/api'
import { adherencePct, exerciseProgression, isCompletedLog } from '../workout/progress'
import { roundToIncrement } from '../workout/oneRm'
import { sortAssessmentsChronologically } from '../assessment/timeline'
import { feelOption } from '../workout/feel'

// Relatório do mês para o aluno: o que o profissional manda no fim do mês
// para mostrar o trabalho feito. Tudo aqui sai de dados que o app já tem
// (sessões, séries, avaliações); nada é digitado de novo. Puro e testável; o
// PDF (monthlyPdf.tsx) só desenha o que este módulo decide.

// Mês no formato AAAA-MM.
export type ReportMonth = string

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function isoDia(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function monthOf(d: Date): ReportMonth {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

function shiftMonth(month: ReportMonth, delta: number): ReportMonth {
  const [y, m] = month.split('-').map(Number)
  return monthOf(new Date(y, m - 1 + delta, 1))
}

// Nos primeiros 7 dias o relatório que interessa é o do mês que acabou de
// fechar: é quando o profissional manda o fechamento. Depois disso, o mês em
// curso.
export function defaultReportMonth(now: Date): ReportMonth {
  const current = monthOf(now)
  return now.getDate() <= 7 ? shiftMonth(current, -1) : current
}

// Primeiro dia do mês e primeiro dia do seguinte (fim exclusivo), em AAAA-MM-DD.
export function monthBounds(month: ReportMonth): { start: string; end: string } {
  return { start: `${month}-01`, end: `${shiftMonth(month, 1)}-01` }
}

// "novembro de 2026"
export function monthName(month: ReportMonth): string {
  const [y, m] = month.split('-').map(Number)
  return `${MESES[m - 1]} de ${y}`
}

// Meses que o seletor oferece: do mês em que o plano começou até o mês atual,
// do mais recente para o mais antigo, no máximo `max`. Plano que começa no
// futuro ainda oferece o mês atual (o seletor nunca fica vazio).
export function reportMonthOptions(startedOn: string | null, now: Date, max = 12): ReportMonth[] {
  const current = monthOf(now)
  const first = startedOn && /^\d{4}-\d{2}/.test(startedOn) ? startedOn.slice(0, 7) : current
  const out: ReportMonth[] = []
  for (let m = current; out.length < max; m = shiftMonth(m, -1)) {
    out.push(m)
    if (m <= first) break
  }
  return out
}

// Diferença em dias entre duas datas AAAA-MM-DD, em UTC para o horário de
// verão não comer uma hora (e, com o arredondamento, um dia).
function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10))
  return Math.round((b - a) / 86_400_000)
}

function addDays(iso: string, days: number): string {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + days))
  return d.toISOString().slice(0, 10)
}

const maxIso = (a: string, b: string) => (a > b ? a : b)
const minIso = (a: string, b: string) => (a < b ? a : b)

export type MonthAdherence = {
  done: number
  planned: number
  // null quando o plano não previa sessão nenhuma nesse trecho do mês
  pct: number | null
  // trecho do mês que entra na conta (fim inclusivo): o mês inteiro, ou só a
  // parte dentro da vigência do plano e até hoje
  from: string
  until: string
  weeks: number
  // sessões concluídas no mês que caem fora desse trecho (depois do fim do
  // mesociclo, por exemplo): aparecem na lista, mas não na frequência
  outside: number
}

// Frequência do mês: sessões concluídas contra as previstas, sendo previstas
// = sessões por semana do plano x semanas do mês dentro da vigência do plano.
//
// Vigência: do início efetivo (effectivePlanStart) até o fim do mesociclo
// (início + semanas x 7). No mês corrente, a conta para em hoje: cobrar o mês
// inteiro no dia 15 mostraria metade de adesão a quem não faltou a nada. A
// semana fracionada arredonda para a sessão mais próxima (30 dias com 3 por
// semana = 12,9, previstas 13).
export function monthAdherence(input: {
  month: ReportMonth
  startedOn: string | null
  weeks: number
  sessionsPerWeek: number
  completedDates: string[]
  now: Date
}): MonthAdherence | null {
  if (!input.startedOn) return null
  const { start, end } = monthBounds(input.month)
  const planStart = input.startedOn.slice(0, 10)
  const planEnd = addDays(planStart, Math.max(0, Math.floor(input.weeks)) * 7)
  const tomorrow = addDays(isoDia(input.now), 1)
  const from = maxIso(start, planStart)
  const to = minIso(minIso(end, planEnd), tomorrow)
  const days = Math.max(0, daysBetween(from, to))
  const weeks = days / 7
  const planned = days > 0 ? Math.round(weeks * Math.max(0, input.sessionsPerWeek)) : 0
  const inMonth = input.completedDates.map((d) => d.slice(0, 10)).filter((d) => d >= start && d < end)
  const done = days > 0 ? inMonth.filter((d) => d >= from && d < to).length : 0
  return {
    done,
    planned,
    pct: planned > 0 ? adherencePct(done, planned) : null,
    from,
    until: days > 0 ? addDays(to, -1) : from,
    weeks,
    outside: inMonth.length - done,
  }
}

export type MonthSession = {
  date: string
  dayLabel: string | null
  dayName: string | null
  feel: number | null
  // rótulo de feel.ts ("Foi bem"), o mesmo que o aluno escolheu na tela dele
  feelLabel: string | null
  week: number | null
}

// Sessões concluídas do mês, da mais antiga para a mais recente. Sessão que o
// aluno deixou para continuar depois (0039) não é treino feito.
export function monthSessions(
  logs: {
    performed_at: string
    day_label: string | null
    week_number: number | null
    feel?: number | null
    in_progress?: boolean | null
  }[],
  days: { label: string; name: string | null }[],
  month: ReportMonth
): MonthSession[] {
  const { start, end } = monthBounds(month)
  const nameByLabel = new Map(days.map((d) => [d.label, d.name]))
  return logs
    .filter((l) => isCompletedLog(l))
    .filter((l) => {
      const d = l.performed_at.slice(0, 10)
      return d >= start && d < end
    })
    .map((l) => ({
      date: l.performed_at.slice(0, 10),
      dayLabel: l.day_label,
      dayName: l.day_label ? nameByLabel.get(l.day_label) ?? null : null,
      feel: l.feel ?? null,
      feelLabel: feelOption(l.feel)?.label ?? null,
      week: l.week_number,
    }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

export type MonthProgression = {
  exerciseId: string
  // e1RM da primeira e da última sessão do mês, arredondados a 0,5 kg; a
  // variação é a diferença dos arredondados, para a conta fechar na tabela
  fromKg: number
  toKg: number
  deltaKg: number
  deltaPct: number
  sessions: number
}

// Até `max` exercícios com a maior variação de e1RM dentro do mês (o mesmo
// cálculo da tela de execução: melhor série de cada dia, Epley). A variação é
// relativa: 5 kg no agachamento de 100 kg e 2 kg na rosca de 20 kg não são a
// mesma coisa. Queda também é variação e aparece; esconder seria maquiar o
// relatório. Precisa de pelo menos duas sessões no mês para haver início e fim.
export function topMonthProgressions(
  history: SetHistoryPoint[],
  month: ReportMonth,
  max = 5
): MonthProgression[] {
  const { start, end } = monthBounds(month)
  const inMonth = history.filter((h) => {
    const d = h.performedAt.slice(0, 10)
    return d >= start && d < end
  })
  return exerciseProgression(inMonth)
    .filter((p) => p.points.length >= 2)
    .map((p) => {
      const first = p.points[0].e1rm
      const last = p.points[p.points.length - 1].e1rm
      const fromKg = roundToIncrement(first, 0.5)
      const toKg = roundToIncrement(last, 0.5)
      return {
        exerciseId: p.exerciseId,
        fromKg,
        toKg,
        deltaKg: toKg - fromKg,
        deltaPct: first > 0 ? (last - first) / first : 0,
        sessions: p.points.length,
      }
    })
    .sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct) || b.sessions - a.sessions)
    .slice(0, max)
}

export type MeasureSnapshot = {
  date: string
  weightKg: number | null
  bodyFatPct: number | null
  leanMassKg: number | null
}

export type MonthMeasures = {
  current: MeasureSnapshot
  // avaliação imediatamente anterior, de qualquer mês; null = primeira
  previous: MeasureSnapshot | null
}

type AssessmentLike = {
  id: string
  assessed_at: string
  created_at: string
  weight_kg: number | null
  results: unknown
}

function snapshot(a: AssessmentLike): MeasureSnapshot {
  const r = a.results as { bodyFatPct?: number | null; leanMassKg?: number | null } | null
  return {
    date: a.assessed_at.slice(0, 10),
    weightKg: a.weight_kg ?? null,
    bodyFatPct: r?.bodyFatPct ?? null,
    leanMassKg: r?.leanMassKg ?? null,
  }
}

// Última avaliação do mês comparada à anterior a ela. Sem avaliação no mês,
// não há seção de medidas: repetir uma avaliação antiga num relatório mensal
// daria a impressão de que o aluno foi medido de novo.
export function monthMeasures(assessments: AssessmentLike[], month: ReportMonth): MonthMeasures | null {
  const { start, end } = monthBounds(month)
  const ordered = sortAssessmentsChronologically(assessments)
  let idx = -1
  for (let i = ordered.length - 1; i >= 0; i -= 1) {
    const d = ordered[i].assessed_at.slice(0, 10)
    if (d >= start && d < end) {
      idx = i
      break
    }
  }
  if (idx < 0) return null
  return {
    current: snapshot(ordered[idx]),
    previous: idx > 0 ? snapshot(ordered[idx - 1]) : null,
  }
}

// Mês sem sessão concluída e sem avaliação não tem o que relatar: o botão fica
// desabilitado em vez de gerar um PDF de cabeçalho e tabelas vazias.
export function monthHasData(sessions: MonthSession[], measures: MonthMeasures | null): boolean {
  return sessions.length > 0 || measures != null
}
