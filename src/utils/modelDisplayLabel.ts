export interface ModelLabelSource {
  id: string;
  label: string;
}

const DATED_SUFFIX = /-\d{8}$/;
const MODEL_ID_SHAPE = /^[a-z0-9][a-z0-9._]*(?:-[a-z0-9._]+)+$/;
const TRAILING_NOTE = /\s*[(（][^()（）]*[)）]\s*$/;
const UPPERCASE_WORDS: Record<string, string> = { gpt: 'GPT', glm: 'GLM', ai: 'AI' };

function baseModelId(id: string): string {
  return id.trim().toLowerCase().replace(DATED_SUFFIX, '');
}

function withoutTrailingNote(label: string): string {
  return label.replace(TRAILING_NOTE, '').trim() || label.trim();
}

/** `claude-haiku-4-5` → `Claude Haiku 4.5`, `gemini-3.1-pro` → `Gemini 3.1 Pro`. */
export function prettifyModelId(id: string): string {
  const words: string[] = [];
  for (const part of baseModelId(id).split(/[-_]+/).filter(Boolean)) {
    const previous = words[words.length - 1];
    if (/^\d+$/.test(part) && previous && /^\d+(?:\.\d+)*$/.test(previous)) {
      words[words.length - 1] = `${previous}.${part}`;
    } else {
      words.push(UPPERCASE_WORDS[part] ?? part.charAt(0).toUpperCase() + part.slice(1));
    }
  }
  return words.join(' ');
}

/**
 * The name shown for a model in the chat bar and the chat settings sheet. The server lists upstream ids, often with a
 * date (`claude-haiku-4-5-20251001`), while the phone's default is the bare id, so ids are matched without the date;
 * an id found in no list is tidied up instead of shown raw. A trailing note such as 「(平台默认 API)」 is dropped: the bar
 * already marks cloud or on-device.
 */
export function modelDisplayLabel(
  idOrLabel: string | null | undefined,
  lists: ReadonlyArray<ReadonlyArray<ModelLabelSource>>,
): string {
  const value = (idOrLabel ?? '').trim();
  if (!value) return '';
  if (!MODEL_ID_SHAPE.test(value)) return withoutTrailingNote(value);
  const wanted = baseModelId(value);
  for (const list of lists) {
    const hit = list.find((model) => model.id === value) ?? list.find((model) => baseModelId(model.id) === wanted);
    if (hit && hit.label.trim()) return withoutTrailingNote(hit.label);
  }
  return prettifyModelId(value);
}
