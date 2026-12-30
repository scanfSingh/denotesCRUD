import type { Collection, Document, ObjectId } from "mongodb";
import { NOT_DELETING } from "@/lib/account/marker";
import { adminEmailQuery, isEnvAdminUser } from "./adminEmails";

/** Admin by the stored flag or by a verified ADMIN_EMAIL address. */
export function isAdminUser(user: Document): boolean {
  return user.isAdmin === true || isEnvAdminUser(user);
}

/** Admins other than `exceptId`, not counting accounts that are being deleted. */
export function countOtherAdmins(users: Collection, exceptId: ObjectId): Promise<number> {
  const clauses: Document[] = [{ isAdmin: true }];
  const emails = adminEmailQuery();
  if (emails.length > 0) clauses.push({ email: { $in: emails }, emailVerified: true });
  return users.countDocuments({ _id: { $ne: exceptId }, $or: clauses, ...NOT_DELETING });
}
