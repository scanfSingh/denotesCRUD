"use server";

import client from "@/lib/mongodb";
import { ensureAppIndexes } from "@/lib/db/indexes";
import { ObjectId } from "mongodb";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { auth } from "@/lib/auth";
import crypto from "crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { consumeAuthLimit, hashKey } from "@/lib/security/authRateLimit";
import { clientIp } from "@/lib/security/clientIp";
import { allowPasswordAttempt, passwordAccepted } from "@/lib/security/passwordAttempts";
import { parseSingleEmail } from "@/lib/security/emailAddress";
import { sendPasswordResetEmail, sendTopicSharedEmail, sendFriendRequestEmail, sendTaskAssignedEmail, sendVerificationEmail, sendAccountExistsEmail, sendDeletionInProgressEmail } from "@/lib/email";
import { findDeletingByEmail, isDeleting, NOT_DELETING } from "@/lib/account/marker";
import { resumeDeletionLater } from "@/lib/account/resume";
import { scheduleUserContentReindex } from "@/lib/rag/ingest";
import { addDismissedCvKey } from "@/lib/jobReady/stateStore";
import { collectSubtree, idForms } from "@/lib/topics/cascade";
import {
  SELF_PARENT_ERROR,
  SUBTREE_PARENT_ERROR,
  isInSubtree,
  isSameParent,
  isSelfParent,
  normalizeParentId,
} from "@/lib/topics/parent";
import { normalizeShareIds } from "@/lib/topics/shareIds";
import { normalizeAssigneeId } from "@/lib/tasks/assignee";
import { NOTE_TOO_LARGE, isNoteFieldTooLarge } from "@/lib/notes/limits";
import { ensureShareIndexes } from "@/lib/topics/shareIndexes";
import { canonicalDescription, canonicalSubjectId, canonicalTitle } from "@/lib/topics/fields";
import { logger, logError } from "@/lib/logger";
import { getAdminEmails, isEnvAdminUser } from "@/lib/admin/adminEmails";
import { countOtherAdmins } from "@/lib/admin/adminCount";
import { sanitizeHtml } from "@/lib/security/sanitizeHtml";
import { resolveUsableInviteHash } from "@/lib/invites/landing";
import { trackEvent } from "@/lib/analytics/events";
import { createPendingFriendRequest } from "@/lib/friends/requests";
import { isJavaTopicsEnabled, isJavaNotesEnabled, isJavaSubjectsEnabled, isJavaTasksEnabled, isJavaTopicLinksEnabled } from "@/lib/javaApi/config";
import { JavaApiNotSent, JavaApiHttpError } from "@/lib/javaApi/client";
import { javaCreateNote, javaListNotes, javaGetNote, javaUpdateNote, javaDeleteNote, type NoteInput } from "@/lib/javaApi/notesClient";
import { javaCreateTopic, javaListTopics, javaGetTopic, javaUpdateTopic, javaDeleteTopic, type TopicInput } from "@/lib/javaApi/topicsClient";
import { javaCreateSubject, javaListSubjects, javaGetSubject, javaUpdateSubject, javaDeleteSubject, type SubjectInput } from "@/lib/javaApi/subjectsClient";
import { javaCreateTask, javaListTasks, javaUpdateTask, javaDeleteTask, javaSetTaskCompleted, type TaskInput } from "@/lib/javaApi/tasksClient";
import { javaLinkTopics, javaUnlinkTopics } from "@/lib/javaApi/topicLinksClient";
import { toPublicUser, publicDisplayName, sanitizeStoredName, clampName } from "@/lib/privacy/publicUser";

// Helper function to get current user ID
// Exported so other server-only modules (e.g. lib/rag/*) can reuse the
// same auth() lookup instead of duplicating it.
export async function getCurrentUserId(): Promise<string | null> {
  try {
    const session = await auth();
    if (!session) {
      logger.info("action/getCurrentUserId", "No session found");
      return null;
    }
    const userId = (session?.user?.id as string) || null;
    if (!userId) {
      logger.warn("action/getCurrentUserId", "No user ID in session");
    }
    return userId;
  } catch (error) {
    logError("action/getCurrentUserId", error);
    return null;
  }
}

export interface Task {
  _id?: string;
  title: string;
  description: string;
  completed: boolean;
  assignedTo?: string; // User ID of the assigned user
  assignedToName?: string; // Name of the assigned user
  createdBy?: string; // User ID of the creator
  createdByName?: string; // Name of the creator
  isCreator?: boolean; // Whether the current user created the task (set by getTasks)
  deadline?: Date; // Optional deadline for the task
  createdAt?: Date;
  updatedAt?: Date;
}

export interface Subject {
  _id?: string;
  title: string;
  description: string;
  color?: string; // Optional color for visual distinction
  source?: "cv"; // Set on the subject generated from the user's CV
  createdAt?: Date;
  updatedAt?: Date;
}

export interface Topic {
  _id?: string;
  title: string;
  description: string;
  linkedTopics: string[]; // Array of topic IDs this topic is linked to
  parentTopicId?: string; // Optional parent for hierarchical display
  subjectId?: string; // Optional subject this topic belongs to
  source?: "cv"; // Set on topics generated from the user's CV
  cvKey?: string; // Stable key of a CV-generated topic
  createdAt?: Date;
  updatedAt?: Date;
}

export async function testDatabaseConnection() {
  let isConnected = false;
  try {
    const mongoClient = await client.connect();
    // Send a ping to confirm a successful connection
    await mongoClient.db("admin").command({ ping: 1 });
    logger.info("action/testDatabaseConnection", "Pinged deployment; connected to MongoDB");
    return !isConnected;
  } catch (e) {
    logError("action/testDatabaseConnection", e);
    return isConnected;
  }
}

const INVALID_EMAIL = "Please enter a valid email address";
const RESEND_RATE_LIMITED = "Too many requests. Please try again later.";
const RESEND_WINDOW_MS = 60 * 60 * 1000;

/** Consumes the IP counter, then the address counter. True when both allow the request. */
async function withinMailLimits(kind: "signup" | "resend" | "reset", email: string): Promise<boolean> {
  const ip = clientIp(await headers()) ?? "unknown";

  const ipLimit = await consumeAuthLimit(`${kind}:ip:${hashKey(ip)}`, 10, RESEND_WINDOW_MS);
  if (!ipLimit.allowed) return false;
  const emailLimit = await consumeAuthLimit(`${kind}:email:${hashKey(email)}`, 3, RESEND_WINDOW_MS);
  return emailLimit.allowed;
}

const SIGNUP_FAILED = "Something went wrong and we couldn't sign you up. Please try again.";

export type RegisterResult = { success: true; emailSent: boolean } | { success: false; error: string };

function newVerification() {
  return {
    verificationToken: crypto.randomBytes(32).toString("hex"),
    verificationTokenExpiry: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
  };
}

/** True only when the mail helper reports that the message was accepted. Never throws. */
async function signupEmailSent(send: Promise<boolean>): Promise<boolean> {
  try {
    return (await send) === true;
  } catch (error) {
    logError("action/registerUser", error, { operation: "send" });
    return false;
  }
}

// REGISTER - Register a new user. The address and limits are checked before any database work.
// Every accepted request does one hash and one send, and the result says only whether the send succeeded.
export async function registerUser(formData: FormData): Promise<RegisterResult> {
  try {
    const emailField = formData.get("email");
    const password = formData.get("password");
    const nameField = formData.get("name");
    const name = typeof nameField === "string" ? nameField : "";

    if (typeof emailField !== "string" || !emailField || typeof password !== "string" || !password) {
      return { success: false, error: "Email and password are required" };
    }

    const email = parseSingleEmail(emailField);
    if (!email) return { success: false, error: INVALID_EMAIL };
    if (!(await withinMailLimits("signup", email))) return { success: false, error: RESEND_RATE_LIMITED };

    const hashedPassword = await bcrypt.hash(password, 10);

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const usersCollection = db.collection("users");

    // Optional invite token: only its hash is kept, and it is redeemed after email verification.
    const inviteField = formData.get("invite");
    const pendingInviteHash =
      typeof inviteField === "string" && inviteField ? await resolveUsableInviteHash(db, inviteField) : null;

    const verification = newVerification();
    const pendingFields = { ...verification, ...(pendingInviteHash ? { pendingInviteHash } : {}) };

    // Both lookups run for every request; an account with exactly this address comes first.
    const [exact, deleting] = await Promise.all([usersCollection.findOne({ email }), findDeletingByEmail(db, email)]);
    let existingUser = exact ?? deleting;
    if (!existingUser) {
      const displayName = clampName(name) || email;
      try {
        const inserted = await usersCollection.insertOne({
          email,
          password: hashedPassword,
          name: displayName,
          emailVerified: false,
          createdAt: new Date(),
          ...pendingFields,
        });
        void trackEvent(inserted?.insertedId?.toString(), "signup");
      } catch (error) {
        if ((error as { code?: number } | null)?.code !== 11000) throw error;
        // Another request stored this address in the meantime: continue with that account.
        existingUser = await usersCollection.findOne({ email });
        if (!existingUser) throw new Error("Account not found after a duplicate key error");
      }
      if (!existingUser) {
        const emailSent = await signupEmailSent(sendVerificationEmail(email, displayName, verification.verificationToken));
        return { success: true, emailSent };
      }
    }

    if (isDeleting(existingUser)) {
      resumeDeletionLater(existingUser._id);
      return { success: true, emailSent: await signupEmailSent(sendDeletionInProgressEmail(email)) };
    }

    if (existingUser.emailVerified) {
      return { success: true, emailSent: await signupEmailSent(sendAccountExistsEmail(email)) };
    }

    // Not confirmed yet: a new link.
    await usersCollection.updateOne({ _id: existingUser._id }, { $set: pendingFields });
    const emailSent = await signupEmailSent(
      sendVerificationEmail(email, existingUser.name || email, verification.verificationToken)
    );
    return { success: true, emailSent };
  } catch (error) {
    logError("action/registerUser", error);
    return { success: false, error: SIGNUP_FAILED };
  }
}

// Resend verification email. Rate limited per IP and per email (hashed counters) before anything is scheduled.
// The reply is the same for every accepted request and does not wait for the send.
const RESEND_ACCEPTED =
  "Request received. We send a new link only if this address is waiting to be confirmed. If nothing arrives in a few minutes, check spam or try again later.";

export type ResendResult = { success: true; message: string } | { success: false; error: string };

