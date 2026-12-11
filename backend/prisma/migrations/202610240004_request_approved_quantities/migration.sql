BEGIN;

ALTER TABLE "MaterialRequestItem" ADD COLUMN "approvedQuantity" INTEGER;

-- Preserve the quantities already issued for previously authorized requests.
UPDATE "MaterialRequestItem" AS item
SET "approvedQuantity" = movement."quantity"
FROM "StockMovement" AS movement
WHERE item."movementId" = movement."id";

ALTER TABLE "MaterialRequestItem" ADD CONSTRAINT "MaterialRequestItem_approved_quantity_check"
CHECK ("approvedQuantity" IS NULL OR ("approvedQuantity" >= 0 AND "approvedQuantity" <= "quantity"));

COMMIT;
