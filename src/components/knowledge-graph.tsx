"use client";

import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useLiveData } from "@/lib/use-live-data";
import { getSubjects, getAllTopics as getTopics, getAllNotes, getBundles, listExams as getExams } from "@/app/actions";
import { Button } from "@/components/ui";
import {
  ZoomIn,
  ZoomOut,
  RefreshCw,
  Network,
  FileText,
  Sparkles,
  Maximize2,
  Minimize2,
  X,
  ExternalLink,
} from "lucide-react";
import { loadSampleData } from "@/lib/sample-data";
import { showToast } from "@/components/toast";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import {
  buildGraphData,
  getThemeGraphColors,
  type GraphNode,
} from "@/components/knowledge-graph-data";
import { KnowledgeGraphControls, type GraphLabelMode } from "@/components/knowledge-graph-controls";

export type { GraphLink, GraphNode, GraphNodeType } from "@/components/knowledge-graph-data";

// Force-simulation cooling (Obsidian-style alpha). The layout starts hot
// (alpha = 1), decays each frame, and freezes once it drops below ALPHA_MIN —
// so nodes settle into place and go STILL instead of jittering forever.
const ALPHA_MIN = 0.001;
const ALPHA_DECAY = 0.02;
// Focus mode dims non-connected nodes, but only gently — at 0.15 they looked
// like they'd vanished. 0.40 keeps the focused node prominent while the rest
// stay clearly visible.
const DIMMED_ALPHA = 0.4;


