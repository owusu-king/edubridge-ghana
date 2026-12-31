import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { School } from "lucide-react";
import { StatusText } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { FilterForm, FilterSearch, FilterSelect } from "@/components/ui/filters";
import { EmptyState, PageHeader } from "@/components/ui/layout";
import { ListCard, Table, TBody, TD, TGroupLabel, TGroupRow, TH, THead, TR } from "@/components/ui/table";
import { getCurrentTerm } from "@/server/academics/calendar";
import {
  listLevelsWithClasses,
  listTeacherOptions,
  STAGES,
  type ClassSummary,
} from "@/server/academics/classes";
import { getTemplate } from "@/server/academics/templates";
import { CURRICULUM_TEMPLATES } from "@/lib/curricula";
import { allowed } from "@/server/authz/permissions";
import { listCampuses } from "@/server/campuses/service";
import { db } from "@/server/db/client";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import {
  addClassAction,
  addLevelAction,
  renameLevelAction,
  setClassStatusAction,
  setupLevelsAction,
  updateClassAction,
} from "./actions";
import { AddClassDialog, ClassesMenu, ClassRowMenu, SetupLevelsDialog } from "./class-controls";

export const metadata: Metadata = { title: "Classes" };

type Show = "active" | "archived" | "all";

export default async function ClassesPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ q?: string; show?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "classes.view")) notFound();
  const canManage = allowed(ctx, "academics.manage");
  const [levels, campuses, teachers, template, currentTerm] = await Promise.all([
    listLevelsWithClasses(db(), ctx),
    listCampuses(db(), ctx),
    canManage ? listTeacherOptions(db(), ctx) : Promise.resolve([]),
    getTemplate(db(), ctx),
    getCurrentTerm(db(), ctx),
  ]);
  const slug = ctx.tenant.slug;
  const stageOptions = STAGES.map((s) => ({ value: s, label: template.stageLabels[s] }));
  const templateChoices = CURRICULUM_TEMPLATES.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    // A template without a senior secondary stage (most outside Ghana here) offers none.
    stages: STAGES.filter((s) => t.levels[s].length > 0).map((s) => ({
      value: s,
      label: t.stageLabels[s],
      levels: t.levels[s],
    })),
  }));
  const levelOptions = levels.map((l) => ({ value: l.id, label: l.name }));
  const campusOptions = campuses
    .filter((c) => c.status === "active")
    .map((c) => ({ value: c.id, label: c.name }));
  const teacherOptions = teachers.map((t) => ({ value: t.membershipId, label: t.name }));
  const multiCampus = campusOptions.length > 1;
  const options = { levels: levelOptions, campuses: campusOptions, teachers: teacherOptions };

  // Find and filter: archived classes are hidden unless asked for.
  const show: Show = search.show === "archived" || search.show === "all" ? search.show : "active";
  const q = (search.q ?? "").trim().toLowerCase();
  const filtered = Boolean(q) || show !== "active";
  const shownLevels = levels
    .map((level) => {
      const levelMatch = !q || level.name.toLowerCase().includes(q);
      const classes = level.classes.filter(
        (c) => (show === "all" || c.status === show) && (levelMatch || c.name.toLowerCase().includes(q)),
      );
      return { ...level, shown: classes, matches: levelMatch || classes.length > 0 };
    })
    // Searching hides levels with nothing to show; browsing keeps every level, empty ones included.
    .filter((level) => (q ? level.matches : show !== "archived" || level.shown.length > 0));
  // Levels arrive in promotion order; consecutive levels of one stage share a label.
  const stages: { stage: (typeof levels)[number]["stage"]; levels: typeof shownLevels }[] = [];
  for (const level of shownLevels) {
    const last = stages[stages.length - 1];
    if (last && last.stage === level.stage) last.levels.push(level);
    else stages.push({ stage: level.stage, levels: [level] });
  }
  // Said only when archived classes are among those shown.
  const showStatus = show === "all";
  const columns = 2 + (multiCampus ? 1 : 0) + (showStatus ? 1 : 0) + (canManage ? 1 : 0);

  const status = (cls: ClassSummary) =>
    cls.status === "active" ? (
      <StatusText tone="positive">Active</StatusText>
    ) : (
      <StatusText tone="neutral">Archived</StatusText>
    );
  const teacher = (cls: ClassSummary) =>
    cls.classTeacher?.name ?? <span className="text-ink-3">Not assigned</span>;
  const forLevel = (level: (typeof levels)[number]) => ({
    id: level.id,
    name: level.name,
    rename: renameLevelAction.bind(null, slug, level.id),
    addClass: addClassAction.bind(null, slug),
  });
  const forClass = (cls: ClassSummary) => ({
    name: cls.name,
    teacherId: cls.classTeacher?.membershipId,
    archived: cls.status === "archived",
    update: updateClassAction.bind(null, slug, cls.id),
    setStatus: setClassStatusAction.bind(null, slug, cls.id, cls.status === "active" ? "archived" : "active"),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Classes"
        description={currentTerm ? `${currentTerm.name}, ${currentTerm.yearName}` : undefined}
        actions={
          canManage &&
          levels.length > 0 && (
            <>
              <ClassesMenu
                links={[
                  { label: "Teaching", href: schoolPath(slug, "classes/teaching") },
                  ...(ctx.campusIds === null
                    ? [{ label: "Move to another term", href: schoolPath(slug, "classes/move") }]
                    : []),
                ]}
                addLevel={addLevelAction.bind(null, slug)}
                stages={stageOptions}
              />
              <AddClassDialog action={addClassAction.bind(null, slug)} {...options} />
            </>
          )
        }
      />

      {levels.length === 0 ? (
        <EmptyState
          icon={<School />}
          title="No levels yet"
          description={
            canManage
              ? `Start from ${template.name} or another template, then edit.`
              : "Classes are not set up yet."
          }
          action={
            canManage && (
              <SetupLevelsDialog
                action={setupLevelsAction.bind(null, slug)}
                templates={templateChoices}
                defaultTemplate={template.id}
              />
            )
          }
        />
      ) : (
        <ListCard
          toolbar={
            <FilterForm action={schoolPath(slug, "classes")} label="Find classes">
              <FilterSearch label="Class or level" placeholder="Class or level" value={search.q} />
              <FilterSelect name="show" label="Which classes" value={show}>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
                <option value="all">All</option>
              </FilterSelect>
              {filtered && (
                <Link href={schoolPath(slug, "classes")} className={buttonStyles("ghost")}>
                  Clear
                </Link>
              )}
            </FilterForm>
          }
        >
          {shownLevels.length === 0 ? (
            <EmptyState
              plain
              icon={<School />}
              title={show === "archived" && !q ? "No archived classes" : "No classes match"}
              description={show === "archived" && !q ? "Archived classes appear here." : "Try another name."}
            />
          ) : (
            <Table>
              <caption className="sr-only">Classes by level, in promotion order</caption>
              <THead>
                <tr>
                  <TH>Class</TH>
                  <TH className="hidden sm:table-cell">Class teacher</TH>
                  {multiCampus && <TH className="hidden sm:table-cell">Campus</TH>}
                  {showStatus && <TH className="hidden sm:table-cell">Status</TH>}
                  {canManage && (
                    <TH>
                      <span className="sr-only">Actions</span>
                    </TH>
                  )}
                </tr>
              </THead>
              {stages.map((group) => (
                <TBody key={`${group.stage}-${group.levels[0]!.id}`}>
                  <TGroupLabel colSpan={columns}>{template.stageLabels[group.stage]}</TGroupLabel>
                  {group.levels.map((level) => {
                    // One class: the level row carries it, without repeating the name.
                    const only = level.shown.length === 1 ? level.shown[0]! : null;
                    const empty = level.shown.length === 0;
                    // A level heads its rows only when it has several classes; otherwise it is the row.
                    const LevelRow = level.shown.length > 1 ? TGroupRow : TR;
                    return (
                      <Fragment key={level.id}>
                        <LevelRow>
                          <TD>
                            <span className="font-medium text-ink">{level.name}</span>
                            {only && only.name !== level.name && (
                              <span className="ml-2 text-sm text-ink-3">{only.name}</span>
                            )}
                            {level.shown.length > 1 && (
                              <span className="ml-2 text-sm text-ink-3 tabular-nums">
                                {level.shown.length} classes
                              </span>
                            )}
                            {empty && (
                              <span className="ml-2 text-sm text-ink-3">
                                {level.classes.length === 0 ? "No classes yet" : `No ${show} classes`}
                              </span>
                            )}
                            {/* On small screens the class teacher sits under the class name. */}
                            {only && (
                              <span className="block text-sm text-ink-3 sm:hidden">
                                {only.classTeacher?.name ?? "No class teacher"}
                              </span>
                            )}
                          </TD>
                          <TD className="hidden sm:table-cell">{only && teacher(only)}</TD>
                          {multiCampus && <TD className="hidden sm:table-cell">{only?.campusName}</TD>}
                          {showStatus && <TD className="hidden sm:table-cell">{only && status(only)}</TD>}
                          {canManage && (
                            <TD className="w-px text-right">
                              <ClassRowMenu
                                label={`More actions for ${only ? only.name : `level ${level.name}`}`}
                                level={forLevel(level)}
                                cls={only ? forClass(only) : undefined}
                                {...options}
                              />
                            </TD>
                          )}
                        </LevelRow>
                        {level.shown.length > 1 &&
                          level.shown.map((cls) => (
                            <TR key={cls.id}>
                              <TD className="pl-10!">
                                <span className="text-ink">{cls.name}</span>
                                <span className="block text-sm text-ink-3 sm:hidden">
                                  {cls.classTeacher?.name ?? "No class teacher"}
                                </span>
                              </TD>
                              <TD className="hidden sm:table-cell">{teacher(cls)}</TD>
                              {multiCampus && <TD className="hidden sm:table-cell">{cls.campusName}</TD>}
                              {showStatus && <TD className="hidden sm:table-cell">{status(cls)}</TD>}
                              {canManage && (
                                <TD className="w-px text-right">
                                  <ClassRowMenu
                                    label={`More actions for ${cls.name}`}
                                    cls={forClass(cls)}
                                    {...options}
                                  />
                                </TD>
                              )}
                            </TR>
                          ))}
                      </Fragment>
                    );
                  })}
                </TBody>
              ))}
            </Table>
          )}
        </ListCard>
      )}
    </div>
  );
}
