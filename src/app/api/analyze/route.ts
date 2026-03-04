import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI, type Part } from "@google/generative-ai";
import { createClient } from "@/lib/supabase/server";

const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY!);

const PROMPT = `You are the AI observer for an Emergency Room Black Box recording system.

Analyze the provided video frame and audio clip to identify significant events worth logging, including:
- Patient condition changes, visible distress, or verbal complaints of pain
- Medical procedures (CPR, intubation, defibrillation, IV access, medication administration)
- Equipment alarms, monitor alerts, or critical readings visible or audible
- Urgent verbal orders, staff calling for help, or critical communications
- Patient arrivals, rapid deterioration, code situations, or emergency responses

If something significant is detected visually or audibly, respond with ONE concise clinical sentence (max 20 words).
If nothing significant is occurring, respond with exactly: NONE

Do not explain. Do not add commentary. Just the log entry or NONE.`;

export async function POST(request: NextRequest) {
  try {
    const { frameData, audioData, audioMimeType, videoTime, videoIndex } =
      await request.json();

    if (!frameData) {
      return NextResponse.json({ error: "No frame data" }, { status: 400 });
    }

    const model = genAI.getGenerativeModel({
      model: "gemini-3.1-flash-lite-preview",
    });

    const parts: Part[] = [
      { inlineData: { mimeType: "image/jpeg", data: frameData } },
    ];

    if (audioData && audioMimeType) {
      parts.push({ inlineData: { mimeType: audioMimeType, data: audioData } });
    }

    const result = await model.generateContent([...parts, PROMPT]);

    const text = result.response.text().trim();
    const log = text.toUpperCase() === "NONE" || text === "" ? null : text;

    if (log) {
      const supabase = await createClient();
      await supabase.from("er_logs").insert({
        video_index: videoIndex ?? 0,
        video_time: videoTime ?? "00:00:00",
        message: log,
      });
    }

    return NextResponse.json({ log });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Analysis failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
