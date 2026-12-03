import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PageTrail } from '../components/PageTrail'
import { useSubjectTrail } from '../lib/subjectTrail'
import { Bookmark, Pencil, Trash2, Copy, Share2, ClipboardList, ChevronDown, FileDown } from 'lucide-react'
import { useOrganization } from '../features/organization/context'
import { useAuth } from '../features/auth/context'
import { useSubject, useSubjects } from '../features/subjects/hooks'
import {
  useCreateWorkoutTemplate,
  useDeleteWorkoutPlan,
  useDuplicateWorkoutPlan,
  useExercises,
  useSetWorkoutPlanStatus,
  useWorkoutPlan,
} from '../features/workout/hooks'
import { editorPlanToTemplatePayload } from '../features/workout/templatesApi'
import { useAssessments } from '../features/assessment/hooks'
import { useSessions } from '../features/posture/hooks'
import type { WorkoutExerciseRow, WorkoutPlanDetail } from '../features/workout/api'
import {
  goalLabel,
  snapshotVolumeItems,
  type MovementPattern,
  type MuscleGroup,
  type VolumeSnapshot,
} from '../features/workout/volume'
import {
  duplicatePlanEditor,
  editorToSaveInput,
  planDetailToEditor,
  snapshotFromEditor,
  type ExerciseMeta,
} from '../features/workout/builder'
import { VolumeLandmarkPanel } from '../features/workout/VolumeLandmarkPanel'
import { ExerciseDemoLink } from '../features/workout/ExerciseDemoLink'
import { resolveExerciseVideo, videoOrSearch, type ExerciseVideo } from '../features/workout/demo'
import { GroupBlock } from '../features/workout/GroupBlock'
import { techniqueLabel, toRowBlocks } from '../features/workout/groups'
import { formatSetsReps } from '../features/workout/effective'
import { planShareText, whatsappUrl } from '../features/workout/share'
import { weekSessionLabels } from '../features/workout/progress'
import { downloadBlob } from '../features/reports/download'
import { logDataAction, logExport } from '../features/reports/audit'
import { loadOrgLogoDataUrl } from '../features/organization/logo'
import { orgPdfAccent } from '../features/organization/pdfAccent'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { controlClass } from '@/lib/ui'
import { normalizeDbError } from '../lib/errors'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { QueryError } from '../components/QueryError'
import { RecordMismatch } from '../components/RecordMismatch'
import { additionalPrimaryMuscles } from '../features/workout/exerciseMuscles'
import { subjectTermLabels } from '../lib/subjectTerm'
import { PageSkeleton } from '@/components/Skeleton'

function formatDate(iso: string | null): string | null {
  if (!iso) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

function fmtSets(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',')
}

// classes inteiras para o Tailwind enxergar
const DAY_COLUMNS: Record<number, string> = {
  2: 'lg:grid-cols-2',
  3: 'lg:grid-cols-2 xl:grid-cols-3',
}

const STATUS_LABELS: Record<string, string> = {
  draft: 'Rascunho',
  active: 'Ativo',
  archived: 'Arquivado',
}

function exerciseMeta(ex: WorkoutExerciseRow): string {
  const parts: string[] = []
  if (ex.rir != null) parts.push(`RIR ${fmtSets(ex.rir)}`)
  if (ex.rest_seconds != null) parts.push(`${ex.rest_seconds}s descanso`)
  if (ex.tempo) parts.push(`cadência ${ex.tempo}`)
  return parts.join(' · ')
}

