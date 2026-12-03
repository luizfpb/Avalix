import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PageTrail } from '../components/PageTrail'
import { useSubjectTrail } from '../lib/subjectTrail'
import { Pill, Pencil, Trash2 } from 'lucide-react'
import { useAssessment, useAssessments, useDeleteAssessment } from '../features/assessment/hooks'
import { useSubject } from '../features/subjects/hooks'
import { useOrganization } from '../features/organization/context'
import { useAuth } from '../features/auth/context'
import { downloadBlob } from '../features/reports/download'
import { logExport } from '../features/reports/audit'
import { loadOrgLogoDataUrl } from '../features/organization/logo'
import { orgPdfAccent } from '../features/organization/pdfAccent'
import { listSubjectCircumferences } from '../features/assessment/api'
import { sortAssessmentsChronologically } from '../features/assessment/timeline'
import { protocolLabel } from '../features/assessment/protocols'
import { computeBmi, bmiCategory } from '../features/assessment/bmi'
import { classifyBodyFat } from '../features/assessment/bodyFat'
import { adultReferenceApplies, assessmentAgeYears } from '../features/assessment/adultReference'
import { SKINFOLD_LABELS, circumferenceLabel } from '../features/assessment/sites'
import type { AssessmentResultSnapshot } from '../features/assessment/result'
import type { SkinfoldSite } from '../features/assessment/protocols'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'
import { CopyPromptButton } from '../features/prompts/CopyPromptButton'
import { buildAssessmentPrompt } from '../features/prompts'
import { normalizeDbError } from '../lib/errors'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { QueryError } from '../components/QueryError'
import { subjectTermLabels } from '../lib/subjectTerm'
import { PageSkeleton } from '@/components/Skeleton'

function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className="block text-base font-semibold tabular-nums lg:text-xl">{value}</span>
    </div>
  )
}

