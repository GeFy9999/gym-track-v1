-- CreateTable
CREATE TABLE "Rivalry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "challengerId" TEXT NOT NULL,
    "opponentId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "endsAt" DATETIME,
    "startedAt" DATETIME,
    "endedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Rivalry_challengerId_fkey" FOREIGN KEY ("challengerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Rivalry_opponentId_fkey" FOREIGN KEY ("opponentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RivalBest" (
    "rivalryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "exerciseId" TEXT NOT NULL,
    "bestKg" REAL NOT NULL,

    PRIMARY KEY ("rivalryId", "userId", "exerciseId"),
    CONSTRAINT "RivalBest_rivalryId_fkey" FOREIGN KEY ("rivalryId") REFERENCES "Rivalry" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PushToken" (
    "token" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PushToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Rivalry_challengerId_status_idx" ON "Rivalry"("challengerId", "status");

-- CreateIndex
CREATE INDEX "Rivalry_opponentId_status_idx" ON "Rivalry"("opponentId", "status");

-- CreateIndex
CREATE INDEX "PushToken_userId_idx" ON "PushToken"("userId");

