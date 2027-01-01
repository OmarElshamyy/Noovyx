import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#05070d",
        }}
      >
        <div
          style={{
            width: "152px",
            height: "152px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "linear-gradient(135deg, #05070d 0%, #0b162c 100%)",
            border: "8px solid #00e5ff",
            borderRadius: "50%",
            color: "#f4f8ff",
            fontSize: 68,
            fontWeight: 900,
            letterSpacing: "-0.04em",
            fontFamily: "sans-serif",
          }}
        >
          NX
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
