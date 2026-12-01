import { auth } from "@/auth";
import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";

type DistrictPositionInput = {
  title: string;
  status: "current" | "past";
  startYear: number | null;
  endYear: number | null;
};

export async function POST(request: Request) {
  if (!(await auth())?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const parsed: unknown = await request.json();

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const body = parsed as Record<string, unknown>;

    const name = typeof body.name === "string" ? body.name.trim() : "";

    const lodge = typeof body.lodge === "string" ? body.lodge.trim() : "";

    const years = body.pastMasterYears;
    const isFrequent = body.isFrequent;

    const optionalText = (value: unknown, max: number) =>
      typeof value === "string" && value.trim().length <= max
        ? value.trim() || null
        : value == null
          ? null
          : undefined;

    const honorific = optionalText(body.honorific, 50);
    const currentLodgeOffice = optionalText(body.currentLodgeOffice, 150);
    const notes = optionalText(body.notes, 2000);

    const formalIntroductionGroup = body.formalIntroductionGroup ?? null;

    const formalIntroductionOrder = body.formalIntroductionOrder ?? null;

    if (
      !name ||
      name.length > 150 ||
      !lodge ||
      lodge.length > 150 ||
      !Array.isArray(years) ||
      years.length > 20 ||
      !years.every(
        (year: unknown) =>
          typeof year === "number" &&
          Number.isInteger(year) &&
          year >= 1700 &&
          year <= new Date().getFullYear(),
      ) ||
      typeof isFrequent !== "boolean" ||
      honorific === undefined ||
      currentLodgeOffice === undefined ||
      notes === undefined ||
      (formalIntroductionGroup !== null &&
        formalIntroductionGroup !== 1 &&
        formalIntroductionGroup !== 2 &&
        formalIntroductionGroup !== 3 &&
        formalIntroductionGroup !== 4) ||
      (formalIntroductionOrder !== null &&
        (typeof formalIntroductionOrder !== "number" ||
          !Number.isInteger(formalIntroductionOrder) ||
          formalIntroductionOrder < 1 ||
          formalIntroductionOrder > 9999)) ||
      (formalIntroductionGroup === null && formalIntroductionOrder !== null)
    ) {
      return NextResponse.json(
        { error: "Invalid member information." },
        { status: 400 },
      );
    }

    // Support multiple District positions.
    // Also accept the original Add Brother form until
    // its interface is updated.
    let rawPositions: unknown;

    if (body.districtPositions !== undefined) {
      rawPositions = body.districtPositions;
    } else {
      const legacyTitle =
        typeof body.districtTitle === "string" ? body.districtTitle.trim() : "";

      rawPositions = legacyTitle
        ? [
            {
              title: legacyTitle,
              status: body.districtStatus === "past" ? "past" : "current",
              startYear: null,
              endYear: null,
            },
          ]
        : [];
    }

    if (!Array.isArray(rawPositions) || rawPositions.length > 20) {
      return NextResponse.json(
        { error: "Invalid District positions." },
        { status: 400 },
      );
    }

    const positions: DistrictPositionInput[] = [];

    for (const raw of rawPositions) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return NextResponse.json(
          { error: "Invalid District position." },
          { status: 400 },
        );
      }

      const position = raw as Record<string, unknown>;

      const title =
        typeof position.title === "string" ? position.title.trim() : "";

      const validYear = (value: unknown) =>
        value === null ||
        (typeof value === "number" &&
          Number.isInteger(value) &&
          value >= 1700 &&
          value <= new Date().getFullYear());

      if (
        !title ||
        title.length > 150 ||
        (position.status !== "current" && position.status !== "past") ||
        !validYear(position.startYear) ||
        !validYear(position.endYear) ||
        (position.status === "current" && position.endYear !== null) ||
        (typeof position.startYear === "number" &&
          typeof position.endYear === "number" &&
          position.endYear < position.startYear)
      ) {
        return NextResponse.json(
          {
            error: "Invalid District title or service years.",
          },
          { status: 400 },
        );
      }

      positions.push({
        title,
        status: position.status,
        startYear: position.startYear as number | null,
        endYear: position.endYear as number | null,
      });
    }

    const member = await prisma.member.create({
      data: {
        name,
        lodge,
        pastMasterYears: [...new Set(years as number[])].sort((a, b) => a - b),
        honorific,
        currentLodgeOffice,
        notes,
        isFrequent,
        formalIntroductionGroup,
        formalIntroductionOrder,
        districtPositions: {
          create: positions,
        },
      },
      include: {
        districtPositions: true,
      },
    });

    return NextResponse.json(member, {
      status: 201,
    });
  } catch (error) {
    console.error("Failed to create member:", error);

    return NextResponse.json(
      { error: "Failed to save member." },
      { status: 500 },
    );
  }
}
