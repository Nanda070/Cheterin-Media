/**
 * Cross-platform Gradle runner for the Android shell.
 * Prefers JAVA_HOME / ANDROID_HOME already set; on Windows also falls back to
 * common ChetMedia SDK paths when present.
 */
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const isWin = process.platform === "win32";
const gradlew = path.join(root, isWin ? "gradlew.bat" : "gradlew");
const args = process.argv.slice(2);

if (!fs.existsSync(gradlew)) {
  console.error("Missing Gradle wrapper:", gradlew);
  process.exit(1);
}

const env = { ...process.env };
if (!env.JAVA_HOME && isWin && fs.existsSync("C:\\Users\\adnan\\sdk\\jdk-17")) {
  env.JAVA_HOME = "C:\\Users\\adnan\\sdk\\jdk-17";
}
if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) {
  const candidates = [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Android", "Sdk"),
    "C:\\Users\\adnan\\sdk\\android",
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      env.ANDROID_HOME = c;
      break;
    }
  }
}

const result = spawnSync(gradlew, args, {
  cwd: root,
  env,
  stdio: "inherit",
  shell: isWin,
});

process.exit(result.status ?? 1);
