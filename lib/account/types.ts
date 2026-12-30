/** Contracts between Profile and the account deletion actions. Client-safe: types only. */

export type DeletionInfo =
  | { status: "off" | "signed-out" | "error" }
  | {
      status: "ready";
      proof: "password" | "code";
      email: string;
      emailAvailable: boolean;
      tasksAssignedToOthers: number;
      lastAdmin: boolean;
    };

export type SendCodeResult = {
  status: "sent" | "off" | "signed-out" | "not-configured" | "failed" | "limited";
};

export type DeletionError =
  | "word" | "password-empty" | "password-wrong" | "password-limited"
  | "code-empty" | "code-none" | "code-wrong" | "code-expired" | "code-tries"
  | "last-admin" | "off" | "failed";

export type DeleteAccountResult =
  | { status: "done" | "pending" | "unfinished" }
  | { status: "signed-out" }
  /** Nothing was changed. */
  | { status: "refused"; errors: DeletionError[] };

export type DeleteAccountInput = { word: string; password?: string; code?: string };
