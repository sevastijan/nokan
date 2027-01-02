-- Manual test scenarios, runs given to testers and their results; role TESTER sees nothing else.
-- AlterEnum
ALTER TYPE "user_role" ADD VALUE 'TESTER';

-- CreateTable
CREATE TABLE "test_cases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "board_id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "part" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "role" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 2,
    "internal" BOOLEAN NOT NULL DEFAULT false,
    "before" TEXT,
    "steps" TEXT[],
    "expected" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "test_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "board_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "tester_email" VARCHAR(255) NOT NULL,
    "tester_id" UUID,
    "invite_token" VARCHAR(64),
    "invite_expires_at" TIMESTAMPTZ(6),
    "invited_by" UUID,
    "finished_at" TIMESTAMPTZ(6),
    "closed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "test_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_results" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "run_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "status" VARCHAR(10) NOT NULL DEFAULT 'todo',
    "note" TEXT,
    "device" VARCHAR(120),
    "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "task_id" UUID,
    "tested_at" TIMESTAMPTZ(6),

    CONSTRAINT "test_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "idx_test_cases_code" ON "test_cases"("board_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "test_runs_invite_token_key" ON "test_runs"("invite_token");

-- CreateIndex
CREATE INDEX "idx_test_runs_board" ON "test_runs"("board_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_test_runs_tester" ON "test_runs"("tester_id");

-- CreateIndex
CREATE INDEX "idx_test_results_task" ON "test_results"("task_id");

-- CreateIndex
CREATE UNIQUE INDEX "idx_test_results_case" ON "test_results"("run_id", "case_id");

-- AddForeignKey
ALTER TABLE "test_cases" ADD CONSTRAINT "test_cases_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_tester_id_fkey" FOREIGN KEY ("tester_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "test_runs" ADD CONSTRAINT "test_runs_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "test_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "test_cases"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

