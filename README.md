# JSON Genie — Text to Structured Data

Turns unstructured text (emails, invoices, reviews, meeting notes, resumes — anything)
into clean, schema-validated JSON, using Claude as the extraction engine.

## What it does

1. You define a **target schema**: field names, types (`string`, `number`, `boolean`,
   `array`, `object`, `date`, `enum`), which fields are required, and short
   descriptions to guide extraction.
2. You paste or write **source text**.
3. The app builds a strict extraction prompt from your schema, sends it to Claude,
   and parses the response back into JSON — even if the model wraps it in
   markdown fences or a sentence of preamble.
4. The result is **validated against your schema**: missing required fields,
   type mismatches, and invalid enum values are flagged field-by-field.
5. You can copy the JSON, download it as a `.json` file, or revisit past
   extractions from the session history.

Five ready-made templates are included (contact card, invoice, product review,
meeting notes, plus a blank custom schema) so it's usable the moment it loads.

## Project structure

```
json-genie/
├── index.html          ← Demo build: runs directly inside a Claude.ai artifact
│                          (uses the artifact's built-in Claude API access — no key needed)
├── test-logic.js        ← Unit tests for the parsing/validation engine
├── verify_enum.js        ← Extra tests for enum + date field validation
└── deploy/              ← Standalone, deployable version
    ├── server.js         ← Express backend — holds your real API key, proxies to Claude
    ├── package.json
    ├── .env.example
    └── public/
        └── index.html    ← Same UI, calls your backend at /api/extract instead of
                             calling api.anthropic.com directly from the browser
```

**Why two versions?** The `index.html` at the root works immediately inside
Claude.ai because artifacts get proxied access to the Claude API. But a real
API key should never sit in client-side JavaScript that anyone can view —
so `deploy/` is the version you'd actually ship: the browser talks to your
own small Express server, and the server holds the key.

## Running the deployable version

```bash
cd deploy
npm install
cp .env.example .env      # then paste your real ANTHROPIC_API_KEY into .env
npm start
```

Visit `http://localhost:3000`. Get an API key at
[console.anthropic.com](https://console.anthropic.com/).

## How the extraction engine works (the interesting part)

The core logic lives in three small, independently-tested functions:

- **`buildSystemPrompt(fields)`** — turns your schema into an explicit instruction:
  field names, types, required/optional, allowed enum values, and strict output
  rules (no markdown fences, `null` for missing scalars, `[]` for missing arrays,
  don't invent data).
- **`extractJsonFromText(raw)`** — defensively recovers a JSON object even if the
  model adds a code fence or a sentence of commentary, by locating the outermost
  matching braces/brackets rather than assuming a perfectly clean response.
- **`validateAgainstSchema(data, fields)`** — checks presence, type, and (for enum
  fields) membership in the allowed value list, returning a pass/fail reason per field.

These three functions are covered by `test-logic.js` and `verify_enum.js`,
which check: clean JSON, fenced JSON (with and without the `json` tag),
JSON with surrounding prose, array-rooted responses, malformed/empty input,
missing required fields, type mismatches, array/object typing, null handling,
enum validation, and date-as-string handling. All pass.

## Things worth mentioning if you present this project

- **Schema-driven prompting**: the extraction prompt is generated, not hand-written,
  so the same engine works for any schema without code changes.
- **Defensive parsing**: LLMs don't always return perfectly clean JSON even when
  told to — the app handles fences, stray prose, and partial garbage gracefully
  instead of crashing.
- **Validation as a separate concern**: extraction and validation are decoupled,
  so you can see exactly *why* a field failed (wrong type vs. missing vs. invalid
  enum value) rather than just "it didn't work."
- **Security-conscious design**: the demo build is clearly labeled as using the
  artifact's built-in API access, and a separate deployable build keeps the real
  key server-side — worth mentioning given your interest in security work.

## Possible extensions

- Batch mode: paste multiple text blocks, extract all, export as a single JSON array or CSV.
- Confidence flags: ask the model to mark fields it inferred vs. found explicitly.
- Nested schemas: support `object`-type fields with their own sub-schema.
- Swap the backend model call for `claude-fable-5` or a smaller/cheaper model and compare extraction accuracy.
