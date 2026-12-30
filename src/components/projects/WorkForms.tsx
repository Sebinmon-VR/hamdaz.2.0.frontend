"use client";

/** Writing work into the projects report, and correcting a line of it. */

import clsx from "clsx";
import { useId, useState } from "react";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import type {
  ProjectSheetOut,
  WorkEditIn,
  WorkIn,
  WorkKind,
  WorkLineOut,
  WorkNextOut,
} from "@/lib/types";
import { AreaBox, Btn, Labeled, SelectBox, TextBox } from "@/components/payroll/ui";
import { InlineNotice, Modal } from "@/components/ui/feedback";

export const WORK_KINDS: { value: WorkKind; label: string }[] = [
  { value: "built", label: "Built" },
  { value: "improved", label: "Improved" },
  { value: "fixed", label: "Fixed" },
];

function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function KindPicker<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div role="radiogroup" aria-label="Kind of work" className="flex h-8 w-fit rounded-md border border-line p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={clsx(
            "rounded px-3 text-[12.5px] transition",
            option.value === value
              ? "bg-panel-3 font-semibold text-ink"
              : "text-ink-3 hover:text-ink",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** The sections the project has, or a new one typed in. */
function SectionBox({
  value,
  onChange,
  names,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  names: string[];
  disabled?: boolean;
}) {
  const list = useId();
  return (
    <>
      <TextBox
        list={list}
        value={value}
        maxLength={300}
        disabled={disabled}
        placeholder="Pick one, or type a new name"
        onChange={(event) => onChange(event.target.value)}
      />
      <datalist id={list}>
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  );
}

export function AddWork({
  projects,
  first,
  onClose,
}: {
  projects: ProjectSheetOut[];
  first?: string;
  onClose: () => void;
}) {
  const [projectId, setProjectId] = useState(first ?? projects[0]?.id ?? "");
  const [section, setSection] = useState("");
  const [kind, setKind] = useState<WorkIn["kind"]>("built");
  const [day, setDay] = useState(today());
  const [text, setText] = useState("");

  const project = projects.find((entry) => entry.id === projectId) ?? projects[0];
  const items = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const ahead = kind === "next";
  // Work to come is planned by whoever runs the project; the server says the same.
  const kinds = [
    ...WORK_KINDS,
    ...(project?.can_manage ? [{ value: "next" as const, label: "Next" }] : []),
  ];

  const save = useAction(async () => {
    const body: WorkIn = { section: section.trim(), kind, items, done_on: ahead ? null : day };
    await api.post(`/projects/${project.id}/work`, body);
    return true;
  });

  return (
    <Modal
      open
      onClose={onClose}
      title="Add work"
      footer={
        <>
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn
            variant="accent"
            loading={save.pending}
            disabled={!project || items.length === 0 || (!ahead && !section.trim())}
            onClick={async () => {
              if (await save.run()) onClose();
            }}
          >
            {items.length > 1 ? `Add ${items.length} lines` : "Add"}
          </Btn>
        </>
      }
    >
      <div className="space-y-3.5 pb-4">
        {save.error && <InlineNotice tone="danger">{save.error}</InlineNotice>}
        {projects.length > 1 && (
          <Labeled label="Project">
            <SelectBox
              value={projectId}
              onChange={(event) => {
                setProjectId(event.target.value);
                setSection("");
                setKind("built");
              }}
            >
              {projects.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </SelectBox>
          </Labeled>
        )}
        <div className="flex flex-wrap items-end gap-3.5">
          <KindPicker value={kind} onChange={setKind} options={kinds} />
          {!ahead && (
            <Labeled label="Day it was done" className="w-40">
              <TextBox type="date" value={day} max={today()} onChange={(event) => setDay(event.target.value)} />
            </Labeled>
          )}
        </div>
        <Labeled label="Section" required={!ahead}>
          <SectionBox value={section} onChange={setSection} names={project?.section_names ?? []} />
        </Labeled>
        <Labeled label="Work" required hint="One line for each piece, in 3 to 5 words.">
          <AreaBox
            rows={5}
            value={text}
            placeholder={"Excel download\nSearch by supplier"}
            onChange={(event) => setText(event.target.value)}
          />
        </Labeled>
      </div>
    </Modal>
  );
}

export type Changing = {
  project: ProjectSheetOut;
  section: string;
  line?: WorkLineOut;
  next?: WorkNextOut;
};

export function ChangeWork({ changing, onClose }: { changing: Changing; onClose: () => void }) {
  const { project, line, next } = changing;
  const it = (line ?? next)!;
  const [title, setTitle] = useState(it.title);
  const [section, setSection] = useState(changing.section);
  const [kind, setKind] = useState<WorkKind>(line?.kind ?? "built");
  const [day, setDay] = useState(line?.done_on ?? today());
  const [removing, setRemoving] = useState(false);
  const path = `/projects/${project.id}/work/${it.id}`;

  const save = useAction(async (done: boolean) => {
    const body: WorkEditIn = {};
    if (it.can_change) {
      if (title.trim() !== it.title) body.title = title.trim();
      if (section.trim() && section.trim() !== changing.section) body.section = section.trim();
    }
    if (line || done) Object.assign(body, { kind, done_on: day });
    if (done) body.done = true;
    await api.patch(path, body);
    return true;
  });
  const remove = useAction(async () => {
    await api.del(path);
    return true;
  });
  const act = async (run: Promise<boolean | undefined>) => {
    if (await run) onClose();
  };
  const problem = save.error ?? remove.error;

  return (
    <Modal
      open
      onClose={onClose}
      title={line ? "Change this line" : "Next"}
      footer={
        <>
          {it.can_change && (
            <Btn
              className="mr-auto"
              variant={removing ? "danger" : undefined}
              loading={remove.pending}
              onClick={() => (removing ? void act(remove.run()) : setRemoving(true))}
            >
              {removing ? "Yes, remove it" : "Remove"}
            </Btn>
          )}
          <Btn onClick={onClose}>Cancel</Btn>
          {it.can_change && (
            <Btn
              variant={line ? "accent" : undefined}
              loading={save.pending}
              disabled={!title.trim()}
              onClick={() => void act(save.run(false))}
            >
              Save
            </Btn>
          )}
          {next && (
            <Btn variant="accent" loading={save.pending} onClick={() => void act(save.run(true))}>
              It is finished
            </Btn>
          )}
        </>
      }
    >
      <div className="space-y-3.5 pb-4">
        {problem && <InlineNotice tone="danger">{problem}</InlineNotice>}
        <Labeled label="Work">
          <TextBox
            value={title}
            maxLength={200}
            disabled={!it.can_change}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Labeled>
        <Labeled label="Section">
          <SectionBox
            value={section}
            onChange={setSection}
            names={project.section_names}
            disabled={!it.can_change}
          />
        </Labeled>
        <div className="flex flex-wrap items-end gap-3.5">
          <KindPicker value={kind} onChange={setKind} options={WORK_KINDS} />
          <Labeled label={line ? "Day it was done" : "Finished on"} className="w-40">
            <TextBox type="date" value={day} max={today()} onChange={(event) => setDay(event.target.value)} />
          </Labeled>
        </div>
      </div>
    </Modal>
  );
}
