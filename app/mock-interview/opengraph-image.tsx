import { ImageResponse } from "next/og";
import { LOGO_COLORS } from "@/lib/brand/logo";

export const runtime = "edge";
export const alt = "Free AI mock interview practice online - denotes";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 90px",
          background: "linear-gradient(135deg, #020617 0%, #1e1b4b 100%)",
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 36,
            fontWeight: 700,
            color: "#ffffff",
            padding: "8px 24px",
            borderRadius: 16,
            alignSelf: "flex-start",
            background: `linear-gradient(135deg, ${LOGO_COLORS.gradientFrom}, ${LOGO_COLORS.gradientTo})`,
          }}
        >
          denotes
        </div>
        <div style={{ display: "flex", marginTop: 40, fontSize: 84, fontWeight: 900, lineHeight: 1.1, color: "#f8fafc" }}>
          Free AI mock interview practice online
        </div>
        <div style={{ display: "flex", marginTop: 32, fontSize: 32, color: "#c7d2fe" }}>
          Questions based on your resume, with a score and clear feedback
        </div>
      </div>
    ),
    { ...size }
  );
}
