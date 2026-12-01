import { execFileSync } from "node:child_process";

/**
 * Windows cleanup for Playwright's Vite webServer teardown.
 * Only terminates lingering TCP listeners bound to the Playwright E2E ports on win32;
 * Linux and macOS CI teardown remain untouched.
 */
export default async function globalTeardown(): Promise<void> {
  if (process.platform !== "win32") return;

  const e2ePort = Number(process.env.PLAYWRIGHT_PORT || 5174);
  const peoplePort = Number(
    process.env.PLAYWRIGHT_PEOPLE_PORT || e2ePort + 100,
  );
  const targetPorts = new Set(
    [e2ePort, peoplePort].filter((port) => Number.isInteger(port) && port > 0),
  );

  let output = "";
  try {
    output = execFileSync("netstat", ["-ano", "-p", "tcp"], {
      encoding: "utf8",
      windowsHide: true,
    });
  } catch {
    return;
  }

  const pids = new Set<number>();
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || !/\bLISTENING\b/i.test(trimmed)) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 5) continue;

    const localAddress = parts[1];
    const portMatch = /:(\d+)$/.exec(localAddress);
    const port = portMatch ? Number(portMatch[1]) : NaN;
    const pid = Number(parts[parts.length - 1]);

    if (
      targetPorts.has(port) &&
      Number.isInteger(pid) &&
      pid > 0 &&
      pid !== process.pid
    ) {
      pids.add(pid);
    }
  }

  for (const pid of pids) {
    try {
      execFileSync("taskkill", ["/F", "/T", "/PID", String(pid)], {
        stdio: "ignore",
        windowsHide: true,
      });
    } catch {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // Process already terminated or inaccessible.
      }
    }
  }
}
