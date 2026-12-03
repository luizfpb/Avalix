import { supabase } from '../../lib/supabase'
import { isPrimaryKeyConflict } from '../../lib/errors'
import { removePhotoObjectsVerified } from '../../lib/storage'
import type { Database, Json } from '../../lib/database.types'
import type { ProcessedImage } from './image'
import { parseDoc, type AnnotationDoc, type Shape } from './annotations'

export type PostureSessionRow = Database['public']['Tables']['posture_sessions']['Row']
export type PosturePhotoRow = Database['public']['Tables']['posture_photos']['Row']
export type PhotoCategory =
  | 'frente'
  | 'costas'
  | 'lateral_direita'
  | 'lateral_esquerda'
  | 'outra'

export const PHOTO_CATEGORIES: { value: PhotoCategory; label: string }[] = [
  { value: 'frente', label: 'Frente' },
  { value: 'costas', label: 'Costas' },
  { value: 'lateral_direita', label: 'Lateral direita' },
  { value: 'lateral_esquerda', label: 'Lateral esquerda' },
  { value: 'outra', label: 'Outra' },
]

export function categoryLabel(value: string): string {
  return PHOTO_CATEGORIES.find((c) => c.value === value)?.label ?? value
}

const BUCKET = 'photos'
const SIGNED_TTL = 300
const API_BATCH_SIZE = 100

// id: identidade da ação de criar, gerada uma vez pela tela. A nova tentativa
// depois de uma resposta perdida devolve a mesma sessão, sem uma vazia a mais.
export async function createSession(input: {
  orgId: string
  subjectId: string
  takenAt: string
  notes: string | null
  id?: string
}): Promise<PostureSessionRow> {
  const { data, error } = await supabase
    .from('posture_sessions')
    .insert({
      ...(input.id ? { id: input.id } : {}),
      org_id: input.orgId,
      subject_id: input.subjectId,
      taken_at: input.takenAt,
      notes: input.notes,
    })
    .select('*')
    .single()
  if (error) {
    if (input.id && isPrimaryKeyConflict(error, 'posture_sessions_pkey')) {
      const existing = await getSession(input.id)
      if (existing && existing.subject_id === input.subjectId) return existing
    }
    throw error
  }
  return data
}