export async function resendVerificationEmail(email: string): Promise<ResendResult> {
  try {
    const normalized = parseSingleEmail(email);
    if (!normalized) return { success: false, error: INVALID_EMAIL };
    if (!(await withinMailLimits("resend", normalized))) return { success: false, error: RESEND_RATE_LIMITED };

    after(async () => {
      try {
        const mongoClient = await client.connect();
        const usersCollection = mongoClient.db().collection("users");
        const user = await usersCollection.findOne({ email: normalized });
        if (!user || user.emailVerified === true || isDeleting(user)) return;

        const verification = newVerification();
        await usersCollection.updateOne({ _id: user._id }, { $set: verification });
        await sendVerificationEmail(normalized, user.name || normalized, verification.verificationToken);
      } catch (error) {
        logError("action/resendVerificationEmail", error, { operation: "after-reply" });
      }
    });

    return { success: true, message: RESEND_ACCEPTED };
  } catch (error) {
    logError("action/resendVerificationEmail", error);
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

// PROFILE - Get current user profile
export interface UserProfile {
  _id: string;
  email: string;
  name: string;
  createdAt: Date;
  provider?: string; // 'google' for OAuth users, undefined for email/password users
  image?: string;
}

export async function getUserProfile(): Promise<UserProfile | null> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return null;
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const usersCollection = db.collection("users");

    const user = await usersCollection.findOne(
      { _id: new ObjectId(userId) },
      { projection: { email: 1, name: 1, createdAt: 1, provider: 1, image: 1 } }
    );

    if (!user) {
      return null;
    }

    return {
      _id: user._id.toString(),
      email: user.email,
      name: user.name || user.email,
      createdAt: user.createdAt,
      provider: user.provider,
      image: user.image,
    };
  } catch (error) {
    logError("action/getUserProfile", error, { userId: logUserId });
    return null;
  }
}

export type UpdateProfileResult =
  | { success: true }
  | { success: false; error: string; code?: "limited" | "no-password" };

// PROFILE - Update current user profile
export async function updateUserProfile(formData: FormData): Promise<UpdateProfileResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Not authenticated" };
    }

    const name = formData.get("name") as string;
    const currentPassword = formData.get("currentPassword") as string;
    const newPassword = formData.get("newPassword") as string;

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const usersCollection = db.collection("users");

    const updateData: Record<string, unknown> = {};

    // Update name if provided
    if (name && name.trim()) {
      updateData.name = clampName(name);
    }

    // Update password if provided
    if (newPassword) {
      if (!currentPassword) {
        return { success: false, error: "Current password is required to change password" };
      }

      // Verify current password
      const user = await usersCollection.findOne({ _id: new ObjectId(userId) });
      if (!user) {
        return { success: false, error: "User not found" };
      }

      if (!user.password) {
        return {
          success: false,
          code: "no-password",
          error: "This account has no password yet. To add one, ask for a reset link.",
        };
      }

      const ip = clientIp(await headers());
      if (!(await allowPasswordAttempt({ kind: "profile", userId, address: user.email }, ip))) {
        return {
          success: false,
          code: "limited",
          error: "Too many attempts. Wait 15 minutes or reset your password. Nothing was changed.",
        };
      }

      const isPasswordValid = await bcrypt.compare(currentPassword, user.password as string);
      if (!isPasswordValid) {
        return { success: false, error: "Current password is incorrect" };
      }
      await passwordAccepted({ userId, address: user.email }, ip);

      // Hash new password
      updateData.password = await bcrypt.hash(newPassword, 10);
    }

    if (Object.keys(updateData).length === 0) {
      return { success: false, error: "No changes provided" };
    }

    await usersCollection.updateOne(
      { _id: new ObjectId(userId) },
      { $set: { ...updateData, updatedAt: new Date() } }
    );

    revalidatePath("/profile");
    return { success: true };
  } catch (error) {
    logError("action/updateUserProfile", error, { userId: logUserId });
    return { success: false, error: "Failed to update profile" };
  }
}

// Other users as seen by the client: never includes a full email
export interface User {
  _id: string;
  maskedEmail: string;
  name: string;
}

// Get friends for sharing/assignment (only friends)
export async function getFriendsForSharing(): Promise<User[]> {
  try {
    const friends = await getFriends();
    return friends.map((friend) => ({
      _id: friend._id,
      maskedEmail: friend.maskedEmail,
      name: friend.name,
    }));
  } catch (error) {
    logError("action/getFriendsForSharing", error);
    return [];
  }
}

// Java mode: mirror the Mongo path's trimming and date parsing here (JS semantics differ from Java's).
// An unparsable deadline is stored by the BSON serializer as epoch 0, so Invalid Date is sent as 0.
function taskFormInput(formData: FormData, forUpdate: boolean): TaskInput {
  const input: TaskInput = {
    title: ((formData.get("title") as string) ?? "").trim(),
    description: ((formData.get("description") as string | null)?.trim() || ""),
  };
  if (forUpdate) input.completed = formData.get("completed") === "true";
  const assignedToId = normalizeAssigneeId(formData.get("assignedTo"));
  if (assignedToId) input.assignedTo = assignedToId;
  const deadlineStr = formData.get("deadline") as string;
  if (deadlineStr && deadlineStr.trim() !== "") {
    const ms = new Date(deadlineStr).getTime();
    input.deadlineMs = Number.isNaN(ms) ? 0 : ms;
  }
  return input;
}

const TASK_FRIEND_ERROR = "You can only assign tasks to your friends";
const TASK_CREATOR_ONLY_ERROR = "Only the task creator can change the assignee";

// CREATE - Add a new task
export async function createTask(formData: FormData) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (isJavaTasksEnabled()) {
      const title = formData.get("title") as string;
      if (!title || title.trim() === "") {
        return { success: false, error: "Title is required" };
      }
      try {
        const input = taskFormInput(formData, false);
        const { id, notify } = await javaCreateTask(userId, input);
        if (notify) {
          sendTaskAssignedEmail(notify.to, notify.toName, notify.fromName, input.title, (formData.get("description") as string)?.trim()).catch((error) => {
            logError("action/createTask", error, { userId: logUserId, operation: "sendEmail" });
          });
        }
        revalidatePath("/crud");
        return { success: true, id };
      } catch (e) {
        // Nothing was sent: safe to use Mongo. Anything else may have reached Java: no fallback.
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError) {
            if (e.status === 400 && e.message === "Title is required") return { success: false, error: "Title is required" };
            if (e.status === 422) return { success: false, error: TASK_FRIEND_ERROR };
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("tasks");
    const usersCollection = db.collection("users");

    const title = formData.get("title") as string;
    const description = formData.get("description") as string;
    const assignedToId = normalizeAssigneeId(formData.get("assignedTo"));
    const deadlineStr = formData.get("deadline") as string;

    if (!title || title.trim() === "") {
      return { success: false, error: "Title is required" };
    }

    // Get creator info
    const creator = await usersCollection.findOne({ _id: new ObjectId(userId) });
    const createdByName = creator ? publicDisplayName(creator) : "Unknown";

    // Get assigned user info if assigned (only friends can be assigned)
    let assignedToName: string | undefined;
    let assignedToObjId: ObjectId | undefined;
    if (assignedToId) {
      // Verify the assigned user is a friend
      const friendRequestsCollection = db.collection("friendRequests");
      const friendship = await friendRequestsCollection.findOne({
        $or: [
          { from: new ObjectId(userId), to: new ObjectId(assignedToId), status: "accepted" },
          { to: new ObjectId(userId), from: new ObjectId(assignedToId), status: "accepted" },
        ],
      });

      if (!friendship) {
        return { success: false, error: "You can only assign tasks to your friends" };
      }

      const assignedUser = await usersCollection.findOne({ _id: new ObjectId(assignedToId) });
      if (assignedUser) {
        assignedToName = publicDisplayName(assignedUser);
        assignedToObjId = new ObjectId(assignedToId);
      }
    }

    // Parse deadline if provided
    let deadline: Date | undefined;
    if (deadlineStr && deadlineStr.trim() !== "") {
      deadline = new Date(deadlineStr);
    }

    const newTask: any = {
      title: title.trim(),
      description: description?.trim() || "",
      completed: false,
      userId: new ObjectId(userId), // Keep for backward compatibility
      createdBy: new ObjectId(userId),
      createdByName,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (assignedToObjId) {
      newTask.assignedTo = assignedToObjId;
      newTask.assignedToName = assignedToName;
    }

    if (deadline) {
      newTask.deadline = deadline;
    }

    const result = await collection.insertOne(newTask);

    // Send email notification if task is assigned to someone else
    if (assignedToObjId && assignedToId !== normalizeAssigneeId(userId)) {
      const assignedUser = await usersCollection.findOne({ _id: assignedToObjId });
      if (assignedUser?.email) {
        sendTaskAssignedEmail(
          assignedUser.email,
          publicDisplayName(assignedUser),
          createdByName,
          title.trim(),
          description?.trim()
        ).catch((error) => {
          logError("action/createTask", error, { userId: logUserId, operation: "sendEmail" });
        });
      }
    }

    revalidatePath("/crud");
    return { success: true, id: result.insertedId.toString() };
  } catch (error) {
    logError("action/createTask", error, { userId: logUserId });
    return { success: false, error: "Failed to create task" };
  }
}

// READ - Get all tasks (tasks created by or assigned to current user)
export async function getTasks(): Promise<Task[]> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return [];
    }

    if (isJavaTasksEnabled()) {
      try {
        const javaTasks = await javaListTasks(userId);
        return javaTasks.map((t) => ({
          ...t,
          assignedToName: t.assignedToName ? sanitizeStoredName(t.assignedToName) : t.assignedToName,
          createdByName: sanitizeStoredName(t.createdByName) || "Unknown",
          isCreator: t.createdBy === userId,
        }));
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) logError("action/getTasks", e, { userId, step: "java-fallback" });
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    await ensureAppIndexes(db);
    const collection = db.collection("tasks");
    const usersCollection = db.collection("users");

    // Get tasks created by user OR assigned to user
    const tasks = await collection
      .find({
        $or: [
          { userId: new ObjectId(userId) },
          { createdBy: new ObjectId(userId) },
          { assignedTo: new ObjectId(userId) },
        ],
      })
      .sort({ createdAt: -1 })
      .toArray();

    // Map tasks and populate user names if needed
    const tasksWithNames = await Promise.all(
      tasks.map(async (task) => {
        let createdByName = task.createdByName;
        let assignedToName = task.assignedToName;

        // If names are missing, fetch them
        if (!createdByName && task.createdBy) {
          const creator = await usersCollection.findOne({ _id: task.createdBy });
          createdByName = creator ? publicDisplayName(creator) : "Unknown";
        }

        if (!assignedToName && task.assignedTo) {
          const assigned = await usersCollection.findOne({ _id: task.assignedTo });
          assignedToName = assigned ? publicDisplayName(assigned) : undefined;
        }

        const createdBy = task.createdBy?.toString() || task.userId?.toString();

        return {
          _id: task._id.toString(),
          title: task.title,
          description: task.description,
          completed: task.completed,
          assignedTo: task.assignedTo?.toString(),
          assignedToName: assignedToName ? sanitizeStoredName(assignedToName) : assignedToName,
          createdBy,
          createdByName: sanitizeStoredName(createdByName) || "Unknown",
          isCreator: createdBy === userId,
          deadline: task.deadline,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
        };
      })
    );

    return tasksWithNames;
  } catch (error) {
    logError("action/getTasks", error, { userId: logUserId });
    return [];
  }
}

