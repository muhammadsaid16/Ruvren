import { beforeEach, describe, expect, it } from "vitest";
import {
  createGoal,
  updateGoal,
  getGoals,
  createSubject,
  createTopic,
  deleteTopic,
  deleteSubject,
  exportAllData,
  importAllData,
} from "@/app/actions";
import { db } from "@/lib/db";

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("Goal & Todo topic linking", () => {
  it("creates and updates a goal/todo with a linked topic", async () => {
    const subject = await createSubject({ name: "Math", color: "#6366f1", icon: "book" });
    const topic = await createTopic({ subjectId: subject.id, name: "Calculus" });

    // Create a regular goal (todo) linked to topic
    const todo = await createGoal({
      title: "Solve exercise 4",
      horizon: "regular",
      subjectId: subject.id,
      topicId: topic.id,
    });

    expect(todo.subjectId).toBe(subject.id);
    expect(todo.topicId).toBe(topic.id);

    const stored = await db.goals.get(todo.id);
    expect(stored?.topicId).toBe(topic.id);
    expect(stored?.subjectId).toBe(subject.id);

    // Create another topic under the same subject
    const topic2 = await createTopic({ subjectId: subject.id, name: "Algebra" });

    // Update goal / todo (Save Changes)
    await updateGoal(todo.id, {
      title: "Solve exercise 4 & 5",
      topicId: topic2.id,
    });

    const updated = await db.goals.get(todo.id);
    expect(updated?.title).toBe("Solve exercise 4 & 5");
    expect(updated?.topicId).toBe(topic2.id);
  });

  it("auto-populates subjectId when topicId is supplied", async () => {
    const subject = await createSubject({ name: "Biology", color: "#10b981", icon: "book" });
    const topic = await createTopic({ subjectId: subject.id, name: "Genetics" });

    const goal = await createGoal({
      title: "Master DNA replication",
      horizon: "long",
      topicId: topic.id,
    });

    expect(goal.subjectId).toBe(subject.id);
    expect(goal.topicId).toBe(topic.id);
  });

  it("detaches topicId from goals when a topic is deleted", async () => {
    const subject = await createSubject({ name: "History", color: "#6366f1", icon: "book" });
    const topic = await createTopic({ subjectId: subject.id, name: "Rome" });

    const goal = await createGoal({
      title: "Read chapter on Republic",
      horizon: "regular",
      subjectId: subject.id,
      topicId: topic.id,
    });

    await deleteTopic(topic.id);

    const afterDelete = await db.goals.get(goal.id);
    expect(afterDelete).toBeDefined();
    expect(afterDelete?.topicId).toBeNull();
    expect(afterDelete?.subjectId).toBe(subject.id); // subject stays intact
  });

  it("detaches subjectId and topicId from goals when a subject is deleted", async () => {
    const subject = await createSubject({ name: "Physics", color: "#6366f1", icon: "book" });
    const topic = await createTopic({ subjectId: subject.id, name: "Optics" });

    const goal = await createGoal({
      title: "Lab report",
      horizon: "regular",
      subjectId: subject.id,
      topicId: topic.id,
    });

    await deleteSubject(subject.id);

    const afterDelete = await db.goals.get(goal.id);
    expect(afterDelete).toBeDefined();
    expect(afterDelete?.subjectId).toBeNull();
    expect(afterDelete?.topicId).toBeNull();
  });

  it("preserves goal topic links through backup export and restore", async () => {
    const subject = await createSubject({ name: "Chemistry", color: "#6366f1", icon: "book" });
    const topic = await createTopic({ subjectId: subject.id, name: "Organic" });

    await createGoal({
      title: "Synthesize aspirin",
      horizon: "regular",
      subjectId: subject.id,
      topicId: topic.id,
    });

    const exportedJson = await exportAllData();
    expect(exportedJson).toContain('"topicName": "Organic"');

    // Wipe DB and import
    await db.delete();
    await db.open();

    await importAllData(exportedJson);

    const restoredGoals = await getGoals();
    expect(restoredGoals).toHaveLength(1);
    const restoredTopic = (await db.topics.toArray()).find((t) => t.name === "Organic");
    expect(restoredGoals[0].topicId).toBe(restoredTopic?.id);
  });

  it("links a goal to multiple subjects and supports partial subject deletion", async () => {
    const s1 = await createSubject({ name: "Math", color: "#6366f1", icon: "book" });
    const s2 = await createSubject({ name: "Physics", color: "#10b981", icon: "book" });

    const goal = await createGoal({
      title: "Pass STEM finals",
      horizon: "long",
      subjectIds: [s1.id, s2.id],
    });

    expect(goal.subjectIds).toEqual([s1.id, s2.id]);
    expect(goal.subjectId).toBe(s1.id);

    const stored = await db.goals.get(goal.id);
    expect(stored?.subjectIds).toEqual([s1.id, s2.id]);

    // Update subjects (add a third subject)
    const s3 = await createSubject({ name: "Computer Science", color: "#3B82F6", icon: "book" });
    await updateGoal(goal.id, {
      subjectIds: [s1.id, s2.id, s3.id],
    });

    const updated = await db.goals.get(goal.id);
    expect(updated?.subjectIds).toEqual([s1.id, s2.id, s3.id]);

    // Delete s1: s2 and s3 should remain linked
    await deleteSubject(s1.id);
    const afterDeleteS1 = await db.goals.get(goal.id);
    expect(afterDeleteS1?.subjectIds).toEqual([s2.id, s3.id]);
    expect(afterDeleteS1?.subjectId).toBe(s2.id);
  });

  it("reorders milestones smoothly", async () => {
    const goal = await createGoal({
      title: "Write paper",
      horizon: "regular",
    });

    const { createMilestone, reorderMilestones } = await import("@/app/actions");
    const m1 = await createMilestone(goal.id, "Step 1: Outline");
    const m2 = await createMilestone(goal.id, "Step 2: Draft");
    const m3 = await createMilestone(goal.id, "Step 3: Review");

    expect(m1.order).toBe(0);
    expect(m2.order).toBe(1);
    expect(m3.order).toBe(2);

    // Reorder: Step 3 first, Step 1 second, Step 2 third
    await reorderMilestones(goal.id, [m3.id, m1.id, m2.id]);

    const reordered = await db.milestones.where("goalId").equals(goal.id).sortBy("order");
    expect(reordered[0].id).toBe(m3.id);
    expect(reordered[0].order).toBe(0);
    expect(reordered[1].id).toBe(m1.id);
    expect(reordered[1].order).toBe(1);
    expect(reordered[2].id).toBe(m2.id);
    expect(reordered[2].order).toBe(2);
  });
});
