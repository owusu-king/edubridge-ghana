"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/server/db/client";
import { assignStudent, endAssignment } from "@/server/transport/assignments";
import {
  saveRoute,
  saveStop,
  saveVehicle,
  setFares,
  setFinishTimes,
  setNotifyFamilies,
  setRouteArchived,
  setStopArchived,
  setTransportFeeItem,
  setVehicleArchived,
} from "@/server/transport/setup";
import { cancelTripMark, confirmTripFinished, matchRider, recordLeft } from "@/server/transport/trip-office";
import { lookUpCard, searchRiders } from "@/server/transport/trips";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { toFormError, type FormState } from "@/web/forms";

/** Transport (R4-5). */

const fields = (formData: FormData) => Object.fromEntries(formData) as Record<string, unknown>;
const refresh = (slug: string, ...segments: string[]) => {
  revalidatePath(schoolPath(slug, "transport"));
  for (const s of segments) revalidatePath(schoolPath(slug, `transport/${s}`));
};

async function run(
  slug: string,
  formData: FormData | null,
  work: (ctx: Awaited<ReturnType<typeof requireTenant>>["ctx"]) => Promise<unknown>,
  message: string,
  ...segments: string[]
): Promise<FormState> {
  const { ctx } = await requireTenant(slug);
  try {
    await work(ctx);
  } catch (error) {
    return toFormError(error, formData ?? undefined);
  }
  refresh(slug, ...segments);
  return { status: "success", message };
}

export async function saveVehicleAction(
  slug: string,
  vehicleId: string | null,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(
    slug,
    formData,
    (ctx) => saveVehicle(db(), ctx, fields(formData), vehicleId ?? undefined),
    "Saved.",
    "vehicles",
  );
}

export async function setVehicleArchivedAction(
  slug: string,
  vehicleId: string,
  archived: boolean,
  _prev: FormState,
): Promise<FormState> {
  return run(slug, null, (ctx) => setVehicleArchived(db(), ctx, vehicleId, archived), "Saved.", "vehicles");
}

export async function saveRouteAction(
  slug: string,
  routeId: string | null,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(
    slug,
    formData,
    (ctx) => saveRoute(db(), ctx, fields(formData), routeId ?? undefined),
    "Saved.",
    ...(routeId ? [`routes/${routeId}`] : []),
  );
}

export async function setRouteArchivedAction(
  slug: string,
  routeId: string,
  archived: boolean,
  _prev: FormState,
): Promise<FormState> {
  return run(
    slug,
    null,
    (ctx) => setRouteArchived(db(), ctx, routeId, archived),
    "Saved.",
    `routes/${routeId}`,
  );
}

export async function saveStopAction(
  slug: string,
  routeId: string,
  stopId: string | null,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(
    slug,
    formData,
    (ctx) => saveStop(db(), ctx, routeId, fields(formData), stopId ?? undefined),
    "Saved.",
    `routes/${routeId}`,
  );
}

export async function setStopArchivedAction(
  slug: string,
  routeId: string,
  stopId: string,
  archived: boolean,
  _prev: FormState,
): Promise<FormState> {
  return run(
    slug,
    null,
    (ctx) => setStopArchived(db(), ctx, routeId, stopId, archived),
    "Saved.",
    `routes/${routeId}`,
  );
}

export async function setFaresAction(
  slug: string,
  routeId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(
    slug,
    formData,
    (ctx) => setFares(db(), ctx, routeId, fields(formData)),
    "Fares saved.",
    `routes/${routeId}`,
  );
}

export async function assignStudentAction(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(slug, formData, (ctx) => assignStudent(db(), ctx, fields(formData)), "Saved.", "students");
}

export async function endAssignmentAction(
  slug: string,
  assignmentId: string,
  _prev: FormState,
): Promise<FormState> {
  return run(slug, null, (ctx) => endAssignment(db(), ctx, assignmentId), "Taken off the route.", "students");
}

export async function setFeeItemAction(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(
    slug,
    formData,
    (ctx) => setTransportFeeItem(db(), ctx, formData.get("feeItemId")),
    "Saved.",
    "settings",
  );
}

export async function setNotifyAction(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(
    slug,
    formData,
    (ctx) => setNotifyFamilies(db(), ctx, formData.get("notify") === "on"),
    "Saved.",
    "settings",
  );
}

/** By when trips should be finished (TRN-08). */
export async function setFinishTimesAction(
  slug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(slug, formData, (ctx) => setFinishTimes(db(), ctx, fields(formData)), "Saved.", "settings");
}

/** Children at the school by name, for one who got on but is not on the list (TRN-09). */
export async function searchRidersAction(slug: string, query: string) {
  const { ctx } = await requireTenant(slug);
  return searchRiders(db(), ctx, query);
}

/** Whose card this is, by the hash of its code, for one that is not on the trip's list (TAP-03). */
export async function lookUpCardAction(slug: string, hash: string) {
  const { ctx } = await requireTenant(slug);
  try {
    return { ok: true as const, card: await lookUpCard(db(), ctx, hash) };
  } catch (error) {
    return { ok: false as const, message: toFormError(error).message ?? "Try again." };
  }
}

// Putting a trip right afterwards, in the office. What is done on the bus goes through the sync protocol.

export async function cancelMarkAction(
  slug: string,
  tripId: string,
  markId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(
    slug,
    formData,
    (ctx) => cancelTripMark(db(), ctx, markId, fields(formData)),
    "Mark cancelled.",
    "trips",
    `trips/history/${tripId}`,
  );
}

export async function recordLeftAction(
  slug: string,
  tripId: string,
  markId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(
    slug,
    formData,
    (ctx) => recordLeft(db(), ctx, markId, fields(formData)),
    "Saved.",
    "trips",
    `trips/history/${tripId}`,
  );
}

export async function matchRiderAction(
  slug: string,
  tripId: string,
  markId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return run(
    slug,
    formData,
    (ctx) => matchRider(db(), ctx, markId, fields(formData)),
    "Matched.",
    "trips",
    `trips/history/${tripId}`,
  );
}

export async function confirmFinishedAction(
  slug: string,
  tripId: string,
  _prev: FormState,
): Promise<FormState> {
  return run(
    slug,
    null,
    (ctx) => confirmTripFinished(db(), ctx, tripId),
    "Trip finished.",
    "trips",
    `trips/history/${tripId}`,
  );
}
