import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tauriDirectory = join(projectRoot, "src-tauri");
const tauriConfigPath = join(tauriDirectory, "tauri.conf.json");
const tauriCliPath = join(projectRoot, "node_modules", "@tauri-apps", "cli", "tauri.js");
const packageJsonPath = join(projectRoot, "package.json");
const cargoTomlPath = join(tauriDirectory, "Cargo.toml");

const targetByBuild = {
  "macos:intel": "x86_64-apple-darwin",
  "macos:arm": "aarch64-apple-darwin",
  "macos:universal": "universal-apple-darwin",
  "windows:x64": "x86_64-pc-windows-msvc",
};

function fail(message) {
  throw new Error(message);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function commandOutput(command, args) {
  return execFileSync(command, args, { cwd: projectRoot, encoding: "utf8" }).trim();
}

function projectMetadata() {
  const packageJson = readJson(packageJsonPath);
  const packageLock = readJson(join(projectRoot, "package-lock.json"));
  const tauriConfig = readJson(tauriConfigPath);
  const cargoToml = readFileSync(cargoTomlPath, "utf8");
  const cargoVersion = cargoToml.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
  const versions = [packageJson.version, packageLock.version, packageLock.packages?.[""]?.version, tauriConfig.version, cargoVersion];
  if (versions.some((version) => version !== versions[0])) {
    fail(`Release versions do not match: ${versions.join(", ")}`);
  }
  return {
    productName: tauriConfig.productName,
    identifier: tauriConfig.identifier,
    version: tauriConfig.version,
  };
}

function validateConfig() {
  const metadata = projectMetadata();
  const config = readJson(tauriConfigPath);
  const macConfig = readJson(join(tauriDirectory, "tauri.macos.conf.json"));
  const windowsConfig = readJson(join(tauriDirectory, "tauri.windows.conf.json"));
  if (metadata.productName !== "Moleboard" || metadata.identifier !== "com.moleboard.desktop") {
    fail("Release product name or identifier changed unexpectedly");
  }
  if (config.bundle?.active !== true) fail("Tauri bundle.active must be true");
  if (JSON.stringify(macConfig.bundle?.targets) !== JSON.stringify(["app", "dmg"])) {
    fail("macOS bundle targets must be app and dmg");
  }
  if (JSON.stringify(windowsConfig.bundle?.targets) !== JSON.stringify(["nsis", "msi"])) {
    fail("Windows bundle targets must be nsis and msi");
  }
  if (windowsConfig.bundle?.windows?.wix?.upgradeCode !== "f22da709-cf92-5499-9a6a-d67e1eb51405") {
    fail("The stable WiX upgrade code is missing");
  }
  for (const icon of ["icon.icns", "icon.ico", "icon.png"]) {
    if (!existsSync(join(tauriDirectory, "icons", icon))) fail(`Missing release icon: ${icon}`);
  }
  if (!existsSync(tauriCliPath)) fail("Project-local Tauri CLI is missing; run npm install");
  return metadata;
}

function installedRustTargets() {
  return new Set(commandOutput("rustup", ["target", "list", "--installed"]).split(/\r?\n/));
}

function requiredRustTargets(platform, architecture) {
  if (platform === "macos" && architecture === "universal") {
    return ["x86_64-apple-darwin", "aarch64-apple-darwin"];
  }
  return [targetByBuild[`${platform}:${architecture}`]];
}

function requireBuildHost(platform) {
  const expectedHost = platform === "macos" ? "darwin" : "win32";
  if (process.platform !== expectedHost) {
    fail(`${platform} installers must be built on ${expectedHost}; current host is ${process.platform}`);
  }
}

function validateMacSigningEnvironment() {
  const hasIdentity = Boolean(process.env.APPLE_SIGNING_IDENTITY);
  const hasImportedCertificate = Boolean(process.env.APPLE_CERTIFICATE && process.env.APPLE_CERTIFICATE_PASSWORD);
  if (!hasIdentity && !hasImportedCertificate) {
    fail("Signed macOS builds require APPLE_SIGNING_IDENTITY or APPLE_CERTIFICATE plus APPLE_CERTIFICATE_PASSWORD");
  }
  const apiCredentials = ["APPLE_API_ISSUER", "APPLE_API_KEY", "APPLE_API_KEY_PATH"];
  const appleIdCredentials = ["APPLE_ID", "APPLE_PASSWORD", "APPLE_TEAM_ID"];
  const hasApiCredentials = apiCredentials.every((name) => process.env[name]);
  const hasAppleIdCredentials = appleIdCredentials.every((name) => process.env[name]);
  if (!hasApiCredentials && !hasAppleIdCredentials) {
    fail(`macOS notarization requires either ${apiCredentials.join(", ")} or ${appleIdCredentials.join(", ")}`);
  }
  if (hasApiCredentials && !existsSync(resolve(process.env.APPLE_API_KEY_PATH))) {
    fail("APPLE_API_KEY_PATH does not point to a readable file");
  }
}

function windowsSigningConfig() {
  const thumbprint = process.env.MOLEBOARD_WINDOWS_CERTIFICATE_THUMBPRINT;
  const timestampUrl = process.env.MOLEBOARD_WINDOWS_TIMESTAMP_URL;
  if (!thumbprint || !/^[A-Fa-f0-9]{40}$/.test(thumbprint)) {
    fail("Signed Windows builds require a 40-character MOLEBOARD_WINDOWS_CERTIFICATE_THUMBPRINT");
  }
  if (!timestampUrl || !/^https?:\/\//.test(timestampUrl)) {
    fail("Signed Windows builds require MOLEBOARD_WINDOWS_TIMESTAMP_URL");
  }
  return {
    bundle: {
      windows: {
        certificateThumbprint: thumbprint,
        digestAlgorithm: "sha256",
        timestampUrl,
        tsp: process.env.MOLEBOARD_WINDOWS_TIMESTAMP_TSP === "true",
      },
    },
  };
}

function preflight(platform, architecture, mode) {
  const target = targetByBuild[`${platform}:${architecture}`];
  if (!target || !["dev", "signed"].includes(mode)) {
    fail("Usage: release.mjs build <macos intel|arm|universal | windows x64> <dev|signed>");
  }
  requireBuildHost(platform);
  const installedTargets = installedRustTargets();
  for (const requiredTarget of requiredRustTargets(platform, architecture)) {
    if (!installedTargets.has(requiredTarget)) {
      fail(`Missing Rust target ${requiredTarget}; install it with: rustup target add ${requiredTarget}`);
    }
  }
  if (mode === "signed" && platform === "macos") validateMacSigningEnvironment();
  if (mode === "signed" && platform === "windows") windowsSigningConfig();
  return target;
}

function walk(directory, entries = []) {
  if (!existsSync(directory)) return entries;
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    const stats = statSync(path);
    if (stats.isDirectory()) {
      if (name.endsWith(".app")) entries.push(path);
      else walk(path, entries);
    } else {
      entries.push(path);
    }
  }
  return entries;
}

