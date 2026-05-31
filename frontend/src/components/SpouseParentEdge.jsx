import React from "react";
import { getBezierPath, BaseEdge, useNodes } from "@xyflow/react";

export default function SpouseParentEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  data,
}) {
  const nodes = useNodes();

  const sourceNode = nodes.find((n) => n.id === source);
  const spouseId = data?.spouseId;
  const spouseNode = spouseId ? nodes.find((n) => n.id === String(spouseId)) : null;

  let calculatedSourceX = sourceX;
  let calculatedSourceY = sourceY;

  // If both nodes are visible and found, calculate the shared center bottom point
  if (sourceNode && spouseNode && !sourceNode.hidden && !spouseNode.hidden) {
    const x1 = sourceNode.position.x;
    const x2 = spouseNode.position.x;
    const y1 = sourceNode.position.y;
    
    const nodeWidth = 175;
    const nodeHeight = 54;

    calculatedSourceX = (x1 + x2) / 2 + nodeWidth / 2;
    calculatedSourceY = y1 + nodeHeight;
  }

  // Draw smooth vertical Bezier path
  const [path] = getBezierPath({
    sourceX: calculatedSourceX,
    sourceY: calculatedSourceY,
    sourcePosition: "bottom", // Always descend from bottom
    targetX,
    targetY,
    targetPosition,
  });

  return (
    <BaseEdge
      path={path}
      style={{
        ...style,
        stroke: "rgba(30, 41, 59, 0.22)", // Slightly richer contrast line
        strokeWidth: 2,
      }}
      markerEnd={markerEnd}
    />
  );
}
