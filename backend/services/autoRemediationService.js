
const fs = require("fs/promises");
const path = require("path");
const os = require("os");
const { execFile } = require("child_process");
const { promisify } = require("util");
const { simpleGit } = require("simple-git");

const execute = promisify(execFile);

// Execute fixed npm commands, never AI-generated commands.
const runNpm = async (args, cwd, cache) => {
  const windows = process.platform === "win32";

  const command = windows ? "cmd.exe" : "npm";

  const commandArgs = windows
    ? ["/d", "/c", "npm", ...args]
    : args;

  const env = {
    PATH: process.env.PATH,
    HOME: cache,
    USERPROFILE: cache,
    SystemRoot: process.env.SystemRoot,
    TEMP: os.tmpdir(),
    TMP: os.tmpdir(),
    npm_config_cache: cache,
    npm_config_registry: "https://registry.npmjs.org/",
    npm_config_ignore_scripts: "true",
    npm_config_userconfig: path.join(cache, "empty.npmrc"),
    npm_config_globalconfig: path.join(cache, "global.npmrc"),
  };

  try {
    const result = await execute(command, commandArgs, {
      cwd,
      env,
      timeout: 180000,
      maxBuffer: 20 * 1024 * 1024,
      windowsHide: true,
    });

    return result.stdout;
  } catch (error) {
    // npm audit returns exit code 1 when vulnerabilities exist.
    if (args[0] === "audit" && error.code === 1 && error.stdout) {
      let result;

      try {
        result = JSON.parse(error.stdout);
      } catch {
        throw new Error("npm returned invalid JSON.");
      }

      if (result.error) {
        console.error("npm error code:", result.error.code);
        throw new Error("npm audit operation failed.");
      }

      const report = result.audit || result;

      if (!report.metadata?.vulnerabilities) {
        throw new Error("npm returned an incomplete audit report.");
      }

      console.log("npm audit result:", JSON.stringify(report.metadata.vulnerabilities));

      return error.stdout;
    }

    console.error("npm operation failed:", args.join(" "), "Exit code:", error.code, "Signal:", error.signal); throw new Error("npm operation failed or timed out.");
  }
};

const audit = async (cwd, cache) => {
  const output = await runNpm(
    ["audit", "--json", "--include=dev", "--ignore-scripts"],
    cwd,
    cache
  );

  const result = JSON.parse(output);

  if (
    result.error ||
    !result.vulnerabilities ||
    !result.metadata?.vulnerabilities
  ) {
    throw new Error("Invalid npm audit result.");
  }

  return result;
};

const summarize = (result) => ({
  total: result.metadata.vulnerabilities.total || 0,
  critical: result.metadata.vulnerabilities.critical || 0,
  high: result.metadata.vulnerabilities.high || 0,
  moderate: result.metadata.vulnerabilities.moderate || 0,
  low: result.metadata.vulnerabilities.low || 0,
});

const validateRepoUrl = (repoUrl) => {
  const url = new URL(repoUrl);

  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash ||
    !/^\/[\w.-]+\/[\w.-]+\/?$/.test(url.pathname)
  ) {
    throw new Error("Only public HTTPS GitHub repositories are supported.");
  }
};

