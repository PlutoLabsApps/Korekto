import { randomInt } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { JOIN_CODE_LENGTH } from '../../shared/utils/classes'
import { classes } from '../db/schema'
import { useDb } from './db'

// Excludes confusable characters (I, O, 0, 1): students read the code aloud.
const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const MAX_ATTEMPTS = 5

export async function generateJoinCode(): Promise<string> {
  const db = useDb()

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    let code = ''
    for (let position = 0; position < JOIN_CODE_LENGTH; position += 1) {
      code += JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)]
    }

    const existing = await db.query.classes.findFirst({
      columns: { id: true },
      where: eq(classes.joinCode, code),
    })
    if (!existing) {
      return code
    }
  }

  throw new Error(`Could not generate a unique ${JOIN_CODE_LENGTH}-character join code`)
}
