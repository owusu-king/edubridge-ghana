/**
 * Seeds synthetic development data. Every person, school and email here is fictional.
 * Usage: npm run db:seed   (uses MIGRATION_DATABASE_URL; refuses to run in production)
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { hashPassword } from "../src/server/auth/password";
import { DEFAULT_COMPONENTS, DEFAULT_SUBJECTS } from "../src/server/assessment/defaults";
import { addDays, isWeekend, type AttendanceStatus } from "../src/lib/attendance";
import { planBilling } from "../src/server/fees/billing-plan";
import { seal } from "../src/server/auth/secret-box";
import type { Role } from "../src/server/authz/permissions";
import {
  academicYears,
  assessmentSchemes,
  assessmentScores,
  attendanceChanges,
  attendanceMarks,
  attendanceRegisters,
  campuses,
  classes,
  enrolments,
  feeConcessions,
  feeItems,
  feeStructureLines,
  ledgerEntries,
  levelSubjects,
  payments,
  subjects,
  tenantCounters,
  guardians,
  levels,
  loginAttempts,
  memberships,
  moduleReleaseAccess,
  platformAdmins,
  safeguardingLeads,
  transportRoutes,
  stockItems,
  stockMovements,
  assets,
  assetEvents,
  libraryCopies,
  boardingBeds,
  boardingHouses,
  boardingRooms,
  libraryTitles,
  transportStops,
  transportVehicles,
  schoolPreferences,
  studentGuardians,
  students,
  tenantEntitlements,
  tenants,
  terms,
  userMfa,
  users,
  catalogPrices,
  planPresets,
} from "../src/server/db/schema";
import { SUGGESTED_ADD_ONS, SUGGESTED_PLANS, bandsFromCedis } from "../src/lib/pricing";
import { FEATURES } from "../src/lib/plan";
import { isEntrypoint, loadLocalEnv } from "./load-env";

export const DEV_PASSWORD = "edubridge-dev-only";
/** Authenticator secret for platform@example.test in development only. */
export const DEV_PLATFORM_TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
/** Kpone Ridge requires two-step verification for accountants. Dev-only, published secret (see README). */
export const DEV_ACCOUNTANT_TOTP_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

const SCHOOLS = [
  {
    slug: "kpone-ridge",
    name: "Kpone Ridge International School",
    maxCampuses: 3,
    campuses: ["Main campus", "Sakumono"],
  },
  // Adenta Hall shows the configurable policy: no roles must use two-step verification.
  {
    slug: "adenta-hall",
    name: "Adenta Hall Academy",
    maxCampuses: 1,
    campuses: ["Main campus"],
    mfaRequiredRoles: [] as string[],
  },
];

const PLATFORM_ADMIN = { email: "platform@example.test", name: "Selorm Agbeko" };

