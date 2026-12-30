const DISCORD_CONTENT_LIMIT = 2000

export function buildDiscordFeedbackContent(
  type: string,
  subject: string,
  message: string,
  email: string
): string {
  const header = [
    `**Type:** ${type}`,
    `**Subject:** ${subject}`,
    email ? `**Email:** ${email}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  const separator = '\n\n'
  const room = Math.max(0, DISCORD_CONTENT_LIMIT - header.length - separator.length)
  const body = message.length > room ? message.slice(0, room) : message
  return `${header}${separator}${body}`.slice(0, DISCORD_CONTENT_LIMIT)
}

export function discordFeedbackPayload(
  type: string,
  subject: string,
  message: string,
  email: string
) {
  return {
    content: buildDiscordFeedbackContent(type, subject, message, email),
    allowed_mentions: { parse: [] as string[] },
  }
}
