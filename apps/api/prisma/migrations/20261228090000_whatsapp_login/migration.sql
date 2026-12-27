-- Sign in with WhatsApp: the person sends us a code from their own WhatsApp.
CREATE TYPE "WhatsappLoginState" AS ENUM ('WAITING', 'WRONG_NUMBER', 'HIDDEN_NUMBER', 'CONFIRMED');
CREATE TABLE "WhatsappLogin" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "secretHash" TEXT NOT NULL,
    "state" "WhatsappLoginState" NOT NULL DEFAULT 'WAITING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WhatsappLogin_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "WhatsappLogin_codeHash_key" ON "WhatsappLogin"("codeHash");
CREATE UNIQUE INDEX "WhatsappLogin_secretHash_key" ON "WhatsappLogin"("secretHash");
CREATE INDEX "WhatsappLogin_expiresAt_idx" ON "WhatsappLogin"("expiresAt");
