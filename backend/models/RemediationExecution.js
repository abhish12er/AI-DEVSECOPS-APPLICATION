
const mongoose = require("mongoose");

const remediationExecutionSchema = new mongoose.Schema(
  {
    recommendationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AIRecommendation",
      required: true,
    },

    repoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Repository",
      required: true,
    },

    scanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Scan",
      required: true,
    },

    packageName: String,
    project: String,
    baseCommit: String,

    status: {
      type: String,
      enum: [
        "running",
        "verified",
        "rolled_back",
        "failed",
        "no_change",
      ],
      default: "running",
    },

    before: {
      total: Number,
      critical: Number,
      high: Number,
      moderate: Number,
      low: Number,
    },

    after: {
      total: Number,
      critical: Number,
      high: Number,
      moderate: Number,
      low: Number,
    },

    vulnerabilitiesRemoved: {
      type: Number,
      default: 0,
    },

    files: {
      packageJson: String,
      packageLockJson: String,
    },

    message: String,
    completedAt: Date,
    duration: Number,
  },
  {
    timestamps: true,
  }
);

remediationExecutionSchema.index(
  { recommendationId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "running" },
  }
);

module.exports = mongoose.model(
  "RemediationExecution",
  remediationExecutionSchema
);
