const express = require("express");

const {
  runPipeline,
  getPipelines,
} = require("../controllers/pipelineController");

const {
  getJenkinsStatus,
  triggerJenkinsBuild,
} = require("../controllers/jenkinsController");

const router = express.Router();

router.post("/run", runPipeline);

router.get("/", getPipelines);

router.get("/jenkins/status", getJenkinsStatus);

router.post("/jenkins/trigger", triggerJenkinsBuild);

module.exports = router;
