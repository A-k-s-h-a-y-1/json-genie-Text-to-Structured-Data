// JSON Genie — backend proxy (Gemini edition)
// Keeps the Gemini API key server-side. The browser never sees it.
//
// The frontend (public/index.html) sends the same request shape regardless of
// which model provider is behind it: { model, max_tokens, system, messages }.
// This server translates that into a Gemini generateContent call, then
// translates Gemini's response back into { content: [{ type: "text", text }] }
// so nothing in the frontend needs to change.
require("dotenv").config();

const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GEMINI_API_KEY;

// Default model. Other options as of mid-2026: "gemini-2.0-flash", "gemini-3.5-flash".
// Swap this (or set GEMINI_MODEL in .env) if you want a different one.
const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

if (!API_KEY) {
  console.warn(
    "[json-genie] WARNING: GEMINI_API_KEY is not set. " +
    "Requests to /api/extract will fail until you add it to your .env file."
  );
}

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/extract", async (req, res) => {
  if (!API_KEY) {
    return res.status(500).json({ error: "Server is missing GEMINI_API_KEY. See README.md." });
  }

  const { max_tokens, system, messages } = req.body || {};
  if (!system || !Array.isArray(messages) || !messages.length) {
    return res.status(400).json({ error: "Request must include 'system' and a non-empty 'messages' array." });
  }

  // JSON Genie only ever sends a single user turn, so we take the user
  // message(s) as the prompt. (Extend this if you add multi-turn later.)
  const userText = messages.filter(m => m.role === "user").map(m => m.content).join("\n\n");

  const model = DEFAULT_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  try {
    const upstream = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": API_KEY
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: userText }] }],
        generationConfig: {
          maxOutputTokens: max_tokens || 1000,
          // Ask Gemini to return raw JSON directly — removes most markdown-fence
          // and stray-prose issues before our own parser even has to deal with them.
          responseMimeType: "application/json"
        }
      })
    });

    const data = await upstream.json();

    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: data?.error?.message || "Upstream Gemini API error", raw: data });
    }

    const candidate = data?.candidates?.[0];
    const text = candidate?.content?.parts?.map(p => p.text || "").join("") || "";

    if (!text) {
      // Gemini can return an empty candidate if blocked by safety filters
      // (check candidate.finishReason) rather than throwing an HTTP error.
      const reason = candidate?.finishReason || "unknown";
      return res.status(502).json({ error: `Gemini returned no text (finishReason: ${reason}).`, raw: data });
    }

    // Translate to the Claude-shaped response the frontend already knows how to read.
    return res.json({ content: [{ type: "text", text }] });
  } catch (err) {
    console.error("[json-genie] extraction proxy error:", err);
    return res.status(502).json({ error: "Could not reach the Gemini API. Please try again." });
  }
});

app.get("/health", (req, res) => res.json({ status: "ok", provider: "gemini", model: DEFAULT_MODEL }));

app.listen(PORT, () => {
  console.log(`JSON Genie server running at http://localhost:${PORT} (using ${DEFAULT_MODEL})`);
});