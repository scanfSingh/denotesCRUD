import { getAnnouncementsAdminData } from "@/app/admin-announcements-actions";
import AnnouncementsClient from "../components/AnnouncementsClient";

export default async function AdminAnnouncementsPage() {
  const result = await getAnnouncementsAdminData();
  if (!result.success) {
    return (
      <div className="flex flex-col gap-3">
        <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
          Announcements
        </h1>
        <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
          {result.error}
        </p>
      </div>
    );
  }
  return (
    <AnnouncementsClient
      rows={result.rows}
      recipientCount={result.recipientCount}
      totalUsers={result.totalUsers}
      emailAvailable={result.emailAvailable}
    />
  );
}
