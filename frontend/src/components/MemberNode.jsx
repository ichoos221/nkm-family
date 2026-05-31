import React from "react";
import { Handle, Position } from "@xyflow/react";
import { Info } from "lucide-react";

export default function MemberNode({ id, data }) {
  const getInitials = (name) => {
    if (!name) return "";
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0].substring(0, 2).toUpperCase();
  };

  const handleCardClick = (e) => {
    if (data.hasChildren && data.onToggleCollapse) {
      data.onToggleCollapse(id);
    }
  };

  return (
    <div 
      className={`member-node-card gen-${data.generation} ${data.hasSpouse ? "has-spouse" : ""} ${data.hasChildren ? "collapsible-node" : ""}`}
      onClick={handleCardClick}
      style={{ cursor: data.hasChildren ? "pointer" : "default" }}
    >
      {/* Top Handle for Parent Connection */}
      <Handle 
        type="target" 
        position={Position.Top} 
        id="parent-in" 
        className="flow-handle handle-top" 
      />

      {/* Left/Right Handles for Spouse Connections */}
      <Handle 
        type="target" 
        position={Position.Left} 
        id="spouse-left" 
        className="flow-handle handle-spouse handle-left" 
      />

      <div className="member-node-body">
        <div className="member-avatar-badge">
          {getInitials(data.label)}
        </div>
        <span className="member-name" title={data.label}>{data.label}</span>
        <button
          className="info-button"
          onClick={(e) => {
            e.stopPropagation(); // Isolate details trigger from parent card click collapses!
            if (data.onInfoClick) {
              data.onInfoClick(id);
            }
          }}
          title="View metadata and relatives"
        >
          <Info size={14} />
        </button>
      </div>

      {/* Expand/Collapse Toggle Indicator Bubble */}
      {data.hasChildren && (
        <div className={`node-collapse-badge ${data.isCollapsed ? "collapsed" : "expanded"}`}>
          {data.isCollapsed ? "+" : "-"}
        </div>
      )}

      <Handle 
        type="source" 
        position={Position.Right} 
        id="spouse-right" 
        className="flow-handle handle-spouse handle-right" 
      />

      {/* Bottom Handle for Children Connection */}
      <Handle 
        type="source" 
        position={Position.Bottom} 
        id="children-out" 
        className="flow-handle handle-bottom" 
      />
    </div>
  );
}
