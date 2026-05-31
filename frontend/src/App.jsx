import React, { useState, useEffect, useCallback } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { GitBranch, User, PlusCircle, Shield, LogIn, LogOut } from "lucide-react";
import dagre from "@dagrejs/dagre";

import MemberNode from "./components/MemberNode";
import InfoDrawer from "./components/InfoDrawer";
import MemberForm from "./components/MemberForm";
import RelationshipFinder from "./components/RelationshipFinder";
import LoginModal from "./components/LoginModal";
import EditMemberModal from "./components/EditMemberModal";

import SpouseParentEdge from "./components/SpouseParentEdge";

// Define the custom node type mapping for React Flow
const nodeTypes = {
  customNode: MemberNode,
};

// Define the custom edge type mapping for React Flow
const edgeTypes = {
  spouseParent: SpouseParentEdge,
};

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

// Client-side auto-layout engine using Dagre
const nodeWidth = 175;
const nodeHeight = 54;

const getLayoutedElements = (nodes, edges) => {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({ 
    rankdir: "TB",
    nodesep: 300, // Expanded breathing room between siblings to ensure no subtree overlaps
    ranksep: 200, // Expanded generational separation height
  });

  // 1. Map spouses for horizontal side-by-side overrides
  const spousesMap = {};
  edges.forEach((edge) => {
    if (edge.id.startsWith("e-spouse-")) {
      spousesMap[edge.source] = edge.target;
      spousesMap[edge.target] = edge.source;
    }
  });

  // Helper to determine if a node is the couple's anchor
  const isSpouseAnchor = (nodeId) => {
    const spId = spousesMap[nodeId];
    if (!spId) return true;
    const nIdInt = parseInt(nodeId);
    const spIdInt = parseInt(spId);
    return nIdInt < spIdInt;
  };

  // 2. Add visible nodes to Dagre (couples merged into a single wide block)
  const visibleNodes = nodes.filter(n => !n.hidden);
  const visibleEdges = edges.filter(e => !e.hidden);

  visibleNodes.forEach((node) => {
    if (isSpouseAnchor(node.id)) {
      const hasSp = !!spousesMap[node.id];
      const w = hasSp ? 395 : nodeWidth; // Expanded impassable bounding box width for couple
      dagreGraph.setNode(node.id, { width: w, height: nodeHeight });
    }
  });

  // 3. Add visible parent-child relations to Dagre (routed from/to spouse anchors)
  visibleEdges.forEach((edge) => {
    if (edge.id.startsWith("e-parent-")) {
      let src = edge.source;
      let tgt = edge.target;
      
      if (!isSpouseAnchor(src) && spousesMap[src]) {
        src = spousesMap[src];
      }
      if (!isSpouseAnchor(tgt) && spousesMap[tgt]) {
        tgt = spousesMap[tgt];
      }
      dagreGraph.setEdge(src, tgt);
    }
  });

  // 4. Run layout
  dagre.layout(dagreGraph);

  // 5. Build computed coordinate positions for all nodes from Dagre
  const layoutedNodes = nodes.map((node) => {
    // If hidden, slide into parent's anchor coordinates for seamless collapse animation
    if (node.hidden) {
      const parentEdge = edges.find(e => e.target === node.id && e.id.startsWith("e-parent-"));
      if (parentEdge) {
        const pId = parentEdge.source;
        const anchorId = isSpouseAnchor(pId) ? pId : spousesMap[pId];
        if (dagreGraph.hasNode(anchorId)) {
          const pPos = dagreGraph.node(anchorId);
          return {
            ...node,
            position: {
              x: pPos.x - nodeWidth / 2,
              y: pPos.y - nodeHeight / 2,
            }
          };
        }
      }
      return node;
    }

    // If visible
    if (isSpouseAnchor(node.id)) {
      const hasSp = !!spousesMap[node.id];
      const pos = dagreGraph.node(node.id);
      
      if (hasSp) {
        // Position couple side-by-side centered around the expanded midpoint
        return {
          ...node,
          position: {
            x: pos.x - 197.5,
            y: pos.y - nodeHeight / 2,
          }
        };
      } else {
        return {
          ...node,
          position: {
            x: pos.x - nodeWidth / 2,
            y: pos.y - nodeHeight / 2,
          }
        };
      }
    } else {
      // Spouse node is placed directly next to the anchor node leaving an elegant 45px gap
      const anchorId = spousesMap[node.id];
      if (dagreGraph.hasNode(anchorId)) {
        const pos = dagreGraph.node(anchorId);
        return {
          ...node,
          position: {
            x: pos.x + 22.5,
            y: pos.y - nodeHeight / 2,
          }
        };
      }
      return node;
    }
  });

  // 6. Post-processing Pass: Parent-Child Subtree Centering (Bottom-Up)
  const parentToChildren = {};
  edges.forEach((edge) => {
    if (edge.id.startsWith("e-parent-")) {
      const p = edge.source;
      const c = edge.target;
      parentToChildren[p] = parentToChildren[p] || [];
      parentToChildren[p].push(c);
    }
  });

  const nodesByGen = {};
  layoutedNodes.forEach((n) => {
    if (!n.hidden) {
      const gen = n.data.generation || 1;
      nodesByGen[gen] = nodesByGen[gen] || [];
      nodesByGen[gen].push(n);
    }
  });

  const generations = Object.keys(nodesByGen).map(Number).sort((a, b) => b - a);

  // We maintain an active map of mutable coordinates: nodeId -> { x, y }
  const finalCoords = {};
  layoutedNodes.forEach((node) => {
    finalCoords[node.id] = { ...node.position };
  });

  generations.forEach((gen) => {
    const processedInGen = new Set();
    nodesByGen[gen].forEach((node) => {
      if (processedInGen.has(node.id)) return;

      const spId = spousesMap[node.id];
      const hasSp = !!spId;
      const isAnchor = isSpouseAnchor(node.id);

      // Only adjust from the anchor side or single node
      if (!isAnchor) return;

      // Find visible children
      const mChildren = parentToChildren[node.id] || [];
      const spChildren = spId ? (parentToChildren[spId] || []) : [];
      const allChildren = Array.from(new Set([...mChildren, ...spChildren])).filter(cid => {
        const childNode = layoutedNodes.find(n => n.id === cid);
        return childNode && !childNode.hidden && finalCoords[cid];
      });

      if (allChildren.length > 0) {
        const childMidpoints = allChildren.map(cid => {
          const childAnchor = isSpouseAnchor(cid);
          const childSpId = spousesMap[cid];
          if (childAnchor && childSpId) {
            const x1 = finalCoords[cid].x;
            const x2 = finalCoords[childSpId].x;
            return (x1 + x2) / 2 + nodeWidth / 2;
          } else if (!childAnchor) {
            return null;
          } else {
            return finalCoords[cid].x + nodeWidth / 2;
          }
        }).filter(v => v !== null);

        if (childMidpoints.length > 0) {
          const minMid = Math.min(...childMidpoints);
          const maxMid = Math.max(...childMidpoints);
          const childrenCenter = (minMid + maxMid) / 2;

          if (hasSp) {
            finalCoords[node.id].x = childrenCenter - 197.5;
            finalCoords[spId].x = childrenCenter + 22.5;
            processedInGen.add(node.id);
            processedInGen.add(spId);
          } else {
            finalCoords[node.id].x = childrenCenter - nodeWidth / 2;
            processedInGen.add(node.id);
          }
        }
      }
    });
  });

  // Apply centered coordinates back to visible layoutedNodes
  const centeredNodes = layoutedNodes.map((node) => {
    if (node.hidden) return node;
    return {
      ...node,
      position: finalCoords[node.id] || node.position
    };
  });

  return { nodes: centeredNodes, edges };
};

