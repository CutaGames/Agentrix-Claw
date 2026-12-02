/**
 * QA-16 ③ (12-01; C-80 ② said it before): several 「（没留名字） · 没分档 · 留下联系方式 · 2026年11月22日」 rows in 分身 →
 * 关系簿 looked the same. The list does not carry what they wrote (contact details and the message are read only when one
 * person is opened), so a row now also says the time of the last contact and, when there is one, where you met and the
 * event. Pure (no React Native import).
 */
type Words = { zh: string; en: string };

const two = (value: number) => String(value).padStart(2, '0');

/** 「2026年11月22日 14:05」 / "Nov 22, 2026 14:05" in the phone's local time; the text as it came when it cannot be read. */
export function relationshipRowWhen(iso: string, language: 'zh' | 'en'): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const time = `${two(at.getHours())}:${two(at.getMinutes())}`;
  if (language === 'zh') return `${at.getFullYear()}年${at.getMonth() + 1}月${at.getDate()}日 ${time}`;
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][at.getMonth()];
  return `${month} ${at.getDate()}, ${at.getFullYear()} ${time}`;
}

/** 「在哪认识：咖啡馆 · 活动：周末市集」, or null when neither was written. */
export function relationshipRowMet(item: { metNote: string | null; eventTag: string | null }): Words | null {
  const met = item.metNote?.trim() || '';
  const tag = item.eventTag?.trim() || '';
  if (!met && !tag) return null;
  const zh = [met ? `在哪认识：${met}` : '', tag ? `活动：${tag}` : ''].filter(Boolean).join(' · ');
  const en = [met ? `Met at: ${met}` : '', tag ? `Event: ${tag}` : ''].filter(Boolean).join(' · ');
  return { zh, en };
}
