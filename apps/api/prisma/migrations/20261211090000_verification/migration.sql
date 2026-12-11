-- CreateEnum
CREATE TYPE "RegistryCheck" AS ENUM ('NOT_CHECKED', 'MATCHED', 'NOT_FOUND', 'MISMATCH', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "VerificationKind" AS ENUM ('VEHICLE_RC', 'DRIVING_LICENCE');

-- CreateEnum
CREATE TYPE "VerificationAction" AS ENUM ('CONSENT_GIVEN', 'CHECK_STARTED', 'CHECK_RESULT', 'DOCUMENT_UPLOADED', 'ADMIN_APPROVED', 'ADMIN_REJECTED', 'DETAILS_CORRECTED');

-- AlterTable
ALTER TABLE "DriverProfile" ADD COLUMN     "dlRegistryCheck" "RegistryCheck" NOT NULL DEFAULT 'NOT_CHECKED',
ADD COLUMN     "dlRegistryCheckedAt" TIMESTAMP(3),
ADD COLUMN     "dlRegistryDetails" JSONB,
ADD COLUMN     "dlRegistrySource" TEXT;

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "registryCheck" "RegistryCheck" NOT NULL DEFAULT 'NOT_CHECKED',
ADD COLUMN     "registryCheckedAt" TIMESTAMP(3),
ADD COLUMN     "registryDetails" JSONB,
ADD COLUMN     "registrySource" TEXT,
ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" UUID;

-- CreateTable
CREATE TABLE "VerificationConsent" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "VerificationKind" NOT NULL,
    "subject" TEXT NOT NULL,
    "textVersion" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationSession" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "VerificationKind" NOT NULL,
    "vehicleId" UUID,
    "subject" TEXT NOT NULL,
    "consentId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "codeVerifier" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "result" "RegistryCheck",
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationLog" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "vehicleId" UUID,
    "documentId" UUID,
    "kind" "VerificationKind" NOT NULL,
    "action" "VerificationAction" NOT NULL,
    "subject" TEXT NOT NULL,
    "provider" TEXT,
    "result" "RegistryCheck",
    "detail" TEXT,
    "fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "actorId" UUID,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VerificationConsent_userId_createdAt_idx" ON "VerificationConsent"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "VerificationSession_userId_idx" ON "VerificationSession"("userId");

-- CreateIndex
CREATE INDEX "VerificationLog_userId_createdAt_idx" ON "VerificationLog"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "VerificationLog_vehicleId_idx" ON "VerificationLog"("vehicleId");

-- CreateIndex
CREATE INDEX "VerificationLog_kind_action_createdAt_idx" ON "VerificationLog"("kind", "action", "createdAt");

-- AddForeignKey
ALTER TABLE "VerificationConsent" ADD CONSTRAINT "VerificationConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationLog" ADD CONSTRAINT "VerificationLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationLog" ADD CONSTRAINT "VerificationLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

