export function escapePlatHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function platHtmlWithBreaks(value: string): string {
  return escapePlatHtml(value).replaceAll('\n', '<br>')
}
