ALTER TABLE "User"
  ADD COLUMN "phone" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "position" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "photo" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "notes" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "departmentId" TEXT;
ALTER TABLE "User" ADD CONSTRAINT "User_departmentId_fkey"
  FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "User_departmentId_idx" ON "User"("departmentId");
ALTER TABLE "Patrimony"
  ADD COLUMN "responsibleRegistration" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "responsiblePhone" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "responsiblePhoto" TEXT NOT NULL DEFAULT '';
