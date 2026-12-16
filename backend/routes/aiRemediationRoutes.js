
const express = require("express");
const router = express.Router();

const {
  generateAIRecommendation,
  generateBulkAIRecommendations,
  getAIRecommendations,
} = require("../controllers/aiRemediationController");

router.post(
  "/generate/:scanId/:findingId",
  generateAIRecommendation
);

router.post(
  "/bulk/:scanId",
  generateBulkAIRecommendations
);

router.get(
  "/scan/:scanId",
  getAIRecommendations
);

module.exports = router;
