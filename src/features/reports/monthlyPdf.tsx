import { Document, Line, Page, StyleSheet, Svg, View, pdf } from '@react-pdf/renderer'
// Text saneado: a fonte padrão é WinAnsi e trocaria glifo em silêncio para
// qualquer caractere fora do CP1252 digitado pelo profissional. Ver pdfText.tsx.
import { Text } from './pdfText'
import { registerReportFonts } from './pdfFonts'
import {
  AccentProvider,
  InfoCard,
  ReportFooter,
  ReportHeader,
  ReportRunningHeader,
  SectionTitle,
  fmtDate,
  issueNote,
  palette,
  pdfTheme,
  useAccent,
  type InfoItem,
} from './pdfTheme'
import {
  monthName,
  type MonthAdherence,
  type MonthMeasures,
  type MonthProgression,
  type MonthSession,
  type ReportMonth,
} from './monthlyReport'

// Relatório do mês para o aluno. Mesma estrutura dos outros PDFs (Clareza):
// cabeçalho com a marca do estúdio, identificação, seções com título e
// tabelas de fio fino. A única figura é a régua da frequência, a mesma
// régua milimetrada das telas do app.

export type MonthlyPdfData = {
  orgName: string
  subjectName: string
  subjectLabel?: string
  // profissional responsável pelo plano, no rodapé e na assinatura do recado
  evaluatorName?: string | null
  logoUrl?: string | null
  accentColor?: string | null
  month: ReportMonth
  planName: string
  sessionsPerWeek: number
  adherence: MonthAdherence | null
  sessions: MonthSession[]
  // nome já resolvido pela tela (catálogo da organização)
  progressions: (MonthProgression & { name: string })[]
  measures: MonthMeasures | null
  // recado opcional, digitado antes de gerar
  message?: string | null
  // momento da geração: entra no rodapé e decide se o mês ainda está correndo
  now?: Date
}

const WIDTH = 595 - 34 * 2

const styles = StyleSheet.create({
  section: { paddingBottom: 13 },
  message: { fontSize: 9, lineHeight: 1.5 },
  signature: { fontSize: 7.5, color: palette.muted, marginTop: 4 },
  freqRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  freqValue: { fontSize: 20, fontWeight: 600, letterSpacing: -0.4, lineHeight: 1.2 },
  freqUnit: { fontSize: 9, fontWeight: 400, color: palette.muted, letterSpacing: 0 },
  freqPct: { fontSize: 13, fontWeight: 600, color: palette.muted },
  caption: { fontSize: 7.5, color: palette.muted, lineHeight: 1.5, marginTop: 6 },
  tableHead: { flexDirection: 'row', borderBottomWidth: 0.8, borderBottomColor: palette.hairline, paddingBottom: 5 },
  th: { fontSize: 7, color: palette.muted },
  row: { flexDirection: 'row', paddingVertical: 3.5, borderBottomWidth: 0.5, borderBottomColor: palette.hairline, fontSize: 8.5 },
  num: { textAlign: 'right' },
  strong: { fontWeight: 600 },
  muted: { color: palette.muted },
  columns: { flexDirection: 'row', gap: 22 },
  column: { flex: 1 },
})

