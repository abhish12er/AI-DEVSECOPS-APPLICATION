
import { useEffect, useState } from "react";
import API from "../api";
import toast from "react-hot-toast";
import RepoModal from "./RepoModal";

export default function RepoList({ refresh }) {
  const [repos, setRepos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedRepo, setSelectedRepo] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const fetchRepos = async () => {
    try {
      const res = await API.get("/repos");

      const repoData = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.data)
        ? res.data.data
        : [];

      setRepos(repoData);
    } catch (error) {
      console.error(error);

      toast.error(
        error.response?.data?.message ||
          "Failed to load repositories."
      );
    } finally {
      setLoading(false);
    }
  };

  const deleteRepo = async (id) => {
    if (deletingId) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this repository from the platform?"
    );

    if (!confirmed) return;

    setDeletingId(id);

    const toastId = toast.loading(
      "Deleting repository..."
    );

    try {
      await API.delete(`/repos/${id}`);

      setRepos((current) =>
        current.filter((repo) => repo._id !== id)
      );

      if (selectedRepo?._id === id) {
        setSelectedRepo(null);
      }

      toast.success("Repository deleted successfully!", {
        id: toastId,
      });

      await fetchRepos();

    } catch (error) {
      toast.error(
        error.response?.data?.message ||
          "Failed to delete repository.",
        { id: toastId }
      );
    } finally {
      setDeletingId(null);
    }
  };

  useEffect(() => {
    fetchRepos();
  }, [refresh]);

  const filteredRepos = repos.filter((repo) =>
    String(repo.repoName || "")
      .toLowerCase()
      .includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <h2 className="text-white text-xl">
        Loading repositories...
      </h2>
    );
  }

  return (
    <div>
      <h2 className="text-2xl font-semibold mb-6">
        Repositories
      </h2>

      <input
        type="text"
        placeholder="Search repositories..."
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        className="w-full mb-6 bg-slate-900 border border-slate-700 rounded-lg px-4 py-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
      />

      {filteredRepos.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
          No repositories found.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredRepos.map((repo) => (
            <div
              key={repo._id}
              onClick={() => setSelectedRepo(repo)}
              className="bg-slate-900 border border-slate-800 rounded-xl p-5 hover:border-blue-500 transition cursor-pointer"
            >
              <h3 className="text-xl font-bold mb-3">
                📦 {repo.repoName}
              </h3>

              <p className="text-slate-400 mb-2">
                👤 {repo.owner}
              </p>

              <p className="mb-2">
                ⭐ {repo.stars || 0}
              </p>

              <p className="text-sm text-slate-500 mb-2">
                🌿 {repo.defaultBranch || "N/A"}
              </p>

              <p className="text-slate-300">
                {repo.description ||
                  "No description available"}
              </p>

              <button
                disabled={Boolean(deletingId)}
                onClick={(e) => {
                  e.stopPropagation();
                  deleteRepo(repo._id);
                }}
                className="mt-4 bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg text-white transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deletingId === repo._id
                  ? "Deleting..."
                  : "Delete Repository"}
              </button>
            </div>
          ))}
        </div>
      )}

      <RepoModal
        repo={selectedRepo}
        onClose={() => setSelectedRepo(null)}
      />
    </div>
  );
}
