import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { PageTrail } from '../components/PageTrail'
import { useSubjectTrail } from '../lib/subjectTrail'
import { GitCompareArrows } from 'lucide-react'
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  LabelList,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { useSubject } from '../features/subjects/hooks'
import { useAssessments, useSubjectCircumferences } from '../features/assessment/hooks'
import { comparabilidadeDeProtocolos } from '../features/assessment/comparability'
import type { AssessmentRow, SubjectCircumference } from '../features/assessment/api'
import {
  buildCircumferenceTimeline,
  groupCircumferencesByAssessment,
  sortAssessmentsChronologically,
} from '../features/assessment/timeline'
import type { AssessmentResultSnapshot } from '../features/assessment/result'
import { computeBmi, bmiCategory } from '../features/assessment/bmi'
import { classifyBodyFat } from '../features/assessment/bodyFat'
import { assessmentAgeYears } from '../features/assessment/adultReference'
import { circumferenceLabel } from '../features/assessment/sites'
import { useOrganization } from '../features/organization/context'
import { useAuth } from '../features/auth/context'
import { loadOrgLogoDataUrl } from '../features/organization/logo'
import { orgPdfAccent } from '../features/organization/pdfAccent'
import { downloadBlob } from '../features/reports/download'
import { logExport } from '../features/reports/audit'
import { CopyPromptButton } from '../features/prompts/CopyPromptButton'
import { buildAssessmentSeriesPrompt, type AssessmentPromptPoint } from '../features/prompts'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { QueryError } from '../components/QueryError'
import { subjectTermLabels } from '../lib/subjectTerm'
import { PageSkeleton } from '@/components/Skeleton'

const LEAN = 'var(--color-chart-1)'
const FAT = 'var(--color-chart-2)'
const tick = { fill: 'var(--color-muted-foreground)', fontSize: 12 }
const axis = { stroke: 'var(--color-border)' }
const tooltipStyle = {
  contentStyle: {
    background: 'var(--color-popover)',
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    fontSize: 12,
  },
  labelStyle: { color: 'var(--color-popover-foreground)' },
}

