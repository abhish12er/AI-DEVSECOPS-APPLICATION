
const mongoose = require("mongoose");

const Scan = require("../models/Scan");
const Repository = require("../models/Repository");
const AIRecommendation = require("../models/AIRecommendation");
const RemediationExecution = require("../models/RemediationExecution");

const {
  applyRemediation,
} = require("../services/autoRemediationService");

const validId = (id) => mongoose.isValidObjectId(id);

const applyFix = async (req, res) => {
  let execution;
  const startedAt = Date.now();

  try {
    const { recommendationId } = req.params;
    const allowMajorUpgrade = req.body?.allowMajorUpgrade === true;

    if (!validId(recommendationId)) {
      return res.status(400).json({
        message: "Invalid recommendation ID.",
      });
    }

    if (req.body?.approved !== true) {
      return res.status(400).json({
        message: "Explicit user approval is required.",
      });
    }

    const recommendation =
      await AIRecommendation.findById(recommendationId);

    if (!recommendation) {
      return res.status(404).json({
        message: "AI recommendation not found.",
      });
    }

    const scan = await Scan.findById(recommendation.scanId);

    if (
      !scan ||
      scan.scanner !== "npm-audit" ||
      scan.status !== "completed"
    ) {
      return res.status(400).json({
        message: "Only completed npm audit findings are supported.",
      });
    }

    const finding = scan.findings.id(recommendation.findingId);

    if (!finding) {
      return res.status(404).json({
        message: "Vulnerability finding not found.",
      });
    }

    if (!finding.fixAvailable || (finding.fixIsMajor && !allowMajorUpgrade)) {
      return res.status(400).json({
        message: "No supported fix is available or a breaking upgrade requires separate approval.",
      });
    }

    const repository = await Repository.findById(scan.repoId);

    if (!repository) {
      return res.status(404).json({
        message: "Repository not found.",
      });
    }

    execution = await RemediationExecution.create({
      recommendationId: recommendation._id,
      repoId: repository._id,
      scanId: scan._id,
      packageName: finding.packageName,
      project: finding.project,
      status: "running",
      message: "Automated remediation started.",
    });

    const result = await applyRemediation({
      repository,
      finding,
      allowMajorUpgrade,
    });

    execution.status = result.status;
    execution.message = result.message;
    execution.baseCommit = result.baseCommit;
    execution.before = result.before;
    execution.after = result.after;
    execution.vulnerabilitiesRemoved =
      result.vulnerabilitiesRemoved || 0;

    if (result.files) {
      execution.files = result.files;
    }

    execution.completedAt = new Date();
    execution.duration = Date.now() - startedAt;

    await execution.save();

    const response = execution.toObject();

    // Dependency files are retrieved through a separate endpoint.
    delete response.files;

    return res.status(200).json({
      message: result.message,
      data: response,
    });

  } catch (error) {
    if (error.code === 11000 && !execution) {
      return res.status(409).json({
        message: "Remediation is already running for this recommendation.",
      });
    }

    console.error("Automated remediation failed:", error.message);

    if (execution) {
      execution.status = "failed";
      execution.message = "Remediation could not be completed.";
      execution.completedAt = new Date();
      execution.duration = Date.now() - startedAt;

      await execution.save().catch(console.error);
    }

    return res.status(500).json({
      message: "Automated remediation failed. No changes were pushed to GitHub.",
    });
  }
};

const getRemediationHistory = async (req, res) => {
  try {
    const { recommendationId } = req.params;

    if (!validId(recommendationId)) {
      return res.status(400).json({
        message: "Invalid recommendation ID.",
      });
    }

    const history = await RemediationExecution.find({
      recommendationId,
    })
      .select("-files")
      .sort({ createdAt: -1 })
      .limit(50);

    return res.json({
      count: history.length,
      data: history,
    });

  } catch (error) {
    return res.status(500).json({
      message: "Failed to retrieve remediation history.",
    });
  }
};

const downloadRemediationFile = async (req, res) => {
  try {
    const { executionId, fileName } = req.params;

    if (!validId(executionId)) {
      return res.status(400).json({
        message: "Invalid execution ID.",
      });
    }

    const allowedFiles = {
      "package.json": "packageJson",
      "package-lock.json": "packageLockJson",
    };

    if (!Object.hasOwn(allowedFiles, fileName)) {
      return res.status(400).json({
        message: "Unsupported file.",
      });
    }

    const execution = await RemediationExecution.findById(executionId);

    if (!execution || execution.status !== "verified") {
      return res.status(404).json({
        message: "Verified remediation not found.",
      });
    }

    const content = execution.files?.[allowedFiles[fileName]];

    if (!content) {
      return res.status(404).json({
        message: "Remediation file not available.",
      });
    }

    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${fileName}"`
    );

    return res.send(content);

  } catch (error) {
    return res.status(500).json({
      message: "Failed to download remediation file.",
    });
  }
};

module.exports = {
  applyFix,
  getRemediationHistory,
  downloadRemediationFile,
};
