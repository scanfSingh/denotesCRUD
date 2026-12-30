import { NextRequest, NextResponse } from "next/server";
import client from "@/lib/mongodb";
import { logError } from "@/lib/logger";
import { isDeleting } from "@/lib/account/marker";
import { featureFlags } from "@/lib/featureFlags";
import { redeemEmailInvitesForUser, redeemPendingInviteHash } from "@/lib/invites/redeem";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token");

    if (!token) {
      return NextResponse.redirect(
        new URL("/login?error=missing-token", request.url)
      );
    }

    const mongoClient = await client.connect();
    const db = mongoClient.db();
    const usersCollection = db.collection("users");

    // Find user with matching verification token
    const user = await usersCollection.findOne({
      verificationToken: token,
    });

    if (!user) {
      return NextResponse.redirect(
        new URL("/login?error=invalid-token", request.url)
      );
    }

    if (isDeleting(user)) {
      return NextResponse.redirect(
        new URL("/login?error=account-deleting", request.url)
      );
    }

    // Check if token has expired
    if (user.verificationTokenExpiry && new Date() > new Date(user.verificationTokenExpiry)) {
      return NextResponse.redirect(
        new URL("/login?error=token-expired", request.url)
      );
    }

    // Mark email as verified and remove token
    await usersCollection.updateOne(
      { _id: user._id },
      {
        $set: {
          emailVerified: true,
          emailVerifiedAt: new Date(),
        },
        $unset: {
          verificationToken: "",
          verificationTokenExpiry: "",
        },
      }
    );

    // Invites: redeem only now that the email is verified. Must never alter the redirect.
    if (featureFlags.social.invites) {
      try {
        const userId = String(user._id);
        if (user.pendingInviteHash) {
          await redeemPendingInviteHash({
            pendingInviteHash: user.pendingInviteHash,
            userId,
            userEmail: user.email,
            db,
          });
          await usersCollection.updateOne({ _id: user._id }, { $unset: { pendingInviteHash: "" } });
        }
        await redeemEmailInvitesForUser({ userId, email: user.email, db });
      } catch (inviteError) {
        logError("api/auth/verify-email", inviteError, { operation: "redeem-invite" });
      }
    }

    // Redirect to login with success message
    return NextResponse.redirect(
      new URL("/login?verified=true", request.url)
    );
  } catch (error) {
    logError("api/auth/verify-email", error, { status: 302, operation: "verify-email" });
    return NextResponse.redirect(
      new URL("/login?error=verification-failed", request.url)
    );
  }
}



