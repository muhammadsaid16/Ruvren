import { adaptColor } from "@/lib/adapt-color";
import type { BundleRec, ExamRec, NoteRec, SubjectRec, TopicRec } from "@/lib/db";

export type GraphNodeType = "subject" | "topic" | "note" | "bundle" | "exam" | "tag";

export interface GraphNode {
  id: string;
  label: string;
  type: GraphNodeType;
  color: string;
  baseRadius: number;
  radius: number;
  degree: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  href?: string;
  meta?: string;
  pinned?: boolean;
}

export interface GraphLink {
  source: string;
  target: string;
}

export interface GraphThemeColors {
  subject: string;
  topic: string;
  note: string;
  bundle: string;
  exam: string;
  tag: string;
  gridDot: string;
  linkDefault: string;
  linkHighlight: string;
  dimmedLink: string;
  tagLinkDefault: string;
  tagLinkHighlight: string;
  labelBg: string;
  labelBorder: string;
  labelText: string;
}

export function getThemeGraphColors(themeName: string): GraphThemeColors {
  let primary = "#6366f1";
  let secondary = "#a855f7";
  let info = "#3b82f6";
  let tertiary = "#8b5cf6";
  let warning = "#f59e0b";
  let success = "#10b981";

  if (typeof window !== "undefined") {
    const cs = getComputedStyle(document.documentElement);
    primary = cs.getPropertyValue("--color-primary").trim() || primary;
    secondary = cs.getPropertyValue("--color-secondary").trim() || secondary;
    info = cs.getPropertyValue("--color-info").trim() || info;
    tertiary = cs.getPropertyValue("--color-tertiary-container").trim() || cs.getPropertyValue("--color-flow").trim() || tertiary;
    warning = cs.getPropertyValue("--color-warning").trim() || warning;
    success = cs.getPropertyValue("--color-success").trim() || success;
  }

  const isLight = themeName === "light";

  return {
    subject: primary,
    topic: secondary,
    note: info,
    bundle: tertiary,
    exam: warning,
    tag: success,
    gridDot: isLight ? "rgba(0, 0, 0, 0.08)" : "rgba(255, 255, 255, 0.05)",
    linkDefault: isLight ? "rgba(100, 116, 139, 0.50)" : "rgba(160, 185, 215, 0.50)",
    linkHighlight: primary,
    dimmedLink: isLight ? "rgba(100, 116, 139, 0.12)" : "rgba(148, 163, 184, 0.14)",
    tagLinkDefault: isLight ? "rgba(16, 185, 129, 0.55)" : "rgba(110, 231, 183, 0.65)",
    tagLinkHighlight: success,
    labelBg: isLight ? "rgba(255, 255, 255, 0.95)" : "rgba(15, 23, 42, 0.92)",
    labelBorder: isLight ? "rgba(0, 0, 0, 0.2)" : "rgba(255, 255, 255, 0.3)",
    labelText: isLight ? "#0f172a" : "#ffffff",
  };
}

