import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { MessageCircle, Sparkles, UserPlus } from 'lucide-react'
import { useAuth } from '../features/auth/context'
import { useOrganization } from '../features/organization/context'
import { useSubjects } from '../features/subjects/hooks'
import { getSubject } from '../features/subjects/api'
import { normalizeDbError } from '../lib/errors'
import { buildWhatsAppHref } from '../lib/phone'
import { usePendingIntakes } from '../features/anamnesis/intakeHooks'
import { useUpcomingAppointments } from '../features/appointments/hooks'
import { useLastAssessmentBySubject } from '../features/assessment/hooks'
import {
  useOrgActivePlans,
  useOrgRecentLogs,
  useOrgWorkoutLogSummary,
} from '../features/workout/hooks'
import { feelOption } from '../features/workout/feel'
import {
  buildCarteira,
  LOW_ADHERENCE_RATIO,
  QUIET_DAYS,
  semanaDaCarteira,
  type CarteiraRow,
} from '../features/workout/carteira'
import { relativeDayLabel } from '../lib/reminders'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Initials } from '../components/Initials'
import { subjectTermLabels } from '../lib/subjectTerm'
import { QueryError } from '../components/QueryError'
import { Ruler } from '../components/Ruler'
import { ListSkeleton } from '../components/Skeleton'
import { FirstSteps } from '../features/activation/FirstSteps'
import { useClock } from '../lib/useClock'

type Filtro = 'todos' | 'reavaliar' | 'sem-treino' | 'adesao'

// A lista mostra só quem precisa de ação; sem a contagem, quem tem 3 alunos e
// vê 1 nome na lista acha que os outros 2 sumiram.
function ativosLabel(n: number, labels: { singular: string; plural: string }): string {
  return n === 1 ? `1 ${labels.singular} ativo` : `${n} ${labels.plural} ativos`
}

function lowAdherence(row: CarteiraRow): boolean {
  return row.adherencePct != null && row.adherencePct < LOW_ADHERENCE_RATIO
}

// Os números que ficavam no topo viraram filtros da própria lista: contar
// quem precisa de reavaliação sem levar a essas pessoas não ajudava a agir.
const FILTROS: {
  id: Filtro
  label: string
  title?: string
  match: (row: CarteiraRow) => boolean
}[] = [
  { id: 'todos', label: 'Todos', match: () => true },
  { id: 'reavaliar', label: 'Reavaliar', match: (row) => row.reassessDue },
  {
    id: 'sem-treino',
    label: 'Sem treino recente',
    title: `Plano ativo sem treino registrado há ${QUIET_DAYS} dias ou mais`,
    match: (row) => row.quiet,
  },
  { id: 'adesao', label: 'Baixa adesão', match: lowAdherence },
]

