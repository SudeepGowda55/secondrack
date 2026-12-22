import { defineConfig, loadEnv } from "vite"

// The public address and the repository are set per environment, so no page ships with a made-up link
export default defineConfig(({ mode, isSsrBuild }) => {
  const env = { ...loadEnv(mode, process.cwd(), ""), ...process.env }
  const site = (env.SITE_URL ?? env.AMPLIFY_APP_URL ?? "").replace(/\/$/, "")
  return {
    define: { __REPO__: JSON.stringify(env.REPO_URL ?? "") },
    oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
    plugins: [{ name: "site-url", transformIndexHtml: (html: string) => html.replaceAll("%SITE%", site) }],
    build: isSsrBuild
      ? { outDir: "dist-server", copyPublicDir: false, rollupOptions: { output: { entryFileNames: "index.js" } } }
      : { outDir: "dist", rollupOptions: { input: ["index.html", "how.html"] } },
    server: { proxy: { "/api": "http://127.0.0.1:3001" } },
  }
})
