import { describe, expect, it } from "vitest";
import type { OrgRole } from "@prisma/client";
import { ErrorCode } from "../../errors.js";
import { noopCommentEventPublisher, type CommentEventPublisher } from "./comments.events.js";
import {
  CommentAttachmentLinkError,
  type CommentAttachmentRecord,
  type CommentRecord,
  type CommentsRepository,
  type MemberRef,
  type ProjectRef,
  type TaskRef,
} from "./comments.repository.js";
import { CommentsService } from "./comments.service.js";

const ORG = "00000000-0000-4000-8000-000000000011";
const PROJECT = "00000000-0000-4000-8000-000000000021";
const HIDDEN_PROJECT = "00000000-0000-4000-8000-000000000023";
const ADMIN = "00000000-0000-4000-8000-000000000002";
const MEMBER = "00000000-0000-4000-8000-000000000003";
const CLIENT = "00000000-0000-4000-8000-000000000006";
const TASK = "00000000-0000-4000-8000-000000000041";
const NOW = new Date("2026-09-15T12:00:00.000Z");

class RecordingPublisher implements CommentEventPublisher {
  added: Parameters<CommentEventPublisher["commentAdded"]>[0][] = [];
  async commentAdded(input: Parameters<CommentEventPublisher["commentAdded"]>[0]) {
    this.added.push(input);
  }
}

class FakeRepo implements CommentsRepository {
  projects: ProjectRef[] = [{ id: PROJECT, orgId: ORG }];
  projectMembers: { orgId: string; projectId: string; userId: string; role: OrgRole }[] = [
    { orgId: ORG, projectId: PROJECT, userId: ADMIN, role: "admin" },
    { orgId: ORG, projectId: PROJECT, userId: MEMBER, role: "member" },
    { orgId: ORG, projectId: PROJECT, userId: CLIENT, role: "client" },
  ];
  tasks: TaskRef[] = [{ id: TASK, orgId: ORG, projectId: PROJECT }];
  comments: CommentRecord[] = [];
  attachments: CommentAttachmentRecord[] = [];
  seq = 0;

