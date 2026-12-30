import { defineNitroPlugin, useRuntimeConfig } from '#imports'
import {
  resolveRetentionIntervalMs,
  resolveUnconfirmedHours,
  runRetentionCleanup,
} from '../utils/retention'
import { useLogger } from '../utils/logger'

export default defineNitroPlugin((nitroApp) => {
  const config = useRuntimeConfig().retention
  const intervalMs = resolveRetentionIntervalMs(config.intervalMs)
  const unconfirmedHours = resolveUnconfirmedHours(config.unconfirmedHours)
  let running = false

  async function sweep() {
    if (running) return
    running = true
    try {
      await runRetentionCleanup(new Date(), undefined, unconfirmedHours)
    } catch (error) {
      useLogger('retention').warn('Retention sweep failed', {
        error: error instanceof Error ? error.message : String(error),
      })
    } finally {
      running = false
    }
  }

  const timer = setInterval(() => void sweep(), intervalMs)
  // Avoid holding the process open solely for the sweep.
  timer.unref?.()
  nitroApp.hooks.hook('close', () => clearInterval(timer))
})
