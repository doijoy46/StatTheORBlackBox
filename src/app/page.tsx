"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import LogPanel, { LogEntry } from "./components/LogPanel";
import GeminiPanel from "./components/GeminiPanel";

const VIDEO_COUNT = 4;
const CAPTURE_INTERVAL_MS = 500;
const AUDIO_WINDOW_MS = 2000; // sliding window of audio sent to Gemini each cycle

type CaptureableVideo = HTMLVideoElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve((reader.result as string).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export default function Home() {
  const [videoIndex, setVideoIndex] = useState(0);
  const [logEntries, setLogEntries] = useState<LogEntry[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const captureStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Array<{ blob: Blob; t: number }>>([]);
  const audioMimeTypeRef = useRef<string>("");
  const hasUnmutedRef = useRef(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const analyzingRef = useRef(false);
  const videoIndexRef = useRef(videoIndex);
  useEffect(() => { videoIndexRef.current = videoIndex; }, [videoIndex]);

  // Unmute on first user interaction; remember so subsequent videos also unmute
  useEffect(() => {
    const unmute = () => {
      hasUnmutedRef.current = true;
      if (videoRef.current) videoRef.current.muted = false;
    };
    window.addEventListener("click", unmute);
    window.addEventListener("keydown", unmute);
    return () => {
      window.removeEventListener("click", unmute);
      window.removeEventListener("keydown", unmute);
    };
  }, []);

  const captureAndAnalyze = useCallback(async () => {
    const video = videoRef.current as CaptureableVideo | null;
    if (!video || video.paused || video.ended || analyzingRef.current) return;

    analyzingRef.current = true;
    try {
      // Capture frame
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 360;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const frameData = canvas.toDataURL("image/jpeg", 0.7).split(",")[1];
      const videoTime = formatTime(video.currentTime);

      // Lazily initialize captureStream once video is unmuted
      if (!captureStreamRef.current && !video.muted) {
        const getStream = video.captureStream ?? video.mozCaptureStream;
        if (getStream) captureStreamRef.current = getStream.call(video);
      }

      // Lazily start continuous MediaRecorder (100ms chunks → rolling buffer)
      if (captureStreamRef.current && !mediaRecorderRef.current) {
        const tracks = captureStreamRef.current.getAudioTracks();
        const mimeType =
          ["audio/webm", "audio/ogg", "audio/mp4"].find((m) =>
            MediaRecorder.isTypeSupported(m)
          ) ?? "";
        if (tracks.length && mimeType) {
          audioMimeTypeRef.current = mimeType;
          const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType });
          recorder.ondataavailable = (e) => {
            if (e.data.size > 0) {
              const now = Date.now();
              audioChunksRef.current.push({ blob: e.data, t: now });
              // Keep only last 3s to cap memory
              audioChunksRef.current = audioChunksRef.current.filter(
                (c) => c.t > now - 3000
              );
            }
          };
          recorder.start(100);
          mediaRecorderRef.current = recorder;
        }
      }

      // Assemble last AUDIO_WINDOW_MS of buffered audio (no waiting — instant)
      let audioData: string | null = null;
      let audioMimeType: string | null = null;
      const mimeType = audioMimeTypeRef.current;
      if (mimeType) {
        const cutoff = Date.now() - AUDIO_WINDOW_MS;
        const recentBlobs = audioChunksRef.current
          .filter((c) => c.t >= cutoff)
          .map((c) => c.blob);
        if (recentBlobs.length > 0) {
          const blob = new Blob(recentBlobs, { type: mimeType });
          audioData = await blobToBase64(blob).catch(() => null);
          if (audioData) audioMimeType = mimeType;
        }
      }

      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          frameData,
          audioData,
          audioMimeType,
          videoTime,
          videoIndex: videoIndexRef.current,
        }),
      });

      if (res.ok) {
        const { log } = await res.json();
        if (log) {
          setLogEntries((prev) => [
            ...prev,
            { id: Date.now(), videoTime, message: log },
          ]);
        }
      }
    } finally {
      analyzingRef.current = false;
    }
  }, []);

  const startCapture = useCallback(() => {
    if (hasUnmutedRef.current && videoRef.current) {
      videoRef.current.muted = false;
    }
    // Reset audio state for new video
    if (mediaRecorderRef.current?.state !== "inactive") {
      mediaRecorderRef.current?.stop();
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    captureStreamRef.current = null;

    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(captureAndAnalyze, CAPTURE_INTERVAL_MS);
  }, [captureAndAnalyze]);

  const stopCapture = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (mediaRecorderRef.current?.state !== "inactive") {
      mediaRecorderRef.current?.stop();
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    captureStreamRef.current = null;
  }, []);

  useEffect(() => () => stopCapture(), [stopCapture]);

  return (
    <div className="terminal-screen">
      <div className="scanlines" />
      <div className="vignette" />
      <div className="flicker" />

      <div className="terminal-body">
        <h1 className="terminal-title">STAT the Agentic OR BlackBox</h1>
        <div className="panel-divider-h" />

        <div className="panels">
          <div className="panel panel-left">
            <div className="panel-label">
              {`[ VIDEO FEED ${videoIndex + 1}/${VIDEO_COUNT} ]`}
            </div>
            <div className="video-container">
              <video
                key={videoIndex}
                ref={videoRef}
                className="video-player"
                autoPlay
                muted
                playsInline
                onPlay={startCapture}
                onEnded={() => {
                  stopCapture();
                  setVideoIndex((prev) => (prev + 1) % VIDEO_COUNT);
                }}
              >
                <source src={`/api/video/${videoIndex}`} type="video/mp4" />
              </video>
            </div>
          </div>

          <div className="panel-divider-v" />

          <div className="panel panel-right">
            {/* Top half: log */}
            <div className="right-sub-panel">
              <div className="panel-label">[ ER BLACK BOX LOG ]</div>
              <LogPanel entries={logEntries} />
            </div>

            <div className="panel-divider-h" />

            {/* Bottom half: Gemini terminal */}
            <div className="right-sub-panel">
              <div className="panel-label">[ GEMINI TERMINAL ]</div>
              <GeminiPanel />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
