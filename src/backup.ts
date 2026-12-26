import type { Data } from './types.js'
export function backupFile(data: Data) {
  return { format: 'cashflow', schemaVersion: 1, createdAt: new Date().toISOString(), data }
}
export function backupData(input: unknown): unknown {
  if (input && typeof input === 'object' && ('format' in input || 'schemaVersion' in input)) {
    if (!(
      'format' in input &&
      input.format === 'cashflow' &&
      'schemaVersion' in input &&
      input.schemaVersion === 1 &&
      'data' in input
    ))
      throw Error('Formato o versione del backup non supportati.')
    return input.data
  }
  return input
}
