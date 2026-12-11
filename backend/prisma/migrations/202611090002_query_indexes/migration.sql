CREATE INDEX "Material_deletedAt_name_idx" ON "Material"("deletedAt", "name");
CREATE INDEX "Material_categoryId_active_idx" ON "Material"("categoryId", "active");
CREATE INDEX "Material_supplierId_idx" ON "Material"("supplierId");
CREATE INDEX "StockMovement_createdAt_idx" ON "StockMovement"("createdAt");
CREATE INDEX "StockMovement_departmentId_date_idx" ON "StockMovement"("departmentId", "date");
CREATE INDEX "StockMovement_userId_date_idx" ON "StockMovement"("userId", "date");
