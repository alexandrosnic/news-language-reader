CREATE TABLE "translation_attempts" (
	"id" serial PRIMARY KEY NOT NULL,
	"itemId" uuid NOT NULL,
	"targetLang" text NOT NULL,
	"sourceId" text NOT NULL,
	"attemptedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"outcome" text NOT NULL,
	"reason" text
);
--> statement-breakpoint
CREATE INDEX "translation_attempts_pair_idx" ON "translation_attempts" USING btree ("sourceId","targetLang","attemptedAt");