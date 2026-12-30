import KnowledgeClient from "../components/KnowledgeClient";

// Indexing pages can take longer than other actions; same limit as /api/rag/ingest.
export const maxDuration = 120;

export default function AdminKnowledgePage() {
  return <KnowledgeClient />;
}
