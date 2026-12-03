import { useMemo, useState } from 'react'
import { useOrganization } from '../organization/context'
import { useAuth } from '../auth/context'
import { useSubject } from '../subjects/hooks'
import { useAssessments } from '../assessment/hooks'
import { loadOrgLogoDataUrl } from '../organization/logo'
import { orgPdfAccent } from '../organization/pdfAccent'
import { downloadBlob } from '../reports/download'
import { logExport } from '../reports/audit'
import {
  defaultReportMonth,
  monthAdherence,
  monthHasData,
  monthMeasures,
  monthName,
  monthSessions,
  reportMonthOptions,
  topMonthProgressions,
  type ReportMonth,
} from '../reports/monthlyReport'
import { isCompletedLog } from './progress'
import type { SetHistoryPoint, WorkoutLogRow, WorkoutPlanDetail } from './api'
import { trackEvent } from '../../lib/track'
import { subjectTermLabels } from '../../lib/subjectTerm'
import { controlClass } from '@/lib/ui'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

const MESSAGE_MAX = 1200

function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// Relatório do mês para o aluno: o profissional escolhe o mês, escreve um
// recado se quiser e baixa ou compartilha o PDF. Fica fechado até ser aberto:
// as avaliações e o cadastro do aluno só são lidos quando alguém vai gerar,
// para não pesar a tela de execução, que é usada no meio do treino.
export function MonthlyReportCard(props: {
  detail: WorkoutPlanDetail
  logs: WorkoutLogRow[]
  history: SetHistoryPoint[]
  names: Record<string, string>
  startedOn: string | null
  sessionsPerWeek: number
  now: Date
}) {
  const [open, setOpen] = useState(false)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Relatório do mês</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          PDF para o aluno com a frequência, a evolução de carga, as medidas e as sessões do mês,
          com o logo e a cor do estúdio.
        </p>
        {open ? (
          <MonthlyReportForm {...props} />
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
            Montar relatório
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

function MonthlyReportForm({
  detail,
  logs,
  history,
  names,
  startedOn,
  sessionsPerWeek,
  now,
}: {
  detail: WorkoutPlanDetail
  logs: WorkoutLogRow[]
  history: SetHistoryPoint[]
  names: Record<string, string>
  startedOn: string | null
  sessionsPerWeek: number
  now: Date
}) {
  const plan = detail.plan!
  const { organization } = useOrganization()
  const { user } = useAuth()
  const subjectQuery = useSubject(plan.subject_id)
  const assessmentsQuery = useAssessments(plan.subject_id)

  const options = useMemo(() => reportMonthOptions(startedOn, now), [startedOn, now])
  const [month, setMonth] = useState<ReportMonth>(() => {
    const preferred = defaultReportMonth(now)
    return options.includes(preferred) ? preferred : options[0]
  })
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Mesmo padrão do PDF do treino: o Safari só abre o compartilhamento logo
  // depois do toque, e gerar leva alguns segundos. O PDF pronto espera o
  // segundo toque em vez de ser jogado fora.
  const [pronto, setPronto] = useState<File | null>(null)

  const sessions = useMemo(() => monthSessions(logs, detail.days, month), [logs, detail.days, month])
  const measures = useMemo(
    () => (assessmentsQuery.data ? monthMeasures(assessmentsQuery.data, month) : null),
    [assessmentsQuery.data, month]
  )
  const assessmentsReady = !assessmentsQuery.isPending
  const hasData = monthHasData(sessions, measures)
  const mes = monthName(month)

  const canShareFiles = (() => {
    if (typeof navigator === 'undefined') return false
    const nav = navigator as Navigator & { canShare?: (d?: ShareData) => boolean }
    try {
      return !!nav.canShare?.({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] })
    } catch {
      return false
    }
  })()

  const subjectName = subjectQuery.data?.full_name ?? ''
  const filename = `relatorio-${month}-${slug(subjectName) || 'aluno'}.pdf`

  async function buildPdf(): Promise<Blob> {
    const [{ generateMonthlyPdf }, { listProfileNames }, logoUrl] = await Promise.all([
      import('../reports/monthlyPdf'),
      import('../reports/audit'),
      loadOrgLogoDataUrl(organization?.logo_path),
    ])
    // Responsável pelo plano, no rodapé e na assinatura do recado, como no
    // PDF do treino. Falha ao ler o nome não impede o relatório.
    const evaluatorName = await listProfileNames([plan.evaluator_id])
      .then((m) => m[plan.evaluator_id] || null)
      .catch(() => null)
    const blob = await generateMonthlyPdf({
      orgName: organization?.name ?? '',
      subjectName,
      subjectLabel: subjectTermLabels(organization?.subject_term).singularCap,
      evaluatorName,
      logoUrl,
      accentColor: orgPdfAccent(organization),
      month,
      planName: plan.name,
      sessionsPerWeek,
      adherence: monthAdherence({
        month,
        startedOn,
        weeks: plan.weeks,
        sessionsPerWeek,
        completedDates: logs.filter(isCompletedLog).map((l) => l.performed_at),
        now,
      }),
      sessions,
      progressions: topMonthProgressions(history, month).map((p) => ({
        ...p,
        name: names[p.exerciseId] ?? 'Exercício',
      })),
      measures,
      message: message.trim() || null,
      now: new Date(),
    })
    trackEvent(organization?.id, 'relatorio_mensal_gerado')
    if (organization && user) {
      void logExport({
        orgId: organization.id,
        userId: user.id,
        action: 'PDF_REPORT',
        tableName: 'workout_plans',
        rowId: plan.id,
        subjectId: plan.subject_id,
      })
    }
    return blob
  }

  async function handleDownload() {
    setBusy(true)
    setError(null)
    try {
      downloadBlob(await buildPdf(), filename)
    } catch {
      setError('Não foi possível gerar o relatório. Tente novamente.')
    } finally {
      setBusy(false)
    }
  }

  async function share(file: File) {
    await navigator.share({ files: [file], title: `Relatório de ${mes}` })
  }

  async function handleShare() {
    setError(null)
    if (pronto) {
      try {
        await share(pronto)
        setPronto(null)
      } catch (e) {
        if (!(e instanceof DOMException && e.name === 'AbortError')) {
          setError('Não foi possível compartilhar o PDF. Você ainda pode baixá-lo e anexar manualmente.')
        }
      }
      return
    }
    setBusy(true)
    try {
      const file = new File([await buildPdf()], filename, { type: 'application/pdf' })
      try {
        await share(file)
      } catch (e) {
        if (e instanceof DOMException && e.name === 'NotAllowedError') {
          setPronto(file)
          return
        }
        throw e
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setError('Não foi possível compartilhar o PDF. Você ainda pode baixá-lo e anexar manualmente.')
      }
    } finally {
      setBusy(false)
    }
  }

  const disabled = busy || !assessmentsReady || subjectQuery.isPending || !hasData

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="monthly-report-month">Mês</Label>
        <select
          id="monthly-report-month"
          className={controlClass}
          value={month}
          disabled={busy}
          onChange={(e) => {
            setMonth(e.target.value)
            setPronto(null)
          }}
        >
          {options.map((m) => (
            <option key={m} value={m}>{capitalize(monthName(m))}</option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="monthly-report-message">Recado para o aluno (opcional)</Label>
        <textarea
          id="monthly-report-message"
          rows={3}
          maxLength={MESSAGE_MAX}
          className={controlClass}
          value={message}
          disabled={busy}
          placeholder="Ex.: Em dezembro vamos subir a carga do agachamento."
          onChange={(e) => {
            setMessage(e.target.value)
            setPronto(null)
          }}
        />
      </div>
      {!assessmentsReady || subjectQuery.isPending ? (
        <p className="text-xs text-muted-foreground">Carregando os dados do aluno...</p>
      ) : !hasData ? (
        <p className="text-xs text-muted-foreground">
          Nenhuma sessão concluída nem avaliação em {mes}. Escolha outro mês: o relatório não sai vazio.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {sessions.length} {sessions.length === 1 ? 'sessão concluída' : 'sessões concluídas'} em {mes}
          {measures ? ', com avaliação no mês' : ''}.
        </p>
      )}
      {assessmentsQuery.isError ? (
        <p className="text-xs text-muted-foreground">
          Não foi possível carregar as avaliações: o relatório sai sem a seção de medidas.
        </p>
      ) : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={disabled} onClick={() => void handleDownload()}>
          {busy ? 'Gerando...' : 'Baixar PDF'}
        </Button>
        {canShareFiles ? (
          <Button
            type="button"
            size="sm"
            variant={pronto ? 'default' : 'outline'}
            disabled={disabled && !pronto}
            onClick={() => void handleShare()}
          >
            {pronto ? 'Enviar PDF pronto' : 'Compartilhar PDF'}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
