// Base URL for the legacy Express API (interview sessions). Empty in dev so
// requests stay relative and go through the Vite proxy; set VITE_API_BASE_URL
// in production when the Express service is deployed separately.
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

export const apiUrl = path => `${API_BASE}${path}`
