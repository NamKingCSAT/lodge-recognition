"use client";

import Link from "next/link";
import { useEffect, useState, type ComponentType, type FormEvent } from "react";
import Cropper, { type Area } from "react-easy-crop";

type PositionDraft = {
  id: string;
  title: string;
  status: "current" | "past";
  startYear: string;
  endYear: string;
};

type PhotoCropperProps = {
  image: string;
  crop: { x: number; y: number };
  zoom: number;
  aspect: number;
  cropShape?: "rect" | "round";
  showGrid?: boolean;
  onCropChange: (crop: { x: number; y: number }) => void;
  onZoomChange: (zoom: number) => void;
  onCropComplete: (area: Area, pixels: Area) => void;
};

const CompatibleCropper =
  Cropper as unknown as ComponentType<PhotoCropperProps>;

const inputStyle =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-slate-900 disabled:bg-slate-100";

function newPosition(): PositionDraft {
  return {
    id: crypto.randomUUID(),
    title: "",
    status: "current",
    startYear: "",
    endYear: "",
  };
}

async function makeCroppedImage(source: string, area: Area): Promise<Blob> {
  const image = new Image();
  image.src = source;
  await image.decode();

  const canvas = document.createElement("canvas");
  canvas.width = 600;
  canvas.height = 600;

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Image editing is not supported.");
  }

  ctx.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, 600, 600);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not crop image."));
      },
      "image/webp",
      0.85,
    );
  });
}

