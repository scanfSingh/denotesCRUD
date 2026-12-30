import NextAuth, { CredentialsSignin } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { after } from "next/server";
import { ObjectId } from "mongodb";
import client from "./mongodb";
import bcrypt from "bcryptjs";
import { logError } from "@/lib/logger";
import { getAuthSecret } from "@/lib/security/authSecret";
import { clientIp } from "@/lib/security/clientIp";
import { allowPasswordAttempt, passwordAccepted } from "@/lib/security/passwordAttempts";
import { findDeletingByEmail, isDeleting, isSessionUserActive } from "@/lib/account/marker";
import { resumeDeletionLater } from "@/lib/account/resume";
import { deleteReportCardForUser } from "@/lib/reportCard/store";
import { trackEvent } from "@/lib/analytics/events";

// Google users are verified by Google, so both the cookie token and the verified-email sweep apply.
// Imports are lazy so a problem in the invite modules can never break module load of auth.
async function redeemInvitesForGoogleSignIn(userId: string, email: string) {
  const { featureFlags } = await import("@/lib/featureFlags");
  if (!featureFlags.social.invites || !userId || !email) return;
  const { readInviteCookie, clearInviteCookie } = await import("@/lib/invites/cookie");
  const { redeemInvite, redeemEmailInvitesForUser } = await import("@/lib/invites/redeem");
  const { hashToken } = await import("@/lib/invites/token");

  try {
    const token = await readInviteCookie();
    if (token) {
      await clearInviteCookie();
      await redeemInvite({ tokenHash: hashToken(token), userId, userEmail: email });
    }
  } catch (error) {
    logError("lib/auth/signIn", error, { operation: "redeem-invite-cookie" });
  }
  await redeemEmailInvitesForUser({ userId, email });
}

/** Saves the sign-in time after the response. Best-effort: a failure is only logged and never affects the sign-in. */
function scheduleLastLogin(userId: string | undefined): void {
  if (!userId) return;
  const lastLoginAt = new Date();
  try {
    after(async () => {
      try {
        const mongoClient = await client.connect();
        await mongoClient.db().collection("users").updateOne({ _id: new ObjectId(userId) }, { $set: { lastLoginAt } });
      } catch (error) {
        logError("lib/auth/events", error, { operation: "save-last-login" });
      }
    });
  } catch (error) {
    logError("lib/auth/events", error, { operation: "schedule-last-login" });
  }
}

/** Thrown only after a correct password for an unverified account; the client reads `code`. */
export class EmailNotVerifiedError extends CredentialsSignin {
  code = "email_not_verified";
}

/** Thrown only after a correct password for an account that is being deleted; the client reads `code`. */
export class AccountDeletingError extends CredentialsSignin {
  code = "account_deleting";
}

/** Thrown before any account is looked up; the client reads `code`. */
export class TooManyAttemptsError extends CredentialsSignin {
  code = "too_many_attempts";
}

const MAX_ADDRESS_LENGTH = 1024;

/** Hash of a random value, compared when there is no stored password, so every attempt does the same work. */
const NO_PASSWORD_HASH = "$2b$10$CsDz9uOqPF15vi/IbGcu.OXQU5YiulWUcFJYHX2VBGBCfjUYVo/i2";

