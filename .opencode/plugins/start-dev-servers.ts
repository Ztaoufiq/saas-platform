import { exec, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

async function waitForPort(port: number, timeout = 30000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      await execAsync(
        `curl -s -o /dev/null -w "%{http_code}" http://localhost:${port}/`
      );
      return true;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  return false;
}

async function isCommandAvailable(cmd: string): Promise<boolean> {
  try {
    await execAsync(`which ${cmd}`);
    return true;
  } catch {
    return false;
  }
}

function spawnDetached(
  command: string,
  cwd: string,
  log: (level: "info" | "warn" | "error", message: string) => void,
  label: string
): ChildProcess {
  const proc = exec(command, { cwd, detached: true, stdio: "ignore" });
  proc.unref();
  proc.on("exit", (code) =>
    log("info", `[${label}] Process exited with code ${code}`)
  );
  proc.on("error", (err) =>
    log("error", `[${label}] Failed to start: ${err.message}`)
  );
  return proc;
}

export default async ({ client }: { client: any }) => {
  const log = (level: "info" | "warn" | "error", message: string) =>
    client.app.log({
      body: { service: "start-dev-servers", level, message },
    });

  return {
    event: async (input: { event: { type?: string } }) => {
      // opencode n'expose pas de hook `session.start` (1.18.x) ; on écoute
      // l'événement de bus `session.created` pour démarrer la stack à chaque
      // nouvelle session. Voir aussi la commande /start-services (fallback).
      if (input.event.type !== "session.created") return;
      const cwd = process.env.WORKSPACE_DIR || process.cwd();

      // --- Step 1: Ensure Docker services are running ---
      const hasDocker = await isCommandAvailable("docker");
      if (hasDocker) {
        const postgresUp = await waitForPort(5432, 2000).catch(() => false);
        const mongoUp = await waitForPort(27017, 2000).catch(() => false);
        const redisUp = await waitForPort(6379, 2000).catch(() => false);

        if (!postgresUp || !mongoUp || !redisUp) {
          await log("info", "Starting Docker services (postgres, mongo, redis)...");
          spawnDetached(
            "docker compose up -d --wait postgres mongo redis",
            cwd,
            log,
            "docker"
          );
          // Wait for services to be healthy
          await new Promise((r) => setTimeout(r, 5000));

          for (const [name, port] of [
            ["postgres", 5432],
            ["mongo", 27017],
            ["redis", 6379],
          ] as const) {
            const up = await waitForPort(port, 15000);
            if (up) await log("info", `${name} ready on port ${port}`);
            else await log("error", `${name} failed to start on port ${port}`);
          }
        } else {
          await log("info", "Docker services already running");
        }
      } else {
        await log("warn", "Docker not available — skipping service startup");
      }

      // --- Step 2: Build shared packages if needed ---
      await log("info", "Building shared packages...");
      try {
        await execAsync(`${cwd}/node_modules/.bin/npm run build -w @saas/shared`, {
          cwd,
          timeout: 30000,
        });
        await execAsync(`${cwd}/node_modules/.bin/npm run build -w @saas/shared-auth`, {
          cwd,
          timeout: 30000,
        });
        await log("info", "Shared packages built successfully");
      } catch (err: any) {
        await log("warn", `Shared build warning: ${err.message}`);
      }

      // --- Step 3: Run database migrations ---
      await log("info", "Running database migrations...");
      try {
        await execAsync("npx tsc -p tsconfig.cli.json", {
          cwd: `${cwd}/apps/api`,
          timeout: 30000,
        });
        const { stdout, stderr } = await execAsync(
          "node scripts/migrate.js run",
          { cwd: `${cwd}/apps/api`, timeout: 30000 }
        );
        const output = (stdout + stderr).trim();
        if (output) await log("info", `[migrate] ${output}`);
        await log("info", "Migrations applied successfully");
      } catch (err: any) {
        await log("warn", `Migration warning: ${err.message}`);
      }

      // --- Step 4: Start API + Web ---
      const isApiRunning = await waitForPort(3001, 2000).catch(() => false);
      const isWebRunning = await waitForPort(3000, 2000).catch(() => false);

      if (isApiRunning && isWebRunning) {
        await log("info", "Dev servers already running (API :3001, Web :3000)");
        return;
      }

      if (!isApiRunning) {
        await log("info", "Starting API server (nest start --watch)...");
        spawnDetached("npm run start:dev", `${cwd}/apps/api`, log, "api");
      }

      if (!isWebRunning) {
        await log("info", "Starting Web server (next dev)...");
        spawnDetached("npm run dev", `${cwd}/apps/web`, log, "web");
      }

      // --- Step 5: Wait for readiness ---
      const apiReady = await waitForPort(3001, 30000);
      const webReady = await waitForPort(3000, 30000);

      if (apiReady) await log("info", "API ready at http://localhost:3001");
      else await log("error", "API failed to start on port 3001");

      if (webReady) await log("info", "Web ready at http://localhost:3000");
      else await log("error", "Web failed to start on port 3000");
    },
  };
};
