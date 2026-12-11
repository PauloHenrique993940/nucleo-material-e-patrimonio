-- AlterTable
ALTER TABLE "MaterialRequest" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "MaterialRequest_deletedAt_status_createdAt_idx" ON "MaterialRequest"("deletedAt", "status", "createdAt");

