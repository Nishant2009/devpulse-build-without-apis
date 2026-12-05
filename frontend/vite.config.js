import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // Extra hostnames (e.g. a tunnel) come from DEVPULSE_ALLOWED_HOSTS in .env.local,
  // which stays out of git: comma separated, like "devpulse.example.com".
  const env = loadEnv(mode, process.cwd(), "");
  const allowedHosts = (env.DEVPULSE_ALLOWED_HOSTS || "").split(",").map((h) => h.trim()).filter(Boolean);

  return {
    server: {
      // Node may resolve "localhost" to ::1 only, which leaves browsers that try
      // 127.0.0.1 unable to connect. Bind the IPv4 loopback explicitly.
      host: "127.0.0.1",
      port: 3000,
      strictPort: true,
      allowedHosts,
      // The gateways are reached through this server, so the page works from any
      // origin (a tunnel, https/wss) without exposing ports 80 and 81.
      proxy: {
        "/engine": { target: "http://127.0.0.1:80", ws: true, rewrite: () => "/ws" },
        "/orchestrator": { target: "http://127.0.0.1:81", ws: true, rewrite: () => "/ws" },
      },
    },
  };
});
