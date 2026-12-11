BEGIN;
ALTER TABLE "MaterialRequest" ADD COLUMN "requesterName" TEXT NOT NULL DEFAULT '';
UPDATE "MaterialRequest" AS request SET "requesterName" = account."name" FROM "User" AS account WHERE request."requesterId" = account."id";
COMMIT;
