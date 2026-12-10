export const assistantStreamType = 'application/x-ndjson';

export class AssistantRequestError extends Error {
  constructor(readonly status: number, detail: string) {
    super(detail);
  }
}

type StreamEvent<T> =
  { type: 'delta'; text: string } |
  { type: 'reset' } |
  { type: 'result'; data: T } |
  { type: 'error'; status: number; detail: string };

export async function readAssistantReply<T>(
  response: Response, update: (text: string | null) => void,
): Promise<T> {
  if (!response.ok) {
    const { detail } = await response.json();
    throw new AssistantRequestError(response.status, detail || 'The assistant could not answer.');
  }
  if (!response.headers.get('content-type')?.startsWith(assistantStreamType) || !response.body) {
    return response.json();
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: T | undefined;

  function process(line: string) {
    if (!line.trim()) return;
    const event: StreamEvent<T> = JSON.parse(line);
    if (event.type === 'delta') update(event.text);
    if (event.type === 'reset') update(null);
    if (event.type === 'result') result = event.data;
    if (event.type === 'error') throw new AssistantRequestError(event.status, event.detail);
  }

  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      lines.forEach(process);
    }
    process(buffer + decoder.decode());
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (result === undefined) throw new Error('The assistant response ended early.');
  return result;
}