export default function Dashboard() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { organization } = useOrganization()
  const orgId = organization?.id
  const labels = subjectTermLabels(organization?.subject_term)
  const subjectsQ = useSubjects(orgId)
  const { data: subjects, isPending } = subjectsQ
  const isEmpty = !isPending && (subjects?.length ?? 0) === 0
  const [creatingDemo, setCreatingDemo] = useState(false)
  const [demoError, setDemoError] = useState<string | null>(null)

  async function handleCreateDemo() {
    if (!orgId || !user?.id || creatingDemo) return
    setCreatingDemo(true)
    setDemoError(null)
    try {
      const { createDemoSubject } = await import('../features/subjects/demoSubject')
      const demo = await createDemoSubject({
        orgId,
        orgName: organization?.name ?? null,
        userId: user.id,
        now,
      })
      await Promise.all([
        subjectsQ.refetch(),
        lastAssessQ.refetch(),
        plansQ.refetch(),
        logsQ.refetch(),
      ])
      navigate(`/avaliados/${demo.id}`)
    } catch (err) {
      setDemoError(normalizeDbError(err))
    } finally {
      setCreatingDemo(false)
    }
  }

  const intakesQ = usePendingIntakes(orgId)
  const pendingIntakes = intakesQ.data ?? []
  const now = useClock()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const appointmentWindow = useMemo(() => {
    const end = new Date(todayStart)
    end.setDate(end.getDate() + 7)
    return { startsAt: new Date(todayStart).toISOString(), endsAt: end.toISOString() }
  }, [todayStart])
  const apptsQ = useUpcomingAppointments(
    orgId,
    appointmentWindow.startsAt,
    appointmentWindow.endsAt
  )
  const lastAssessQ = useLastAssessmentBySubject(orgId)
  const plansQ = useOrgActivePlans(orgId)
  const logsQ = useOrgWorkoutLogSummary(orgId)
  const upcoming = (apptsQ.data ?? []).filter(appointment => new Date(appointment.starts_at).getTime() >= now.getTime())
  const rows = useMemo(
    () =>
      buildCarteira({
        subjects: subjects ?? [],
        lastAssessment: lastAssessQ.data ?? {},
        activePlans: plansQ.data ?? [],
        logSummary: logsQ.data ?? {},
        now,
      }),
    [subjects, lastAssessQ.data, plansQ.data, logsQ.data, now]
  )
  const attentionRows = rows.filter((row) => row.attention > 0)
  const semana = useMemo(
    () =>
      semanaDaCarteira({
        activePlans: plansQ.data ?? [],
        logSummary: logsQ.data ?? {},
        now,
      }),
    [plansQ.data, logsQ.data, now]
  )
  const semanaDesdeLabel = `desde segunda, ${semana.desde.slice(8, 10)}/${semana.desde.slice(5, 7)}`
  // Lista secundária: se falhar, some sem derrubar o resto do Início.
  const recentLogs = useOrgRecentLogs(orgId).data ?? []

  async function handleOpenWhatsApp(row: CarteiraRow) {
    const firstName = row.name.trim().split(/\s+/)[0] || row.name
    const msg = row.reassessDue
      ? `Olá, ${firstName}! Já está na hora de fazermos sua reavaliação física para acompanhar a sua evolução. Qual dia e horário ficam bons para você?`
      : `Olá, ${firstName}! Tudo bem? Vi aqui que seus últimos treinos ficaram sem registro. Precisa de algum ajuste no plano?`
    let phone: string | null | undefined = null
    try {
      const full = await getSubject(row.subjectId)
      phone = full?.phone
    } catch {
      // fallback sem número: o WhatsApp abre com a mensagem pronta para escolher o contato
    }
    const href = buildWhatsAppHref(phone, msg) ?? `https://wa.me/?text=${encodeURIComponent(msg)}`
    window.open(href, '_blank', 'noopener,noreferrer')
  }
  // O painel mostra os primeiros e dizia quantos faltavam, sem caminho nenhum
  // para eles: quem precisava agir tinha de voltar à lista geral e procurar de
  // novo quem já estava sinalizado aqui. A lista já está toda em memória.
  const [verTodasPendencias, setVerTodasPendencias] = useState(false)
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const contagem = (f: (typeof FILTROS)[number]) => attentionRows.filter(f.match).length
  const filtrosComItens = FILTROS.filter((f) => f.id !== 'todos' && contagem(f) > 0)
  const escolhido = FILTROS.find((f) => f.id === filtro)
  // O filtro escolhido pode esvaziar quando os dados mudam; aí volta a "Todos".
  const filtroAtivo = escolhido && contagem(escolhido) > 0 ? escolhido : FILTROS[0]
  const visiveis = attentionRows.filter(filtroAtivo.match)
  const emDia = rows.length - attentionRows.length
  const attentionPending =
    subjectsQ.isPending || lastAssessQ.isPending || plansQ.isPending || logsQ.isPending
  const todayLabel = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(now)
  const hasLoadError =
    subjectsQ.isError ||
    intakesQ.isError ||
    lastAssessQ.isError ||
    plansQ.isError ||
    logsQ.isError

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Início</h1>
          <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">
            {todayLabel}
            {!attentionPending && !hasLoadError && !isEmpty ? ` · ${ativosLabel(rows.length, labels)}` : ''}
          </p>
        </div>
        <Button asChild className="self-start sm:self-auto">
          <Link to="/avaliados/novo">
            <UserPlus /> Cadastrar {labels.singular}
          </Link>
        </Button>
      </header>

      {hasLoadError ? (
        <QueryError
          message="Não foi possível carregar o resumo. Os números abaixo foram ocultados para não mostrar dados incompletos."
          onRetry={() => {
            void Promise.all([
              subjectsQ.refetch(),
              intakesQ.refetch(),
              lastAssessQ.refetch(),
              plansQ.refetch(),
              logsQ.refetch(),
            ])
          }}
        />
      ) : isEmpty ? (
        <Card>
          <CardContent>
            <h2 className="text-base font-semibold">Comece pelo primeiro {labels.singular}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Cadastre os dados básicos; depois o Avalix orienta consentimento, anamnese e avaliação.
              Se preferir conhecer o app primeiro, crie um {labels.singular} de exemplo já com
              anamnese, duas avaliações físicas, testes e treino pronto.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link to="/avaliados/novo">
                  <UserPlus /> Cadastrar primeiro {labels.singular}
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={creatingDemo}
                onClick={() => void handleCreateDemo()}
              >
                <Sparkles />
                {creatingDemo
                  ? `Criando ${labels.singular} de exemplo...`
                  : `Explorar com ${labels.singular} de exemplo`}
              </Button>
            </div>
            {demoError ? (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {demoError}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {!hasLoadError && pendingIntakes.length > 0 ? (
        <div className="flex flex-col gap-3 rounded-lg border border-warning/30 bg-warning/[0.06] px-4 py-3.5 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              {pendingIntakes.length}{' '}
              {pendingIntakes.length === 1 ? 'anamnese aguarda' : 'anamneses aguardam'} sua revisão
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              As respostas já chegaram. Revise antes de seguir com o atendimento.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {pendingIntakes.slice(0, 3).map((p) => (
              <Button key={p.id} asChild variant="outline" size="sm">
                <Link
                  to={
                    p.subject_id
                      ? `/avaliados/${p.subject_id}/anamnese/intake/${p.id}`
                      : `/avaliados/intake/${p.id}`
                  }
                >
                  {p.subject_name ?? 'Abrir resposta'}
                </Link>
              </Button>
            ))}
            {pendingIntakes.length > 3 ? (
              <span className="self-center text-sm font-medium text-warning">
                +{pendingIntakes.length - 3}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {!hasLoadError && !isEmpty && orgId ? (
        <FirstSteps orgId={orgId} firstSubjectId={rows[0]?.subjectId ?? null} labels={labels} />
      ) : null}

      {!hasLoadError ? (
        // Duas colunas no computador (o que pede ação à esquerda, a semana e a
        // agenda à direita); no celular uma coluna só, com a semana no topo. Os
        // blocos de cada coluna viram itens soltos no celular (display:
        // contents) para a ordem poder mudar sem duplicar marcação.
        <div className="flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-x-14 xl:grid-cols-[minmax(0,1fr)_23rem]">
          <div className="contents lg:block lg:space-y-12">
            <section aria-labelledby="atencao-titulo" className="order-2">
              <SectionHead id="atencao-titulo" title="Precisam de atenção">
                <Link to="/avaliados" className={SECTION_LINK}>
                  Ver {labels.plural}
                </Link>
              </SectionHead>
              {!attentionPending && filtrosComItens.length > 1 ? (
                <div
                    className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
                    role="group"
                    aria-label="Filtrar a lista"
                  >
                  {FILTROS.filter((f) => f.id === 'todos' || contagem(f) > 0).map((f) => {
                    const ativo = f.id === filtroAtivo.id
                    return (
                      <button
                        key={f.id}
                        type="button"
                        title={f.title}
                        aria-pressed={ativo}
                        onClick={() => {
                          setFiltro(f.id)
                          setVerTodasPendencias(false)
                        }}
                        className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none ${
                          ativo
                            ? 'border-foreground bg-foreground text-background'
                            : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                        }`}
                      >
                        {f.label}
                        <span className={`tabular-nums ${ativo ? 'opacity-70' : ''}`}>{contagem(f)}</span>
                      </button>
                    )
                  })}
                </div>
              ) : null}

              {attentionPending ? (
                <ListSkeleton label="Carregando acompanhamentos" />
              ) : attentionRows.length === 0 ? (
                <div className="pt-1 pb-2">
                  <p className="text-sm font-medium">Acompanhamentos em dia</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {rows.length === 1 ? `O ${labels.singular} ativo está em dia. ` : ''}
                    {rows.length > 1 ? `Os ${rows.length} ${labels.plural} ativos estão em dia. ` : ''}
                    Nenhuma reavaliação, ausência recente ou baixa adesão exige ação agora.
                  </p>
                </div>
              ) : (
                <ul className="mt-2 divide-y" aria-label={`${labels.pluralCap} que precisam de atenção`}>
                  {(verTodasPendencias ? visiveis : visiveis.slice(0, 5)).map((row) => (
                    <li key={row.subjectId} className="flex items-start gap-3 py-3">
                      <Link
                        to={`/avaliados/${row.subjectId}`}
                        className="group flex min-w-0 flex-1 items-start gap-3 rounded-md focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
                      >
                        <Initials name={row.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium group-hover:underline">
                            {row.name}
                          </span>
                          <span className="mt-0.5 block truncate text-sm text-muted-foreground">
                            {row.planName ? `Plano ativo · ${row.planName}` : 'Sem plano ativo'}
                          </span>
                          <span className="mt-2 flex flex-wrap gap-1.5">
                            {row.reassessDue ? <Badge variant="warn">Reavaliar</Badge> : null}
                            {row.quiet ? <Badge variant="warn">Sem treino recente</Badge> : null}
                            {lowAdherence(row) ? (
                              <Badge variant="warn">
                                {Math.round((row.adherencePct ?? 0) * 100)}% de adesão
                              </Badge>
                            ) : null}
                          </span>
                        </span>
                      </Link>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Enviar mensagem no WhatsApp para ${row.name}`}
                          title="Enviar mensagem pronta no WhatsApp"
                          onClick={() => void handleOpenWhatsApp(row)}
                        >
                          <MessageCircle />
                          <span className="hidden sm:inline">WhatsApp</span>
                        </Button>
                        {row.planId ? (
                          <Button asChild variant="outline" size="sm">
                            <Link to={`/avaliados/${row.subjectId}/treinos/${row.planId}/execucao`}>
                              Execução
                            </Link>
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!attentionPending && visiveis.length > 5 ? (
                <div className="border-t pt-3">
                  <button
                    type="button"
                    onClick={() => setVerTodasPendencias((v) => !v)}
                    aria-expanded={verTodasPendencias}
                    className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    {verTodasPendencias ? 'Mostrar só os primeiros' : `Ver todos os ${visiveis.length}`}
                  </button>
                </div>
              ) : null}
              {!attentionPending && attentionRows.length > 0 && emDia > 0 ? (
                <p className="border-t pt-3 text-sm text-muted-foreground">
                  {emDia === 1
                    ? `O outro ${labels.singular} ativo está em dia.`
                    : `Os outros ${emDia} ${labels.plural} ativos estão em dia.`}
                </p>
              ) : null}
            </section>

            {recentLogs.length > 0 ? (
              <section aria-labelledby="ultimos-titulo" className="order-4">
                <SectionHead id="ultimos-titulo" title="Últimos treinos" />
                <ul className="divide-y" aria-label="Últimos treinos registrados">
                  {recentLogs.map((log) => {
                    // "Normal" em toda linha vira ruído: só aparece o que destoa.
                    const feel = log.feel === 2 ? null : feelOption(log.feel)
                    return (
                      <li key={log.id}>
                        <Link
                          to={`/avaliados/${log.subjectId}/treinos/${log.planId}/execucao`}
                          className="group flex items-center gap-3 py-3 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
                        >
                          <Initials name={log.subjectName} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium group-hover:underline">
                              {log.subjectName}
                            </span>
                            <span className="mt-0.5 block truncate text-sm text-muted-foreground">
                              {log.dayLabel ? `Treino ${log.dayLabel}` : 'Treino'}
                              {log.source === 'trainer' ? ' · registrado por você' : ''}
                            </span>
                          </span>
                          <span className="shrink-0 text-right text-sm">
                            <span className="block text-muted-foreground">
                              {relativeDayLabel(log.performedAt, now)}
                            </span>
                            {feel ? (
                              <span
                                className={`mt-0.5 inline-flex items-center gap-1 ${log.feel === 1 ? 'text-warning' : 'text-muted-foreground'}`}
                              >
                                <feel.icon aria-hidden className="size-3.5" />
                                {feel.label}
                              </span>
                            ) : null}
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ) : null}
          </div>

          <div className="contents lg:block lg:space-y-12">
            {semana.previstos > 0 ? (
              <section aria-labelledby="semana-titulo" className="order-1">
                <SectionHead id="semana-titulo" title="Esta semana">
                  <span className="text-sm text-muted-foreground">{semanaDesdeLabel}</span>
                </SectionHead>
                <p className="flex items-baseline gap-2">
                  <span className="num text-5xl leading-none font-semibold">{semana.feitos}</span>
                  <span className="text-sm text-muted-foreground">
                    de <span className="num font-medium text-foreground">{semana.previstos}</span> treinos
                    previstos
                  </span>
                </p>
                <Ruler
                  className="mt-4"
                  value={semana.feitos}
                  total={semana.previstos}
                  label="Treinos feitos na semana, somando todos os planos ativos"
                />
                <p className="mt-3 text-sm text-muted-foreground">
                  {semana.feitos >= semana.previstos
                    ? 'Semana cumprida por toda a carteira.'
                    : `Faltam ${semana.previstos - semana.feitos} até domingo, somando os planos ativos.`}
                </p>
              </section>
            ) : null}

            {upcoming.length > 0 ? (
              <section aria-labelledby="compromissos-titulo" className="order-3">
                <SectionHead id="compromissos-titulo" title="Próximos compromissos">
                  <Link to="/agenda" aria-label="Abrir agenda completa" className={SECTION_LINK}>
                    Agenda
                  </Link>
                </SectionHead>
                <ul className="divide-y">
                  {upcoming.slice(0, 4).map((appointment) => (
                    <li key={appointment.id}>
                      <Link
                        to={`/avaliados/${appointment.subject_id}`}
                        className="group flex items-center gap-3 py-3 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
                      >
                        <DateTile iso={appointment.starts_at} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium group-hover:underline">
                            {appointment.subjectName}
                          </span>
                          <span className="mt-0.5 block truncate text-sm text-muted-foreground">
                            {appointment.title}
                          </span>
                        </span>
                        <span className="shrink-0 text-right text-sm text-muted-foreground">
                          <span className="block">{relativeDayLabel(appointment.starts_at, now)}</span>
                          <span className="num block text-foreground">
                            {appointmentTimeLabel(appointment.starts_at)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {upcoming.length > 4 ? (
                  <p className="border-t pt-3 text-sm text-muted-foreground">
                    +{upcoming.length - 4} na agenda.
                  </p>
                ) : null}
              </section>
            ) : null}
          </div>
        </div>
      ) : null}

      {!hasLoadError && apptsQ.isError ? (
        <QueryError
          message="Não foi possível verificar os próximos compromissos."
          onRetry={() => void apptsQ.refetch()}
        />
      ) : null}
    </div>
  )
}

const SECTION_LINK =
  'text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none rounded-sm'

// Cabeçalho de seção sem caixa em volta: título, ação à direita e um fio
// embaixo. Os blocos do Início se separam por espaço e por esse fio, não por
// cartões empilhados.
function SectionHead({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children?: React.ReactNode
}) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-4 border-b pb-2.5">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </div>
  )
}

// Data do compromisso em bloco (dia e mês): é a informação que o ícone de
// calendário repetido em toda linha só sugeria.
function DateTile({ iso }: { iso: string }) {
  const date = new Date(iso)
  const mes = new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(date).replace('.', '')
  return (
    <span className="flex w-11 shrink-0 flex-col items-center rounded-md border py-1">
      <span className="text-base leading-tight font-semibold tabular-nums">{date.getDate()}</span>
      <span className="text-xs leading-tight text-muted-foreground">{mes}</span>
    </span>
  )
}

function appointmentTimeLabel(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}
