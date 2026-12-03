import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { generateMonthlyPdf, type MonthlyPdfData } from './monthlyPdf'
import { generateAssessmentPdf } from './assessmentPdf'
import { registerReportFontsFrom } from './pdfFonts'
import type { AssessmentRow } from '../assessment/api'

// Fontes do disco, como no render de fumaça do PDF de avaliação.
registerReportFontsFrom(join(process.cwd(), 'public/fonts'))

// Render de fumaça: as primitivas usadas (régua em SVG, tabelas em duas
// colunas, cor do estúdio por contexto) existem em runtime no @react-pdf e o
// documento gera sem lançar. O visual é conferido por imagem (PDFS_CLAREZA.md).

const data: MonthlyPdfData = {
  orgName: 'Estúdio Teste',
  subjectName: 'Fulana de Tal',
  evaluatorName: 'Camila Andrade',
  month: '2026-11',
  planName: 'Hipertrofia',
  sessionsPerWeek: 3,
  adherence: { done: 11, planned: 13, pct: 11 / 13, from: '2026-11-01', until: '2026-11-30', weeks: 30 / 7, outside: 1 },
  sessions: Array.from({ length: 11 }, (_, i) => ({
    date: `2026-11-${String(2 + i * 2).padStart(2, '0')}`,
    dayLabel: ['A', 'B', 'C'][i % 3],
    dayName: i % 3 === 2 ? null : 'Membros superiores',
    feel: i % 4 === 0 ? null : 3,
    feelLabel: i % 4 === 0 ? null : 'Foi bem',
    week: null,
  })),
  progressions: [
    { exerciseId: 'e1', name: 'Agachamento livre', fromKg: 88.5, toKg: 94.5, deltaKg: 6, deltaPct: 0.068, sessions: 4 },
    { exerciseId: 'e2', name: 'Supino reto', fromKg: 70, toKg: 66, deltaKg: -4, deltaPct: -0.057, sessions: 4 },
    { exerciseId: 'e3', name: 'Rosca', fromKg: 20, toKg: 20, deltaKg: 0, deltaPct: 0.004, sessions: 3 },
  ],
  measures: {
    current: { date: '2026-11-27', weightKg: 66.2, bodyFatPct: 25.4, leanMassKg: 49.4 },
    previous: { date: '2026-09-04', weightKg: 68, bodyFatPct: null, leanMassKg: null },
  },
  message: 'Ótimo mês, com só duas faltas.',
  now: new Date('2026-12-03T10:00:00'),
}

describe('render do relatório do mês', () => {
  it('gera com todas as seções e com a cor do estúdio', async () => {
    expect((await generateMonthlyPdf(data)).size).toBeGreaterThan(1000)
    expect((await generateMonthlyPdf({ ...data, accentColor: '#1F3A5F' })).size).toBeGreaterThan(1000)
    // cor clara: o gerador escurece a linha e troca o texto, sem lançar
    expect((await generateMonthlyPdf({ ...data, accentColor: '#F2C94C' })).size).toBeGreaterThan(1000)
  }, 15_000)

  it('gera só com avaliação, sem frequência prevista, e com recado longo', async () => {
    const blob = await generateMonthlyPdf({
      ...data,
      adherence: { done: 0, planned: 0, pct: null, from: '2026-11-01', until: '2026-11-01', weeks: 0, outside: 0 },
      sessions: [],
      progressions: [],
      measures: { current: data.measures!.current, previous: null },
      message: 'Recado longo para conferir a quebra de página. '.repeat(80),
    })
    expect(blob.size).toBeGreaterThan(1000)
  }, 15_000)

  it('o laudo de avaliação aceita a cor do estúdio', async () => {
    const assessment = {
      id: 'a1', org_id: 'o1', subject_id: 's1', evaluator_id: 'e1', assessed_at: '2026-06-01',
      protocol_id: 'jp7', weight_kg: 80, height_cm: 178, notes: null, medications: null,
      results: { bodyFatPct: 18, bodyDensity: 1.05, fatMassKg: 14.4, leanMassKg: 65.6, engineVersion: 't', inputs: { sex: 'M' } },
      engine_version: 't', created_at: '2026-06-01', updated_at: '2026-06-01',
    } as unknown as AssessmentRow
    const history = [
      { date: '01/01', weightKg: 84, bmi: 26.5, bodyFatPct: 22, leanMassKg: 65.5, fatMassKg: 18.5 },
      { date: '01/06', weightKg: 80, bmi: 25.3, bodyFatPct: 18, leanMassKg: 65.6, fatMassKg: 14.4 },
    ]
    for (const accentColor of ['#0E5E63', '#F2C94C', '#B05A80', null]) {
      const blob = await generateAssessmentPdf({
        orgName: 'Estúdio', subjectName: 'Fulano', assessment, skinfolds: [], circumferences: [], history, accentColor,
      })
      expect(blob.size).toBeGreaterThan(1000)
    }
  }, 30_000)
})
