import { ImageResponse } from "next/og";
import { headers } from "next/headers";
import { BOWL_PATH, LOGO_COLORS, LOGO_GEOMETRY } from "@/lib/brand/logo";
import { logError } from "@/lib/logger";
import { isPublicReportCardEnabled } from "@/lib/reportCard/enabled";
import { getRequestIp, limitReportCardImage } from "@/lib/reportCard/rateLimit";
import { getActiveReportCardBySlug } from "@/lib/reportCard/store";
import type { PublicReportCard } from "@/lib/reportCard/types";

// Node runtime: MongoDB is not edge compatible (unlike app/opengraph-image.tsx).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "Verified job ready report card";
export const size = { width: 1200, height: 627 };
export const contentType = "image/png";

// On every response: the image always shows the current card.
const HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
const notFound = () => new Response("Not found", { status: 404, headers: HEADERS });

const geometry = LOGO_GEOMETRY.compact;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  try {
    if (!(await isPublicReportCardEnabled())) return notFound();
    const { slug } = await params;
    const allowed = await limitReportCardImage(getRequestIp(await headers()));
    if (!allowed) return new Response("Too many requests", { status: 429, headers: { ...HEADERS, "Retry-After": "60" } });
    const card = await getActiveReportCardBySlug(slug);
    if (!card) return notFound();
    return new ImageResponse(cardImage(card), { ...size, headers: HEADERS });
  } catch (error) {
    // No slug, IP or name in the log.
    logError("app/u/opengraph-image", error);
    return new Response("Something went wrong", { status: 500, headers: HEADERS });
  }
}

function cardImage(card: PublicReportCard) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#020617",
        padding: 64,
        color: "#ffffff",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", flex: 1 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 200,
            height: 200,
            marginRight: 56,
          }}
        >
          <svg width={200} height={200} viewBox="0 0 24 24" fill="none">
            <path d="M12 1.5l8.5 3v6.5c0 5.2-3.6 9.3-8.5 11.5C7.1 20.3 3.5 16.2 3.5 11V4.5z" fill="#052E1F" stroke="#34D399" strokeWidth={1} strokeLinejoin="round" />
            <path d="M8 12l3 3 5-6" stroke="#34D399" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 28, fontWeight: 700, color: "#6EE7B7", letterSpacing: 4 }}>VERIFIED JOB READY</div>
          <div style={{ fontSize: 76, fontWeight: 800, marginTop: 12 }}>{card.displayName}</div>
          <div style={{ display: "flex", fontSize: 40, marginTop: 12, color: "#CBD5E1" }}>
            <span>{card.role} · </span>
            <span style={{ color: "#38BDF8", marginLeft: 12 }}>{`${card.displayAverage}/10`}</span>
          </div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 44,
            height: 44,
            borderRadius: 10,
            background: `linear-gradient(135deg, ${LOGO_COLORS.gradientFrom}, ${LOGO_COLORS.gradientTo})`,
            marginRight: 14,
          }}
        >
          <svg width={36} height={36} viewBox="0 0 64 64" fill="none">
            <path d={BOWL_PATH} stroke={LOGO_COLORS.glyph} strokeWidth={geometry.bowlStrokeWidth} strokeLinecap="round" />
            {geometry.body ? <rect {...geometry.body} fill={LOGO_COLORS.glyph} /> : null}
            <path d={geometry.penPath} fill={LOGO_COLORS.glyph} />
          </svg>
        </div>
        <div style={{ fontSize: 30, fontWeight: 800, color: "#E2E8F0" }}>denotes</div>
        <div style={{ fontSize: 26, color: "#94A3B8", marginLeft: 16 }}>denotes - tap to see the full report</div>
      </div>
    </div>
  );
}
