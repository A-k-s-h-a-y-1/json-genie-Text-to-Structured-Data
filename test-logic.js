// Test harness for the core parsing/validation logic used in index.html
// (copied verbatim from the app so we can catch bugs before shipping)

function extractJsonFromText(raw) {
  if (!raw) throw new Error('Empty response from model');
  let text = raw.trim();
  // Strip markdown code fences if present (```json ... ``` or ``` ... ```)
  const fenceMatch = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) text = fenceMatch[1].trim();
  // If there's leading/trailing prose around a JSON object/array, grab the outermost braces/brackets
  if (!(text.startsWith('{') || text.startsWith('['))) {
    const firstBrace = text.indexOf('{');
    const firstBracket = text.indexOf('[');
    let start = -1;
    if (firstBrace === -1) start = firstBracket;
    else if (firstBracket === -1) start = firstBrace;
    else start = Math.min(firstBrace, firstBracket);
    if (start === -1) throw new Error('No JSON object or array found in response');
    const isArray = text[start] === '[';
    const lastIdx = isArray ? text.lastIndexOf(']') : text.lastIndexOf('}');
    if (lastIdx === -1 || lastIdx <= start) throw new Error('Malformed JSON boundaries in response');
    text = text.slice(start, lastIdx + 1);
  }
  return JSON.parse(text);
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value; // 'string' | 'number' | 'boolean' | 'object' | 'undefined'
}

function validateAgainstSchema(data, fields) {
  const results = [];
  for (const field of fields) {
    const present = Object.prototype.hasOwnProperty.call(data, field.name);
    let ok = true;
    let message = 'ok';
    if (!present) {
      ok = !field.required ? true : false;
      message = present ? 'ok' : (field.required ? 'missing required field' : 'not present (optional)');
    } else {
      const actualType = typeOf(data[field.name]);
      const expected = field.type;
      const typeMatches =
        expected === actualType ||
        (expected === 'enum' && actualType === 'string') ||
        (expected === 'date' && actualType === 'string');
      ok = typeMatches;
      message = typeMatches ? 'ok' : `expected ${expected}, got ${actualType}`;
    }
    results.push({ field: field.name, present, ok, message });
  }
  return results;
}

// ---- Tests ----
let failures = 0;
function assert(name, cond) {
  if (!cond) { console.error('FAIL:', name); failures++; }
  else console.log('PASS:', name);
}

// 1. Clean JSON object
assert('plain object', JSON.stringify(extractJsonFromText('{"a":1}')) === '{"a":1}');

// 2. Fenced with json tag
assert('fenced json', JSON.stringify(extractJsonFromText('```json\n{"a":1,"b":"x"}\n```')) === '{"a":1,"b":"x"}');

// 3. Fenced without json tag
assert('fenced plain', JSON.stringify(extractJsonFromText('```\n{"a":1}\n```')) === '{"a":1}');

// 4. Prose wrapped around JSON
assert('prose wrapped', JSON.stringify(extractJsonFromText('Sure! Here is the JSON:\n{"a":1}\nHope that helps.')) === '{"a":1}');

// 5. Array root
assert('array root', JSON.stringify(extractJsonFromText('[{"a":1},{"a":2}]')) === '[{"a":1},{"a":2}]');

// 6. Malformed -> should throw
let threw = false;
try { extractJsonFromText('not json at all'); } catch (e) { threw = true; }
assert('malformed throws', threw);

// 7. Empty string -> should throw
threw = false;
try { extractJsonFromText(''); } catch (e) { threw = true; }
assert('empty throws', threw);

// 8. Schema validation - required field missing
{
  const fields = [{ name: 'email', type: 'string', required: true }, { name: 'age', type: 'number', required: false }];
  const data = { age: 30 };
  const res = validateAgainstSchema(data, fields);
  assert('missing required flagged', res.find(r => r.field === 'email').ok === false);
  assert('optional missing ok', res.find(r => r.field === 'age') === undefined ? false : res.find(r=>r.field==='age').ok === true);
}

// 9. Schema validation - type mismatch
{
  const fields = [{ name: 'age', type: 'number', required: true }];
  const data = { age: 'thirty' };
  const res = validateAgainstSchema(data, fields);
  assert('type mismatch flagged', res[0].ok === false && /expected number, got string/.test(res[0].message));
}

// 10. Schema validation - array/object types
{
  const fields = [
    { name: 'tags', type: 'array', required: true },
    { name: 'meta', type: 'object', required: true },
  ];
  const data = { tags: ['a', 'b'], meta: { x: 1 } };
  const res = validateAgainstSchema(data, fields);
  assert('array type ok', res[0].ok === true);
  assert('object type ok', res[1].ok === true);
}

// 11. null value handling
{
  const fields = [{ name: 'nickname', type: 'string', required: false }];
  const data = { nickname: null };
  const res = validateAgainstSchema(data, fields);
  assert('null value does not crash', res[0].message === 'expected string, got null');
}

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} TEST(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
