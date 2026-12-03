import { supabase } from '../../lib/supabase'
import { normalizeHex } from '../reports/accent'

// Cor do estúdio nos PDFs: organizations.pdf_accent (0063), restrita a
// owner/admin pela mesma policy de update da organização.
//
// Os tipos do banco só são regenerados depois que a migration é aplicada, e o
// app precisa abrir num banco que ainda não tem a coluna. Por isso a leitura
// passa por aqui, com cast e validação: coluna ausente, nula ou com valor fora
// do formato dá null, e o PDF sai com o visual de sempre.

const NOT_UPDATED = 'Não foi possível salvar a cor. Só o dono ou um administrador, com a verificação em dois fatores em dia, altera a cor dos relatórios.'
const MISSING_COLUMN = 'A cor dos relatórios ainda não está disponível no servidor. Tente de novo mais tarde.'

export function orgPdfAccent(organization: object | null | undefined): string | null {
  const value = (organization as { pdf_accent?: unknown } | null | undefined)?.pdf_accent
  return typeof value === 'string' ? normalizeHex(value) : null
}

// null remove a cor (volta ao visual padrão do Avalix).
export async function saveOrgPdfAccent(orgId: string, hex: string | null): Promise<void> {
  const value = hex == null ? null : normalizeHex(hex)
  if (hex != null && value == null) throw new Error('Informe a cor no formato #RRGGBB, por exemplo #1F3A5F.')
  const { data, error } = await supabase
    .from('organizations')
    .update({ pdf_accent: value } as never)
    .eq('id', orgId)
    .select('id')
  if (error) {
    // PostgREST responde PGRST204 quando a coluna não existe no cache do
    // esquema: banco anterior à 0063.
    if (error.code === 'PGRST204' || /pdf_accent/.test(error.message ?? '')) throw new Error(MISSING_COLUMN, { cause: error })
    throw error
  }
  // a policy recusa em silêncio (0 linhas): papel trocado ou 2FA pendente
  if (!data?.length) throw new Error(NOT_UPDATED)
}
