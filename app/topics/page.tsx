import { Suspense } from "react";
import TopicsWorkspace from "./TopicsWorkspace";

export default function TopicsPage() {
  return (
    <Suspense fallback={null}>
      <TopicsWorkspace />
    </Suspense>
  );
}
