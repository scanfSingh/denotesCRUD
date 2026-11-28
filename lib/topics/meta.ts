import type { Topic, Subject } from "@/app/actions";
import { getTopicSubject } from "./tree";

/** One-line list meta: parent (else subject), then link and sub-topic counts when above zero. */
export function buildTopicMeta(topic: Topic, allTopics: Topic[], subjects: Subject[]): string {
  const parts: string[] = [];
  const parent = topic.parentTopicId ? allTopics.find((t) => t._id === topic.parentTopicId) : undefined;
  if (parent) {
    parts.push(parent.title);
  } else {
    const subjectId = getTopicSubject(topic, allTopics);
    const subject = subjects.find((s) => s._id === subjectId);
    if (subject) parts.push(subject.title);
  }
  const links = topic.linkedTopics?.length ?? 0;
  if (links > 0) parts.push(`${links} ${links === 1 ? "link" : "links"}`);
  const children = allTopics.filter((t) => t.parentTopicId === topic._id).length;
  if (children > 0) parts.push(`${children} ${children === 1 ? "sub-topic" : "sub-topics"}`);
  return parts.join(" · ");
}