export async function listSessions(subjectId: string): Promise<PostureSessionRow[]> {
  const { data, error } = await supabase
    .from('posture_sessions')
    .select('*')
    .eq('subject_id', subjectId)
    .order('taken_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function getSession(id: string): Promise<PostureSessionRow | null> {
  const { data, error } = await supabase
    .from('posture_sessions')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function getPhoto(id: string): Promise<PosturePhotoRow | null> {
  const { data, error } = await supabase
    .from('posture_photos')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function listPhotos(sessionId: string): Promise<PosturePhotoRow[]> {
  const rows: PosturePhotoRow[] = []
  const pageSize = 500
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('posture_photos')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at')
      .order('id')
      .range(from, from + pageSize - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if ((data?.length ?? 0) < pageSize) return rows
  }
}

export type SubjectPhoto = PosturePhotoRow & { takenAt: string }

// Todas as fotos do avaliado (via join com a sessão), pra comparação entre
// sessões. A RLS continua valendo foto a foto.
export async function listSubjectPhotos(subjectId: string): Promise<SubjectPhoto[]> {
  const pages: unknown[] = []
  const pageSize = 500
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('posture_photos')
      .select('*, posture_sessions!inner(subject_id, taken_at)')
      .eq('posture_sessions.subject_id', subjectId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1)
    if (error) throw error
    pages.push(...(data ?? []))
    if ((data?.length ?? 0) < pageSize) break
  }
  const rows = pages as Array<
    PosturePhotoRow & { posture_sessions: { taken_at: string } | { taken_at: string }[] }
  >
  return rows.map(({ posture_sessions, ...rest }) => {
    const sess = Array.isArray(posture_sessions) ? posture_sessions[0] : posture_sessions
    return { ...rest, takenAt: sess?.taken_at ?? '' }
  })
}

export type AddPhotoInput = {
  orgId: string
  sessionId: string
  category: PhotoCategory
  customLabel: string | null
  image: ProcessedImage
}

// Fluxo do DECISIONS: 1) insere a linha (o trigger gera os paths canônicos e
// devolve no select); 2) sobe os arquivos exatamente nesses paths; 3) se o
// upload falhar, desfaz (arquivos e linha).
export async function addPhoto(input: AddPhotoInput): Promise<PosturePhotoRow> {
  const { data: photo, error } = await supabase
    .from('posture_photos')
    .insert({
      org_id: input.orgId,
      session_id: input.sessionId,
      category: input.category,
      custom_label: input.customLabel,
      format: input.image.format,
      width: input.image.width,
      height: input.image.height,
      size_bytes: input.image.sizeBytes,
      storage_path: '', // gerado pelo trigger posture_photo_init
      thumb_path: '', // idem
    })
    .select('*')
    .single()
  if (error) throw error

  // URL assinada curta nao deve virar foto reutilizavel por cache compartilhado.
  const opts = { contentType: input.image.mime, upsert: false, cacheControl: '0' }
  const up1 = await supabase.storage.from(BUCKET).upload(photo.storage_path, input.image.main, opts)
  const up2 = up1.error
    ? null
    : await supabase.storage.from(BUCKET).upload(photo.thumb_path, input.image.thumb, opts)

  if (up1.error || up2?.error) {
    const uploadError = up1.error ?? up2?.error
    try {
      await removePhotoObjectsVerified([photo.storage_path, photo.thumb_path])
    } catch (cleanupError) {
      // Mantem a linha: as policies de Storage dependem dela para permitir retry.
      throw new AggregateError(
        [uploadError, cleanupError],
        'O upload falhou e a limpeza dos arquivos precisa ser tentada novamente.'
      )
    }
    const { error: deleteError } = await supabase.from('posture_photos').delete().eq('id', photo.id)
    if (deleteError) {
      throw new AggregateError(
        [uploadError, deleteError],
        'O upload falhou e nao foi possivel remover o registro incompleto.'
      )
    }
    throw uploadError
  }
  return photo
}

// Exclusão definitiva: arquivos ANTES da linha (a policy resolve o objeto pela
// linha correspondente) e com verificação — o remove() do supabase-js não
// reporta falha por objeto; sem conferir, a linha morreria com o arquivo lá,
// órfão e inapagável pelo app (achado LGPD da auditoria v2.0).
export async function deletePhoto(photo: PosturePhotoRow): Promise<void> {
  await removePhotoObjectsVerified([photo.storage_path, photo.thumb_path])
  const { error } = await supabase.from('posture_photos').delete().eq('id', photo.id)
  if (error) throw error
}

// Exclusão da sessão inteira (também resolve sessões vazias abandonadas).
// Remove e verifica os arquivos de todas as fotos ANTES de apagar a sessão;
// o FK on delete cascade leva as linhas de posture_photos e suas anotações.
export async function deleteSession(sessionId: string): Promise<void> {
  const photos = await listPhotos(sessionId)
  await removePhotoObjectsVerified(photos.flatMap((p) => [p.storage_path, p.thumb_path]))
  const { error } = await supabase.from('posture_sessions').delete().eq('id', sessionId)
  if (error) throw error
}

export type PostureAnnotationRow = Database['public']['Tables']['posture_annotations']['Row']

// Uma "folha" de anotações por foto: tudo num único registro (payload jsonb).
// Retorna as formas já parseadas e o id do registro (null se ainda não existe).
export async function getAnnotation(
  photoId: string
): Promise<{ rowId: string | null; doc: AnnotationDoc }> {
  const { data, error } = await supabase
    .from('posture_annotations')
    .select('id, payload')
    .eq('photo_id', photoId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return { rowId: data?.id ?? null, doc: parseDoc(data?.payload) }
}

// Insere no primeiro save (a RLS exige consentimento vigente) e atualiza nos
// seguintes. Limpar tudo = salvar lista vazia; não apaga o registro pra não
// reexigir consentimento numa anotação futura.
export async function saveAnnotation(input: {
  photoId: string
  orgId: string
  rowId: string | null
  shapes: Shape[]
}): Promise<string> {
  const payload = { version: 1, shapes: input.shapes } as unknown as NonNullable<Json>
  if (input.rowId) {
    const { error } = await supabase
      .from('posture_annotations')
      .update({ payload })
      .eq('id', input.rowId)
    if (error) throw error
    return input.rowId
  }
  // org_id é recopiado do photo pelo trigger org_from_photo; mandamos mesmo
  // assim porque o tipo Insert exige.
  const { data, error } = await supabase
    .from('posture_annotations')
    .insert({ photo_id: input.photoId, org_id: input.orgId, payload })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}

// Quais fotos da lista têm anotações de fato (pra marcar na grade).
export async function listAnnotatedPhotoIds(photoIds: string[]): Promise<Set<string>> {
  if (photoIds.length === 0) return new Set()
  const set = new Set<string>()
  const uniqueIds = [...new Set(photoIds)]
  for (let offset = 0; offset < uniqueIds.length; offset += API_BATCH_SIZE) {
    const { data, error } = await supabase
      .from('posture_annotations')
      .select('photo_id, payload')
      .in('photo_id', uniqueIds.slice(offset, offset + API_BATCH_SIZE))
    if (error) throw error
    for (const r of data ?? []) {
      if (parseDoc(r.payload).shapes.length > 0) set.add(r.photo_id)
    }
  }
  return set
}

export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {}
  const map: Record<string, string> = {}
  const uniquePaths = [...new Set(paths)]
  for (let offset = 0; offset < uniquePaths.length; offset += API_BATCH_SIZE) {
    const batch = uniquePaths.slice(offset, offset + API_BATCH_SIZE)
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(batch, SIGNED_TTL)
    if (error) throw error
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) map[item.path] = item.signedUrl
    }
  }
  return map
}