export function deterministicOffset(seedStr: string, index = 0): { x: number; y: number } {
  let h1 = 0xdeadbeef ^ index;
  let h2 = 0x41c64e6d ^ (index * 13);
  for (let i = 0; i < seedStr.length; i++) {
    const ch = seedStr.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = ((h1 ^ (h1 >>> 16)) >>> 0) / 4294967296;
  h2 = ((h2 ^ (h2 >>> 16)) >>> 0) / 4294967296;
  return { x: h1 - 0.5, y: h2 - 0.5 };
}

export interface GraphDataInput {
  subjects: SubjectRec[];
  topics: TopicRec[];
  notes: (NoteRec & { tags?: unknown[] })[];
  bundles: BundleRec[];
  exams: ExamRec[];
  theme: string;
  examTypeLabel: string;
}

export interface GraphData {
  initialNodes: GraphNode[];
  links: GraphLink[];
}

export function buildGraphData({
  subjects,
  topics,
  notes,
  bundles,
  exams,
  theme,
  examTypeLabel,
}: GraphDataInput): GraphData {
  const themeColors = getThemeGraphColors(theme);
  const rawNodes: GraphNode[] = [];
  const rawLinks: GraphLink[] = [];
  const linkSet = new Set<string>();
  const nodeDegreeMap = new Map<string, number>();

  const addLink = (source: string, target: string) => {
    if (!source || !target || source === target) return;
    const key = [source, target].sort().join("---");
    if (linkSet.has(key)) return;
    linkSet.add(key);
    rawLinks.push({ source, target });
    nodeDegreeMap.set(source, (nodeDegreeMap.get(source) ?? 0) + 1);
    nodeDegreeMap.set(target, (nodeDegreeMap.get(target) ?? 0) + 1);
  };

  const width = 1000;
  const height = 700;

  subjects.forEach((subject, index) => {
    const angle = (index / Math.max(1, subjects.length)) * Math.PI * 2;
    rawNodes.push({
      id: `subject-${subject.id}`,
      label: subject.name,
      type: "subject",
      color: adaptColor(subject.color, theme) || themeColors.subject,
      baseRadius: 22,
      radius: 22,
      degree: 0,
      x: width / 2 + Math.cos(angle) * 220,
      y: height / 2 + Math.sin(angle) * 220,
      vx: 0,
      vy: 0,
      href: "/subjects",
      meta: `Subject · ${subject.description || "No description"}`,
    });
  });

  topics.forEach((topic) => {
    const parentSubject = rawNodes.find((node) => node.id === `subject-${topic.subjectId}`);
    const px = parentSubject ? parentSubject.x : width / 2;
    const py = parentSubject ? parentSubject.y : height / 2;
    const offset = deterministicOffset(topic.id);

    rawNodes.push({
      id: `topic-${topic.id}`,
      label: topic.name,
      type: "topic",
      color: parentSubject ? (parentSubject.color || themeColors.subject) : themeColors.topic,
      baseRadius: 16,
      radius: 16,
      degree: 0,
      x: px + offset.x * 90,
      y: py + offset.y * 90,
      vx: 0,
      vy: 0,
      href: "/subjects",
      meta: `Topic in ${parentSubject ? parentSubject.label : "Subject"}`,
    });

    if (parentSubject) addLink(`subject-${topic.subjectId}`, `topic-${topic.id}`);
  });

  const tagToNodeMap = new Map<string, { tagName: string; nodeIds: string[] }>();

  notes.forEach((note, noteIndex) => {
    const parentTopic = note.topicId ? rawNodes.find((node) => node.id === `topic-${note.topicId}`) : null;
    const noteOffset = deterministicOffset(note.id, noteIndex);
    const px = parentTopic ? parentTopic.x : width / 2 + noteOffset.x * 280;
    const py = parentTopic ? parentTopic.y : height / 2 + noteOffset.y * 280;
    const tagNames: string[] = [];

    if (Array.isArray(note.tags)) {
      for (const tag of note.tags) {
        if (typeof tag === "string" && tag.trim()) {
          tagNames.push(tag.trim());
        } else if (tag && typeof tag === "object") {
          const value = tag as { tag?: { name?: string }; name?: string };
          const name = value.tag?.name || value.name;
          if (typeof name === "string" && name.trim()) tagNames.push(name.trim());
        }
      }
    }

    const inlineMatches = `${note.title || ""} ${note.content || ""}`.match(/(?:^|\s)#([a-zA-Z0-9_\u0600-\u06FF-]+)/g);
    if (inlineMatches) {
      for (const match of inlineMatches) {
        const clean = match.trim().replace(/^#/, "");
        if (clean && !tagNames.some((tag) => tag.toLowerCase() === clean.toLowerCase())) tagNames.push(clean);
      }
    }

    const nodeId = `note-${note.id}`;
    const noteOffsetFromNode = deterministicOffset(nodeId);
    const tagDisplay = tagNames.length ? ` · #${tagNames.join(" #")}` : "";
    rawNodes.push({
      id: nodeId,
      label: note.title || "Untitled Note",
      type: "note",
      color: themeColors.note,
      baseRadius: 12,
      radius: 12,
      degree: 0,
      x: px + noteOffsetFromNode.x * 70,
      y: py + noteOffsetFromNode.y * 70,
      vx: 0,
      vy: 0,
      href: `/notes/${note.id}`,
      meta: `Note · ${note.isPinned ? "Pinned" : "Standard"}${tagDisplay}`,
    });

    if (parentTopic) addLink(parentTopic.id, nodeId);

    const wikilinks = Array.from(`${note.title || ""} ${note.content || ""}`.matchAll(/\[\[(.*?)\]\]/g)).map((match) => match[1].trim());
    wikilinks.forEach((targetTitle) => {
      const targetNote = notes.find(
        (other) => other.id !== note.id && other.title?.toLowerCase() === targetTitle.toLowerCase()
      );
      if (targetNote) addLink(nodeId, `note-${targetNote.id}`);

      const targetBundle = bundles.find((bundle) => bundle.name?.toLowerCase() === targetTitle.toLowerCase());
      if (targetBundle) addLink(nodeId, `bundle-${targetBundle.id}`);
    });

    tagNames.forEach((tag) => {
      const key = tag.toLowerCase();
      if (!tagToNodeMap.has(key)) tagToNodeMap.set(key, { tagName: tag, nodeIds: [] });
      tagToNodeMap.get(key)!.nodeIds.push(nodeId);
    });
  });

  bundles.forEach((bundle) => {
    const parentTopic = bundle.topicId ? rawNodes.find((node) => node.id === `topic-${bundle.topicId}`) : null;
    const parentSubject = bundle.subjectId ? rawNodes.find((node) => node.id === `subject-${bundle.subjectId}`) : null;
    const parent = parentTopic || parentSubject;
    const nodeId = `bundle-${bundle.id}`;
    const offset = deterministicOffset(nodeId);
    const px = parent ? parent.x : width / 2 + offset.x * 280;
    const py = parent ? parent.y : height / 2 + offset.y * 280;

    rawNodes.push({
      id: nodeId,
      label: bundle.name,
      type: "bundle",
      color: bundle.color ? adaptColor(bundle.color, theme) : themeColors.bundle,
      baseRadius: 14,
      radius: 14,
      degree: 0,
      x: px + offset.x * 80,
      y: py + offset.y * 80,
      vx: 0,
      vy: 0,
      href: `/bundles/${bundle.id}/cards`,
      meta: `Flashcard Deck · ${bundle.description || "Deck"}`,
    });

    if (parent) addLink(parent.id, nodeId);
  });

  const examTitleCountMap = new Map<string, number>();
  exams.forEach((exam) => {
    const nodeId = `exam-${exam.id}`;
    const offset = deterministicOffset(nodeId);
    const linkedSubjectNames = subjects.filter((subject) => exam.subjectIds?.includes(subject.id)).map((subject) => subject.name);
    let baseTitle = exam.title?.trim();
    const isGeneric = !baseTitle || baseTitle.toLowerCase() === "practice exam" || baseTitle === "اختبار تجريبي";

    if (isGeneric) {
      baseTitle = linkedSubjectNames.length > 0
        ? `${linkedSubjectNames[0]} Exam`
        : examTypeLabel
          ? `${examTypeLabel} Exam`
          : "Practice Exam";
    }

    const count = (examTitleCountMap.get(baseTitle) || 0) + 1;
    examTitleCountMap.set(baseTitle, count);
    const finalLabel = count > 1 ? `${baseTitle} #${count}` : baseTitle;

    rawNodes.push({
      id: nodeId,
      label: finalLabel,
      type: "exam",
      color: themeColors.exam,
      baseRadius: 14,
      radius: 14,
      degree: 0,
      x: width / 2 + offset.x * 420,
      y: height / 2 + offset.y * 420,
      vx: 0,
      vy: 0,
      href: "/exam",
      meta: `Exam · ${exam.status} (${exam.questionCount} Qs)`,
    });

    exam.subjectIds?.forEach((subjectId) => addLink(`subject-${subjectId}`, nodeId));
  });

  tagToNodeMap.forEach(({ tagName, nodeIds }, key) => {
    const tagNodeId = `tag-${key}`;
    const connectedNodes = rawNodes.filter((node) => nodeIds.includes(node.id));
    const avgX = connectedNodes.length > 0
      ? connectedNodes.reduce((sum, node) => sum + node.x, 0) / connectedNodes.length
      : width / 2;
    const avgY = connectedNodes.length > 0
      ? connectedNodes.reduce((sum, node) => sum + node.y, 0) / connectedNodes.length
      : height / 2;
    const offset = deterministicOffset(tagNodeId);

    rawNodes.push({
      id: tagNodeId,
      label: `#${tagName}`,
      type: "tag",
      color: themeColors.tag,
      baseRadius: 11,
      radius: 11,
      degree: 0,
      x: avgX + offset.x * 60,
      y: avgY + offset.y * 60,
      vx: 0,
      vy: 0,
      href: "/notes",
      meta: `Tag · ${nodeIds.length} item${nodeIds.length === 1 ? "" : "s"} tagged #${tagName}`,
    });

    nodeIds.forEach((nodeId) => addLink(tagNodeId, nodeId));
    for (let i = 0; i < nodeIds.length; i++) {
      for (let j = i + 1; j < nodeIds.length; j++) addLink(nodeIds[i], nodeIds[j]);
    }
  });

  rawNodes.forEach((node) => {
    node.degree = nodeDegreeMap.get(node.id) ?? 0;
    node.radius = Math.max(6, Math.min(32, node.baseRadius + Math.sqrt(node.degree) * 3.5));
  });

  return { initialNodes: rawNodes, links: rawLinks };
}
