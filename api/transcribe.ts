import { GoogleGenAI } from "@google/genai";

interface ApiRequest {
  method?: string;
  body?: {
    audioBase64?: unknown;
    mimeType?: unknown;
    language?: unknown;
  };
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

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
        error: "API key is missing. Add GEMINI_API_KEY in Vercel Environment Variables.",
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
    res.status(200).json({ transcript, language });
  } catch (err) {
    const status =
      typeof (err as { status?: number })?.status === "number"
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error ? err.message : "Failed to transcribe audio.";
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
