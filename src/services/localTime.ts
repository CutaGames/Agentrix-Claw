/**
 * fix7 F-12 (C-121): one way to print a time on the income page, in the phone's own time zone («12月3日 11:37»), for the
 * ledger lines and the order cards alike. Before, the order cards printed the server's UTC string («2026-12-03 03:37»).
 * An unreadable time prints as it came, never as a wrong local one.
 */
export function localMonthDayTime(iso: string, language: 'zh' | 'en' | string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return date.toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