// UPDATE - Update a task
export async function updateTask(taskId: string, formData: FormData) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (isJavaTasksEnabled()) {
      const title = formData.get("title") as string;
      if (!title || title.trim() === "") {
        return { success: false, error: "Title is required" };
      }
      try {
        const input = taskFormInput(formData, true);
        const { notify } = await javaUpdateTask(userId, taskId, input);
        if (notify) {
          sendTaskAssignedEmail(notify.to, notify.toName, notify.fromName, input.title, (formData.get("description") as string)?.trim()).catch((error) => {
            logError("action/updateTask", error, { userId: logUserId, operation: "sendEmail" });
          });
        }
        revalidatePath("/crud");
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError) {
            if (e.status === 404) return { success: false, error: "Task not found" };
            if (e.status === 409) return { success: false, error: "You don't have permission to update this task" };
            if (e.status === 422) {
              return { success: false, error: e.message === TASK_CREATOR_ONLY_ERROR ? TASK_CREATOR_ONLY_ERROR : TASK_FRIEND_ERROR };
            }
            if (e.status === 400 && e.message === "Title is required") return { success: false, error: "Title is required" };
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("tasks");
    const usersCollection = db.collection("users");

    const title = formData.get("title") as string;
    const description = formData.get("description") as string;
    const completed = formData.get("completed") === "true";
    const assignedToId = normalizeAssigneeId(formData.get("assignedTo"));
    const deadlineStr = formData.get("deadline") as string;

    if (!title || title.trim() === "") {
      return { success: false, error: "Title is required" };
    }

    // Check if user can update this task (creator or assigned user)
    const task = await collection.findOne({ _id: new ObjectId(taskId) });
    if (!task) {
      return { success: false, error: "Task not found" };
    }

    const canUpdate =
      task.userId?.toString() === userId ||
      task.createdBy?.toString() === userId ||
      task.assignedTo?.toString() === userId;

    if (!canUpdate) {
      return { success: false, error: "You don't have permission to update this task" };
    }

    // Only the creator may change the assignment
    const callerId = normalizeAssigneeId(userId);
    const isCreator = [task.userId, task.createdBy].some((id) => normalizeAssigneeId(id) === callerId);
    const previousAssignee = normalizeAssigneeId(task.assignedTo);
    const unchanged = assignedToId === previousAssignee;
    if (!isCreator && !unchanged) {
      return { success: false, error: TASK_CREATOR_ONLY_ERROR };
    }

    // Get assigned user info if assigned (only friends can be newly assigned)
    let assignedToName: string | undefined;
    let assignedToObjId: ObjectId | undefined;
    if (isCreator && assignedToId) {
      if (!unchanged) {
        // Verify the assigned user is a friend
        const friendRequestsCollection = db.collection("friendRequests");
        const friendship = await friendRequestsCollection.findOne({
          $or: [
            { from: new ObjectId(userId), to: new ObjectId(assignedToId), status: "accepted" },
            { to: new ObjectId(userId), from: new ObjectId(assignedToId), status: "accepted" },
          ],
        });

        if (!friendship) {
          return { success: false, error: TASK_FRIEND_ERROR };
        }
      }

      const assignedUser = await usersCollection.findOne({ _id: new ObjectId(assignedToId) });
      if (assignedUser) {
        assignedToName = publicDisplayName(assignedUser);
      }
      // An unchanged assignee is kept even without a user record (the stored name stays)
      if (assignedUser || unchanged) {
        assignedToObjId = new ObjectId(assignedToId);
      }
    }

    // Parse deadline if provided
    let deadline: Date | undefined;
    if (deadlineStr && deadlineStr.trim() !== "") {
      deadline = new Date(deadlineStr);
    }

    const updateData: any = {
      title: title.trim(),
      description: description?.trim() || "",
      completed,
      updatedAt: new Date(),
    };

    if (assignedToObjId) {
      updateData.assignedTo = assignedToObjId;
      if (assignedToName) updateData.assignedToName = assignedToName;
    }

    if (deadline) {
      updateData.deadline = deadline;
    }

    const updateQuery: any = { $set: updateData };
    
    // Remove assignment if empty (an assignee never writes the assignment)
    if (isCreator && !assignedToObjId) {
      updateQuery.$unset = { assignedTo: "", assignedToName: "" };
    }

    // Remove deadline if empty
    if (!deadline) {
      updateQuery.$unset = { ...updateQuery.$unset, deadline: "" };
    }

    // An assignee's write only applies while the task is still assigned to them
    const result = await collection.updateOne(
      isCreator ? { _id: new ObjectId(taskId) } : { _id: new ObjectId(taskId), assignedTo: task.assignedTo },
      updateQuery
    );

    if (result.matchedCount === 0) {
      return { success: false, error: "Task not found" };
    }

    // Send email notification if task is newly assigned to someone (different from before)
    if (assignedToObjId && assignedToId !== callerId && !unchanged) {
      const assignedUser = await usersCollection.findOne({ _id: assignedToObjId });
      const updater = await usersCollection.findOne({ _id: new ObjectId(userId) });
      const updaterName = updater ? publicDisplayName(updater) : "Someone";
      
      if (assignedUser?.email) {
        sendTaskAssignedEmail(
          assignedUser.email,
          publicDisplayName(assignedUser),
          updaterName,
          title.trim(),
          description?.trim()
        ).catch((error) => {
          logError("action/updateTask", error, { userId: logUserId, operation: "sendEmail" });
        });
      }
    }

    revalidatePath("/crud");
    return { success: true };
  } catch (error) {
    logError("action/updateTask", error, { userId: logUserId });
    return { success: false, error: "Failed to update task" };
  }
}

// DELETE - Delete a task
export async function deleteTask(taskId: string) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (isJavaTasksEnabled()) {
      try {
        await javaDeleteTask(userId, taskId);
        revalidatePath("/crud");
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError) {
            if (e.status === 404) return { success: false, error: "Task not found" };
            if (e.status === 409) return { success: false, error: "You don't have permission to delete this task" };
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("tasks");

    // Check if user can delete this task (creator only)
    const task = await collection.findOne({ _id: new ObjectId(taskId) });
    if (!task) {
      return { success: false, error: "Task not found" };
    }

    const canDelete =
      task.userId?.toString() === userId || task.createdBy?.toString() === userId;

    if (!canDelete) {
      return { success: false, error: "You don't have permission to delete this task" };
    }

    const result = await collection.deleteOne({
      _id: new ObjectId(taskId),
    });

    if (result.deletedCount === 0) {
      return { success: false, error: "Task not found" };
    }

    revalidatePath("/crud");
    return { success: true };
  } catch (error) {
    logError("action/deleteTask", error, { userId: logUserId });
    return { success: false, error: "Failed to delete task" };
  }
}

// TOGGLE - Toggle task completion status
export async function toggleTask(taskId: string, completed: boolean) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (isJavaTasksEnabled()) {
      try {
        // The argument is the current state; the stored value becomes its negation.
        await javaSetTaskCompleted(userId, taskId, !completed);
        revalidatePath("/crud");
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError) {
            if (e.status === 404) return { success: false, error: "Task not found" };
            if (e.status === 409) return { success: false, error: "You don't have permission to toggle this task" };
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("tasks");

    // Check if user can toggle this task (creator or assigned user)
    const task = await collection.findOne({ _id: new ObjectId(taskId) });
    if (!task) {
      return { success: false, error: "Task not found" };
    }

    const canToggle =
      task.userId?.toString() === userId ||
      task.createdBy?.toString() === userId ||
      task.assignedTo?.toString() === userId;

    if (!canToggle) {
      return { success: false, error: "You don't have permission to toggle this task" };
    }

    const result = await collection.updateOne(
      { _id: new ObjectId(taskId) },
      { $set: { completed: !completed, updatedAt: new Date() } }
    );

    if (result.matchedCount === 0) {
      return { success: false, error: "Task not found" };
    }

    revalidatePath("/crud");
    return { success: true };
  } catch (error) {
    logError("action/toggleTask", error, { userId: logUserId });
    return { success: false, error: "Failed to toggle task" };
  }
}

// FormData.get() null -> omitted field; "" -> "" (clear). Mirrors the Mongo path's update semantics.
function topicFormInput(formData: FormData): TopicInput {
  const str = (k: string) => {
    const v = formData.get(k);
    return v === null ? undefined : (v as string);
  };
  const input: TopicInput = {
    title: canonicalTitle(formData.get("title")),
    description: canonicalDescription(formData.get("description")),
  };
  const parent = str("parentTopicId");
  if (parent !== undefined) {
    input.parentTopicId = parent.trim() !== "" ? normalizeParentId(parent) : parent;
  }
  const subject = str("subjectId");
  if (subject !== undefined) {
    // "" clears; a whitespace-only value is left out, so the subject stays as it is.
    const canonical = canonicalSubjectId(subject);
    if (subject === "" || canonical) input.subjectId = canonical;
  }
  return input;
}

// ========== TOPIC CRUD OPERATIONS ==========

// CREATE - Add a new topic
export async function createTopic(formData: FormData) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (isJavaTopicsEnabled()) {
      const title = formData.get("title") as string;
      if (!title || title.trim() === "") {
        return { success: false, error: "Title is required" };
      }
      try {
        const { id } = await javaCreateTopic(userId, topicFormInput(formData));
        revalidatePath("/topics");
        scheduleUserContentReindex(userId);
        return { success: true, id };
      } catch (e) {
        // Nothing was sent: safe to use Mongo. Anything else may have reached Java: no fallback.
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError && e.status === 400 && e.message === "Title is required") {
            return { success: false, error: "Title is required" };
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("topics");

    const title = formData.get("title") as string;
    const description = formData.get("description") as string;
    const parentTopicId = formData.get("parentTopicId") as string;
    const subjectId = formData.get("subjectId") as string;

    if (!title || title.trim() === "") {
      return { success: false, error: "Title is required" };
    }

    const newTopic: any = {
      title: canonicalTitle(title),
      description: canonicalDescription(description),
      linkedTopics: [],
      userId: new ObjectId(userId),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (parentTopicId && parentTopicId.trim() !== "") {
      newTopic.parentTopicId = normalizeParentId(parentTopicId);
    }

    const subject = canonicalSubjectId(subjectId);
    if (subject) {
      newTopic.subjectId = subject;
    }

    const result = await collection.insertOne(newTopic);
    revalidatePath("/topics");
    scheduleUserContentReindex(userId);
    return { success: true, id: result.insertedId.toString() };
  } catch (error) {
    logError("action/createTopic", error, { userId: logUserId });
    return { success: false, error: "Failed to create topic" };
  }
}

// READ - Get all topics with full details
export async function getTopics(): Promise<Topic[]> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return [];
    }

    if (isJavaTopicsEnabled()) {
      try {
        return await javaListTopics(userId);
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) logError("action/getTopics", e, { userId, step: "java-fallback" });
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    await ensureAppIndexes(db);
    const collection = db.collection("topics");

    const topics = await collection
      .find({ userId: new ObjectId(userId) })
      .sort({ createdAt: -1 })
      .toArray();

    return topics.map((topic) => ({
      _id: topic._id.toString(),
      title: topic.title,
      description: topic.description || "",
      linkedTopics: (topic.linkedTopics || []).map((id: ObjectId) =>
        id.toString()
      ),
      parentTopicId: topic.parentTopicId?.toString(),
      subjectId: topic.subjectId?.toString(),
      ...(topic.source === "cv" ? { source: "cv" as const, cvKey: topic.cvKey } : {}),
      createdAt: topic.createdAt,
      updatedAt: topic.updatedAt,
    }));
  } catch (error) {
    logError("action/getTopics", error, { userId: logUserId });
    return [];
  }
}