export default function TreinoDetalhe() {
  const { id, planId } = useParams()
  const trail = useSubjectTrail(id)
  const query = useWorkoutPlan(planId)
  const subjectQuery = useSubject(id)
  const { organization } = useOrganization()
  const exercisesQuery = useExercises(organization?.id)
  const { user } = useAuth()
  const navigate = useNavigate()
  const deleteMut = useDeleteWorkoutPlan(id)
  const statusMut = useSetWorkoutPlanStatus(id, planId)
  const assessmentsQ = useAssessments(id)
  const sessionsQ = useSessions(id)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)
  // PDF gerado que o navegador não deixou compartilhar no mesmo toque.
  const [pdfPronto, setPdfPronto] = useState<File | null>(null)
  const [showDup, setShowDup] = useState(false)
  const [showSaveTemplate, setShowSaveTemplate] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [templateSaved, setTemplateSaved] = useState(false)
  const createTemplateMut = useCreateWorkoutTemplate(organization?.id)
  const [showShare, setShowShare] = useState(false)
  const [showMore, setShowMore] = useState(false)
  const [copied, setCopied] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const exerciseNames = useMemo(() => {
    const m: Record<string, string> = {}
    for (const e of exercisesQuery.data ?? []) m[e.id] = e.name
    return m
  }, [exercisesQuery.data])

  // exercise_id -> vídeo (o da organização, o do catálogo ou a busca): a mesma
  // resolução vai para a tela e para o PDF do aluno.
  const exerciseVideos = useMemo(() => {
    const m: Record<string, ExerciseVideo> = {}
    for (const e of exercisesQuery.data ?? []) m[e.id] = resolveExerciseVideo(e)
    return m
  }, [exercisesQuery.data])

  // meta por exercício pro recálculo de volume (inclui movementPattern, usado
  // pelo modo refinado do painel)
  const metaById = useMemo(
    () =>
      new Map<string, ExerciseMeta>(
        (exercisesQuery.data ?? []).map((e) => [
          e.id,
          {
            primaryMuscle: e.primary_muscle as MuscleGroup,
            additionalPrimaryMuscles: additionalPrimaryMuscles(e),
            secondaryMuscles: e.secondary_muscles as MuscleGroup[],
            movementPattern: e.movement_pattern as MovementPattern,
          },
        ])
      ),
    [exercisesQuery.data]
  )

  if (
    query.isPending ||
    subjectQuery.isPending ||
    exercisesQuery.isPending ||
    assessmentsQ.isPending ||
    sessionsQ.isPending
  ) {
    return <PageSkeleton label="Carregando" />
  }
  if (
    query.isError ||
    !query.data.plan ||
    subjectQuery.isError ||
    !subjectQuery.data ||
    exercisesQuery.isError ||
    assessmentsQ.isError ||
    sessionsQ.isError
  ) {
    return (
      <QueryError
        message="Não foi possível carregar todos os dados do plano. Ações e relatórios foram bloqueados."
        onRetry={() => void Promise.all([
          query.refetch(),
          subjectQuery.refetch(),
          exercisesQuery.refetch(),
          assessmentsQ.refetch(),
          sessionsQ.refetch(),
        ])}
      />
    )
  }

  if (query.data.plan.subject_id !== subjectQuery.data.id) {
    return <RecordMismatch what="Este plano" backTo={`/avaliados/${id}`} />
  }

  const { plan, days, exercises, overrides, weeks } = query.data
  const snapshot = plan.volume as VolumeSnapshot | null
  // volume recontado no método refinado (do plano carregado), pro toggle do painel
  const refinedSnapshot = snapshot
    ? snapshotFromEditor(planDetailToEditor(query.data), metaById, 'refined')
    : null
  const orderedDays = days.slice().sort((a, b) => a.position - b.position)
  const startsOn = formatDate(plan.starts_on)
  const schedule = weekSessionLabels(plan.weekly_schedule, orderedDays.map((d) => d.label))

  const srcAssessment = plan.source_assessment_id
    ? (assessmentsQ.data ?? []).find((a) => a.id === plan.source_assessment_id) ?? null
    : null
  const srcSession = plan.source_posture_session_id
    ? (sessionsQ.data ?? []).find((s) => s.id === plan.source_posture_session_id) ?? null
    : null
  const srcBodyFat =
    srcAssessment != null
      ? (srcAssessment.results as { bodyFatPct?: number } | null)?.bodyFatPct ?? null
      : null

  const exNameByWorkoutExerciseId = new Map(
    exercises.map((e) => [e.id, exerciseNames[e.exercise_id] ?? 'Exercício'])
  )
  const weekNumbers = [
    ...new Set([
      ...weeks.map((w) => w.week_number),
      ...overrides.map((o) => o.week_number),
    ]),
  ].sort((a, b) => a - b)

  const shareText = planShareText({
    orgName: organization?.name ?? '',
    plan,
    days,
    exercises,
    exerciseNames,
    // Sem os overrides, o texto do WhatsApp prescrevia a semana 1 para todas
    // as semanas — contradizendo o PDF do mesmo plano.
    overrides,
  })
  const pdfFilename = `treino-${plan.name.replace(/\s+/g, '-').toLowerCase()}.pdf`
  const canShareFiles = (() => {
    if (typeof navigator === 'undefined') return false
    const nav = navigator as Navigator & { canShare?: (d?: ShareData) => boolean }
    try {
      return !!nav.canShare?.({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] })
    } catch {
      return false
    }
  })()

  async function buildPdfBlob(): Promise<Blob> {
    const { generateWorkoutPdf } = await import('../features/reports/workoutPdf')
    const logoUrl = await loadOrgLogoDataUrl(organization?.logo_path)
    // Profissional responsável pela prescrição, impresso no rodapé.
    const { listProfileNames } = await import('../features/reports/audit')
    const evaluatorName = await listProfileNames([plan.evaluator_id])
      .then((m) => m[plan.evaluator_id] || null)
      .catch(() => null)
    return generateWorkoutPdf({
      orgName: organization?.name ?? '',
      subjectLabel: subjectTermLabels(organization?.subject_term).singularCap,
      subjectName: subjectQuery.data?.full_name ?? '',
      evaluatorName,
      logoUrl,
      accentColor: orgPdfAccent(organization),
      plan,
      days,
      exercises,
      weeks,
      overrides,
      exerciseNames,
      exerciseVideos,
      source:
        srcAssessment || srcSession
          ? {
              assessmentDate: srcAssessment ? srcAssessment.assessed_at : null,
              bodyFatPct: srcBodyFat,
              postureDate: srcSession ? srcSession.taken_at : null,
            }
          : undefined,
    })
  }

  function logPdf() {
    if (organization && user) {
      void logExport({
        orgId: organization.id,
        userId: user.id,
        action: 'PDF_REPORT',
        tableName: 'workout_plans',
        rowId: plan.id,
      })
    }
  }

  async function handlePdf() {
    setPdfBusy(true)
    setShareError(null)
    try {
      const blob = await buildPdfBlob()
      downloadBlob(blob, pdfFilename)
      logPdf()
    } catch {
      setShareError('Não foi possível gerar o PDF do treino. Tente novamente.')
    } finally {
      setPdfBusy(false)
    }
  }

  async function compartilharArquivo(file: File) {
    await navigator.share({ files: [file], title: plan.name, text: shareText })
    logPdf()
  }

  async function handleSharePdf() {
    setShareError(null)
    // Segundo toque: o PDF já está pronto e o compartilhamento sai no mesmo
    // gesto, que é o que o Safari exige.
    if (pdfPronto) {
      try {
        await compartilharArquivo(pdfPronto)
        setPdfPronto(null)
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          setShareError('Não foi possível compartilhar o PDF. Você ainda pode baixá-lo e anexar manualmente.')
        }
      }
      return
    }
    setPdfBusy(true)
    try {
      const blob = await buildPdfBlob()
      const file = new File([blob], pdfFilename, { type: 'application/pdf' })
      const nav = navigator as Navigator & { canShare?: (d?: ShareData) => boolean }
      if (nav.canShare?.({ files: [file] })) {
        try {
          await compartilharArquivo(file)
        } catch (error) {
          // O Safari só abre o compartilhamento logo depois do toque, e gerar o
          // PDF leva alguns segundos: a recusa vinha como erro, e o PDF pronto
          // era jogado fora. Agora ele espera o próximo toque.
          if (error instanceof DOMException && error.name === 'NotAllowedError') {
            setPdfPronto(file)
            return
          }
          throw error
        }
      } else {
        downloadBlob(blob, pdfFilename)
        logPdf()
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setShareError('Não foi possível compartilhar o PDF. Você ainda pode baixá-lo e anexar manualmente.')
      }
    } finally {
      setPdfBusy(false)
    }
  }

  function handleWhatsapp() {
    setShareError(null)
    if (organization) {
      void logDataAction({
        orgId: organization.id,
        action: 'SHARE_WHATSAPP',
        tableName: 'workout_plans',
        rowId: plan.id,
        subjectId: plan.subject_id,
      })
    }
  }

  async function handleDelete() {
    setConfirmDelete(false)
    try {
      await deleteMut.mutateAsync(plan.id)
      navigate(`/avaliados/${id}`)
    } catch {
      // erro exibido abaixo
    }
  }

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* Título em cima e ações embaixo, em qualquer largura. As seis ações
          somam quase 700 px: lado a lado, o nome do plano, o objetivo e a
          sequência ficavam espremidos numa coluna de uma palavra. */}
      <div className="flex flex-col gap-3">
        <div className="min-w-0">
          <PageTrail steps={trail} current={plan.name} />
          <h1 className="mt-2 text-xl font-semibold lg:text-2xl">{plan.name}</h1>
          <p className="text-sm text-muted-foreground">
            {goalLabel(plan.goal)} · {plan.weeks} {plan.weeks === 1 ? 'semana' : 'semanas'}
            {startsOn ? ` · início ${startsOn}` : ''}
          </p>
          {schedule.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              Sequência semanal: {schedule.join(' · ')} ({schedule.length}{' '}
              {schedule.length === 1 ? 'sessão' : 'sessões'})
            </p>
          ) : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
            <Badge variant={plan.status === 'active' ? 'success' : 'secondary'}>
              {STATUS_LABELS[plan.status] ?? plan.status}
            </Badge>
            {plan.status !== 'active' ? (
              <button
                onClick={() => statusMut.mutate('active')}
                disabled={statusMut.isPending}
                className="text-primary hover:underline"
              >
                Ativar
              </button>
            ) : null}
            {plan.status !== 'archived' ? (
              <button
                onClick={() => statusMut.mutate('archived')}
                disabled={statusMut.isPending}
                className="text-muted-foreground hover:underline"
              >
                Arquivar
              </button>
            ) : null}
            {plan.status !== 'draft' ? (
              <button
                onClick={() => statusMut.mutate('draft')}
                disabled={statusMut.isPending}
                className="text-muted-foreground hover:underline"
              >
                Voltar a rascunho
              </button>
            ) : null}
          </div>
        </div>
        {/* Quatro ações do dia a dia à vista; as de manutenção (duplicar,
            virar modelo, excluir) ficam atrás de "Mais". Sete botões iguais
            lado a lado não diziam qual era o caminho comum. */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm">
              <Link to={`/avaliados/${id}/treinos/${plan.id}/execucao`}>
                <ClipboardList /> Execução
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to={`/avaliados/${id}/treinos/${plan.id}/editar`}>
                <Pencil /> Editar
              </Link>
            </Button>
            <Button variant="outline" size="sm" aria-expanded={showShare} onClick={() => setShowShare((s) => !s)}>
              <Share2 /> Compartilhar
            </Button>
            <Button variant="outline" size="sm" onClick={handlePdf} disabled={pdfBusy}>
              <FileDown /> {pdfBusy ? 'Gerando...' : 'Baixar PDF'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={showMore}
              aria-controls="treino-mais-acoes"
              onClick={() => setShowMore((v) => !v)}
            >
              Mais <ChevronDown className={`transition-transform ${showMore ? 'rotate-180' : ''}`} />
            </Button>
          </div>
          {showMore ? (
            <div id="treino-mais-acoes" className="flex flex-wrap items-center gap-1 border-t pt-2">
              <Button variant="ghost" size="sm" onClick={() => setShowDup((s) => !s)}>
                <Copy /> Duplicar
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setTemplateName(plan.name)
                  setTemplateSaved(false)
                  setShowSaveTemplate((s) => !s)
                }}
              >
                <Bookmark /> Salvar como modelo
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setConfirmDelete(true)}
                disabled={deleteMut.isPending}
              >
                <Trash2 /> {deleteMut.isPending ? 'Excluindo...' : 'Excluir'}
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {shareError ? <p role="alert" className="text-sm text-destructive">{shareError}</p> : null}

      {deleteMut.error ? (
        <p role="alert" className="text-sm text-destructive">{normalizeDbError(deleteMut.error)}</p>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        title="Excluir plano de treino?"
        description="O plano, as divisões e o histórico de execução dele serão removidos. Esta ação é definitiva."
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />

      {showDup ? (
        <DuplicatePanel
          detail={query.data}
          orgId={organization?.id ?? ''}
          currentSubjectId={plan.subject_id}
          defaultName={`Cópia de ${plan.name}`}
          onClose={() => setShowDup(false)}
        />
      ) : null}

      {showSaveTemplate ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Salvar na biblioteca de modelos</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="template-name">Nome do modelo</Label>
              <Input
                id="template-name"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Ex.: Hipertrofia AB Iniciante"
              />
            </div>
            {createTemplateMut.error ? (
              <p role="alert" className="text-sm text-destructive">
                {normalizeDbError(createTemplateMut.error)}
              </p>
            ) : null}
            {templateSaved ? (
              <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400">
                Modelo salvo. Você pode aplicá-lo ao criar novos treinos ou gerenciar em{' '}
                <Link to="/modelos-treino" className="underline">
                  Modelos de treino
                </Link>
                .
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={createTemplateMut.isPending || !templateName.trim() || !organization?.id}
                onClick={async () => {
                  if (!organization?.id || !templateName.trim()) return
                  const editor = planDetailToEditor(query.data)
                  await createTemplateMut.mutateAsync({
                    orgId: organization.id,
                    name: templateName.trim(),
                    goal: editor.goal,
                    weeks: editor.weeks,
                    notes: editor.notes,
                    payload: editorPlanToTemplatePayload(editor),
                  })
                  setTemplateSaved(true)
                }}
              >
                {createTemplateMut.isPending ? 'Salvando...' : 'Salvar modelo'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setShowSaveTemplate(false)}>
                Fechar
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {showShare ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Compartilhar plano</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <label htmlFor="workout-share-text" className="sr-only">Resumo do plano para compartilhar</label>
            <textarea id="workout-share-text" readOnly rows={8} value={shareText} className={controlClass} />
            <p className="text-xs text-muted-foreground">
              Confira o conteúdo antes de enviar. Ao abrir o WhatsApp, estes dados passam a ser
              tratados também pelo serviço e pelo destinatário escolhidos.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm">
                <a
                  href={whatsappUrl(shareText, subjectQuery.data?.phone)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleWhatsapp}
                >
                  Enviar no WhatsApp
                </a>
              </Button>
              {canShareFiles ? (
                <Button size="sm" variant={pdfPronto ? 'default' : 'outline'} onClick={handleSharePdf} disabled={pdfBusy}>
                  {pdfBusy ? 'Gerando...' : pdfPronto ? 'Enviar PDF pronto' : 'Compartilhar PDF'}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(shareText)
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                  } catch {
                    setShareError('O navegador não permitiu copiar o texto. Selecione o resumo acima e copie manualmente.')
                  }
                }}
              >
                <span aria-live="polite">{copied ? 'Copiado!' : 'Copiar texto'}</span>
              </Button>
            </div>
            {pdfPronto ? (
              <p role="status" className="text-xs text-muted-foreground">
                O PDF ficou pronto. Toque em "Enviar PDF pronto" para escolher o app.
              </p>
            ) : null}
            {!canShareFiles ? (
              <p className="text-xs text-muted-foreground">
                O WhatsApp abre com o resumo pronto. Para anexar o PDF, baixe-o e anexe no WhatsApp
                Web; no celular, "Compartilhar PDF" usa o compartilhamento nativo.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {srcAssessment || srcSession ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Base da prescrição</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {srcAssessment ? (
              <div className="flex items-center justify-between gap-3">
                <span>
                  <span className="text-muted-foreground">Avaliação física: </span>
                  {formatDate(srcAssessment.assessed_at)}
                  {srcBodyFat != null ? ` · ${srcBodyFat.toFixed(1).replace('.', ',')}% gordura` : ''}
                </span>
                <Link
                  to={`/avaliados/${id}/avaliacoes/${srcAssessment.id}`}
                  className="shrink-0 text-xs text-primary hover:underline"
                >
                  ver
                </Link>
              </div>
            ) : null}
            {srcSession ? (
              <div className="flex items-center justify-between gap-3">
                <span>
                  <span className="text-muted-foreground">Avaliação postural: </span>
                  {formatDate(srcSession.taken_at)}
                </span>
                <Link
                  to={`/avaliados/${id}/postural/${srcSession.id}`}
                  className="shrink-0 text-xs text-primary hover:underline"
                >
                  ver
                </Link>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {snapshot ? (
        <VolumeLandmarkPanel
          items={snapshotVolumeItems(snapshot)}
          refinedItems={refinedSnapshot ? snapshotVolumeItems(refinedSnapshot) : undefined}
          typicalWeek={snapshot.typicalWeek}
        />
      ) : null}

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Divisões</h2>
        {/* No computador as divisões ficam lado a lado, até três por linha. */}
        <div className={`grid grid-cols-1 items-start gap-4 ${DAY_COLUMNS[Math.min(orderedDays.length, 3)] ?? ''}`}>
          {orderedDays.map((day) => {
            const rows = exercises
              .filter((e) => e.day_id === day.id)
              .slice()
              .sort((a, b) => a.position - b.position)
            return (
              <Card key={day.id}>
                <CardHeader>
                  <CardTitle className="text-base">
                    Treino {day.label}
                    {day.name ? <span className="text-muted-foreground"> · {day.name}</span> : null}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {toRowBlocks(rows).map((block) => {
                    const cartoes = block.items.map((ex, j) => {
                      const meta = exerciseMeta(ex)
                      const exName = exerciseNames[ex.exercise_id] ?? 'Exercício'
                      const tecnica = techniqueLabel(ex.technique)
                      return (
                        <div key={ex.id} className="flex flex-col border-b py-1 last:border-0 lg:py-2">
                          <div className="flex justify-between gap-3">
                            <span>
                              {block.start + j + 1}. {exName}
                              {tecnica ? (
                                <span className="ml-1.5 rounded bg-secondary px-1.5 py-0.5 text-xs font-medium text-secondary-foreground">
                                  {tecnica}
                                </span>
                              ) : null}
                            </span>
                            <span className="shrink-0 font-semibold tabular-nums">
                              {formatSetsReps(ex.sets, ex.reps)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            {meta ? <span className="text-xs text-muted-foreground">{meta}</span> : <span />}
                            <ExerciseDemoLink
                              name={exName}
                              video={exerciseVideos[ex.exercise_id] ?? videoOrSearch(null, exName)}
                            />
                          </div>
                          {ex.notes ? <p className="text-xs text-muted-foreground">{ex.notes}</p> : null}
                        </div>
                      )
                    })
                    return block.kind == null ? (
                      cartoes
                    ) : (
                      <GroupBlock key={block.key} kind={block.kind} size={block.items.length}>
                        {cartoes}
                      </GroupBlock>
                    )
                  })}
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>

      {weekNumbers.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-base font-semibold">Organização por semana</h2>
          <div className="rounded-md border bg-card text-sm">
            {weekNumbers.map((n) => {
              const meta = weeks.find((w) => w.week_number === n)
              const ovs = overrides.filter((o) => o.week_number === n)
              return (
                <div key={n} className="border-b px-4 py-2 last:border-0">
                  <div className="flex items-center gap-2">
                    <span>Semana {n}</span>
                    {meta?.label ? <span className="text-muted-foreground">— {meta.label}</span> : null}
                    {meta?.is_deload ? <Badge variant="secondary">Deload</Badge> : null}
                  </div>
                  {ovs.map((o) => (
                    <p key={o.id} className="text-xs text-muted-foreground">
                      · {exNameByWorkoutExerciseId.get(o.workout_exercise_id) ?? 'Exercício'}:{' '}
                      {o.is_skipped
                        ? 'não executar'
                        : [
                            o.sets != null ? `${o.sets} séries` : null,
                            o.reps != null ? `${o.reps} reps` : null,
                            o.rir != null ? `RIR ${fmtSets(o.rir)}` : null,
                            o.rest_seconds != null ? `${o.rest_seconds}s` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'ajuste'}
                    </p>
                  ))}
                </div>
              )
            })}
          </div>
        </section>
      ) : null}

      {plan.notes ? (
        <div className="text-sm">
          <span className="block text-xs text-muted-foreground">Observações</span>
          <p className="whitespace-pre-wrap">{plan.notes}</p>
        </div>
      ) : null}
    </div>
  )
}

function DuplicatePanel({
  detail,
  orgId,
  currentSubjectId,
  defaultName,
  onClose,
}: {
  detail: WorkoutPlanDetail
  orgId: string
  currentSubjectId: string
  defaultName: string
  onClose: () => void
}) {
  const navigate = useNavigate()
  const { organization } = useOrganization()
  const labels = subjectTermLabels(organization?.subject_term)
  const subjectsQ = useSubjects(orgId)
  const exercisesQ = useExercises(orgId)
  const dupMut = useDuplicateWorkoutPlan()
  // Uma identidade por destino (0053): repetir depois de uma resposta perdida
  // devolve a mesma cópia; trocar o aluno de destino é outra cópia.
  const copyIds = useRef(new Map<string, string>())
  const [name, setName] = useState(defaultName)
  const [targetSubjectId, setTargetSubjectId] = useState(currentSubjectId)
  const [error, setError] = useState<string | null>(null)

  const metaById = useMemo(
    () =>
      new Map<string, ExerciseMeta>(
        (exercisesQ.data ?? []).map((e) => [
          e.id,
          {
            primaryMuscle: e.primary_muscle as MuscleGroup,
            additionalPrimaryMuscles: additionalPrimaryMuscles(e),
            secondaryMuscles: e.secondary_muscles as MuscleGroup[],
          },
        ])
      ),
    [exercisesQ.data]
  )

  if (subjectsQ.isPending || exercisesQ.isPending) {
    return <PageSkeleton label="Carregando opções de duplicação" />
  }
  if (subjectsQ.isError || exercisesQ.isError) {
    return (
      <QueryError
        message={`Não foi possível carregar ${labels.plural} ou exercícios. A duplicação foi bloqueada.`}
        onRetry={() => void Promise.all([subjectsQ.refetch(), exercisesQ.refetch()])}
      />
    )
  }

  async function confirm() {
    setError(null)
    if (!name.trim()) return setError('Informe o nome do novo plano.')
    if (!orgId) return setError('Organização não carregada.')
    const keepSources = targetSubjectId === currentSubjectId
    const editor = duplicatePlanEditor(detail, { name: name.trim(), keepSources })
    const snapshot = snapshotFromEditor(editor, metaById)
    const save = editorToSaveInput(editor, { orgId, subjectId: targetSubjectId }, snapshot)
    let id = copyIds.current.get(targetSubjectId)
    if (!id) {
      id = crypto.randomUUID()
      copyIds.current.set(targetSubjectId, id)
    }
    try {
      const created = await dupMut.mutateAsync({ ...save, id })
      navigate(`/avaliados/${targetSubjectId}/treinos/${created.id}`)
    } catch (e) {
      setError(normalizeDbError(e))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Duplicar plano</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="duplicate-plan-name">Nome do novo plano</Label>
          <Input id="duplicate-plan-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="duplicate-plan-subject">Para qual {labels.singular}</Label>
          <select
            id="duplicate-plan-subject"
            className={controlClass}
            value={targetSubjectId}
            onChange={(e) => setTargetSubjectId(e.target.value)}
          >
            {(subjectsQ.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
                {s.id === currentSubjectId ? ' (este)' : ''}
              </option>
            ))}
          </select>
          {targetSubjectId !== currentSubjectId ? (
            <p className="text-xs text-muted-foreground">
              A avaliação/postura de origem não é copiada para outra pessoa.
            </p>
          ) : null}
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button size="sm" onClick={confirm} disabled={dupMut.isPending}>
            {dupMut.isPending ? 'Duplicando...' : 'Duplicar'}
          </Button>
          <Button size="sm" variant="outline" onClick={onClose} disabled={dupMut.isPending}>
            Cancelar
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
