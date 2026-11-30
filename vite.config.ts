import { defineConfig } from "vitest/config";
const url = process.env.VITE_PUBLIC_URL;
const publicSite = url && new URL(url);
if (publicSite && publicSite.protocol !== "https:")
  throw Error("Pages URL must be HTTPS");
export default defineConfig({
  base: "./",
  build: { target: "es2022", chunkSizeWarningLimit: 800 },
  test: { include: ["tests/{unit,physics,integration,assets}/**/*.test.ts"] },
  plugins: [
    {
      name: "public-share-metadata",
      transformIndexHtml(html) {
        if (!publicSite) return html;
        const base = publicSite.href.replace(/\/$/, "") + "/";
        const attribute = (v: string) =>
          v
            .replaceAll("&", "&amp;")
            .replaceAll('"', "&quot;")
            .replaceAll("<", "&lt;");
        return html
          .replace(
            'content="./images/share.jpg"',
            'content="' +
              attribute(new URL("images/share.jpg", base).href) +
              '"',
          )
          .replace(
            "</head>",
            '<meta property="og:url" content="' +
              attribute(base) +
              '"><link rel="canonical" href="' +
              attribute(base) +
              '"></head>',
          );
      },
    },
  ],
});
