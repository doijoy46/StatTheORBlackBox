import { NextRequest, NextResponse } from "next/server";
import { geminiModel } from "@/lib/gemini";
import { createClient } from "@/lib/supabase/server";

const SYSTEM_CONTEXT = `You are an AI assistant for an Emergency Room Black Box system.
You have access to a real-time log of events automatically detected from ER video footage.
Each log entry contains: the video number, the timestamp within the video, and a clinical observation.

When answering questions, base your analysis strictly on the log entries provided.
Be concise, clinical, and direct. If the logs don't contain enough information to answer, say so.`;

export async function POST(request: NextRequest) {
  try {
    const { prompt } = await request.json();

    if (!prompt?.trim()) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    // Fetch the most recent 100 log entries from Supabase
    const supabase = await createClient();
    const { data: logs } = await supabase
      .from("er_logs")
      .select("video_index, video_time, message, created_at")
      .order("created_at", { ascending: true })
      .limit(100);

    const logContext = logs && logs.length > 0
      ? logs
          .map(
            (l) =>
              `[Video ${l.video_index + 1} | ${l.video_time}] ${l.message}`
          )
          .join("\n")
      : "No log entries recorded yet.";

    const fullPrompt = `${SYSTEM_CONTEXT}

--- ER BLACK BOX LOG ---
${logContext}
--- END OF LOG ---

User question: ${prompt}`;

    const result = await geminiModel.generateContentStream(fullPrompt);

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of result.stream) {
            const text = chunk.text();
            if (text) {
              controller.enqueue(new TextEncoder().encode(text));
            }
          }
          controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Transfer-Encoding": "chunked",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
