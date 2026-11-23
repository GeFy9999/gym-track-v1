-- AlterTable
ALTER TABLE "ExercisePreset" ADD COLUMN "sourceKey" TEXT;

-- CreateIndex
CREATE INDEX "ExercisePreset_userId_sourceKey_idx" ON "ExercisePreset"("userId", "sourceKey");
