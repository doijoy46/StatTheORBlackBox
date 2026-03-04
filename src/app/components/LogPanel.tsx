"use client";

import { useEffect, useRef } from "react";

export interface LogEntry {
  id: number;
  videoTime: string;
  message: string;
}

export default function LogPanel({ entries }: { entries: LogEntry[] }) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries]);

  return (
    <div className="log-panel">
      {entries.length === 0 ? (
        <div className="log-empty">[ AWAITING VIDEO ANALYSIS... ]</div>
      ) : (
        entries.map((entry) => (
          <div key={entry.id} className="log-entry">
            <span className="log-time">[{entry.videoTime}]</span>
            <span className="log-message">{entry.message}</span>
          </div>
        ))
      )}
      <div ref={bottomRef} />
    </div>
  );
}
