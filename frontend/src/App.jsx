
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "react-hot-toast";

import Sidebar from "./components/Sidebar";
import Navbar from "./components/Navbar";

import Home from "./pages/Home";
import SecurityScans from "./pages/SecurityScans";
import Vulnerabilities from "./pages/Vulnerabilities";
import Deployments from "./pages/Deployments";
import Pipelines from "./pages/Pipelines";
import AIRemediation from "./pages/AIRemediation";

function App() {
  return (
    <BrowserRouter>
      <Toaster
        position="top-right"
        reverseOrder={false}
        gutter={10}
        toastOptions={{
          duration: 5000,
          style: {
            background: "#1e293b",
            color: "#f8fafc",
            border: "1px solid #334155",
            borderRadius: "10px",
            padding: "14px 18px",
            fontSize: "14px",
            maxWidth: "420px",
          },
          success: {
            duration: 5000,
            iconTheme: {
              primary: "#22c55e",
              secondary: "#ffffff",
            },
          },
          error: {
            duration: 6000,
            iconTheme: {
              primary: "#ef4444",
              secondary: "#ffffff",
            },
          },
          loading: {
            duration: Infinity,
          },
        }}
      />

      <div className="flex bg-slate-950 min-h-screen">
        <Sidebar />

        <div className="flex-1 flex flex-col min-w-0">
          <Navbar />

          <div className="flex-1">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/security-scans" element={<SecurityScans />} />
              <Route path="/vulnerabilities" element={<Vulnerabilities />} />
              <Route path="/ai-remediation" element={<AIRemediation />} />
              <Route path="/deployments" element={<Deployments />} />
              <Route path="/pipelines" element={<Pipelines />} />
            </Routes>
          </div>
        </div>
      </div>
    </BrowserRouter>
  );
}

export default App;
