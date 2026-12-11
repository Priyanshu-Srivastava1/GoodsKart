-- Day 5B: driver trip stages, per-trip live location, maps route cache, Razorpay payments, refunds and webhook events.

-- CreateEnum
CREATE TYPE "TripStage" AS ENUM ('NOT_STARTED', 'TO_PICKUP', 'LOADED', 'TO_DROP', 'COMPLETED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'PROCESSED', 'FAILED');

-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'PARTIALLY_REFUNDED';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "deliveryStartedAt" TIMESTAMP(3),
ADD COLUMN     "lastAccuracyM" DOUBLE PRECISION,
ADD COLUMN     "lastHeading" DOUBLE PRECISION,
ADD COLUMN     "lastLat" DOUBLE PRECISION,
ADD COLUMN     "lastLng" DOUBLE PRECISION,
ADD COLUMN     "lastLocationAt" TIMESTAMP(3),
ADD COLUMN     "lastSpeedKmph" DOUBLE PRECISION,
ADD COLUMN     "routeComputedAt" TIMESTAMP(3),
ADD COLUMN     "routeDistanceM" INTEGER,
ADD COLUMN     "routeDurationS" INTEGER,
ADD COLUMN     "routePolyline" TEXT,
ADD COLUMN     "routeSource" TEXT,
ADD COLUMN     "tripStage" "TripStage" NOT NULL DEFAULT 'NOT_STARTED',
ADD COLUMN     "tripStartedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "capturedAt" TIMESTAMP(3),
ADD COLUMN     "createdById" UUID,
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN     "errorCode" TEXT,
ADD COLUMN     "errorDescription" TEXT,
ADD COLUMN     "method" TEXT,
ADD COLUMN     "mode" TEXT NOT NULL DEFAULT 'test',
ADD COLUMN     "receipt" TEXT,
ADD COLUMN     "refundedPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "signatureVerifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Refund" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "razorpayRefundId" TEXT,
    "amountPaise" BIGINT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "createdById" UUID,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentEvent" (
    "id" UUID NOT NULL,
    "razorpayEventId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "paymentId" UUID,
    "razorpayPaymentId" TEXT,
    "razorpayOrderId" TEXT,
    "outcome" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Refund_razorpayRefundId_key" ON "Refund"("razorpayRefundId");

-- CreateIndex
CREATE INDEX "Refund_paymentId_idx" ON "Refund"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentEvent_razorpayEventId_key" ON "PaymentEvent"("razorpayEventId");

-- CreateIndex
CREATE INDEX "PaymentEvent_paymentId_idx" ON "PaymentEvent"("paymentId");

-- CreateIndex
CREATE INDEX "PaymentEvent_receivedAt_idx" ON "PaymentEvent"("receivedAt");

-- CreateIndex
CREATE INDEX "Payment_bookingId_idx" ON "Payment"("bookingId");

-- CreateIndex
CREATE INDEX "Payment_status_createdAt_idx" ON "Payment"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentEvent" ADD CONSTRAINT "PaymentEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Backfill the trip stage of bookings made before Day 5B.
UPDATE "Booking" SET "tripStage" = 'TO_DROP', "deliveryStartedAt" = "pickedUpAt" WHERE "status" = 'IN_TRANSIT';
UPDATE "Booking" SET "tripStage" = 'COMPLETED' WHERE "status" = 'DELIVERED';
