"use client";

import type { Route } from "next";
import { useState } from "react";
import { Field, Input, Select } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { ActionMenu, RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import type { FormState } from "@/web/forms";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;
interface Option {
  value: string;
  label: string;
}
/** A dialog opened from a menu. */
interface FromMenu {
  onClose: () => void;
}
const fromMenu = (onClose: () => void) => ({
  trigger: null,
  open: true,
  onOpenChange: (open: boolean) => !open && onClose(),
});

/** A starter template, as offered when setting up levels (see src/lib/curricula.ts). */
export interface TemplateChoice {
  id: string;
  name: string;
  description: string;
  stages: { value: string; label: string; levels: string[] }[];
}

export function SetupLevelsDialog({
  action,
  templates,
  defaultTemplate,
}: {
  action: Action;
  templates: TemplateChoice[];
  /** The school's country's template, chosen unless the school picks another. */
  defaultTemplate: string;
}) {
  return (
    <FormDialog
      trigger="Set up levels"
      triggerVariant="primary"
      title="Set up levels"
      description="Choose a template and the stages you run. You can edit levels afterwards."
      submitLabel="Create levels"
      action={action}
    >
      {(state) => <SetupLevelsFields state={state} templates={templates} defaultTemplate={defaultTemplate} />}
    </FormDialog>
  );
}

function SetupLevelsFields({
  state,
  templates,
  defaultTemplate,
}: {
  state: FormState;
  templates: TemplateChoice[];
  defaultTemplate: string;
}) {
  const [templateId, setTemplateId] = useState(state.values?.template ?? defaultTemplate);
  const template = templates.find((t) => t.id === templateId) ?? templates[0]!;
  return (
    <div className="space-y-5">
      <Field label="Starting point" description={template.description} error={state.fieldErrors?.template}>
        {(p) => (
          <Select {...p} name="template" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-medium text-ink">Stages</legend>
        {template.stages.map((stage) => (
          <label key={stage.value} className="flex items-start gap-2.5 text-base text-ink">
            <input
              type="checkbox"
              name="stages"
              value={stage.value}
              defaultChecked
              className="mt-1 size-4 accent-ink"
            />
            <span>
              {stage.label}
              <span className="block text-sm text-ink-3">{stage.levels.join(", ")}</span>
            </span>
          </label>
        ))}
        {state.fieldErrors?.stages && <p className="text-sm text-critical">{state.fieldErrors.stages}</p>}
      </fieldset>
    </div>
  );
}

function AddLevelDialog({ action, stages, onClose }: { action: Action; stages: Option[] } & FromMenu) {
  return (
    <FormDialog {...fromMenu(onClose)} title="Add level" submitLabel="Add level" action={action}>
      {(state) => (
        <>
          <Field label="Name" description="Such as Nursery 3 or Basic 7." error={state.fieldErrors?.name}>
            {(p) => <Input {...p} name="name" defaultValue={state.values?.name} required maxLength={40} />}
          </Field>
          <Field label="Stage" error={state.fieldErrors?.stage}>
            {(p) => (
              <Select {...p} name="stage" defaultValue={state.values?.stage ?? "primary"}>
                {stages.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </>
      )}
    </FormDialog>
  );
}

function RenameLevelDialog({ action, name, onClose }: { action: Action; name: string } & FromMenu) {
  return (
    <FormDialog {...fromMenu(onClose)} title={`Rename ${name}`} submitLabel="Save" action={action}>
      {(state) => (
        <Field label="Name" error={state.fieldErrors?.name}>
          {(p) => (
            <Input {...p} name="name" defaultValue={state.values?.name ?? name} required maxLength={40} />
          )}
        </Field>
      )}
    </FormDialog>
  );
}

function TeacherSelect({
  teachers,
  defaultValue,
  error,
}: {
  teachers: Option[];
  defaultValue?: string;
  error?: string;
}) {
  return (
    <Field label="Class teacher" optional error={error}>
      {(p) => (
        <Select {...p} name="classTeacherMembershipId" defaultValue={defaultValue ?? ""}>
          <option value="">No class teacher yet</option>
          {teachers.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

export function AddClassDialog({
  action,
  levels,
  campuses,
  teachers,
  levelId,
  onClose,
}: {
  action: Action;
  levels: Option[];
  campuses: Option[];
  teachers: Option[];
  /** Chosen on opening. */
  levelId?: string;
  /** Opened from a level's menu rather than its own button. */
  onClose?: () => void;
}) {
  return (
    <FormDialog
      {...(onClose ? fromMenu(onClose) : { trigger: "Add class", triggerVariant: "primary" as const })}
      title="Add class"
      submitLabel="Add class"
      action={action}
    >
      {(state) => (
        <ClassFields
          state={state}
          levels={levels}
          campuses={campuses}
          teachers={teachers}
          levelId={levelId}
        />
      )}
    </FormDialog>
  );
}

function ClassFields({
  state,
  levels,
  campuses,
  teachers,
  levelId,
}: {
  state: FormState;
  levels: Option[];
  campuses: Option[];
  teachers: Option[];
  levelId?: string;
}) {
  const initialLevel = state.values?.levelId ?? levelId ?? levels[0]?.value ?? "";
  const [name, setName] = useState(
    state.values?.name ?? levels.find((l) => l.value === initialLevel)?.label ?? "",
  );
  return (
    <>
      <Field label="Level" error={state.fieldErrors?.levelId}>
        {(p) => (
          <Select
            {...p}
            name="levelId"
            defaultValue={initialLevel}
            onChange={(e) => setName(levels.find((l) => l.value === e.target.value)?.label ?? "")}
          >
            {levels.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Class name" description="Such as Basic 4A." error={state.fieldErrors?.name}>
        {(p) => (
          <Input
            {...p}
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={40}
          />
        )}
      </Field>
      {campuses.length > 1 ? (
        <Field label="Campus" error={state.fieldErrors?.campusId}>
          {(p) => (
            <Select {...p} name="campusId" defaultValue={state.values?.campusId ?? campuses[0]?.value}>
              {campuses.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : (
        <input type="hidden" name="campusId" value={campuses[0]?.value ?? ""} />
      )}
      <TeacherSelect
        teachers={teachers}
        defaultValue={state.values?.classTeacherMembershipId}
        error={state.fieldErrors?.classTeacherMembershipId}
      />
    </>
  );
}

function EditClassDialog({
  action,
  name,
  teacherId,
  teachers,
  onClose,
}: {
  action: Action;
  name: string;
  teacherId?: string;
  teachers: Option[];
} & FromMenu) {
  return (
    <FormDialog {...fromMenu(onClose)} title={`Edit ${name}`} submitLabel="Save" action={action}>
      {(state) => (
        <>
          <Field label="Class name" error={state.fieldErrors?.name}>
            {(p) => (
              <Input {...p} name="name" defaultValue={state.values?.name ?? name} required maxLength={40} />
            )}
          </Field>
          <TeacherSelect
            teachers={teachers}
            defaultValue={state.values?.classTeacherMembershipId ?? teacherId}
            error={state.fieldErrors?.classTeacherMembershipId}
          />
        </>
      )}
    </FormDialog>
  );
}

function ClassStatusDialog({
  action,
  name,
  archived,
  onClose,
}: {
  action: Action;
  name: string;
  archived: boolean;
} & FromMenu) {
  return (
    <FormDialog
      {...fromMenu(onClose)}
      title={archived ? `Restore ${name}?` : `Archive ${name}?`}
      description={
        archived ? "The class becomes available again." : "Hidden from daily work. Nothing is deleted."
      }
      submitLabel={archived ? "Restore class" : "Archive class"}
      danger={!archived}
      action={action}
    />
  );
}

/** The page's less frequent actions: its own pages, and adding a level. */
export function ClassesMenu({
  links,
  addLevel,
  stages,
}: {
  links: { label: string; href: string }[];
  addLevel: Action;
  stages: Option[];
}) {
  const [adding, setAdding] = useState(false);
  return (
    <>
      <ActionMenu
        label="More"
        items={[
          ...links.map((l) => ({ label: l.label, href: l.href as Route })),
          { label: "Add level", onSelect: () => setAdding(true) },
        ]}
      />
      {adding && <AddLevelDialog action={addLevel} stages={stages} onClose={() => setAdding(false)} />}
    </>
  );
}

/**
 * A row's "⋯". A level's row carries the level's actions; a class's row the class's; the row of a level with one class
 * carries both.
 */
export function ClassRowMenu({
  label,
  level,
  cls,
  levels,
  campuses,
  teachers,
}: {
  label: string;
  level?: { id: string; name: string; rename: Action; addClass: Action };
  cls?: { name: string; teacherId?: string; archived: boolean; update: Action; setStatus: Action };
  levels: Option[];
  campuses: Option[];
  teachers: Option[];
}) {
  const [open, setOpen] = useState<"add" | "rename" | "edit" | "status" | null>(null);
  const onClose = () => setOpen(null);
  const items: RowMenuItem[] = [
    ...(cls ? [{ label: "Edit class", onSelect: () => setOpen("edit") }] : []),
    ...(level
      ? [
          { label: "Add class", onSelect: () => setOpen("add") },
          { label: "Rename level", onSelect: () => setOpen("rename") },
        ]
      : []),
    ...(cls
      ? [
          {
            label: cls.archived ? "Restore class" : "Archive class",
            danger: !cls.archived,
            onSelect: () => setOpen("status"),
          },
        ]
      : []),
  ];
  return (
    <>
      <RowMenu label={label} items={items} />
      {level && open === "add" && (
        <AddClassDialog
          action={level.addClass}
          levels={levels}
          campuses={campuses}
          teachers={teachers}
          levelId={level.id}
          onClose={onClose}
        />
      )}
      {level && open === "rename" && (
        <RenameLevelDialog action={level.rename} name={level.name} onClose={onClose} />
      )}
      {cls && open === "edit" && (
        <EditClassDialog
          action={cls.update}
          name={cls.name}
          teacherId={cls.teacherId}
          teachers={teachers}
          onClose={onClose}
        />
      )}
      {cls && open === "status" && (
        <ClassStatusDialog action={cls.setStatus} name={cls.name} archived={cls.archived} onClose={onClose} />
      )}
    </>
  );
}
