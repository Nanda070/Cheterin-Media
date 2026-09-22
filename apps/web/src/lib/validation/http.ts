import { NextResponse } from "next/server";
import type { z } from "zod";

export type ParseOk<T> = { ok: true; data: T };
export type ParseFail = { ok: false; response: NextResponse };
export type ParseResult<T> = ParseOk<T> | ParseFail;

function badRequest(issues?: Array<{ path: string; message: string }>) {
  return NextResponse.json(
    {
      error: "bad_request" as const,
      ...(issues && issues.length > 0 ? { issues } : {}),
    },
    { status: 400 },
  );
}

function issueList(error: z.ZodError) {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join(".") || "(root)",
    message: issue.message,
  }));
}

/** Parse JSON body with a Zod schema. Invalid JSON / schema → 400 `{ error: "bad_request", issues? }`. */
export async function parseJsonBody<T>(
  req: Request,
  schema: z.ZodType<T>,
): Promise<ParseResult<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, response: badRequest() };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, response: badRequest(issueList(parsed.error)) };
  }
  return { ok: true, data: parsed.data };
}

/** Parse URL search params (string map) with a Zod schema. */
export function parseSearchParams<T>(
  url: URL | string,
  schema: z.ZodType<T>,
): ParseResult<T> {
  const search = typeof url === "string" ? new URL(url).searchParams : url.searchParams;
  const raw = Object.fromEntries(search.entries());
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, response: badRequest(issueList(parsed.error)) };
  }
  return { ok: true, data: parsed.data };
}
