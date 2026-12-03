-- Repara la deriva entre el esquema y una base de datos creada con `db push`:
-- las claves foráneas quedaron como TEXT y sin restricciones. En una base
-- creada desde las migraciones los tipos y las restricciones ya son correctos,
-- por eso los DROP son condicionales y la conversión es un no-op.

-- AlterTable
ALTER TABLE "comments" ALTER COLUMN "event_id" SET DATA TYPE UUID USING "event_id"::uuid,
ALTER COLUMN "user_id" SET DATA TYPE UUID USING "user_id"::uuid;

-- AlterTable
ALTER TABLE "complaints" ALTER COLUMN "event_id" SET DATA TYPE UUID USING "event_id"::uuid,
ALTER COLUMN "user_id" SET DATA TYPE UUID USING "user_id"::uuid;

-- AlterTable
ALTER TABLE "events" ALTER COLUMN "map_id" SET DATA TYPE UUID USING "map_id"::uuid,
ALTER COLUMN "category_id" SET DATA TYPE UUID USING "category_id"::uuid,
ALTER COLUMN "organizer_id" SET DATA TYPE UUID USING "organizer_id"::uuid;

-- AlterTable
ALTER TABLE "locations" ALTER COLUMN "map_id" SET DATA TYPE UUID USING "map_id"::uuid,
ALTER COLUMN "category_id" SET DATA TYPE UUID USING "category_id"::uuid;

-- AlterTable
ALTER TABLE "locations_requests" ALTER COLUMN "applicant_id" SET DATA TYPE UUID USING "applicant_id"::uuid,
ALTER COLUMN "category_id" SET DATA TYPE UUID USING "category_id"::uuid,
ALTER COLUMN "manager_id" SET DATA TYPE UUID USING "manager_id"::uuid,
ALTER COLUMN "location_id" SET DATA TYPE UUID USING "location_id"::uuid;

-- AlterTable
ALTER TABLE "reactions" ALTER COLUMN "event_id" SET DATA TYPE UUID USING "event_id"::uuid,
ALTER COLUMN "user_id" SET DATA TYPE UUID USING "user_id"::uuid;

-- AddForeignKey
ALTER TABLE "events" DROP CONSTRAINT IF EXISTS "events_organizer_id_fkey";
ALTER TABLE "events" ADD CONSTRAINT "events_organizer_id_fkey" FOREIGN KEY ("organizer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" DROP CONSTRAINT IF EXISTS "events_category_id_fkey";
ALTER TABLE "events" ADD CONSTRAINT "events_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" DROP CONSTRAINT IF EXISTS "events_map_id_fkey";
ALTER TABLE "events" ADD CONSTRAINT "events_map_id_fkey" FOREIGN KEY ("map_id") REFERENCES "maps"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" DROP CONSTRAINT IF EXISTS "locations_map_id_fkey";
ALTER TABLE "locations" ADD CONSTRAINT "locations_map_id_fkey" FOREIGN KEY ("map_id") REFERENCES "maps"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" DROP CONSTRAINT IF EXISTS "locations_category_id_fkey";
ALTER TABLE "locations" ADD CONSTRAINT "locations_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations_requests" DROP CONSTRAINT IF EXISTS "locations_requests_category_id_fkey";
ALTER TABLE "locations_requests" ADD CONSTRAINT "locations_requests_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations_requests" DROP CONSTRAINT IF EXISTS "locations_requests_location_id_fkey";
ALTER TABLE "locations_requests" ADD CONSTRAINT "locations_requests_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations_requests" DROP CONSTRAINT IF EXISTS "locations_requests_applicant_id_fkey";
ALTER TABLE "locations_requests" ADD CONSTRAINT "locations_requests_applicant_id_fkey" FOREIGN KEY ("applicant_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations_requests" DROP CONSTRAINT IF EXISTS "locations_requests_manager_id_fkey";
ALTER TABLE "locations_requests" ADD CONSTRAINT "locations_requests_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" DROP CONSTRAINT IF EXISTS "comments_user_id_fkey";
ALTER TABLE "comments" ADD CONSTRAINT "comments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" DROP CONSTRAINT IF EXISTS "comments_event_id_fkey";
ALTER TABLE "comments" ADD CONSTRAINT "comments_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reactions" DROP CONSTRAINT IF EXISTS "reactions_user_id_fkey";
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reactions" DROP CONSTRAINT IF EXISTS "reactions_event_id_fkey";
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" DROP CONSTRAINT IF EXISTS "complaints_user_id_fkey";
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" DROP CONSTRAINT IF EXISTS "complaints_event_id_fkey";
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