export const authOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    }),
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const { email, password } = credentials ?? {};
        if (typeof email !== "string" || typeof password !== "string") return null;
        if (!email || !password || email.length > MAX_ADDRESS_LENGTH) return null;

        try {
          const ip = clientIp(request?.headers);
          if (!(await allowPasswordAttempt({ kind: "signin", address: email }, ip))) {
            throw new TooManyAttemptsError();
          }

          const mongoClient = await client.connect();
          const user = await mongoClient.db().collection("users").findOne({ email });

          const matches = await bcrypt.compare(password, user?.password || NO_PASSWORD_HASH);
          if (!user?.password || !matches) return null;

          if (isDeleting(user)) {
            resumeDeletionLater(user._id);
            throw new AccountDeletingError();
          }

          if (user.emailVerified !== true) {
            throw new EmailNotVerifiedError();
          }

          await passwordAccepted({ userId: user._id.toString(), address: user.email }, ip);

          return {
            id: user._id.toString(),
            email: user.email,
            name: user.name || user.email,
            emailVerified: true,
          };
        } catch (error) {
          if (error instanceof CredentialsSignin) throw error;
          logError("lib/auth/authorize", error, { operation: "credentials-authorize" });
          return null;
        }
      },
    }),
  ],
  session: {
    strategy: "jwt" as const,
  },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async signIn({ user, account }: any) {
      // For OAuth providers, create or update user in database
      if (account?.provider === "google") {
        try {
          const mongoClient = await client.connect();
          const db = mongoClient.db();
          const usersCollection = db.collection("users");

          const existingUser = await usersCollection.findOne({
            email: user.email,
          });

          const deleting = existingUser ? isDeleting(existingUser) && existingUser : await findDeletingByEmail(db, user.email);
          if (deleting) {
            resumeDeletionLater(deleting._id);
            return "/login?error=account-deleting";
          }

          const insertGoogleUser = async () => {
            const result = await usersCollection.insertOne({
              email: user.email,
              name: user.name || user.email,
              image: user.image,
              provider: "google",
              providerId: account.providerAccountId,
              emailVerified: true,
              emailVerifiedAt: new Date(),
              createdAt: new Date(),
            });
            user.id = result.insertedId.toString();
            void trackEvent(user.id, "signup");
          };

          if (!existingUser) {
            // Create new user for Google OAuth
            await insertGoogleUser();
          } else if (existingUser.password && existingUser.emailVerified !== true) {
            // Unverified password account: the email owner was never proven, so it may be a squatter.
            // Replace it (new _id, no password/isAdmin) instead of merging; see specs/changes/account-security.
            await usersCollection.deleteOne({ _id: existingUser._id });
            await db.collection("passwordResets").deleteMany({ userId: existingUser._id });
            try {
              await deleteReportCardForUser(existingUser._id);
            } catch (cleanupError) {
              logError("lib/auth/signIn", cleanupError, { operation: "reportCard-cleanup" });
            }
            await insertGoogleUser();
          } else {
            // Update existing user with Google info if needed
            const updateFields: Record<string, any> = {
              updatedAt: new Date(),
            };
            
            if (!existingUser.provider) {
              updateFields.provider = "google";
              updateFields.providerId = account.providerAccountId;
              updateFields.image = user.image;
            }
            
            // Mark as verified if not already (Google verifies emails)
            if (!existingUser.emailVerified) {
              updateFields.emailVerified = true;
              updateFields.emailVerifiedAt = new Date();
            }
            
            if (Object.keys(updateFields).length > 1) {
              await usersCollection.updateOne(
                { _id: existingUser._id },
                { $set: updateFields }
              );
            }
            user.id = existingUser._id.toString();
          }
        } catch (error) {
          logError("lib/auth/signIn", error, { operation: "google-signin" });
          return false;
        }

        // Invites: best-effort. Nothing in here may ever block or fail a sign-in.
        try {
          await redeemInvitesForGoogleSignIn(user.id, user.email);
        } catch (error) {
          logError("lib/auth/signIn", error, { operation: "redeem-invite" });
        }
      }
      return true;
    },
    async jwt({ token, user, account }: any) {
      if (user) {
        token.id = user.id;
        token.emailVerified = user.emailVerified;
      } else if (!(await isSessionUserActive(token.id))) {
        return null; // signed out
      }
      if (account?.provider === "google") {
        token.provider = "google";
        // Google OAuth users are considered verified since Google verifies emails
        token.emailVerified = true;
      }
      return token;
    },
    async session({ session, token }: any) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.provider = token.provider;
        session.user.emailVerified = token.emailVerified ?? true;
      }
      return session;
    },
  },
  events: {
    // Runs once per successful sign-in, for both providers; user.id is the Mongo id by then.
    signIn({ user }: any) {
      scheduleLastLogin(user?.id);
    },
  },
};

// Resolved per request (NextAuth calls the function config lazily), so a missing production
// secret fails the auth request and never module import or `next build`.
export function getAuthConfig() {
  return { ...authOptions, secret: getAuthSecret() };
}

// Create NextAuth instance and export auth function for NextAuth v5
const nextAuth = NextAuth(() => getAuthConfig());
export const auth = nextAuth.auth;
