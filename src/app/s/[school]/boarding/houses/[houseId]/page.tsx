import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { EmptyState, PageBar, PageHeader, Section } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Views } from "@/components/ui/tabs";
import { allowed } from "@/server/authz/permissions";
import { listPlaceableStudents } from "@/server/boarding/boarders";
import { getHouse, listStaffOptions } from "@/server/boarding/houses";
import { db } from "@/server/db/client";
import { fitsHouse, HOUSE_KIND_LABELS } from "@/lib/boarding";
import { formatCalendarDate } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import {
  addBedsAction,
  addRoomAction,
  appointStaffAction,
  archiveBedAction,
  endPlacementAction,
  endStaffAction,
  placeBoarderAction,
  saveHouseAction,
  setHouseArchivedAction,
} from "../../actions";
import { AppointStaffForm, BedsDialog, HouseDialog, PlaceDialog, RoomDialog } from "../../boarding-controls";

export const metadata: Metadata = { title: "Boarding · House" };

/** One house: rooms and who sleeps in each bed this term, and its house staff (BRD-01). */
export default async function HousePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; houseId: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school, houseId }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "boarding.view")) notFound();
  const house = await getHouse(db(), ctx, houseId);
  if (!house) notFound();
  const slug = ctx.tenant.slug;
  const manage = allowed(ctx, "boarding.manage") && house.status === "active";
  const [students, members] = manage
    ? await Promise.all([listPlaceableStudents(db(), ctx), listStaffOptions(db(), ctx)])
    : [[], []];
  const freeBeds = house.rooms
    .filter((r) => r.status === "active")
    .flatMap((r) =>
      r.beds
        .filter((b) => b.status === "active" && !b.boarder)
        .map((b) => ({ id: b.id, label: `${r.name}, ${b.label}` })),
    );
  const staffIds = new Set(house.staffList.map((s) => s.membershipId));

  const view = search.view === "staff" ? "staff" : "rooms";
  const base = schoolPath(slug, `boarding/houses/${house.id}`);

  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: schoolPath(slug, "boarding"), label: "Houses" }}
        title={house.name}
        status={house.status === "archived" && <StatusText tone="neutral">Archived</StatusText>}
        description={`${HOUSE_KIND_LABELS[house.kind]} · ${house.boarders} of ${house.beds} beds taken this term${house.out ? ` · ${house.out} out on exeat` : ""}`}
        actions={
          <>
            {manage && freeBeds.length > 0 && (
              <PlaceDialog
                action={placeBoarderAction.bind(null, slug, house.id)}
                students={students.filter((s) => fitsHouse(house.kind, s.sex))}
                beds={freeBeds}
              />
            )}
            {manage && <RoomDialog action={addRoomAction.bind(null, slug, house.id)} />}
            {allowed(ctx, "boarding.manage") && (
              <RowActionMenu
                label={`More actions for ${house.name}`}
                size="md"
                items={[
                  manage && {
                    label: "Edit house",
                    dialog: <HouseDialog action={saveHouseAction.bind(null, slug, house.id)} house={house} />,
                  },
                  {
                    label: house.status === "active" ? "Archive" : "Restore",
                    danger: house.status === "active",
                    action: setHouseArchivedAction.bind(null, slug, house.id, house.status === "active"),
                  },
                ]}
              />
            )}
          </>
        }
      />

      <PageBar>
        <Views
          label="House"
          current={view}
          views={[
            { id: "rooms", label: "Rooms", href: base, count: house.rooms.length },
            { id: "staff", label: "House staff", href: `${base}?view=staff`, count: house.staffList.length },
          ]}
        />
      </PageBar>

      {view === "rooms" &&
        (house.rooms.length === 0 ? (
          <EmptyState title="No rooms yet" description="Add a room with its beds." />
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-2">
            {house.rooms.map((room) => (
              <Section
                key={room.id}
                title={room.name}
                description={`${room.beds.filter((b) => b.boarder).length} of ${room.beds.filter((b) => b.status === "active").length} beds taken`}
                aside={
                  manage && room.status === "active" ? (
                    <BedsDialog action={addBedsAction.bind(null, slug, house.id, room.id)} room={room.name} />
                  ) : undefined
                }
              >
                <ul className="divide-y divide-line border-y border-line">
                  {room.beds
                    .filter((b) => b.status === "active" || b.boarder)
                    .map((b) => (
                      <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-1.5">
                        <span className="text-base text-ink">
                          <span className="inline-block w-16 text-sm text-ink-3">{b.label}</span>
                          {b.boarder ? (
                            <>
                              {b.boarder.name}
                              {b.boarder.className && (
                                <span className="text-sm text-ink-3"> · {b.boarder.className}</span>
                              )}
                            </>
                          ) : (
                            <span className="text-ink-3">Free</span>
                          )}
                        </span>
                        {manage && (
                          <RowActionMenu
                            label={`More actions for ${room.name}, ${b.label}`}
                            items={[
                              b.boarder
                                ? {
                                    label: `Take ${b.boarder.name} out of boarding`,
                                    danger: true,
                                    action: endPlacementAction.bind(
                                      null,
                                      slug,
                                      house.id,
                                      b.boarder.assignmentId,
                                    ),
                                  }
                                : {
                                    label: "Take out of use",
                                    danger: true,
                                    action: archiveBedAction.bind(null, slug, house.id, b.id),
                                  },
                            ]}
                          />
                        )}
                      </li>
                    ))}
                </ul>
              </Section>
            ))}
          </div>
        ))}

      {view === "staff" && (
        <Section title="House staff" description="They sign this house's boarders out and in.">
          {house.staffList.length === 0 ? (
            <p className="text-base text-ink-3">No house staff yet.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {house.staffList.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="text-base text-ink">
                    {s.name}
                    <span className="block text-sm text-ink-3">
                      since {formatCalendarDate(s.since.toISOString().slice(0, 10))}
                    </span>
                  </span>
                  {manage && (
                    <RowActionMenu
                      label={`More actions for ${s.name}`}
                      items={[
                        {
                          label: "End as house staff",
                          danger: true,
                          action: endStaffAction.bind(null, slug, house.id, s.id),
                        },
                      ]}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {manage && (
            <AppointStaffForm
              action={appointStaffAction.bind(null, slug, house.id)}
              members={members.filter((m) => !staffIds.has(m.id))}
            />
          )}
        </Section>
      )}

      {allowed(ctx, "safeguarding.report") && (
        <p className="text-sm text-ink-3">
          Worried about a boarder?{" "}
          <Link
            href={`${schoolPath(slug, "safeguarding")}?view=report` as Route}
            className="text-ink-2 underline hover:text-ink"
          >
            Report a concern
          </Link>{" "}
          to the safeguarding leads.
        </p>
      )}
    </div>
  );
}
