
const JENKINS_URL = process.env.JENKINS_URL;
const JENKINS_USER = process.env.JENKINS_USER;
const JENKINS_API_TOKEN = process.env.JENKINS_API_TOKEN;

const JOB_NAME = "AI-DevSecOps-Pipeline";

exports.getJenkinsStatus = async (req, res) => {
  try {
    const auth = Buffer.from(
      `${JENKINS_USER}:${JENKINS_API_TOKEN}`
    ).toString("base64");

    const response = await fetch(
      `${JENKINS_URL}/job/${encodeURIComponent(JOB_NAME)}/api/json?tree=name,buildable,lastBuild[number,url],lastCompletedBuild[number,result,timestamp,duration],builds[number,result,timestamp,duration,url]{0,10}`,
      {
        headers: {
          Authorization: `Basic ${auth}`,
        },
      }
    );

    if (!response.ok) {
      return res.status(response.status).json({
        message: "Unable to retrieve Jenkins pipeline status",
      });
    }

    const data = await response.json();

    res.json(data);
  } catch (error) {
    res.status(500).json({
      message: "Jenkins connection failed",
    });
  }
};

exports.triggerJenkinsBuild = async (req, res) => {
  try {
    const { JENKINS_URL, JENKINS_USER, JENKINS_API_TOKEN } = process.env;

    if (!JENKINS_URL || !JENKINS_USER || !JENKINS_API_TOKEN) {
      return res.status(503).json({
        message: "Jenkins is not configured",
      });
    }

    const auth = Buffer.from(
      `${JENKINS_USER}:${JENKINS_API_TOKEN}`
    ).toString("base64");

    const response = await fetch(
      `${JENKINS_URL}/job/AI-DevSecOps-Pipeline/build`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
        },
      }
    );

    if (!response.ok) {
      return res.status(502).json({
        message: "Jenkins rejected the build request",
      });
    }

    return res.status(202).json({
      message: "Jenkins build request accepted",
    });
  } catch (error) {
    return res.status(500).json({
      message: "Failed to trigger Jenkins build",
    });
  }
};
