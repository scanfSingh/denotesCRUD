import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Topics",
  description: "Build a hierarchical knowledge base with nested topics and rich descriptions. Edit your topics or browse them in read-only mode.",
  openGraph: {
    title: "Topics | denotes",
    description: "Create, organize and browse your personal knowledge base with hierarchical topics.",
  },
};

export default function TopicsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
