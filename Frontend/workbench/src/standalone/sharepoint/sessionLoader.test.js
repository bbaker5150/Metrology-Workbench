import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSharePointAdapter } from "./axiosSharePointAdapter";
import { MAX_WAIT_MS } from "./sessionLoader";
import { SharePointStore } from "./spStore";
import { resetWebUrlCache } from "./spContext";

const API = "/api/uncertainty";
const WEB = "https://t.example/sites/X";
const FOLDER = /RootFolder/, LIST = /\/items\?/, file = id => new RegExp(`session-41-${id}\\.json`);

let calls, faults, count, load, store;

// A real store and adapter over a fake SharePoint. `faults` holds, for each
// kind of request, the answers it gets before it starts working.
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  resetWebUrlCache();
  calls = []; faults = []; count = 3;
  const reply = (status, body = {}, headers = {}) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
  const fetchImpl = vi.fn(async (url, { method }) => {
    const path = decodeURIComponent(url);
    calls.push({ path, method, at: Date.now() });
    const fault = faults.find(([pattern, answers]) => pattern.test(path) && answers.length);
    if (fault) {
      const answer = fault[1].shift();
      if (answer instanceof Error) throw answer;
      if (answer !== "ok") return reply(answer[0], {}, answer[1]);
    }
    if (FOLDER.test(path)) return reply(200, { ServerRelativeUrl: "/sites/X/UncertaintySessions" });
    if (LIST.test(path)) return reply(200, { value: Array.from({ length: count }, (_, i) => ({
      SessionId: i + 1, SessionName: `Session ${i + 1}`, AuthorId: 41, FileLeafRef: `session-41-${i + 1}.json` })) });
    return reply(200, { id: Number(/session-41-(\d+)/.exec(path)[1]) });
  });
  store = new SharePointStore({ webUrl: WEB, fetchImpl, currentUser: { id: 41 } });
  const adapter = createSharePointAdapter({ store, apiRoot: API, fallback: vi.fn() });
  load = async params => {
    const answer = adapter({ method: "get", url: `${API}/sessions/`, params }).then(value => value, error => ({ error }));
    await vi.runAllTimersAsync();
    return answer;
  };
});
afterEach(() => { vi.useRealTimers(); console.warn.mockRestore(); });

const sent = pattern => calls.filter(({ path }) => pattern.test(path));
const ids = result => result.data.map(({ id }) => id);

