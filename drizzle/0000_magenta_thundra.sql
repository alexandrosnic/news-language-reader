CREATE TABLE "account" (
	"userId" text NOT NULL,
	"type" text NOT NULL,
	"provider" text NOT NULL,
	"providerAccountId" text NOT NULL,
	"refresh_token" text,
	"access_token" text,
	"expires_at" integer,
	"token_type" text,
	"scope" text,
	"id_token" text,
	"session_state" text,
	CONSTRAINT "account_provider_providerAccountId_pk" PRIMARY KEY("provider","providerAccountId")
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sourceId" text NOT NULL,
	"url" text NOT NULL,
	"headline" text NOT NULL,
	"body" text NOT NULL,
	"textHash" text NOT NULL,
	"publishedAt" timestamp with time zone NOT NULL,
	"fetchedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "items_url_unique" UNIQUE("url")
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"userId" text PRIMARY KEY NOT NULL,
	"homeLang" text NOT NULL,
	"targetLang" text NOT NULL,
	"lastActiveAt" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reader_items" (
	"userId" text NOT NULL,
	"itemId" uuid NOT NULL,
	"targetLang" text NOT NULL,
	"offers" jsonb NOT NULL,
	"flipped" jsonb NOT NULL,
	"textHash" text NOT NULL,
	"firstShownAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reader_items_userId_itemId_targetLang_pk" PRIMARY KEY("userId","itemId","targetLang")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"sessionToken" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"expires" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "translations" (
	"itemId" uuid NOT NULL,
	"targetLang" text NOT NULL,
	"status" text NOT NULL,
	"textHash" text NOT NULL,
	"record" jsonb,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "translations_itemId_targetLang_pk" PRIMARY KEY("itemId","targetLang")
);
--> statement-breakpoint
CREATE TABLE "user_sources" (
	"userId" text NOT NULL,
	"sourceId" text NOT NULL,
	CONSTRAINT "user_sources_userId_sourceId_pk" PRIMARY KEY("userId","sourceId")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"email" text,
	"emailVerified" timestamp,
	"image" text,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verificationToken" (
	"identifier" text NOT NULL,
	"token" text NOT NULL,
	"expires" timestamp NOT NULL,
	CONSTRAINT "verificationToken_identifier_token_pk" PRIMARY KEY("identifier","token")
);
--> statement-breakpoint
CREATE TABLE "word_states" (
	"userId" text NOT NULL,
	"targetLang" text NOT NULL,
	"wordKey" text NOT NULL,
	"lemma" text NOT NULL,
	"meaning" text NOT NULL,
	"status" text NOT NULL,
	"step" integer DEFAULT 0 NOT NULL,
	"dueOn" date,
	"gotItCount" integer DEFAULT 0 NOT NULL,
	"lastVerdict" text,
	"pooled" boolean DEFAULT false NOT NULL,
	CONSTRAINT "word_states_userId_targetLang_wordKey_pk" PRIMARY KEY("userId","targetLang","wordKey")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_items" ADD CONSTRAINT "reader_items_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reader_items" ADD CONSTRAINT "reader_items_itemId_items_id_fk" FOREIGN KEY ("itemId") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "translations" ADD CONSTRAINT "translations_itemId_items_id_fk" FOREIGN KEY ("itemId") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sources" ADD CONSTRAINT "user_sources_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_states" ADD CONSTRAINT "word_states_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "items_source_published_idx" ON "items" USING btree ("sourceId","publishedAt" DESC NULLS LAST);