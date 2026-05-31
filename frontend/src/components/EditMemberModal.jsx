import React, { useState, useEffect } from "react";
import { Edit2, X, AlertCircle } from "lucide-react";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function EditMemberModal({ isOpen, onClose, member, token, onEditSuccess }) {
  const [name, setName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Update input name when selected member changes
  useEffect(() => {
    if (member) {
      setName(member.name);
      setErrorMsg("");
    }
  }, [member]);

  if (!isOpen || !member) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setIsSubmitting(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/members/${member.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          name: name.trim(),
          generation: member.generation, // Preserve generation
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || "Failed to update member name.");
      }

      await onEditSuccess();
      onClose();
    } catch (err) {
      console.error("Edit error:", err);
      setErrorMsg(err.message || "Failed to update member.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-modal-overlay animate-fade-in" onClick={onClose}>
      <div 
        className="login-modal-card animate-scale-up" 
        onClick={(e) => e.stopPropagation()}
      >
        <button className="login-close-btn" onClick={onClose} title="Cancel Edit">
          <X size={18} />
        </button>

        <div className="login-header">
          <div className="login-icon-badge" style={{ color: "var(--accent-purple)", background: "hsla(262, 83%, 58%, 0.1)" }}>
            <Edit2 size={20} />
          </div>
          <h3>Edit Member</h3>
          <p>Correct misspelled names for {member.name}</p>
        </div>

        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label htmlFor="edit-name">Full Name</label>
            <input
              type="text"
              id="edit-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Zainab"
              className="form-input text-input"
              required
              disabled={isSubmitting}
              maxLength={100}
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
              {isSubmitting ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
