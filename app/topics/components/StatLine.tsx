import type { TopicStats } from "@/lib/topics/stats";

interface StatLineProps {
  stats: TopicStats;
  className?: string;
}

/** One-line "N subjects · N topics · N root · N linked" summary. */
export default function StatLine({ stats, className = "" }: StatLineProps) {
  const text = [
    `${stats.subjects} ${stats.subjects === 1 ? "subject" : "subjects"}`,
    `${stats.topics} ${stats.topics === 1 ? "topic" : "topics"}`,
    `${stats.root} root`,
    `${stats.linked} linked`,
  ].join(" · ");
  return <p className={`text-xs text-gray-600 dark:text-gray-400 ${className}`.trim()}>{text}</p>;
}
