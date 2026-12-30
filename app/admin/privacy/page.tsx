import { getPrivacyAdminData } from "@/app/admin-privacy-actions";
import PrivacyClient from "../components/PrivacyClient";

export default async function AdminPrivacyPage() {
  const result = await getPrivacyAdminData();
  if (!result.success) {
    // No form, so blank fields cannot overwrite what is stored.
    return (
      <div className="flex flex-col gap-3">
        <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
          Privacy page
        </h1>
        <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
          {result.error}
        </p>
      </div>
    );
  }
  return <PrivacyClient initial={result.view} />;
}
