"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Member } from "../data/members";

type Tab = "attendance" | "recognition";
type SortOption = "year-asc" | "year-desc" | "name-asc" | "name-desc";
type MemberFilter =
  | "all"
  | "home"
  | "district-all"
  | "district-current"
  | "district-past"
  | "district-none";

const HOME_LODGE = "Forest City Lodge";
const STORAGE_KEY = "lodge-recognition-attendance";
const ATTENDANCE_EVENT = "lodge-attendance-updated";

// --------------------
// Attendance storage
// --------------------

function getAttendanceSnapshot() {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function getServerAttendanceSnapshot() {
  return "[]";
}

function subscribeToAttendance(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(ATTENDANCE_EVENT, callback);

  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(ATTENDANCE_EVENT, callback);
  };
}

// --------------------
// Member utilities
// --------------------

function isHomePastMaster(member: Member) {
  return member.lodge === HOME_LODGE;
}

function getFirstYear(member: Member) {
  return member.pastMasterYears.length
    ? Math.min(...member.pastMasterYears)
    : Number.MAX_SAFE_INTEGER;
}

function getYearLabel(member: Member) {
  return member.pastMasterYears.length
    ? [...member.pastMasterYears].sort((a, b) => a - b).join(", ")
    : "Unknown";
}

function getDistrictLabel(member: Member) {
  return member.districtPositions
    .map((position) => {
      const title = position.title.trim();

      if (position.status === "past" && !/^past\b/i.test(title)) {
        return `Past ${title}`;
      }

      return title;
    })
    .join(" · ");
}

function hasDistrictStatus(member: Member, status: "current" | "past") {
  return member.districtPositions.some(
    (position) => position.status === status,
  );
}

function matchesMemberFilter(member: Member, filter: MemberFilter) {
  switch (filter) {
    case "home":
      return isHomePastMaster(member);

    case "district-all":
      return member.districtPositions.length > 0;

    case "district-current":
      return hasDistrictStatus(member, "current");

    case "district-past":
      return hasDistrictStatus(member, "past");

    case "district-none":
      return member.districtPositions.length === 0;

    default:
      return true;
  }
}

function sortMembers(list: Member[], sort: SortOption) {
  return [...list].sort((a, b) => {
    if (sort === "name-asc") {
      return a.name.localeCompare(b.name);
    }

    if (sort === "name-desc") {
      return b.name.localeCompare(a.name);
    }

    const aYear = getFirstYear(a);
    const bYear = getFirstYear(b);

    // Unknown PM years always appear last.
    const aUnknown = aYear === Number.MAX_SAFE_INTEGER;
    const bUnknown = bYear === Number.MAX_SAFE_INTEGER;

    if (aUnknown !== bUnknown) {
      return aUnknown ? 1 : -1;
    }

    if (sort === "year-desc") {
      return bYear - aYear || a.name.localeCompare(b.name);
    }

    return aYear - bYear || a.name.localeCompare(b.name);
  });
}

function sortAttendanceMembers(list: Member[], sort: SortOption) {
  return sortMembers(list, sort).sort(
    (a, b) => Number(b.isFrequent) - Number(a.isFrequent),
  );
}

// --------------------
// Member photo
// --------------------

function PhotoViewer({
  photo,
  name,
  onClose,
  hideName = false,
}: {
  photo: string;
  name: string;
  onClose: () => void;
  hideName?: boolean;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="presentation"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Photograph of ${name}`}
        className="relative flex max-h-full w-full max-w-2xl flex-col items-center gap-4"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close photograph"
          className="absolute right-0 top-0 z-10 rounded-full bg-white px-3 py-2 text-xl font-bold text-slate-900"
        >
          ×
        </button>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo}
          alt={name}
          className="max-h-[80dvh] w-full rounded-xl object-contain"
        />

        {!hideName && (
          <p className="text-center text-xl font-semibold text-white">{name}</p>
        )}
      </div>
    </div>
  );
}

function MemberPhoto({
  member,
  size = "normal",
  hideName = false,
}: {
  member: Member;
  size?: "compact" | "normal" | "large";
  hideName?: boolean;
}) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const [showViewer, setShowViewer] = useState(false);
  const sizes = {
    compact: "h-16 w-16 text-base",
    normal: "h-26 w-26 text-xl",
    large: "h-36 w-36 text-2xl",
  };

  const initials = member.name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2);

  if (!member.photo || failedPhoto === member.photo) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-xl bg-slate-200 font-bold text-slate-600 ${sizes[size]}`}
      >
        {initials}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setShowViewer(true);
        }}
        aria-label={
          hideName
            ? "Enlarge member photograph"
            : `Enlarge photograph of ${member.name}`
        }
        className="shrink-0 cursor-zoom-in rounded-xl"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={member.photo}
          alt={member.name}
          onError={() => setFailedPhoto(member.photo ?? null)}
          className={`rounded-xl object-cover ${sizes[size]}`}
        />
      </button>

      {showViewer && (
        <PhotoViewer
          photo={member.photo}
          name={member.name}
          hideName={hideName}
          onClose={() => setShowViewer(false)}
        />
      )}
    </>
  );
}

