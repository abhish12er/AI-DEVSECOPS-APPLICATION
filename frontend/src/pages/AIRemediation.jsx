import { useEffect, useMemo, useState } from "react";
import API from "../api";
import toast from "react-hot-toast";

const severityColors = {
  CRITICAL: "bg-red-500/20 text-red-300 border-red-500/30",
  HIGH: "bg-orange-500/20 text-orange-300 border-orange-500/30",
  MEDIUM: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
  LOW: "bg-green-500/20 text-green-300 border-green-500/30",
};

const statusColors = {
  verified: "text-green-400",
  still_vulnerable: "text-red-400",
  inconclusive: "text-yellow-400",
  not_checked: "text-slate-400",
};

function getError(error) {
  return (
    error.response?.data?.message ||
    error.response?.data?.error ||
    error.message ||
    "Request failed."
  );
}

function getId(item) {
  return String(item?._id || item?.id || "");
}

function getRecommendations(payload) {
  const value = payload?.data ?? payload;
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.recommendations)) return value.recommendations;
  if (Array.isArray(payload?.recommendations)) return payload.recommendations;
  return [];
}

function AutoFixPanel({ recommendation, finding, scanner, busy, setBusy }) {
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState("");
  const recommendationId = getId(recommendation);
  const eligible = scanner === "npm-audit" && finding.fixAvailable && !finding.fixIsMajor && Boolean(finding.project);

  async function refresh() {
    try {
      const response = await API.get(`/auto-remediation/history/${recommendationId}`);
      setHistory(response.data.data || []);
      setHistoryError("");
    } catch (err) { setHistoryError(getError(err)); }
  }
  useEffect(() => { refresh(); }, [recommendationId]);

  async function apply() {
    if (busy || !eligible) return;
    if (!window.confirm("Apply compatible npm audit fixes to this project? Multiple dependencies may change. GitHub will not be modified.")) return;
    setBusy("apply");
    const id = toast.loading("Applying dependency fixes and rescanning...");
    try {
      const response = await API.post(`/auto-remediation/apply/${recommendationId}`, { approved: true }, { timeout: 900000 });
      const result = response.data.data;
      if (result?.status === "verified") toast.success("Workspace fix verified by npm audit!", { id });
      else if (result?.status === "rolled_back" || result?.status === "failed") toast.error(result.message || "Fix failed verification.", { id });
      else toast(result?.message || "Remediation finished; verification not confirmed.", { id, duration: 6000 });
    } catch (err) { toast.error(getError(err), { id }); }
    finally { await refresh(); setBusy(""); }
  }

  async function download(execution, fileName) {
    try {
      const response = await API.get(`/auto-remediation/download/${getId(execution)}/${fileName}`, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const a = document.createElement("a");
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(`${fileName} downloaded`);
    } catch (err) { toast.error(getError(err)); }
  }

  return (
    <section className="border-t border-slate-700 pt-5 space-y-3">
      <h3 className="font-semibold text-purple-300">Automated Remediation</h3>
      <p className="text-xs text-slate-400">Apply compatible npm fixes in a temporary workspace. Multiple dependencies may change. Audit verification does not test application functionality or update GitHub.</p>
      <button onClick={apply} disabled={Boolean(busy) || !eligible || history.some(item => item.status === "running")} className="w-full bg-emerald-700 hover:bg-emerald-600 rounded-lg py-2.5 font-medium disabled:opacity-50">{busy === "apply" ? "Applying and rescanning..." : "Apply Fix"}</button>
      {!eligible && <p className="text-xs text-yellow-400">This finding does not have a supported non-breaking npm fix.</p>}
      <div className="flex items-center justify-between"><h4 className="text-sm font-semibold">Execution history</h4><button onClick={refresh} disabled={Boolean(busy)} className="text-xs text-blue-400 disabled:opacity-50">Refresh</button></div>
      {historyError && <p className="text-xs text-red-400">{historyError}</p>}
      {!history.length && !historyError && <p className="text-xs text-slate-400">No executions recorded.</p>}
      {history.map(item => (
        <div key={getId(item)} className="bg-slate-800 rounded-lg p-3 space-y-2 text-sm">
          <div className="flex justify-between gap-2"><span className={item.status === "verified" ? "text-green-400" : ["failed", "rolled_back"].includes(item.status) ? "text-red-400" : "text-yellow-400"}>{item.status === "verified" ? "Workspace audit verified" : item.status.replaceAll("_", " ")}</span><span className="text-xs text-slate-400">{new Date(item.createdAt).toLocaleString()}</span></div>
          <p className="text-xs text-slate-300">{item.message}</p>
          {item.before && item.after && <div className="grid grid-cols-3 gap-2 text-xs"><span>Severity</span><span>Before</span><span>After (attempt)</span>{["total", "critical", "high", "moderate", "low"].map(level => <div key={level} className="contents"><span className="capitalize">{level}</span><span>{item.before[level] ?? 0}</span><span>{item.after[level] ?? 0}</span></div>)}</div>}
          {item.baseCommit && <p className="text-xs text-slate-400 break-all">Base commit: {item.baseCommit}</p>}
          {item.status === "verified" && <div className="flex flex-wrap gap-2">{["package.json", "package-lock.json"].map(name => <button key={name} onClick={() => download(item, name)} className="bg-slate-700 rounded px-2 py-2 text-xs">Download {name}</button>)}</div>}
        </div>
      ))}
    </section>
  );
}

export default function AIRemediation() {
  const [scans, setScans] = useState([]);
  const [scanId, setScanId] = useState("");
  const [recommendations, setRecommendations] = useState([]);
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("ALL");
  const [selectedFinding, setSelectedFinding] = useState(null);
  const [verificationScanId, setVerificationScanId] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedScan = scans.find((scan) => getId(scan) === scanId);
  const findings = selectedScan?.findings || [];

  const newerScans = useMemo(() => {
    if (!selectedScan) return [];

    return scans.filter(
      (scan) =>
        getId(scan) !== scanId &&
        String(scan.repoId?._id || scan.repoId) ===
          String(selectedScan.repoId?._id || selectedScan.repoId) &&
        scan.scanner === selectedScan.scanner &&
        scan.status === "completed" &&
        new Date(scan.createdAt) > new Date(selectedScan.createdAt)
    );
  }, [scans, selectedScan, scanId]);

  const filteredFindings = useMemo(() => {
    return findings.filter((finding) => {
      const matchesSeverity =
        severity === "ALL" || finding.severity === severity;

      const text = [
        finding.packageName,
        finding.title,
        finding.project,
        finding.cve,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return matchesSeverity && text.includes(search.toLowerCase());
    });
  }, [findings, search, severity]);

  const selectedRecommendation = recommendations.find(
    (recommendation) =>
      String(recommendation.findingId) === getId(selectedFinding)
  );

  async function loadScans() {
    try {
      setBusy("scans");
      setError("");

      const response = await API.get("/scans");
      const payload = response.data;
      const items = Array.isArray(payload)
        ? payload
        : Array.isArray(payload.data)
        ? payload.data
        : [];

      const completed = items.filter(
        (scan) => scan.status === "completed"
      );

      setScans(completed);
      setScanId((current) =>
        completed.some((scan) => getId(scan) === current)
          ? current
          : getId(completed[0])
      );
    } catch (err) {
      setError(getError(err));
    } finally {
      setBusy("");
    }
  }

  async function loadRecommendations(id) {
    if (!id) {
      setRecommendations([]);
      return;
    }

    try {
      const response = await API.get(`/ai-remediation/scan/${id}`);
      const items = getRecommendations(response.data);
      setRecommendations(items);
      return items;
    } catch (err) {
      setRecommendations([]);
      setError(getError(err));
      return null;
    }
  }

  useEffect(() => {
    loadScans();
  }, []);

  useEffect(() => {
    setSelectedFinding(null);
    setVerificationScanId("");
    setNotice("");
    setError("");
    loadRecommendations(scanId);
  }, [scanId]);

  async function generateSingle(finding) {
    if (!selectedScan || busy) return;
    setBusy(getId(finding));
    setError("");
    setNotice("");
    const id = toast.loading("Generating AI recommendation...");
    try {
      const response = await API.post(`/ai-remediation/generate/${scanId}/${getId(finding)}`);
      if (response.data?.success === false) throw new Error(response.data.message || "Generation failed.");
      const items = await loadRecommendations(scanId);
      if (!items) {
        toast("Generation request finished, but saved results could not be refreshed.", { id, duration: 6000 });
      } else if (items.some((item) => String(item.findingId) === getId(finding))) {
        const message = "AI recommendation saved successfully!";
        setNotice(message);
        toast.success(message, { id });
      } else {
        toast("No saved recommendation for this finding yet.", { id, duration: 6000 });
      }
    } catch (err) {
      const message = getError(err);
      setError(message);
      toast.error(message, { id });
    } finally {
      setBusy("");
    }
  }

  async function generateBulk() {
    if (!selectedScan || busy) return;
    setBusy("bulk");
    setError("");
    setNotice("");
    const id = toast.loading("Generating bulk AI recommendations...");
    try {
      const response = await API.post(`/ai-remediation/bulk/${scanId}`, { limit: 5 });
      if (response.data?.success === false) throw new Error(response.data.message || "Generation failed.");
      const items = await loadRecommendations(scanId);
      if (!items) {
        toast("Batch request finished, but saved results could not be refreshed.", { id, duration: 6000 });
      } else {
        const message = `Batch request completed. ${items.length} saved recommendations for this scan.`;
        setNotice(message);
        toast(message, { id, duration: 5000 });
      }
    } catch (err) {
      const message = getError(err);
      setError(message);
      toast.error(message, { id });
    } finally {
      setBusy("");
    }
  }

  async function verifyRecommendation() {
    if (busy) return;
    if (!selectedRecommendation || !verificationScanId) {
      toast.error("Select a newer scan before verification.");
      return;
    }
    setBusy("verify");
    setError("");
    setNotice("");
    const id = toast.loading("Verifying remediation...");
    try {
      const response = await API.post(
        `/ai-remediation/verify/${getId(selectedRecommendation)}`,
        { verificationScanId }
      );
      if (response.data?.success === false) throw new Error(response.data.message || "Verification failed.");
      const status = response.data?.verification?.status ?? response.data?.data?.verification?.status;
      if (status === "verified") {
        toast.success("Remediation verified successfully!", { id });
        setNotice("Remediation verified successfully!");
      } else if (status === "still_vulnerable") {
        toast.error("Vulnerability still detected.", { id });
        setError("Vulnerability still detected.");
      } else {
        toast(status === "inconclusive" ? "Verification inconclusive." : "Verification request finished; result not confirmed.", { id, duration: 6000 });
      }
      await loadRecommendations(scanId);
    } catch (err) {
      const message = getError(err);
      setError(message);
      toast.error(message, { id });
    } finally {
      setBusy("");
    }
  }

  const severityCount = (level) =>
    findings.filter((finding) => finding.severity === level).length;

  return (
    <div className="p-6 lg:p-8 text-white space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-purple-400 text-sm font-semibold mb-2">
            GEMINI AI SECURITY
          </p>
          <h1 className="text-3xl font-bold">AI Remediation</h1>
          <p className="text-slate-400 mt-2">
            Analyze vulnerabilities, generate AI fixes, and verify remediation.
          </p>
        </div>

        <div className="flex gap-3">
          <button
            onClick={loadScans}
            disabled={Boolean(busy)}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 rounded-lg disabled:opacity-50"
          >
            Refresh
          </button>

          <button
            onClick={generateBulk}
            disabled={!scanId || Boolean(busy)}
            className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 rounded-lg font-medium disabled:opacity-50"
          >
            {busy === "bulk" ? "Generating..." : "Generate Bulk AI Fixes"}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-4 rounded-lg bg-green-500/10 border border-green-500/30 text-green-300">
          {notice}
        </div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <label className="block text-sm text-slate-400 mb-2">
          Select Security Scan
        </label>

        <select
          value={scanId}
          disabled={Boolean(busy)}
          onChange={(event) => setScanId(event.target.value)}
          className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-white"
        >
          {!scans.length && <option value="">No completed scans</option>}
          {scans.map((scan) => (
            <option key={getId(scan)} value={getId(scan)}>
              {scan.repoName || "Repository"} —{" "}
              {new Date(scan.createdAt).toLocaleString()} —{" "}
              {scan.findings?.length || 0} findings
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          ["Total Findings", findings.length, "text-white"],
          ["Critical", severityCount("CRITICAL"), "text-red-400"],
          ["High", severityCount("HIGH"), "text-orange-400"],
          ["Medium", severityCount("MEDIUM"), "text-yellow-400"],
          ["AI Generated", recommendations.length, "text-purple-400"],
        ].map(([label, value, color]) => (
          <div
            key={label}
            className="bg-slate-900 border border-slate-800 rounded-xl p-5"
          >
            <p className="text-slate-400 text-sm">{label}</p>
            <p className={`text-3xl font-bold mt-2 ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        <div className="xl:col-span-3 bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h2 className="text-xl font-semibold mb-4">
            Vulnerability Findings
          </h2>

          <div className="flex flex-col sm:flex-row gap-3 mb-5">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search packages or vulnerabilities..."
              className="flex-1 bg-slate-800 border border-slate-700 rounded-lg p-3 outline-none"
            />

            <select
              value={severity}
              onChange={(event) => setSeverity(event.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-lg p-3"
            >
              {["ALL", "CRITICAL", "HIGH", "MEDIUM", "LOW"].map(
                (level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                )
              )}
            </select>
          </div>

          <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
            {filteredFindings.map((finding) => {
              const saved = recommendations.some(
                (recommendation) =>
                  String(recommendation.findingId) === getId(finding)
              );

              return (
                <div
                  key={getId(finding)}
                  className={`border rounded-xl p-4 transition ${
                    getId(selectedFinding) === getId(finding)
                      ? "bg-purple-500/10 border-purple-500/50"
                      : "bg-slate-800/60 border-slate-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold break-words">
                        {finding.packageName}
                      </p>
                      <p className="text-sm text-slate-400 mt-1 break-words">
                        {finding.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-2">
                        Project: {finding.project || "Unknown"}
                      </p>
                    </div>

                    <span
                      className={`text-xs px-2.5 py-1 rounded-md border ${
                        severityColors[finding.severity] ||
                        "border-slate-600 text-slate-300"
                      }`}
                    >
                      {finding.severity}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 mt-4">
                    <button
                      disabled={Boolean(busy)}
                      onClick={() => { setSelectedFinding(finding); setVerificationScanId(""); }}
                      className="px-3 py-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-sm"
                    >
                      View Details
                    </button>

                    <button
                      onClick={() => generateSingle(finding)}
                      disabled={Boolean(busy) || saved}
                      className="px-3 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg text-sm disabled:opacity-50"
                    >
                      {busy === getId(finding)
                        ? "Generating..."
                        : saved
                        ? "AI Fix Saved"
                        : "Generate AI Fix"}
                    </button>
                  </div>
                </div>
              );
            })}

            {!filteredFindings.length && (
              <p className="text-center text-slate-400 py-10">
                No matching vulnerabilities found.
              </p>
            )}
          </div>
        </div>

        <div className="xl:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h2 className="text-xl font-semibold mb-4">
            AI Recommendation Details
          </h2>

          {!selectedFinding ? (
            <div className="text-center text-slate-400 py-16">
              Select a vulnerability to view its AI remediation details.
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <p className="text-slate-400 text-xs">Affected Package</p>
                <h3 className="font-semibold mt-1 break-words">
                  {selectedFinding.packageName}
                </h3>
                <p className="text-slate-400 text-sm mt-1">
                  {selectedFinding.title}
                </p>
              </div>

              <div className="text-sm space-y-2">
                <p>
                  <span className="text-slate-400">Affected versions: </span>
                  {selectedFinding.affectedVersion || "N/A"}
                </p>
                <p>
                  <span className="text-slate-400">Fix version: </span>
                  {selectedFinding.fixVersion || "N/A"}
                </p>
                {selectedFinding.advisory &&
                  selectedFinding.advisory !== "N/A" && (
                    <a
                      href={selectedFinding.advisory}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-400 underline break-all"
                    >
                      View Security Advisory
                    </a>
                  )}
              </div>

              {!selectedRecommendation ? (
                <div className="bg-slate-800 rounded-lg p-4">
                  <p className="text-slate-400 text-sm mb-3">
                    No saved Gemini recommendation for this finding.
                  </p>
                  <button
                    onClick={() => generateSingle(selectedFinding)}
                    disabled={Boolean(busy)}
                    className="bg-purple-600 px-4 py-2 rounded-lg disabled:opacity-50"
                  >
                    Generate Recommendation
                  </button>
                </div>
              ) : (
                <>
                  {[
                    ["Explanation", selectedRecommendation.aiAnalysis?.explanation],
                    ["Impact", selectedRecommendation.aiAnalysis?.impact],
                    ["Root Cause", selectedRecommendation.aiAnalysis?.rootCause],
                    ["Recommended Fix", selectedRecommendation.aiAnalysis?.recommendedFix],
                  ].map(([heading, content]) =>
                    content ? (
                      <section key={heading}>
                        <h3 className="font-semibold text-purple-300 mb-2">
                          {heading}
                        </h3>
                        <p className="text-slate-300 text-sm whitespace-pre-wrap leading-relaxed">
                          {content}
                        </p>
                      </section>
                    ) : null
                  )}

                  {selectedRecommendation.aiAnalysis?.suggestedCode && (
                    <section>
                      <h3 className="font-semibold text-purple-300 mb-2">
                        Suggested Code
                      </h3>
                      <pre className="bg-slate-950 border border-slate-800 rounded-lg p-4 text-xs text-slate-200 overflow-x-auto whitespace-pre-wrap break-words">
                        <code>
                          {selectedRecommendation.aiAnalysis.suggestedCode}
                        </code>
                      </pre>
                    </section>
                  )}

                  {!!selectedRecommendation.aiAnalysis?.verificationSteps?.length && (
                    <section>
                      <h3 className="font-semibold text-purple-300 mb-2">
                        Verification Steps
                      </h3>
                      <ol className="list-decimal list-inside space-y-2 text-sm text-slate-300">
                        {selectedRecommendation.aiAnalysis.verificationSteps.map(
                          (step, index) => (
                            <li key={index}>{step}</li>
                          )
                        )}
                      </ol>
                    </section>
                  )}

                  <AutoFixPanel key={getId(selectedRecommendation)} recommendation={selectedRecommendation} finding={selectedFinding} scanner={selectedScan?.scanner} busy={busy} setBusy={setBusy} />

                  <div className="border-t border-slate-700 pt-5 space-y-3">
                    <h3 className="font-semibold">Remediation Verification</h3>

                    <p className="text-sm">
                      Current status:{" "}
                      <span
                        className={
                          statusColors[
                            selectedRecommendation.verification?.status
                          ] || "text-slate-400"
                        }
                      >
                        {selectedRecommendation.verification?.status ||
                          "not_checked"}
                      </span>
                    </p>

                    {selectedRecommendation.verification?.reason && (
                      <p className="text-xs text-slate-400">
                        {selectedRecommendation.verification.reason}
                      </p>
                    )}

                    <select
                      value={verificationScanId}
                      onChange={(event) =>
                        setVerificationScanId(event.target.value)
                      }
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg p-3 text-sm"
                    >
                      <option value="">Select a newer scan</option>
                      {newerScans.map((scan) => (
                        <option key={getId(scan)} value={getId(scan)}>
                          {new Date(scan.createdAt).toLocaleString()} —{" "}
                          {scan.findings?.length || 0} findings
                        </option>
                      ))}
                    </select>

                    <button
                      onClick={verifyRecommendation}
                      disabled={!verificationScanId || Boolean(busy)}
                      className="w-full bg-blue-600 hover:bg-blue-700 rounded-lg py-2.5 font-medium disabled:opacity-50"
                    >
                      {busy === "verify"
                        ? "Verifying..."
                        : "Verify Remediation"}
                    </button>

                    {!newerScans.length && (
                      <p className="text-xs text-slate-500">
                        Run a newer security scan to enable verification.
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h2 className="text-xl font-semibold mb-4">
          Saved Recommendation History
        </h2>

        {!recommendations.length ? (
          <p className="text-slate-400">
            No saved AI recommendations for this scan.
          </p>
        ) : (
          <div className="space-y-2">
            {recommendations.map((recommendation) => (
              <div
                key={getId(recommendation)}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-800/60 rounded-lg p-4"
              >
                <div>
                  <p className="font-medium">
                    {recommendation.vulnerability?.packageName ||
                      "Unknown package"}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {recommendation.aiAnalysis?.priority || "UNRATED"} priority
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`text-xs ${
                      statusColors[recommendation.verification?.status] ||
                      "text-slate-400"
                    }`}
                  >
                    {recommendation.verification?.status || "not_checked"}
                  </span>

                  <button
                    disabled={Boolean(busy)}
                    onClick={() => {
                      const finding = findings.find(
                        (item) =>
                          getId(item) === String(recommendation.findingId)
                      );
                      if (finding) {
                        setSelectedFinding(finding);
                        setVerificationScanId("");
                        window.scrollTo({
                          top: 0,
                          behavior: "smooth",
                        });
                      }
                    }}
                    className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm"
                  >
                    View
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
