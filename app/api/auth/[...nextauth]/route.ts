import { getAuthConfig } from "@/lib/auth";
import NextAuth from "next-auth";
import type { NextRequest } from "next/server";
import { logError } from "@/lib/logger";

// Use the same NextAuth instance
const handler = NextAuth(() => getAuthConfig());

export async function GET(req: NextRequest, context: { params: Promise<{ nextauth: string[] }> }) {
  try {
    return await handler.handlers.GET(req);
  } catch (error) {
    logError("api/auth/nextauth", error, { method: "GET" });
    throw error;
  }
}

export async function POST(req: NextRequest, context: { params: Promise<{ nextauth: string[] }> }) {
  try {
    return await handler.handlers.POST(req);
  } catch (error) {
    logError("api/auth/nextauth", error, { method: "POST" });
    throw error;
  }
}


