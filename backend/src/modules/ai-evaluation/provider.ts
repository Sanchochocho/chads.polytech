import { env } from '../../config/env.js';

export type ParticipantFrames = { userId: string; frames: Buffer[] };
export type ParticipantScore = { userId: string; score: number; presentationNotes: string };
export type EvaluationResult = { provider: string; model: string; promptVersion: string; results: ParticipantScore[] };

export interface AiEvaluationProvider {
  evaluateBattle(input: { battleId: string; participants: ParticipantFrames[] }): Promise<EvaluationResult>;
}

function readOutputText(payload: any): string {
  if (typeof payload?.output_text === 'string') return payload.output_text;
  const parts: string[] = [];
  for (const item of payload?.output ?? []) {
    for (const content of item?.content ?? []) if (content?.type === 'output_text' && typeof content.text === 'string') parts.push(content.text);
  }
  if (!parts.length) throw new Error('AI provider returned no structured text');
  return parts.join('\n');
}

export class OpenAiEvaluationProvider implements AiEvaluationProvider {
  async evaluateBattle(input: { battleId: string; participants: ParticipantFrames[] }): Promise<EvaluationResult> {
    if (!env.AI_API_KEY) throw new Error('AI provider is not configured');
    if (input.participants.length !== 2) {
      throw new Error('Expected exactly two participants with three frames each');
    }

    // With noUncheckedIndexedAccess enabled, array indexes may be undefined.
    // Check both entries explicitly before using their frames and user IDs.
    const participantA = input.participants[0];
    const participantB = input.participants[1];
    if (!participantA || !participantB) {
      throw new Error('Expected exactly two participants with three frames each');
    }
    if (participantA.frames.length !== 3 || participantB.frames.length !== 3) {
      throw new Error('Expected exactly two participants with three frames each');
    }
    const content: any[] = [{
      type: 'input_text',
      text: `Evaluate this opt-in entertainment match's visual presentation only, using the same consistent criteria for both adult participants. This is a subjective game score, not objective beauty or personal worth. Consider the visible styling, grooming, pose, lighting and overall presentation in the supplied still frames, not identity or sensitive traits. Do not infer age, ethnicity, emotion, health, personality or any other sensitive characteristic. Do not identify anyone. Return neutral, non-insulting notes, at most 180 characters each. Give each participant an integer score from 0 through 100. Participant A userId is exactly ${participantA.userId}; their three frames follow first. Participant B userId is exactly ${participantB.userId}; their three frames follow second. Use the exact IDs. Return only strict JSON matching the required schema.`
    }];
    for (const participant of [participantA, participantB]) {
      for (const frame of participant.frames) content.push({ type: 'input_image', image_url: `data:image/jpeg;base64,${frame.toString('base64')}`, detail: 'low' });
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);
    try {
      const response = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.AI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: env.AI_MODEL,
          input: [{ role: 'user', content }],
          text: { format: { type: 'json_schema', name: 'mogg_battle_scores', strict: true, schema: {
            type: 'object', additionalProperties: false, required: ['results'], properties: {
              results: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'object', additionalProperties: false, required: ['userId', 'score', 'presentationNotes'], properties: { userId: { type: 'string' }, score: { type: 'integer', minimum: 0, maximum: 100 }, presentationNotes: { type: 'string' } } } }
            }
          } } },
          max_output_tokens: 500,
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`AI provider returned HTTP ${response.status}`);
      const payload = await response.json();
      const parsed = JSON.parse(readOutputText(payload)) as { results: ParticipantScore[] };
      if (!Array.isArray(parsed.results) || parsed.results.length !== 2) throw new Error('AI response has invalid result count');
      const expectedIds = new Set(input.participants.map((participant) => participant.userId));
      const returnedIds = new Set<string>();
      for (const result of parsed.results) {
        if (!expectedIds.has(result.userId) || returnedIds.has(result.userId)) throw new Error('AI response has unexpected participant IDs');
        if (!Number.isInteger(result.score) || result.score < 0 || result.score > 100) throw new Error('AI response score out of range');
        if (typeof result.presentationNotes !== 'string' || result.presentationNotes.length > 240) throw new Error('AI response notes are invalid');
        returnedIds.add(result.userId);
      }
      return { provider: 'openai', model: env.AI_MODEL, promptVersion: 'mogg-presentation-v1', results: parsed.results.map((result) => ({ ...result, presentationNotes: result.presentationNotes.trim() })) };
    } finally {
      clearTimeout(timeout);
    }
  }
}

export class UnavailableEvaluationProvider implements AiEvaluationProvider {
  async evaluateBattle(): Promise<EvaluationResult> {
    throw new Error('AI provider is unavailable or not configured');
  }
}

export function createAiProvider(): AiEvaluationProvider {
  return env.AI_PROVIDER.toLowerCase() === 'openai' && env.AI_API_KEY ? new OpenAiEvaluationProvider() : new UnavailableEvaluationProvider();
}