describe("loading sessions through passing SharePoint faults", () => {
  it.each([["the session folder", FOLDER], ["the session list", LIST], ["one session", file(2)]])("asks once more for %s", async (_name, pattern) => {
    faults = [[pattern, [[500]]]];
    const result = await load();
    expect(ids(result)).toEqual([1, 2, 3]);
    expect(result.missingSessions).toBeUndefined();
    expect(sent(pattern)).toHaveLength(2);
    expect(calls.every(({ method }) => method === "GET")).toBe(true);
  });

  it("asks again after a dropped connection, directly or through Firepit", async () => {
    faults = [[FOLDER, [new TypeError("Failed to fetch")]], [file(1), [Object.assign(new Error("Failed to fetch"), { code: "FIREPIT_REQUEST_ERROR" })]]];
    expect(ids(await load())).toEqual([1, 2, 3]);
  });

  it.each([[403], [404], [401]])("does not repeat a request refused with %i", async status => {
    faults = [[file(2), [[status], "ok"]]];
    const result = await load();
    expect(sent(file(2))).toHaveLength(1);
    expect(result.missingSessions).toEqual([{ id: 2, name: "Session 2" }]);
  });

  it("does not repeat a request that Firepit blocked", async () => {
    faults = [[file(2), [Object.assign(new Error("Blocked"), { code: "FIREPIT_SCOPE_DENIED" })]]];
    expect((await load()).missingSessions).toHaveLength(1);
    expect(sent(file(2))).toHaveLength(1);
  });

  it("sends nothing at all until the wait SharePoint asked for is over", async () => {
    count = 20;
    faults = [[file(4), [[429, { "Retry-After": "12" }]]]];
    const result = await load();
    expect(ids(result)).toHaveLength(20);
    const refusedAt = sent(file(4))[0].at;
    expect(calls.filter(({ at }) => at > refusedAt && at < refusedAt + 12_000)).toEqual([]);
  });

  it("names every session when the folder fails twice, without asking again for each one", async () => {
    faults = [[FOLDER, [[500], [500]]]];
    const result = await load();
    expect(result.data).toEqual([]);
    expect(result.missingSessions.map(({ name }) => name)).toEqual(["Session 1", "Session 2", "Session 3"]);
    expect(sent(FOLDER)).toHaveLength(2);
    expect(sent(/session-41/)).toHaveLength(0);
  });

  it("reports the failure when the list itself fails twice", async () => {
    faults = [[LIST, [[503, { "Retry-After": "3" }], [503, { "Retry-After": "9" }]]]];
    const { error } = await load();
    expect(error.response.status).toBe(503);
    expect(error.retryInSeconds).toBeGreaterThan(0);
  });

  it("opens without the rest when the wait is too long, and a new try respects it", async () => {
    count = 20;
    faults = [[file(4), [[429, { "Retry-After": "120" }]]]];
    const started = Date.now();
    const result = await load();
    expect(Date.now() - started).toBeLessThan(MAX_WAIT_MS);
    expect(result.data.length + result.missingSessions.length).toBe(20);
    expect(result.retryInSeconds).toBeGreaterThan(100);

    const before = calls.length;
    expect((await load({ ids: [4] })).error.message).toMatch(/SharePoint is busy/);
    expect(calls).toHaveLength(before);

    vi.advanceTimersByTime(120_000);
    const again = await load({ ids: result.missingSessions.map(({ id }) => id) });
    expect(again.missingSessions).toBeUndefined();
    expect([...ids(result), ...ids(again)].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it.each([[408], [500], [502], [503], [504]])("limits the wait whatever failure asks for it: %i", async status => {
    count = 20;
    faults = [[file(4), [[status, { "Retry-After": "3600" }]]]];
    let started = Date.now();
    const result = await load();
    expect(Date.now() - started).toBeLessThan(MAX_WAIT_MS);
    expect(result.data.length + result.missingSessions.length).toBe(20);
    expect(result.retryInSeconds).toBeGreaterThan(3500);

    vi.advanceTimersByTime(3_600_000);
    faults = [[LIST, [[status, { "Retry-After": "120" }]]]];
    started = Date.now();
    const { error } = await load();
    expect(Date.now() - started).toBeLessThan(MAX_WAIT_MS);
    expect(error.retryInSeconds).toBeGreaterThan(100);
  });

  it("does not repeat a refusal because it carries a wait", async () => {
    faults = [[file(2), [[403, { "Retry-After": "1" }], "ok"]]];
    expect((await load()).missingSessions).toHaveLength(1);
    expect(sent(file(2))).toHaveLength(1);
  });

  it("does not need the folder when there are no sessions", async () => {
    count = 0;
    faults = [[FOLDER, [[500], [500]]]];
    const result = await load();
    expect(result.data).toEqual([]);
    expect(result.missingSessions).toBeUndefined();
  });

  it("never repeats a failed save", async () => {
    faults = [[/contextinfo/, ["ok"]], [/files\/add/, [[503, { "Retry-After": "1" }], "ok"]]];
    store.fetchImpl.mockImplementationOnce(async () => new Response(JSON.stringify({ ServerRelativeUrl: "/sites/X/UncertaintySessions" })));
    store.fetchImpl.mockImplementationOnce(async () => new Response(JSON.stringify({ FormDigestValue: "D" })));
    const save = store.saveSession({ id: 1, name: "Session 1" }).catch(error => error);
    await vi.runAllTimersAsync();
    expect((await save).status).toBe(503);
    expect(sent(/files\/add/)).toHaveLength(1);
  });
});
