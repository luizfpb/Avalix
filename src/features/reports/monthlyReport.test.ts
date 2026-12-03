import { describe, expect, it } from 'vitest'
import {
  defaultReportMonth,
  monthAdherence,
  monthBounds,
  monthHasData,
  monthMeasures,
  monthName,
  monthSessions,
  reportMonthOptions,
  topMonthProgressions,
} from './monthlyReport'
import type { SetHistoryPoint } from '../workout/api'

describe('mês do relatório', () => {
  it('nos 7 primeiros dias sugere o mês que acabou de fechar; depois, o mês corrente', () => {
    expect(defaultReportMonth(new Date('2026-12-03T10:00:00'))).toBe('2026-11')
    expect(defaultReportMonth(new Date('2026-12-07T23:00:00'))).toBe('2026-11')
    expect(defaultReportMonth(new Date('2026-12-08T08:00:00'))).toBe('2026-12')
    // virada de ano
    expect(defaultReportMonth(new Date('2027-01-05T10:00:00'))).toBe('2026-12')
  })

  it('limites do mês com fim exclusivo, inclusive em dezembro', () => {
    expect(monthBounds('2026-12')).toEqual({ start: '2026-12-01', end: '2027-01-01' })
    expect(monthBounds('2026-02')).toEqual({ start: '2026-02-01', end: '2026-03-01' })
  })

  it('nome do mês em português', () => {
    expect(monthName('2026-03')).toBe('março de 2026')
  })

  it('oferece do mês atual até o início do plano, no máximo doze', () => {
    const now = new Date('2026-12-03T10:00:00')
    expect(reportMonthOptions('2026-09-07', now)).toEqual(['2026-12', '2026-11', '2026-10', '2026-09'])
    expect(reportMonthOptions('2020-01-01', now)).toHaveLength(12)
    // plano que começa no futuro (ou sem data) ainda oferece o mês atual
    expect(reportMonthOptions('2027-02-01', now)).toEqual(['2026-12'])
    expect(reportMonthOptions(null, now)).toEqual(['2026-12'])
  })
})

describe('monthAdherence', () => {
  const now = new Date('2026-12-03T10:00:00')
  const base = { weeks: 16, sessionsPerWeek: 3, now }

  it('mês inteiro dentro do plano: sessões por semana x semanas do mês', () => {
    const a = monthAdherence({
      ...base,
      month: '2026-11',
      startedOn: '2026-09-07',
      completedDates: ['2026-11-03', '2026-11-05', '2026-11-30', '2026-10-31', '2026-12-01'],
    })!
    // 30 dias = 4,29 semanas x 3 = 12,9 -> 13
    expect(a.planned).toBe(13)
    expect(a.done).toBe(3)
    expect(a.pct).toBeCloseTo(3 / 13)
    expect(a.from).toBe('2026-11-01')
    expect(a.until).toBe('2026-11-30')
    expect(a.outside).toBe(0)
  })

  it('plano que começa no meio do mês só cobra a partir do início', () => {
    const a = monthAdherence({ ...base, month: '2026-11', startedOn: '2026-11-16', completedDates: ['2026-11-17'] })!
    // 16 a 30/11 = 15 dias = 2,14 semanas x 3 = 6,4 -> 6
    expect(a.from).toBe('2026-11-16')
    expect(a.planned).toBe(6)
    expect(a.done).toBe(1)
  })

  it('plano que termina no meio do mês: sessões depois do fim ficam fora da conta', () => {
    // 4 semanas desde 19/10: vigência até 15/11 (fim exclusivo 16/11)
    const a = monthAdherence({
      ...base,
      weeks: 4,
      month: '2026-11',
      startedOn: '2026-10-19',
      completedDates: ['2026-11-02', '2026-11-20', '2026-11-25'],
    })!
    expect(a.until).toBe('2026-11-15')
    expect(a.planned).toBe(6) // 15 dias
    expect(a.done).toBe(1)
    expect(a.outside).toBe(2)
  })

  it('no mês corrente a conta para em hoje, para não cobrar o que ainda não aconteceu', () => {
    const a = monthAdherence({ ...base, month: '2026-12', startedOn: '2026-09-07', completedDates: ['2026-12-01', '2026-12-02'] })!
    expect(a.until).toBe('2026-12-03')
    expect(a.planned).toBe(1) // 3 dias = 0,43 semana x 3 = 1,3
    expect(a.done).toBe(2)
    expect(a.pct).toBe(1) // limitado a 100%
  })

  it('mês fora da vigência não tem frequência a cobrar', () => {
    const a = monthAdherence({ ...base, weeks: 4, month: '2026-11', startedOn: '2026-08-03', completedDates: ['2026-11-10'] })!
    expect(a.planned).toBe(0)
    expect(a.pct).toBeNull()
    expect(a.done).toBe(0)
    expect(a.outside).toBe(1)
  })

  it('sem início conhecido não calcula', () => {
    expect(monthAdherence({ ...base, month: '2026-11', startedOn: null, completedDates: [] })).toBeNull()
  })
})

