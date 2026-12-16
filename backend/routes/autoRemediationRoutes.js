
const express = require("express");
const router = express.Router();

const {
  applyFix,
  getRemediationHistory,
  downloadRemediationFile,
} = require("../controllers/autoRemediationController");

// Apply an explicitly approved dependency fix.
router.post(
  "/apply/:recommendationId",
  applyFix
);

// Retrieve remediation execution history.
router.get(
  "/history/:recommendationId",
  getRemediationHistory
);

// Download verified dependency files.
router.get(
  "/download/:executionId/:fileName",
  downloadRemediationFile
);

module.exports = router;