export default function App() {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  
  const [members, setMembers] = useState([]);
  const [selectedMember, setSelectedMember] = useState(null);
  const [activeTab, setActiveTab] = useState("details"); // 'details' or 'add'
  const [collapsedNodes, setCollapsedNodes] = useState(new Set());

  // Authentication State
  const [token, setToken] = useState(() => localStorage.getItem("tharavadu_token") || "");
  const [isAdmin, setIsAdmin] = useState(() => localStorage.getItem("tharavadu_is_admin") === "true");
  const [isLoginOpen, setIsLoginOpen] = useState(false);

  // Edit Modal State
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [memberToEdit, setMemberToEdit] = useState(null);

  const handleLoginSuccess = (receivedToken, receivedIsAdmin) => {
    setToken(receivedToken);
    setIsAdmin(receivedIsAdmin);
    localStorage.setItem("tharavadu_token", receivedToken);
    localStorage.setItem("tharavadu_is_admin", receivedIsAdmin ? "true" : "false");
  };

  const handleLogout = () => {
    setToken("");
    setIsAdmin(false);
    localStorage.removeItem("tharavadu_token");
    localStorage.removeItem("tharavadu_is_admin");
    setActiveTab("details");
  };

  const handleDeleteMember = async (memberId) => {
    if (!window.confirm("Are you sure you want to permanently delete this family member? All their parent, spouse, and sibling relationships will be cascade deleted!")) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/members/${memberId}`, {
        method: "DELETE",
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });

      if (!res.ok) {
        throw new Error("Failed to delete member");
      }

      setSelectedMember(null);
      await fetchTree();
      await fetchMembers();
    } catch (err) {
      console.error(err);
      alert("Failed to delete member.");
    }
  };

  const handleEditMemberTrigger = (member) => {
    setMemberToEdit(member);
    setIsEditOpen(true);
  };

  const handleEditSuccess = async () => {
    await fetchTree();
    await fetchMembers();
    // Refresh open drawer details
    if (selectedMember) {
      handleInfoClick(selectedMember.id);
    }
  };

  // Toggle collapsed state for branches
  const handleToggleCollapse = useCallback((nodeId) => {
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      const idInt = parseInt(nodeId);
      if (next.has(idInt)) {
        next.delete(idInt);
      } else {
        next.add(idInt);
      }
      return next;
    });
  }, []);

  // Fetch a specific member's detailed metadata
  const handleInfoClick = useCallback(async (memberId) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/members/${memberId}`);
      if (!res.ok) throw new Error("Failed to fetch member details");
      const data = await res.json();
      setSelectedMember(data);
      setActiveTab("details"); // Auto switch to details tab to see info
    } catch (err) {
      console.error("Error loading member details:", err);
    }
  }, []);

  // Fetch the full tree layout (nodes & coordinates + edges)
  const fetchTree = useCallback(async () => {
    try {
      const collapsedParam = Array.from(collapsedNodes).join(",");
      const res = await fetch(`${API_BASE_URL}/api/tree?collapsed=${collapsedParam}`);
      if (!res.ok) throw new Error("Failed to fetch tree layout");
      const data = await res.json();

      // Inject details trigger callback into each node's data dictionary
      const formattedNodes = data.nodes.map((node) => ({
        ...node,
        data: {
          ...node.data,
          onInfoClick: handleInfoClick,
          onToggleCollapse: handleToggleCollapse,
        },
      }));

      // Calculate dynamic layout locally via Dagre
      const layouted = getLayoutedElements(formattedNodes, data.edges);

      // 1. Map spouses for horizontal side-by-side overrides
      const spousesMap = {};
      layouted.edges.forEach((edge) => {
        if (edge.id.startsWith("e-spouse-")) {
          spousesMap[edge.source] = edge.target;
          spousesMap[edge.target] = edge.source;
        }
      });

      // Helper to determine if a node is the couple's anchor
      const isSpouseAnchor = (nodeId) => {
        const spId = spousesMap[nodeId];
        if (!spId) return true;
        return parseInt(nodeId) < parseInt(spId);
      };

      // 2. Filter duplicate parent-child edges and assign custom 'spouseParent' type
      const formattedEdges = [];
      const parentEdgesProcessed = new Set();

      layouted.edges.forEach((edge) => {
        if (edge.id.startsWith("e-parent-")) {
          const sourceId = edge.source;
          const targetChildId = edge.target;
          const spouseId = spousesMap[sourceId];

          if (spouseId) {
            // Check if we have already processed a parent edge for this child
            if (parentEdgesProcessed.has(targetChildId)) {
              return;
            }

            const anchorId = isSpouseAnchor(sourceId) ? sourceId : spouseId;
            const partnerId = isSpouseAnchor(sourceId) ? spouseId : sourceId;

            formattedEdges.push({
              ...edge,
              id: `e-parent-midpoint-${anchorId}-${targetChildId}`,
              source: String(anchorId),
              type: "spouseParent",
              data: { spouseId: partnerId },
            });
            parentEdgesProcessed.add(targetChildId);
          } else {
            // Single parent (no spouse). Use standard Bezier curve
            formattedEdges.push({
              ...edge,
              type: "default",
            });
          }
        } else if (edge.id.startsWith("e-spouse-")) {
          const sourceNode = layouted.nodes.find((n) => n.id === edge.source);
          const targetNode = layouted.nodes.find((n) => n.id === edge.target);

          let sourceHandle = "spouse-right";
          let targetHandle = "spouse-left";

          if (sourceNode && targetNode && sourceNode.position.x > targetNode.position.x) {
            sourceHandle = "spouse-left";
            targetHandle = "spouse-right";
          }

          formattedEdges.push({
            ...edge,
            type: "smoothstep",
            sourceHandle,
            targetHandle,
            style: { stroke: "rgba(124, 58, 237, 0.6)", strokeWidth: 3 }, // Elegant rigid purple line
            pathOptions: { borderRadius: 0 },
          });
        } else {
          formattedEdges.push({
            ...edge,
            type: "default",
          });
        }
      });

      setNodes(layouted.nodes);
      setEdges(formattedEdges);
    } catch (err) {
      console.error("Error fetching family tree canvas:", err);
    }
  }, [collapsedNodes, handleInfoClick, handleToggleCollapse, setNodes, setEdges]);

  // Fetch standard members list (for dropdowns)
  const fetchMembers = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/members`);
      if (!res.ok) throw new Error("Failed to fetch members list");
      const data = await res.json();
      setMembers(data);
    } catch (err) {
      console.error("Error fetching members:", err);
    }
  }, []);

  // Initialize data
  useEffect(() => {
    fetchTree();
    fetchMembers();
  }, [fetchTree, fetchMembers]);

  // Called when a relative link is clicked in the drawer to directly jump
  const handleSelectRelative = (relativeId) => {
    handleInfoClick(relativeId);
  };

  // Callback after successfully inserting a new member
  const handleMemberAdded = () => {
    fetchTree();
    fetchMembers();
    // Refresh currently open member details if active
    if (selectedMember) {
      handleInfoClick(selectedMember.id);
    }
  };



  return (
    <div className="app-container">
      {/* 1. Main Interactive Canvas Pane */}
      <div className="canvas-container">
        {/* Absolute logo overlay */}
        <div className="app-header">
          <div className="app-logo">
            <h1>Tharavadu</h1>
            <p>Extended Family Tree Canvas</p>
          </div>
        </div>

        {/* Floating Relationship Finder Widget */}
        <div className="canvas-finder-overlay">
          <RelationshipFinder members={members} />
        </div>

        {/* Dynamic React Flow Canvas */}
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={{ padding: 0.15 }}
          minZoom={0.2}
          maxZoom={2}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={true}
        >
          <Background color="rgba(124, 58, 237, 0.08)" gap={16} size={1} />
          <Controls showInteractive={false} className="canvas-controls" />
        </ReactFlow>


      </div>

      {/* 2. Glassmorphic Sidebar Drawer Panel */}
      <div className="sidebar-panel">
        <div className="sidebar-tabs">
          <button
            className={`tab-btn ${activeTab === "details" ? "active" : ""}`}
            onClick={() => setActiveTab("details")}
          >
            <User size={16} />
            Details
          </button>
          <button
            className={`tab-btn ${activeTab === "add" ? "active" : ""}`}
            onClick={() => setActiveTab("add")}
          >
            <PlusCircle size={16} />
            Add Member
          </button>
        </div>

        <div className="sidebar-content-wrapper">
          {activeTab === "details" ? (
            <InfoDrawer
              member={selectedMember}
              onClose={() => setSelectedMember(null)}
              onSelectRelative={handleSelectRelative}
              isAdmin={isAdmin}
              onDeleteMember={handleDeleteMember}
              onEditMember={handleEditMemberTrigger}
            />
          ) : (
            <MemberForm
              members={members}
              onMemberAdded={handleMemberAdded}
              token={token}
            />
          )}
        </div>

        {/* Floating Login/Logout Panel Footer */}
        <div className="sidebar-auth-section">
          {isAdmin ? (
            <button 
              className="admin-portal-btn active-admin" 
              onClick={handleLogout}
              title="Log out of Admin Session"
            >
              <LogOut size={14} />
              Admin Logout
            </button>
          ) : (
            <button 
              className="admin-portal-btn" 
              onClick={() => setIsLoginOpen(true)}
              title="Log in as Administrator"
            >
              <Shield size={14} />
              Admin Login
            </button>
          )}
        </div>
      </div>

      {/* Modern Credentials Login Dialog */}
      <LoginModal 
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        onLoginSuccess={handleLoginSuccess}
      />

      {/* Admin Name Correction Modal */}
      <EditMemberModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        member={memberToEdit}
        token={token}
        onEditSuccess={handleEditSuccess}
      />
    </div>
  );
}
