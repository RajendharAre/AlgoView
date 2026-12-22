const { MailNotConfiguredError, escapeHtml, sendMail } = require('../services/mailer')

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX_MESSAGE_LENGTH = 5000
const MAX_FIELD_LENGTH = 200

const cleanField = (value, fallback) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, MAX_FIELD_LENGTH) : fallback

const sendSupportEmail = async (req, res) => {
  try {
    const { email, message } = req.body || {}
    const name = cleanField(req.body?.name, '')

    if (!name || !email || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Name, email, and message are required.' })
    }
    if (typeof email !== 'string' || !EMAIL_PATTERN.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' })
    }
    if (message.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({ error: 'Message is too long.' })
    }

    const fields = {
      Name: name,
      Email: email,
      Topic: cleanField(req.body.topic, 'general'),
      Source: cleanField(req.body.source, 'website'),
      Subject: cleanField(req.body.subject, `Support request from ${name}`),
    }

    await sendMail({
      to: process.env.SUPPORT_TO_EMAIL || process.env.SMTP_USER,
      replyTo: email,
      subject: `[AlgoView] ${fields.Subject}`,
      text: [
        'New support/contact request received',
        '',
        ...Object.entries(fields).map(([label, value]) => `${label}: ${value}`),
        '',
        'Message:',
        message,
      ].join('\n'),
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #0f172a;">
          <h2 style="margin-bottom: 10px;">New support/contact request</h2>
          ${Object.entries(fields)
            .map(([label, value]) => `<p><strong>${label}:</strong> ${escapeHtml(value)}</p>`)
            .join('')}
          <hr style="margin: 18px 0; border: none; border-top: 1px solid #e2e8f0;" />
          <p style="white-space: pre-wrap;"><strong>Message:</strong><br/>${escapeHtml(message)}</p>
        </div>
      `,
    })

    return res.status(200).json({ success: true, message: 'Support request sent successfully.' })
  } catch (error) {
    console.error('Support email error:', error.message)
    if (error instanceof MailNotConfiguredError) {
      return res.status(503).json({ error: 'Support email is not available right now.' })
    }
    return res
      .status(500)
      .json({ error: 'Unable to send your request right now. Please try again shortly.' })
  }
}

module.exports = { sendSupportEmail }
