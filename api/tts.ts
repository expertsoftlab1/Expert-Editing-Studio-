import { GoogleGenAI } from "@google/genai";

interface ApiRequest {
  method?: string;
  body?: {
    text?: unknown;
    voice?: unknown;
    language?: unknown;
    style?: unknown;
  };
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

const ALLOWED_VOICES = new Set(["Puck", "Kore", "Charon", "Fenrir", "Zephyr"]);
const ALLOWED_LANGUAGES = new Set(["ur-PK", "en-US"]);

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
});

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed." });
    return;
  }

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
        error: "API key is missing. Add GEMINI_API_KEY in Vercel Environment Variables.",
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
        speech_config: [{ language, voice }],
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

    res.status(200).json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || "audio/wav",
      voice,
      language,
    });
  } catch (err) {
    const status =
      typeof (err as { status?: number })?.status === "number"
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error ? err.message : "Failed to generate speech.";
    if (status === 429 || message.includes("RESOURCE_EXHAUSTED")) {
      res.status(429).json({ error: "Daily quota reached. Please try again later." });
      return;
    }
    if (status === 403 || status === 401 || message.includes("API_KEY_INVALID")) {
      res.status(403).json({
        error: "API key is invalid or unauthorized. Check Vercel Environment Variables.",
      });
      return;
    }
    res.status(502).json({ error: message });
  }
}
