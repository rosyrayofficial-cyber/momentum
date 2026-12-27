// The only file that knows which AI company is used.
// To switch, add an entry to PROVIDERS and set the AI_PROVIDER secret in Supabase.

export type Prompt = { system: string; user: string; schema: Record<string, unknown> };
type Options = { key: string; model: string; signal: AbortSignal };

export const PROVIDERS: Record<string, {
  keyName: string;                  // the Supabase secret that holds the API key
  model: string;                    // default, can be changed with the AI_MODEL secret
  send(prompt: Prompt, options: Options): Promise<{ status: number; text: string }>;
}> = {
  groq: {
    keyName: 'GROQ_API_KEY',
    model: 'openai/gpt-oss-20b',
    async send(prompt, { key, model, signal }) {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        signal,
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }],
          response_format: { type: 'json_schema', json_schema: { name: 'first_step', strict: true, schema: prompt.schema } },
          max_completion_tokens: 800,             // includes the model's own thinking
          ...(model.startsWith('openai/gpt-oss') && { reasoning_effort: 'low' }),
        }),
      });
      if (!response.ok) return { status: response.status, text: '' };
      const data = await response.json();
      return { status: 200, text: data.choices?.[0]?.message?.content ?? '' };
    },
  },
};
