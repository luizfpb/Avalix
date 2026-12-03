import { cn } from '@/lib/utils'

// Lugar reservado do conteúdo que ainda vem do servidor. Ocupa a forma do que
// vai aparecer, então a tela não pula quando os dados chegam, e no lugar de
// "Carregando..." solto o olho já reconhece a lista.
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('block animate-pulse rounded-md bg-foreground/[0.07] motion-reduce:animate-none', className)}
    />
  )
}

// Linhas de lista (iniciais, nome, detalhe). O texto fica para leitor de tela.
// Sem `avatar`, só as duas linhas de texto (listas que não são de pessoas).
export function ListSkeleton({
  label,
  rows = 3,
  avatar = true,
}: {
  label: string
  rows?: number
  avatar?: boolean
}) {
  return (
    <div role="status" className="divide-y">
      <span className="sr-only">{label}...</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          {avatar ? <Skeleton className="size-9 rounded-full" /> : null}
          <span className="min-w-0 flex-1 space-y-2">
            <Skeleton className={cn('h-3.5', i % 2 ? 'w-2/5' : 'w-1/2')} />
            <Skeleton className={cn('h-3', i % 2 ? 'w-1/3' : 'w-1/4')} />
          </span>
        </div>
      ))}
    </div>
  )
}

// Tela inteira ainda sem dados: título, linha de apoio e dois blocos. Serve
// para as páginas que esperam o registro principal antes de desenhar algo.
export function PageSkeleton({ label }: { label: string }) {
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">{label}...</span>
      <div className="space-y-2.5">
        <Skeleton className="h-7 w-2/5 max-w-xs" />
        <Skeleton className="h-4 w-1/4 max-w-[12rem]" />
      </div>
      <Skeleton className="h-32 rounded-lg" />
      <Skeleton className="h-48 rounded-lg" />
    </div>
  )
}
