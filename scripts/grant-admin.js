#!/usr/bin/env node
/**
 * Grants or revokes the `admin` custom claim used by firestore.rules.
 *
 * Usage:
 *   node scripts/grant-admin.js someone@example.com
 *   node scripts/grant-admin.js <uid> --revoke
 *
 * The affected user must sign out and back in (or refresh their ID token)
 * before the claim is visible in their token.
 */

import { initializeApp, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import * as fs from 'fs'
import * as path from 'path'

const target = process.argv[2]
const revoke = process.argv.includes('--revoke')

if (!target) {
  console.error('❌ Usage: node scripts/grant-admin.js <email-or-uid> [--revoke]')
  process.exit(1)
}

const serviceAccountPath = path.join(process.cwd(), 'serviceAccountKey.json')

if (!fs.existsSync(serviceAccountPath)) {
  console.error('❌ Error: serviceAccountKey.json not found in project root')
  console.error('Download it from Firebase Console > Project Settings > Service Accounts')
  process.exit(1)
}

initializeApp({ credential: cert(JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'))) })

const auth = getAuth()

try {
  const user = target.includes('@')
    ? await auth.getUserByEmail(target)
    : await auth.getUser(target)

  await auth.setCustomUserClaims(user.uid, revoke ? { admin: false } : { admin: true })

  console.log(
    `${revoke ? '🚫 Revoked' : '✅ Granted'} admin claim for ${user.email || user.uid} (${user.uid})`
  )
  console.log('ℹ️  The user must sign out and back in for the new token to take effect.')
} catch (error) {
  console.error('❌ Failed to update admin claim:', error.message)
  process.exit(1)
}