export function KnowledgeGraph() {
  const router = useRouter();
  const t = useT();
  const theme = useAppStore((s) => s.theme);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Settings State (Obsidian Graph View options)
  const [filterType, setFilterType] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [hideOrphans, setHideOrphans] = useState(false);
  const [labelMode, setLabelMode] = useState<GraphLabelMode>("always");
  const [nodeSizeMultiplier, setNodeSizeMultiplier] = useState(1);
  const [linkDistanceMultiplier, setLinkDistanceMultiplier] = useState(1);
  const [repulsionForce, setRepulsionForce] = useState(1);
  const [isSimulating, setIsSimulating] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(true);

  // Interaction State
  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  // Pan/zoom live in refs (not React state) so dragging/zooming redraws via the
  // continuous render loop WITHOUT restarting the effect on every pointer move.
  // State-driven pan re-ran the effect (incl. handleResize, which reallocates +
  // clears the canvas) per move — blanking the nodes and freezing the graph
  // while panning. The loop reads these refs fresh each frame instead.
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const [isDraggingPan, setIsDraggingPan] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const draggedNodeRef = useRef<GraphNode | null>(null);
  const inspectorCardRef = useRef<HTMLDivElement | null>(null);
  const mouseDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const hadHoveredNodeRef = useRef(false);
  // Touch/pointer interaction state (multi-touch pinch + unified drag/pan)
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null);
  const pressedNodeRef = useRef<GraphNode | null>(null);
  const lastTapRef = useRef<{ id: string | undefined; time: number } | null>(null);
  // Hi-DPI rendering: backing store is scaled by devicePixelRatio while all
  // layout math stays in CSS pixels (stored here, refreshed on resize).
  const dprRef = useRef(1);
  const canvasSizeRef = useRef({ w: 0, h: 0 });
  // Current simulation "heat" — decays toward ALPHA_MIN so the graph settles.
  const alphaRef = useRef(1);
  // Hover/selection live in refs too, for the same reason as pan/zoom: the
  // render loop reads them fresh each frame so hovering a node no longer
  // restarts the effect (and clears the canvas) — the hover-lag fix.
  const hoveredNodeRef = useRef<GraphNode | null>(null);
  const selectedNodeRef = useRef<GraphNode | null>(null);
  // The focus neighborhood (connected set) that drives dimming/highlighting.
  const connectedIdsRef = useRef<Set<string> | null>(null);
  // Cached canvas bounding rect — getBoundingClientRect() forces a synchronous
  // layout, so we only re-measure on resize/scroll instead of every mousemove.
  const canvasRectRef = useRef<DOMRect | null>(null);

  // Unfocus / deselect when clicking outside the graph or pressing Escape
  useEffect(() => {
    const handlePointerDownOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (inspectorCardRef.current?.contains(target)) return;
      if (canvasRef.current?.contains(target)) return;

      hoveredNodeRef.current = null;
      selectedNodeRef.current = null;
      connectedIdsRef.current = null;
      setSelectedNode(null);
      setHoveredNode(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        hoveredNodeRef.current = null;
        selectedNodeRef.current = null;
        connectedIdsRef.current = null;
        setSelectedNode(null);
        setHoveredNode(null);
      }
    };

    document.addEventListener("mousedown", handlePointerDownOutside);
    document.addEventListener("touchstart", handlePointerDownOutside, { passive: true });
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDownOutside);
      document.removeEventListener("touchstart", handlePointerDownOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleLoadStarter = async () => {
    setSeeding(true);
    try {
      const res = await loadSampleData();
      if (res.created) {
        showToast(`Loaded starter deck: ${res.subjectName}`, "success");
        router.refresh();
      } else {
        showToast("Library already has content", "info");
      }
    } catch {
      showToast("Failed to load starter deck", "danger");
    } finally {
      setSeeding(false);
    }
  };

  const data = useLiveData(
    () => Promise.all([getSubjects(), getTopics(), getAllNotes(), getBundles(), getExams()]),
    []
  );

  const [subjects, topics, notes, bundles, exams] = data ?? [[], [], [], [], []];

  // The only translated string the graph itself needs is the generic exam
  // label. Taking it as a PRIMITIVE dependency keeps the memo stable: `t` is a
  // fresh closure every render, so depending on `t` would rebuild `links` on
  // every render and restart the canvas simulation (blanking the graph on
  // hover). This string only changes when the language does.
  const examTypeLabel = t("graph.typeExam");

  const { initialNodes, links } = useMemo(
    () => buildGraphData({
      subjects,
      topics,
      notes,
      bundles,
      exams,
      theme,
      examTypeLabel,
    }),
    [subjects, topics, notes, bundles, exams, theme, examTypeLabel]
  );

  const nodesRef = useRef<GraphNode[]>([]);

  useEffect(() => {
    const existingMap = new Map(nodesRef.current.map((n) => [n.id, n]));
    nodesRef.current = initialNodes.map((n) => {
      const existing = existingMap.get(n.id);
      if (existing) {
        return {
          ...n,
          radius: Math.max(6, Math.min(32, n.baseRadius + Math.sqrt(n.degree) * 3.5)) * nodeSizeMultiplier,
          x: existing.x,
          y: existing.y,
          vx: existing.vx,
          vy: existing.vy,
        };
      }
      return {
        ...n,
        radius: Math.max(6, Math.min(32, n.baseRadius + Math.sqrt(n.degree) * 3.5)) * nodeSizeMultiplier,
      };
    });
  }, [initialNodes, nodeSizeMultiplier]);

  // Filter nodes according to type, search, and orphan toggle
  const filteredNodeIds = useMemo(() => {
    return new Set(
      initialNodes
        .filter((n) => {
          const matchesType = filterType === "all" || n.type === filterType;
          const matchesSearch = !searchQuery || n.label.toLowerCase().includes(searchQuery.toLowerCase());
          const isNotOrphan = !hideOrphans || n.degree > 0;
          return matchesType && matchesSearch && isNotOrphan;
        })
        .map((n) => n.id)
    );
  }, [filterType, searchQuery, hideOrphans, initialNodes]);

  // Recompute the focus neighborhood into a ref so the render loop reads it
  // fresh each frame WITHOUT restarting the effect (which clears the canvas).
  // Focus = hovered OR selected — same behavior as before, just ref-driven.
  const recomputeConnectedIds = useCallback(() => {
    const focus = hoveredNodeRef.current || selectedNodeRef.current;
    if (!focus) {
      connectedIdsRef.current = null;
      return;
    }
    const set = new Set<string>([focus.id]);
    for (const l of links) {
      if (l.source === focus.id) set.add(l.target);
      if (l.target === focus.id) set.add(l.source);
    }
    connectedIdsRef.current = set;
  }, [links]);

  // Keep the neighborhood in sync when the graph data (links) changes.
  useEffect(() => {
    recomputeConnectedIds();
  }, [recomputeConnectedIds]);

  // Reheat the layout when a force/size setting changes so the graph
  // re-settles into its new equilibrium, then goes still again.
  useEffect(() => {
    alphaRef.current = 1;
  }, [repulsionForce, linkDistanceMultiplier, nodeSizeMultiplier, labelMode]);

  // Canvas Force-Directed Simulation Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let animId: number;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const handleResize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      if (!rect || !rect.width) return;
      const dpr = window.devicePixelRatio || 1;
      const cssW = rect.width;
      const cssH = rect.height || 650;
      dprRef.current = dpr;
      canvasSizeRef.current = { w: cssW, h: cssH };
      canvas.width = Math.max(1, Math.round(cssW * dpr));
      canvas.height = Math.max(1, Math.round(cssH * dpr));
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      canvasRectRef.current = null; // invalidate cached rect
    };
    handleResize();
    // ResizeObserver catches orientation changes, fullscreen toggles and layout
    // shifts that a window-resize listener alone misses on mobile.
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(canvas.parentElement);
    } else {
      window.addEventListener("resize", handleResize);
    }

    const stepSimulation = () => {
      const activeNodes = nodesRef.current;
      const width = canvasSizeRef.current.w;
      const height = canvasSizeRef.current.h;
      const center = { x: width / 2, y: height / 2 };

      // Build a Map for O(1) node lookups — activeNodes.find() per link was
      // O(n*m) per frame and caused visible lag during hover/drag.
      const nodeMap = new Map(activeNodes.map((n) => [n.id, n]));

      // Read hover/selection/focus from refs each frame (fresh) instead of
      // closing over React state — so a hover change redraws immediately
      // WITHOUT restarting this effect (and clearing the canvas).
      const hoveredNode = hoveredNodeRef.current;
      const selectedNode = selectedNodeRef.current;
      const connectedNodeIds = connectedIdsRef.current;

      // Physics runs only while "hot" (alpha cooling): heat up, settle, freeze.
      if (isSimulating && alphaRef.current > ALPHA_MIN) {
        const alpha = alphaRef.current;

        // 1. Central Gravity
        activeNodes.forEach((n) => {
          if (!n.pinned) {
            n.vx += (center.x - n.x) * 0.0002 * alpha;
            n.vy += (center.y - n.y) * 0.0002 * alpha;
          }
        });

        // 2. Repulsion Force between nodes
        const repulsionStrength = 750 * repulsionForce;
        for (let i = 0; i < activeNodes.length; i++) {
          const n1 = activeNodes[i];

          for (let j = i + 1; j < activeNodes.length; j++) {
            const n2 = activeNodes[j];
            const dx = n2.x - n1.x;
            const dy = n2.y - n1.y;
            const distSq = dx * dx + dy * dy || 1;
            const dist = Math.sqrt(distSq);

            if (dist < 450) {
              const force = (repulsionStrength / distSq) * 0.6 * alpha;
              const fx = (dx / dist) * force;
              const fy = (dy / dist) * force;

              if (!n1.pinned) { n1.vx -= fx; n1.vy -= fy; }
              if (!n2.pinned) { n2.vx += fx; n2.vy += fy; }
            }

            // Hard collision prevention considering node radii + label box paddings
            const minRadius = n1.radius + n2.radius + (labelMode === "off" ? 18 : 52);
            if (dist < minRadius) {
              const overlap = minRadius - dist;
              const fx = (dx / dist) * overlap * 0.5;
              const fy = (dy / dist) * overlap * 0.5;
              if (!n1.pinned) { n1.x -= fx; n1.y -= fy; }
              if (!n2.pinned) { n2.x += fx; n2.y += fy; }
            }
          }
        }

        // 3. Link Spring Attraction
        const targetDistance = 140 * linkDistanceMultiplier;
        links.forEach((link) => {
          const source = nodeMap.get(link.source);
          const target = nodeMap.get(link.target);
          if (source && target) {
            const dx = target.x - source.x;
            const dy = target.y - source.y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const force = (dist - targetDistance) * 0.002 * alpha;
            const fx = (dx / dist) * force;
            const fy = (dy / dist) * force;

            if (!source.pinned) { source.vx += fx; source.vy += fy; }
            if (!target.pinned) { target.vx -= fx; target.vy -= fy; }
          }
        });

        // 4. Update Position & Friction Damping
        activeNodes.forEach((n) => {
          if (!n.pinned) {
            n.vx *= 0.86;
            n.vy *= 0.86;
            n.x += n.vx;
            n.y += n.vy;
          }
        });

        // 5. Cool down — once energy decays below ALPHA_MIN the graph goes still.
        alphaRef.current = alpha * (1 - ALPHA_DECAY);
      }

      // ─── RENDER ──────────────────────────────────────────
      // Refresh the cached viewport rect once per frame. Doing it here (rather
      // than on window scroll) is what keeps hover accurate: this page scrolls
      // an inner container, not the window, so a window scroll listener never
      // fires and a stale rect makes every hit test miss.
      canvasRectRef.current = canvas.getBoundingClientRect();

      // Base transform scales by devicePixelRatio so the graph is crisp on
      // high-DPI mobile screens; all drawing below stays in CSS pixels.
      ctx.setTransform(dprRef.current, 0, 0, dprRef.current, 0, 0);
      ctx.clearRect(0, 0, width, height);

      ctx.save();
      ctx.translate(panRef.current.x, panRef.current.y);
      ctx.scale(zoomRef.current, zoomRef.current);

      // Theme-aware colors
      const themeColors = getThemeGraphColors(theme);

      // Canvas background dot grid (theme-aware)
      ctx.fillStyle = themeColors.gridDot;
      const gridSpacing = 40;
      const startX = Math.floor((-panRef.current.x / zoomRef.current) / gridSpacing) * gridSpacing - gridSpacing;
      const endX = Math.ceil((width - panRef.current.x) / zoomRef.current / gridSpacing) * gridSpacing + gridSpacing;
      const startY = Math.floor((-panRef.current.y / zoomRef.current) / gridSpacing) * gridSpacing - gridSpacing;
      const endY = Math.ceil((height - panRef.current.y) / zoomRef.current / gridSpacing) * gridSpacing + gridSpacing;

      for (let gx = startX; gx < endX; gx += gridSpacing) {
        for (let gy = startY; gy < endY; gy += gridSpacing) {
          ctx.beginPath();
          ctx.arc(gx, gy, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw Links (Edges)
      links.forEach((link) => {
        const source = nodeMap.get(link.source);
        const target = nodeMap.get(link.target);
        if (source && target) {
          const sourceVisible = filteredNodeIds.has(source.id);
          const targetVisible = filteredNodeIds.has(target.id);
          if (!sourceVisible || !targetVisible) return;

          const isConnectedToFocus =
            connectedNodeIds !== null &&
            connectedNodeIds.has(source.id) &&
            connectedNodeIds.has(target.id);

          const isTagLink = source.type === "tag" || target.type === "tag";

          ctx.beginPath();
          ctx.moveTo(source.x, source.y);
          ctx.lineTo(target.x, target.y);

          if (connectedNodeIds !== null) {
            if (isConnectedToFocus) {
              ctx.lineWidth = 2.6;
              ctx.strokeStyle = isTagLink ? themeColors.tagLinkHighlight : themeColors.linkHighlight;
            } else {
              ctx.lineWidth = 1.0;
              ctx.strokeStyle = themeColors.dimmedLink;
            }
          } else {
            ctx.lineWidth = 2.0;
            ctx.strokeStyle = isTagLink ? themeColors.tagLinkDefault : themeColors.linkDefault;
          }
          ctx.stroke();
        }
      });

      // Draw Nodes
      activeNodes.forEach((n) => {
        const isVisible = filteredNodeIds.has(n.id);
        if (!isVisible) return;

        const isHovered = hoveredNode?.id === n.id;
        const isSelected = selectedNode?.id === n.id;
        const isFocusedNeighbor = connectedNodeIds !== null && connectedNodeIds.has(n.id);
        const isDimmed = connectedNodeIds !== null && !isFocusedNeighbor;

        const currentRadius = n.radius * (isHovered || isSelected ? 1.3 : 1.0);

        ctx.save();
        if (isDimmed) {
          ctx.globalAlpha = DIMMED_ALPHA;
        } else {
          ctx.globalAlpha = 1.0;
        }

        // Outer Glow Aura (Obsidian effect)
        if (isHovered || isSelected || (connectedNodeIds !== null && isFocusedNeighbor)) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, currentRadius + 6, 0, Math.PI * 2);
          ctx.fillStyle = n.color;
          ctx.shadowColor = n.color;
          ctx.shadowBlur = 18;
          ctx.globalAlpha = 0.25;
          ctx.fill();
          ctx.globalAlpha = isDimmed ? DIMMED_ALPHA : 1.0;
        }

        // Main Circle
        ctx.beginPath();
        ctx.arc(n.x, n.y, currentRadius, 0, Math.PI * 2);
        ctx.fillStyle = n.color;
        ctx.shadowColor = n.color;
        ctx.shadowBlur = isHovered || isSelected ? 16 : 4;
        ctx.fill();
        ctx.shadowBlur = 0;

        // Border Ring
        ctx.lineWidth = isSelected ? 3.5 : isHovered ? 2.5 : 1.5;
        ctx.strokeStyle = isSelected || isHovered ? "#ffffff" : "rgba(255, 255, 255, 0.7)";
        ctx.stroke();

        // Node Label
        const shouldShowLabel =
          labelMode === "always" ||
          (labelMode === "hover" && (isHovered || isSelected || isFocusedNeighbor)) ||
          isHovered ||
          isSelected;

        if (shouldShowLabel) {
          ctx.font = `${isHovered || isSelected ? "bold " : "600 "}11px Inter, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";

          // Max length 22 chars on canvas to avoid huge label overlaps across adjacent nodes
          const maxLen = 22;
          const displayLabel = n.label.length > maxLen ? n.label.slice(0, maxLen - 1) + "…" : n.label;

          // Label background pill for crisp Obsidian readability over links & nodes
          const textWidth = ctx.measureText(displayLabel).width;
          const labelY = n.y + currentRadius + 8;

          // Theme translucent pill with subtle border
          ctx.fillStyle = themeColors.labelBg;
          ctx.strokeStyle = themeColors.labelBorder;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(n.x - textWidth / 2 - 6, labelY - 9, textWidth + 12, 18, 5);
          ctx.fill();
          ctx.stroke();

          // High contrast theme text
          ctx.fillStyle = themeColors.labelText;
          ctx.fillText(displayLabel, n.x, labelY);
        }

        ctx.restore();
      });

      ctx.restore();

      animId = requestAnimationFrame(stepSimulation);
    };

    stepSimulation();

    return () => {
      cancelAnimationFrame(animId);
      if (resizeObserver) resizeObserver.disconnect();
      else window.removeEventListener("resize", handleResize);
    };
  }, [links, filteredNodeIds, isSimulating, repulsionForce, linkDistanceMultiplier, labelMode, theme]);

  // Cursor-centered Wheel Zoom via non-passive event listener
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const zoomFactor = e.deltaY < 0 ? 1.15 : 0.87;

      const prevZoom = zoomRef.current;
      const newZoom = Math.max(0.2, Math.min(4.0, prevZoom * zoomFactor));
      const prevPan = panRef.current;
      const worldX = (mouseX - prevPan.x) / prevZoom;
      const worldY = (mouseY - prevPan.y) / prevZoom;
      panRef.current = { x: mouseX - worldX * newZoom, y: mouseY - worldY * newZoom };
      zoomRef.current = newZoom;
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      canvas.removeEventListener("wheel", onWheel);
    };
  }, []);

  // Shared hit-test: screen (client) coords → the node under the point,
  // converted into world space. Used by both hover and pointer-down, because
  // on touch there is no hover to rely on.
  const hitTestAt = (clientX: number, clientY: number): GraphNode | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    let rect = canvasRectRef.current;
    if (!rect) {
      rect = canvas.getBoundingClientRect();
      canvasRectRef.current = rect;
    }
    const x = (clientX - rect.left - panRef.current.x) / zoomRef.current;
    const y = (clientY - rect.top - panRef.current.y) / zoomRef.current;
    const hit = nodesRef.current.find((n) => {
      const dx = n.x - x;
      const dy = n.y - y;
      return Math.sqrt(dx * dx + dy * dy) <= n.radius + 6;
    });
    return hit && filteredNodeIds.has(hit.id) ? hit : null;
  };

  const activePinchDist = () => {
    const pts = [...pointersRef.current.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  };

  // Unified Pointer events: one code path for mouse, touch and pen.
  // - 1 pointer: drag a node, or pan the canvas (touch now works like mouse).
  // - 2 pointers: pinch to zoom about the fingers' midpoint.
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      // Second finger → begin a pinch; cancel any node drag / pan.
      draggedNodeRef.current = null;
      pressedNodeRef.current = null;
      setIsDraggingPan(false);
      pinchRef.current = { dist: activePinchDist(), zoom: zoomRef.current };
      return;
    }

    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
    const hit = hitTestAt(e.clientX, e.clientY);
    hadHoveredNodeRef.current = !!hit;
    hoveredNodeRef.current = hit;
    if (hit) selectedNodeRef.current = hit;
    recomputeConnectedIds();
    setHoveredNode(hit);
    if (hit) {
      setSelectedNode(hit);
      pressedNodeRef.current = hit;
      draggedNodeRef.current = hit;
      alphaRef.current = 0.3; // reheat so the layout re-settles around the drag
    } else {
      pressedNodeRef.current = null;
      setIsDraggingPan(true);
      dragStartRef.current = { x: e.clientX - panRef.current.x, y: e.clientY - panRef.current.y };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Hover (mouse only, no buttons pressed, no active pointer on the canvas).
    if (!pointersRef.current.has(e.pointerId)) {
      if (e.pointerType === "mouse" && e.buttons === 0) {
        const hit = hitTestAt(e.clientX, e.clientY);
        // Only recompute when the hovered node actually changes (avoids
        // re-deriving the neighborhood on every mousemove).
        if (hoveredNodeRef.current !== hit) {
          hoveredNodeRef.current = hit;
          recomputeConnectedIds();
          setHoveredNode(hit);
        }
      }
      return;
    }

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Pinch zoom about the midpoint of the two fingers.
    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const pts = [...pointersRef.current.values()];
      const newDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const rect = canvas.getBoundingClientRect();
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
      const newZoom = Math.max(
        0.2,
        Math.min(4.0, pinchRef.current.zoom * (newDist / (pinchRef.current.dist || 1)))
      );
      const prevZoom = zoomRef.current;
      const prevPan = panRef.current;
      const worldX = (midX - prevPan.x) / prevZoom;
      const worldY = (midY - prevPan.y) / prevZoom;
      panRef.current = { x: midX - worldX * newZoom, y: midY - worldY * newZoom };
      zoomRef.current = newZoom;
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const mouseX = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
    const mouseY = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;

    if (draggedNodeRef.current) {
      draggedNodeRef.current.x = mouseX;
      draggedNodeRef.current.y = mouseY;
      draggedNodeRef.current.vx = 0;
      draggedNodeRef.current.vy = 0;
      draggedNodeRef.current.pinned = true;
      return;
    }

    if (isDraggingPan) {
      panRef.current = {
        x: e.clientX - dragStartRef.current.x,
        y: e.clientY - dragStartRef.current.y,
      };
    }
  };

  const endPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;

    // Only run tap logic when the last finger / button lifts.
    if (pointersRef.current.size > 0) return;

    if (draggedNodeRef.current) {
      draggedNodeRef.current.pinned = false; // unpin after drag release
    }
    draggedNodeRef.current = null;
    setIsDraggingPan(false);

    const moved = mouseDownPosRef.current
      ? Math.hypot(e.clientX - mouseDownPosRef.current.x, e.clientY - mouseDownPosRef.current.y)
      : Infinity;
    const isTap = moved <= 8;

    if (isTap) {
      // Double-tap a node to open it (touch/pen equivalent of double-click).
      if (e.pointerType !== "mouse" && hadHoveredNodeRef.current && pressedNodeRef.current) {
        const now = Date.now();
        const last = lastTapRef.current;
        if (last && last.id === pressedNodeRef.current.id && now - last.time < 300) {
          if (pressedNodeRef.current.href) router.push(pressedNodeRef.current.href);
          lastTapRef.current = null;
        } else {
          lastTapRef.current = { id: pressedNodeRef.current.id, time: now };
        }
      } else if (!hadHoveredNodeRef.current) {
        // Tap empty background without panning → unfocus.
        hoveredNodeRef.current = null;
        selectedNodeRef.current = null;
        connectedIdsRef.current = null;
        setSelectedNode(null);
        setHoveredNode(null);
      }
    }

    pressedNodeRef.current = null;
    mouseDownPosRef.current = null;
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "mouse") {
      draggedNodeRef.current = null;
      setIsDraggingPan(false);
    }
  };

  const handleDoubleClick = () => {
    if (hoveredNode && hoveredNode.href) {
      router.push(hoveredNode.href);
    }
  };

  return (
    <div
      ref={containerRef}
      className={`relative space-y-4 overflow-hidden rounded-2xl border border-[#1e293b] bg-[#111827] p-2 sm:p-4 shadow-lg transition-all ${
        isFullscreen ? "fixed inset-0 z-50 rounded-none border-none p-4 backdrop-blur-xl" : ""
      }`}
    >
      {/* Canvas Viewport */}
      <div className="relative h-[440px] w-full overflow-hidden rounded-2xl border border-[#1e293b] bg-[#0b0f17] shadow-inner sm:h-[650px]">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          onPointerLeave={handlePointerLeave}
          onDoubleClick={handleDoubleClick}
          className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
        />


        {/* Floating Quick Action Bar (Top Right) */}
        <div className="absolute end-4 top-4 z-20 flex items-center gap-1.5 rounded-xl border border-[#1e293b] bg-[#111827]/90 p-1.5 shadow-xl backdrop-blur-xl">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => { zoomRef.current = Math.min(3.5, zoomRef.current * 1.25); }}
            title={t("graph.zoomIn")}
            className="h-8 w-8 p-0"
          >
            <ZoomIn size={14} />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => { zoomRef.current = Math.max(0.3, zoomRef.current / 1.25); }}
            title={t("graph.zoomOut")}
            className="h-8 w-8 p-0"
          >
            <ZoomOut size={14} />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => { zoomRef.current = 1; panRef.current = { x: 0, y: 0 }; }}
            title={t("graph.resetView")}
            className="h-8 w-8 p-0"
          >
            <RefreshCw size={14} />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsFullscreen(!isFullscreen)}
            title={isFullscreen ? t("graph.exitFullscreen") : t("graph.fullscreenGraph")}
            className="h-8 w-8 p-0"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </Button>
        </div>

        {/* Empty State Overlay */}
        {initialNodes.length === 0 && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center bg-bg/90 backdrop-blur-md animate-in fade-in duration-300">
            <div className="relative mb-5 flex h-20 w-20 items-center justify-center rounded-3xl border border-primary/30 bg-primary-container/15 text-primary shadow-xl">
              <Network size={38} className="animate-pulse" />
              <Sparkles size={18} className="absolute -top-1.5 -end-1.5 text-accent" />
            </div>

            <h3 className="text-xl font-bold tracking-tight text-fg max-w-md">
              {t("graph.emptyTitle")}
            </h3>
            <p className="mt-2 text-sm text-muted-fg max-w-md leading-relaxed">
              {t("graph.emptyDesc")}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button
                variant="primary"
                onClick={handleLoadStarter}
                disabled={seeding}
                className="gap-2 shadow-lg"
              >
                <Sparkles size={14} />
                {seeding ? t("graph.loadingStarter") : t("graph.loadStarter")}
              </Button>
              <Link
                href="/notes"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-semibold text-fg transition-colors hover:border-primary/40 hover:bg-surface-hover"
              >
                <FileText size={14} />
                {t("graph.createNote")}
              </Link>
            </div>
          </div>
        )}

        {/* Bottom Left Legend & Stats Overlay */}
        {initialNodes.length > 0 && (
          <div className="absolute bottom-4 start-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#1e293b] bg-[#111827]/90 px-3 py-2 backdrop-blur text-[10px] font-mono uppercase tracking-widest text-muted-fg shadow-lg">
            <span className="font-bold text-fg me-1">{filteredNodeIds.size} {t("graph.filterNodes")}</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-primary" /> {t("graph.typeSubject")}</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-secondary" /> {t("graph.typeTopic")}</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-info" /> {t("graph.typeNote")}</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-success" /> {t("graph.typeTag")}</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-tertiary" /> {t("graph.typeDeck")}</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-premium" /> {t("graph.typeExam")}</span>
          </div>
        )}

        {/* Node Hover / Inspector Sidebar Popup (Obsidian style) */}
        {(hoveredNode || selectedNode) && (
          <div
            ref={inspectorCardRef}
            className="absolute bottom-4 end-4 z-20 w-80 rounded-2xl border border-[#1e293b] bg-[#111827] p-4 shadow-2xl backdrop-blur-xl transition-all animate-in fade-in slide-in-from-bottom-2 text-white"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-[#818cf8]">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: (hoveredNode || selectedNode)?.color }} />
                {(hoveredNode || selectedNode)?.type}
              </div>
              <button
                onClick={() => { hoveredNodeRef.current = null; selectedNodeRef.current = null; connectedIdsRef.current = null; setHoveredNode(null); setSelectedNode(null); }}
                className="text-muted-fg hover:text-white"
              >
                <X size={14} />
              </button>
            </div>

            <h3 className="mt-1 text-base font-bold text-white truncate">{(hoveredNode || selectedNode)?.label}</h3>
            <p className="mt-1 text-xs text-muted-fg leading-relaxed">{(hoveredNode || selectedNode)?.meta}</p>

            <div className="mt-3 flex items-center justify-between border-t border-[#1e293b] pt-2.5 text-[11px] text-muted-fg font-mono">
              <span>{t("graph.connectionsCount").replace("{n}", String((hoveredNode || selectedNode)?.degree ?? 0))}</span>
              <span className="text-[10px] text-[#818cf8] font-sans">{t("graph.doubleClickOpen")}</span>
            </div>

            {(hoveredNode || selectedNode)?.href && (
              <Button
                variant="primary"
                size="sm"
                className="mt-3 w-full gap-2 shadow-md"
                onClick={() => router.push((hoveredNode || selectedNode)!.href!)}
              >
                <ExternalLink size={13} />
                <span>{t("graph.openResource")}</span>
              </Button>
            )}
          </div>
        )}
      </div>

      <KnowledgeGraphControls
        controlsOpen={controlsOpen}
        isSimulating={isSimulating}
        filterType={filterType}
        searchQuery={searchQuery}
        hideOrphans={hideOrphans}
        labelMode={labelMode}
        nodeSizeMultiplier={nodeSizeMultiplier}
        repulsionForce={repulsionForce}
        linkDistanceMultiplier={linkDistanceMultiplier}
        onToggleControls={() => setControlsOpen(!controlsOpen)}
        onToggleSimulation={() => {
          if (!isSimulating) alphaRef.current = 1;
          setIsSimulating(!isSimulating);
        }}
        onFilterTypeChange={setFilterType}
        onSearchQueryChange={setSearchQuery}
        onHideOrphansChange={setHideOrphans}
        onLabelModeChange={setLabelMode}
        onNodeSizeChange={setNodeSizeMultiplier}
        onRepulsionChange={setRepulsionForce}
        onLinkDistanceChange={setLinkDistanceMultiplier}
      />

    </div>
  );
}
