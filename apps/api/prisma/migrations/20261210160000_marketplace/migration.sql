-- CreateEnum
CREATE TYPE "LoadStatus" AS ENUM ('OPEN', 'BOOKED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "QuoteKind" AS ENUM ('ACCEPT_OFFER', 'COUNTER');

-- CreateEnum
CREATE TYPE "InviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "loadId" UUID,
ADD COLUMN     "pickedUpAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "DriverProfile" ADD COLUMN     "availableFrom" DATE,
ADD COLUMN     "currentCity" TEXT,
ADD COLUMN     "currentState" TEXT,
ADD COLUMN     "ratePerKmPaise" INTEGER;

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "photoKey" TEXT;

-- CreateTable
CREATE TABLE "Load" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "supplierId" UUID NOT NULL,
    "status" "LoadStatus" NOT NULL DEFAULT 'OPEN',
    "pickupAddress" TEXT NOT NULL,
    "pickupCity" TEXT NOT NULL,
    "pickupState" TEXT NOT NULL,
    "pickupPincode" TEXT,
    "pickupLat" DOUBLE PRECISION NOT NULL,
    "pickupLng" DOUBLE PRECISION NOT NULL,
    "pickupPoint" geography(Point, 4326),
    "dropAddress" TEXT NOT NULL,
    "dropCity" TEXT NOT NULL,
    "dropState" TEXT NOT NULL,
    "dropPincode" TEXT,
    "dropLat" DOUBLE PRECISION NOT NULL,
    "dropLng" DOUBLE PRECISION NOT NULL,
    "dropPoint" geography(Point, 4326),
    "pickupDate" DATE NOT NULL,
    "goodsCategory" TEXT NOT NULL,
    "goodsDescription" TEXT,
    "weightTonnes" DECIMAL(6,2) NOT NULL,
    "lengthFt" DECIMAL(5,1),
    "widthFt" DECIMAL(4,1),
    "heightFt" DECIMAL(4,1),
    "truckType" "TruckType",
    "minCapacityTonnes" DECIMAL(5,2) NOT NULL,
    "loadingInstructions" TEXT,
    "unloadingInstructions" TEXT,
    "distanceKm" INTEGER NOT NULL,
    "offerPaise" BIGINT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Load_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoadPhoto" (
    "id" UUID NOT NULL,
    "loadId" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoadPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoadQuote" (
    "id" UUID NOT NULL,
    "loadId" UUID NOT NULL,
    "driverId" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "kind" "QuoteKind" NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "message" TEXT,
    "status" "QuoteStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoadQuote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedLoad" (
    "driverId" UUID NOT NULL,
    "loadId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedLoad_pkey" PRIMARY KEY ("driverId","loadId")
);

-- CreateTable
CREATE TABLE "LoadDismissal" (
    "driverId" UUID NOT NULL,
    "loadId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoadDismissal_pkey" PRIMARY KEY ("driverId","loadId")
);

-- CreateTable
CREATE TABLE "LoadInvite" (
    "id" UUID NOT NULL,
    "loadId" UUID NOT NULL,
    "driverId" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "status" "InviteStatus" NOT NULL DEFAULT 'PENDING',
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoadInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreferredRoute" (
    "id" UUID NOT NULL,
    "driverId" UUID NOT NULL,
    "fromCity" TEXT NOT NULL,
    "fromState" TEXT NOT NULL,
    "toCity" TEXT NOT NULL,
    "toState" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PreferredRoute_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Load_code_key" ON "Load"("code");

-- CreateIndex
CREATE INDEX "Load_status_pickupDate_idx" ON "Load"("status", "pickupDate");

-- CreateIndex
CREATE INDEX "Load_supplierId_createdAt_idx" ON "Load"("supplierId", "createdAt");

-- CreateIndex
CREATE INDEX "Load_pickupState_status_idx" ON "Load"("pickupState", "status");

-- CreateIndex
CREATE INDEX "Load_dedupeKey_idx" ON "Load"("dedupeKey");

-- CreateIndex
CREATE INDEX "Load_pickupPoint_idx" ON "Load" USING GIST ("pickupPoint");

-- CreateIndex
CREATE UNIQUE INDEX "LoadPhoto_storageKey_key" ON "LoadPhoto"("storageKey");

-- CreateIndex
CREATE INDEX "LoadPhoto_loadId_idx" ON "LoadPhoto"("loadId");

-- CreateIndex
CREATE INDEX "LoadQuote_driverId_status_idx" ON "LoadQuote"("driverId", "status");

-- CreateIndex
CREATE INDEX "LoadQuote_loadId_status_idx" ON "LoadQuote"("loadId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "LoadQuote_loadId_driverId_key" ON "LoadQuote"("loadId", "driverId");

-- CreateIndex
CREATE INDEX "LoadInvite_driverId_status_idx" ON "LoadInvite"("driverId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "LoadInvite_loadId_driverId_key" ON "LoadInvite"("loadId", "driverId");

-- CreateIndex
CREATE INDEX "PreferredRoute_fromState_toState_idx" ON "PreferredRoute"("fromState", "toState");

-- CreateIndex
CREATE UNIQUE INDEX "PreferredRoute_driverId_fromCity_toCity_key" ON "PreferredRoute"("driverId", "fromCity", "toCity");

-- CreateIndex
CREATE INDEX "Booking_loadId_idx" ON "Booking"("loadId");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_photoKey_key" ON "Vehicle"("photoKey");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Load" ADD CONSTRAINT "Load_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "SupplierProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadPhoto" ADD CONSTRAINT "LoadPhoto_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadQuote" ADD CONSTRAINT "LoadQuote_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadQuote" ADD CONSTRAINT "LoadQuote_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadQuote" ADD CONSTRAINT "LoadQuote_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedLoad" ADD CONSTRAINT "SavedLoad_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedLoad" ADD CONSTRAINT "SavedLoad_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadDismissal" ADD CONSTRAINT "LoadDismissal_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadDismissal" ADD CONSTRAINT "LoadDismissal_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadInvite" ADD CONSTRAINT "LoadInvite_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadInvite" ADD CONSTRAINT "LoadInvite_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadInvite" ADD CONSTRAINT "LoadInvite_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreferredRoute" ADD CONSTRAINT "PreferredRoute_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------- hand-written (not generated by Prisma)

-- Keep Load.pickupPoint / dropPoint in sync with the lat/lng columns.
CREATE OR REPLACE FUNCTION load_set_points() RETURNS trigger AS $$
BEGIN
  NEW."pickupPoint" := ST_SetSRID(ST_MakePoint(NEW."pickupLng", NEW."pickupLat"), 4326)::geography;
  NEW."dropPoint" := ST_SetSRID(ST_MakePoint(NEW."dropLng", NEW."dropLat"), 4326)::geography;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER load_points
BEFORE INSERT OR UPDATE OF "pickupLat", "pickupLng", "dropLat", "dropLng" ON "Load"
FOR EACH ROW EXECUTE FUNCTION load_set_points();

-- Duplicate listing prevention: a supplier cannot have two OPEN loads with the same route, date, goods and weight.
CREATE UNIQUE INDEX "Load_one_open_per_dedupeKey" ON "Load" ("dedupeKey") WHERE status = 'OPEN';

-- At most one accepted quote per load.
CREATE UNIQUE INDEX "LoadQuote_one_accepted_per_load" ON "LoadQuote" ("loadId") WHERE status = 'ACCEPTED';

-- Sanity checks.
ALTER TABLE "Load" ADD CONSTRAINT "Load_weight_positive" CHECK ("weightTonnes" > 0);
ALTER TABLE "Load" ADD CONSTRAINT "Load_offer_positive" CHECK ("offerPaise" > 0);
ALTER TABLE "LoadQuote" ADD CONSTRAINT "LoadQuote_amount_positive" CHECK ("amountPaise" > 0);
