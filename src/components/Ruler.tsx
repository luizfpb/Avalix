import { cn } from '@/lib/utils'

// Progresso desenhado como régua milimetrada: traços finos e densos, com um
// traço mais longo na divisa de cada unidade (série, sessão, semana), como o
// centímetro na fita métrica. O feito fica em cor de marca e um pouco mais
// alto; o que falta, curto e apagado. A densidade é sempre parecida (perto de
// 60 traços), então a régua tem a mesma cara com 3 semanas ou 24 séries.
const DENSITY = 60

export function Ruler({
  value,
  total,
  label,
  className,
}: {
  value: number
  total: number
  // nome do que está sendo medido, para leitor de tela ("séries feitas")
  label: string
  className?: string
}) {
  const safeTotal = Math.max(1, Math.round(total))
  const done = Math.min(Math.max(0, value), safeTotal)
  // Com unidades demais para marcar uma a uma, a régua vira escala contínua.
  const perUnit = safeTotal <= DENSITY ? Math.max(1, Math.floor(DENSITY / safeTotal)) : 0
  const ticks = perUnit ? safeTotal * perUnit : DENSITY
  const filled = perUnit ? done * perUnit : Math.round((done / safeTotal) * ticks)

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeTotal}
      aria-valuenow={done}
      aria-valuetext={`${done} de ${safeTotal}`}
      className={cn('flex h-4 items-end justify-between', className)}
    >
      {Array.from({ length: ticks + 1 }, (_, i) => {
        const on = i <= filled && filled > 0
        const boundary = perUnit ? i % perUnit === 0 : i % 10 === 0
        return (
          <span
            key={i}
            aria-hidden
            className={cn(
              'block w-px shrink-0 rounded-full transition-[height,background-color] duration-300 motion-reduce:transition-none sm:w-[1.5px]',
              on ? 'bg-mark' : 'bg-mark-track',
              boundary ? (on ? 'h-4' : 'h-3') : on ? 'h-2.5' : 'h-1.5'
            )}
          />
        )
      })}
    </div>
  )
}
