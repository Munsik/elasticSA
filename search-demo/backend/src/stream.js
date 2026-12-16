// Parse SSE frames, including CRLF boundaries and UTF-8 split across reads.
async function* events(body) {
  const decoder = new TextDecoder();
  let buffer = '';
  function parse(block) {
    let type;
    const lines = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) type = line.slice(6).trim();
      if (line.startsWith('data:')) lines.push(line.slice(5).trimStart());
    }
    const raw = lines.join('\n');
    if (!raw || raw === '[DONE]') return;
    const item = JSON.parse(raw);
    return { type: type || item.type || item.event, data: item.data?.data ?? item.data ?? item };
  }
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop();
    for (const block of blocks) {
      const event = parse(block);
      if (event) yield event;
    }
  }
  const last = parse(buffer + decoder.decode());
  if (last) yield last;
}

export async function relay(response, conversationId, send) {
  let text = '';
  let complete = false;
  function append(chunk) {
    if (typeof chunk !== 'string' || !chunk) return;
    text += chunk;
    send('chunk', { text: chunk });
  }
  function finish(message) {
    if (typeof message === 'string' && message) {
      if (message.startsWith(text)) append(message.slice(text.length));
      else if (message !== text) {
        text = message;
        send('chunk', { text, replace: true });
      }
    }
    complete = true;
  }

  if (response.headers.get('content-type')?.includes('text/event-stream')) {
    for await (const { type, data } of events(response.body)) {
      if (type === 'error' || type === 'round_error') throw new Error('Agent Builder 실행 오류');
      if (type === 'conversation_id_set' || type === 'conversation_created' || type === 'conversation_updated') {
        conversationId = data.conversation_id ?? conversationId;
      }
      if (type === 'message_chunk') append(data.text_chunk);
      if (type === 'message_complete') finish(data.message_content);
      if (type === 'round_complete') finish(data.round?.response?.message);
    }
  } else {
    const data = await response.json();
    conversationId = data.conversation_id ?? conversationId;
    finish(data.response?.message);
  }
  if (!complete || !text.trim()) throw new Error('Agent Builder 응답이 비어 있거나 중단되었습니다.');
  send('done', { conversation_id: conversationId ?? null, steps: [] });
}
