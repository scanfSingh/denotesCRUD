import { getAllUsersForAdmin, getCurrentUserId } from "@/app/actions";
import UsersClient from "../components/UsersClient";

export default async function AdminUsersPage() {
  const [users, currentUserId] = await Promise.all([getAllUsersForAdmin(), getCurrentUserId()]);
  return <UsersClient users={users} currentUserId={currentUserId} />;
}
