import React, { useState, useEffect } from "react";
import { UserPlus, CheckCircle, HelpCircle } from "lucide-react";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function MemberForm({ members, onMemberAdded, token }) {
  const [relType, setRelType] = useState("child"); // 'child', 'sibling', 'spouse'
  const [anchorId, setAnchorId] = useState("");
  const [relatives, setRelatives] = useState([]);
  const [newName, setNewName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Load relatives when anchor selection changes
  useEffect(() => {
    if (!anchorId) {
      setRelatives([]);
      return;
    }

    fetch(`${API_BASE_URL}/api/members/${anchorId}/relatives`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch relatives");
        return res.json();
      })
      .then((data) => {
        setRelatives(data);
      })
      .catch((err) => {
        console.error("Error fetching relatives:", err);
        setRelatives([]);
      });
  }, [anchorId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!anchorId) {
      setErrorMsg("Please select an existing member to link to.");
      return;
    }
    if (!newName.trim()) {
      setErrorMsg("Please enter the name of the new member.");
      return;
    }

    setIsSubmitting(true);

    try {
      // Find the anchor member's generation to auto-calculate the new member's generation
      const anchorMember = members.find((m) => m.id === parseInt(anchorId));
      if (!anchorMember) {
        throw new Error("Selected anchor member not found.");
      }

      let newGeneration = anchorMember.generation;
      if (relType === "child") {
        newGeneration = anchorMember.generation + 1;
      }

      // 1. Create the new member
      const memberRes = await fetch(`${API_BASE_URL}/api/members`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          name: newName.trim(),
          generation: newGeneration,
        }),
      });

      if (!memberRes.ok) {
        throw new Error("Failed to create new member.");
      }

      const newMember = await memberRes.json();

      // 2. Create the relationship link
      let dbRelType = "parent";
      let memberId = anchorMember.id;
      let relatedMemberId = newMember.id;

      if (relType === "sibling") {
        dbRelType = "sibling";
      } else if (relType === "spouse") {
        dbRelType = "spouse";
      } else if (relType === "child") {
        // Child means: Anchor is parent, New Member is child.
        // In DB models: parent relationship goes parent -> child (member_id is parent, related_member_id is child).
        dbRelType = "parent";
        memberId = anchorMember.id;
        relatedMemberId = newMember.id;
      }

      const relRes = await fetch(`${API_BASE_URL}/api/relationships`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          member_id: memberId,
          related_member_id: relatedMemberId,
          relationship_type: dbRelType,
        }),
      });

      if (!relRes.ok) {
        throw new Error("Failed to link relationship.");
      }

      // Success
      setSuccessMsg(`Successfully added ${newMember.name} to the family tree!`);
      setNewName("");
      // Reset form selection but trigger updates
      onMemberAdded();
    } catch (err) {
      console.error(err);
      setErrorMsg(err.message || "An unexpected error occurred.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="member-form-container">
      <div className="form-header">
        <UserPlus size={18} className="form-header-icon" />
        <h3>Add Family Member</h3>
      </div>

      <form onSubmit={handleSubmit} className="cascading-form">
        {/* Relationship Type Selection */}
        <div className="form-group">
          <label htmlFor="relType">Relationship to Existing Member</label>
          <select
            id="relType"
            value={relType}
            onChange={(e) => setRelType(e.target.value)}
            className="form-input"
          >
            <option value="child">Child of</option>
            <option value="sibling">Sibling of</option>
            <option value="spouse">Spouse/Partner of</option>
          </select>
        </div>

        {/* Dropdown 1: Anchor Member Selection */}
        <div className="form-group">
          <label htmlFor="anchorId">Select Existing Member (Anchor)</label>
          <select
            id="anchorId"
            value={anchorId}
            onChange={(e) => setAnchorId(e.target.value)}
            className="form-input"
            required
          >
            <option value="">-- Choose Member --</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} (Gen {m.generation})
              </option>
            ))}
          </select>
        </div>

        {/* Dropdown 2: Cascading Immediate Relative Verification */}
        {anchorId && (
          <div className="form-group verification-group animate-slide-down">
            <label htmlFor="verificationSelect">
              <span className="verification-label">
                <HelpCircle size={13} /> Verify Relatives of Selected Member
              </span>
            </label>
            <select
              id="verificationSelect"
              className="form-input verification-select"
              disabled
              value=""
            >
              {relatives.length === 0 ? (
                <option value="">No relatives found (Verify lineage)</option>
              ) : (
                <option value="">
                  {relatives.length} relatives found (See verified list below)
                </option>
              )}
            </select>

            {/* Premium visual verification cards list */}
            <div className="verification-cards-container">
              {relatives.length === 0 ? (
                <span className="empty-relatives-notice">No immediate relatives recorded yet.</span>
              ) : (
                <div className="relatives-grid">
                  {relatives.map((rel) => (
                    <div key={rel.id} className="relative-card-badge">
                      <span className="badge-rel-type">{rel.relationship_type}:</span>
                      <span className="badge-rel-name">{rel.name}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* New Member Name Input */}
        <div className="form-group">
          <label htmlFor="newName">New Member's Name</label>
          <input
            type="text"
            id="newName"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Zainab"
            className="form-input text-input"
            maxLength={100}
            required
          />
        </div>

        {errorMsg && <div className="form-error">{errorMsg}</div>}
        {successMsg && <div className="form-success">{successMsg}</div>}

        <button
          type="submit"
          className="submit-btn"
          disabled={isSubmitting || !anchorId}
        >
          {isSubmitting ? "Adding..." : "Add to Tree"}
        </button>
      </form>
    </div>
  );
}
