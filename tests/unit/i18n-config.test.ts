import { beforeEach, describe, expect, it } from 'vitest'

describe('i18n config', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
  })

  it.each([
    [0, '0 žáků'],
    [1, '1 žák'],
    [2, '2 žáci'],
    [4, '4 žáci'],
    [5, '5 žáků'],
    [22, '22 žáků'],
  ])('uses the Czech plural form for %i', (count, expected) => {
    const { t } = useNuxtApp().$i18n
    expect(t('classes.studentCount', { n: count }, count)).toBe(expected)
  })

  it('formats date-only values without shifting the day', () => {
    const { d } = useNuxtApp().$i18n
    expect(d(new Date('2026-12-04'), 'short')).toBe('4. 12. 2026')
  })
})
