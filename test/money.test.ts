import { expect, test } from 'vitest'
import { money } from '../src/model'

test('importi in euro con migliaia sempre separate e senza zero negativo', () => {
  const plain = (n: number) => money(n).replace(/\s/g, ' ')
  expect([99900, 347000, -347000, 5103759, 123456789].map(plain)).toEqual([
    '999,00 €',
    '3.470,00 €',
    '-3.470,00 €',
    '51.037,59 €',
    '1.234.567,89 €',
  ])
  expect([0, -0].map(plain)).toEqual(['0,00 €', '0,00 €'])
})
