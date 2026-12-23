-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_WorkspaceInvitation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "recipientName" TEXT,
    "message" TEXT,
    "role" TEXT NOT NULL DEFAULT 'CONTENT_CREATOR',
    "permissions" TEXT NOT NULL DEFAULT '{}',
    "token" TEXT NOT NULL,
    "otpHash" TEXT,
    "otpExpiresAt" DATETIME,
    "otpSentAt" DATETIME,
    "otpVerified" BOOLEAN NOT NULL DEFAULT false,
    "otpVerifiedAt" DATETIME,
    "otpAttempts" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "senderId" TEXT NOT NULL,
    "recipientId" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "acceptedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "WorkspaceInvitation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WorkspaceInvitation_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WorkspaceInvitation_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_WorkspaceInvitation" ("acceptedAt", "createdAt", "email", "expiresAt", "id", "message", "permissions", "recipientId", "recipientName", "role", "senderId", "status", "token", "updatedAt", "workspaceId") SELECT "acceptedAt", "createdAt", "email", "expiresAt", "id", "message", "permissions", "recipientId", "recipientName", "role", "senderId", "status", "token", "updatedAt", "workspaceId" FROM "WorkspaceInvitation";
DROP TABLE "WorkspaceInvitation";
ALTER TABLE "new_WorkspaceInvitation" RENAME TO "WorkspaceInvitation";
CREATE UNIQUE INDEX "WorkspaceInvitation_token_key" ON "WorkspaceInvitation"("token");
CREATE INDEX "WorkspaceInvitation_workspaceId_idx" ON "WorkspaceInvitation"("workspaceId");
CREATE INDEX "WorkspaceInvitation_email_idx" ON "WorkspaceInvitation"("email");
CREATE INDEX "WorkspaceInvitation_token_idx" ON "WorkspaceInvitation"("token");
CREATE INDEX "WorkspaceInvitation_status_idx" ON "WorkspaceInvitation"("status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
