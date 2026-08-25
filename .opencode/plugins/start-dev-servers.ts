import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

async function waitForPort(port: number, timeout = 30000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      await execAsync(`curl -s -o /dev/null -w "%{http_code}" http://localhost:${port}/`);
      return true;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  return false;
}

export const StartDevServers = async ({ client }: { client: any }) => {
  const log = (level: "info" | "warn" | "error", message: string) =>
    client.app.log({ body: { service: "start-dev-servers", level, message } });

  return {
    "session.start": async () => {
      const isApiRunning = await waitForPort(3001, 2000).catch(() => false);
      const isWebRunning = await waitForPort(3000, 2000).catch(() => false);

      if (isApiRunning && isWebRunning) {
        await log("info", "Dev servers already running (API :3001, Web :3000)");
        return;
      }

      const cwd = process.env.WORKSPACE_DIR || process.cwd();

      if (!isApiRunning) {
        await log("info", "Starting API server (nest start --watch)...");
        const api = exec("npm run start:dev", { cwd: `${cwd}/apps/api` });
        api.stdout?.on("data", (d: string) =>
          log("info", `[api] ${d.trim()}`)
        );
        api.stderr?.on("data", (d: string) =>
          log("warn", `[api] ${d.trim()}`)
        );
        api.on("exit", (code) =>
          log("info", `[api] Process exited with code ${code}`)
        );
      }

      if (!isWebRunning) {
        await log("info", "Starting Web server (next dev)...");
        const web = exec("npm run dev", { cwd: `${cwd}/apps/web` });
        web.stdout?.on("data", (d: string) =>
          log("info", `[web] ${d.trim()}`)
        );
        web.stderr?.on("data", (d: string) =>
          log("warn", `[web] ${d.trim()}`)
        );
        web.on("exit", (code) =>
          log("info", `[web] Process exited with code ${code}`)
        );
      }

      const apiReady = await waitForPort(3001, 30000);
      const webReady = await waitForPort(3000, 30000);

      if (apiReady) await log("info", "API ready at http://localhost:3001");
      else await log("error", "API failed to start on port 3001");

      if (webReady) await log("info", "Web ready at http://localhost:3000");
      else await log("error", "Web failed to start on port 3000");
    },
  };
};