export default function AvaliacaoDetalhe() {
  const { id, assessmentId } = useParams()
  const trail = useSubjectTrail(id)
  const query = useAssessment(assessmentId)
  const subjectQuery = useSubject(id)
  const assessmentsQuery = useAssessments(id)
  const { organization } = useOrganization()
  const { user } = useAuth()
  const navigate = useNavigate()
  const deleteMut = useDeleteAssessment(id)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (query.isPending || subjectQuery.isPending || assessmentsQuery.isPending) {
    return <PageSkeleton label="Carregando" />
  }
  if (
    query.isError ||
    !query.data.assessment ||
    subjectQuery.isError ||
    !subjectQuery.data ||
    query.data.assessment.subject_id !== subjectQuery.data.id ||
    assessmentsQuery.isError
  ) {
    return (
      <QueryError
        message="Não foi possível carregar todos os dados da avaliação. O relatório foi bloqueado."
        onRetry={() => void Promise.all([
          query.refetch(),
          subjectQuery.refetch(),
          assessmentsQuery.refetch(),
        ])}
      />
    )
  }

  const { assessment, skinfolds, circumferences } = query.data
  const result = assessment.results as AssessmentResultSnapshot | null
  // IMC vem das colunas peso/altura da própria avaliação, então existe mesmo
  // nas avaliações sem protocolo de composição corporal.
  const bmi = computeBmi(assessment.weight_kg, assessment.height_cm)
  const ageYears = assessmentAgeYears(
    result?.inputs?.ageYears, subjectQuery.data.birth_date, assessment.assessed_at
  )
  const bmiCat = bmiCategory(bmi, ageYears)

  async function handlePdf() {
    setPdfBusy(true)
    setPdfError(null)
    try {
      const { generateAssessmentPdf } = await import('../features/reports/assessmentPdf')
      const history = sortAssessmentsChronologically(assessmentsQuery.data ?? [])
        .map((x) => {
          const rr = x.results as AssessmentResultSnapshot | null
          const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(x.assessed_at)
          return {
            date: m ? `${m[3]}/${m[2]}` : x.assessed_at,
            protocolId: x.protocol_id,
            weightKg: x.weight_kg ?? null,
            bmi: x.weight_kg && x.height_cm ? computeBmi(x.weight_kg, x.height_cm) : null,
            bodyFatPct: rr?.bodyFatPct ?? null,
            leanMassKg: rr?.leanMassKg ?? null,
            fatMassKg: rr?.fatMassKg ?? null,
            warnings: rr?.warnings,
            assessedAt: x.assessed_at,
          }
        })
      const logoUrl = await loadOrgLogoDataUrl(organization?.logo_path)
      const circumferenceHistory = await listSubjectCircumferences(assessment.subject_id)
      // Quem assina o laudo. O dado já existia (assessments.evaluator_id) e só
      // não chegava ao papel — documento de saúde sem responsável identificado
      // não é documento profissional.
      const { listProfileNames } = await import('../features/reports/audit')
      const evaluatorName = await listProfileNames([assessment.evaluator_id])
        .then((m) => m[assessment.evaluator_id] || null)
        .catch(() => null)
      const blob = await generateAssessmentPdf({
        orgName: organization?.name ?? '',
        subjectLabel: subjectTermLabels(organization?.subject_term).singularCap,
        subjectName: subjectQuery.data?.full_name ?? '',
        evaluatorName,
        logoUrl,
        accentColor: orgPdfAccent(organization),
        assessment,
        skinfolds,
        circumferences,
        history,
        circumferenceHistory,
        ageYears,
      })
      downloadBlob(blob, `avaliacao-${assessment.assessed_at}.pdf`)
      if (organization && user) {
        void logExport({
          orgId: organization.id,
          userId: user.id,
          action: 'PDF_REPORT',
          tableName: 'assessments',
          rowId: assessment.id,
        })
      }
    } catch {
      setPdfError('Não foi possível gerar o PDF da avaliação. Tente novamente.')
    } finally {
      setPdfBusy(false)
    }
  }

  async function handleDelete() {
    setConfirmDelete(false)
    try {
      await deleteMut.mutateAsync(assessment.id)
      navigate(`/avaliados/${id}`)
    } catch {
      // erro exibido abaixo
    }
  }

  return (
    <div className="max-w-6xl space-y-6 lg:space-y-8">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <PageTrail steps={trail} current={`Avaliação de ${formatDate(assessment.assessed_at)}`} />
          <h1 className="mt-2 text-xl font-semibold lg:text-2xl">
            Avaliação de {formatDate(assessment.assessed_at)}
          </h1>
          <p className="text-sm text-muted-foreground">
            {protocolLabel(assessment.protocol_id)} · {String(assessment.weight_kg).replace('.', ',')} kg ·{' '}
            {assessment.height_cm} cm
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
          <Button asChild variant="outline" size="sm">
            <Link to={`/avaliados/${id}/avaliacoes/${assessment.id}/editar`}>
              <Pencil /> Editar
            </Link>
          </Button>
          <Button variant="outline" size="sm" onClick={handlePdf} disabled={pdfBusy}>
            {pdfBusy ? 'Gerando...' : 'Baixar PDF'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="text-destructive"
            onClick={() => setConfirmDelete(true)}
            disabled={deleteMut.isPending}
          >
            <Trash2 /> {deleteMut.isPending ? 'Excluindo...' : 'Excluir'}
          </Button>
        </div>
      </div>

      {pdfError ? <p role="alert" className="text-sm text-destructive">{pdfError}</p> : null}

      {deleteMut.error ? (
        <p role="alert" className="text-sm text-destructive">{normalizeDbError(deleteMut.error)}</p>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        title="Excluir avaliação?"
        description="A avaliação e as medidas dela serão removidas. Esta ação é definitiva."
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />

      <CopyPromptButton
        label="Copiar prompt de parecer"
        build={() =>
          buildAssessmentPrompt({
            subject: {
              fullName: subjectQuery.data?.full_name,
              birthDate: subjectQuery.data?.birth_date,
              sex: subjectQuery.data?.sex,
            },
            point: {
              assessedAt: assessment.assessed_at,
              protocolId: assessment.protocol_id,
              engineVersion: assessment.engine_version,
              weightKg: assessment.weight_kg,
              heightCm: assessment.height_cm,
              results: result,
              circumferences: circumferences.map((c) => ({ site: c.site, valueCm: c.value_cm })),
            },
            // as tres afericoes por ponto, nao a media: a amplitude entre elas
            // e o unico sinal de reprodutibilidade que o material carrega
            skinfolds: skinfolds.map((sf) => ({
              site: sf.site,
              readings: [sf.reading_1, sf.reading_2, sf.reading_3].filter(
                (v): v is number => v != null
              ),
            })),
            medications: assessment.medications,
            notes: assessment.notes,
          })
        }
        onCopied={() => {
          if (!organization) return
          void logExport({
            orgId: organization.id,
            userId: user?.id,
            action: 'AI_SUMMARY',
            tableName: 'assessments',
            rowId: assessment.id,
          })
        }}
      />

      {/* Computador: resultado e IMC à esquerda, medidas à direita. No celular
          segue tudo numa coluna, na mesma ordem. */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] xl:items-start">
        <div className="min-w-0 space-y-6">
          {result ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Resultado</CardTitle>
                <CardDescription>motor {result.engineVersion}</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {result.warnings?.length ? (
                  <div className="col-span-2 space-y-2 sm:col-span-4">
                    {result.warnings.map((warning) => (
                      <p key={warning.code} role="status" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">{warning.message}</p>
                    ))}
                  </div>
                ) : null}
                <Stat label="% Gordura" value={`${result.bodyFatPct.toFixed(1).replace('.', ',')}%`} />
                {result.bodyDensity != null ? (
                  <Stat label="Densidade" value={result.bodyDensity.toFixed(4).replace('.', ',')} />
                ) : null}
                <Stat label="Massa gorda" value={`${result.fatMassKg.toFixed(1).replace('.', ',')} kg`} />
                <Stat label="Massa magra" value={`${result.leanMassKg.toFixed(1).replace('.', ',')} kg`} />
                {(() => {
                  const cat = classifyBodyFat(result.inputs.sex, result.bodyFatPct, ageYears)
                  return (
                    <p className="col-span-2 text-xs sm:col-span-4">
                      <span className="text-muted-foreground">Classificação: </span>
                      <span
                        className={
                          cat.tone === 'none'
                            ? 'text-muted-foreground'
                            : cat.tone === 'normal'
                              ? 'font-medium'
                              : 'font-medium text-amber-600'
                        }
                      >
                        {cat.label}
                      </span>
                      <span className="text-muted-foreground">
                        {adultReferenceApplies(ageYears)
                          ? ' · referência ACE por sexo'
                          : ' · as faixas ACE são para adultos'}
                      </span>
                    </p>
                  )
                })()}
                {result.conversions ? (
                  <p className="col-span-2 text-xs text-muted-foreground sm:col-span-4">
                    Siri {result.conversions.siri.toFixed(1).replace('.', ',')}% · Brozek{' '}
                    {result.conversions.brozek.toFixed(1).replace('.', ',')}% (principal: Siri)
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">IMC</CardTitle>
              <CardDescription>Índice de massa corporal · referência OMS</CardDescription>
            </CardHeader>
            <CardContent className="flex items-baseline gap-3">
              <span className="text-2xl font-semibold">{bmi.toFixed(1).replace('.', ',')}</span>
              <span
                className={
                  bmiCat.tone === 'warn'
                    ? 'text-sm font-medium text-amber-600'
                    : 'text-sm text-muted-foreground'
                }
              >
                {bmiCat.label}
              </span>
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          {skinfolds.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Dobras cutâneas (mm)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                {skinfolds.map((s) => {
                  const vals = [s.reading_1, s.reading_2, s.reading_3].filter(
                    (v): v is number => v != null
                  )
                  const mean = vals.reduce((a, b) => a + b, 0) / vals.length
                  return (
                    <div key={s.id} className="flex justify-between gap-3">
                      <span className="text-muted-foreground">
                        {SKINFOLD_LABELS[s.site as SkinfoldSite] ?? s.site}
                      </span>
                      <span>
                        {vals.map((v) => String(v).replace('.', ',')).join(' / ')} <span className="text-muted-foreground">(méd {mean.toFixed(1).replace('.', ',')})</span>
                      </span>
                    </div>
                  )
                })}
              </CardContent>
            </Card>
          ) : null}

          {circumferences.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Circunferências (cm)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                {circumferences.map((c) => (
                  <div key={c.id} className="flex justify-between gap-3">
                    <span className="text-muted-foreground">{circumferenceLabel(c.site)}</span>
                    <span>{c.value_cm}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {/* Só aparece em avaliação registrada antes de agosto/2026: o campo saiu
              deste formulário e virou pergunta obrigatória da anamnese. O que já
              foi coletado continua visível aqui e no laudo — apagar da tela dado de
              saúde que está gravado seria pior do que a duplicidade que existiu. */}
          {assessment.medications ? (
            <div className="rounded-md border border-amber-300 bg-amber-50/60 p-3 dark:border-amber-400/30 dark:bg-amber-400/10">
              <p className="flex items-center gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-300">
                <Pill className="size-4" /> Medicamentos em uso
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-amber-900 dark:text-amber-100">
                {assessment.medications}
              </p>
              <p className="mt-2 text-xs text-amber-700/80 dark:text-amber-300/70">
                Registrado nesta avaliação antes de os medicamentos passarem para a anamnese.
              </p>
            </div>
          ) : null}

          {assessment.notes ? (
            <div className="text-sm">
              <span className="block text-xs text-muted-foreground">Observações</span>
              <p className="whitespace-pre-wrap">{assessment.notes}</p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