// READ - Get a single topic by ID
export async function getTopic(topicId: string): Promise<Topic | null> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return null;
    }

    if (isJavaTopicsEnabled()) {
      try {
        return await javaGetTopic(userId, topicId);
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) logError("action/getTopic", e, { userId, step: "java-fallback" });
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("topics");

    const topic = await collection.findOne({
      _id: new ObjectId(topicId),
      userId: new ObjectId(userId),
    });

    if (!topic) {
      return null;
    }

    return {
      _id: topic._id.toString(),
      title: topic.title,
      description: topic.description || "",
      linkedTopics: (topic.linkedTopics || []).map((id: ObjectId) =>
        id.toString()
      ),
      parentTopicId: topic.parentTopicId?.toString(),
      subjectId: topic.subjectId?.toString(),
      ...(topic.source === "cv" ? { source: "cv" as const, cvKey: topic.cvKey } : {}),
      createdAt: topic.createdAt,
      updatedAt: topic.updatedAt,
    };
  } catch (error) {
    logError("action/getTopic", error, { userId: logUserId });
    return null;
  }
}

// UPDATE - Update a topic
export async function updateTopic(topicId: string, formData: FormData) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (isJavaTopicsEnabled()) {
      const title = formData.get("title") as string;
      if (!title || title.trim() === "") {
        return { success: false, error: "Title is required" };
      }
      try {
        await javaUpdateTopic(userId, topicId, topicFormInput(formData));
        revalidatePath("/topics");
        scheduleUserContentReindex(userId);
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError) {
            if (e.status === 404) return { success: false, error: "Topic not found" };
            if (e.status === 400 && e.message === "Title is required") {
              return { success: false, error: "Title is required" };
            }
            if (e.status === 400 && (e.message === SELF_PARENT_ERROR || e.message === SUBTREE_PARENT_ERROR)) {
              return { success: false, error: e.message };
            }
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("topics");

    const title = formData.get("title") as string;
    const description = formData.get("description") as string;
    const parentTopicId = formData.get("parentTopicId") as string;
    const subjectId = formData.get("subjectId") as string;

    if (!title || title.trim() === "") {
      return { success: false, error: "Title is required" };
    }

    const updateData: any = {
      title: canonicalTitle(title),
      description: canonicalDescription(description),
      updatedAt: new Date(),
    };

    if (parentTopicId && parentTopicId.trim() !== "") {
      const owner = new ObjectId(userId);
      const current = await collection.findOne(
        { _id: new ObjectId(topicId), userId: owner },
        { projection: { parentTopicId: 1 } }
      );
      if (!current) {
        return { success: false, error: "Topic not found" };
      }
      // Checked only on a move, so a topic already stuck in a loop can still be edited.
      if (!isSameParent(parentTopicId, current.parentTopicId)) {
        if (isSelfParent(topicId, parentTopicId)) {
          return { success: false, error: SELF_PARENT_ERROR };
        }
        const parent = normalizeParentId(parentTopicId);
        // Only a 24-hex value can name a topic, so anything else needs no walk.
        if (
          /^[0-9a-f]{24}$/.test(parent) &&
          (await isInSubtree(
            (parentIds) =>
              collection
                .find(
                  { userId: owner, parentTopicId: { $in: idForms(parentIds) } } as any,
                  { projection: { _id: 1 } }
                )
                .toArray(),
            topicId,
            parent
          ))
        ) {
          return { success: false, error: SUBTREE_PARENT_ERROR };
        }
        updateData.parentTopicId = parent;
      }
    } else if (parentTopicId === "") {
      updateData.parentTopicId = null;
    }

    const subject = canonicalSubjectId(subjectId);
    if (subject) {
      updateData.subjectId = subject;
    } else if (subjectId === "") {
      updateData.subjectId = null;
    }

    const result = await collection.updateOne(
      { _id: new ObjectId(topicId), userId: new ObjectId(userId) },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      return { success: false, error: "Topic not found" };
    }

    revalidatePath("/topics");
    scheduleUserContentReindex(userId);
    return { success: true };
  } catch (error) {
    logError("action/updateTopic", error, { userId: logUserId });
    return { success: false, error: "Failed to update topic" };
  }
}

/** Best effort: a failed tombstone write is logged and never fails the delete. */
async function dismissCvKeys(userId: string, keys: unknown[]) {
  const unique = new Set(keys.filter((k): k is string => typeof k === "string" && k !== ""));
  for (const key of Array.from(unique)) {
    try {
      await addDismissedCvKey(userId, key);
    } catch (tombstoneError) {
      logError("action/deleteTopic", tombstoneError, { userId, step: "tombstone" });
    }
  }
}

// DELETE - Delete a topic
export async function deleteTopic(topicId: string) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (isJavaTopicsEnabled()) {
      try {
        const removed = await javaDeleteTopic(userId, topicId);
        // A Java build without the cascade sends only source/cvKey.
        const cvKeys = removed.cvKeys ?? (removed.source === "cv" ? [removed.cvKey] : []);
        await dismissCvKeys(userId, cvKeys);
        revalidatePath("/topics");
        scheduleUserContentReindex(userId);
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError && e.status === 404) {
            return { success: false, error: "Topic not found" };
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("topics");
    const owner = new ObjectId(userId);
    const rootId = new ObjectId(topicId);

    // Nothing is written unless the topic exists and belongs to this user.
    const root = await collection.findOne(
      { _id: rootId, userId: owner },
      { projection: { source: 1, cvKey: 1 } }
    );
    if (!root) {
      return { success: false, error: "Topic not found" };
    }

    const { ids, descendants } = await collectSubtree(
      (parentIds) =>
        collection
          .find(
            { userId: owner, parentTopicId: { $in: idForms(parentIds) } } as any,
            { projection: { source: 1, cvKey: 1 } }
          )
          .toArray(),
      rootId.toString()
    );
    const objectIds = ids.map((id) => new ObjectId(id));

    // Dependents go first: a partial failure leaves the topic in place to be deleted again.
    await collection.updateMany(
      { userId: owner, linkedTopics: { $in: objectIds } },
      { $pull: { linkedTopics: { $in: objectIds } } } as any
    );
    await db.collection("notes").deleteMany({ userId: owner, topicId: { $in: idForms(ids) } } as any);
    await db.collection("sharedTopics").updateMany(
      { sharedBy: owner, topicIds: { $in: objectIds } },
      { $pull: { topicIds: { $in: objectIds } } } as any
    );

    const result = await collection.deleteMany({ userId: owner, _id: { $in: objectIds } });
    if (result.deletedCount === 0) {
      return { success: false, error: "Topic not found" };
    }

    // CV-generated topics leave a tombstone so re-uploading a CV does not bring them back.
    await dismissCvKeys(
      userId,
      [root, ...descendants].map((t) => (t.source === "cv" ? t.cvKey : undefined))
    );

    revalidatePath("/topics");
    scheduleUserContentReindex(userId);
    return { success: true };
  } catch (error) {
    logError("action/deleteTopic", error, { userId: logUserId });
    return { success: false, error: "Failed to delete topic" };
  }
}

// LINK - Link a topic to another topic
export async function linkTopics(topicId: string, linkedTopicId: string) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    // Hex ids are case-insensitive, so normalise before comparing or using them.
    topicId = topicId.toLowerCase();
    linkedTopicId = linkedTopicId.toLowerCase();
    if (topicId === linkedTopicId) {
      return { success: false, error: "A topic cannot be linked to itself" };
    }

    if (isJavaTopicLinksEnabled()) {
      try {
        await javaLinkTopics(userId, topicId, linkedTopicId);
        revalidatePath("/topics");
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError && e.status === 404) return { success: false, error: "Topic not found" };
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("topics");

    // Verify both topics belong to the user
    const topic = await collection.findOne({
      _id: new ObjectId(topicId),
      userId: new ObjectId(userId),
    });
    const linkedTopic = await collection.findOne({
      _id: new ObjectId(linkedTopicId),
      userId: new ObjectId(userId),
    });

    if (!topic || !linkedTopic) {
      return { success: false, error: "Topic not found" };
    }

    // Add bidirectional link
    await collection.updateOne(
      { _id: new ObjectId(topicId), userId: new ObjectId(userId) },
      { $addToSet: { linkedTopics: new ObjectId(linkedTopicId) } }
    );

    await collection.updateOne(
      { _id: new ObjectId(linkedTopicId), userId: new ObjectId(userId) },
      { $addToSet: { linkedTopics: new ObjectId(topicId) } }
    );

    revalidatePath("/topics");
    return { success: true };
  } catch (error) {
    logError("action/linkTopics", error, { userId: logUserId });
    return { success: false, error: "Failed to link topics" };
  }
}

// UNLINK - Unlink a topic from another topic
export async function unlinkTopics(topicId: string, linkedTopicId: string) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    topicId = topicId.toLowerCase();
    linkedTopicId = linkedTopicId.toLowerCase();

    if (isJavaTopicLinksEnabled()) {
      try {
        await javaUnlinkTopics(userId, topicId, linkedTopicId);
        revalidatePath("/topics");
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) throw e;
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("topics");

    // Remove bidirectional link
    await collection.updateOne(
      { _id: new ObjectId(topicId), userId: new ObjectId(userId) },
      { $pull: { linkedTopics: new ObjectId(linkedTopicId) } } as any
    );

    await collection.updateOne(
      { _id: new ObjectId(linkedTopicId), userId: new ObjectId(userId) },
      { $pull: { linkedTopics: new ObjectId(topicId) } } as any
    );

    revalidatePath("/topics");
    return { success: true };
  } catch (error) {
    logError("action/unlinkTopics", error, { userId: logUserId });
    return { success: false, error: "Failed to unlink topics" };
  }
}

