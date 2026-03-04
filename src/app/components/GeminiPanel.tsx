"use client";

import { useEffect, useRef, useState } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

export default function GeminiPanel() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSubmit = async () => {
    if (!input.trim() || streaming) return;

    const prompt = input.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: prompt }]);
    setStreaming(true);

    // Placeholder for streaming response
    setMessages((prev) => [...prev, { role: "assistant", content: "" }]);

    try {
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });

      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: "Request failed" }));
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { role: "assistant", content: `ERROR: ${err.error}` };
          return next;
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = {
            role: "assistant",
            content: next[next.length - 1].content + text,
          };
          return next;
        });
      }
    } catch {
      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = { role: "assistant", content: "ERROR: Network failure." };
        return next;
      });
    } finally {
      setStreaming(false);
    }
  };

  return (
    <div className="gemini-panel" onClick={() => inputRef.current?.focus()}>
      {/* Message history */}
      <div className="gemini-messages">
        {messages.length === 0 && (
          <div className="gemini-empty">Awaiting input...</div>
        )}
        {messages.map((msg, i) => (
          <div key={i} className={`gemini-msg gemini-msg--${msg.role}`}>
            {msg.role === "user" ? (
              <span className="gemini-user-line">&gt;&nbsp;{msg.content}</span>
            ) : (
              <span className="gemini-assistant-text">
                {msg.content}
                {streaming && i === messages.length - 1 && (
                  <span className="cursor" />
                )}
              </span>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Prompt line */}
      <div className="gemini-prompt-line">
        <span>&gt;&nbsp;</span>
        <span>{input}</span>
        {!streaming && <span className="cursor" />}
      </div>

      <input
        ref={inputRef}
        className="sr-only"
        autoFocus
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSubmit();
        }}
        disabled={streaming}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
      />
    </div>
  );
}