function dateShort(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}/${m[2]}` : iso
}
const round1 = (n: number) => Math.round(n * 10) / 10
// Número com vírgula e no máximo uma casa, nos eixos e nas dicas dos gráficos.
const decimalLabel = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })

type SeriesPoint = { id: string; date: string; value: number | null }

export default function Evolucao() {
  const { id } = useParams()
  const trail = useSubjectTrail(id)
  const subjectQuery = useSubject(id)
  const assessmentsQuery = useAssessments(id)
  const circsQuery = useSubjectCircumferences(id)
  const { organization } = useOrganization()
  const { user } = useAuth()
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)

  const assessments = useMemo(
    () => sortAssessmentsChronologically(assessmentsQuery.data ?? []),
    [assessmentsQuery.data]
  )

  // Cada circunferência permanece ligada à avaliação que a originou. A data
  // sozinha não é identidade: o profissional pode avaliar duas vezes no dia.
  const seriesPoints: AssessmentPromptPoint[] = useMemo(() => {
    const byAssessment = groupCircumferencesByAssessment(circsQuery.data ?? [])
    return assessments.map((a) => ({
      assessedAt: a.assessed_at,
      protocolId: a.protocol_id,
      engineVersion: a.engine_version,
      weightKg: a.weight_kg,
      heightCm: a.height_cm,
      results: a.results as AssessmentResultSnapshot | null,
      circumferences: byAssessment.get(a.id) ?? [],
    }))
  }, [assessments, circsQuery.data])

  // PDF de evolução (P6): resumo do período + cartões de tendência, chunk lazy
  async function handlePdf() {
    setPdfBusy(true)
    setPdfError(null)
    try {
      const { generateEvolutionPdf } = await import('../features/reports/assessmentPdf')
      const history = assessments.map((x) => {
        const rr = x.results as AssessmentResultSnapshot | null
        return {
          date: dateShort(x.assessed_at),
          protocolId: x.protocol_id,
          weightKg: x.weight_kg ?? null,
          bmi: x.weight_kg && x.height_cm ? round1(computeBmi(x.weight_kg, x.height_cm)) : null,
          bodyFatPct: rr?.bodyFatPct ?? null,
          leanMassKg: rr?.leanMassKg ?? null,
          fatMassKg: rr?.fatMassKg ?? null,
          warnings: rr?.warnings,
          assessedAt: x.assessed_at,
        }
      })
      const logoUrl = await loadOrgLogoDataUrl(organization?.logo_path)
      // A série pode reunir avaliações de profissionais diferentes. O rodapé
      // identifica quem emitiu o relatório, sem atribuir a ele todas as coletas.
      const { listProfileNames } = await import('../features/reports/audit')
      const evaluatorName = user
        ? await listProfileNames([user.id]).then(names => names[user.id] || null).catch(() => null)
        : null
      const blob = await generateEvolutionPdf({
        orgName: organization?.name ?? '',
        subjectLabel: subjectTermLabels(organization?.subject_term).singularCap,
        subjectName: subjectQuery.data?.full_name ?? '',
        evaluatorName,
        logoUrl,
        accentColor: orgPdfAccent(organization),
        history,
        circumferenceHistory: circsQuery.data ?? [],
      })
      downloadBlob(blob, `evolucao-${id}.pdf`)
      if (organization && user) {
        void logExport({
          orgId: organization.id,
          userId: user.id,
          action: 'PDF_REPORT',
          tableName: 'assessments',
          rowId: null,
          subjectId: id,
        })
      }
    } catch {
      setPdfError('Não foi possível gerar o PDF de evolução. Tente novamente.')
    } finally {
      setPdfBusy(false)
    }
  }

  if (subjectQuery.isPending || assessmentsQuery.isPending || circsQuery.isPending) {
    return <PageSkeleton label="Carregando" />
  }

  if (subjectQuery.isError || assessmentsQuery.isError || circsQuery.isError || !subjectQuery.data) {
    return (
      <QueryError
        message="Não foi possível carregar os dados completos da evolução."
        onRetry={() => void Promise.all([
          subjectQuery.refetch(),
          assessmentsQuery.refetch(),
          circsQuery.refetch(),
        ])}
      />
    )
  }

  const subject = subjectQuery.data
  const back = (
    <PageTrail steps={trail} current="Evolução e gráficos" />
  )

  if (assessments.length === 0) {
    return (
      <div className="space-y-3">
        {back}
        <p className="text-sm text-muted-foreground">
          Sem avaliações ainda. Os gráficos aparecem após a primeira avaliação física.
        </p>
      </div>
    )
  }

  const last = assessments[assessments.length - 1]
  const lastRes = last.results as AssessmentResultSnapshot | null
  const sex = subject.sex === 'F' ? 'F' : 'M'
  const lastAge = assessmentAgeYears(lastRes?.inputs?.ageYears, subject.birth_date, last.assessed_at)

  // séries por métrica (uma por gráfico)
  const dates = assessments.map((a) => dateShort(a.assessed_at))
  const series = (pick: (a: AssessmentRow) => number | null): SeriesPoint[] =>
    assessments.map((a, i) => ({ id: a.id, date: dates[i], value: pick(a) }))

  const fatPct = series((a) => (a.results as AssessmentResultSnapshot | null)?.bodyFatPct ?? null)
  const bmiSeries = series((a) => round1(computeBmi(a.weight_kg, a.height_cm)))
  const weight = series((a) => a.weight_kg)
  const leanMass = series((a) => (a.results as AssessmentResultSnapshot | null)?.leanMassKg ?? null)
  const fatMass = series((a) => (a.results as AssessmentResultSnapshot | null)?.fatMassKg ?? null)

  // Percentual de gordura e massas saem da densidade corporal: com protocolos
  // diferentes na série, parte da variação desenhada é troca de método. A regra
  // vivia só no prompt de parecer; agora a tela diz o mesmo a quem assina.
  const comparabilidade = comparabilidadeDeProtocolos(assessments.map((a) => a.protocol_id))

  return (
    <div className="space-y-6 lg:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {back}
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Evolução e gráficos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {subject?.full_name} · {assessments.length}{' '}
            {assessments.length === 1 ? 'avaliação' : 'avaliações'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:shrink-0">
          {assessments.length >= 2 ? (
            <>
              <Button asChild variant="outline" size="sm">
                <Link to={`/avaliados/${id}/comparar`}>
                  <GitCompareArrows /> Comparar
                </Link>
              </Button>
              <Button variant="outline" size="sm" onClick={handlePdf} disabled={pdfBusy}>
                {pdfBusy ? 'Gerando...' : 'PDF de evolução'}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {pdfError ? <p role="alert" className="text-sm text-destructive">{pdfError}</p> : null}

      {lastRes?.warnings?.length ? (
        <div className="space-y-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm" role="status">
          <p className="font-medium">Ressalvas da avaliação mais recente</p>
          {lastRes.warnings.map((warning) => <p key={warning.code}>{warning.message}</p>)}
        </div>
      ) : null}

      {/* Progressão: só faz sentido a partir de dois pontos. Com um ponto só,
          o prompt da avaliação isolada está na tela da própria avaliação. */}
      {assessments.length >= 2 ? (
        <CopyPromptButton
          label="Copiar prompt de progressão"
          build={() =>
            buildAssessmentSeriesPrompt({
              subject: {
                fullName: subject.full_name,
                birthDate: subject.birth_date,
                sex: subject.sex,
              },
              points: seriesPoints,
            })
          }
          onCopied={() => {
            if (!organization) return
            void logExport({
              orgId: organization.id,
              userId: user?.id,
              action: 'AI_SUMMARY',
              tableName: 'assessments',
              rowId: null,
              subjectId: id,
            })
          }}
        />
      ) : null}

      {/* ===== ESTADO ATUAL ===== */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Estado atual</CardTitle>
          <CardDescription>Última avaliação · {dateShort(last.assessed_at)}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {lastRes ? (
            <BodyCompDonut res={lastRes} />
          ) : (
            <p className="text-sm text-muted-foreground">Avaliação sem composição corporal.</p>
          )}
          <div className="grid grid-cols-2 gap-3 self-center lg:grid-cols-3">
            {lastRes ? (
              <>
                <Stat
                  label="% Gordura"
                  value={`${lastRes.bodyFatPct.toFixed(1).replace('.', ',')}%`}
                  hint={classifyBodyFat(sex, lastRes.bodyFatPct, lastAge).label}
                />
                <Stat label="Massa magra" value={`${lastRes.leanMassKg.toFixed(1).replace('.', ',')} kg`} />
                <Stat label="Massa gorda" value={`${lastRes.fatMassKg.toFixed(1).replace('.', ',')} kg`} />
              </>
            ) : null}
            <Stat
              label="IMC"
              value={computeBmi(last.weight_kg, last.height_cm).toFixed(1).replace('.', ',')}
              hint={bmiCategory(computeBmi(last.weight_kg, last.height_cm), lastAge).label}
            />
            <Stat label="Peso" value={`${decimalLabel(last.weight_kg)} kg`} />
          </div>
        </CardContent>
      </Card>

      {/* ===== EVOLUÇÃO — UM GRÁFICO POR MÉTRICA, COM ZOOM NO EIXO ===== */}
      {assessments.length >= 2 ? (
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Evolução da composição</h2>
          {comparabilidade.aviso ? (
            <p
              role="status"
              className="rounded-md border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200"
            >
              {comparabilidade.aviso}
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <MetricChart
              title="% de gordura"
              unit="%"
              deltaUnit="p.p."
              color={FAT}
              series={fatPct}
              betterDown={!comparabilidade.protocoloMudou}
            />
            <MetricChart title="Peso" unit="kg" color="var(--color-chart-5)" series={weight} />
            <MetricChart title="IMC" unit="" color="var(--color-chart-3)" series={bmiSeries} />
            <MetricChart
              title="Massa magra"
              unit="kg"
              color={LEAN}
              series={leanMass}
              betterUp={!comparabilidade.protocoloMudou}
            />
            <MetricChart
              title="Massa gorda"
              unit="kg"
              color={FAT}
              series={fatMass}
              betterDown={!comparabilidade.protocoloMudou}
            />
          </div>
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
          As linhas de evolução aparecem a partir da 2ª avaliação.
        </p>
      )}

      {/* ===== CIRCUNFERÊNCIAS ===== */}
      <CircumferencesCharts loading={circsQuery.isPending} rows={circsQuery.data ?? []} />
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className="block text-lg font-semibold">{value}</span>
      {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
    </div>
  )
}

// Gráfico de uma única métrica. O eixo Y faz "zoom" na faixa dos dados (com
// folga), então variações pequenas ficam visíveis. Mostra o Δ início→fim.
function MetricChart({
  title,
  unit,
  deltaUnit,
  color,
  series,
  betterUp,
  betterDown,
}: {
  title: string
  unit: string
  /** unidade da DIFERENÇA, quando não é a do valor: 22% -> 18% são 4 p.p. */
  deltaUnit?: string
  color: string
  series: SeriesPoint[]
  betterUp?: boolean
  betterDown?: boolean
}) {
  const valid = series.filter((s) => s.value != null) as {
    id: string
    date: string
    value: number
  }[]
  if (valid.length < 2) return null
  const vals = valid.map((s) => s.value)
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const range = max - min
  const pad = range > 0 ? range * 0.25 : Math.max(1, Math.abs(max) * 0.05)
  const domain: [number, number] = [round1(min - pad), round1(max + pad)]
  // Três marcas fixas no eixo: as automáticas caíam em frações como 47,875,
  // que não cabiam na largura do eixo e apareciam cortadas.
  const ticks = [domain[0], round1((domain[0] + domain[1]) / 2), domain[1]]

  const first = valid[0].value
  const lastV = valid[valid.length - 1].value
  const delta = round1(lastV - first)
  const arrow = delta > 0 ? '▲' : delta < 0 ? '▼' : '–'
  // cor do Δ: verde quando melhora (depende da métrica), âmbar quando piora
  let deltaClass = 'text-muted-foreground'
  if (delta !== 0 && (betterUp || betterDown)) {
    const improved = betterUp ? delta > 0 : delta < 0
    deltaClass = improved ? 'text-success' : 'text-warning'
  }
  const u = unit ? ` ${unit}` : ''
  const ud = deltaUnit ? ` ${deltaUnit}` : u

  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{title}</span>
        <span className={`text-xs font-semibold ${deltaClass}`}>
          {arrow} {Math.abs(delta).toFixed(1).replace('.', ',')}
          {ud}
        </span>
      </div>
      <p className="mb-1 text-xs text-muted-foreground">
        {first.toFixed(1).replace('.', ',')} → {lastV.toFixed(1).replace('.', ',')}
        {u}
      </p>
      <ResponsiveContainer width="100%" height={150}>
        <LineChart data={series} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
          <XAxis dataKey="date" tick={tick} axisLine={axis} tickLine={axis} />
          <YAxis
            domain={domain}
            ticks={ticks}
            tickFormatter={decimalLabel}
            tick={tick}
            width={44}
            axisLine={axis}
            tickLine={axis}
          />
          <Tooltip {...tooltipStyle} formatter={(value) => [`${decimalLabel(Number(value))}${u}`, title]} />
          <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2.5} connectNulls dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
      <details className="mt-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Ver dados do gráfico</summary>
        <table className="mt-2 w-full text-left">
          <thead><tr><th scope="col">Data</th><th scope="col" className="text-right">{title}</th></tr></thead>
          <tbody>
            {valid.map((point) => (
              <tr key={point.id}><td>{point.date}</td><td className="text-right tabular-nums">{point.value.toFixed(1).replace('.', ',')}{u}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}

function BodyCompDonut({ res }: { res: AssessmentResultSnapshot }) {
  const data = [
    { name: 'Massa magra', value: res.leanMassKg, fill: LEAN },
    { name: 'Massa gorda', value: res.fatMassKg, fill: FAT },
  ]
  return (
    <div className="relative h-44">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" innerRadius={48} outerRadius={70} paddingAngle={2} stroke="none">
            {data.map((d, i) => (
              <Cell key={i} fill={d.fill} />
            ))}
          </Pie>
          <Tooltip {...tooltipStyle} formatter={(value, n) => [`${Number(value).toFixed(1).replace('.', ',')} kg`, n]} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-semibold">{res.bodyFatPct.toFixed(1).replace('.', ',')}%</span>
        <span className="text-xs text-muted-foreground">gordura</span>
      </div>
    </div>
  )
}

function CircumferencesCharts({
  loading,
  rows,
}: {
  loading: boolean
  rows: SubjectCircumference[]
}) {
  const timeline = useMemo(() => buildCircumferenceTimeline(rows), [rows])
  const current = timeline.current
    .map((item) => ({
      site: item.site,
      label: circumferenceLabel(item.site),
      value: item.valueCm,
    }))
    .sort((a, b) => b.value - a.value)
  const { siteSeries } = timeline
  if (loading) return <PageSkeleton label="Carregando circunferências" />
  if (rows.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Circunferências</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Registre circunferências nas avaliações para ver a evolução aqui.
          </p>
        </CardContent>
      </Card>
    )
  }
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Circunferências atuais (cm)</CardTitle>
          <CardDescription>Última avaliação</CardDescription>
        </CardHeader>
        <CardContent>
          {/* 36 px por barra e interval={0}: com 26 px os nomes em duas linhas
              ("Coxa medial (D)") encavalavam e o Recharts escondia um sim, um
              não; três das sete barras ficavam sem nome. A medida vai na
              ponta da barra, que é onde o olho procura. */}
          <ResponsiveContainer width="100%" height={Math.max(160, current.length * 36 + 32)}>
            <BarChart data={current} layout="vertical" margin={{ top: 4, right: 48, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
              <XAxis type="number" tick={tick} axisLine={axis} tickLine={axis} />
              <YAxis type="category" dataKey="label" width={116} interval={0} tick={tick} axisLine={axis} tickLine={axis} />
              <Tooltip {...tooltipStyle} formatter={(value) => [`${decimalLabel(Number(value))} cm`, 'Medida']} />
              <Bar dataKey="value" fill="var(--color-chart-1)" radius={[0, 4, 4, 0]} maxBarSize={22}>
                <LabelList
                  dataKey="value"
                  position="right"
                  className="fill-foreground"
                  fontSize={12}
                  formatter={(value) => decimalLabel(Number(value))}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <details className="mt-2 text-xs text-muted-foreground">
            <summary className="cursor-pointer">Ver medidas em tabela</summary>
            <table className="mt-2 w-full text-left">
              <thead><tr><th scope="col">Ponto</th><th scope="col" className="text-right">Medida</th></tr></thead>
              <tbody>{current.map((item) => <tr key={item.site}><td>{item.label}</td><td className="text-right tabular-nums">{item.value} cm</td></tr>)}</tbody>
            </table>
          </details>
        </CardContent>
      </Card>

      {siteSeries.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Evolução das circunferências</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {siteSeries.map((s, i) => (
              <MetricChart
                key={s.site}
                title={circumferenceLabel(s.site)}
                unit="cm"
                color={`var(--color-chart-${(i % 5) + 1})`}
                series={s.series.map((point) => ({
                  id: point.assessmentId,
                  date: dateShort(point.assessedAt),
                  value: point.valueCm,
                }))}
              />
            ))}
          </div>
        </section>
      ) : null}
    </>
  )
}
