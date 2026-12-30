"use client";

import { useEffect, useRef, useState } from "react";
import { syncMyNotesToRag } from "@/app/rag-actions";
import { CHAT_FAILED, chatMessageTooLong } from "@/lib/ai/messages";
import { isChatSessionId, MAX_CHAT_MESSAGE_CHARS } from "@/lib/rag/limits";

export interface ChatSource {
  url: string;
  title: string;
  score: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: ChatSource[];
  timestamp: number;
}

const SESSION_STORAGE_KEY = "denotes-rag-session-id";

function newId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Shared chat state/actions behind the AI assistant: the floating
 * messenger widget (RagChatWidget, used on every screen except home).
 * Keeping the send/sync/reset logic and session-id handling in one hook
 * keeps any future surface in sync with it.
 */
export function useRagChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInputState] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set instead of sending. Goes once the text in the box fits; other errors stay while editing.
  const [tooLong, setTooLong] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const sessionIdRef = useRef<string>("");
  // Counts conversations, so a reply to an earlier one is ignored.
  const conversationRef = useRef(0);
  // The text in the box now, for a reply that arrives later.
  const inputRef = useRef("");
  const setInput = (text: string) => {
    inputRef.current = text;
    setInputState(text);
    if (text.trim().length <= MAX_CHAT_MESSAGE_CHARS) setTooLong(null);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      let sid = window.localStorage.getItem(SESSION_STORAGE_KEY);
      if (!isChatSessionId(sid)) {
        sid = newId();
        window.localStorage.setItem(SESSION_STORAGE_KEY, sid);
      }
      sessionIdRef.current = sid;
    } catch {
      // localStorage can throw in private browsing / disabled storage;
      // fall back to an in-memory session id for this page load.
      sessionIdRef.current = newId();
    }
  }, []);

  /** `override` lets a caller (e.g. a suggestion chip) send a specific
   * question without first having to route it through the input box. */
  async function sendMessage(override?: string) {
    const question = (override ?? input).trim();
    if (!question || loading) return;
    if (question.length > MAX_CHAT_MESSAGE_CHARS) {
      setTooLong(chatMessageTooLong(question.length));
      return;
    }

    const conversation = conversationRef.current;
    const questionId = newId();
    setMessages((prev) => [
      ...prev,
      { id: questionId, role: "user", content: question, timestamp: Date.now() },
    ]);
    setInput("");
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/rag/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, sessionId: sessionIdRef.current }),
      }).catch(() => null);
      // A platform error page is not JSON.
      const data = await res?.json().catch(() => null);

      if (conversation !== conversationRef.current) return;

      if (!res?.ok || !data) {
        setError(typeof data?.error === "string" ? data.error : CHAT_FAILED);
        // Back into the box, unless something new was typed. Its bubble goes, so sending it again shows it once.
        if (!inputRef.current.trim()) {
          setInput(question);
          setMessages((prev) => prev.filter((m) => m.id !== questionId));
        }
        return;
      }

      setMessages((prev) => [
        ...prev,
        { id: newId(), role: "assistant", content: data.answer, sources: data.sources, timestamp: Date.now() },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function syncMyNotes() {
    if (syncing) return;
    setSyncing(true);
    setSyncStatus(null);
    try {
      const result = await syncMyNotesToRag();
      if (result.success) {
        setLastSyncedAt(new Date());
        setSyncStatus(
          result.summary.chunksStored > 0
            ? `Indexed ${result.summary.requested} note${result.summary.requested === 1 ? "" : "s"}/topic${result.summary.requested === 1 ? "" : "s"} for chat.`
            : "No notes or topics to index yet."
        );
      } else {
        setSyncStatus(result.error);
      }
    } catch {
      setSyncStatus("Failed to sync your notes");
    } finally {
      setSyncing(false);
    }
  }

  async function resetChat() {
    conversationRef.current += 1;
    setMessages([]);
    setError(null);
    setTooLong(null);
    try {
      await fetch("/api/rag/chat/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionIdRef.current }),
      });
    } catch {
      // Non-critical - the UI has already cleared locally.
    }
  }

  return {
    messages,
    input,
    setInput,
    loading,
    error: tooLong ?? error,
    syncing,
    syncStatus,
    lastSyncedAt,
    sendMessage,
    syncMyNotes,
    resetChat,
  };
}