const fixed = (n: number, digits = 1) => n.toFixed(digits).replace('.', ',')
// kg sem ",0" quando é inteiro: "102,5 kg", "100 kg"
const kg = (n: number) => `${Number.isInteger(n) ? String(n) : fixed(n)} kg`
const signed = (n: number, text: string) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${text}`
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
function weekday(iso: string): string {
  const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)))
  return WEEKDAYS[d.getUTCDay()]
}
const shortDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

// Régua milimetrada (components/Ruler.tsx) desenhada em SVG: perto de 60
// traços, um traço mais alto na divisa de cada sessão prevista; o feito na
// cor do estúdio, o que falta curto e cinza.
const DENSITY = 60
function AdherenceRuler({ value, total }: { value: number; total: number }) {
  const accent = useAccent()
  const safeTotal = Math.max(1, Math.round(total))
  const done = Math.min(Math.max(0, value), safeTotal)
  const perUnit = safeTotal <= DENSITY ? Math.max(1, Math.floor(DENSITY / safeTotal)) : 0
  const ticks = perUnit ? safeTotal * perUnit : DENSITY
  const filled = perUnit ? done * perUnit : Math.round((done / safeTotal) * ticks)
  const H = 18
  const step = (WIDTH - 2) / ticks
  return (
    <Svg width={WIDTH} height={H}>
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const on = i <= filled && filled > 0
        const boundary = perUnit ? i % perUnit === 0 : i % 10 === 0
        const h = boundary ? (on ? 18 : 12) : on ? 11 : 6
        const x = 1 + i * step
        return (
          <Line
            key={i}
            x1={x}
            x2={x}
            y1={H}
            y2={H - h}
            stroke={on ? accent.fill : palette.rule}
            strokeWidth={on ? 1.4 : 1}
          />
        )
      })}
    </Svg>
  )
}

function Frequency({ data }: { data: MonthlyPdfData }) {
  const a = data.adherence
  const spw = data.sessionsPerWeek
  const perWeek = `${spw} ${spw === 1 ? 'sessão' : 'sessões'} por semana`
  if (!a || a.planned <= 0) {
    const n = data.sessions.length
    return (
      <View style={styles.section} wrap={false}>
        <SectionTitle minPresenceAhead={0}>Frequência</SectionTitle>
        <Text style={styles.freqValue}>
          {n}<Text style={styles.freqUnit}> {n === 1 ? 'sessão concluída' : 'sessões concluídas'}</Text>
        </Text>
        <Text style={styles.caption}>O plano não previa sessões neste mês, então não há frequência a comparar.</Text>
      </View>
    )
  }
  const range = `${shortDate(a.from)} a ${shortDate(a.until)}`
  const semanas = fixed(a.weeks).replace(',0', '')
  return (
    <View style={styles.section} wrap={false}>
      <SectionTitle minPresenceAhead={0}>Frequência</SectionTitle>
      <View style={styles.freqRow}>
        <Text style={styles.freqValue}>
          {a.done}<Text style={styles.freqUnit}> de {a.planned} {a.planned === 1 ? 'sessão prevista' : 'sessões previstas'}</Text>
        </Text>
        {a.pct != null ? <Text style={styles.freqPct}>{Math.round(a.pct * 100)}%</Text> : null}
      </View>
      <AdherenceRuler value={a.done} total={a.planned} />
      <Text style={styles.caption}>
        Previstas: {perWeek} do plano {data.planName}, nas {semanas} semanas de {range} em que o plano esteve em vigor.
        {a.outside > 0
          ? ` ${a.outside} ${a.outside === 1 ? 'sessão feita fora desse período aparece' : 'sessões feitas fora desse período aparecem'} na lista, mas não entra${a.outside === 1 ? '' : 'm'} na conta.`
          : ''}
      </Text>
    </View>
  )
}

// Título, cabeçalho e as duas primeiras linhas andam juntos (mesma regra das
// tabelas do PDF de avaliação: o título não pode ficar sozinho no pé da folha).
const LINHAS_COM_O_TITULO = 2

function SessionCells({ s }: { s: MonthSession }) {
  return (
    <View style={styles.row} wrap={false}>
      <Text style={{ width: 58 }}>{shortDate(s.date)} <Text style={styles.muted}>{weekday(s.date)}</Text></Text>
      <Text style={{ flex: 1, paddingRight: 8 }}>
        {s.dayLabel ? <Text style={styles.strong}>{s.dayLabel}</Text> : '—'}
        {s.dayName ? <Text style={styles.muted}>  {s.dayName}</Text> : null}
      </Text>
      <Text style={[{ width: 72 }, ...(s.feelLabel ? [] : [styles.muted])]}>{s.feelLabel ?? 'Não informado'}</Text>
    </View>
  )
}

function SessionsHead() {
  return (
    <View style={styles.tableHead} wrap={false}>
      <Text style={[styles.th, { width: 58 }]}>Data</Text>
      <Text style={[styles.th, { flex: 1 }]}>Treino</Text>
      <Text style={[styles.th, { width: 72 }]}>Como foi</Text>
    </View>
  )
}

// Um mês de três treinos por semana dá 12 ou 13 linhas: em duas colunas
// (primeira metade à esquerda, segunda à direita, como os perímetros no PDF
// de avaliação) o relatório típico cabe numa folha. A semana do mesociclo fica
// de fora: é número do profissional, não do aluno.
function SessionsTable({ sessions }: { sessions: MonthSession[] }) {
  if (sessions.length === 0) return null
  const twoColumns = sessions.length > 6
  const half = Math.ceil(sessions.length / 2)
  const head = twoColumns ? (
    <View style={styles.columns}>
      <View style={styles.column}><SessionsHead /></View>
      <View style={styles.column}><SessionsHead /></View>
    </View>
  ) : <SessionsHead />
  const rows = twoColumns
    ? sessions.slice(0, half).map((s, i) => (
        <View key={i} style={styles.columns} wrap={false}>
          <View style={styles.column}><SessionCells s={s} /></View>
          <View style={styles.column}>{sessions[i + half] ? <SessionCells s={sessions[i + half]} /> : null}</View>
        </View>
      ))
    : sessions.map((s, i) => <SessionCells key={i} s={s} />)
  // Última seção: sem o espaço de baixo, que sozinho podia abrir uma folha
  // em branco quando a lista termina rente ao rodapé.
  return (
    <View>
      <View wrap={false}>
        <SectionTitle minPresenceAhead={0} detail={`${sessions.length} ${sessions.length === 1 ? 'sessão concluída' : 'sessões concluídas'}`}>
          Sessões do mês
        </SectionTitle>
        {head}
        {rows.slice(0, LINHAS_COM_O_TITULO)}
      </View>
      {rows.slice(LINHAS_COM_O_TITULO)}
    </View>
  )
}

function ProgressionTable({ items }: { items: MonthlyPdfData['progressions'] }) {
  const accent = useAccent()
  if (items.length === 0) return null
  return (
    <View style={styles.section} wrap={false}>
      <SectionTitle minPresenceAhead={0} detail="1RM estimado, na primeira e na última sessão do mês">
        Evolução de carga
      </SectionTitle>
      <View style={styles.tableHead}>
        <Text style={[styles.th, { flex: 1 }]}>Exercício</Text>
        <Text style={[styles.th, styles.num, { width: 70 }]}>Início</Text>
        <Text style={[styles.th, styles.num, { width: 70 }]}>Fim</Text>
        <Text style={[styles.th, styles.num, { width: 110 }]}>Variação</Text>
      </View>
      {items.map((p) => (
        <View key={p.exerciseId} style={styles.row}>
          <Text style={{ flex: 1, paddingRight: 10 }}>{p.name}</Text>
          <Text style={[styles.num, styles.muted, { width: 70 }]}>{kg(p.fromKg)}</Text>
          <Text style={[styles.num, { width: 70 }]}>{kg(p.toKg)}</Text>
          <Text style={[styles.num, { width: 110 }]}>
            <Text style={[styles.strong, ...(p.deltaKg > 0 ? [{ color: accent.text }] : [])]}>
              {p.deltaKg === 0 ? 'sem variação' : signed(p.deltaKg, kg(Math.abs(p.deltaKg)))}
            </Text>
            {p.deltaKg !== 0 ? (
              <Text style={styles.muted}>  {signed(p.deltaPct, `${fixed(Math.abs(p.deltaPct) * 100)}%`)}</Text>
            ) : null}
          </Text>
        </View>
      ))}
      <Text style={styles.caption}>
        Estimativa pela fórmula de Epley com a melhor série de cada sessão: acompanha a evolução e
        não é teste de carga máxima.
      </Text>
    </View>
  )
}

type MeasureKey = 'weightKg' | 'bodyFatPct' | 'leanMassKg'
const MEASURES: { key: MeasureKey; label: string; unit: string; deltaUnit: string }[] = [
  { key: 'weightKg', label: 'Peso corporal', unit: ' kg', deltaUnit: ' kg' },
  // diferença de percentual em pontos percentuais (ver TREND_METRICS no PDF
  // de avaliação): "-2%" leria como redução relativa
  { key: 'bodyFatPct', label: 'Gordura corporal', unit: '%', deltaUnit: ' p.p.' },
  { key: 'leanMassKg', label: 'Massa magra', unit: ' kg', deltaUnit: ' kg' },
]

function MeasuresTable({ measures }: { measures: MonthMeasures }) {
  const { current, previous } = measures
  const rows = MEASURES.filter((m) => current[m.key] != null)
  if (rows.length === 0) return null
  const detail = previous
    ? `Avaliação de ${fmtDate(current.date)} comparada à de ${fmtDate(previous.date)}`
    : `Avaliação de ${fmtDate(current.date)}, a primeira registrada`
  return (
    <View style={styles.section} wrap={false}>
      <SectionTitle minPresenceAhead={0} detail={detail}>Medidas</SectionTitle>
      <View style={styles.tableHead}>
        <Text style={[styles.th, { flex: 1 }]}>Medida</Text>
        {previous ? <Text style={[styles.th, styles.num, { width: 80 }]}>Anterior</Text> : null}
        <Text style={[styles.th, styles.num, { width: 80 }]}>Agora</Text>
        {previous ? <Text style={[styles.th, styles.num, { width: 80 }]}>Variação</Text> : null}
      </View>
      {rows.map((m) => {
        const now = current[m.key] as number
        const before = previous?.[m.key] ?? null
        const delta = before != null ? Math.round((now - before) * 10) / 10 : null
        return (
          <View key={m.key} style={styles.row}>
            <Text style={{ flex: 1 }}>{m.label}</Text>
            {previous ? <Text style={[styles.num, styles.muted, { width: 80 }]}>{before != null ? `${fixed(before)}${m.unit}` : '—'}</Text> : null}
            <Text style={[styles.num, { width: 80 }]}>{fixed(now)}{m.unit}</Text>
            {previous ? (
              <Text style={[styles.num, styles.strong, { width: 80 }]}>
                {delta == null ? '—' : delta === 0 ? '0' : signed(delta, `${fixed(Math.abs(delta))}${m.deltaUnit}`)}
              </Text>
            ) : null}
          </View>
        )
      })}
      <Text style={styles.caption}>
        Medidas antropométricas são estimativas, com erro inerente ao método; diferenças pequenas
        podem ser variação da própria medida.
      </Text>
    </View>
  )
}

function MonthlyDoc({ data }: { data: MonthlyPdfData }) {
  const mes = capitalize(monthName(data.month))
  const message = data.message?.trim()
  // Só o nome: o plano e o previsto por semana aparecem na frequência, que é
  // onde o aluno precisa deles. Uma linha a menos faz o mês típico caber
  // numa folha.
  const info: InfoItem[] = [{ label: data.subjectLabel ?? 'Aluno', value: data.subjectName, wide: true }]
  return (
    <Document title={`Relatório do mês · ${data.subjectName} · ${mes}`} author={data.orgName} language="pt-BR">
      <Page size="A4" style={pdfTheme.page}>
        <ReportRunningHeader title={`Relatório do mês · ${mes}`} subject={data.subjectName} />
        <ReportHeader logoUrl={data.logoUrl} orgName={data.orgName} title="Relatório do mês" subtitle={mes} />
        <InfoCard items={info} />

        {message ? (
          <View style={styles.section}>
            <SectionTitle minPresenceAhead={30}>Recado</SectionTitle>
            <Text style={styles.message} orphans={2} widows={2}>{message}</Text>
            {data.evaluatorName ? <Text style={styles.signature}>{data.evaluatorName}</Text> : null}
          </View>
        ) : null}

        {/* O que o aluno quer saber vem antes (frequência, carga, medidas);
            a lista de sessões, que cresce com o mês, fecha o relatório. */}
        <Frequency data={data} />
        <ProgressionTable items={data.progressions} />
        {data.measures ? <MeasuresTable measures={data.measures} /> : null}
        <SessionsTable sessions={data.sessions} />


        <ReportFooter note={issueNote(data.now)} evaluator={data.evaluatorName} />
      </Page>
    </Document>
  )
}

export async function generateMonthlyPdf(data: MonthlyPdfData): Promise<Blob> {
  registerReportFonts()
  return pdf(<AccentProvider color={data.accentColor}><MonthlyDoc data={data} /></AccentProvider>).toBlob()
}
