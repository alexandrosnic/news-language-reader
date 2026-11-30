import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { and, eq } from 'drizzle-orm';
import { ITEMS_PER_SOURCE_PER_DAY, MODEL_MAX_OUTPUT_TOKENS } from '@/config/tuning';
import { HOME_LANGS } from '@/config/languages';
import type { Lang } from '@/core/types';
import { db as defaultDb } from '@/db/client';
import { items, translations } from '@/db/schema';
import { getSource } from '@/feeds/sources';
import { attemptsInWindow, logAttempt, needsTranslation } from './budget';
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
// `stopReason` is the API's stop_reason when the response got that far (e.g. 'max_tokens').
export class BadModelOutput extends Error {
  constructor(
    message: string,
    readonly usage?: TokenUsage,
    readonly stopReason?: string,
  ) {
    super(message);
  }
}

// Short reason for an unusable answer, as recorded in the attempts log and the cost sample.
export function failureReason(err: BadModelOutput | RecordMismatch): string {
  if (err instanceof RecordMismatch) return 'mismatch';
  return err.stopReason ? `bad output: ${err.stopReason}` : 'bad output';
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
      max_tokens: MODEL_MAX_OUTPUT_TOKENS,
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
    throw new BadModelOutput(`model stopped with ${response.stop_reason}`, usage, response.stop_reason);
  }
  if (!response.parsed_output) {
    throw new BadModelOutput('model output did not match the schema', usage, response.stop_reason ?? undefined);
  }
  return { output: response.parsed_output, usage };
}

export const defaultModelCall: ModelCall = async (args) => {
  const model = process.env.TRANSLATE_MODEL;
  if (!model) throw new Error('TRANSLATE_MODEL is not set; it names the model used for translation');
  return (await callModel(model, args)).output;
};

export type TranslateResult = 'ok' | 'failed' | 'fresh' | 'capped';

// `database` is injectable so tests can use the test database. Every model call is logged in
// translation_attempts before the next step; no call is made once the pair has used
// ITEMS_PER_SOURCE_PER_DAY calls in the window ('capped' when that stopped the first call).
// A thrown error that is not bad output is logged and rethrown, and stores no translation.
export async function translateItem(
  itemId: string,
  target: Lang,
  call: ModelCall = defaultModelCall,
  database: typeof defaultDb = defaultDb,
  now: Date = new Date(),
): Promise<TranslateResult> {
  const [item] = await database.select().from(items).where(eq(items.id, itemId));
  if (!item) throw new Error(`Item ${itemId} not found`);

  const [stale] = await database
    .select({ id: items.id })
    .from(items)
    .leftJoin(translations, and(eq(translations.itemId, items.id), eq(translations.targetLang, target)))
    .where(and(eq(items.id, itemId), needsTranslation(now)));
  if (!stale) return 'fresh';

  const home = getSource(item.sourceId)?.homeLang ?? HOME_LANGS[0];
  const log = (outcome: 'ok' | 'failed' | 'error', reason?: string) =>
    logAttempt(database, { itemId, targetLang: target, sourceId: item.sourceId, attemptedAt: now, outcome, reason });
  let record = null;
  let calls = 0;
  for (let attempt = 0; attempt < 2 && !record; attempt++) {
    if ((await attemptsInWindow(item.sourceId, target, now, database)) >= ITEMS_PER_SOURCE_PER_DAY) break;
    calls++;
    try {
      const raw = await call({ headline: item.headline, body: item.body, home, target });
      const parsed = ModelOutput.safeParse(raw);
      if (!parsed.success) {
        await log('failed', 'bad output: schema');
        continue;
      }
      record = toRecord(parsed.data, item.headline, item.body, target);
      await log('ok');
    } catch (err) {
      if (err instanceof RecordMismatch || err instanceof BadModelOutput) {
        await log('failed', failureReason(err));
        continue;
      }
      await log('error', err instanceof Error ? err.message : String(err));
      throw err;
    }
  }
  if (calls === 0) return 'capped';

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