// ========== SUBJECT CRUD OPERATIONS ==========

// Java mode: mirror the Mongo path's trimming and color default here, so Java stores values as received.
function subjectFormInput(formData: FormData): SubjectInput {
  return {
    title: ((formData.get("title") as string) ?? "").trim(),
    description: ((formData.get("description") as string | null)?.trim() || ""),
    color: ((formData.get("color") as string | null)?.trim() || "#6366f1"),
  };
}

// CREATE - Add a new subject
export async function createSubject(formData: FormData) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (isJavaSubjectsEnabled()) {
      const title = formData.get("title") as string;
      if (!title || title.trim() === "") {
        return { success: false, error: "Title is required" };
      }
      try {
        const { id } = await javaCreateSubject(userId, subjectFormInput(formData));
        revalidatePath("/topics");
        return { success: true, id };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError && e.status === 400 && e.message === "Title is required") {
            return { success: false, error: "Title is required" };
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("subjects");

    const title = formData.get("title") as string;
    const description = formData.get("description") as string;
    const color = formData.get("color") as string;

    if (!title || title.trim() === "") {
      return { success: false, error: "Title is required" };
    }

    const newSubject: any = {
      title: title.trim(),
      description: description?.trim() || "",
      color: color?.trim() || "#6366f1", // Default indigo color
      userId: new ObjectId(userId),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await collection.insertOne(newSubject);
    revalidatePath("/topics");
    return { success: true, id: result.insertedId.toString() };
  } catch (error) {
    logError("action/createSubject", error, { userId: logUserId });
    return { success: false, error: "Failed to create subject" };
  }
}

// READ - Get all subjects
export async function getSubjects(): Promise<Subject[]> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return [];
    }

    if (isJavaSubjectsEnabled()) {
      try {
        return await javaListSubjects(userId);
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) logError("action/getSubjects", e, { userId, step: "java-fallback" });
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("subjects");

    const subjects = await collection
      .find({ userId: new ObjectId(userId) })
      .sort({ title: 1 })
      .toArray();

    return subjects.map((subject) => ({
      _id: subject._id.toString(),
      title: subject.title,
      description: subject.description || "",
      color: subject.color || "#6366f1",
      ...(subject.source === "cv" ? { source: "cv" as const } : {}),
      createdAt: subject.createdAt,
      updatedAt: subject.updatedAt,
    }));
  } catch (error) {
    logError("action/getSubjects", error, { userId: logUserId });
    return [];
  }
}

// READ - Get a single subject by ID
export async function getSubject(subjectId: string): Promise<Subject | null> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return null;
    }

    if (isJavaSubjectsEnabled()) {
      try {
        return await javaGetSubject(userId, subjectId);
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) logError("action/getSubject", e, { userId, step: "java-fallback" });
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("subjects");

    const subject = await collection.findOne({
      _id: new ObjectId(subjectId),
      userId: new ObjectId(userId),
    });

    if (!subject) {
      return null;
    }

    return {
      _id: subject._id.toString(),
      title: subject.title,
      description: subject.description || "",
      color: subject.color || "#6366f1",
      ...(subject.source === "cv" ? { source: "cv" as const } : {}),
      createdAt: subject.createdAt,
      updatedAt: subject.updatedAt,
    };
  } catch (error) {
    logError("action/getSubject", error, { userId: logUserId });
    return null;
  }
}

// UPDATE - Update a subject
export async function updateSubject(subjectId: string, formData: FormData) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (isJavaSubjectsEnabled()) {
      const title = formData.get("title") as string;
      if (!title || title.trim() === "") {
        return { success: false, error: "Title is required" };
      }
      try {
        await javaUpdateSubject(userId, subjectId, subjectFormInput(formData));
        revalidatePath("/topics");
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError) {
            if (e.status === 404) return { success: false, error: "Subject not found" };
            if (e.status === 400 && e.message === "Title is required") return { success: false, error: "Title is required" };
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("subjects");

    const title = formData.get("title") as string;
    const description = formData.get("description") as string;
    const color = formData.get("color") as string;

    if (!title || title.trim() === "") {
      return { success: false, error: "Title is required" };
    }

    const updateData: any = {
      title: title.trim(),
      description: description?.trim() || "",
      color: color?.trim() || "#6366f1",
      updatedAt: new Date(),
    };

    const result = await collection.updateOne(
      { _id: new ObjectId(subjectId), userId: new ObjectId(userId) },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      return { success: false, error: "Subject not found" };
    }

    revalidatePath("/topics");
    return { success: true };
  } catch (error) {
    logError("action/updateSubject", error, { userId: logUserId });
    return { success: false, error: "Failed to update subject" };
  }
}

// DELETE - Delete a subject
export async function deleteSubject(subjectId: string) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    // Ids that are not 24-hex take the Mongo path (nothing is sent): it unsets matching topics first and then
    // fails on the invalid ObjectId, which Java cannot reproduce byte-for-byte.
    if (isJavaSubjectsEnabled() && /^[0-9a-fA-F]{24}$/.test(subjectId)) {
      try {
        await javaDeleteSubject(userId, subjectId);
        revalidatePath("/topics");
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError && e.status === 404) return { success: false, error: "Subject not found" };
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const subjectsCollection = db.collection("subjects");
    const topicsCollection = db.collection("topics");

    // Remove subjectId from all topics that reference this subject
    await topicsCollection.updateMany(
      {
        userId: new ObjectId(userId),
        subjectId: subjectId,
      },
      { $unset: { subjectId: "" } }
    );

    const result = await subjectsCollection.deleteOne({
      _id: new ObjectId(subjectId),
      userId: new ObjectId(userId),
    });

    if (result.deletedCount === 0) {
      return { success: false, error: "Subject not found" };
    }

    revalidatePath("/topics");
    return { success: true };
  } catch (error) {
    logError("action/deleteSubject", error, { userId: logUserId });
    return { success: false, error: "Failed to delete subject" };
  }
}

// ========== TOPIC SHARING OPERATIONS ==========

export interface SharedTopic {
  _id?: string;
  sharedBy: string; // User ID who shared
  sharedByName?: string; // Name of user who shared
  sharedWith: string[]; // Array of user IDs
  sharedWithNames?: { [userId: string]: string }; // Map of userId to name
  topicIds: string[]; // Array of topic IDs that were shared
  topics?: Topic[]; // Populated topic data
  createdAt?: Date;
}

// SHARE - Share topics with other users (only friends)
export async function shareTopics(topicIds: string[], sharedWithUserIds: string[]) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (!topicIds || topicIds.length === 0) {
      return { success: false, error: "Please select at least one topic to share" };
    }

    if (!sharedWithUserIds || sharedWithUserIds.length === 0) {
      return { success: false, error: "Please select at least one user to share with" };
    }

    // Canonical unique ids; only these are used from here on
    const uniqueTopicIds = normalizeShareIds(topicIds);
    if (!uniqueTopicIds) {
      return { success: false, error: "Some topics not found or you don't have permission" };
    }
    const recipientIds = normalizeShareIds(sharedWithUserIds);
    if (!recipientIds) {
      return { success: false, error: "Some users not found" };
    }

    // Prevent sharing with yourself
    if (recipientIds.includes(userId.toLowerCase())) {
      return { success: false, error: "You cannot share topics with yourself" };
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const topicsCollection = db.collection("topics");
    const usersCollection = db.collection("users");
    const sharedTopicsCollection = db.collection("sharedTopics");
    const friendRequestsCollection = db.collection("friendRequests");

    // Verify all recipients are friends
    const friendships = await friendRequestsCollection
      .find({
        $or: [
          { from: new ObjectId(userId), to: { $in: recipientIds.map((id) => new ObjectId(id)) }, status: "accepted" },
          { to: new ObjectId(userId), from: { $in: recipientIds.map((id) => new ObjectId(id)) }, status: "accepted" },
        ],
      })
      .toArray();

    const friendIds = new Set(
      friendships.map((f) =>
        f.from.toString() === userId ? f.to.toString() : f.from.toString()
      )
    );

    const nonFriendIds = recipientIds.filter((id) => !friendIds.has(id));
    if (nonFriendIds.length > 0) {
      return { success: false, error: "You can only share topics with your friends" };
    }

    // Verify all topics belong to the current user
    const topics = await topicsCollection
      .find({
        _id: { $in: uniqueTopicIds.map((id) => new ObjectId(id)) },
        userId: new ObjectId(userId),
      })
      .toArray();

    if (topics.length !== uniqueTopicIds.length) {
      return { success: false, error: "Some topics not found or you don't have permission" };
    }

    // Verify all users exist
    const sharedWithUsers = await usersCollection
      .find({
        _id: { $in: recipientIds.map((id) => new ObjectId(id)) },
      })
      .toArray();

    if (sharedWithUsers.length !== recipientIds.length || sharedWithUsers.some(isDeleting)) {
      return { success: false, error: "Some users not found" };
    }

    // Get sharer info
    const sharer = await usersCollection.findOne({ _id: new ObjectId(userId) });
    const sharedByName = sharer ? publicDisplayName(sharer) : "Unknown";

    // Create shared topic entries for each recipient
    const sharedWithNames: { [userId: string]: string } = {};
    sharedWithUsers.forEach((user) => {
      sharedWithNames[user._id.toString()] = publicDisplayName(user);
    });

    await ensureShareIndexes(db);

    // One atomic upsert per recipient: the union happens in the database, so
    // concurrent shares cannot drop each other's topics. $literal stops a name
    // starting with "$" being read as a field path.
    const sharePromises = recipientIds.map((recipientId) =>
      sharedTopicsCollection.updateOne(
        { sharedBy: new ObjectId(userId), sharedWith: new ObjectId(recipientId) },
        [
          {
            $set: {
              topicIds: { $setUnion: [{ $ifNull: ["$topicIds", []] }, uniqueTopicIds.map((id) => new ObjectId(id))] },
              sharedByName: { $ifNull: ["$sharedByName", { $literal: sharedByName }] },
              createdAt: { $ifNull: ["$createdAt", "$$NOW"] },
              updatedAt: "$$NOW",
            },
          },
        ],
        { upsert: true }
      )
    );

    await Promise.all(sharePromises);

    // Send email notifications to recipients
    const topicTitles = topics.map((t) => t.title);
    const emailPromises = sharedWithUsers.map(async (user) => {
      try {
        await sendTopicSharedEmail(
          user.email,
          publicDisplayName(user),
          sharedByName,
          topicTitles
        );
      } catch (error) {
        logError("action/shareTopics", error, { operation: "shareTopicsEmail", userId: logUserId });
      }
    });
    
    // Don't wait for emails to complete - send in background
    Promise.all(emailPromises).catch((error) =>
      logError("action/shareTopics", error, { operation: "shareTopicsEmails" })
    );

    revalidatePath("/topics");
    return { success: true };
  } catch (error) {
    logError("action/shareTopics", error, { userId: logUserId });
    return { success: false, error: "Failed to share topics" };
  }
}

