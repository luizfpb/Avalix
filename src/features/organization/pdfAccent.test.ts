import { beforeEach, describe, expect, it, vi } from 'vitest'

const { result, updates } = vi.hoisted(() => ({
  result: { value: { data: [{ id: 'org-1' }], error: null } as { data: { id: string }[] | null; error: { code?: string; message: string } | null } },
  updates: [] as unknown[],
}))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      update: (values: unknown) => {
        updates.push(values)
        return { eq: () => ({ select: async () => result.value }) }
      },
    }),
  },
}))
import { orgPdfAccent, saveOrgPdfAccent } from './pdfAccent'

beforeEach(() => {
  updates.length = 0
  result.value = { data: [{ id: 'org-1' }], error: null }
})

describe('cor do estúdio na organização', () => {
  it('lê a coluna quando existe e ignora banco antigo ou valor fora do formato', () => {
    expect(orgPdfAccent({ id: 'o', pdf_accent: '#1f3a5f' })).toBe('#1F3A5F')
    expect(orgPdfAccent({ id: 'o' })).toBeNull() // coluna ausente (antes da 0063)
    expect(orgPdfAccent({ id: 'o', pdf_accent: null })).toBeNull()
    expect(orgPdfAccent({ id: 'o', pdf_accent: 'roxo' })).toBeNull()
    expect(orgPdfAccent(null)).toBeNull()
  })

  it('grava normalizado e remove com null', async () => {
    await saveOrgPdfAccent('org-1', '1f3a5f')
    await saveOrgPdfAccent('org-1', null)
    expect(updates).toEqual([{ pdf_accent: '#1F3A5F' }, { pdf_accent: null }])
  })

  it('recusa valor inválido antes de ir ao banco', async () => {
    await expect(saveOrgPdfAccent('org-1', 'azul')).rejects.toThrow('#RRGGBB')
    expect(updates).toHaveLength(0)
  })

  it('explica a recusa silenciosa da policy e o banco sem a coluna', async () => {
    result.value = { data: [], error: null }
    await expect(saveOrgPdfAccent('org-1', '#1F3A5F')).rejects.toThrow('Só o dono ou um administrador')
    result.value = { data: null, error: { code: 'PGRST204', message: "Could not find the 'pdf_accent' column" } }
    await expect(saveOrgPdfAccent('org-1', '#1F3A5F')).rejects.toThrow('ainda não está disponível')
  })
})
