const nodemailer = require('nodemailer')

class MailNotConfiguredError extends Error {
  constructor() {
    super('SMTP environment variables are not fully configured')
    this.name = 'MailNotConfiguredError'
  }
}

const isMailConfigured = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env
  return Boolean(SMTP_HOST && SMTP_PORT && SMTP_USER && SMTP_PASS)
}

// Built per call so a missing or changed setting never breaks server start-up.
const sendMail = async message => {
  if (!isMailConfigured()) throw new MailNotConfiguredError()
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SUPPORT_FROM_EMAIL } = process.env

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  })
  return transporter.sendMail({ from: SUPPORT_FROM_EMAIL || SMTP_USER, ...message })
}

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => HTML_ENTITIES[char])

module.exports = { MailNotConfiguredError, escapeHtml, isMailConfigured, sendMail }