// GET SHARED TOPICS - Get topics shared with current user (only from friends)
export async function getSharedTopics(): Promise<SharedTopic[]> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return [];
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const sharedTopicsCollection = db.collection("sharedTopics");
    const topicsCollection = db.collection("topics");
    const usersCollection = db.collection("users");
    const friendRequestsCollection = db.collection("friendRequests");

    // Get all friends
    const friendships = await friendRequestsCollection
      .find({
        $or: [
          { from: new ObjectId(userId), status: "accepted" },
          { to: new ObjectId(userId), status: "accepted" },
        ],
      })
      .toArray();

    const friendIds = friendships.map((f) =>
      f.from.toString() === userId ? f.to.toString() : f.from.toString()
    );

    if (friendIds.length === 0) {
      return [];
    }

    // Find all shares where current user is the recipient AND sharer is a friend
    const sharedTopics = await sharedTopicsCollection
      .find({
        sharedWith: new ObjectId(userId),
        sharedBy: { $in: friendIds.map((id) => new ObjectId(id)) },
      })
      .sort({ createdAt: -1 })
      .toArray();

    // Leave out what someone shared whose account is being deleted
    const sharers = await usersCollection
      .find({ _id: { $in: sharedTopics.map((share) => share.sharedBy) } }, { projection: { deletingAt: 1 } })
      .toArray();
    const closedIds = new Set(sharers.filter(isDeleting).map((sharer) => sharer._id.toString()));

    // Populate topic data and sharer info
    const populatedShares = await Promise.all(
      sharedTopics.filter((share) => !closedIds.has(share.sharedBy.toString())).map(async (share) => {
        // Get topic data
        const topicIds = (share.topicIds || []).map((id: ObjectId) => id.toString());
        const topics = await topicsCollection
          .find({
            _id: { $in: share.topicIds || [] },
          })
          .toArray();

        const topicData = topics.map((topic) => ({
          _id: topic._id.toString(),
          title: topic.title,
          description: topic.description || "",
          linkedTopics: (topic.linkedTopics || []).map((id: ObjectId) => id.toString()),
          parentTopicId: topic.parentTopicId?.toString(),
          createdAt: topic.createdAt,
          updatedAt: topic.updatedAt,
        }));

        return {
          _id: share._id.toString(),
          sharedBy: share.sharedBy.toString(),
          sharedByName: sanitizeStoredName(share.sharedByName) || "Unknown",
          sharedWith: [share.sharedWith.toString()],
          topicIds,
          topics: topicData,
          createdAt: share.createdAt,
        };
      })
    );

    return populatedShares;
  } catch (error) {
    logError("action/getSharedTopics", error, { userId: logUserId });
    return [];
  }
}

// GET SHARED TOPICS BY ME - Get topics I've shared
export async function getSharedTopicsByMe(): Promise<SharedTopic[]> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return [];
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const sharedTopicsCollection = db.collection("sharedTopics");
    const topicsCollection = db.collection("topics");
    const usersCollection = db.collection("users");

    // Find all shares where current user is the sharer
    const sharedTopics = await sharedTopicsCollection
      .find({
        sharedBy: new ObjectId(userId),
      })
      .sort({ createdAt: -1 })
      .toArray();

    // Populate topic data and recipient info
    const populatedShares = await Promise.all(
      sharedTopics.map(async (share) => {
        // Get topic data
        const topics = await topicsCollection
          .find({
            _id: { $in: share.topicIds || [] },
          })
          .toArray();

        const topicData = topics.map((topic) => ({
          _id: topic._id.toString(),
          title: topic.title,
          description: topic.description || "",
          linkedTopics: (topic.linkedTopics || []).map((id: ObjectId) => id.toString()),
          parentTopicId: topic.parentTopicId?.toString(),
          createdAt: topic.createdAt,
          updatedAt: topic.updatedAt,
        }));

        // Get recipient info
        const recipient = await usersCollection.findOne({ _id: share.sharedWith });
        const recipientName = recipient ? publicDisplayName(recipient) : "Unknown";

        return {
          _id: share._id.toString(),
          sharedBy: share.sharedBy.toString(),
          sharedByName: sanitizeStoredName(share.sharedByName) || "Unknown",
          sharedWith: [share.sharedWith.toString()],
          sharedWithNames: { [share.sharedWith.toString()]: recipientName },
          topicIds: (share.topicIds || []).map((id: ObjectId) => id.toString()),
          topics: topicData,
          createdAt: share.createdAt,
        };
      })
    );

    return populatedShares;
  } catch (error) {
    logError("action/getSharedTopicsByMe", error, { userId: logUserId });
    return [];
  }
}

// ========== NOTES CRUD OPERATIONS ==========

export interface Note {
  _id?: string;
  title: string;
  content: string;
  summary?: string;
  transcription?: string;
  topicId?: string;
  userId?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

// Java mode: mirror the Mongo path's trimming here (JS trim differs from Java's), so Java stores values as received.
function noteFormInput(formData: FormData, forUpdate: boolean): NoteInput {
  const text = (k: string) => ((formData.get(k) as string | null)?.trim() || "");
  const topicId = ((formData.get("topicId") as string | null) ?? "").trim();
  const input: NoteInput = {
    title: ((formData.get("title") as string) ?? "").trim(),
    content: text("content"),
    summary: text("summary"),
  };
  if (!forUpdate) input.transcription = text("transcription");
  if (forUpdate) input.topicId = topicId !== "" ? topicId : null;
  else if (topicId !== "") input.topicId = topicId;
  return input;
}

// CREATE - Add a new note
export async function createNote(formData: FormData) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    // Same per-field rule as Java, for both backends. A blank title is reported first, below.
    const input = noteFormInput(formData, false);
    if (input.title && [input.title, input.content, input.summary, input.transcription].some(isNoteFieldTooLarge)) {
      return { success: false, error: NOTE_TOO_LARGE };
    }

    if (isJavaNotesEnabled()) {
      const title = formData.get("title") as string;
      if (!title || title.trim() === "") {
        return { success: false, error: "Title is required" };
      }
      try {
        const { id } = await javaCreateNote(userId, input);
        revalidatePath("/audio-notes");
        scheduleUserContentReindex(userId);
        return { success: true, id };
      } catch (e) {
        // Nothing was sent: safe to use Mongo. Anything else may have reached Java: no fallback.
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError && e.status === 400 && e.message === "Title is required") {
            return { success: false, error: "Title is required" };
          }
          if (e instanceof JavaApiHttpError && e.status === 400 && e.message === NOTE_TOO_LARGE) {
            return { success: false, error: NOTE_TOO_LARGE };
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("notes");

    const title = formData.get("title") as string;
    const content = formData.get("content") as string;
    const summary = formData.get("summary") as string;
    const transcription = formData.get("transcription") as string;
    const topicId = formData.get("topicId") as string;

    if (!title || title.trim() === "") {
      return { success: false, error: "Title is required" };
    }

    const newNote: any = {
      title: title.trim(),
      content: content?.trim() || "",
      summary: summary?.trim() || "",
      transcription: transcription?.trim() || "",
      userId: new ObjectId(userId),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (topicId && topicId.trim() !== "") {
      newNote.topicId = topicId.trim();
    }

    const result = await collection.insertOne(newNote);
    revalidatePath("/audio-notes");
    scheduleUserContentReindex(userId);
    return { success: true, id: result.insertedId.toString() };
  } catch (error) {
    logError("action/createNote", error, { userId: logUserId });
    return { success: false, error: "Failed to create note" };
  }
}

// READ - Get all notes
export async function getNotes(): Promise<Note[]> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return [];
    }

    if (isJavaNotesEnabled()) {
      try {
        return await javaListNotes(userId);
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) logError("action/getNotes", e, { userId, step: "java-fallback" });
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    await ensureAppIndexes(db);
    const collection = db.collection("notes");

    const notes = await collection
      .find({ userId: new ObjectId(userId) })
      .sort({ createdAt: -1 })
      .toArray();

    return notes.map((note) => ({
      _id: note._id.toString(),
      title: note.title,
      content: note.content || "",
      summary: note.summary || "",
      transcription: note.transcription || "",
      topicId: note.topicId?.toString(),
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
    }));
  } catch (error) {
    logError("action/getNotes", error, { userId: logUserId });
    return [];
  }
}

// READ - Get a single note by ID
export async function getNote(noteId: string): Promise<Note | null> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return null;
    }

    if (isJavaNotesEnabled()) {
      try {
        return await javaGetNote(userId, noteId);
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) logError("action/getNote", e, { userId, step: "java-fallback" });
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("notes");

    const note = await collection.findOne({
      _id: new ObjectId(noteId),
      userId: new ObjectId(userId),
    });

    if (!note) {
      return null;
    }

    return {
      _id: note._id.toString(),
      title: note.title,
      content: note.content || "",
      summary: note.summary || "",
      transcription: note.transcription || "",
      topicId: note.topicId?.toString(),
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
    };
  } catch (error) {
    logError("action/getNote", error, { userId: logUserId });
    return null;
  }
}

// UPDATE - Update a note
export async function updateNote(noteId: string, formData: FormData) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    const input = noteFormInput(formData, true);
    if (input.title && [input.title, input.content, input.summary].some(isNoteFieldTooLarge)) {
      return { success: false, error: NOTE_TOO_LARGE };
    }

    if (isJavaNotesEnabled()) {
      const title = formData.get("title") as string;
      if (!title || title.trim() === "") {
        return { success: false, error: "Title is required" };
      }
      try {
        await javaUpdateNote(userId, noteId, input);
        revalidatePath("/audio-notes");
        scheduleUserContentReindex(userId);
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError) {
            if (e.status === 404) return { success: false, error: "Note not found" };
            if (e.status === 400 && e.message === "Title is required") {
              return { success: false, error: "Title is required" };
            }
            if (e.status === 400 && e.message === NOTE_TOO_LARGE) {
              return { success: false, error: NOTE_TOO_LARGE };
            }
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("notes");

    const title = formData.get("title") as string;
    const content = formData.get("content") as string;
    const summary = formData.get("summary") as string;
    const topicId = formData.get("topicId") as string;

    if (!title || title.trim() === "") {
      return { success: false, error: "Title is required" };
    }

    const updateData: any = {
      title: title.trim(),
      content: content?.trim() || "",
      summary: summary?.trim() || "",
      updatedAt: new Date(),
    };

    if (topicId && topicId.trim() !== "") {
      updateData.topicId = topicId.trim();
    } else {
      updateData.topicId = null;
    }

    const result = await collection.updateOne(
      { _id: new ObjectId(noteId), userId: new ObjectId(userId) },
      { $set: updateData }
    );

    if (result.matchedCount === 0) {
      return { success: false, error: "Note not found" };
    }

    revalidatePath("/audio-notes");
    scheduleUserContentReindex(userId);
    return { success: true };
  } catch (error) {
    logError("action/updateNote", error, { userId: logUserId });
    return { success: false, error: "Failed to update note" };
  }
}

