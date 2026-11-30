"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { adminIngestRagUrls, adminResetRagKnowledgeBase } from "@/app/rag-actions";
import {
  describeHealth,
  describeIngestResult,
  parseUrlLines,
  type HealthDescription,
} from "@/lib/admin/knowledge";
import ConfirmDialog from "./ConfirmDialog";
import { BTN_DANGER_OUTLINE, BTN_OUTLINE, BTN_PRIMARY, FOCUS } from "./ui";

export default function KnowledgeClient() {
  const [health, setHealth] = useState<HealthDescription | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const [urlText, setUrlText] = useState("");
  const [running, setRunning] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<{ text: string; failedUrls: string[] } | null>(null);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetMessage, setResetMessage] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const resetOpenerRef = useRef<HTMLButtonElement>(null);

  const check = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/rag/health", { cache: "no-store" });
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      setHealth(describeHealth({ ok: res.ok, body }));
    } catch (e) {
      setHealth(describeHealth(e instanceof Error ? e : new Error("network")));
    } finally {
      setCheckedAt(new Date().toLocaleTimeString("en-GB"));
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  const notConfigured = health?.state === "not_configured";

  const add = async () => {
    const urls = parseUrlLines(urlText);
    setLastRun(null);
    if (urls.length === 0) {
      setAddError("Enter at least one page address.");
      return;
    }
    setAddError(null);
    setRunning(true);
    try {
      const res = await adminIngestRagUrls(urls);
      if (res.success) {
        setLastRun(describeIngestResult(res.summary));
      } else {
        setAddError(res.error);
      }
    } catch {
      setAddError("Failed to add pages.");
    } finally {
      setRunning(false);
    }
  };

  const doReset = async () => {
    setResetting(true);
    setResetError(null);
    setResetMessage("");
    try {
      const res = await adminResetRagKnowledgeBase();
      if (res.success) {
        setResetMessage("Knowledge base reset. Users' notes were kept.");
        void check();
      } else {
        setResetError(res.error);
      }
    } catch {
      setResetError("Failed to reset the knowledge base.");
    } finally {
      setResetting(false);
      setResetOpen(false);
    }
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div>
        <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
          Knowledge base
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
          Public pages the AI chat can answer from. Users&apos; own notes are indexed separately and are not affected here.
        </p>
      </div>

      <section
        aria-labelledby="kb-status"
        className="flex flex-wrap items-center gap-3.5 rounded-xl border border-slate-800 bg-slate-900 px-4 py-4"
      >
        <h2 id="kb-status" className="text-[15px] font-semibold">
          Status
        </h2>
        {health === null ? (
          <span className="text-sm text-slate-300">Checking...</span>
        ) : health.state === "connected" ? (
          <span className="rounded-md bg-emerald-950 px-2.5 py-1 text-sm font-semibold text-emerald-300">Connected</span>
        ) : health.state === "not_configured" ? (
          <span className="rounded-md bg-amber-950 px-2.5 py-1 text-sm font-semibold text-amber-200">Not configured</span>
        ) : (
          <span className="rounded-md bg-red-950 px-2.5 py-1 text-sm font-semibold text-red-300">Unreachable</span>
        )}
        {health?.state === "connected" ? (
          <span className="text-sm text-slate-300">
            {`${health.chunks ?? 0} chunks indexed · ${health.pending ?? 0} pending`}
          </span>
        ) : null}
        {health?.state === "not_configured" ? (
          <span className="text-sm text-slate-300">
            Set UPSTASH_VECTOR_REST_URL, UPSTASH_VECTOR_REST_TOKEN and GEMINI_API_KEY or GROQ_API_KEY (see
            RAG_CHAT_SETUP.md).
          </span>
        ) : null}
        {health?.state === "unreachable" ? (
          <span className="text-sm text-slate-300">The status check failed. Try Re-check.</span>
        ) : null}
        {checkedAt && !loading ? <span className="text-xs text-slate-300">{`Checked at ${checkedAt}`}</span> : null}
        <button type="button" onClick={() => void check()} disabled={loading} className={`${BTN_OUTLINE} ml-auto`}>
          {loading ? "Checking..." : "Re-check"}
        </button>
      </section>

      <section aria-labelledby="kb-add" className="flex flex-col gap-3 rounded-xl border border-slate-800 p-4">
        <h2 id="kb-add" className="text-lg font-bold">
          Add pages
        </h2>
        <label htmlFor="kb-urls" className="text-sm text-slate-300">
          Page addresses, one per line
        </label>
        <textarea
          id="kb-urls"
          rows={5}
          value={urlText}
          onChange={(e) => setUrlText(e.target.value)}
          placeholder={"https://denotes.co.in/friends\nhttps://denotes.co.in/topics"}
          disabled={running || notConfigured}
          className={`min-h-11 w-full resize-y rounded-lg border border-slate-600 bg-slate-900 p-3 text-sm leading-relaxed text-slate-50 placeholder:text-slate-400 disabled:opacity-60 ${FOCUS}`}
        />
        <div className="flex flex-wrap items-start gap-3">
          <button type="button" onClick={() => void add()} disabled={running || notConfigured} className={BTN_PRIMARY}>
            {running ? "Adding..." : "Add to knowledge base"}
          </button>
          <div role="status" aria-live="polite" className="min-w-0 text-sm text-emerald-300">
            {lastRun ? (
              <>
                <p>{lastRun.text}</p>
                {lastRun.failedUrls.length > 0 ? (
                  <div className="mt-1 text-amber-200">
                    <p>Failed pages:</p>
                    <ul>
                      {lastRun.failedUrls.map((u) => (
                        <li key={u} className="break-all">
                          {u}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
        {addError ? (
          <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
            {addError}
          </p>
        ) : null}
      </section>

      <section
        aria-labelledby="kb-danger"
        className="flex flex-wrap items-center gap-4 rounded-xl border border-red-400 bg-red-950 p-4"
      >
        <div className="flex-1 basis-80">
          <h2 id="kb-danger" className="text-lg font-bold text-red-300">
            Danger zone
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-red-100">
            Reset removes every public page from the AI chat&apos;s knowledge base. The chat can&apos;t answer from them
            until they&apos;re added again. Users&apos; notes are kept.
          </p>
          <div role="status" aria-live="polite" className="mt-2 text-sm text-emerald-300">
            {resetMessage}
          </div>
          {resetError ? (
            <p role="alert" className="mt-2 text-sm text-red-300">
              {resetError}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          ref={resetOpenerRef}
          onClick={() => setResetOpen(true)}
          disabled={resetting}
          className={BTN_DANGER_OUTLINE}
        >
          Reset knowledge base...
        </button>
      </section>

      <ConfirmDialog
        open={resetOpen}
        tone="danger"
        title="Reset knowledge base?"
        description="This removes every public page from the AI chat's knowledge base. The chat can't answer from them until they're added again. Users' notes are kept."
        confirmLabel="Reset knowledge base"
        pending={resetting}
        onConfirm={() => void doReset()}
        onCancel={() => setResetOpen(false)}
        returnFocusRef={resetOpenerRef}
      />
    </div>
  );
}