  async findProject(orgId: string, projectId: string) {
    return this.projects.find((row) => row.id === projectId && row.orgId === orgId) ?? null;
  }
  async findProjectMember(orgId: string, projectId: string, userId: string) {
    const row = this.projectMembers.find(
      (member) => member.orgId === orgId && member.projectId === projectId && member.userId === userId,
    );
    return row ? { userId: row.userId, role: row.role } : null;
  }
  async findTask(orgId: string, projectId: string, taskId: string) {
    return this.tasks.find((row) => row.id === taskId && row.orgId === orgId && row.projectId === projectId) ?? null;
  }
  async listComments(orgId: string, taskId: string) {
    return this.comments
      .filter((row) => row.orgId === orgId && row.taskId === taskId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((row) => ({
        ...row,
        attachments: this.attachments.filter((item) => item.commentId === row.id),
      }));
  }
  async findComment(orgId: string, taskId: string, commentId: string) {
    return (
      this.comments.find((row) => row.id === commentId && row.orgId === orgId && row.taskId === taskId) ?? null
    );
  }
  async createComment(input: {
    orgId: string;
    taskId: string;
    authorId: string;
    body: string;
    attachmentIds?: string[];
  }) {
    const attachmentIds = [...new Set(input.attachmentIds ?? [])];
    const linked: CommentAttachmentRecord[] = [];
    for (const id of attachmentIds) {
      const row = this.attachments.find(
        (item) =>
          item.id === id &&
          item.orgId === input.orgId &&
          item.taskId === input.taskId &&
          item.uploadedByUserId === input.authorId &&
          item.commentId === null,
      );
      if (!row) {
        throw new CommentAttachmentLinkError();
      }
      linked.push(row);
    }
    const row: CommentRecord = {
      id: `00000000-0000-4000-8000-0000000001${String(++this.seq).padStart(2, "0")}`,
      orgId: input.orgId,
      taskId: input.taskId,
      authorId: input.authorId,
      body: input.body,
      createdAt: NOW,
      updatedAt: NOW,
      attachments: linked,
    };
    for (const attachment of linked) {
      attachment.commentId = row.id;
    }
    this.comments.push(row);
    return row;
  }
  async updateComment(input: { orgId: string; taskId: string; commentId: string; body: string }) {
    const row = await this.findComment(input.orgId, input.taskId, input.commentId);
    if (!row) {
      return null;
    }
    row.body = input.body;
    row.updatedAt = NOW;
    return row;
  }
  async deleteComment(orgId: string, taskId: string, commentId: string) {
    const index = this.comments.findIndex(
      (row) => row.id === commentId && row.orgId === orgId && row.taskId === taskId,
    );
    if (index < 0) {
      return false;
    }
    this.comments.splice(index, 1);
    for (const attachment of this.attachments) {
      if (attachment.commentId === commentId) {
        attachment.commentId = null;
      }
    }
    return true;
  }
}

function svc(repo = new FakeRepo(), events: CommentEventPublisher = noopCommentEventPublisher) {
  return { repo, events, service: new CommentsService(repo, events, { now: () => NOW }) };
}

const admin = { orgId: ORG, projectId: PROJECT, userId: ADMIN, role: "admin" as const };
const member = { orgId: ORG, projectId: PROJECT, userId: MEMBER, role: "member" as const };
const client = { orgId: ORG, projectId: PROJECT, userId: CLIENT, role: "client" as const };

describe("CommentsService", () => {
  it("lists comments for a visible task", async () => {
    const { repo, service } = svc();
    await repo.createComment({ orgId: ORG, taskId: TASK, authorId: ADMIN, body: "First" });
    const rows = await service.listComments(admin, TASK);
    expect(rows).toHaveLength(1);
    expect(rows[0].body).toBe("First");
    expect(rows[0].attachments).toEqual([]);
    expect(rows[0].createdAt).toBe("2026-09-15T12:00:00.000Z");
  });

  it("lets a client create a comment and publishes comment_added with orgId", async () => {
    const events = new RecordingPublisher();
    const { service } = svc(new FakeRepo(), events);
    const created = await service.createComment(client, TASK, { body: "Looks good", bodyOrgId: "ignored" });
    expect(created.authorId).toBe(CLIENT);
    expect(created.body).toBe("Looks good");
    expect(events.added).toEqual([
      {
        orgId: ORG,
        projectId: PROJECT,
        taskId: TASK,
        commentId: created.id,
        authorUserId: CLIENT,
        occurredAt: NOW,
      },
    ]);
  });

  it("forbids a member from editing another author's comment", async () => {
    const { repo, service } = svc();
    const row = await repo.createComment({ orgId: ORG, taskId: TASK, authorId: CLIENT, body: "Mine" });
    await expect(service.patchComment(member, TASK, row.id, { body: "Stolen" })).rejects.toMatchObject({
      code: ErrorCode.AUTH_FORBIDDEN,
      statusCode: 403,
    });
  });

  it("lets an admin moderate another author's comment and does not publish on patch", async () => {
    const events = new RecordingPublisher();
    const { repo, service } = svc(new FakeRepo(), events);
    const row = await repo.createComment({ orgId: ORG, taskId: TASK, authorId: CLIENT, body: "Mine" });
    const updated = await service.patchComment(admin, TASK, row.id, { body: "Edited" });
    expect(updated.body).toBe("Edited");
    expect(events.added).toHaveLength(0);
  });

  it("lets the author delete their comment", async () => {
    const { repo, service } = svc();
    const row = await repo.createComment({ orgId: ORG, taskId: TASK, authorId: CLIENT, body: "Mine" });
    await expect(service.deleteComment(client, TASK, row.id)).resolves.toEqual({ id: row.id });
    expect(await repo.listComments(ORG, TASK)).toHaveLength(0);
  });

  it("returns COMMENT_NOT_FOUND for an unknown comment on a visible task", async () => {
    const { service } = svc();
    await expect(
      service.patchComment(admin, TASK, "00000000-0000-4000-8000-000000000099", { body: "Nope" }),
    ).rejects.toMatchObject({
      code: ErrorCode.COMMENT_NOT_FOUND,
      statusCode: 404,
    });
  });

  it("hides an unassigned project from a client", async () => {
    const { repo, service } = svc();
    repo.projects.push({ id: HIDDEN_PROJECT, orgId: ORG });
    repo.tasks.push({ id: "00000000-0000-4000-8000-000000000048", orgId: ORG, projectId: HIDDEN_PROJECT });
    await expect(
      service.listComments({ ...client, projectId: HIDDEN_PROJECT }, "00000000-0000-4000-8000-000000000048"),
    ).rejects.toMatchObject({
      code: ErrorCode.PROJECT_NOT_FOUND,
      statusCode: 404,
    });
  });

  it("returns TASK_NOT_FOUND when the task is missing in this org/project", async () => {
    const { service } = svc();
    await expect(service.listComments(admin, "00000000-0000-4000-8000-000000000042")).rejects.toMatchObject({
      code: ErrorCode.TASK_NOT_FOUND,
      statusCode: 404,
    });
  });

  it("links actor-owned attachments on create and rejects foreign ids", async () => {
    const { repo, service } = svc();
    const own: CommentAttachmentRecord = {
      id: "00000000-0000-4000-8000-000000000091",
      orgId: ORG,
      projectId: PROJECT,
      taskId: TASK,
      commentId: null,
      uploadedByUserId: CLIENT,
      originalFilename: "shot.png",
      contentType: "image/png",
      byteSize: 12,
      version: 1,
      approvalStatus: "pending",
      createdAt: NOW,
      updatedAt: NOW,
    };
    const otherUser: CommentAttachmentRecord = {
      ...own,
      id: "00000000-0000-4000-8000-000000000092",
      uploadedByUserId: MEMBER,
      originalFilename: "member.png",
    };
    const otherTask: CommentAttachmentRecord = {
      ...own,
      id: "00000000-0000-4000-8000-000000000093",
      taskId: "00000000-0000-4000-8000-000000000048",
      originalFilename: "other-task.png",
    };
    repo.attachments.push(own, otherUser, otherTask);

    const created = await service.createComment(client, TASK, {
      body: "",
      attachmentIds: [own.id],
    });
    expect(created.body).toBe("");
    expect(created.attachments).toHaveLength(1);
    expect(created.attachments[0].id).toBe(own.id);
    expect(created.attachments[0].commentId).toBe(created.id);
    expect(own.commentId).toBe(created.id);

    await expect(
      service.createComment(client, TASK, { body: "Nope", attachmentIds: [otherUser.id] }),
    ).rejects.toMatchObject({ code: ErrorCode.COMMENT_ATTACHMENT_INVALID, statusCode: 400 });
    expect(otherUser.commentId).toBeNull();

    await expect(
      service.createComment(client, TASK, { body: "Nope", attachmentIds: [otherTask.id] }),
    ).rejects.toMatchObject({ code: ErrorCode.COMMENT_ATTACHMENT_INVALID, statusCode: 400 });
    expect(otherTask.commentId).toBeNull();
  });
});
