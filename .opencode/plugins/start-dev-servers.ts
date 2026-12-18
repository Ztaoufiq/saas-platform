import { Plugin } from "@opencode/plugin";
import { exec, execFile, spawn, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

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
  const proc = spawn(command, {
    cwd,
    detached: true,
    stdio: "ignore",
    shell: true,
  });
  proc.unref();
  proc.on("exit", (code) =>
    log("info", `[${label}] Process exited with code ${code}`)
  );
  proc.on("error", (err) =>
    log("error", `[${label}] Failed to start: ${err.message}`)
  );
  return proc;
}

type LogLevel = "info" | "warn" | "error";

export default Plugin.define({
  id: "start-dev-servers",

  async setup(ctx) {
    const log = (level: LogLevel, message: string): void => {
      const line = `[start-dev-servers] ${message}`;
      if (level === "info") console.log(line);
      else if (level === "warn") console.warn(line);
      else console.error(line);
    };

    let running = false;

    const runStartup = async (): Promise<void> => {
      if (running) {
        log("info", "Startup already in progress — skipping duplicate session.created");
        return;
      }
      running = true;
      try {
        const cwd = ctx.location.directory || process.env.WORKSPACE_DIR || process.cwd();

        // --- Step 1: Ensure Docker services are running ---
        const hasDocker = await isCommandAvailable("docker");
        if (hasDocker) {
          const postgresUp = await waitForPort(5432, 2000).catch(() => false);
          const mongoUp = await waitForPort(27017, 2000).catch(() => false);
          const redisUp = await waitForPort(6379, 2000).catch(() => false);

          if (!postgresUp || !mongoUp || !redisUp) {
            log("info", "Starting Docker services (postgres, mongo, redis)...");
            spawnDetached(
              "docker compose up -d --wait postgres mongo redis",
              cwd,
              log,
              "docker"
            );
            await new Promise((r) => setTimeout(r, 5000));

            for (const [name, port] of [
              ["postgres", 5432],
              ["mongo", 27017],
              ["redis", 6379],
            ] as const) {
              const up = await waitForPort(port, 15000);
              if (up) log("info", `${name} ready on port ${port}`);
              else log("error", `${name} failed to start on port ${port}`);
            }
          } else {
            log("info", "Docker services already running");
          }
        } else {
          log("warn", "Docker not available — skipping service startup");
        }

        // --- Step 2: Build shared packages if needed ---
        log("info", "Building shared packages...");
        try {
          const npmBin = `${cwd}/node_modules/.bin/npm`;
          await execFileAsync(npmBin, ["run", "build", "-w", "@saas/shared"], {
            cwd,
            timeout: 30_000,
          });
          await execFileAsync(npmBin, ["run", "build", "-w", "@saas/shared-auth"], {
            cwd,
            timeout: 30_000,
          });
          log("info", "Shared packages built successfully");
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          log("warn", `Shared build warning: ${message}`);
        }

        // --- Step 3: Run database migrations ---
        log("info", "Running database migrations...");
        try {
          const apiDir = `${cwd}/apps/api`;
          await execFileAsync("npx", ["tsc", "-p", "tsconfig.cli.json"], {
            cwd: apiDir,
            timeout: 30_000,
          });
          const { stdout, stderr } = await execFileAsync(
            process.execPath,
            ["scripts/migrate.js", "run"],
            {
              cwd: apiDir,
              timeout: 30_000,
            }
          );
          const output = `${stdout}${stderr}`.trim();
          if (output) log("info", `[migrate] ${output}`);
          log("info", "Migrations applied successfully");
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          log("warn", `Migration warning: ${message}`);
        }

        // --- Step 4: Start API + Web ---
        const isApiRunning = await waitForPort(3001, 2000).catch(() => false);
        const isWebRunning = await waitForPort(3000, 2000).catch(() => false);

        if (isApiRunning && isWebRunning) {
          log("info", "Dev servers already running (API :3001, Web :3000)");
          return;
        }

        if (!isApiRunning) {
          log("info", "Starting API server (nest start --watch)...");
          spawnDetached("npm run start:dev", `${cwd}/apps/api`, log, "api");
        }

        if (!isWebRunning) {
          log("info", "Starting Web server (next dev)...");
          spawnDetached("npm run dev", `${cwd}/apps/web`, log, "web");
        }

        // --- Step 5: Wait for readiness ---
        const apiReady = await waitForPort(3001, 30000);
        const webReady = await waitForPort(3000, 30000);

        if (apiReady) log("info", "API ready at http://localhost:3001");
        else log("error", "API failed to start on port 3001");

        if (webReady) log("info", "Web ready at http://localhost:3000");
        else log("error", "Web failed to start on port 3000");
      } finally {
        running = false;
      }
    };

    const controller = new AbortController();
    void (async () => {
      try {
        for await (const _event of ctx.event.subscribe({
          types: ["session.created"],
          signal: controller.signal,
        })) {
          await runStartup();
        }
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        log("error", `Event subscription stopped: ${message}`);
      }
    })();

    return () => {
      controller.abort();
    };
  },
});