import { ImageResponse } from "next/og";

export const size = {
  width: 96,
  height: 96,
};
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "transparent",
        }}
      >
        <div
          style={{
            width: "92px",
            height: "92px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "linear-gradient(135deg, #05070d 0%, #0b162c 100%)",
            border: "5px solid #00e5ff",
            borderRadius: "50%",
            color: "#f4f8ff",
            fontSize: 38,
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
