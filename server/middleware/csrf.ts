import { createError, defineEventHandler } from 'h3'
import { isCrossSiteRequest } from '../utils/csrf'

export default defineEventHandler((event) => {
  if (isCrossSiteRequest(event)) {
    throw createError({ statusCode: 403, message: 'errors.crossSite' })
  }
})
