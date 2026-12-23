import type { ApiClassSummary } from '../../types/korekto'

export interface ClassSuggestionOption {
  value: string
  label: string
}

function buildOptions(
  classes: readonly ApiClassSummary[] | null | undefined,
  field: 'subject' | 'schoolYear',
  extra?: string | null,
): ClassSuggestionOption[] {
  const seen = new Set<string>()
  const options: ClassSuggestionOption[] = []
  const add = (value: string | null | undefined) => {
    if (!value || !value.trim()) return
    const key = value.trim().toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    options.push({ value: value.trim(), label: value.trim() })
  }
  for (const classItem of classes ?? []) {
    add(classItem[field])
  }
  add(extra)
  return options
}

export function buildSubjectSuggestionOptions(
  classes: readonly ApiClassSummary[] | null | undefined,
  extra?: string | null,
): ClassSuggestionOption[] {
  return buildOptions(classes, 'subject', extra)
}

export function buildSchoolYearSuggestionOptions(
  classes: readonly ApiClassSummary[] | null | undefined,
  extra?: string | null,
): ClassSuggestionOption[] {
  return buildOptions(classes, 'schoolYear', extra)
}
