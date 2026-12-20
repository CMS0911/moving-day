/*
 * Moving Day (이삿날) — Lambda Function URL handler.
 *
 * POST { action: "extract", text?, image? }  → lease contract → strict JSON fields
 * POST { action: "ask", question, rules[] }  → grounded answer over the app's rule base
 * GET                                         → health check
 *
 * Uses Amazon Bedrock (Amazon Nova Lite, on-demand) through the AWS SDK v3
 * bundled in the Node.js Lambda runtime. No secrets are in this file.
 */
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import * as core from './core.mjs';

const client = new BedrockRuntimeClient({});
const MAX_BODY = 6_500_000; // bytes: a 3 MB photo in base64 + text

async function converse({ system, messages, maxTokens }) {
  const res = await client.send(
    new ConverseCommand({
      modelId: core.MODEL_ID,
      system: [{ text: system }],
      messages,
      inferenceConfig: { maxTokens, temperature: 0 }
    })
  );
  const text = (res.output?.message?.content || [])
    .map((c) => c.text)
    .filter(Boolean)
    .join('\n');
  return { text, usage: res.usage || {} };
}

export const handler = async (event) => {
  const method = event?.requestContext?.http?.method || (event?.httpMethod || 'POST');
  if (method === 'GET') {
    return core.response(200, { ok: true, service: 'moving-day-ai', model: core.MODEL_ID });
  }
  if (method === 'OPTIONS') {
    return { statusCode: 204, body: '' };
  }

  const rawBody = event?.body || '';
  if (event?.isBase64Encoded) {
    return core.response(400, { error: 'invalid_request' });
  }
  if (rawBody.length > MAX_BODY) {
    return core.response(413, { error: 'payload_too_large' });
  }

  let body;
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    return core.response(400, { error: 'invalid_json' });
  }

  const action = body.action;

  try {
    if (action === 'extract') {
      const { errors, text, image } = core.validateExtractRequest(body);
      if (errors.length) return core.response(400, { error: 'invalid_request', details: errors });
      const today = core.isValidDateString(body.today) ? body.today : undefined;
      const messages = core.buildExtractMessages({ text, image, today });
      const { text: modelText, usage } = await converse({
        system: core.EXTRACT_SYSTEM_PROMPT,
        messages,
        maxTokens: 500
      });
      const parsed = core.extractJsonObject(modelText);
      const result = core.sanitizeExtraction(parsed);
      console.log(JSON.stringify({ action, ok: true, parsed: !!parsed, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens }));
      return core.response(200, { ok: true, result, model: core.MODEL_ID });
    }

    if (action === 'ask') {
      const { errors, question, rules } = core.validateAskRequest(body);
      if (errors.length) return core.response(400, { error: 'invalid_request', details: errors });
      if (!rules.length) return core.response(400, { error: 'invalid_request', details: ['rules are required'] });
      const messages = core.buildAskMessages({ question, rules });
      const { text: answer, usage } = await converse({
        system: core.ASK_SYSTEM_PROMPT,
        messages,
        maxTokens: 400
      });
      const clean = core.clampText(answer || '', 1500).trim();
      const cited = core.collectCitations(clean, rules);
      console.log(JSON.stringify({ action, ok: true, cited: cited.length, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens }));
      return core.response(200, { ok: true, answer: clean, cited, model: core.MODEL_ID });
    }

    return core.response(400, { error: 'unknown_action' });
  } catch (err) {
    const name = err?.name || 'Error';
    const status = name === 'ThrottlingException' ? 429 : name === 'AccessDeniedException' ? 502 : 500;
    console.log(JSON.stringify({ action, ok: false, error: name }));
    return core.response(status, { error: 'bedrock_error', code: name });
  }
};
