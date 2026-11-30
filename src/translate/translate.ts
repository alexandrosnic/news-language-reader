import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { and, eq } from 'drizzle-orm';
import { FAILED_RETRY_HOURS } from '@/config/tuning';
import { HOME_LANGS } from '@/config/languages';
import type { Lang } from '@/core/types';
import { db as defaultDb } from '@/db/client';
import { items, translations } from '@/db/schema';
import { getSource } from '@/feeds/sources';
import { systemPrompt, userPrompt } from './prompt';
import { ModelOutput, type ModelOutputT } from './schema';
import { RecordMismatch, toRecord } from './validate';

export { ModelOutput, type ModelOutputT } from './schema';
export { RecordMismatch, toRecord } from './validate';

export type ModelCall = (args: {
  headline: string;
  body: string;
  home: Lang;
  target: Lang;
}) => Promise<ModelOutputT>;

// The model answered, but not with a usable structured result.
// `usage` is set when the API reported it for the unusable answer (it was still billed).
export class BadModelOutput extends Error {
  constructor(
    message: string,
    readonly usage?: TokenUsage,
  ) {
    super(message);
  }
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

// The only code that talks to the Anthropic SDK. Not exercised by tests (they pass a stub).
// Returns the usage the API reports (output tokens include any thinking tokens).
export async function callModel(
  model: string,
  { headline, body, home, target }: Parameters<ModelCall>[0],
): Promise<{ output: ModelOutputT; usage: TokenUsage }> {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  let response;
  try {
    response = await client.messages.parse({
      model,
      max_tokens: 16000,
      system: systemPrompt(home, target),
      messages: [{ role: 'user', content: userPrompt(headline, body) }],
      output_config: { format: zodOutputFormat(ModelOutput) },
    });
  } catch (err) {
    // The SDK throws a plain AnthropicError ("Failed to parse structured output ...") when the text is
    // not JSON or does not match the schema. HTTP/connection errors are APIError subclasses: not ours.
    if (
      err instanceof Anthropic.AnthropicError &&
      !(err instanceof Anthropic.APIError) &&
      err.message.startsWith('Failed to parse structured output')
    ) {
      throw new BadModelOutput(err.message);
    }
    throw err;
  }
  const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
  if (response.stop_reason === 'max_tokens' || response.stop_reason === 'refusal') {
    throw new BadModelOutput(`model stopped with ${response.stop_reason}`, usage);
  }
  if (!response.parsed_output) throw new BadModelOutput('model output did not match the schema', usage);
  return { output: response.parsed_output, usage };
}

export const defaultModelCall: ModelCall = async (args) => {
  const model = process.env.TRANSLATE_MODEL;
  if (!model) throw new Error('TRANSLATE_MODEL is not set; it names the model used for translation');
  return (await callModel(model, args)).output;
};

// `database` is injectable so tests can use the test database.
export async function translateItem(
  itemId: string,
  target: Lang,
  call: ModelCall = defaultModelCall,
  database: typeof defaultDb = defaultDb,
  now: Date = new Date(),
): Promise<'ok' | 'failed' | 'fresh'> {
  const [item] = await database.select().from(items).where(eq(items.id, itemId));
  if (!item) throw new Error(`Item ${itemId} not found`);

  const [existing] = await database
    .select({
      textHash: translations.textHash,
      status: translations.status,
      createdAt: translations.createdAt,
    })
    .from(translations)
    .where(and(eq(translations.itemId, itemId), eq(translations.targetLang, target)));
  if (existing && existing.textHash === item.textHash) {
    const failedRecently =
      existing.status === 'failed' &&
      now.getTime() - existing.createdAt.getTime() < FAILED_RETRY_HOURS * 3600_000;
    if (existing.status === 'ok' || failedRecently) return 'fresh';
  }

  const home = getSource(item.sourceId)?.homeLang ?? HOME_LANGS[0];
  let record = null;
  for (let attempt = 0; attempt < 2 && !record; attempt++) {
    try {
      const raw = await call({ headline: item.headline, body: item.body, home, target });
      const parsed = ModelOutput.safeParse(raw);
      if (!parsed.success) continue;
      record = toRecord(parsed.data, item.headline, item.body, target);
    } catch (err) {
      if (!(err instanceof RecordMismatch || err instanceof BadModelOutput)) throw err;
    }
  }

  const status = record ? 'ok' : 'failed';
  await database
    .insert(translations)
    .values({ itemId, targetLang: target, status, textHash: item.textHash, record, createdAt: now })
    .onConflictDoUpdate({
      target: [translations.itemId, translations.targetLang],
      set: { status, textHash: item.textHash, record, createdAt: now },
    });
  return status;
}
