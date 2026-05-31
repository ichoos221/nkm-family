import React, { useState } from "react";
import { Users, ChevronRight, AlertCircle, ArrowRight } from "lucide-react";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function RelationshipFinder({ members }) {
  const [p1Id, setP1Id] = useState("");
  const [p2Id, setP2Id] = useState("");
  const [resultText, setResultText] = useState("");
  const [pathTrace, setPathTrace] = useState([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const handleCalculate = async () => {
    setErrorMsg("");
    setResultText("");
    setPathTrace([]);

    if (!p1Id || !p2Id) {
      setErrorMsg("Please select both people to find their connection.");
      return;
    }

    if (p1Id === p2Id) {
      setErrorMsg("Please select two different individuals.");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/relationship?from_id=${p1Id}&to_id=${p2Id}`);
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to calculate relationship.");
      }

      const data = await res.json();
      
      const p1 = members.find((m) => m.id === parseInt(p1Id));
      const p2 = members.find((m) => m.id === parseInt(p2Id));

      setResultText(`${p1.name} is the ${data.relationship} of ${p2.name}`);
      setPathTrace(data.path);
    } catch (err) {
      console.error(err);
      setErrorMsg(err.message || "Could not resolve connection.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relationship-finder-card">
      <div className="finder-header">
        <Users size={16} className="finder-header-icon" />
        <h4>Relationship Finder</h4>
      </div>

      <div className="finder-body">
        <div className="finder-row">
          {/* Person 1 Selector */}
          <div className="finder-field">
            <label htmlFor="p1">Select Person 1</label>
            <select
              id="p1"
              value={p1Id}
              onChange={(e) => setP1Id(e.target.value)}
              className="finder-select"
            >
              <option value="">-- Select Person 1 --</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (Gen {m.generation})
                </option>
              ))}
            </select>
          </div>

          <div className="finder-divider">
            <ArrowRight size={14} className="divider-icon" />
          </div>

          {/* Person 2 Selector */}
          <div className="finder-field">
            <label htmlFor="p2">Select Person 2</label>
            <select
              id="p2"
              value={p2Id}
              onChange={(e) => setP2Id(e.target.value)}
              className="finder-select"
            >
              <option value="">-- Select Person 2 --</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (Gen {m.generation})
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          className="finder-btn"
          onClick={handleCalculate}
          disabled={loading || !p1Id || !p2Id}
        >
          {loading ? "Calculating..." : "Calculate Connection"}
        </button>

        {errorMsg && (
          <div className="finder-error animate-slide-down">
            <AlertCircle size={14} />
            <span>{errorMsg}</span>
          </div>
        )}

        {resultText && (
          <div className="finder-result animate-slide-down">
            <h5 className="result-label">Result Connection</h5>
            <p className="result-text">{resultText}</p>
            
            <div className="result-path-container">
              <span className="path-label">Trace Path:</span>
              <div className="result-path-trail">
                {pathTrace.map((nodeName, idx) => (
                  <React.Fragment key={idx}>
                    <span className="path-node-badge">{nodeName}</span>
                    {idx < pathTrace.length - 1 && (
                      <ChevronRight size={12} className="path-chevron" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
