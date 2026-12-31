import { spawn } from "node:child_process";
import assert from "node:assert";

console.log("Testing frontend production preview server...");

const previewProcess = spawn("npx", ["vite", "preview", "--port", "4173"], {
  shell: true,
  stdio: "pipe",
});

try {
  // A busy machine can take a while to start the server.
  let response;
  for (let attempt = 1; !response; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    response = await fetch("http://localhost:4173").catch((err) => {
      if (attempt >= 40) throw err;
    });
  }
  assert.strictEqual(response.status, 200, "Preview server did not return 200 OK");
  const html = await response.text();
  assert.ok(html.includes("OmniVault"), "HTML does not contain OmniVault title");
  assert.ok(html.includes("/assets/index-"), "HTML does not include compiled bundle asset");
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  previewProcess.kill();
  // On windows child process might linger; make sure port is freed
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", previewProcess.pid.toString(), "/f", "/t"], { stdio: "ignore" });
  }
  process.exit();
}
