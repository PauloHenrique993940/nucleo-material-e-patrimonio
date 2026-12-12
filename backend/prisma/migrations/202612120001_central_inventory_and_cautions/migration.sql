CREATE TYPE "InventoryCountStatus" AS ENUM ('DRAFT', 'APPROVED', 'APPLIED', 'CANCELLED');

CREATE TABLE "InventoryCount" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT '',
  "status" "InventoryCountStatus" NOT NULL DEFAULT 'DRAFT',
  "createdById" TEXT NOT NULL,
  "approvedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedAt" TIMESTAMP(3),
  "appliedAt" TIMESTAMP(3),
  CONSTRAINT "InventoryCount_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InventoryCount_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "InventoryCount_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "InventoryCount_status_updatedAt_idx" ON "InventoryCount"("status", "updatedAt");
CREATE INDEX "InventoryCount_createdById_createdAt_idx" ON "InventoryCount"("createdById", "createdAt");

CREATE TABLE "InventoryCountLine" (
  "id" TEXT NOT NULL,
  "countId" TEXT NOT NULL,
  "materialId" TEXT NOT NULL,
  "expectedQuantity" INTEGER NOT NULL,
  "countedQuantity" INTEGER NOT NULL,
  "countedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "appliedMovementId" TEXT,
  CONSTRAINT "InventoryCountLine_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InventoryCountLine_countId_fkey" FOREIGN KEY ("countId") REFERENCES "InventoryCount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "InventoryCountLine_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "InventoryCountLine_appliedMovementId_fkey" FOREIGN KEY ("appliedMovementId") REFERENCES "StockMovement"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "InventoryCountLine_expected_nonnegative" CHECK ("expectedQuantity" >= 0),
  CONSTRAINT "InventoryCountLine_counted_nonnegative" CHECK ("countedQuantity" >= 0)
);
CREATE UNIQUE INDEX "InventoryCountLine_countId_materialId_key" ON "InventoryCountLine"("countId", "materialId");
CREATE UNIQUE INDEX "InventoryCountLine_appliedMovementId_key" ON "InventoryCountLine"("appliedMovementId");
CREATE INDEX "InventoryCountLine_materialId_idx" ON "InventoryCountLine"("materialId");

CREATE TABLE "InventoryCountEvent" (
  "id" TEXT NOT NULL,
  "countId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "note" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InventoryCountEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InventoryCountEvent_countId_fkey" FOREIGN KEY ("countId") REFERENCES "InventoryCount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "InventoryCountEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "InventoryCountEvent_countId_createdAt_idx" ON "InventoryCountEvent"("countId", "createdAt");

CREATE TABLE "TravelCaution" (
  "id" TEXT NOT NULL,
  "sourceId" TEXT,
  "number" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "institution" TEXT NOT NULL DEFAULT '',
  "agency" TEXT NOT NULL DEFAULT '',
  "coordination" TEXT NOT NULL DEFAULT '',
  "address" TEXT NOT NULL DEFAULT '',
  "logo" TEXT NOT NULL DEFAULT '',
  "logoWidth" TEXT NOT NULL DEFAULT '120',
  "person" TEXT NOT NULL DEFAULT '',
  "registration" TEXT NOT NULL DEFAULT '',
  "position" TEXT NOT NULL DEFAULT '',
  "department" TEXT NOT NULL DEFAULT '',
  "destination" TEXT NOT NULL DEFAULT '',
  "departure" TEXT NOT NULL DEFAULT '',
  "expectedReturn" TEXT NOT NULL DEFAULT '',
  "purpose" TEXT NOT NULL DEFAULT '',
  "notes" TEXT NOT NULL DEFAULT '',
  "statement" TEXT NOT NULL DEFAULT '',
  "pickupName" TEXT NOT NULL DEFAULT '',
  "pickupDate" TEXT NOT NULL DEFAULT '',
  "pickupTime" TEXT NOT NULL DEFAULT '',
  "stockDeliverer" TEXT NOT NULL DEFAULT '',
  "deliveryDate" TEXT NOT NULL DEFAULT '',
  "authorizer" TEXT NOT NULL DEFAULT '',
  "authorizerRole" TEXT NOT NULL DEFAULT '',
  "returner" TEXT NOT NULL DEFAULT '',
  "returnDate" TEXT NOT NULL DEFAULT '',
  "returnTime" TEXT NOT NULL DEFAULT '',
  "stockReceiver" TEXT NOT NULL DEFAULT '',
  "receiveDate" TEXT NOT NULL DEFAULT '',
  "returnNotes" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'Em elaboração',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" TIMESTAMP(3),
  CONSTRAINT "TravelCaution_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TravelCaution_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TravelCaution_sourceId_key" ON "TravelCaution"("sourceId");
CREATE INDEX "TravelCaution_deletedAt_updatedAt_idx" ON "TravelCaution"("deletedAt", "updatedAt");
CREATE INDEX "TravelCaution_number_idx" ON "TravelCaution"("number");
CREATE INDEX "TravelCaution_person_idx" ON "TravelCaution"("person");

CREATE TABLE "TravelCautionItem" (
  "id" TEXT NOT NULL,
  "cautionId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "quantity" TEXT NOT NULL,
  "unit" TEXT NOT NULL DEFAULT 'UN',
  "condition" TEXT NOT NULL DEFAULT '',
  "notes" TEXT NOT NULL DEFAULT '',
  "returned" TEXT NOT NULL DEFAULT '0',
  "returnCondition" TEXT NOT NULL DEFAULT '',
  "justification" TEXT NOT NULL DEFAULT '',
  CONSTRAINT "TravelCautionItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TravelCautionItem_cautionId_fkey" FOREIGN KEY ("cautionId") REFERENCES "TravelCaution"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TravelCautionItem_cautionId_position_key" ON "TravelCautionItem"("cautionId", "position");

CREATE TABLE "TravelCautionEvent" (
  "id" TEXT NOT NULL,
  "cautionId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TravelCautionEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TravelCautionEvent_cautionId_fkey" FOREIGN KEY ("cautionId") REFERENCES "TravelCaution"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TravelCautionEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "TravelCautionEvent_cautionId_createdAt_idx" ON "TravelCautionEvent"("cautionId", "createdAt");

CREATE TABLE "TravelCautionSequence" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "value" BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT "TravelCautionSequence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TravelCautionSequence_singleton" CHECK ("id" = 1)
);
INSERT INTO "TravelCautionSequence" ("id", "value") VALUES (1, 0);
