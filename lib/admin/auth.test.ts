import { describe, expect, it, vi } from "vitest";
import { adminEmails, adminUserIds, isAdmin } from "./auth";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => null, createAdminClient: () => null }));

const google = (email: string, extra: Record<string, unknown> = {}) => ({
  id: "11111111-1111-4111-8111-111111111111",
  email,
  is_anonymous: false,
  app_metadata: { provider: "google", providers: ["google"] },
  ...extra,
});
const password = (id: string, email = "admin@example.com") =>
  google(email, { id, app_metadata: { provider: "email", providers: ["email"] } });

describe("admin env lists", () => {
  it("read a comma separated list, trimmed and lower case", () => {
    expect(adminEmails(" Owner@Example.com, second@example.com ,,")).toEqual(["owner@example.com", "second@example.com"]);
    expect(adminUserIds(" AAAA-1 ")).toEqual(["aaaa-1"]);
    expect(adminEmails(undefined)).toEqual([]);
    expect(adminEmails("")).toEqual([]);
  });
});

describe("isAdmin", () => {
  const emails = ["owner@example.com"];

  it("lets in a listed email signed in with Google, whatever the letter case", () => {
    expect(isAdmin(google("Owner@Example.com"), emails)).toBe(true);
  });

  it("also when the account has Google next to a password login", () => {
    expect(isAdmin(google("owner@example.com", { app_metadata: { provider: "email", providers: ["email", "google"] } }), emails)).toBe(
      true,
    );
  });

  it("keeps out an email/password login with the owner's address (no email confirmation in this app)", () => {
    expect(isAdmin(password("22222222-2222-4222-8222-222222222222", "owner@example.com"), emails)).toBe(false);
  });

  it("lets in an account listed by ID, also with a password login", () => {
    const id = "33333333-3333-4333-8333-333333333333";
    expect(isAdmin(password(id), [], [id])).toBe(true);
    expect(isAdmin(password(id), [], adminUserIds(id.toUpperCase()))).toBe(true); // pasted in capitals
    expect(isAdmin(password("44444444-4444-4444-8444-444444444444"), [], [id])).toBe(false);
  });

  it("keeps out other emails, guests (even a listed ID), nobody, and everyone when both lists are empty", () => {
    expect(isAdmin(google("someone@example.com"), emails)).toBe(false);
    expect(isAdmin(google("owner@example.com", { is_anonymous: true }), emails)).toBe(false);
    const guest = google("x@example.com", { is_anonymous: true });
    expect(isAdmin(guest, [], [guest.id])).toBe(false);
    expect(isAdmin(null, emails)).toBe(false);
    expect(isAdmin(google("owner@example.com"), [], [])).toBe(false);
  });
});
