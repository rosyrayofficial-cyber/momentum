// The only file that knows which AI company is used.
// To switch, add an entry to PROVIDERS and set the AI_PROVIDER secret in Supabase.

export type Prompt = { name: string; system: string; user: string; schema: Record<string, unknown> };
type Options = { key: string; model: string; signal: AbortSignal };

type Provider = {
  keyName: string;                  // the Supabase secret that holds the API key
  model: string;                    // default, can be changed with the AI_MODEL secret
  send(prompt: Prompt, options: Options): Promise<{ status: number; text: string }>;
};

// Groq and Vercel both speak the same "chat completions" format; only small extras differ.
const chat = (url: string, extras: (model: string) => Record<string, unknown>) =>
  async (prompt: Prompt, { key, model, signal }: Options) => {
    const response = await fetch(url, {
      method: 'POST',
      signal,
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }],
        response_format: { type: 'json_schema', json_schema: { name: prompt.name, strict: true, schema: prompt.schema } },
        ...extras(model),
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
    send: chat('https://api.groq.com/openai/v1/chat/completions', (model) => ({
      max_completion_tokens: 800,             // includes the model's own thinking
      ...(model.startsWith('openai/gpt-oss') && { reasoning_effort: 'low' }),
    })),
  },
  // Vercel AI Gateway: for where Groq can't be signed up to.
  vercel: {
    keyName: 'AI_GATEWAY_API_KEY',
    model: 'openai/gpt-oss-120b',           // the 20b model got lost part-way through a task
    send: chat('https://ai-gateway.vercel.sh/v1/chat/completions', (model) => ({
      max_tokens: 1500,
      // Ask for the fastest host of this model first, with little "thinking": someone is waiting.
      ...(model.startsWith('openai/gpt-oss') && { reasoning: { effort: 'low' }, providerOptions: { gateway: { order: ['groq'] } } }),
    })),
  },
};
