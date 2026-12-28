"use client";

import dynamic from "next/dynamic";
import AuthLoader from "../components/AuthLoader";

// Split out so signed-out visitors, who see the landing page from layout.tsx instead, don't
// download the interview app.
const MockInterviewApp = dynamic(() => import("./MockInterviewApp"), { loading: () => <AuthLoader /> });

export default function MockInterviewPage() {
  return <MockInterviewApp />;
}
