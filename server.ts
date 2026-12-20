import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ALLOWED_VOICES = new Set(["Puck", "Kore", "Charon", "Fenrir", "Zephyr"]);
const ALLOWED_LANGUAGES = new Set(["ur-PK", "en-US"]);

const app = express();
app.use(express.json({ limit: "20mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/transcribe", async (req, res) => {
  try {
    const audioBase64 =
      typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
    const mimeType =
      typeof req.body?.mimeType === "string" ? req.body.mimeType.trim() : "audio/wav";
    const language = req.body?.language === "en-US" ? "en-US" : "ur-PK";

    if (!audioBase64) {
      res.status(400).json({ error: "No audio data provided for transcription." });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "API key is missing. Please check Settings > Secrets.",
      });
      return;
    }

    const prompt =
      language === "ur-PK"
        ? "Transcribe this audio accurately in Urdu script (or English words if spoken in English). Return only the spoken transcript text."
        : "Transcribe this audio accurately in English. Return only the spoken transcript text.";

    const interaction = await audioAi.interactions.create({
      model: "gemini-3.5-transcribe",
      input: [
        {
          type: "audio",
          data: audioBase64,
          mime_type: mimeType || "audio/wav",
        },
        {
          type: "text",
          text: prompt,
        },
      ],
      store: false,
    });

    const transcript = (interaction.output_text || "").trim();
    res.json({ transcript, language });
  } catch (err) {
    console.error("Transcribe error:", err);
    const status =
      typeof (err as { status?: number })?.status === "number"
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error ? err.message : "Failed to transcribe audio.";

    if (status === 429 || message.includes("RESOURCE_EXHAUSTED")) {
      res.status(429).json({
        error: "Daily quota reached. Please try again later or check Settings > Secrets.",
      });
      return;
    }
    if (status === 403 || status === 401 || message.includes("API_KEY_INVALID")) {
      res.status(403).json({
        error: "API key is invalid or unauthorized. Check Settings > Secrets.",
      });
      return;
    }

    res.status(502).json({ error: message });
  }
});

app.post("/api/tts", async (req, res) => {
  try {
    const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    const rawVoice = typeof req.body?.voice === "string" ? req.body.voice : "Puck";
    const rawLanguage =
      typeof req.body?.language === "string" ? req.body.language : "ur-PK";
    const rawStyle = typeof req.body?.style === "string" ? req.body.style.trim() : "";

    if (!rawText) {
      res.status(400).json({ error: "Please enter text to convert to speech." });
      return;
    }

    if (rawText.length > 4000) {
      res.status(400).json({
        error: "Text is too long (maximum 4,000 characters per generation).",
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "API key is missing. Please check Settings > Secrets.",
      });
      return;
    }

    const voice = ALLOWED_VOICES.has(rawVoice) ? rawVoice : "Puck";
    const language = ALLOWED_LANGUAGES.has(rawLanguage) ? rawLanguage : "ur-PK";

    const textBlock: {
      type: "text";
      text: string;
      annotations?: Array<{ type: "speech_metadata"; style: string }>;
    } = {
      type: "text",
      text: rawText,
    };

    if (rawStyle) {
      textBlock.annotations = [
        {
          type: "speech_metadata",
          style: rawStyle.slice(0, 160),
        },
      ];
    }

    const interaction = await audioAi.interactions.create({
      model: "gemini-3.8-flash-lite-tts",
      input: [textBlock],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [
          {
            language,
            voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({
        error: "No audio was returned by the speech service. Please try again.",
      });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || "audio/wav",
      voice,
      language,
    });
  } catch (err) {
    console.error("TTS error:", err);
    const status =
      typeof (err as { status?: number })?.status === "number"
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error ? err.message : "Failed to generate speech.";

    if (status === 429 || message.includes("RESOURCE_EXHAUSTED")) {
      res.status(429).json({
        error: "Daily quota reached. Please try again later or check Settings > Secrets.",
      });
      return;
    }
    if (status === 403 || status === 401 || message.includes("API_KEY_INVALID")) {
      res.status(403).json({
        error: "API key is invalid or unauthorized. Check Settings > Secrets.",
      });
      return;
    }

    res.status(502).json({ error: message });
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Expert Editing Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
