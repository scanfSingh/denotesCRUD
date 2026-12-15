// Server-only wrappers for the Java topic-links API.
import { javaFetch } from "./client";

const enc = encodeURIComponent;
const slice = "topicLinks" as const;

export async function javaLinkTopics(userId: string, topicId: string, linkedTopicId: string): Promise<void> {
  await javaFetch({ method: "POST", path: "/api/v1/topic-links", userId, body: { topicId, linkedTopicId }, slice });
}

export async function javaUnlinkTopics(userId: string, topicId: string, linkedTopicId: string): Promise<void> {
  await javaFetch({ method: "DELETE", path: `/api/v1/topic-links/${enc(topicId)}/${enc(linkedTopicId)}`, userId, slice });
}
