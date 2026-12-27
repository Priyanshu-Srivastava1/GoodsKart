-- The customer pays the driver directly: the driver's UPI QR, or cash.
CREATE TYPE "FareMethod" AS ENUM ('UPI', 'CASH');
ALTER TABLE "DriverProfile" ADD COLUMN "upiId" TEXT;
ALTER TABLE "Booking" ADD COLUMN "payMethod" "FareMethod",
ADD COLUMN "customerPaidAt" TIMESTAMP(3),
ADD COLUMN "fareReceivedAt" TIMESTAMP(3),
ADD COLUMN "fareReceivedMethod" "FareMethod";
