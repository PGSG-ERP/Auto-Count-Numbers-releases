// ตรวจ rules.json ที่ได้มา (จากในส่วนขยายเองหรือจาก Jed89) ก่อนใช้ — ข้อมูลผิดรูปแบบจะไม่ถูกใช้
export const RULES_SCHEMA = 1;

const isText = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;
const isList = (v, min, max) => Array.isArray(v) && v.length >= min && v.length <= max;

function checkBank(b, i) {
  if (!b || typeof b !== 'object') return `banks[${i}] is not an object`;
  if (!isText(b.name, 200)) return `banks[${i}].name is missing`;
  if (!isList(b.digits, 1, 10) || !b.digits.every((d) => Number.isInteger(d) && d >= 1 && d <= 40)) {
    return `banks[${i}].digits must be whole numbers 1-40`;
  }
  // keyword ต้องอยู่ในรูปที่ normalize แล้ว (ตัวเล็ก ไม่มีช่องว่าง) ไม่งั้นจะไม่มีวันแมตช์
  if (!isList(b.keywords, 1, 20) || !b.keywords.every((k) => isText(k, 100) && !/\s/.test(k) && k === k.toLowerCase())) {
    return `banks[${i}].keywords must be lower-case text without spaces`;
  }
  if (typeof b.color !== 'string' || !/^#[0-9a-fA-F]{3,8}$/.test(b.color)) return `banks[${i}].color must be a hex colour`;
  return null;
}

/** @returns {{ ok: true, rules: object } | { ok: false, error: string }} */
export function validateRules(value) {
  if (!value || typeof value !== 'object') return { ok: false, error: 'rules is not an object' };
  if (value.schema !== RULES_SCHEMA) return { ok: false, error: `unsupported rules schema ${value.schema}` };
  if (!isList(value.blockedUrls, 0, 200) || !value.blockedUrls.every((u) => isText(u, 200))) {
    return { ok: false, error: 'blockedUrls must be a list of text' };
  }
  if (!isList(value.banks, 1, 200)) return { ok: false, error: 'banks must be a non-empty list' };
  for (let i = 0; i < value.banks.length; i++) {
    const error = checkBank(value.banks[i], i);
    if (error) return { ok: false, error };
  }
  return {
    ok: true,
    rules: {
      schema: RULES_SCHEMA,
      blockedUrls: [...value.blockedUrls],
      banks: value.banks.map((b) => ({ name: b.name, digits: [...b.digits], keywords: [...b.keywords], color: b.color })),
    },
  };
}