// DELETE - Delete a note
export async function deleteNote(noteId: string) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    if (isJavaNotesEnabled()) {
      try {
        await javaDeleteNote(userId, noteId);
        revalidatePath("/audio-notes");
        scheduleUserContentReindex(userId);
        return { success: true };
      } catch (e) {
        if (!(e instanceof JavaApiNotSent)) {
          if (e instanceof JavaApiHttpError && e.status === 404) {
            return { success: false, error: "Note not found" };
          }
          throw e;
        }
      }
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const collection = db.collection("notes");

    const result = await collection.deleteOne({
      _id: new ObjectId(noteId),
      userId: new ObjectId(userId),
    });

    if (result.deletedCount === 0) {
      return { success: false, error: "Note not found" };
    }

    revalidatePath("/audio-notes");
    scheduleUserContentReindex(userId);
    return { success: true };
  } catch (error) {
    logError("action/deleteNote", error, { userId: logUserId });
    return { success: false, error: "Failed to delete note" };
  }
}

// ========== FRIEND REQUEST OPERATIONS ==========

export interface FriendRequest {
  _id?: string;
  from: string; // User ID who sent the request
  fromName?: string; // Name of user who sent the request
  to: string; // User ID who received the request
  toName?: string; // Name of user who received the request
  status: "pending" | "accepted" | "rejected";
  createdAt?: Date;
  updatedAt?: Date;
}

export interface Friend {
  _id: string;
  maskedEmail: string;
  name: string;
  friendshipId: string; // ID of the friend request document
}

// SEND FRIEND REQUEST - Send a friend request to another user
export async function sendFriendRequest(toUserId: string) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    toUserId = toUserId.toLowerCase();
    if (userId.toLowerCase() === toUserId) {
      return { success: false, error: "You cannot send a friend request to yourself" };
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();

    const result = await createPendingFriendRequest(db, userId, toUserId);
    switch (result.code) {
      case "self":
        return { success: false, error: "You cannot send a friend request to yourself" };
      case "user_not_found":
        return { success: false, error: "User not found" };
      case "already_friends":
        return { success: false, error: "You are already friends with this user" };
      case "pending_sent":
        return { success: false, error: "Friend request already sent" };
      case "pending_received":
        return { success: false, error: "This user has already sent you a friend request" };
    }
    const { fromUser, toUser } = result as { fromUser: any; toUser: any };

    // Send email notification to recipient (in background)
    sendFriendRequestEmail(
      toUser.email,
      publicDisplayName(toUser),
      publicDisplayName(fromUser)
    ).catch((error) => {
      logError("action/sendFriendRequest", error, { userId: logUserId, operation: "sendEmail" });
    });

    revalidatePath("/friends");
    return { success: true };
  } catch (error) {
    logError("action/sendFriendRequest", error, { userId: logUserId });
    return { success: false, error: "Failed to send friend request" };
  }
}

// ACCEPT FRIEND REQUEST - Accept a friend request
export async function acceptFriendRequest(requestId: string) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const friendRequestsCollection = db.collection("friendRequests");

    // Find the request where current user is the recipient
    const request = await friendRequestsCollection.findOne({
      _id: new ObjectId(requestId),
      to: new ObjectId(userId),
      status: "pending",
    });

    if (!request) {
      return { success: false, error: "Friend request not found or already processed" };
    }

    // A stored self request must not become a self friendship; it can still be rejected.
    if (String(request.from).toLowerCase() === String(request.to).toLowerCase()) {
      return { success: false, error: "You cannot accept a friend request from yourself" };
    }

    // Update request status to accepted
    await friendRequestsCollection.updateOne(
      { _id: new ObjectId(requestId) },
      {
        $set: {
          status: "accepted",
          updatedAt: new Date(),
        },
      }
    );

    revalidatePath("/friends");
    return { success: true };
  } catch (error) {
    logError("action/acceptFriendRequest", error, { userId: logUserId });
    return { success: false, error: "Failed to accept friend request" };
  }
}

// REJECT FRIEND REQUEST - Reject a friend request
export async function rejectFriendRequest(requestId: string) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const friendRequestsCollection = db.collection("friendRequests");

    // Find the request where current user is the recipient
    const request = await friendRequestsCollection.findOne({
      _id: new ObjectId(requestId),
      to: new ObjectId(userId),
      status: "pending",
    });

    if (!request) {
      return { success: false, error: "Friend request not found or already processed" };
    }

    // Update request status to rejected
    await friendRequestsCollection.updateOne(
      { _id: new ObjectId(requestId) },
      {
        $set: {
          status: "rejected",
          updatedAt: new Date(),
        },
      }
    );

    revalidatePath("/friends");
    return { success: true };
  } catch (error) {
    logError("action/rejectFriendRequest", error, { userId: logUserId });
    return { success: false, error: "Failed to reject friend request" };
  }
}

// REMOVE FRIEND - Remove a friend (delete the friendship)
export async function removeFriend(friendId: string) {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { success: false, error: "Unauthorized" };
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const friendRequestsCollection = db.collection("friendRequests");

    // Find the friendship (either direction)
    const friendship = await friendRequestsCollection.findOne({
      $or: [
        { from: new ObjectId(userId), to: new ObjectId(friendId), status: "accepted" },
        { from: new ObjectId(friendId), to: new ObjectId(userId), status: "accepted" },
      ],
    });

    if (!friendship) {
      return { success: false, error: "Friendship not found" };
    }

    // Delete the friendship
    await friendRequestsCollection.deleteOne({ _id: friendship._id });

    // Also remove any shared topics between these users
    const sharedTopicsCollection = db.collection("sharedTopics");
    await sharedTopicsCollection.deleteMany({
      $or: [
        { sharedBy: new ObjectId(userId), sharedWith: new ObjectId(friendId) },
        { sharedBy: new ObjectId(friendId), sharedWith: new ObjectId(userId) },
      ],
    });

    revalidatePath("/friends");
    return { success: true };
  } catch (error) {
    logError("action/removeFriend", error, { userId: logUserId });
    return { success: false, error: "Failed to remove friend" };
  }
}

// GET FRIENDS - Get all friends of current user
export async function getFriends(): Promise<Friend[]> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return [];
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const friendRequestsCollection = db.collection("friendRequests");
    const usersCollection = db.collection("users");

    // Find all accepted friend requests where user is involved
    const friendships = await friendRequestsCollection
      .find({
        $or: [
          { from: new ObjectId(userId), status: "accepted" },
          { to: new ObjectId(userId), status: "accepted" },
        ],
      })
      .toArray();

    // Get friend user IDs
    const friendIds = friendships.map((friendship) => {
      if (friendship.from.toString() === userId) {
        return friendship.to.toString();
      }
      return friendship.from.toString();
    });

    if (friendIds.length === 0) {
      return [];
    }

    // Get friend user details
    const friends = await usersCollection
      .find({
        _id: { $in: friendIds.map((id) => new ObjectId(id)) },
      })
      .toArray();

    // Map to Friend interface
    return friends.filter((friend) => !isDeleting(friend)).map((friend) => {
      const friendship = friendships.find(
        (f) =>
          f.from.toString() === friend._id.toString() ||
          f.to.toString() === friend._id.toString()
      );
      return {
        ...toPublicUser(friend),
        friendshipId: friendship?._id.toString() || "",
      };
    });
  } catch (error) {
    logError("action/getFriends", error, { userId: logUserId });
    return [];
  }
}

// GET PENDING FRIEND REQUESTS - Get pending requests sent to and received by current user
export async function getPendingFriendRequests(): Promise<{
  sent: FriendRequest[];
  received: FriendRequest[];
}> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return { sent: [], received: [] };
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const friendRequestsCollection = db.collection("friendRequests");

    // Get requests sent by current user
    const sentRequests = await friendRequestsCollection
      .find({
        from: new ObjectId(userId),
        status: "pending",
      })
      .sort({ createdAt: -1 })
      .toArray();

    // Get requests received by current user
    const receivedRequests = await friendRequestsCollection
      .find({
        to: new ObjectId(userId),
        status: "pending",
      })
      .sort({ createdAt: -1 })
      .toArray();

    return {
      sent: sentRequests.map((req) => ({
        _id: req._id.toString(),
        from: req.from.toString(),
        fromName: sanitizeStoredName(req.fromName),
        to: req.to.toString(),
        toName: sanitizeStoredName(req.toName),
        status: req.status,
        createdAt: req.createdAt,
        updatedAt: req.updatedAt,
      })),
      received: receivedRequests.map((req) => ({
        _id: req._id.toString(),
        from: req.from.toString(),
        fromName: sanitizeStoredName(req.fromName),
        to: req.to.toString(),
        toName: sanitizeStoredName(req.toName),
        status: req.status,
        createdAt: req.createdAt,
        updatedAt: req.updatedAt,
      })),
    };
  } catch (error) {
    logError("action/getPendingFriendRequests", error, { userId: logUserId });
    return { sent: [], received: [] };
  }
}

// SEARCH USERS - Search for users by name substring or exact full email (for sending friend requests).
// Partial email matches are intentionally unsupported so the search cannot enumerate addresses.
export async function searchUsers(query: string): Promise<User[]> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return [];
    }

    const trimmed = typeof query === "string" ? query.trim() : "";
    if (trimmed.length < 2) {
      return [];
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const usersCollection = db.collection("users");

    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const users = await usersCollection
      .find({
        _id: { $ne: new ObjectId(userId) },
        $or: [
          // Name substring; stored names containing "@" (email-shaped) are never matched
          { $and: [{ name: { $regex: escaped, $options: "i" } }, { name: { $not: /@/ } }] },
          // Exact full email, case-insensitive
          { email: { $regex: `^${escaped}$`, $options: "i" } },
        ],
      })
      .limit(10)
      .toArray();

    return users.filter((user) => !isDeleting(user)).map((user) => toPublicUser(user));
  } catch (error) {
    logError("action/searchUsers", error, { userId: logUserId });
    return [];
  }
}

// ========== ADMIN OPERATIONS ==========

// Env admins come from ADMIN_EMAIL (see lib/admin/adminEmails.ts): no default,
// verified email required. Users with isAdmin: true are admins regardless.
let warnedNoAdmin = false;

