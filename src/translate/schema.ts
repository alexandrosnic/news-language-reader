import { z } from 'zod';
import type { Part, Pos } from '@/core/types';

const PosSchema = z.enum(['noun', 'verb', 'adj', 'adv', 'name', 'other']);

export interface ModelOutputT {
  sentences: {
    part: Part;
    source: string;
    candidates: {
      sourceText: string;
      occurrence: number;
      lemma: string;
      meaning: string;
      display: string;
      pos: Pos;
      confident: boolean;
    }[];
    translation: { text: string; lemma: string | null; meaning: string | null; pos: Pos | null }[];
  }[];
}

export const ModelOutput: z.ZodType<ModelOutputT> = z.object({
  sentences: z.array(
    z.object({
      part: z.enum(['headline', 'body']),
      source: z.string(),
      candidates: z.array(
        z.object({
          sourceText: z.string(),
          occurrence: z.number().int(),
          lemma: z.string(),
          meaning: z.string(),
          display: z.string(),
          pos: PosSchema,
          confident: z.boolean(),
        }),
      ),
      translation: z.array(
        z.object({
          text: z.string(),
          lemma: z.string().nullable(),
          meaning: z.string().nullable(),
          pos: PosSchema.nullable(),
        }),
      ),
    }),
  ),
});