export default function NewMemberPage() {
  const [name, setName] = useState("");
  const [lodge, setLodge] = useState("Forest City Lodge");
  const [years, setYears] = useState("");
  const [honorific, setHonorific] = useState("");
  const [isFrequent, setIsFrequent] = useState(false);
  const [currentLodgeOffice, setCurrentLodgeOffice] = useState("");
  const [notes, setNotes] = useState("");

  const [positions, setPositions] = useState<PositionDraft[]>([]);

  const [formalGroup, setFormalGroup] = useState("");
  const [formalOrder, setFormalOrder] = useState("");

  const [source, setSource] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [cropPixels, setCropPixels] = useState<Area | null>(null);

  // Retain the ID if photo upload fails, avoiding duplicate members.
  const [createdId, setCreatedId] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!source) return;
    return () => URL.revokeObjectURL(source);
  }, [source]);

  function updatePosition(id: string, changes: Partial<PositionDraft>) {
    setPositions((current) =>
      current.map((position) =>
        position.id === id ? { ...position, ...changes } : position,
      ),
    );
  }

  function chooseFile(file?: File) {
    if (!file || saving) return;

    setError("");
    setMessage("");

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size === 0 ||
      file.size > 5 * 1024 * 1024
    ) {
      setError("Choose a JPG, PNG, or WebP under 5 MB.");
      return;
    }

    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCropPixels(null);
    setSource(URL.createObjectURL(file));
  }

  function resetForm() {
    setName("");
    setLodge("Forest City Lodge");
    setYears("");
    setHonorific("");
    setIsFrequent(false);
    setCurrentLodgeOffice("");
    setNotes("");
    setPositions([]);
    setFormalGroup("");
    setFormalOrder("");
    setSource(null);
    setCropPixels(null);
    setCreatedId(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving) return;

    setSaving(true);
    setError("");
    setMessage("");

    let memberId = createdId;

    try {
      // A retry skips member creation.
      if (!memberId) {
        const rawYears = years.trim()
          ? years.split(",").map((year) => year.trim())
          : [];

        const parsedYears = rawYears.map(Number);

        if (
          rawYears.some((year) => year === "") ||
          parsedYears.some(
            (year) =>
              !Number.isInteger(year) ||
              year < 1700 ||
              year > new Date().getFullYear(),
          )
        ) {
          throw new Error("Enter valid PM years separated by commas.");
        }

        const parsedPositions = positions.map((position) => {
          const startYear = position.startYear.trim()
            ? Number(position.startYear)
            : null;

          const endYear = position.endYear.trim()
            ? Number(position.endYear)
            : null;

          return {
            title: position.title.trim(),
            status: position.status,
            startYear,
            endYear,
          };
        });

        const validYear = (year: number | null) =>
          year === null ||
          (Number.isInteger(year) &&
            year >= 1700 &&
            year <= new Date().getFullYear());

        if (
          parsedPositions.length > 20 ||
          parsedPositions.some(
            (position) =>
              !position.title ||
              position.title.length > 150 ||
              !validYear(position.startYear) ||
              !validYear(position.endYear) ||
              (position.status === "current" && position.endYear !== null) ||
              (position.startYear !== null &&
                position.endYear !== null &&
                position.endYear < position.startYear),
          )
        ) {
          throw new Error("Check District position titles and service years.");
        }

        const group = formalGroup ? Number(formalGroup) : null;
        const order = formalOrder.trim() ? Number(formalOrder) : null;

        if (
          (group !== null && ![1, 2, 3, 4].includes(group)) ||
          (order !== null &&
            (!Number.isInteger(order) || order < 1 || order > 9999)) ||
          (group === null && order !== null)
        ) {
          throw new Error(
            "Choose a valid Formal Introduction Group and order.",
          );
        }

        if (source && !cropPixels) {
          throw new Error(
            "Please finish positioning the photograph before saving.",
          );
        }

        // Prepare the photograph before creating the member.
        // This catches image decoding errors early.
        let cropped: Blob | null = null;

        if (source && cropPixels) {
          cropped = await makeCroppedImage(source, cropPixels);
        }

        const response = await fetch("/api/admin/members", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name,
            lodge,
            pastMasterYears: parsedYears,
            honorific,
            isFrequent,
            currentLodgeOffice,
            notes,
            districtPositions: parsedPositions,
            formalIntroductionGroup: group,
            formalIntroductionOrder: order,
          }),
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error ?? "Unable to save brother.");
        }

        if (typeof result.id !== "string" || !result.id) {
          throw new Error(
            "Brother was saved, but the server did not return an ID. Check the roster before trying again.",
          );
        }

        const newMemberId = result.id as string;

        memberId = newMemberId;
        setCreatedId(newMemberId);

        // Upload the prepared image below, if selected.
        if (cropped) {
          await uploadPhoto(newMemberId, cropped);
        }
      } else if (source && cropPixels) {
        // Retry photo upload only; never create a second brother.
        const cropped = await makeCroppedImage(source, cropPixels);
        await uploadPhoto(memberId, cropped);
      }

      const savedName = name;
      resetForm();
      setMessage(`${savedName} was added successfully!`);
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : "Something went wrong.";

      setError(
        memberId
          ? `Brother was created, but could not complete the photograph upload: ${detail}`
          : detail,
      );
    } finally {
      setSaving(false);
    }
  }

  async function uploadPhoto(memberId: string, cropped: Blob) {
    const formData = new FormData();

    formData.append(
      "photo",
      new File([cropped], "portrait.webp", {
        type: "image/webp",
      }),
    );

    const response = await fetch(
      `/api/admin/members/${encodeURIComponent(memberId)}/photo`,
      {
        method: "POST",
        body: formData,
      },
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error ?? "Photo upload failed.");
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-xl">
        <Link
          href="/admin"
          className="mb-5 inline-block text-sm font-medium text-blue-700"
        >
          ← Back to Administration
        </Link>

        <div className="rounded-2xl bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-bold">Add Brother</h1>

          <p className="mt-2 text-sm text-slate-600">
            Create a complete brother profile, including photograph and formal
            introduction information.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-6">
            <fieldset
              disabled={saving || createdId !== null}
              className="space-y-5 disabled:opacity-70"
            >
              <label className="block text-sm font-medium">
                Full Name *
                <input
                  required
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputStyle}
                  placeholder="e.g. John Smith"
                />
              </label>

              <label className="block text-sm font-medium">
                Lodge *
                <input
                  required
                  maxLength={150}
                  value={lodge}
                  onChange={(e) => setLodge(e.target.value)}
                  className={inputStyle}
                />
              </label>

              <label className="block text-sm font-medium">
                Past Master Year(s)
                <input
                  value={years}
                  onChange={(e) => setYears(e.target.value)}
                  placeholder="e.g. 2005, 2008"
                  className={inputStyle}
                />
                <span className="mt-1 block text-xs text-slate-500">
                  Separate years with commas. Leave blank if unknown.
                </span>
              </label>

              <label className="block text-sm font-medium">
                Honorific
                <input
                  maxLength={50}
                  value={honorific}
                  onChange={(e) => setHonorific(e.target.value)}
                  placeholder="e.g. W.B. or R.W.B."
                  className={inputStyle}
                />
              </label>

              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <input
                  type="checkbox"
                  checked={isFrequent}
                  onChange={(e) => setIsFrequent(e.target.checked)}
                  className="h-5 w-5 accent-blue-800"
                />
                <span>
                  <span className="block font-semibold">Frequent Attendee</span>
                  <span className="text-sm text-slate-600">
                    Prioritize in the Attendance list.
                  </span>
                </span>
              </label>

              <label className="block text-sm font-medium">
                Current Lodge Office
                <input
                  maxLength={150}
                  value={currentLodgeOffice}
                  onChange={(e) => setCurrentLodgeOffice(e.target.value)}
                  placeholder="e.g. Lodge Education Officer"
                  className={inputStyle}
                />
              </label>

              <div className="space-y-4 border-t border-slate-200 pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">
                      District Positions
                    </h2>
                    <p className="text-xs text-slate-500">
                      Add current and past positions as needed.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setPositions((current) => [...current, newPosition()])
                    }
                    disabled={positions.length >= 20}
                    className="rounded-lg border border-blue-700 px-3 py-2 text-sm font-semibold text-blue-700"
                  >
                    + Add
                  </button>
                </div>

                {positions.map((position, index) => (
                  <div
                    key={position.id}
                    className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold">Position {index + 1}</h3>
                      <button
                        type="button"
                        onClick={() =>
                          setPositions((current) =>
                            current.filter((item) => item.id !== position.id),
                          )
                        }
                        className="text-sm font-medium text-red-700"
                      >
                        Remove
                      </button>
                    </div>

                    <label className="block text-sm font-medium">
                      Position Title *
                      <input
                        required
                        maxLength={150}
                        value={position.title}
                        onChange={(e) =>
                          updatePosition(position.id, {
                            title: e.target.value,
                          })
                        }
                        placeholder="e.g. District Deputy Grand Master"
                        className={inputStyle}
                      />
                    </label>

                    <label className="block text-sm font-medium">
                      Position Status
                      <select
                        value={position.status}
                        onChange={(e) =>
                          updatePosition(position.id, {
                            status: e.target.value as "current" | "past",
                            endYear:
                              e.target.value === "current"
                                ? ""
                                : position.endYear,
                          })
                        }
                        className={inputStyle}
                      >
                        <option value="current">Current</option>
                        <option value="past">Past</option>
                      </select>
                    </label>

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block text-sm font-medium">
                        Start Year
                        <input
                          type="number"
                          min={1700}
                          max={new Date().getFullYear()}
                          value={position.startYear}
                          onChange={(e) =>
                            updatePosition(position.id, {
                              startYear: e.target.value,
                            })
                          }
                          placeholder="Optional"
                          className={inputStyle}
                        />
                      </label>

                      <label className="block text-sm font-medium">
                        End Year
                        <input
                          type="number"
                          min={1700}
                          max={new Date().getFullYear()}
                          disabled={position.status === "current"}
                          value={position.endYear}
                          onChange={(e) =>
                            updatePosition(position.id, {
                              endYear: e.target.value,
                            })
                          }
                          placeholder="Optional"
                          className={inputStyle}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-4 border-t border-slate-200 pt-5">
                <h2 className="text-lg font-semibold">Formal Introductions</h2>

                <label className="block text-sm font-medium">
                  Introduction Group
                  <select
                    value={formalGroup}
                    onChange={(e) => {
                      setFormalGroup(e.target.value);
                      if (!e.target.value) setFormalOrder("");
                    }}
                    className={inputStyle}
                  >
                    <option value="">Not Assigned</option>
                    <option value="1">Group I</option>
                    <option value="2">Group II</option>
                    <option value="3">Group III</option>
                    <option value="4">Group IV</option>
                  </select>
                </label>

                <label className="block text-sm font-medium">
                  Introduction Order
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    disabled={!formalGroup}
                    value={formalOrder}
                    onChange={(e) => setFormalOrder(e.target.value)}
                    placeholder="e.g. 10"
                    className={inputStyle}
                  />
                  <span className="mt-1 block text-xs text-slate-500">
                    Lower numbers appear first within the group. Leave blank to
                    sort by name after numbered entries.
                  </span>
                </label>
              </div>

              <label className="block border-t border-slate-200 pt-5 text-sm font-medium">
                Notes
                <textarea
                  maxLength={2000}
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={inputStyle}
                  placeholder="Optional notes about this brother"
                />
              </label>
            </fieldset>

            <section className="space-y-4 border-t border-slate-200 pt-5">
              <h2 className="text-lg font-semibold">Member Photograph</h2>

              <p className="text-xs text-slate-500">
                Optional. JPG, PNG, or WebP under 5 MB.
              </p>

              {!source ? (
                <div className="space-y-3">
                  <div className="flex h-28 w-28 items-center justify-center rounded-xl bg-slate-200 text-sm text-slate-500">
                    No Photo
                  </div>

                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={saving}
                    onChange={(e) => {
                      chooseFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                    className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-blue-800 file:px-3 file:py-2 file:text-white"
                  />
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-sm text-slate-600">
                    Drag to position the face inside the square. Use the slider
                    to zoom.
                  </p>

                  <div className="relative h-80 overflow-hidden rounded-xl bg-slate-900">
                    <CompatibleCropper
                      image={source}
                      crop={crop}
                      zoom={zoom}
                      aspect={1}
                      cropShape="rect"
                      showGrid={true}
                      onCropChange={setCrop}
                      onZoomChange={setZoom}
                      onCropComplete={(_, pixels) => setCropPixels(pixels)}
                    />
                  </div>

                  <label className="block text-sm font-medium">
                    Zoom: {zoom.toFixed(1)}×
                    <input
                      type="range"
                      min={1}
                      max={3}
                      step={0.05}
                      value={zoom}
                      disabled={saving}
                      onChange={(e) => setZoom(Number(e.target.value))}
                      className="mt-2 w-full accent-blue-800"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setSource(null);
                      setCropPixels(null);
                    }}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold"
                  >
                    Remove Photograph
                  </button>
                </div>
              )}
            </section>

            {createdId && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
                <p className="font-semibold">Brother already created</p>
                <p className="mt-1">
                  His member information has been saved. You can retry the photo
                  upload without creating a duplicate.
                </p>
                <Link
                  href={`/admin/members/${createdId}/edit`}
                  className="mt-2 inline-block font-semibold text-blue-700 underline"
                >
                  Open saved brother
                </Link>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </p>
            )}

            {message && (
              <p
                role="status"
                className="rounded-lg bg-green-50 p-3 text-sm text-green-700"
              >
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={saving || (!!source && !cropPixels)}
              className="w-full rounded-xl bg-blue-800 px-4 py-4 font-semibold text-white disabled:opacity-50"
            >
              {saving
                ? "Saving..."
                : createdId
                  ? source
                    ? "Retry Photo Upload"
                    : "Finish"
                  : "Save Brother"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