// --------------------
// Member card
// --------------------

function MemberCard({
  member,
  selectable,
  checked,
  onToggle,
  size = "normal",
  practiceMode = false,
}: {
  member: Member;
  selectable?: boolean;
  checked?: boolean;
  onToggle?: () => void;
  size?: "compact" | "normal" | "large";
  practiceMode?: boolean;
}) {
  const districtLabel = getDistrictLabel(member);
  const isCompact = size === "compact";

  const currentDistrictOffice = member.districtPositions.find(
    (position) => position.status === "current",
  );

  const pastDistrictOffice = member.districtPositions.find(
    (position) => position.status === "past",
  );

  const compactTitle = currentDistrictOffice
    ? currentDistrictOffice.title
    : pastDistrictOffice
      ? `Past ${pastDistrictOffice.title}`
      : (member.currentLodgeOffice ?? "");

  const content = (
    <>
      <MemberPhoto member={member} size={size} hideName={practiceMode} />

      {!practiceMode && (
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-slate-900">
              {member.honorific ? `${member.honorific} ` : ""}
              {member.name}
            </h3>

            {selectable && member.isFrequent && (
              <span
                title="Frequent attendee"
                aria-label="Frequent attendee"
                className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-100 text-xs text-amber-700"
              >
                ★
              </span>
            )}
          </div>

          {isCompact ? (
            compactTitle && (
              <p className="text-xs font-medium text-blue-700">
                {compactTitle}
              </p>
            )
          ) : (
            <>
              {districtLabel && (
                <p className="mt-1 text-sm font-semibold text-blue-700">
                  {districtLabel}
                </p>
              )}

              {member.currentLodgeOffice && (
                <p className="text-sm font-medium text-slate-700">
                  {member.currentLodgeOffice}
                </p>
              )}
            </>
          )}

          <p className="text-sm text-slate-500">
            Past Master · {getYearLabel(member)}
          </p>

          {!isCompact && (
            <p className="text-xs text-slate-400">{member.lodge}</p>
          )}
        </div>
      )}
    </>
  );

  if (selectable) {
    return (
      <div
        className={`flex w-full items-center gap-4 rounded-2xl border p-4 text-left shadow-sm transition ${
          checked ? "border-blue-300 bg-blue-50" : "border-slate-200 bg-white"
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-4">{content}</div>

        <button
          type="button"
          onClick={onToggle}
          aria-pressed={checked}
          aria-label={`${member.name}: ${
            checked ? "present" : "absent"
          }. Toggle attendance.`}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-blue-800"
        >
          <span aria-hidden="true" className="text-xl font-bold">
            {checked ? "✓" : "+"}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-4 rounded-2xl border border-slate-200 bg-white shadow-sm ${
        size === "compact" ? "p-2" : "p-3 sm:p-4"
      }`}
    >
      {content}
    </div>
  );
}

function FormalMemberCard({
  member,
  size,
}: {
  member: Member;
  size: "compact" | "large";
}) {
  const districtLabel = getDistrictLabel(member);

  return (
    <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      <MemberPhoto member={member} size={size} />

      <div className="min-w-0 flex-1">
        <h3 className="text-base font-bold text-slate-900">
          {member.honorific ? `${member.honorific} ` : ""}
          {member.name}
        </h3>

        {districtLabel && (
          <p className="mt-1 text-sm font-semibold text-blue-700">
            {districtLabel}
          </p>
        )}

        {member.currentLodgeOffice && (
          <p className="mt-1 text-sm text-slate-700">
            {member.currentLodgeOffice}
          </p>
        )}
      </div>
    </div>
  );
}

// --------------------
// Main application
// --------------------

export default function RecognitionClient({ members }: { members: Member[] }) {
  const [tab, setTab] = useState<Tab>("attendance");
  const [practiceMode, setPracticeMode] = useState(false);
  const [shuffledIds, setShuffledIds] = useState<string[] | null>(null);
  const [search, setSearch] = useState("");
  const [forestCityExpanded, setForestCityExpanded] = useState(true);
  const [otherLodgesExpanded, setOtherLodgesExpanded] = useState(true);

  const [sort, setSort] = useState<SortOption>("year-asc");
  const [recognitionSort, setRecognitionSort] =
    useState<SortOption>("year-asc");

  const [memberFilter, setMemberFilter] = useState<MemberFilter>("all");
  const attendanceSnapshot = useSyncExternalStore(
    subscribeToAttendance,
    getAttendanceSnapshot,
    getServerAttendanceSnapshot,
  );

  const [recognitionView, setRecognitionView] = useState<
    "compact" | "detailed"
  >("detailed");

  const [recognitionMode, setRecognitionMode] = useState<"regular" | "formal">(
    "regular",
  );

  const selected = useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(attendanceSnapshot);
      const validIds = new Set(members.map((member) => member.id));

      if (!Array.isArray(parsed)) return [];

      return parsed.filter(
        (id): id is string => typeof id === "string" && validIds.has(id),
      );
    } catch {
      return [];
    }
  }, [attendanceSnapshot, members]);

  const selectedIds = new Set(selected);

  function saveAttendance(next: string[]) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(ATTENDANCE_EVENT));
    } catch {
      console.warn("Could not save attendance.");
    }
  }

  function shuffleCards() {
    const ids = members.map((member) => member.id);

    // Fisher-Yates shuffle
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }

    setShuffledIds(ids);
  }

  function toggleMember(id: string) {
    const next = selectedIds.has(id)
      ? selected.filter((value) => value !== id)
      : [...selected, id];

    saveAttendance(next);
  }

  // --------------------
  // Search and filtering
  // --------------------

  const filteredMembers = members.filter((member) => {
    const searchable = [
      member.name,
      member.lodge,
      member.honorific ?? "",
      member.currentLodgeOffice ?? "",
      ...member.pastMasterYears.map(String),
      ...member.districtPositions.map((p) => p.title),
    ]
      .join(" ")
      .toLowerCase();

    const matchesSearch = searchable.includes(search.trim().toLowerCase());

    const matchesType = matchesMemberFilter(member, memberFilter);

    return matchesSearch && matchesType;
  });

  // IMPORTANT: This goes AFTER the closing });

  const sortedFilteredMembers = shuffledIds
    ? [...filteredMembers].sort((a, b) => {
        const aIndex = shuffledIds.indexOf(a.id);
        const bIndex = shuffledIds.indexOf(b.id);

        return aIndex - bIndex;
      })
    : sortAttendanceMembers(filteredMembers, sort);

  const forestCityMembers = sortedFilteredMembers.filter(
    (member) => member.lodge.trim().toLowerCase() === HOME_LODGE.toLowerCase(),
  );

  const otherLodgeMembers = sortedFilteredMembers.filter(
    (member) => member.lodge.trim().toLowerCase() !== HOME_LODGE.toLowerCase(),
  );

  const forestCityPresent = forestCityMembers.filter((member) =>
    selectedIds.has(member.id),
  ).length;

  const otherLodgesPresent = otherLodgeMembers.filter((member) =>
    selectedIds.has(member.id),
  ).length;

  // Recognition uses ALL selected members, regardless
  // of directory search/filter settings.
  const attending = members.filter((member) => selectedIds.has(member.id));

  const formalGroups = [1, 2, 3, 4].map((group) => ({
    group,
    members: attending
      .filter((member) => member.formalIntroductionGroup === group)
      .sort((a, b) => {
        const aOrder = a.formalIntroductionOrder ?? Number.MAX_SAFE_INTEGER;
        const bOrder = b.formalIntroductionOrder ?? Number.MAX_SAFE_INTEGER;

        return aOrder - bOrder || a.name.localeCompare(b.name);
      }),
  }));

  const attendingDistrictOfficers = sortMembers(
    attending.filter(
      (member) =>
        member.lodge.trim().toLowerCase() !== HOME_LODGE.toLowerCase() &&
        member.districtPositions.length > 0,
    ),
    recognitionSort,
  );

  const attendingPastMasters = sortMembers(
    attending.filter(
      (member) =>
        member.lodge.trim().toLowerCase() === HOME_LODGE.toLowerCase(),
    ),
    recognitionSort,
  );

  function renderGroup(
    title: string,
    group: Member[],
    selectable: boolean,
    size: "compact" | "normal" | "large" = "normal",
  ) {
    if (group.length === 0) return null;

    return (
      <section className="mb-7">
        <h3 className="mb-3 text-lg font-bold text-slate-800">
          {title}
          <span className="ml-2 text-sm font-normal text-slate-500">
            ({group.length})
          </span>
        </h3>

        <div className="space-y-3">
          {group.map((member) => (
            <MemberCard
              key={member.id}
              member={member}
              selectable={selectable}
              checked={selectedIds.has(member.id)}
              onToggle={() => toggleMember(member.id)}
              size={size}
            />
          ))}
        </div>
      </section>
    );
  }

  const sortOptions: {
    value: SortOption;
    label: string;
  }[] = [
    { value: "year-asc", label: "PM Year: Oldest First" },
    { value: "year-desc", label: "PM Year: Newest First" },
    { value: "name-asc", label: "Name: A–Z" },
    { value: "name-desc", label: "Name: Z–A" },
  ];

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <header className="mb-7 text-center">
          <h1 className="text-3xl font-bold">Lodge Recognition</h1>
          <p className="mt-2 text-slate-600">Forest City Lodge</p>
          <p className="text-sm text-slate-500">
            Past Masters & District Officers
          </p>
        </header>

        {/* Navigation */}
        <nav className="mb-6 grid grid-cols-2 gap-2">
          {(["attendance", "recognition"] as Tab[]).map((item) => (
            <button
              key={item}
              onClick={() => setTab(item)}
              className={`rounded-xl px-2 py-3 text-sm font-semibold capitalize ${
                tab === item
                  ? "bg-blue-800 text-white"
                  : "bg-white text-slate-700 hover:bg-slate-200"
              }`}
            >
              {item}
            </button>
          ))}
        </nav>

        {/* Directory and attendance controls */}
        {tab !== "recognition" && (
          <div className="mb-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <input
              type="search"
              placeholder="Search name, year, lodge, or office..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full rounded-xl border border-slate-300 p-3 outline-none focus:border-blue-600"
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                Sort by
                <select
                  value={sort}
                  onChange={(event) =>
                    setSort(event.target.value as SortOption)
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3"
                >
                  {sortOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium">
                Member Type
                <select
                  value={memberFilter}
                  onChange={(event) =>
                    setMemberFilter(event.target.value as MemberFilter)
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3"
                >
                  <option value="all">All Brethren</option>
                  <option value="home">Forest City Past Masters</option>
                  <option value="district-all">All District Officers</option>
                  <option value="district-current">
                    Current District Officers
                  </option>
                  <option value="district-past">Past District Officers</option>
                  <option value="district-none">No District Position</option>
                </select>
              </label>
            </div>

            <p className="text-xs text-slate-500">
              Showing {filteredMembers.length} of {members.length} brethren.
              Sorting and filtering do not change attendance.
            </p>
          </div>
        )}

        {/* Floating Practice Controls */}
        {tab === "attendance" && (
          <div className="fixed right-3 top-3 z-40 flex flex-col items-end gap-1.5">
            <button
              type="button"
              onClick={() => setPracticeMode((prev) => !prev)}
              aria-pressed={practiceMode}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold shadow-md transition ${
                practiceMode
                  ? "border-blue-800 bg-blue-800 text-white"
                  : "border-slate-300 bg-white text-slate-700"
              }`}
            >
              {practiceMode ? "👁 Practice ON" : "👁 Practice OFF"}
            </button>

            <button
              type="button"
              onClick={shuffleCards}
              disabled={!practiceMode}
              className="rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-800 shadow-md disabled:opacity-50"
            >
              🔀 Shuffle
            </button>

            {shuffledIds && (
              <button
                type="button"
                onClick={() => setShuffledIds(null)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 shadow-md"
              >
                ↺ Restore
              </button>
            )}
          </div>
        )}

        {/* Attendance */}
        {tab === "attendance" && (
          <>
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">Attendance</h2>
                <p className="text-sm text-slate-600">
                  {selected.length} of {members.length} present
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Start a new meeting? This will clear all attendance selections.",
                      )
                    ) {
                      saveAttendance([]);
                    }
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
                >
                  New Meeting
                </button>
              </div>
            </div>

            <section className="mb-7">
              <button
                type="button"
                onClick={() => setForestCityExpanded((prev) => !prev)}
                aria-expanded={forestCityExpanded}
                className="mb-3 flex w-full items-center justify-between rounded-xl bg-white p-4 text-left font-bold text-slate-800 shadow-sm"
              >
                <span className="flex flex-col gap-1">
                  <span>Forest City Lodge</span>
                  <span className="text-sm font-normal text-slate-600">
                    {forestCityPresent} of {forestCityMembers.length} present
                  </span>
                </span>
                <span>{forestCityExpanded ? "▲ Collapse" : "▼ Expand"}</span>
              </button>

              {forestCityExpanded && (
                <div className="space-y-3">
                  {forestCityMembers.map((member) => (
                    <MemberCard
                      key={member.id}
                      member={member}
                      selectable
                      checked={selectedIds.has(member.id)}
                      onToggle={() => toggleMember(member.id)}
                      practiceMode={practiceMode}
                    />
                  ))}
                </div>
              )}
            </section>

            <section className="mb-7">
              <button
                type="button"
                onClick={() => setOtherLodgesExpanded((prev) => !prev)}
                aria-expanded={otherLodgesExpanded}
                className="mb-3 flex w-full items-center justify-between rounded-xl bg-white p-4 text-left font-bold text-slate-800 shadow-sm"
              >
                <span className="flex flex-col gap-1">
                  <span>Other Lodges</span>
                  <span className="text-sm font-normal text-slate-600">
                    {otherLodgesPresent} of {otherLodgeMembers.length} present
                  </span>
                </span>

                <span>{otherLodgesExpanded ? "▲ Collapse" : "▼ Expand"}</span>
              </button>

              {otherLodgesExpanded && (
                <div className="space-y-3">
                  {otherLodgeMembers.map((member) => (
                    <MemberCard
                      key={member.id}
                      member={member}
                      selectable
                      checked={selectedIds.has(member.id)}
                      onToggle={() => toggleMember(member.id)}
                      practiceMode={practiceMode}
                    />
                  ))}
                </div>
              )}
            </section>

            {filteredMembers.length === 0 && (
              <p className="rounded-xl bg-white p-6 text-center text-slate-500">
                No matching brethren.
              </p>
            )}

            <button
              onClick={() => setTab("recognition")}
              className="mt-4 w-full rounded-xl bg-blue-800 px-4 py-4 font-semibold text-white"
            >
              View Recognition List →
            </button>
          </>
        )}

        {/* Recognition */}
        {tab === "recognition" && (
          <>
            <div className="mb-6">
              <h2 className="text-2xl font-bold">Recognition List</h2>
              <p className="text-sm text-slate-600">
                {attending.length} brethren selected
              </p>
            </div>

            <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-white p-2 shadow-sm">
              <button
                type="button"
                onClick={() => setRecognitionMode("regular")}
                aria-pressed={recognitionMode === "regular"}
                className={`rounded-lg px-3 py-3 text-sm font-semibold ${
                  recognitionMode === "regular"
                    ? "bg-blue-800 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                Regular
              </button>

              <button
                type="button"
                onClick={() => setRecognitionMode("formal")}
                aria-pressed={recognitionMode === "formal"}
                className={`rounded-lg px-3 py-3 text-sm font-semibold ${
                  recognitionMode === "formal"
                    ? "bg-blue-800 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                Formal Introductions
              </button>
            </div>

            <div className="mb-5 flex gap-2 rounded-xl bg-white p-2 shadow-sm">
              <button
                type="button"
                onClick={() => setRecognitionView("compact")}
                className={`flex-1 rounded-lg px-4 py-3 text-sm font-semibold ${
                  recognitionView === "compact"
                    ? "bg-blue-800 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                Compact
              </button>

              <button
                type="button"
                onClick={() => setRecognitionView("detailed")}
                className={`flex-1 rounded-lg px-4 py-3 text-sm font-semibold ${
                  recognitionView === "detailed"
                    ? "bg-blue-800 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                Detailed
              </button>
            </div>

            <label className="mb-6 block rounded-2xl border border-slate-200 bg-white p-4 text-sm font-medium shadow-sm">
              Recognition Order
              <select
                value={recognitionSort}
                onChange={(event) =>
                  setRecognitionSort(event.target.value as SortOption)
                }
                className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3"
              >
                {sortOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            {attending.length === 0 && (
              <p className="rounded-xl bg-white p-6 text-center text-slate-600">
                Nobody selected yet. Go to Attendance to check in the brethren.
              </p>
            )}

            {recognitionMode === "regular" ? (
              <>
                {renderGroup(
                  "Visiting District Officers",
                  attendingDistrictOfficers,
                  false,
                  recognitionView === "compact" ? "compact" : "large",
                )}

                {renderGroup(
                  "Forest City Past Masters",
                  attendingPastMasters,
                  false,
                  recognitionView === "compact" ? "compact" : "large",
                )}
              </>
            ) : (
              <div className="space-y-5">
                {[
                  {
                    group: "I",
                    title: "Appointive Officers & Distinguished Visitors",
                    honors: "No Grand Honors",
                    description:
                      "Past District Education Officers, Past DDGMs, Associate Grand Chaplains, Past Grand Tylers, and other qualifying visitors.",
                  },
                  {
                    group: "II",
                    title: "Grand Lodge Officers & Appointments",
                    honors: "Grand Honors at the Altar",
                    description:
                      "Past Grand Masters, current Grand Lodge officers, District Education Officers, District Advisors, and qualifying DDGMs.",
                  },
                  {
                    group: "III",
                    title: "Visiting Grand Masters & Deputy Grand Masters",
                    honors: "Grand Honors at the Altar",
                    description:
                      "Visiting Grand Masters and Deputy Grand Masters from other jurisdictions.",
                  },
                  {
                    group: "IV",
                    title: "Grand Lodge of Ohio",
                    honors: "Special Reception",
                    description:
                      "District Deputy Grand Masters in their assigned lodges, the Deputy Grand Master, and the Grand Master.",
                  },
                ].map((item) => (
                  <section
                    key={item.group}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                  >
                    <div className="border-b border-slate-200 bg-slate-50 p-4">
                      <h3 className="text-lg font-bold text-slate-900">
                        Group {item.group}
                      </h3>

                      <p className="mt-1 font-semibold text-slate-800">
                        {item.title}
                      </p>

                      <p className="mt-2 text-sm font-medium text-blue-700">
                        {item.honors}
                      </p>
                    </div>

                    <div className="space-y-3 p-4">
                      <p className="text-sm text-slate-600">
                        {item.description}
                      </p>

                      {formalGroups
                        .find(
                          (group) =>
                            group.group ===
                            ({ I: 1, II: 2, III: 3, IV: 4 } as const)[
                              item.group as "I" | "II" | "III" | "IV"
                            ],
                        )

                        ?.members.map((member) => (
                          <FormalMemberCard
                            key={member.id}
                            member={member}
                            size={
                              recognitionView === "compact"
                                ? "compact"
                                : "large"
                            }
                          />
                        ))}

                      {!formalGroups.some(
                        (group) =>
                          group.group ===
                            ({ I: 1, II: 2, III: 3, IV: 4 } as const)[
                              item.group as "I" | "II" | "III" | "IV"
                            ] && group.members.length > 0,
                      ) && (
                        <p className="text-sm italic text-slate-500">
                          No brethren checked in for this group.
                        </p>
                      )}
                    </div>
                  </section>
                ))}

                <p className="text-xs text-slate-500">
                  Formal introductions follow the Ohio Grand Lodge Officers
                  Manual. Each brother should be introduced only once.
                </p>
              </div>
            )}

            {attending.length > 0 && (
              <p className="mt-5 text-xs text-slate-500">
                Each brother appears once. The two groups are sorted
                independently. This is a roster order, not verified ceremonial
                precedence.
              </p>
            )}

            <button
              onClick={() => setTab("attendance")}
              className="mt-6 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-semibold"
            >
              ← Back to Attendance
            </button>
          </>
        )}
      </div>
    </main>
  );
}
