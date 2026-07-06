function extractJsonFromText(raw) {
  if (!raw) throw new Error("Empty response from model");
  let text = raw.trim();
  const fenceMatch = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) text = fenceMatch[1].trim();
  if (!(text.startsWith("{") || text.startsWith("["))) {
    const firstBrace = text.indexOf("{");
    const firstBracket = text.indexOf("[");
    let start = -1;
    if (firstBrace === -1) start = firstBracket;
    else if (firstBracket === -1) start = firstBrace;
    else start = Math.min(firstBrace, firstBracket);
    if (start === -1) throw new Error("No JSON object or array found in the model's response");
    const isArray = text[start] === "[";
    const lastIdx = isArray ? text.lastIndexOf("]") : text.lastIndexOf("}");
    if (lastIdx === -1 || lastIdx <= start) throw new Error("Malformed JSON boundaries in the model's response");
    text = text.slice(start, lastIdx + 1);
  }
  return JSON.parse(text);
}
function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}
function validateAgainstSchema(data, schemaFields) {
  const results = [];
  for (const field of schemaFields) {
    const present = Object.prototype.hasOwnProperty.call(data, field.name);
    let ok = true, message = "ok";
    if (!present) {
      ok = !field.required;
      message = field.required ? "missing required field" : "not present (optional)";
    } else {
      const value = data[field.name];
      const actualType = typeOf(value);
      let typeMatches =
        field.type === actualType ||
        ((field.type === "date") && actualType === "string") ||
        ((field.type === "enum") && actualType === "string");
      if (typeMatches && field.type === "enum" && Array.isArray(field.allowedValues) && field.allowedValues.length) {
        typeMatches = field.allowedValues.includes(value);
        if (!typeMatches) message = `value "${value}" not in [${field.allowedValues.join(", ")}]`;
      }
      ok = typeMatches;
      if (ok) message = "ok";
      else if (message === "ok") message = `expected ${field.type}, got ${actualType}`;
    }
    results.push({ field: field.name, present, ok, message });
  }
  return results;
}

let fails=0;
function assert(name,c){ if(!c){console.error("FAIL",name);fails++;} else console.log("PASS",name); }

// enum valid
{
  const fields=[{name:"sentiment",type:"enum",required:true,allowedValues:["positive","neutral","negative"]}];
  const r = validateAgainstSchema({sentiment:"positive"}, fields);
  assert("enum valid value ok", r[0].ok===true);
}
// enum invalid
{
  const fields=[{name:"sentiment",type:"enum",required:true,allowedValues:["positive","neutral","negative"]}];
  const r = validateAgainstSchema({sentiment:"mixed"}, fields);
  assert("enum invalid value flagged", r[0].ok===false && /not in/.test(r[0].message));
}
// date as string
{
  const fields=[{name:"date",type:"date",required:true}];
  const r = validateAgainstSchema({date:"2026-06-12"}, fields);
  assert("date string ok", r[0].ok===true);
}
// date wrong type
{
  const fields=[{name:"date",type:"date",required:true}];
  const r = validateAgainstSchema({date:12345}, fields);
  assert("date wrong type flagged", r[0].ok===false);
}
// markdown fenced with prose + fence
{
  const raw = "```json\n{\"a\":1,\"tags\":[\"x\",\"y\"]}\n```";
  const parsed = extractJsonFromText(raw);
  assert("fenced array field parses", JSON.stringify(parsed)===JSON.stringify({a:1,tags:["x","y"]}));
}

console.log(fails===0? "ALL PASS":"FAILURES: "+fails);
process.exit(fails===0?0:1);