describe('monthSessions', () => {
  const days = [
    { label: 'A', name: 'Membros superiores' },
    { label: 'B', name: null },
  ]
  it('só as concluídas do mês, em ordem, com a divisão e como o aluno disse que foi', () => {
    const out = monthSessions(
      [
        { performed_at: '2026-11-20', day_label: 'B', week_number: 3, feel: 1 },
        { performed_at: '2026-11-03', day_label: 'A', week_number: 1, feel: 3, in_progress: false },
        { performed_at: '2026-11-25', day_label: 'A', week_number: 4, feel: null, in_progress: true },
        { performed_at: '2026-10-31', day_label: 'A', week_number: 1 },
        { performed_at: '2026-11-10', day_label: null, week_number: null },
      ],
      days,
      '2026-11'
    )
    expect(out.map((s) => s.date)).toEqual(['2026-11-03', '2026-11-10', '2026-11-20'])
    expect(out[0]).toMatchObject({ dayLabel: 'A', dayName: 'Membros superiores', feelLabel: 'Foi bem' })
    expect(out[1]).toMatchObject({ dayLabel: null, dayName: null, feelLabel: null })
    expect(out[2]).toMatchObject({ dayLabel: 'B', dayName: null, feelLabel: 'Foi difícil' })
  })
})

describe('topMonthProgressions', () => {
  const set = (exerciseId: string, performedAt: string, weightKg: number, reps = 1): SetHistoryPoint => ({
    exerciseId, performedAt, weightKg, reps, rir: null,
  })

  it('ordena pela variação relativa, inclui queda e exige duas sessões no mês', () => {
    const history = [
      // agachamento: 100 -> 105 (+5%)
      set('agacha', '2026-11-03', 100), set('agacha', '2026-11-24', 105),
      // rosca: 20 -> 22 (+10%)
      set('rosca', '2026-11-05', 20), set('rosca', '2026-11-26', 22),
      // supino: 80 -> 72 (-10%), queda também é variação
      set('supino', '2026-11-03', 80), set('supino', '2026-11-24', 72),
      // remada: só uma sessão no mês (a outra é de outubro)
      set('remada', '2026-10-30', 50), set('remada', '2026-11-04', 60),
      // fora do mês não conta para início e fim
      set('agacha', '2026-12-01', 140),
    ]
    const top = topMonthProgressions(history, '2026-11')
    expect(top.map((p) => p.exerciseId)).toEqual(['rosca', 'supino', 'agacha'])
    expect(top[2]).toMatchObject({ fromKg: 100, toKg: 105, deltaKg: 5, sessions: 2 })
    expect(top[1].deltaKg).toBe(-8)
  })

  it('usa o melhor e1RM do dia e limita a quantidade', () => {
    const history = [
      set('a', '2026-11-03', 100, 1), set('a', '2026-11-03', 90, 10), // 90x10 = 120 de e1RM
      set('a', '2026-11-20', 125, 1),
      ...['b', 'c', 'd', 'e', 'f', 'g'].flatMap((id, i) => [set(id, '2026-11-02', 50), set(id, '2026-11-28', 50 + i + 1)]),
    ]
    const top = topMonthProgressions(history, '2026-11', 5)
    expect(top).toHaveLength(5)
    const a = topMonthProgressions(history, '2026-11', 10).find((p) => p.exerciseId === 'a')!
    expect(a.fromKg).toBe(120)
    expect(a.toKg).toBe(125)
  })
})

describe('monthMeasures', () => {
  const a = (id: string, date: string, weight: number, fat: number | null) => ({
    id, assessed_at: date, created_at: `${date}T10:00:00Z`, weight_kg: weight,
    results: fat == null ? null : { bodyFatPct: fat, leanMassKg: weight * (1 - fat / 100) },
  })

  it('compara a última avaliação do mês com a anterior a ela', () => {
    const m = monthMeasures([a('3', '2026-11-27', 66, 25), a('1', '2026-09-04', 68, 28), a('2', '2026-11-03', 67, null)], '2026-11')!
    expect(m.current).toMatchObject({ date: '2026-11-27', weightKg: 66, bodyFatPct: 25 })
    expect(m.previous).toMatchObject({ date: '2026-11-03', weightKg: 67, bodyFatPct: null })
  })

  it('primeira avaliação não tem anterior; mês sem avaliação não tem seção', () => {
    expect(monthMeasures([a('1', '2026-11-04', 68, 28)], '2026-11')!.previous).toBeNull()
    expect(monthMeasures([a('1', '2026-10-04', 68, 28)], '2026-11')).toBeNull()
  })

  it('o relatório só sai com sessão concluída ou avaliação no mês', () => {
    expect(monthHasData([], null)).toBe(false)
    expect(monthHasData([], monthMeasures([a('1', '2026-11-04', 68, 28)], '2026-11'))).toBe(true)
  })
})
