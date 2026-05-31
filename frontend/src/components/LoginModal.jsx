import React, { useState } from "react";
import { Lock, X, AlertCircle } from "lucide-react";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function LoginModal({ isOpen, onClose, onLoginSuccess }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setIsSubmitting(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || "Incorrect username or password.");
      }

      const data = await res.json();
      onLoginSuccess(data.access_token, data.is_admin);
      setUsername("");
      setPassword("");
      onClose();
    } catch (err) {
      console.error("Login error:", err);
      setErrorMsg(err.message || "Failed to log in.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-modal-overlay animate-fade-in" onClick={onClose}>
      <div 
        className="login-modal-card animate-scale-up" 
        onClick={(e) => e.stopPropagation()} // Prevent overlay close when clicking dialog body
      >
        <button className="login-close-btn" onClick={onClose} title="Cancel Login">
          <X size={18} />
        </button>

        <div className="login-header">
          <div className="login-icon-badge">
            <Lock size={20} />
          </div>
          <h3>Admin Portal</h3>
          <p>Please log in to manage family tree members and lineage data</p>
        </div>

        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label htmlFor="login-username">Username</label>
            <input
              type="text"
              id="login-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. admin"
              className="form-input text-input"
              required
              disabled={isSubmitting}
            />
          </div>

          <div className="form-group">
            <label htmlFor="login-password">Password</label>
            <input
              type="password"
              id="login-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="form-input text-input"
              required
              disabled={isSubmitting}
            />
          </div>

          {errorMsg && (
            <div className="login-error-container">
              <AlertCircle size={14} className="login-error-icon" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="login-actions">
            <button 
              type="button" 
              className="login-cancel-btn" 
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button 
              type="submit" 
              className="login-submit-btn" 
              disabled={isSubmitting}
            >
              {isSubmitting ? "Logging in..." : "Log In"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
