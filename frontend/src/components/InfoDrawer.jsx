import React from "react";
import { User, Users, Heart, ArrowUp, ArrowDown, X, ChevronRight, GitBranch, Edit2, Trash2 } from "lucide-react";

export default function InfoDrawer({ member, onClose, onSelectRelative, isAdmin, onDeleteMember, onEditMember }) {
  if (!member) {
    return (
      <div className="drawer-placeholder">
        <User size={36} className="placeholder-icon" />
        <h3>No Member Selected</h3>
        <p>Click the ⓘ icon on any family tree node to view their generation, relatives, and lineage details.</p>
      </div>
    );
  }

  const renderRelativeSection = (title, relatives, icon, colorClass) => {
    if (!relatives || relatives.length === 0) return null;

    return (
      <div className="drawer-section">
        <h4 className={`section-title ${colorClass}`}>
          {icon}
          <span>{title}</span>
        </h4>
        <ul className="relative-list">
          {relatives.map((rel) => (
            <li key={rel.id} className="relative-item">
              <span className="relative-name">{rel.name}</span>
              <button
                className="relative-jump-btn"
                onClick={() => onSelectRelative(rel.id)}
                title={`Jump to ${rel.name}`}
              >
                <ChevronRight size={16} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <div className="info-drawer">
      <div className="drawer-header">
        <div className="member-meta">
          <span className={`gen-badge gen-badge-${member.generation}`}>
            Generation {member.generation}
          </span>
          <h2 className="drawer-member-name">{member.name}</h2>
        </div>
        <button className="close-drawer-btn" onClick={onClose} title="Close Panel">
          <X size={20} />
        </button>
      </div>

      <div className="drawer-content">
        {/* Upgraded Lineage Path Tracker */}
        {member.lineage_path && member.lineage_path.length > 0 && (
          <div className="drawer-section lineage-section animate-slide-down">
            <h4 className="section-title lineage-heading">
              <GitBranch size={16} />
              <span>Lineage Path</span>
            </h4>
            <div className="lineage-path-trail">
              {member.lineage_path.map((name, idx) => (
                <React.Fragment key={idx}>
                  <span className={`lineage-node-name ${idx === member.lineage_path.length - 1 ? "active-node" : ""}`}>
                    {name}
                  </span>
                  {idx < member.lineage_path.length - 1 && (
                    <ChevronRight size={12} className="lineage-arrow" />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}

        {renderRelativeSection(
          "Spouse",
          member.spouses,
          <Heart size={16} />,
          "spouse-heading"
        )}
        {renderRelativeSection(
          "Parents",
          member.parents,
          <ArrowUp size={16} />,
          "parent-heading"
        )}
        {renderRelativeSection(
          "Siblings",
          member.siblings,
          <Users size={16} />,
          "sibling-heading"
        )}
        {renderRelativeSection(
          "Children",
          member.children,
          <ArrowDown size={16} />,
          "children-heading"
        )}

        {/* Dynamic empty metadata fallback */}
        {(!member.spouses?.length && !member.parents?.length && !member.siblings?.length && !member.children?.length) && (
          <div className="drawer-no-relatives">
            <p>No immediate relatives recorded for this member.</p>
          </div>
        )}
        {/* Admin actions (Edit / Delete Name) */}
        {isAdmin && (
          <div className="drawer-actions-section">
            <button
              className="drawer-action-btn edit-btn"
              onClick={() => onEditMember(member)}
              title="Edit member's name"
            >
              <Edit2 size={14} />
              Edit Name
            </button>
            <button
              className="drawer-action-btn delete-btn"
              onClick={() => onDeleteMember(member.id)}
              title="Delete member and relationships"
            >
              <Trash2 size={14} />
              Delete Member
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