const PEOPLE: { email: string; name: string; access: Record<string, Role[]> }[] = [
  {
    email: "owner@example.test",
    name: "Efua Mensah-Larbi",
    access: { "kpone-ridge": ["owner"], "adenta-hall": ["owner"] },
  },
  { email: "head@example.test", name: "Comfort Adjei", access: { "kpone-ridge": ["headteacher"] } },
  { email: "admin@example.test", name: "Kwabena Ofori", access: { "kpone-ridge": ["admin"] } },
  { email: "bursar@example.test", name: "Akosua Darko", access: { "kpone-ridge": ["bursar"] } },
  {
    email: "teacher@example.test",
    name: "Yaw Boateng",
    access: { "kpone-ridge": ["teacher"], "adenta-hall": ["teacher"] },
  },
  { email: "parent@example.test", name: "Abena Owusu", access: { "kpone-ridge": ["parent"] } },
  { email: "student@example.test", name: "Kojo Asante", access: { "kpone-ridge": ["student"] } },
];

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed a production environment.");
  loadLocalEnv();
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error("MIGRATION_DATABASE_URL is not set.");
  const pool = new Pool({ connectionString: url, max: 1 });
  const db = drizzle(pool);
  const passwordHash = await hashPassword(DEV_PASSWORD);

  try {
    const [platformAdmin] = await db
      .insert(users)
      .values({ ...PLATFORM_ADMIN, passwordHash })
      .onConflictDoUpdate({ target: users.email, set: { name: PLATFORM_ADMIN.name, passwordHash } })
      .returning({ id: users.id });
    await db.insert(platformAdmins).values({ userId: platformAdmin!.id }).onConflictDoNothing();
    // EduBridge's suggested plans and add-on prices (Admin, Plans), as platform staff would add them.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${platformAdmin!.id}, true)`);
      for (const plan of SUGGESTED_PLANS)
        await tx
          .insert(planPresets)
          .values({
            name: plan.name,
            description: plan.description,
            features: plan.features,
            maxCampuses: plan.maxCampuses,
            maxSmsPerMonth: plan.maxSmsPerMonth,
            billingPeriod: "termly",
            priceBands: bandsFromCedis(plan.termlyCedis),
            currencyCode: "GHS",
            createdByUserId: platformAdmin!.id,
          })
          .onConflictDoNothing();
      const priced = await tx.select({ module: catalogPrices.module }).from(catalogPrices);
      for (const addOn of SUGGESTED_ADD_ONS)
        if (!priced.some((p) => p.module === addOn.module))
          await tx.insert(catalogPrices).values({
            module: addOn.module,
            billingPeriod: "termly",
            currencyCode: "GHS",
            pricePesewas: Math.round(addOn.termlyCedis * 100),
            unit: "flat",
            createdByUserId: platformAdmin!.id,
          });
    });
    // Platform administrators must use two-step verification. Dev-only, published secret (see README).
    const sealed = seal(DEV_PLATFORM_TOTP_SECRET);
    await db
      .insert(userMfa)
      .values({ userId: platformAdmin!.id, secretSealed: sealed, enabledAt: new Date() })
      .onConflictDoUpdate({
        target: userMfa.userId,
        set: { secretSealed: sealed, enabledAt: new Date(), lastUsedStep: null },
      });

    const tenantIds = new Map<string, string>();
    for (const school of SCHOOLS) {
      const [row] = await db
        .insert(tenants)
        .values({ slug: school.slug, name: school.name, mfaRequiredRoles: school.mfaRequiredRoles })
        .onConflictDoUpdate({
          target: tenants.slug,
          set: { name: school.name, mfaRequiredRoles: school.mfaRequiredRoles ?? ["owner", "bursar"] },
        })
        .returning({ id: tenants.id });
      const tenantId = row!.id;
      tenantIds.set(school.slug, tenantId);
      // Plan limits may only be written as a platform administrator (enforced by row-level security).
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.tenant_id', ${tenantId}, true), set_config('app.user_id', ${platformAdmin!.id}, true)`,
        );
        await tx
          .insert(tenantEntitlements)
          // Seeded schools have every module, including the assistant (still off unless ASSISTANT_ENABLED).
          .values({ tenantId, planName: "Pilot", maxCampuses: school.maxCampuses, features: [...FEATURES] })
          .onConflictDoUpdate({
            target: tenantEntitlements.tenantId,
            set: { maxCampuses: school.maxCampuses, features: [...FEATURES] },
          });
        for (const name of school.campuses) {
          await tx.insert(campuses).values({ tenantId, name }).onConflictDoNothing();
        }
      });
    }

    for (const person of PEOPLE) {
      const [user] = await db
        .insert(users)
        .values({ email: person.email, name: person.name, passwordHash })
        .onConflictDoUpdate({ target: users.email, set: { name: person.name, passwordHash } })
        .returning({ id: users.id });
      if (person.email === "bursar@example.test") {
        const sealedSecret = seal(DEV_ACCOUNTANT_TOTP_SECRET);
        await db
          .insert(userMfa)
          .values({ userId: user!.id, secretSealed: sealedSecret, enabledAt: new Date() })
          .onConflictDoUpdate({
            target: userMfa.userId,
            set: { secretSealed: sealedSecret, enabledAt: new Date(), lastUsedStep: null },
          });
      }
      for (const [slug, roles] of Object.entries(person.access)) {
        const tenantId = tenantIds.get(slug)!;
        await db.transaction(async (tx) => {
          await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
          await tx
            .insert(memberships)
            .values({ tenantId, userId: user!.id, roles })
            .onConflictDoUpdate({
              target: [memberships.tenantId, memberships.userId],
              set: { roles, status: "active" },
            });
        });
      }
    }
    // Kpone Ridge has a calendar with a current term; Adenta Hall starts empty (shows the setup state).
    const kpone = tenantIds.get("kpone-ridge")!;
    // Release access (REL-02) to modules in internal testing, so both seeded schools can try them before
    // pilots do (Adenta Hall's Proprietor needs no two-step code, which the end-to-end tests rely on).
    for (const slug of ["kpone-ridge", "adenta-hall"]) {
      const tenantId = tenantIds.get(slug)!;
      await db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`);
        // Written as the platform administrator, as the policy requires.
        await tx.execute(sql`select set_config('app.user_id', ${platformAdmin!.id}, true)`);
        await tx
          .insert(moduleReleaseAccess)
          .values(
            (
              [
                "staff_hr",
                "payroll",
                "safeguarding",
                "visitors_pickup",
                "transport",
                "inventory_assets",
                "library",
                "boarding",
                "forecasting",
                "early_warning",
                "ai_drafting",
              ] as const
            ).map((module) => ({
              tenantId,
              module,
              grantedByUserId: platformAdmin!.id,
            })),
          )
          .onConflictDoNothing();
      });
    }
    // Kpone Ridge's head teacher is its designated safeguarding lead (SFG-01b), appointed by the Proprietor.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [head] = await tx
        .select({
          id: memberships.id,
          ownerId: sql<string>`(select m.user_id from memberships m where m.tenant_id = ${kpone} and 'owner' = any(m.roles) limit 1)`,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(memberships.tenantId, kpone), eq(users.email, "head@example.test")));
      if (head)
        await tx
          .insert(safeguardingLeads)
          .values({ tenantId: kpone, membershipId: head.id, grantedByUserId: head.ownerId })
          .onConflictDoNothing();
    });
    // A school bus and one route with its stops (Transport, synthetic). No fee item is chosen, so fees are unchanged.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [bus] = await tx
        .insert(transportVehicles)
        .values({
          tenantId: kpone,
          name: "Bus 1",
          registration: "GT 1234-24",
          seats: 33,
          driverName: "Kwesi Appiah",
          driverPhone: "+233245550177",
        })
        .onConflictDoNothing()
        .returning({ id: transportVehicles.id });
      if (!bus) return;
      const [route] = await tx
        .insert(transportRoutes)
        .values({ tenantId: kpone, name: "Tema Community 25", vehicleId: bus.id })
        .onConflictDoNothing()
        .returning({ id: transportRoutes.id });
      if (!route) return;
      await tx.insert(transportStops).values([
        {
          tenantId: kpone,
          routeId: route.id,
          name: "Community 25 junction",
          sequence: 1,
          morningTime: "06:40",
          afternoonTime: "15:50",
        },
        {
          tenantId: kpone,
          routeId: route.id,
          name: "Kpone barrier",
          sequence: 2,
          morningTime: "06:55",
          afternoonTime: "15:35",
        },
      ]);
    });
    // Stock and one asset (Inventory and assets, synthetic), recorded by the Proprietor.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [owner] = await tx
        .select({ id: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.tenantId, kpone), sql`'owner' = any(${memberships.roles})`))
        .limit(1);
      if (!owner) return;
      const items = await tx
        .insert(stockItems)
        .values([
          { tenantId: kpone, name: "A4 paper", category: "Stationery", unit: "ream", reorderLevel: 10 },
          { tenantId: kpone, name: "White chalk", category: "Stationery", unit: "box", reorderLevel: 5 },
        ])
        .onConflictDoNothing()
        .returning({ id: stockItems.id, name: stockItems.name });
      for (const item of items)
        await tx.insert(stockMovements).values({
          tenantId: kpone,
          itemId: item.id,
          kind: "received",
          quantity: item.name === "A4 paper" ? 24 : 4,
          recordedByUserId: owner.id,
        });
      if (!items.length) return;
      await tx
        .insert(tenantCounters)
        .values({ tenantId: kpone, key: "asset_tag", value: 1 })
        .onConflictDoNothing();
      const [asset] = await tx
        .insert(assets)
        .values({
          tenantId: kpone,
          tag: "A0001",
          name: "Epson classroom projector",
          category: "ICT",
          location: "ICT lab",
          condition: "good",
          createdByUserId: owner.id,
        })
        .onConflictDoNothing()
        .returning({ id: assets.id });
      if (asset)
        await tx.insert(assetEvents).values({
          tenantId: kpone,
          assetId: asset.id,
          kind: "added",
          detail: "at ICT lab, good",
          byUserId: owner.id,
        });
    });
    // Two library books with copies B0001 to B0003 (Library), recorded by the Proprietor.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [owner] = await tx
        .select({ id: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.tenantId, kpone), sql`'owner' = any(${memberships.roles})`))
        .limit(1);
      if (!owner) return;
      const books = await tx
        .insert(libraryTitles)
        .values([
          {
            tenantId: kpone,
            title: "Things Fall Apart",
            author: "Chinua Achebe",
            isbn: "9780385474542",
            category: "Fiction",
          },
          {
            tenantId: kpone,
            title: "The Beautyful Ones Are Not Yet Born",
            author: "Ayi Kwei Armah",
            isbn: "9780435905255",
            category: "Fiction",
          },
        ])
        .onConflictDoNothing()
        .returning({ id: libraryTitles.id, title: libraryTitles.title });
      if (books.length < 2) return;
      await tx
        .insert(tenantCounters)
        .values({ tenantId: kpone, key: "library_copy", value: 3 })
        .onConflictDoNothing();
      const achebe = books.find((b) => b.title === "Things Fall Apart")!.id;
      const armah = books.find((b) => b.title !== "Things Fall Apart")!.id;
      await tx.insert(libraryCopies).values([
        { tenantId: kpone, titleId: achebe, number: "B0001", shelf: "Fiction A", createdByUserId: owner.id },
        { tenantId: kpone, titleId: achebe, number: "B0002", shelf: "Fiction A", createdByUserId: owner.id },
        { tenantId: kpone, titleId: armah, number: "B0003", shelf: "Fiction A", createdByUserId: owner.id },
      ]);
    });
    // A mixed boarding house with one room of four beds (Boarding, synthetic).
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [house] = await tx
        .insert(boardingHouses)
        .values({ tenantId: kpone, name: "Aggrey House", kind: "mixed" })
        .onConflictDoNothing()
        .returning({ id: boardingHouses.id });
      if (!house) return;
      const [room] = await tx
        .insert(boardingRooms)
        .values({ tenantId: kpone, houseId: house.id, name: "Dormitory A" })
        .returning({ id: boardingRooms.id });
      await tx
        .insert(boardingBeds)
        .values([1, 2, 3, 4].map((n) => ({ tenantId: kpone, roomId: room!.id, label: `Bed ${n}` })));
    });
    // How families reach the office (synthetic numbers), shown in the parent view.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const contacts = {
        contactPhone: "+233302000100",
        contactWhatsapp: "+233245550100",
        contactEmail: "office@kpone-ridge.example.test",
        officeHours: "Weekdays 7:30 to 16:00",
      };
      await tx
        .insert(schoolPreferences)
        .values({ tenantId: kpone, ...contacts })
        .onConflictDoUpdate({ target: schoolPreferences.tenantId, set: contacts });
    });
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      // Today is always in Term 1, where the students are enrolled, so today's registers can be taken (and
      // tested) whenever the seed runs: once its usual end is under two weeks away, Term 1 runs on and
      // the later terms move by as many days.
      const usualEnd = "2026-12-18";
      const neededEnd = addDays(new Date().toISOString().slice(0, 10), 14);
      const extraDays = Math.max(0, (Date.parse(neededEnd) - Date.parse(usualEnd)) / 86_400_000);
      const [year] = await tx
        .insert(academicYears)
        .values({
          tenantId: kpone,
          name: "2026/2027",
          startsOn: "2026-09-08",
          endsOn: addDays("2027-07-30", extraDays),
        })
        .onConflictDoNothing()
        .returning({ id: academicYears.id });
      if (year) {
        await tx.insert(terms).values([
          {
            tenantId: kpone,
            academicYearId: year.id,
            name: "Term 1",
            sequence: 1,
            startsOn: "2026-09-08",
            endsOn: addDays(usualEnd, extraDays),
            isCurrent: true,
          },
          {
            tenantId: kpone,
            academicYearId: year.id,
            name: "Term 2",
            sequence: 2,
            startsOn: addDays("2027-01-11", extraDays),
            endsOn: addDays("2027-04-09", extraDays),
          },
          {
            tenantId: kpone,
            academicYearId: year.id,
            name: "Term 3",
            sequence: 3,
            startsOn: addDays("2027-05-03", extraDays),
            endsOn: addDays("2027-07-30", extraDays),
          },
        ]);
      }
    });

    // Kpone Ridge: Ghanaian default levels and a few classes. Adenta Hall has none (shows the setup state).
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [existingLevel] = await tx
        .select({ id: levels.id })
        .from(levels)
        .where(eq(levels.tenantId, kpone))
        .limit(1);
      if (existingLevel) return;
      const names: [string, "creche" | "nursery" | "kindergarten" | "primary" | "jhs"][] = [
        ["Creche", "creche"],
        ["Nursery 1", "nursery"],
        ["Nursery 2", "nursery"],
        ["KG 1", "kindergarten"],
        ["KG 2", "kindergarten"],
        ["Basic 1", "primary"],
        ["Basic 2", "primary"],
        ["Basic 3", "primary"],
        ["Basic 4", "primary"],
        ["Basic 5", "primary"],
        ["Basic 6", "primary"],
        ["JHS 1", "jhs"],
        ["JHS 2", "jhs"],
        ["JHS 3", "jhs"],
      ];
      const created = await tx
        .insert(levels)
        .values(names.map(([name, stage], i) => ({ tenantId: kpone, name, stage, sequence: (i + 1) * 10 })))
        .returning({ id: levels.id, name: levels.name });
      const levelId = (name: string) => created.find((l) => l.name === name)!.id;
      const campusRows = await tx
        .select({ id: campuses.id, name: campuses.name })
        .from(campuses)
        .where(eq(campuses.tenantId, kpone));
      const main = campusRows.find((c) => c.name === "Main campus")!.id;
      const sakumono = campusRows.find((c) => c.name === "Sakumono")!.id;
      const [teacher] = await tx
        .select({ id: memberships.id })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(memberships.tenantId, kpone), eq(users.email, "teacher@example.test")));
      await tx.insert(classes).values([
        { tenantId: kpone, levelId: levelId("KG 1"), campusId: main, name: "KG 1" },
        {
          tenantId: kpone,
          levelId: levelId("Basic 4"),
          campusId: main,
          name: "Basic 4A",
          classTeacherMembershipId: teacher?.id ?? null,
        },
        { tenantId: kpone, levelId: levelId("Basic 4"), campusId: main, name: "Basic 4B" },
        { tenantId: kpone, levelId: levelId("JHS 1"), campusId: main, name: "JHS 1" },
        { tenantId: kpone, levelId: levelId("Basic 1"), campusId: sakumono, name: "Basic 1 Sakumono" },
      ]);
    });

    // Synthetic students (fictional names) in Kpone Ridge classes for the current term.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [term] = await tx
        .select({ id: terms.id })
        .from(terms)
        .where(and(eq(terms.tenantId, kpone), eq(terms.isCurrent, true)));
      const classRows = await tx
        .select({ id: classes.id, name: classes.name })
        .from(classes)
        .where(eq(classes.tenantId, kpone));
      const classId = (name: string) => classRows.find((c) => c.name === name)!.id;
      const roster: [string, string, string, "female" | "male", string, string][] = [
        ["S0001", "Akua", "Owusu", "female", "2017-02-11", "Basic 4A"],
        ["S0002", "Kwame", "Mensah", "male", "2016-11-03", "Basic 4A"],
        ["S0003", "Esi", "Quaye", "female", "2017-05-21", "Basic 4A"],
        ["S0004", "Yaw", "Darko", "male", "2017-01-30", "Basic 4A"],
        ["S0005", "Abena", "Asante", "female", "2016-09-14", "Basic 4A"],
        ["S0006", "Kojo", "Addo", "male", "2017-03-08", "Basic 4B"],
        ["S0007", "Adwoa", "Boateng", "female", "2017-07-19", "Basic 4B"],
        ["S0008", "Fiifi", "Annan", "male", "2014-04-02", "JHS 1"],
        ["S0009", "Efua", "Ofori", "female", "2014-08-25", "JHS 1"],
        ["S0010", "Nana", "Agyeman", "male", "2021-06-12", "KG 1"],
        ["S0011", "Afia", "Sarpong", "female", "2020-12-01", "Basic 1 Sakumono"],
        ["S0012", "Kweku", "Amponsah", "male", "2020-10-17", "Basic 1 Sakumono"],
      ];
      // Seeded students use an "S" prefix so they never collide with numbers assigned during testing.
      for (const [admissionNumber, firstName, lastName, sex, dateOfBirth, className] of roster) {
        const [student] = await tx
          .insert(students)
          .values({
            tenantId: kpone,
            admissionNumber,
            firstName,
            lastName,
            sex,
            dateOfBirth,
            admittedOn: "2026-09-08",
          })
          .onConflictDoNothing()
          .returning({ id: students.id });
        if (student && term) {
          await tx
            .insert(enrolments)
            .values({ tenantId: kpone, studentId: student.id, termId: term.id, classId: classId(className) });
        }
      }
    });

    // Guardians (fictional). Kwame Mensah and Efua Ofori share a guardian, so they show as siblings.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const people: [string, string, string, "mother" | "father" | "guardian"][] = [
        ["S0001", "Akosua Owusu", "+233245550101", "mother"],
        ["S0002", "Grace Mensah", "+233545550122", "mother"],
        ["S0009", "Grace Mensah", "+233545550122", "guardian"],
        ["S0010", "Kofi Agyeman", "+233205550111", "father"],
        ["S0006", "Adjoa Addo", "+233275550133", "mother"],
      ];
      for (const [admissionNumber, fullName, phone, relationship] of people) {
        const [student] = await tx
          .select({ id: students.id })
          .from(students)
          .where(and(eq(students.tenantId, kpone), eq(students.admissionNumber, admissionNumber)));
        if (!student) continue;
        await tx.insert(guardians).values({ tenantId: kpone, fullName, phone }).onConflictDoNothing();
        const [guardian] = await tx
          .select({ id: guardians.id })
          .from(guardians)
          .where(and(eq(guardians.tenantId, kpone), eq(guardians.phone, phone)));
        await tx
          .insert(studentGuardians)
          .values({
            tenantId: kpone,
            studentId: student.id,
            guardianId: guardian!.id,
            relationship,
            isPrimary: true,
            // Each parent may collect their child (Visitors and pickup, VIS-02a).
            canPickUp: true,
          })
          .onConflictDoNothing();
      }
    });

    // Kpone Ridge fees for the current term (synthetic amounts). Later terms are left empty to show copying.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [existingItem] = await tx
        .select({ id: feeItems.id })
        .from(feeItems)
        .where(eq(feeItems.tenantId, kpone));
      const [term] = await tx
        .select({ id: terms.id })
        .from(terms)
        .where(and(eq(terms.tenantId, kpone), eq(terms.isCurrent, true)));
      if (existingItem || !term) return;
      const items = await tx
        .insert(feeItems)
        .values(
          ["Tuition", "PTA dues", "Books and stationery", "ICT"].map((name, i) => ({
            tenantId: kpone,
            name,
            sequence: (i + 1) * 10,
          })),
        )
        .returning({ id: feeItems.id, name: feeItems.name });
      const item = (name: string) => items.find((i) => i.name === name)!.id;
      // Pesewas per stage: tuition, PTA dues, books, ICT (0 = not charged).
      const amounts: Record<string, [number, number, number, number]> = {
        creche: [65000, 5000, 12000, 0],
        nursery: [65000, 5000, 12000, 0],
        kindergarten: [65000, 5000, 12000, 0],
        primary: [85000, 5000, 18000, 6000],
        jhs: [110000, 5000, 24000, 8000],
      };
      const levelRows = await tx
        .select({ id: levels.id, stage: levels.stage })
        .from(levels)
        .where(eq(levels.tenantId, kpone));
      const names = ["Tuition", "PTA dues", "Books and stationery", "ICT"];
      await tx.insert(feeStructureLines).values(
        levelRows.flatMap((level) =>
          amounts[level.stage]!.flatMap((amountPesewas, i) =>
            amountPesewas > 0
              ? [
                  {
                    tenantId: kpone,
                    termId: term.id,
                    levelId: level.id,
                    feeItemId: item(names[i]!),
                    amountPesewas,
                  },
                ]
              : [],
          ),
        ),
      );
    });

    // Bill Kpone Ridge students for the current term.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [term] = await tx
        .select({ id: terms.id, name: terms.name, startsOn: terms.startsOn })
        .from(terms)
        .where(and(eq(terms.tenantId, kpone), eq(terms.isCurrent, true)));
      if (!term) return;
      const [billed] = await tx
        .select({ id: ledgerEntries.id })
        .from(ledgerEntries)
        .where(and(eq(ledgerEntries.tenantId, kpone), eq(ledgerEntries.termId, term.id)))
        .limit(1);
      if (billed) return;
      const enrolled = await tx
        .select({ studentId: enrolments.studentId, classId: enrolments.classId, levelId: classes.levelId })
        .from(enrolments)
        .innerJoin(classes, eq(classes.id, enrolments.classId))
        .innerJoin(students, eq(students.id, enrolments.studentId))
        .where(eq(enrolments.termId, term.id));
      const lines = await tx.select().from(feeStructureLines).where(eq(feeStructureLines.termId, term.id));
      const items = await tx.select().from(feeItems).where(eq(feeItems.tenantId, kpone));
      const plan = planBilling(
        term.id,
        enrolled,
        lines,
        items.map((i) => i.id),
        [],
      );
      if (plan.toCreate.length === 0) return;
      await tx.insert(ledgerEntries).values(
        plan.toCreate.map((c) => ({
          tenantId: kpone,
          studentId: c.studentId,
          termId: term.id,
          kind: "charge" as const,
          feeItemId: c.feeItemId,
          description: `${items.find((i) => i.id === c.feeItemId)!.name}, ${term.name} 2026/2027`,
          amountPesewas: c.amountPesewas,
          billingKey: c.billingKey,
          effectiveOn: term.startsOn,
        })),
      );
    });

    // A few synthetic payments, so accounts show part payments, paid-up and owing students.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [existing] = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(eq(payments.tenantId, kpone))
        .limit(1);
      const [term] = await tx
        .select({ id: terms.id })
        .from(terms)
        .where(and(eq(terms.tenantId, kpone), eq(terms.isCurrent, true)));
      if (existing || !term) return;
      const received: [
        string,
        number,
        "cash" | "mobile_money" | "bank_deposit",
        string | null,
        string,
        string,
      ][] = [
        ["S0001", 60000, "cash", null, "2026-09-09", "Akosua Owusu"],
        ["S0002", 114000, "mobile_money", "MM260910.0931.C11427", "2026-09-10", "Grace Mensah"],
        ["S0005", 30000, "bank_deposit", "GCB-448120", "2026-09-14", "Kwasi Asante"],
        ["S0008", 147000, "cash", null, "2026-09-15", "Ato Annan"],
      ];
      const labels = { cash: "Cash", mobile_money: "Mobile Money", bank_deposit: "Bank deposit" };
      const [accountant] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, "bursar@example.test"));
      let n = 0;
      for (const [admissionNumber, amountPesewas, method, reference, paidOn, payerName] of received) {
        const [student] = await tx
          .select({ id: students.id })
          .from(students)
          .where(and(eq(students.tenantId, kpone), eq(students.admissionNumber, admissionNumber)));
        if (!student) continue;
        const receiptNumber = `R${String(++n).padStart(6, "0")}`;
        const [payment] = await tx
          .insert(payments)
          .values({
            tenantId: kpone,
            studentId: student.id,
            receiptNumber,
            amountPesewas,
            method,
            reference,
            payerName,
            paidOn,
            idempotencyKey: `seed-${receiptNumber}`,
            recordedByUserId: accountant?.id ?? null,
          })
          .returning({ id: payments.id });
        await tx.insert(ledgerEntries).values({
          tenantId: kpone,
          studentId: student.id,
          termId: term.id,
          kind: "payment",
          description: `Payment, receipt ${receiptNumber} (${labels[method]})`,
          amountPesewas: -amountPesewas,
          paymentId: payment!.id,
          effectiveOn: paidOn,
          recordedByUserId: accountant?.id ?? null,
        });
      }
      await tx
        .insert(tenantCounters)
        .values({ tenantId: kpone, key: "receipt_number", value: n })
        .onConflictDoUpdate({ target: [tenantCounters.tenantId, tenantCounters.key], set: { value: n } });
    });

    // Subjects for every Kpone Ridge level (GES defaults) and this term's marks for Basic 4A, so score sheets
    // and draft report cards have something to show. One mark is left out (Yaw Darko's Computing exam) to show
    // a subject that is not graded yet. Nothing is published: that is the head teacher's step.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [existing] = await tx
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.tenantId, kpone))
        .limit(1);
      if (existing) return;
      const levelRows = await tx
        .select({ id: levels.id, name: levels.name, stage: levels.stage })
        .from(levels)
        .where(eq(levels.tenantId, kpone));
      const names = [...new Set(levelRows.flatMap((l) => DEFAULT_SUBJECTS[l.stage]))];
      const created = await tx
        .insert(subjects)
        .values(names.map((name) => ({ tenantId: kpone, name })))
        .returning({ id: subjects.id, name: subjects.name });
      const subjectId = (name: string) => created.find((c) => c.name === name)!.id;
      await tx.insert(levelSubjects).values(
        levelRows.flatMap((level) =>
          DEFAULT_SUBJECTS[level.stage].map((name, i) => ({
            tenantId: kpone,
            levelId: level.id,
            subjectId: subjectId(name),
            sequence: (i + 1) * 10,
          })),
        ),
      );
      const [term] = await tx
        .select({ id: terms.id })
        .from(terms)
        .where(and(eq(terms.tenantId, kpone), eq(terms.isCurrent, true)));
      const [basic4a] = await tx
        .select({ id: classes.id })
        .from(classes)
        .where(and(eq(classes.tenantId, kpone), eq(classes.name, "Basic 4A")));
      if (!term || !basic4a) return;
      await tx
        .insert(assessmentSchemes)
        .values({ tenantId: kpone, termId: term.id, components: DEFAULT_COMPONENTS });
      const roster = await tx
        .select({ id: students.id, admissionNumber: students.admissionNumber })
        .from(enrolments)
        .innerJoin(students, eq(students.id, enrolments.studentId))
        .where(and(eq(enrolments.termId, term.id), eq(enrolments.classId, basic4a.id)));
      const primary = DEFAULT_SUBJECTS.primary;
      const rows = roster.flatMap((student, si) =>
        primary.flatMap((name, ji) =>
          DEFAULT_COMPONENTS.flatMap((component, ci) => {
            if (student.admissionNumber === "S0004" && name === "Computing" && component.key === "exam")
              return [];
            // Plausible, fixed marks: class scores 28–49 of 50, exams 45–94 of 100, half marks included.
            const spread = (si * 37 + ji * 17 + ci * 11) % 22;
            const tenths =
              component.key === "class"
                ? (28 + spread) * 10 + ((si + ji) % 2) * 5
                : (45 + ((si * 53 + ji * 29 + 7) % 50)) * 10;
            return [
              {
                tenantId: kpone,
                termId: term.id,
                studentId: student.id,
                subjectId: subjectId(name),
                componentKey: component.key,
                scoreTenths: tenths,
              },
            ];
          }),
        ),
      );
      if (rows.length) await tx.insert(assessmentScores).values(rows);
    });

    // Basic 4A's registers for the last two weeks of school days before today (relative to when the seed
    // runs), taken by its class teacher, with a few absences and late arrivals. Today is left for testing.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [existing] = await tx
        .select({ id: attendanceRegisters.id })
        .from(attendanceRegisters)
        .where(eq(attendanceRegisters.tenantId, kpone))
        .limit(1);
      if (existing) return;
      const [term] = await tx
        .select({ id: terms.id, startsOn: terms.startsOn, endsOn: terms.endsOn })
        .from(terms)
        .where(and(eq(terms.tenantId, kpone), eq(terms.isCurrent, true)));
      const [basic4a] = await tx
        .select({ id: classes.id })
        .from(classes)
        .where(and(eq(classes.tenantId, kpone), eq(classes.name, "Basic 4A")));
      const [teacher] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, "teacher@example.test"));
      if (!term || !basic4a) return;
      const roster = await tx
        .select({ id: students.id, admissionNumber: students.admissionNumber })
        .from(enrolments)
        .innerJoin(students, eq(students.id, enrolments.studentId))
        .where(and(eq(enrolments.termId, term.id), eq(enrolments.classId, basic4a.id)));
      const today = new Date().toISOString().slice(0, 10);
      const days: string[] = [];
      for (let d = addDays(today, -1); days.length < 10 && d >= term.startsOn; d = addDays(d, -1))
        if (!isWeekend(d) && d <= term.endsOn) days.push(d);
      // Fixed pattern: S0004 (Yaw Darko) is often late, S0003 (Esi Quaye) missed two days with permission.
      const statusFor = (admission: string, i: number): AttendanceStatus =>
        admission === "S0004" && i % 3 === 0
          ? "late"
          : admission === "S0003" && (i === 2 || i === 3)
            ? "excused"
            : admission === "S0001" && i === 5
              ? "absent"
              : "present";
      for (const [i, date] of days.entries()) {
        const [register] = await tx
          .insert(attendanceRegisters)
          .values({
            tenantId: kpone,
            classId: basic4a.id,
            termId: term.id,
            date,
            takenByUserId: teacher?.id ?? null,
          })
          .returning({ id: attendanceRegisters.id });
        for (const student of roster) {
          const status = statusFor(student.admissionNumber, i);
          const reason = status === "excused" ? "Family event" : null;
          const [mark] = await tx
            .insert(attendanceMarks)
            .values({
              tenantId: kpone,
              registerId: register!.id,
              studentId: student.id,
              status,
              reason,
              recordedByUserId: teacher?.id ?? null,
            })
            .returning({ id: attendanceMarks.id });
          await tx.insert(attendanceChanges).values({
            tenantId: kpone,
            markId: mark!.id,
            studentId: student.id,
            toStatus: status,
            toReason: reason,
            version: 1,
            source: "online",
            changedByUserId: teacher?.id ?? null,
          });
        }
      }
    });

    // A sibling discount for Efua (Grace Mensah's second child), left for the accountant to bill.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id', ${kpone}, true)`);
      const [existing] = await tx
        .select({ id: feeConcessions.id })
        .from(feeConcessions)
        .where(eq(feeConcessions.tenantId, kpone))
        .limit(1);
      const [efua] = await tx
        .select({ id: students.id })
        .from(students)
        .where(and(eq(students.tenantId, kpone), eq(students.admissionNumber, "S0009")));
      const [tuition] = await tx
        .select({ id: feeItems.id })
        .from(feeItems)
        .where(and(eq(feeItems.tenantId, kpone), eq(feeItems.name, "Tuition")));
      if (existing || !efua || !tuition) return;
      await tx.insert(feeConcessions).values({
        tenantId: kpone,
        studentId: efua.id,
        label: "Sibling discount",
        feeItemId: tuition.id,
        percentBasisPoints: 1000,
      });
    });

    // Clear sign-in throttling for the synthetic accounts so local runs start clean.
    await db
      .delete(loginAttempts)
      .where(inArray(loginAttempts.email, [PLATFORM_ADMIN.email, ...PEOPLE.map((p) => p.email)]));
    console.log(
      `Seeded ${SCHOOLS.length} schools, ${PEOPLE.length} school users and ${PLATFORM_ADMIN.email}. Password for all: ${DEV_PASSWORD}`,
    );
  } finally {
    await pool.end();
  }
}

// Only when run as a script: other scripts import the development constants above.
if (isEntrypoint(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
