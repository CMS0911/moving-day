/*
 * Moving Day (이삿날) — Amazon Bedrock helper core (pure functions, no SDK import).
 *
 * The LLM is never allowed to decide a deadline. It only (1) reads a lease
 * contract into a strict schema and (2) explains rules that are already in the
 * app's rule base. Everything it returns is validated here before it leaves.
 */

export const MODEL_ID = process.env.BEDROCK_MODEL_ID || 'amazon.nova-lite-v1:0';

export const EXTRACT_SYSTEM_PROMPT = [
  '당신은 한국 주택 임대차계약서에서 날짜·금액·주소를 뽑아 주는 추출기입니다.',
  '규칙:',
  '1. 문서에 실제로 적힌 값만 추출하세요. 추정·계산·보완 금지.',
  '2. 없거나 불확실한 필드는 null로 두고 uncertain 배열에 필드명을 추가하세요.',
  '3. 날짜는 YYYY-MM-DD 형식, 금액은 원 단위 정수로 쓰세요.',
  '4. 반드시 JSON 객체 하나만 출력하세요. 설명이나 코드 펜스 금지.',
  'JSON 스키마: {"contractDate": string|null, "moveInDate": string|null, "address": string|null, "depositKRW": number|null, "monthlyRentKRW": number|null, "uncertain": string[], "note": string}'
].join('\n');

export const ASK_SYSTEM_PROMPT = [
  '당신은 「이삿날(Moving Day)」 앱의 이사 행정 안내 도우미입니다.',
  '규칙:',
  '1. 아래 RULES에 적힌 내용만 근거로 한국어로 2~4문장 답하세요.',
  '2. 근거로 쓴 규칙의 id를 대괄호로 붙이세요. 예: "...합니다 [jeip]."',
  '3. RULES에 없는 내용은 "제공된 규칙에 없어요. 관할 주민센터나 공식 기관에 확인하세요."라고 답하고, 규칙을 지어내지 마세요.',
  '4. 기한·과태료 숫자는 RULES에 적힌 그대로만 쓰세요.',
  '5. 당신은 법률·행정 대행자가 아닙니다. 단정적인 법률 판단을 하지 마세요.'
].join('\n');

const EXTRACT_FIELDS = ['contractDate', 'moveInDate', 'address', 'depositKRW', 'monthlyRentKRW'];
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function isValidDateString(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function clampText(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/\u0000/g, '').slice(0, max);
}

/**
 * Pull the first JSON object from a model response that may include stray
 * text or code fences.
 */
export function extractJsonObject(text) {
  if (typeof text !== 'string') return null;
  let t = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  if (fence) t = fence[1].trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * Validate the model output against the allowed schema. Anything invalid
 * becomes null and is reported in `uncertain` — the model can never inject an
 * unknown field or an invented number.
 */
export function sanitizeExtraction(raw) {
  const out = {
    contractDate: null,
    moveInDate: null,
    address: null,
    depositKRW: null,
    monthlyRentKRW: null,
    uncertain: [],
    note: ''
  };
  if (!raw || typeof raw !== 'object') {
    out.uncertain = [...EXTRACT_FIELDS];
    out.note = '모델 응답을 해석하지 못했습니다. 직접 입력해 주세요.';
    return out;
  }
  const uncertain = new Set();

  for (const key of ['contractDate', 'moveInDate']) {
    const v = raw[key];
    if (isValidDateString(v)) out[key] = v;
    else if (v !== null && v !== undefined) uncertain.add(key);
    else uncertain.add(key);
  }

  if (typeof raw.address === 'string') {
    const a = raw.address.replace(/\s+/g, ' ').trim().slice(0, 160);
    if (a.length >= 5) out.address = a;
    else uncertain.add('address');
  } else {
    uncertain.add('address');
  }

  for (const key of ['depositKRW', 'monthlyRentKRW']) {
    let v = raw[key];
    if (typeof v === 'string') v = Number(v.replace(/[^\d.-]/g, ''));
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e12) out[key] = Math.round(v);
    else uncertain.add(key);
  }

  if (Array.isArray(raw.uncertain)) {
    for (const u of raw.uncertain) {
      if (typeof u === 'string' && EXTRACT_FIELDS.includes(u)) uncertain.add(u);
    }
  }
  for (const u of uncertain) if (out[u] === null) out.uncertain.push(u);
  if (!out.uncertain.length) out.uncertain = [];

  out.note = typeof raw.note === 'string' ? raw.note.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  return out;
}

export function buildExtractMessages({ text, image, today }) {
  const content = [];
  if (image && image.dataBase64) {
    const format = image.mediaType === 'image/png' ? 'png' : image.mediaType === 'image/webp' ? 'webp' : 'jpeg';
    content.push({
      image: {
        format,
        source: { bytes: Buffer.from(image.dataBase64, 'base64') }
      }
    });
  }
  const parts = [];
  if (today) parts.push(`오늘 날짜: ${today}`);
  if (text) parts.push('계약서 텍스트:\n' + text);
  if (!text && !image) parts.push('(내용 없음)');
  parts.push('위 내용에서 날짜·주소·보증금·월세를 추출해 JSON으로만 답하세요.');
  content.push({ text: parts.join('\n\n') });
  return [{ role: 'user', content }];
}

export function validateExtractRequest(body) {
  const errors = [];
  const text = clampText(body?.text || '', 6000);
  let image = null;
  if (body?.image && typeof body.image === 'object') {
    const mt = body.image.mediaType;
    const data = typeof body.image.dataBase64 === 'string' ? body.image.dataBase64 : '';
    if (!MEDIA_TYPES.includes(mt)) errors.push('unsupported image type');
    else if (data.length === 0 || data.length > 4_500_000) errors.push('image too large or empty');
    else image = { mediaType: mt, dataBase64: data };
  }
  if (!text && !image) errors.push('text or image is required');
  return { errors, text, image };
}

export function buildAskMessages({ question, rules }) {
  const lines = rules.map((r) => {
    const bits = [`[${r.id}] ${r.title}`, r.deadlineText, r.summary, r.penalty ? '안 하면: ' + r.penalty : ''].filter(Boolean);
    return '- ' + bits.join(' · ');
  });
  const userText = `질문: ${question}\n\nRULES:\n${lines.join('\n')}`;
  return [{ role: 'user', content: [{ text: userText }] }];
}

export function validateAskRequest(body) {
  const errors = [];
  const question = clampText(body?.question || '', 500).trim();
  if (question.length < 2) errors.push('question is required');
  const rulesIn = Array.isArray(body?.rules) ? body.rules.slice(0, 40) : [];
  const rules = rulesIn
    .filter((r) => r && typeof r.id === 'string' && typeof r.title === 'string')
    .map((r) => ({
      id: clampText(r.id, 40).replace(/[^a-z0-9_-]/gi, ''),
      title: clampText(r.title, 80),
      deadlineText: clampText(r.deadlineText || '', 120),
      summary: clampText(r.summary || '', 200),
      penalty: clampText(r.penalty || '', 200)
    }));
  return { errors, question, rules };
}

/**
 * Keep only citations that point at rule ids we actually sent, and report
 * whether the answer actually cited a known rule.
 */
export function collectCitations(answer, rules) {
  const known = new Set(rules.map((r) => r.id));
  const found = [];
  const re = /\[([a-z0-9_-]{2,40})\]/gi;
  let m;
  while ((m = re.exec(answer || ''))) {
    const id = m[1].toLowerCase();
    if (known.has(id) && !found.includes(id)) found.push(id);
  }
  return found;
}

export function response(statusCode, body) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body)
  };
}