function bundleRoot(target) {
  return join(tauriDirectory, "target", target, "release", "bundle");
}

function verifyBuiltBundles(platform, mode, target) {
  const entries = walk(bundleRoot(target));
  if (platform === "macos") {
    const apps = entries.filter((path) => path.endsWith(".app"));
    const diskImages = entries.filter((path) => extname(path).toLowerCase() === ".dmg");
    if (diskImages.length === 0) fail("macOS build did not produce a .dmg installer");
    for (const app of apps) execFileSync("codesign", ["--verify", "--deep", "--strict", app], { stdio: "inherit" });
    for (const diskImage of diskImages) execFileSync("hdiutil", ["verify", diskImage], { stdio: "inherit" });
    if (mode === "signed") {
      for (const app of apps) execFileSync("spctl", ["--assess", "--type", "execute", app], { stdio: "inherit" });
      for (const diskImage of diskImages) {
        execFileSync("spctl", ["--assess", "--type", "open", "--context", "context:primary-signature", diskImage], { stdio: "inherit" });
        execFileSync("xcrun", ["stapler", "validate", diskImage], { stdio: "inherit" });
      }
    }
  } else {
    const installers = entries.filter((path) => [".exe", ".msi"].includes(extname(path).toLowerCase()));
    if (!installers.some((path) => extname(path).toLowerCase() === ".exe") || !installers.some((path) => extname(path).toLowerCase() === ".msi")) {
      fail("Windows build did not produce both NSIS .exe and WiX .msi installers");
    }
    if (mode === "signed") {
      for (const installer of installers) {
        const escapedPath = installer.replaceAll("'", "''");
        const command = `$signature = Get-AuthenticodeSignature -LiteralPath '${escapedPath}'; if ($signature.Status -ne 'Valid') { Write-Error $signature.Status; exit 1 }`;
        execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { stdio: "inherit" });
      }
    }
  }
  return entries;
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function writeManifest(platform, architecture, mode, target, entries, metadata) {
  const installableExtensions = platform === "macos" ? new Set([".dmg"]) : new Set([".exe", ".msi"]);
  const artifacts = entries.filter((path) => installableExtensions.has(extname(path).toLowerCase()) && basename(path).includes(metadata.version));
  if (artifacts.length === 0) fail("No versioned installer artifacts were found");
  const outputDirectory = join(projectRoot, "release", metadata.version, `${platform}-${architecture}`);
  mkdirSync(outputDirectory, { recursive: true });
  const manifestArtifacts = artifacts.map((sourcePath) => {
    const outputPath = join(outputDirectory, basename(sourcePath));
    copyFileSync(sourcePath, outputPath);
    return { file: basename(outputPath), bytes: statSync(outputPath).size, sha256: sha256(outputPath) };
  });
  const manifest = {
    schemaVersion: 1,
    productName: metadata.productName,
    identifier: metadata.identifier,
    version: metadata.version,
    platform,
    architecture,
    target,
    signing: mode === "signed" ? "platform-signed" : platform === "macos" ? "ad-hoc-development" : "unsigned-development",
    createdAt: new Date().toISOString(),
    tools: {
      node: process.version,
      rustc: commandOutput("rustc", ["--version"]),
      tauriCli: commandOutput(process.execPath, [tauriCliPath, "--version"]),
    },
    verification: ["npm run verify", "platform bundle validation"],
    artifacts: manifestArtifacts,
  };
  writeFileSync(join(outputDirectory, "release-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(outputDirectory, "SHA256SUMS.txt"), `${manifestArtifacts.map((artifact) => `${artifact.sha256}  ${artifact.file}`).join("\n")}\n`);
  console.log(`Release artifacts: ${outputDirectory}`);
}

function build(platform, architecture, mode) {
  const metadata = validateConfig();
  const target = preflight(platform, architecture, mode);
  execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "verify"], { cwd: projectRoot, stdio: "inherit" });
  const args = [tauriCliPath, "build", "--ci", "--target", target, "--bundles", platform === "macos" ? "app,dmg" : "nsis,msi"];
  const environment = { ...process.env };
  if (mode === "dev" && platform === "macos") {
    args.push("--config", JSON.stringify({ bundle: { macOS: { signingIdentity: "-" } } }));
    for (const name of ["APPLE_SIGNING_IDENTITY", "APPLE_CERTIFICATE", "APPLE_CERTIFICATE_PASSWORD", "APPLE_API_ISSUER", "APPLE_API_KEY", "APPLE_API_KEY_PATH", "APPLE_ID", "APPLE_PASSWORD", "APPLE_TEAM_ID"]) delete environment[name];
  } else if (mode === "dev") {
    args.push("--no-sign");
  } else if (platform === "windows") {
    args.push("--config", JSON.stringify(windowsSigningConfig()));
  }
  execFileSync(process.execPath, args, { cwd: projectRoot, env: environment, stdio: "inherit" });
  const entries = verifyBuiltBundles(platform, mode, target);
  writeManifest(platform, architecture, mode, target, entries, metadata);
}

function collect(platform, architecture, mode) {
  const metadata = validateConfig();
  const target = preflight(platform, architecture, mode);
  const entries = verifyBuiltBundles(platform, mode, target);
  writeManifest(platform, architecture, mode, target, entries, metadata);
}

try {
  const [command, platform, architecture, mode] = process.argv.slice(2);
  if (command === "check") {
    const metadata = validateConfig();
    console.log(`Release configuration is valid for ${metadata.productName} ${metadata.version}`);
  } else if (command === "build") {
    build(platform, architecture, mode);
  } else if (command === "collect") {
    collect(platform, architecture, mode);
  } else {
    fail("Usage: release.mjs check | build|collect <platform> <architecture> <dev|signed>");
  }
} catch (error) {
  console.error(`Release failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
