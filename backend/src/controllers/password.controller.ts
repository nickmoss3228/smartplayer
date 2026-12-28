import bcrypt from "bcrypt";
import crypto from "crypto";
import type { Request, Response } from "express";
import { sessions, userDocs, users as usersRepo } from "../db/index.js";
import { sendPasswordResetEmail } from "../services/email.service.js";
import { MIN_PASSWORD_LENGTH } from "../config/password.js";
import type { AuthedRequest } from "../types/express.js";

export async function requestPasswordReset(req: Request, res: Response) {

  const BASE_URL = process.env.FRONTEND_URL
  try {
    const { email } = req.body;

    // Nothing about the outcome is logged from here on. The endpoint's whole
    // contract is that the reply does not say whether the address has an
    // account — printing "User found: YES" next to the request that carries
    // the address hands that answer to anyone with container log access, and
    // the logs outlive the request.

    // typeof, not just falsiness. The query below is parameterised, so an
    // object here can no longer become a Mongo-style operator — but it would
    // still crash on .toLowerCase(), and a 400 is the honest answer.
    if (!email || typeof email !== "string") {
      return res.status(400).json({ message: "Email is required" });
    }

    // Exact match on the stored value, NOT a pattern. An earlier version built
    // a case-insensitive RegExp from the request body, so {"email": ".*"}
    // matched the first account and mailed it a reset link nobody asked for,
    // defeating the no-enumeration response below. Emails are stored
    // lowercased, so lowercasing the input is all the case-insensitivity this
    // needs, and an equality match uses the unique index.
    // The link is built from FRONTEND_URL, so a server started without it
    // mails out "undefined/forgot-password?token=…" — a dead link, and the
    // token is spent either way. Refuse here, before anything is sent.
    if (!BASE_URL) {
      console.error("Password reset requested but FRONTEND_URL is not set");
      return res.status(500).json({ message: "Server error" });
    }

    const user = await userDocs.loadUserBy("email", email);

    // Don't reveal if user exists for security
    if (!user) {
      return res.status(200).json({
        message:
          "If an account exists with this email, a password reset link has been sent",
      });
    }

    // Generate reset token
    const resetToken = crypto.randomBytes(32).toString("hex");
    const resetTokenHash = crypto
      .createHash("sha256")
      .update(resetToken)
      .digest("hex");

    // Save hashed token and expiry to user
    user.passwordResetToken = resetTokenHash;
    user.passwordResetExpires = Date.now() + 3600000; // 1 hour
    await user.save();

    // Send email with plain token
    // Deliberately NOT logged: the URL carries a live, unhashed reset token.
    // Anyone with container log access could use it to take over the account.
    // The token rides in the fragment (#token=), not the query: a browser never
    // sends the fragment to a server, so it stays out of the nginx/Caddy access
    // logs and out of the Referer of anything the page loads. The page reads
    // it, then strips it from the address bar (ForgetPassword.tsx), and
    // public/metrika.js scrubs it from the URL Metrika records. Old ?token=
    // links mailed before this change still work: the page reads both.
    const resetUrl = `${BASE_URL}/forgot-password#token=${resetToken}`;

    try {
      await sendPasswordResetEmail(user.email, resetUrl, user.username);

      res.status(200).json({
        message:
          "If an account exists with this email, a password reset link has been sent",
      });
    } catch (emailError) {
      // If email fails, remove token from database
      user.passwordResetToken = undefined;
      user.passwordResetExpires = undefined;
      await user.save();

      console.error("Email sending failed:", emailError);
      return res.status(500).json({
        message: "Error sending email. Please try again later.",
        code: "EMAIL_NOT_SENT",
      });
    }
  } catch (error) {
    console.error("Password reset request error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

export async function resetPassword(req: Request, res: Response) {
  try {
    const { token, newPassword } = req.body;

    if (typeof token !== "string" || !token || typeof newPassword !== "string" || !newPassword) {
      return res
        .status(400)
        .json({ message: "Token and new password are required" });
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
      });
    }

    // Hash the token to compare with stored hash
    const resetTokenHash = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    // Find user with valid token and not expired
    const user = await userDocs.loadUserByResetToken(resetTokenHash);

    if (!user) {
      return res.status(400).json({
        message: "Invalid or expired reset token",
        code: "INVALID_RESET_TOKEN",
      });
    }

    // Update password
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    user.passwordChangedAt = new Date();
    await user.save();

    // Every device is signed out, including the one doing the reset. Until
    // this, a reset changed the password and nothing else: the sessions are
    // JWTs bound to rows in user_session, and those rows survived, so a stolen
    // token stayed live for up to seven more days. Someone resetting BECAUSE
    // their account was taken kept the attacker signed in — which is the one
    // case the whole flow exists for.
    //
    // After the save, so a failure here cannot leave the account holding the
    // old password with its sessions torn down.
    await sessions.removeAll(user._id);

    res.status(200).json({
      message: "Password has been reset successfully",
    });
  } catch (error) {
    console.error("Password reset error:", error);
    res.status(500).json({ message: "Server error" });
  }
}

// POST /api/change-password — the signed-in user changes their own password.
//
// Every refusal here is a 400, never 401/403. The frontend's apiClient treats
// 401/403 on an authenticated call as "this session is dead" and signs the
// user out, so answering a mistyped current password with 401 would log them
// out for a typo. `code` is what the Dashboard branches on for its message.
export async function changePassword(req: AuthedRequest, res: Response) {
  try {
    const { currentPassword, newPassword } = req.body ?? {};

    if (
      typeof currentPassword !== "string" || !currentPassword ||
      typeof newPassword !== "string" || !newPassword
    ) {
      return res.status(400).json({
        message: "Current and new password are required",
        code: "PASSWORD_FIELDS_REQUIRED",
      });
    }

    // Same rule as signup and reset.
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
        code: "PASSWORD_TOO_SHORT",
      });
    }

    const user = await usersRepo.findByIdWithPassword(req.user._id);
    if (!user) return res.status(404).json({ message: "User not found" });

    // The current password is asked for even though the caller holds a valid
    // session: a session is exactly what a borrowed phone or an unlocked
    // school computer hands over, and without this check it would be enough
    // to take the account over for good.
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(400).json({
        message: "Current password is incorrect",
        code: "WRONG_PASSWORD",
      });
    }

    if (await bcrypt.compare(newPassword, user.password)) {
      return res.status(400).json({
        message: "The new password must differ from the current one",
        code: "SAME_PASSWORD",
      });
    }

    const passwordChangedAt = new Date();
    await usersRepo.update(user.id, {
      password: await bcrypt.hash(newPassword, 10),
      passwordChangedAt,
      // A reset link already sitting in the mailbox would otherwise still
      // work for its remaining hour and undo this change.
      passwordResetToken: null,
      passwordResetExpires: null,
    });

    // Every OTHER device is signed out; this one stays, so the person is not
    // bounced to the login form for doing the right thing. As with the reset,
    // after the save, so a failure here cannot leave the old password in place
    // with the sessions already gone. With no session row behind this token
    // there is nothing to keep, and every row goes.
    const keepDeviceId = req.session?.deviceId;
    if (keepDeviceId) {
      await sessions.removeAllExcept(user.id, keepDeviceId);
    } else {
      await sessions.removeAll(user.id);
    }

    res.status(200).json({
      message: "Password has been changed",
      passwordChangedAt,
    });
  } catch (error) {
    console.error("Password change error:", error);
    res.status(500).json({ message: "Server error" });
  }
}