const applyRemediation = async ({ repository, finding }) => {
  validateRepoUrl(repository.repoUrl);

  if (!finding.packageName || !finding.project) {
    throw new Error("Finding is missing package or project information.");
  }

  if (finding.fixIsMajor) {
    throw new Error("Breaking dependency upgrades require manual review.");
  }

  const workspace = await fs.mkdtemp(
    path.join(os.tmpdir(), "devsecops-remediation-")
  );

  const repoRoot = path.join(workspace, "repository");
  const cache = path.join(workspace, "npm-cache");

  try {
    await fs.mkdir(cache);
    await fs.writeFile(path.join(cache, "empty.npmrc"), ""); await fs.writeFile(path.join(cache, "global.npmrc"), "");

    await simpleGit({ unsafe: { allowUnsafeHooksPath: true, allowUnsafeProtocolOverride: true },
      config: [
        "core.hooksPath=/dev/null",
        "protocol.file.allow=never",
      ],
    }).clone(repository.repoUrl, repoRoot, ["--depth", "1"]);

    const git = simpleGit(repoRoot);
    const baseCommit = await git.revparse(["HEAD"]);

    const projectPath = path.resolve(repoRoot, finding.project);
    const realRoot = await fs.realpath(repoRoot);
    const realProject = await fs.realpath(projectPath);

    if (
      realProject !== realRoot &&
      !realProject.startsWith(realRoot + path.sep)
    ) {
      throw new Error("Invalid project directory.");
    }

    // Reject project-specific npm configuration and symbolic links.
    const inspect = async (directory) => {
      for (const entry of await fs.readdir(directory, {
        withFileTypes: true,
      })) {
        if (entry.name === ".git") continue;

        const fullPath = path.join(directory, entry.name);

        if (entry.isSymbolicLink() || entry.name === ".npmrc") {
          throw new Error(
            "Repository contains unsupported links or npm configuration."
          );
        }

        if (entry.isDirectory()) {
          await inspect(fullPath);
        }
      }
    };

    await inspect(repoRoot);

    const packagePath = path.join(realProject, "package.json");
    const lockPath = path.join(realProject, "package-lock.json");

    const originalPackage = await fs.readFile(packagePath, "utf8");

    // Require an existing lockfile for reproducible comparison.
    try {
      await fs.access(lockPath);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;

      console.log("Generating missing package-lock.json");

      await runNpm(
        [
          "install", "--include=dev",
          "--package-lock-only",
          "--ignore-scripts",
          "--no-audit",
          "--no-fund",
        ],
        realProject,
        cache
      );
    }

    const originalLock = await fs.readFile(lockPath, "utf8");

    const manifest = JSON.parse(originalPackage);

    if (manifest.workspaces) {
      throw new Error("npm workspaces require manual remediation.");
    }

    const beforeAudit = await audit(realProject, cache);
    const before = summarize(beforeAudit);

    const vulnerability =
      beforeAudit.vulnerabilities[finding.packageName];

    if (!vulnerability) {
      return {
        status: "no_change",
        message: "The selected package is no longer reported as vulnerable.",
        baseCommit,
        before,
        after: before,
      };
    }

    if (
      !vulnerability.fixAvailable ||
      vulnerability.fixAvailable.isSemVerMajor
    ) {
      throw new Error("No supported non-breaking npm fix is available.");
    }

    // Attempt a compatible update of the selected direct dependency.
    const directDependency =
      Object.hasOwn(manifest.dependencies || {}, finding.packageName) ||
      Object.hasOwn(manifest.devDependencies || {}, finding.packageName);

    const validPackageName =
      /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i.test(finding.packageName);

    if (directDependency && validPackageName) {
      await runNpm(
        [
          "update",
          finding.packageName,
          "--include=dev",
          "--package-lock-only",
          "--ignore-scripts",
          "--no-audit",
          "--no-fund",
        ],
        realProject,
        cache
      );
    }

    const targetedAudit = await audit(realProject, cache);

    if (targetedAudit.vulnerabilities[finding.packageName]) {
    // Never use --force or execute package lifecycle scripts.
    await runNpm(
      [
        "audit",
        "fix", "--json", "--include=dev",
        "--package-lock-only",
        "--ignore-scripts",
        "--no-fund",
      ],
      realProject,
      cache
    );

    }

    const afterAudit = await audit(realProject, cache);
    const after = summarize(afterAudit);

    const selectedStillVulnerable = Boolean(
      afterAudit.vulnerabilities[finding.packageName]
    );

    const newVulnerablePackages = Object.keys(
      afterAudit.vulnerabilities
    ).filter((name) => !beforeAudit.vulnerabilities[name]);

    const safe =
      !selectedStillVulnerable &&
      newVulnerablePackages.length === 0 &&
      after.total < before.total &&
      after.critical <= before.critical &&
      after.high <= before.high;

    if (!safe) {
      await fs.writeFile(packagePath, originalPackage);
      await fs.writeFile(lockPath, originalLock);

      return {
        status: "rolled_back",
        message: `Verification rejected. Selected package still vulnerable: ${selectedStillVulnerable}. New vulnerable packages: ${newVulnerablePackages.join(", ") || "None"}. Total: ${before.total} -> ${after.total}.`,
        baseCommit,
        before,
        after,
        selectedStillVulnerable,
      };
    }

    const updatedPackage = await fs.readFile(packagePath, "utf8");
    const updatedLock = await fs.readFile(lockPath, "utf8");

    return {
      status: "verified",
      message: "Dependency changes passed npm audit verification.",
      baseCommit,
      project: finding.project,
      packageName: finding.packageName,
      before,
      after,
      vulnerabilitiesRemoved: before.total - after.total,
      files: {
        packageJson: updatedPackage,
        packageLockJson: updatedLock,
      },
    };
  } finally {
    // Verified file contents are returned for persistent storage.
    // All temporary repository files are removed.
    await fs.rm(workspace, {
      recursive: true,
      force: true,
    });
  }
};

module.exports = {
  applyRemediation,
};
