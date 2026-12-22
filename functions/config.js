import functions from 'firebase-functions'

/**
 * Reads a server-side secret. Environment variables come first (Secret Manager
 * and the emulator provide them); functions.config() keeps existing
 * deployments working until its removal in March 2027.
 */
export function getSecret(envName, configGroup, configKey = 'api_key') {
  if (process.env[envName]) return process.env[envName]
  try {
    return functions.config()[configGroup]?.[configKey] || null
  } catch {
    return null
  }
}
