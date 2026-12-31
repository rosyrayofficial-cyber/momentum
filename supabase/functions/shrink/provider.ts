// The only file that knows which AI company is used.
// To switch, add an entry to PROVIDERS and set the AI_PROVIDER secret in Supabase.

export type Turn = { role: 'user' | 'assistant'; content: string };
// `turns` is a whole conversation; without it `user` is the one message.
export type Prompt = { name: string; system: string; user: string; schema: Record<string, unknown>; turns?: Turn[]; maxTokens?: number };
type Options = { key: string; model: string; signal: AbortSignal };

type Provider = {
  keyName: string;                  // the Supabase secret that holds the API key
  model: string;                    // default, can be changed with the AI_MODEL secret
  send(prompt: Prompt, options: Options): Promise<{ status: number; text: string }>;
};

// Groq and Vercel both speak the same "chat completions" format; only small extras differ.
const chat = (url: string, extras: (model: string, prompt: Prompt) => Record<string, unknown>) =>
  async (prompt: Prompt, { key, model, signal }: Options) => {
    const response = await fetch(url, {
      method: 'POST',
      signal,
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: prompt.system }, ...(prompt.turns ?? [{ role: 'user', content: prompt.user }])],
        response_format: { type: 'json_schema', json_schema: { name: prompt.name, strict: true, schema: prompt.schema } },
        ...extras(model, prompt),
      }),
    });
    if (!response.ok) {
      // Only the kind of error, such as "customer_verification_required". Never any task text.
      const type = await response.json().then((body) => body?.error?.type, () => null);
      console.error(`AI refused: ${response.status} ${type ?? ''}`);
      return { status: response.status, text: '' };
    }
    const data = await response.json();
    return { status: 200, text: data.choices?.[0]?.message?.content ?? '' };
  };

export const PROVIDERS: Record<string, Provider> = {
  groq: {
    keyName: 'GROQ_API_KEY',
    model: 'openai/gpt-oss-20b',
    send: chat('https://api.groq.com/openai/v1/chat/completions', (model, prompt) => ({
      max_completion_tokens: prompt.maxTokens ?? 800,      // includes the model's own thinking
      ...(model.startsWith('openai/gpt-oss') && { reasoning_effort: 'low' }),
    })),
  },
  // Vercel AI Gateway: for where Groq can't be signed up to.
  vercel: {
    keyName: 'AI_GATEWAY_API_KEY',
    model: 'anthropic/claude-haiku-5.5',    // tested against gpt-oss-120b: right dates, no invented facts; same price
    send: chat('https://ai-gateway.vercel.sh/v1/chat/completions', (model, prompt) => ({
      max_tokens: prompt.maxTokens ?? 1500,
      // Ask for the fastest host of this model first, with little "thinking": someone is waiting.
      ...(model.startsWith('openai/gpt-oss') && { reasoning: { effort: 'low' }, providerOptions: { gateway: { order: ['groq'] } } }),
      ...(model.startsWith('anthropic/') && { reasoning_effort: 'low' }),
    })),
  },
};

// ---------- Writing down speech, and speaking (Vercel AI Gateway) ----------

const gateway = async (kind: 'transcription' | 'speech', model: string, body: unknown, { key, signal }: { key: string; signal: AbortSignal }) => {
  const response = await fetch(`https://ai-gateway.vercel.sh/v4/ai/${kind}-model`, {
    method: 'POST',
    signal,
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      'ai-gateway-protocol-version': '0.0.1',
      [`ai-${kind}-model-specification-version`]: '4',
      'ai-model-id': model,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    // Only the kind of error. Never any words.
    const type = await response.json().then((data) => data?.error?.type, () => null);
    console.error(`AI ${kind} refused: ${response.status} ${type ?? ''}`);
    return { status: response.status, data: null };
  }
  return { status: 200, data: await response.json() };
};

// Mistral's: tested on iPhone (mp4) and Chrome (webm) recordings, English and Dutch.
export async function transcribe(audio: string, mediaType: string, options: { key: string; signal: AbortSignal }) {
  const { status, data } = await gateway('transcription', 'mistral/voxtral-mini-transcribe-3.1', { audio, mediaType }, options);
  return { status, text: typeof data?.text === 'string' ? data.text : '' };
}

// Gives the words as mp3 in base64, or null.
export async function speech(text: string, options: { key: string; signal: AbortSignal }) {
  // OpenAI switches its speaking models off on 6 January 2027, so this is Mistral's.
  const { data } = await gateway('speech', 'mistral/voxtral-mini-tts-3.1', { text, voice: 'voice_478', outputFormat: 'mp3' }, options);
  return typeof data?.audio === 'string' ? data.audio as string : null;
}
