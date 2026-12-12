CREATE TABLE "StockLot" (
  "id" TEXT NOT NULL,
  "materialId" TEXT NOT NULL,
  "lotNumber" TEXT NOT NULL,
  "manufacturedAt" DATE,
  "expiryDate" DATE,
  "receivedQuantity" INTEGER NOT NULL,
  "availableQuantity" INTEGER NOT NULL,
  "supplierId" TEXT,
  "unitPrice" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StockLot_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StockLot_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "StockLot_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "StockLot_quantities_valid" CHECK ("receivedQuantity" >= 0 AND "availableQuantity" >= 0 AND "availableQuantity" <= "receivedQuantity"),
  CONSTRAINT "StockLot_unitPrice_nonnegative" CHECK ("unitPrice" >= 0)
);
CREATE UNIQUE INDEX "StockLot_materialId_lotNumber_key" ON "StockLot"("materialId", "lotNumber");
CREATE INDEX "StockLot_materialId_expiryDate_receivedAt_idx" ON "StockLot"("materialId", "expiryDate", "receivedAt");
CREATE INDEX "StockLot_expiryDate_availableQuantity_idx" ON "StockLot"("expiryDate", "availableQuantity");
CREATE INDEX "StockLot_supplierId_idx" ON "StockLot"("supplierId");

CREATE TABLE "StockLotAllocation" (
  "id" TEXT NOT NULL,
  "movementId" TEXT NOT NULL,
  "lotId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  CONSTRAINT "StockLotAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StockLotAllocation_movementId_fkey" FOREIGN KEY ("movementId") REFERENCES "StockMovement"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "StockLotAllocation_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "StockLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "StockLotAllocation_quantity_positive" CHECK ("quantity" > 0)
);
CREATE UNIQUE INDEX "StockLotAllocation_movementId_lotId_key" ON "StockLotAllocation"("movementId", "lotId");
CREATE INDEX "StockLotAllocation_lotId_movementId_idx" ON "StockLotAllocation"("lotId", "movementId");

INSERT INTO "StockLot" (
  "id", "materialId", "lotNumber", "expiryDate", "receivedQuantity",
  "availableQuantity", "supplierId", "unitPrice", "receivedAt"
)
SELECT
  gen_random_uuid()::text,
  m."id",
  'LEGADO-' || m."code",
  m."expiryDate",
  m."quantity",
  m."quantity",
  m."supplierId",
  m."unitPrice",
  CURRENT_TIMESTAMP
FROM "Material" m
WHERE m."quantity" > 0;