// Check if current user is an admin
export async function isCurrentUserAdmin(): Promise<boolean> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) {
      return false;
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const usersCollection = db.collection("users");

    const user = await usersCollection.findOne({ _id: new ObjectId(userId) });
    if (!user) {
      return false;
    }

    // Check if user is admin by (verified) email or isAdmin flag
    const isAdmin = isEnvAdminUser(user) || user.isAdmin === true;
    if (!isAdmin && !warnedNoAdmin && getAdminEmails().length === 0) {
      warnedNoAdmin = true; // set first so it runs at most once per process
      try {
        if ((await usersCollection.countDocuments({ isAdmin: true })) === 0) {
          logger.warn(
            "action/isCurrentUserAdmin",
            "No admin exists: set ADMIN_EMAIL or isAdmin in the users collection"
          );
        }
      } catch {
        // best-effort warning only
      }
    }
    return isAdmin;
  } catch (error) {
    logError("action/isCurrentUserAdmin", error, { userId: logUserId });
    return false;
  }
}

// Admin user interface with more details
export interface AdminUser {
  _id: string;
  email: string;
  name: string;
  provider?: string;
  emailVerified?: boolean;
  createdAt?: Date;
  lastLoginAt?: Date;
  isAdmin?: boolean;
  /** Derived, not stored: admin because the email matches ADMIN_EMAIL. */
  isEnvAdmin?: boolean;
  topicsCount?: number;
  notesCount?: number;
  tasksCount?: number;
}

// Get all users for admin (with stats)
export async function getAllUsersForAdmin(): Promise<AdminUser[]> {
  try {
    const isAdmin = await isCurrentUserAdmin();
    if (!isAdmin) {
      logger.info("action/getAllUsersForAdmin", "User is not an admin, returning empty array");
      return [];
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    await ensureAppIndexes(db);
    const usersCollection = db.collection("users");
    const topicsCollection = db.collection("topics");
    const notesCollection = db.collection("notes");
    const tasksCollection = db.collection("tasks");

    const users = await usersCollection
      .find({})
      .sort({ createdAt: -1 })
      .toArray();

    // Three grouped aggregations instead of three counts per user.
    const ids = users.map((u) => u._id);
    const toMap = (rows: { _id: unknown; n: number }[]) =>
      new Map(rows.map((r) => [String(r._id), r.n]));
    const [topicRows, noteRows, taskRows] = await Promise.all([
      topicsCollection
        .aggregate<{ _id: unknown; n: number }>([
          { $match: { userId: { $in: ids } } },
          { $group: { _id: "$userId", n: { $sum: 1 } } },
        ])
        .toArray(),
      notesCollection
        .aggregate<{ _id: unknown; n: number }>([
          { $match: { userId: { $in: ids } } },
          { $group: { _id: "$userId", n: { $sum: 1 } } },
        ])
        .toArray(),
      // A task counts once for each of its userId / createdBy owners.
      tasksCollection
        .aggregate<{ _id: unknown; n: number }>([
          { $match: { $or: [{ userId: { $in: ids } }, { createdBy: { $in: ids } }] } },
          { $project: { owners: { $setUnion: [["$userId"], ["$createdBy"]] } } },
          { $unwind: "$owners" },
          { $match: { owners: { $in: ids } } },
          { $group: { _id: "$owners", n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const topicCounts = toMap(topicRows);
    const noteCounts = toMap(noteRows);
    const taskCounts = toMap(taskRows);

    const usersWithStats = users.map((user) => {
      const isEnvAdmin = isEnvAdminUser(user);
      const key = user._id.toString();
      return {
        _id: key,
        email: user.email,
        name: user.name || user.email,
        provider: user.provider,
        emailVerified: user.emailVerified,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
        isAdmin: isEnvAdmin || user.isAdmin === true,
        isEnvAdmin,
        topicsCount: topicCounts.get(key) ?? 0,
        notesCount: noteCounts.get(key) ?? 0,
        tasksCount: taskCounts.get(key) ?? 0,
      };
    });

    return usersWithStats;
  } catch (error) {
    logError("action/getAllUsersForAdmin", error);
    return [];
  }
}

// Get admin dashboard stats
export async function getAdminStats(): Promise<{
  totalUsers: number;
  verifiedUsers: number;
  totalTopics: number;
  totalNotes: number;
  totalTasks: number;
  recentUsers: AdminUser[];
}> {
  try {
    const isAdmin = await isCurrentUserAdmin();
    if (!isAdmin) {
      return {
        totalUsers: 0,
        verifiedUsers: 0,
        totalTopics: 0,
        totalNotes: 0,
        totalTasks: 0,
        recentUsers: [],
      };
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const usersCollection = db.collection("users");
    const topicsCollection = db.collection("topics");
    const notesCollection = db.collection("notes");
    const tasksCollection = db.collection("tasks");

    const [totalUsers, verifiedUsers, totalTopics, totalNotes, totalTasks, recentUsersData] = await Promise.all([
      usersCollection.countDocuments({}),
      usersCollection.countDocuments({ emailVerified: true }),
      topicsCollection.countDocuments({}),
      notesCollection.countDocuments({}),
      tasksCollection.countDocuments({}),
      usersCollection.find({}).sort({ createdAt: -1 }).limit(5).toArray(),
    ]);

    const recentUsers: AdminUser[] = recentUsersData.map((user) => ({
      _id: user._id.toString(),
      email: user.email,
      name: user.name || user.email,
      provider: user.provider,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
      isAdmin: isEnvAdminUser(user) || user.isAdmin === true,
      isEnvAdmin: isEnvAdminUser(user),
    }));

    return {
      totalUsers,
      verifiedUsers,
      totalTopics,
      totalNotes,
      totalTasks,
      recentUsers,
    };
  } catch (error) {
    logError("action/getAdminStats", error);
    return {
      totalUsers: 0,
      verifiedUsers: 0,
      totalTopics: 0,
      totalNotes: 0,
      totalTasks: 0,
      recentUsers: [],
    };
  }
}

// Grant or remove admin access. Removal is refused for the caller themself,
// for env-configured admins (a verified ADMIN_EMAIL match keeps them admin regardless) and for
// the last remaining admin. The last-admin check is not atomic: two admins
// removing each other at the same moment could both pass it. Accepted.
export async function setUserAdmin(
  targetUserId: string,
  makeAdmin: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const isAdmin = await isCurrentUserAdmin();
    if (!isAdmin) {
      return { success: false, error: "Unauthorized" };
    }

    if (typeof targetUserId !== "string" || !ObjectId.isValid(targetUserId)) {
      return { success: false, error: "User not found" };
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const usersCollection = db.collection("users");

    targetUserId = targetUserId.toLowerCase();
    const targetId = new ObjectId(targetUserId);
    const targetUser = await usersCollection.findOne({ _id: targetId });
    if (!targetUser || isDeleting(targetUser)) {
      return { success: false, error: "User not found" };
    }

    if (!makeAdmin) {
      if (isEnvAdminUser(targetUser)) {
        return {
          success: false,
          error: "This user is an admin through the ADMIN_EMAIL setting and can't be changed here.",
        };
      }

      const callerId = await getCurrentUserId();
      if (callerId && callerId.toLowerCase() === targetUserId) {
        return {
          success: false,
          error: "You can't remove your own admin access. Ask another admin.",
        };
      }

      if ((await countOtherAdmins(usersCollection, targetId)) === 0) {
        return { success: false, error: "You can't remove the last admin." };
      }
    }

    await usersCollection.updateOne(
      { _id: targetId },
      { $set: { isAdmin: makeAdmin, updatedAt: new Date() } }
    );

    revalidatePath("/admin", "layout");
    return { success: true };
  } catch (error) {
    logError("action/setUserAdmin", error);
    return { success: false, error: "Failed to update admin status" };
  }
}

// ========== PASSWORD RESET OPERATIONS ==========

// REQUEST PASSWORD RESET - Generate a reset token for a user
export async function requestPasswordReset(email: string) {
  try {
    if (typeof email !== "string" || email.trim() === "") {
      return { success: false, error: "Email is required" };
    }

    const parsed = parseSingleEmail(email);
    if (!parsed) return { success: false, error: INVALID_EMAIL };
    if (!(await withinMailLimits("reset", parsed))) return { success: false, error: RESEND_RATE_LIMITED };

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const usersCollection = db.collection("users");
    const passwordResetsCollection = db.collection("passwordResets");

    // Find user by email
    const user = await usersCollection.findOne({
      email: parsed.toLowerCase(),
    });

    // Always return success to prevent email enumeration
    // In production, you would send an email here
    if (!user || isDeleting(user)) {
      return { success: false, message: "If an account exists with this email, a password reset link has been sent." };
    }

    // Generate a secure random token
    const resetToken = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 3600000); // 1 hour from now

    // Store reset token
    await passwordResetsCollection.insertOne({
      userId: user._id,
      token: resetToken,
      expiresAt,
      createdAt: new Date(),
      used: false,
    });

    // Send email with reset link
    const resetUrl = `${process.env.NEXTAUTH_URL || "http://localhost:3000"}/reset-password?token=${resetToken}`;
    
    try {
      const emailSent = await sendPasswordResetEmail(
        user.email,
        resetUrl,
        resetToken
      );

      if (!emailSent) {
        logger.error("action/requestPasswordReset", "Failed to send password reset email", { provider: "smtp" });
        // Still return success to prevent email enumeration
        return {
          success: true,
          message: "If an account exists with this email, a password reset link has been sent.",
        };
      }
    } catch (error) {
      logError("action/requestPasswordReset", error);
      // Still return success to prevent email enumeration
      return {
        success: true,
        message: "If an account exists with this email, a password reset link has been sent.",
      };
    }

    return {
      success: true,
      message: "Password reset link has been sent to your email address.",
    };
  } catch (error) {
    logError("action/requestPasswordReset", error);
    return { success: false, error: "Failed to process password reset request" };
  }
}

// RESET PASSWORD - Reset password using a valid token
export async function resetPassword(token: string, newPassword: string) {
  try {
    if (!token || token.trim() === "") {
      return { success: false, error: "Reset token is required" };
    }

    if (!newPassword || newPassword.trim().length < 6) {
      return { success: false, error: "Password must be at least 6 characters long" };
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const passwordResetsCollection = db.collection("passwordResets");
    const usersCollection = db.collection("users");

    // Find valid reset token
    const resetRequest = await passwordResetsCollection.findOne({
      token: token.trim(),
      used: false,
      expiresAt: { $gt: new Date() },
    });

    if (!resetRequest) {
      return { success: false, error: "Invalid or expired reset token" };
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(newPassword.trim(), 10);

    // Update user password. An account that is gone or being deleted cannot be reset.
    const updated = await usersCollection.updateOne(
      { _id: resetRequest.userId, ...NOT_DELETING },
      { $set: { password: hashedPassword } }
    );
    if (updated.matchedCount === 0) {
      return { success: false, error: "Invalid or expired reset token" };
    }

    // Mark token as used
    await passwordResetsCollection.updateOne(
      { _id: resetRequest._id },
      { $set: { used: true, usedAt: new Date() } }
    );

    return { success: true, message: "Password reset successfully" };
  } catch (error) {
    logError("action/resetPassword", error);
    return { success: false, error: "Failed to reset password" };
  }
}
