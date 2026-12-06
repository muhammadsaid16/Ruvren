-- Ruvren: durable announcement banner + ban audit column.
--
-- Written idempotently (IF NOT EXISTS) on purpose. The existing database was
-- created with `prisma db push` — there is no migration history — so a plain
-- `prisma migrate deploy` against an established schema would fail on the
-- pre-existing tables. This file therefore only adds what is genuinely new and
-- is safe to run against both a fresh and an already-populated database.

-- AlterTable: remember *when* a ban was applied, not just whether it exists.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bannedAt" TIMESTAMP(3);

-- CreateTable: the single-row announcement banner. Both the admin editor and
-- the public topbar read this one row, so they can never disagree, and it
-- survives serverless invocations (unlike the previous globalThis state).
CREATE TABLE IF NOT EXISTS "Announcement" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "badgeAr" TEXT NOT NULL DEFAULT '',
    "badgeEn" TEXT NOT NULL DEFAULT '',
    "messageAr" TEXT NOT NULL DEFAULT '',
    "messageEn" TEXT NOT NULL DEFAULT '',
    "linkUrl" TEXT,
    "linkTextAr" TEXT,
    "linkTextEn" TEXT,
    "type" TEXT NOT NULL DEFAULT 'promo',
    "dismissible" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- Seed the singleton row inactive. The banner must never switch itself on as a
-- side effect of a deploy; an admin turns it on explicitly from /admin.
INSERT INTO "Announcement" (
    "id", "isActive", "badgeAr", "badgeEn", "messageAr", "messageEn",
    "linkUrl", "linkTextAr", "linkTextEn", "type", "dismissible", "updatedAt"
) VALUES (
    'global', false, '', '', '', '',
    NULL, NULL, NULL, 'promo', true, CURRENT_TIMESTAMP
) ON CONFLICT ("id") DO NOTHING;
