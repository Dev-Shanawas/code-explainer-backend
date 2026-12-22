import { z } from 'zod';

export const loginRequestSchema = z.object({
  username: z.string().min(1).max(100),
  password: z.string().min(1).max(200),
});

export const snippetRequestSchema = z.object({
  language: z.enum(['python', 'javascript']),
  code: z.string(),
  /** Warnings the user has already accepted. */
  confirmed: z
    .array(z.enum(['secrets', 'language', 'notCode']))
    .max(3)
    .default([]),
});

/** What the model must return for an explanation. */
export const explanationReplySchema = z.object({
  sentences: z
    .array(
      z.object({
        text: z.string().describe('One plain-English sentence. Put code names in backticks.'),
        startLine: z.number().int().describe('First line this sentence describes'),
        endLine: z.number().int().describe('Last line this sentence describes'),
        names: z.array(z.string()).describe('Every code name used in the sentence'),
      }),
    )
    .describe('2 to 4 sentences'),
  complexity: z.object({
    time: z.string().describe('Big-O time such as O(n), or "unknown"'),
    space: z.string().describe('Big-O extra space such as O(1), or "unknown"'),
    reason: z.string().describe('One sentence that also defines the variables, such as n'),
  }),
  limitation: z
    .string()
    .nullable()
    .describe('What cannot be known from this snippet alone, or null'),
});

/** What the model must return for an optimization. */
export const optimizationReplySchema = z.object({
  changed: z.boolean().describe('false when the code is already fine'),
  code: z.string().describe('The full program, or an empty string when unchanged'),
  summary: z.string().describe('One or two sentences on what changed and why, or why nothing did'),
  risks: z.string().nullable().describe('Any behavior that could differ, or null'),
});
