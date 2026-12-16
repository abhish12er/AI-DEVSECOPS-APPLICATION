
import { useState } from "react";
import API from "../api";
import toast from "react-hot-toast";

export default function RepoForm({ onRepoAdded }) {
  const [repoUrl, setRepoUrl] = useState("");
  const [connecting, setConnecting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (connecting) return;

    if (!repoUrl.trim()) {
      toast.error("Please enter a GitHub repository URL.");
      return;
    }

    setConnecting(true);

    const toastId = toast.loading(
      "Connecting GitHub repository..."
    );

    try {
      await API.post("/repos/connect", {
        repoUrl: repoUrl.trim(),
      });

      toast.success("Repository added successfully!", {
        id: toastId,
      });

      setRepoUrl("");
      onRepoAdded();

    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          "Failed to connect repository.",
        { id: toastId }
      );
    } finally {
      setConnecting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-slate-900 border border-slate-800 p-6 rounded-xl mb-8"
    >
      <div className="flex gap-4">
        <input
          type="text"
          placeholder="Enter GitHub Repository URL"
          value={repoUrl}
          disabled={connecting}
          onChange={(e) => setRepoUrl(e.target.value)}
          className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
        />

        <button
          type="submit"
          disabled={connecting || !repoUrl.trim()}
          className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {connecting ? "Connecting..." : "Add Repo"}
        </button>
      </div>
    </form>
  );
}
