import { act, renderHook, waitFor } from "@testing-library/react";
import axios from "axios";
import { journalSession, readRecovery } from "../utils/sessionRecovery";
import { beforeEach, describe, expect, it, vi } from "vitest";
import useSessionManager, {
  getSessionChangeGroup,
  prepareImportedSession,
} from "./useSessionManager";
import { linkAcShuntDefinition } from '../utils/acShuntLibrary';

vi.mock("axios", () => ({
  default: {
    delete: vi.fn(),
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  axios.delete.mockResolvedValue({});
  axios.post.mockResolvedValue({});
  axios.put.mockResolvedValue({});
  axios.patch.mockResolvedValue({});
  axios.get.mockImplementation((url) =>
    Promise.resolve({
      data: url.endsWith("/sessions/")
        ? [
            {
              id: 1,
              name: "Original",
              testPoints: [],
            },
          ]
        : [],
    }),
  );
});

describe("optional collection loading", () => {
  it.each(["unit-first", "field-first"])("preserves custom units and the selected instrument field across %s writes", async order => {
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    await waitFor(() => expect(result.current.currentSessionData?.id).toBe(1));
    const before = result.current.currentSessionData;
    const unit = "ft/s^2*(lb/lbf)";
    act(() => {
      const add = () => result.current.updateSessionCustomUnits(1, [unit]);
      const choose = () => result.current.updateSession({ ...before, tmdes: [{ id:"tmde", unit }] });
      if (order === "unit-first") { add(); choose(); }
      else { choose(); add(); }
    });
    expect(result.current.currentSessionData.customUnits).toEqual([unit]);
    expect(result.current.currentSessionData.tmdes[0].unit).toBe(unit);
    expect(readRecovery().saves["1"].session.customUnits).toEqual([unit]);
    expect(readRecovery().saves["1"].session.tmdes[0].unit).toBe(unit);
  });

  it("keeps custom-unit additions scoped to their session and preserves other session fields", async () => {
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    await waitFor(() => expect(result.current.currentSessionData?.id).toBe(1));
    act(() => result.current.setSessions([
      {id:1,name:"First",testPoints:[],customUnits:["m/s"]},
      {id:2,name:"Second",testPoints:[],customUnits:["V/A"]},
    ]));
    act(() => result.current.updateSessionCustomUnits(2, ["m^2/s", "invalid-unit", null]));
    expect(result.current.sessions.find(session=>session.id===1).customUnits).toEqual(["m/s"]);
    expect(result.current.sessions.find(session=>session.id===2)).toMatchObject({name:"Second",customUnits:["V/A","m^2/s"]});
  });

  it("shares an identical pending write's rejection and sends a real retry", async () => {
    let rejectSave;
    axios.post.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectSave = reject; }));
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    const report = { id: "duplicate", title: "One request" };
    let first, second;
    act(() => {
      first = result.current.saveBugReport(report, { create: true });
      second = result.current.saveBugReport(report, { create: true });
    });
    const outcomes = Promise.allSettled([first, second]);
    await waitFor(() => expect(rejectSave).toBeTypeOf("function"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await act(async () => { rejectSave(new Error("Approval cancelled")); await outcomes; });
      expect((await outcomes).map(result => result.status)).toEqual(["rejected", "rejected"]);
      expect(axios.post).toHaveBeenCalledTimes(1);
      await act(async () => result.current.saveBugReport(report, { create: true }));
      expect(axios.post).toHaveBeenCalledTimes(2);
    } finally { log.mockRestore(); }
  });

  it("recovers an uncertain failed create from a later authoritative History read", async () => {
    const report = { id: "uncertain", title: "Server committed this" };
    axios.post.mockRejectedValueOnce(new Error("Response lost"));
    axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith("/bug_reports/") ? [report] : [] }));
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await act(async () => { await expect(result.current.saveBugReport(report, { create: true })).rejects.toThrow("Response lost"); });
      await act(async () => result.current.loadBugReports());
      expect(result.current.bugReports).toEqual([report]);
      axios.post.mockRejectedValueOnce(new Error("Denied edit"));
      await act(async () => { await expect(result.current.saveBugReport({ ...report, title: "New title" })).rejects.toThrow("Denied edit"); });
      expect(result.current.bugReports).toEqual([report]);
    } finally { log.mockRestore(); }
  });
  it("submits fresh feedback without a collection read and preserves it across a pending history response", async () => {
    let finish;
    axios.get.mockImplementation(url => url.endsWith("/bug_reports/")
      ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({ data: [] }));
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    const first = { id: "new-report", title: "Feedback" };
    await act(async () => result.current.saveBugReport(first, { create: true }));
    expect(axios.get.mock.calls.some(([url]) => url.endsWith("/bug_reports/"))).toBe(false);
    let read;
    act(() => { read = result.current.loadBugReports(); });
    const second = { id: "newer-report", title: "More feedback" };
    await act(async () => result.current.saveBugReport(second, { create: true }));
    await act(async () => { finish({ data: [{ id: "existing" }] }); await read; });
    expect(result.current.bugReports).toEqual(expect.arrayContaining([first, second, { id: "existing" }]));
  });

  it("rejects cancelled saves, restores the last confirmed record, and sends identical retries", async () => {
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    const report = { id: "denied", title: "Keep my feedback" };
    axios.post.mockRejectedValueOnce(new Error("Flow approval cancelled"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await act(async () => { await expect(result.current.saveBugReport(report, { create: true })).rejects.toThrow("approval cancelled"); });
      expect(result.current.bugReports).toEqual([]);
      expect(result.current.undoLastSessionChange()).toBe(false);
      await act(async () => result.current.saveBugReport(report, { create: true }));
      expect(axios.post).toHaveBeenCalledTimes(2);
      expect(result.current.bugReports).toEqual([report]);
    } finally { log.mockRestore(); }
  });

  it("does not roll back a newer queued edit when an earlier write is denied", async () => {
    let rejectFirst;
    axios.post.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectFirst = reject; }));
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      let first, second;
      act(() => { first = result.current.saveBugReport({ id: "same", title: "First" }, { create: true }).catch(error => error); });
      await waitFor(() => expect(rejectFirst).toBeTypeOf("function"));
      act(() => { second = result.current.saveBugReport({ id: "same", title: "Second" }, { create: true }); });
      await act(async () => { rejectFirst(new Error("Denied")); await Promise.all([first, second]); });
      expect(result.current.bugReports).toEqual([{ id: "same", title: "Second" }]);
    } finally { log.mockRestore(); }
  });

  it("restores denied deletes and handles failed undo writes without an unhandled rejection", async () => {
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    const report = { id: "kept", title: "Keep this report" };
    await act(async () => result.current.saveBugReport(report, { create: true }));
    axios.delete.mockRejectedValue(new Error("Flow approval cancelled"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await act(async () => { await expect(result.current.deleteBugReport(report.id)).rejects.toThrow("approval cancelled"); });
      expect(result.current.bugReports).toEqual([report]);
      act(() => expect(result.current.undoLastSessionChange()).toBe(true));
      await waitFor(() => expect(axios.delete).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(result.current.bugReports).toEqual([report]));
    } finally { log.mockRestore(); }
  });
  it("keeps sessions and instruments eager without reading optional catalogs in a single-file build", async () => {
    vi.stubEnv("VITE_SHAREPOINT_SINGLEFILE", "1");
    try {
      const { result } = renderHook(() => useSessionManager());
      await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
      expect(axios.get.mock.calls.map(([url]) => url)).toEqual([
        expect.stringMatching(/\/sessions\/$/), expect.stringMatching(/\/instruments\/$/),
      ]);
      await act(async () => result.current.loadInstruments());
      expect(axios.get.mock.calls.every(([url]) => !/\/(equations|bug_reports)\/$/.test(url))).toBe(true);
      expect(result.current.customEquationsLoadState.phase).toBe("idle");
      expect(result.current.bugReportsLoadState.phase).toBe("idle");
    } finally { vi.unstubAllEnvs(); }
  });

  it("preserves eager collection loading for desktop and Django", async () => {
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: false }));
    await waitFor(() => expect(result.current.bugReportsLoadState.phase).toBe("ready"));
    expect(axios.get.mock.calls.map(([url]) => url)).toEqual(expect.arrayContaining([
      expect.stringMatching(/\/equations\/$/), expect.stringMatching(/\/bug_reports\/$/),
    ]));
  });

  it("deduplicates initial reads and caches successful collections independently", async () => {
    let finish;
    axios.get.mockImplementation(url => url.endsWith("/equations/")
      ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({ data: [] }));
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    let first, second;
    act(() => { first = result.current.loadCustomEquations(); second = result.current.loadCustomEquations(); });
    expect(first).toBe(second);
    expect(result.current.customEquationsLoadState.phase).toBe("loading");
    await act(async () => { finish({ data: [{ id: "gain", name: "Gain" }] }); await first; });
    await act(async () => result.current.loadCustomEquations());
    expect(axios.get.mock.calls.filter(([url]) => url.endsWith("/equations/"))).toHaveLength(1);
    expect(result.current.customEquations).toEqual([{ id: "gain", name: "Gain" }]);
    expect(result.current.bugReportsLoadState.phase).toBe("idle");
  });

  it.each([
    ["equations", "loadCustomEquations", "saveCustomEquation", "deleteCustomEquation", "customEquations"],
    ["bug_reports", "loadBugReports", "saveBugReport", "deleteBugReport", "bugReports"],
  ])("waits for %s before concurrent edits/deletes and preserves loaded records and undo", async (collection, load, save, remove, records) => {
    let finish;
    axios.get.mockImplementation(url => url.endsWith(`/${collection}/`)
      ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({ data: [] }));
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    let read, write, deletion;
    act(() => {
      read = result.current[load]();
      write = result.current[save]({ id: "edited", name: "Changed", title: "Changed" });
      deletion = result.current[remove]("removed");
    });
    expect(axios.post).not.toHaveBeenCalled();
    expect(axios.delete).not.toHaveBeenCalled();
    const original = { id: "edited", name: "Original", title: "Original" };
    await act(async () => {
      finish({ data: [original, { id: "removed" }, { id: "untouched" }] });
      await Promise.all([read, write, deletion]);
    });
    expect(result.current[records]).toEqual(expect.arrayContaining([
      { id: "edited", name: "Changed", title: "Changed" }, { id: "untouched" },
    ]));
    expect(result.current[records].some(record => record.id === "removed")).toBe(false);
    act(() => { result.current.undoLastSessionChange(); result.current.undoLastSessionChange(); });
    expect(result.current[records]).toEqual(expect.arrayContaining([original, { id: "removed" }, { id: "untouched" }]));
  });

  it.each(["network", "malformed"])("exposes an initial %s failure, blocks a write, and retries successfully", async kind => {
    let fail = true;
    axios.get.mockImplementation(url => {
      if (!url.endsWith("/equations/")) return Promise.resolve({ data: [] });
      if (!fail) return Promise.resolve({ data: [{ id: "retained" }] });
      return kind === "network" ? Promise.reject(new Error("Read denied")) : Promise.resolve({ data: {} });
    });
    const { result } = renderHook(() => useSessionManager({ deferOptionalCollections: true }));
    await act(async () => {
      await expect(result.current.saveCustomEquation({ id: "new" })).rejects.toThrow();
    });
    expect(result.current.customEquationsLoadState.phase).toBe("error");
    expect(axios.post).not.toHaveBeenCalled();
    fail = false;
    await act(async () => result.current.loadCustomEquations());
    expect(result.current.customEquationsLoadState.phase).toBe("ready");
    expect(result.current.customEquations).toEqual([{ id: "retained" }]);
  });
});

describe("instrument library refresh", () => {
  it('reports an initial permissions failure and clears it after a successful retry', async () => {
    const denied = Object.assign(new Error('Request denied'), {
      response: { status: 403, data: { detail: 'Cannot read Published Instruments.' }, headers: { sprequestguid: 'request_403' } },
      config: { method: 'get', url: '/api/uncertainty/instruments/' },
    });
    axios.get.mockImplementation(url => url.endsWith('/instruments/') ? Promise.reject(denied) : Promise.resolve({ data: [] }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { result } = renderHook(() => useSessionManager());
      await waitFor(() => expect(result.current.instrumentLibraryError).toBe('Cannot read Published Instruments.\nGET /api/uncertainty/instruments/\nHTTP 403\nRequest ID request_403'));
      expect(result.current.instruments).toEqual([]);
      const published = { id: 'visible', scope: 'validated' };
      axios.get.mockResolvedValueOnce({ data: [published] });
      await act(async () => result.current.refreshInstrumentLibrary());
      expect(result.current.instruments).toEqual([published]);
      expect(result.current.instrumentLibraryError).toBe('');
    } finally { log.mockRestore(); }
  });

  it.each(['network', 'malformed'])('keeps known library data and exposes a %s refresh failure', async failure => {
    const original = { id: 'known', scope: 'validated' };
    axios.get.mockImplementation(async url => ({ data: url.endsWith('/instruments/') ? [original] : [] }));
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.instruments).toEqual([original]));
    if (failure === 'network') axios.get.mockRejectedValueOnce(new Error('Connection lost'));
    else axios.get.mockResolvedValueOnce({ data: { value: [] } });
    await act(async () => result.current.refreshInstrumentLibrary());
    expect(result.current.instruments).toEqual([original]);
    expect(result.current.instrumentLibraryError).toBe(failure === 'network' ? 'Connection lost' : 'The library returned an incomplete instrument listing.');
  });

  it.each([
    ["empty", []],
    ["local only", [{ id: "private", scope: "local", model: "My meter" }]],
    ["populated", [{ id: "earlier", scope: "validated", model: "Earlier approval" }]],
  ])("discovers another user's publication in an already-open %s library", async (_name, initial) => {
    let library = initial;
    axios.get.mockImplementation(async url => ({ data: url.endsWith('/instruments/') ? library : [] }));
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    const published = { id: 'owner-publication', scope: 'validated', owner: '', model: 'Approved by owner' };
    library = [...initial, published];
    await act(async () => result.current.refreshInstrumentLibrary());
    expect(result.current.instruments).toEqual(library);
  });

  it.each(['validated', 'shared'])('loads updated %s specifications while retaining independent session specifications', async scope => {
    const original = { id: 'public', scope, model: 'Original', functions: [] };
    const session = { id: 1, tmdes: [{ id: 'row', instrument: { ...original, model: 'Session specifications' } }], testPoints: [] };
    let library = [original];
    axios.get.mockImplementation(async url => ({ data: url.endsWith('/instruments/') ? library : url.endsWith('/sessions/') ? [session] : [] }));
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    library = [{ ...original, model: 'Updated approval', functions: [{ name: 'Voltage', ranges: [{ min: 0, max: 100, unit: 'V' }] }] }];
    await act(async () => result.current.refreshInstrumentLibrary());
    expect(result.current.instruments).toEqual(library);
    expect(result.current.sessions[0].tmdes[0].instrument.model).toBe('Session specifications');
  });

  it('preserves edits and removals completed while the listing was in flight', async () => {
    const edited = { id: 'edited', scope: 'validated', model: 'Old definition' };
    const removed = { id: 'removed', scope: 'validated', model: 'Removed definition' };
    const published = { id: 'new', scope: 'validated', model: 'New approval' };
    axios.get.mockImplementation(async url => ({ data: url.endsWith('/instruments/') ? [edited, removed] : [] }));
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    let finishRead;
    axios.get.mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve; }));
    let refresh;
    act(() => { refresh = result.current.refreshInstrumentLibrary(); });
    await act(async () => {
      await result.current.saveInstrument({ ...edited, scope: 'local', model: 'Concurrent edit' });
      await result.current.deleteInstrument(removed.id, { scope: 'shared' });
    });
    await act(async () => { finishRead({ data: [edited, removed, published] }); await refresh; });
    expect(result.current.instruments).toEqual([
      expect.objectContaining({ id: edited.id, scope: 'local', model: 'Concurrent edit' }), published,
    ]);
  });

  it('preserves a save already in flight when refresh starts', async () => {
    const original = { id: 'public', scope: 'validated', model: 'Original' };
    axios.get.mockImplementation(async url => ({ data: url.endsWith('/instruments/') ? [original] : [] }));
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    let finishSave;
    axios.post.mockImplementationOnce(() => new Promise(resolve => { finishSave = resolve; }));
    const local = { ...original, scope: 'local', model: 'Local save' };
    let saving;
    act(() => { saving = result.current.saveInstrument(local, { requireSaved: true }); });
    await waitFor(() => expect(finishSave).toBeTypeOf('function'));
    axios.get.mockResolvedValueOnce({ data: [{ ...original, model: 'Remote update' }] });
    await act(async () => result.current.refreshInstrumentLibrary());
    expect(result.current.instruments).toEqual([original]);
    await act(async () => { finishSave({ data: local }); await saving; });
    expect(result.current.instruments).toEqual([local]);
  });

  it('preserves recovered local edits while discovering a publication', async () => {
    const recovered = { id: 'recovered', scope: 'local', model: 'Unsaved recovery' };
    journalSession('libraryEdits', recovered.id, { instrument: recovered });
    axios.post.mockImplementation(() => new Promise(() => {}));
    axios.get.mockImplementation(async () => ({ data: [] }));
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    const published = { id: 'new', scope: 'validated', model: 'New approval' };
    axios.get.mockResolvedValueOnce({ data: [{ ...recovered, scope: 'validated', model: 'Old shared copy' }, published] });
    await act(async () => result.current.refreshInstrumentLibrary());
    expect(result.current.instruments).toEqual([recovered, published]);
    expect(readRecovery().libraryEdits[recovered.id].instrument).toEqual(recovered);
  });

  it.each(['refresh', 'initial load'])('ignores an older %s response after a newer refresh completes', async olderRead => {
    const original = { id: 'public', scope: 'validated', model: 'Original' };
    let finishOlder;
    axios.get.mockImplementation(url => url.endsWith('/instruments/') && olderRead === 'initial load'
      ? new Promise(resolve => { finishOlder = resolve; })
      : Promise.resolve({ data: url.endsWith('/instruments/') ? [original] : [] }));
    const { result } = renderHook(() => useSessionManager());
    let olderRefresh;
    if (olderRead === 'refresh') {
      await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
      axios.get.mockImplementationOnce(() => new Promise(resolve => { finishOlder = resolve; }));
      act(() => { olderRefresh = result.current.refreshInstrumentLibrary(); });
    }
    await waitFor(() => expect(finishOlder).toBeTypeOf('function'));
    const latest = [{ ...original, model: 'Newest approval' }, { id: 'new', scope: 'validated' },
      { id: 'own-local', scope: 'local' }, { id: 'own-pending', scope: 'pending', reviewVersion: '1' }];
    axios.get.mockResolvedValueOnce({ data: latest });
    await act(async () => result.current.refreshInstrumentLibrary());
    await act(async () => { finishOlder({ data: [original] }); await olderRefresh; });
    expect(result.current.instruments).toEqual(latest);
  });
});

describe("prepareImportedSession", () => {
  it('saves an AC-shunt budget with explicitly reused shared links while keeping the existing budget and library intact', async () => {
    const shared={id:'shared-meter',scope:'validated',model:'REF',description:'Y5020',functions:[]};
    const sharedTi={id:'shared-ti',scope:'validated',type:'uut',manufacturer:'Fluke',model:'Y5020 · TI-10',functions:[]};
    axios.get.mockImplementation(url=>Promise.resolve({data:url.endsWith('/instruments/') ? [shared,sharedTi] : url.endsWith('/sessions/') ? [{id:1,name:'Original',testPoints:[]}] : []}));
    const {result}=renderHook(()=>useSessionManager());
    await waitFor(()=>expect(result.current.instruments).toHaveLength(2));
    const item=linkAcShuntDefinition({id:'reference-instance'},shared);
    const ti=linkAcShuntDefinition({id:'ti-instance'},sharedTi);
    await act(async()=>{await result.current.importSession({name:'New AC/DC budget',uuts:[ti],tmdes:[item],testPoints:[]},new Map(),{requireSaved:true,reuseSharedInstruments:true});});
    expect(result.current.sessions.find(session=>session.id===1)).toMatchObject({name:'Original',testPoints:[]});
    expect(result.current.currentSessionData.tmdes[0]).toMatchObject({libraryInstrumentId:'shared-meter',instrument:{sourceId:'shared-meter',scope:'validated'}});
    const saved=axios.put.mock.calls.find(([,data])=>data.name==='New AC/DC budget')[1];
    expect(saved.tmdes[0].libraryInstrumentId).toBe('shared-meter');
    expect(saved.uuts[0]).toMatchObject({libraryInstrumentId:'shared-ti',instrument:{sourceId:'shared-ti',manufacturer:'Fluke',model:'Y5020 · TI-10'}});
    expect(result.current.instruments).toEqual([shared,sharedTi]);
    expect(axios.post).not.toHaveBeenCalled();
  });
  it('does not claim a local-library save succeeded when the API rejects it', async () => {
    const {result}=renderHook(()=>useSessionManager());
    await waitFor(()=>expect(result.current.currentSessionData?.name).toBe('Original'));
    axios.post.mockRejectedValue(new Error('Offline'));
    const log=vi.spyOn(console,'error').mockImplementation(()=>{});
    try {
      await act(async()=>{await expect(result.current.saveInstrument({id:'draft',scope:'local'},{requireSaved:true})).rejects.toThrow('Offline');});
      expect(result.current.instruments).not.toEqual(expect.arrayContaining([expect.objectContaining({id:'draft'})]));
    } finally { log.mockRestore(); }
  });
  it("keeps the current workspace when a required import save fails", async () => {
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.currentSessionData?.name).toBe("Original"));
    axios.put.mockRejectedValue(new Error("Database offline"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await act(async () => {
        await expect(result.current.importSession({name:"AC/DC import",testPoints:[]},new Map(),{requireSaved:true}))
          .rejects.toThrow("could not be saved");
      });
      expect(result.current.currentSessionData.name).toBe("Original");
      expect(result.current.sessions).toHaveLength(1);
    } finally { log.mockRestore(); }
  });
  it("imports without fetching or writing the instrument library", async () => {
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.currentSessionData?.name).toBe("Original"));
    axios.get.mockClear(); axios.post.mockClear();
    await act(async () => { await result.current.importSession({ name: "Imported", uuts: [{ id: "uut", instrument: { id: "shared", scope: "validated", functions: [] } }], testPoints: [] }); });
    expect(axios.get).not.toHaveBeenCalled();
    expect(axios.post.mock.calls.filter(([url]) => url.includes("/instruments/"))).toEqual([]);
    expect(result.current.currentSessionData.uuts[0].instrument.scope).toBe("session");
  });
  it("always creates a separate session without changing nested IDs", () => {
    const loadedSession = {
      id: 100,
      name: "Torque Session",
      measurementAreas: [{ id: "area-1", name: "Torque" }],
      uuts: [{ id: "uut-1", measurementAreaId: "area-1" }],
      testPoints: [
        {
          id: "point-1",
          measurementAreaId: "area-1",
          associatedUutIds: ["uut-1"],
        },
      ],
    };
    const existing = [
      { id: 100, name: "Torque Session" },
      { id: 500, name: "Torque Session (Imported)" },
    ];

    const imported = prepareImportedSession(loadedSession, existing, 500);

    expect(imported.id).toBe(501);
    expect(imported.name).toBe("Torque Session (Imported 2)");
    expect(imported.measurementAreas[0].id).toBe("area-1");
    expect(imported.uuts[0].id).toBe("uut-1");
    expect(imported.testPoints[0].id).toBe("point-1");
    expect(loadedSession).toMatchObject({
      id: 100,
      name: "Torque Session",
    });
  });
});

describe("session undo history", () => {
  it('restores the previous contents of an edited session-only library draft', async () => {
    const {result} = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    const draft = {id:'draft-row', instrument:{id:'draft', scope:'session', model:'Original'}};
    const other = {id:'other-row', instrument:{id:'other', scope:'session', model:'Other'}};
    const edited = {...draft, instrument:{...draft.instrument, model:'Edited'}};
    act(() => result.current.changeLibraryDrafts([draft, other], true));
    act(() => result.current.changeLibraryDrafts([edited], true));
    expect(result.current.libraryDraftRows).toEqual([other, edited]);
    act(() => expect(result.current.undoLastSessionChange()).toBe(true));
    expect(result.current.libraryDraftRows).toEqual([other, draft]);
    act(() => expect(result.current.redoLastSessionChange()).toBe(true));
    expect(result.current.libraryDraftRows).toEqual([other, edited]);
    act(() => result.current.changeLibraryDrafts([edited], false));
    expect(result.current.libraryDraftRows).toEqual([other]);
    act(() => expect(result.current.undoLastSessionChange()).toBe(true));
    expect(result.current.libraryDraftRows).toEqual([other, edited]);
    expect(axios.post).not.toHaveBeenCalled();
  });
  it("coalesces typing before cloning while retaining the original undo snapshot", async () => {
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.currentSessionData?.name).toBe("Original"));
    const clone = vi.spyOn(globalThis, "structuredClone");
    const now = vi.spyOn(Date, "now").mockReturnValue(1000);
    try {
      for (const name of ["E", "Ed", "Edited"]) {
        act(() => result.current.updateSession({ ...result.current.currentSessionData, name }));
      }
      expect(clone).toHaveBeenCalledTimes(1);
      act(() => expect(result.current.undoLastSessionChange()).toBe(true));
      expect(result.current.currentSessionData.name).toBe("Original");
      act(() => expect(result.current.undoLastSessionChange()).toBe(false));
    } finally { clone.mockRestore(); now.mockRestore(); }
  });

  it("restores the active session's previous snapshot", async () => {
    const { result } = renderHook(() => useSessionManager());

    await waitFor(() => {
      expect(result.current.currentSessionData?.name).toBe("Original");
    });

    act(() => {
      result.current.updateSession({
        ...result.current.currentSessionData,
        name: "Edited",
      });
    });
    expect(result.current.currentSessionData.name).toBe("Edited");

    let didUndo = false;
    act(() => {
      didUndo = result.current.undoLastSessionChange();
    });

    expect(didUndo).toBe(true);
    expect(result.current.currentSessionData.name).toBe("Original");
  });

  it("follows workspace chronology across edits and newly added sessions", async () => {
    const { result } = renderHook(() => useSessionManager());

    await waitFor(() => {
      expect(result.current.currentSessionData?.name).toBe("Original");
    });

    act(() => {
      result.current.updateSession({
        ...result.current.currentSessionData,
        name: "Edited before add",
      });
    });
    act(() => {
      result.current.addSession();
    });
    expect(result.current.sessions).toHaveLength(2);

    act(() => {
      expect(result.current.undoLastSessionChange()).toBe(true);
    });
    expect(result.current.sessions).toHaveLength(1);
    expect(result.current.currentSessionData.name).toBe("Edited before add");

    act(() => {
      expect(result.current.undoLastSessionChange()).toBe(true);
    });
    expect(result.current.currentSessionData.name).toBe("Original");
  });

  it("restores a deleted session and its previous selection", async () => {
    const { result } = renderHook(() => useSessionManager());

    await waitFor(() => {
      expect(result.current.currentSessionData?.id).toBe(1);
    });

    act(() => {
      result.current.deleteSession(1);
    });
    expect(result.current.sessions).toHaveLength(0);

    act(() => {
      expect(result.current.undoLastSessionChange()).toBe(true);
    });
    expect(result.current.sessions).toHaveLength(1);
    expect(result.current.currentSessionData).toMatchObject({
      id: 1,
      name: "Original",
    });
  });

  it("restores the stored note image after the pending session deletion finishes", async () => {
    const session = { id: 1, testPoints: [], noteImages: [{ id: 9, fileName: "chart.png" }] };
    axios.get.mockImplementation(async (url) => ({
      data: url.endsWith("/sessions/") ? [session] : url.endsWith("/images/") ? [{ id: 9, data: "chart-data" }] : [],
    }));
    let finishDelete;
    axios.delete.mockImplementationOnce(() => new Promise((resolve) => { finishDelete = resolve; }));
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.currentSessionData?.id).toBe(1));
    await act(async () => { await result.current.deleteSession(1); });
    act(() => { expect(result.current.undoLastSessionChange()).toBe(true); });
    expect(axios.post).not.toHaveBeenCalled();
    await act(async () => { finishDelete({}); });
    await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/sessions\/1\/images\/$/), {
      imageId: 9, fileName: "chart.png", dataBase64: "chart-data",
    }));
  });

  it("reuploads legacy note images when an import is undone and redone", async () => {
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.currentSessionData?.id).toBe(1));
    let id;
    await act(async () => {
      const imported = await result.current.importSession(
        { testPoints: [], noteImages: [{ id: 9, fileName: "chart.png" }] },
        new Map([["9", "imported-chart"]]),
      );
      id = imported.id;
    });
    axios.post.mockClear();
    act(() => {
      expect(result.current.undoLastSessionChange()).toBe(true);
      expect(result.current.redoLastSessionChange()).toBe(true);
    });
    await waitFor(() => expect(axios.post).toHaveBeenCalledWith(expect.stringContaining(`/sessions/${id}/images/`), {
      imageId: 9, fileName: "chart.png", dataBase64: "imported-chart",
    }));
    expect(result.current.currentSessionData?.id).toBe(id);
  });

  it("keeps rapid discrete workspace actions as separate undo steps", async () => {
    const { result } = renderHook(() => useSessionManager());

    await waitFor(() => {
      expect(result.current.sessions).toHaveLength(1);
    });
    act(() => {
      result.current.addSession();
      result.current.addSession();
    });
    expect(result.current.sessions).toHaveLength(3);

    act(() => {
      expect(result.current.undoLastSessionChange()).toBe(true);
    });
    expect(result.current.sessions).toHaveLength(2);
    act(() => {
      expect(result.current.undoLastSessionChange()).toBe(true);
    });
    expect(result.current.sessions).toHaveLength(1);
  });
});

describe("session change detection", () => {
  it("does not serialize unchanged point snapshots when one of many points changes", () => {
    const points = Array.from({ length: 2000 }, (_, id) => ({ id, section: "4.1", snapshot: "x".repeat(1000) }));
    const updated = points.slice();
    updated[1000] = { ...points[1000], section: "4.2" };
    const stringify = vi.spyOn(JSON, "stringify");
    try {
      expect(getSessionChangeGroup({ testPoints: points }, { testPoints: updated })).toBe("session:testPoints");
      expect(stringify).toHaveBeenCalledTimes(2);
      expect(stringify.mock.calls.every(([value]) => value.length === 1 && value[0].id === 1000)).toBe(true);
    } finally { stringify.mockRestore(); }
  });

  it("keeps serialized equality for replacement rows, null array entries and missing fields", () => {
    expect(getSessionChangeGroup({ testPoints: [{ id: 1, empty: undefined }, null, NaN] }, { testPoints: [{ id: 1 }, undefined, null] })).toBeNull();
    expect(getSessionChangeGroup({ testPoints: [{ id: 1 }] }, { testPoints: [{ id: 1 }, { id: 2 }] })).toBe("session:testPoints");
    expect(getSessionChangeGroup({ testPoints: [{ id: 1, units: "V" }] }, { testPoints: [{ id: 1, units: "A" }] })).toBe("session:testPoints");
  });
});

describe("saveTestPoint derived equation state", () => {
  it("preserves variableNominals when updating an existing point without that field", async () => {
    axios.get.mockImplementation((url) =>
      Promise.resolve({
        data: url.endsWith("/sessions/")
          ? [
              {
                id: 1,
                name: "Original",
                testPoints: [
                  {
                    id: "point-1",
                    section: "4.1",
                    measurementType: "derived",
                    equationString: "t = a + b",
                    equationName: "Temperature Ratio",
                    variableMappings: { a: "A", b: "B" },
                    variableNominals: {
                      a: { value: "10", unit: "degF" },
                      b: { value: "20", unit: "degF" },
                    },
                    testPointInfo: {
                      parameter: { name: "Temperature", value: "30", unit: "degF" },
                    },
                    tmdeTolerances: [],
                  },
                ],
              },
            ]
          : [],
      }),
    );

    const { result } = renderHook(() => useSessionManager());

    await waitFor(() => {
      expect(result.current.currentSessionData?.testPoints).toHaveLength(1);
    });

    act(() => {
      result.current.saveTestPoint({
        id: "point-1",
        section: "4.1 updated",
        measurementType: "derived",
        equationString: "t = a + b",
        variableMappings: { a: "A", b: "B" },
        testPointInfo: {
          parameter: { name: "Temperature", value: "30", unit: "degF" },
        },
      });
    });

    expect(
      result.current.currentSessionData.testPoints[0].variableNominals,
    ).toEqual({
      a: { value: "10", unit: "degF" },
      b: { value: "20", unit: "degF" },
    });
    expect(result.current.currentSessionData.testPoints[0].equationName).toBe(
      "Temperature Ratio",
    );
  });
});

describe("instrument sync reconciliation", () => {
  it.each([undefined, 'review-0'])('refreshes a matching pending session’s review token (%s) without replacing specifications', async previousVersion => {
    const pending = {id:'submission', sourceId:'shared-origin', scope:'pending', model:'Meter', functions:[], reviewVersion:'review-1'};
    let library = [pending];
    const embedded = {...pending, reviewVersion:previousVersion};
    const session = {id:1, uuts:[{id:'uut', instrument:embedded}], tmdes:[
      {id:'tmde', libraryInstrumentId:pending.id, instrument:{...embedded, id:'instance'}},
      {id:'edited', instrument:{...embedded, model:'Edited session specs'}},
      {id:'other', instrument:{...embedded, id:'other-submission', sourceId:pending.id}},
    ], testPoints:[]};
    axios.get.mockImplementation(async url => ({data:url.endsWith('/sessions/') ? [session] : url.endsWith('/instruments/') ? library : []}));
    const {result} = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded && result.current.instruments.length).toBe(1));
    const expectToken = token => {
      expect(result.current.sessions[0].uuts[0].instrument).toEqual({...embedded, reviewVersion:token});
      expect(result.current.sessions[0].tmdes[0].instrument).toEqual({...embedded, id:'instance', reviewVersion:token});
      expect(result.current.sessions[0].tmdes[1].instrument).toEqual({...embedded, model:'Edited session specs'});
      expect(result.current.sessions[0].tmdes[2].instrument).toEqual({...embedded, id:'other-submission', sourceId:pending.id});
    };
    expectToken('review-1');
    library = [{...pending, reviewVersion:'review-2'}];
    await act(async () => result.current.refreshInstrumentLibrary());
    expectToken('review-2');
    expect(readRecovery().saves['1'].session.uuts[0].instrument.reviewVersion).toBe('review-2');
    library = [{...pending, model:'Changed submission specs', reviewVersion:'review-3'}];
    await act(async () => result.current.refreshInstrumentLibrary());
    expect(result.current.instruments[0].reviewVersion).toBe('review-3');
    expectToken('review-2');
  });
  it.each(['acknowledgement', 'reload'])('withdraws matching pending copies to Local after %s without replacing their specifications', async operation => {
    const shared = {id:'public-meter', scope:'validated', model:'Published', functions:[]};
    const pending = {id:'submission', scope:'pending', sourceId:shared.id, model:'Submitted', reviewVersion:'review-1', functions:[]};
    const local = {...pending, scope:'local', owner:'bench', localOverride:true};
    delete local.reviewVersion;
    const sibling = {...pending, id:'other-submission'};
    const functions = [{name:'Torque', ranges:[{min:0, max:60, unit:'lbf·ft'}]}];
    const storedSessions = [
      {id:1, uuts:[{id:'uut', instrument:{...pending, model:'UUT specs', functions}}],
        tmdes:[{id:'tmde', quantity:3, libraryInstrumentId:pending.id, instrument:{...pending, id:'tmde-instance', model:'TMDE specs', functions}},
          {id:'public', instrument:shared}, {id:'other', instrument:sibling}], testPoints:[]},
      {id:2, tmdes:[{id:'second', instrument:{...pending, model:'Second session specs'}}], testPoints:[]},
    ];
    let library = [shared, operation === 'reload' ? local : pending, sibling];
    axios.get.mockImplementation(async url => ({data:url.endsWith('/sessions/') ? storedSessions : url.endsWith('/instruments/') ? library : []}));
    const {result, unmount} = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded && result.current.instruments.length).toBe(3));
    if (operation === 'acknowledgement') {
      library = [shared, local, sibling];
      act(() => result.current.reconcileSyncedInstrument(local, pending.id));
    }
    const first = result.current.sessions[0];
    expect(first.uuts[0].instrument).toMatchObject({id:pending.id, scope:'local', sourceId:shared.id, model:'UUT specs', functions});
    expect(first.tmdes[0]).toMatchObject({id:'tmde', quantity:3, libraryInstrumentId:pending.id,
      instrument:{id:pending.id, scope:'local', sourceId:shared.id, model:'TMDE specs', functions}});
    expect(first.tmdes[0].instrument.reviewVersion).toBeUndefined();
    expect(first.tmdes[1].instrument).toEqual(shared);
    expect(first.tmdes[2].instrument).toEqual(sibling);
    expect(result.current.sessions[1].tmdes[0].instrument).toMatchObject({scope:'local', model:'Second session specs'});
    if (operation === 'acknowledgement') {
      expect(readRecovery().saves['1'].session.tmdes[0].instrument.scope).toBe('local');
      expect(readRecovery().saves['2'].session.tmdes[0].instrument.scope).toBe('local');
    } else await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringContaining('/sessions/1/'),
      expect.objectContaining({uuts:[expect.objectContaining({instrument:expect.objectContaining({scope:'local', model:'UUT specs'})})]})));
    unmount();
    const reopened = renderHook(() => useSessionManager());
    await waitFor(() => expect(reopened.result.current.sessionsLoaded).toBe(true));
    expect(reopened.result.current.sessions[0].tmdes[0].instrument).toMatchObject({scope:'local', model:'TMDE specs', functions});
    await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringContaining('/sessions/2/'),
      expect.objectContaining({tmdes:[expect.objectContaining({instrument:expect.objectContaining({scope:'local', model:'Second session specs'})})]})));
  });
  it.each(['same-id', 'new-id', 'refresh'])('rejects a stale withdrawal after approval (%s)', async operation => {
    const pending = {id:'submission', sourceId:operation === 'same-id' ? '' : 'public-meter', scope:'pending', model:'Meter', functions:[]};
    const local = {...pending, scope:'local', localOverride:true};
    const approved = {...pending, id:operation === 'same-id' ? pending.id : 'public-meter', scope:'validated', localOverride:false};
    let library = [pending];
    const session = {id:1, tmdes:[{id:'row', instrument:pending}], testPoints:[]};
    axios.get.mockImplementation(async url => ({data:url.endsWith('/sessions/') ? [session] : url.endsWith('/instruments/') ? library : []}));
    const {result} = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded && result.current.instruments.length).toBe(1));
    if (operation === 'refresh') {
      library = [approved];
      await act(async () => result.current.refreshInstrumentLibrary());
    } else act(() => result.current.reconcileSyncedInstrument(approved, pending.id));
    expect(result.current.sessions[0].tmdes[0].instrument.scope).toBe('validated');
    act(() => expect(() => result.current.reconcileSyncedInstrument(local, pending.id)).toThrow('already been validated'));
    expect(result.current.instruments).toEqual([approved]);
    expect(result.current.sessions[0].tmdes[0].instrument.scope).toBe('validated');
  });
  it("replaces a linked local instrument with the synced shared instrument", async () => {
    const shared = {
      id: "shared-1",
      manufacturer: "Acme",
      model: "DMM",
      description: "Shared DMM",
      scope: "validated",
      functions: [],
    };
    const local = {
      ...shared,
      id: "local-1",
      description: "Local edited DMM",
      scope: "local",
      owner: "bench-1",
      sourceId: shared.id,
      validatedSnapshot: {
        manufacturer: "Acme",
        model: "DMM",
        description: "Shared DMM",
        functions: [],
      },
    };
    const synced = {
      ...local,
      id: shared.id,
      scope: "validated",
      sourceId: shared.id,
    };

    axios.get.mockImplementation((url) =>
      Promise.resolve({
        data: url.includes("/instruments/")
          ? [shared, local]
          : url.endsWith("/sessions/")
            ? [{ id: 1, name: "Original", testPoints: [] }]
            : [],
      }),
    );

    const { result } = renderHook(() => useSessionManager());

    await waitFor(() => {
      expect(result.current.instruments).toHaveLength(2);
    });

    act(() => {
      result.current.reconcileSyncedInstrument(synced);
    });

    expect(result.current.instruments).toEqual([synced]);
  });
});

it("updates a submitted session instrument when its SME-approved definition is loaded", async () => {
  const pending = {id:"private", sourceId:"shared", scope:"pending", model:"DMM", functions:[], localOverride:true};
  const legacyUut = {id:"uut", instrument:{id:"existing", scope:"shared", model:"Reference"}};
  const session = {id:1, name:"Approval", uuts:[legacyUut], tmdes:[{id:"row", quantity:2, instrument:pending}], testPoints:[]};
  let library = [pending];
  axios.get.mockImplementation(async url => ({data:url.endsWith("/instruments/") ? library : url.endsWith("/sessions/") ? [session] : []}));
  const { result } = renderHook(() => useSessionManager());
  await waitFor(() => expect(result.current.sessionsLoaded && result.current.instruments.length).toBe(1));
  expect(result.current.sessions[0].uuts[0].instrument).toMatchObject({id:"existing", scope:"validated", model:"Reference"});
  const approved = {...pending, id:"shared", scope:"validated", localOverride:false};
  library = [approved];
  await act(async () => result.current.refreshInstrumentLibrary());
  expect(result.current.instruments).toEqual([approved]);
  expect(result.current.sessions[0].tmdes[0]).toMatchObject({id:"row", quantity:2,
    libraryInstrumentId:"shared", instrument:{id:"shared",scope:"validated",model:"DMM"}});
});

describe("local instrument persistence", () => {
  it('demotes all copies of a removed local instrument, preserves specifications, and persists undo and redo', async () => {
    const local = {id:'private-meter', legacyLocalId:'old-private-meter', scope:'local', owner:'bench',
      sourceId:'shared-origin', validatedSnapshot:{model:'Original'}, model:'Library meter', functions:[]};
    const functions = [{name:'Torque', ranges:[{min:0, max:60, unit:'lbf·ft', tolerance:{iv:0.1}}]}];
    const sibling = {id:'other-private', scope:'local', sourceId:'private-meter', model:'Separate private copy'};
    let library = [local, sibling];
    let storedSessions = [
      {id:1, name:'Bench', uuts:[{id:'uut-row', libraryInstrumentId:local.id, instrument:{...local, id:'uut-instance', functions}}],
        tmdes:[{id:'tmde-row', quantity:3, instrument:{...local, functions}}, {id:'other-row', instrument:sibling}], testPoints:[]},
      {id:2, name:'Second bench', tmdes:[{id:'legacy-row', instrument:{...local, id:local.legacyLocalId, functions}},
        {id:'pending-row', instrument:{...local, id:'other-pending', scope:'pending'}}], testPoints:[]},
    ];
    axios.get.mockImplementation(async url => ({data:url.endsWith('/sessions/') ? storedSessions : url.endsWith('/instruments/') ? library : []}));
    axios.put.mockImplementation(async (_url, session) => {
      storedSessions = storedSessions.map(item => item.id === session.id ? JSON.parse(JSON.stringify(session)) : item);
      return {};
    });
    const {result, unmount} = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded && result.current.instruments.length).toBe(2));
    let finishDelete;
    axios.delete.mockImplementationOnce(() => new Promise(resolve => {
      finishDelete = () => { library = [sibling]; resolve({}); };
    }));
    let deleting;
    act(() => { deleting = result.current.deleteInstrument(local.id); });
    await waitFor(() => expect(finishDelete).toBeTypeOf('function'));
    act(() => result.current.updateSession({...result.current.currentSessionData, name:'Edited while deleting',
      tmdes:result.current.currentSessionData.tmdes.map(row => row.id === 'tmde-row'
        ? {...row, instrument:{...row.instrument, model:'Latest session specs'}} : row)}));
    await act(async () => { finishDelete(); await deleting; });
    const copies = () => [result.current.sessions[0].uuts[0], result.current.sessions[0].tmdes[0], result.current.sessions[1].tmdes[0]];
    const expectDetached = () => {
      expect(result.current.instruments).toEqual([sibling]);
      for (const row of copies()) expect(row).toMatchObject({libraryInstrumentId:null, instrument:{scope:'session', owner:'', sourceId:'', validatedSnapshot:null, functions}});
      expect(result.current.sessions[0].tmdes[0]).toMatchObject({id:'tmde-row', quantity:3, instrument:{model:'Latest session specs'}});
      expect(result.current.sessions[0].tmdes[1].instrument).toEqual(sibling);
      expect(result.current.sessions[1].tmdes[1].instrument.scope).toBe('pending');
      expect(result.current.sessions[0].name).toBe('Edited while deleting');
    };
    expectDetached();
    expect(readRecovery().saves['1'].session.tmdes[0].instrument.scope).toBe('session');
    expect(readRecovery().saves['2'].session.tmdes[0].instrument.scope).toBe('session');
    act(() => expect(result.current.undoLastSessionChange()).toBe(true));
    expect(result.current.instruments).toContainEqual(local);
    for (const row of copies()) expect(row.instrument).toMatchObject({scope:'local', owner:'bench', sourceId:'shared-origin', functions});
    expect(result.current.sessions[0].uuts[0].libraryInstrumentId).toBe(local.id);
    expect(result.current.sessions[0].tmdes[0].instrument.model).toBe('Latest session specs');
    act(() => expect(result.current.redoLastSessionChange()).toBe(true));
    expectDetached();
    await waitFor(() => {
      expect(storedSessions[0].tmdes[0].instrument.scope).toBe('session');
      expect(storedSessions[1].tmdes[0].instrument.scope).toBe('session');
    });
    unmount();
    const reopened = renderHook(() => useSessionManager());
    await waitFor(() => expect(reopened.result.current.sessionsLoaded && reopened.result.current.instruments.length).toBe(1));
    expect(reopened.result.current.sessions[0].uuts[0].instrument.scope).toBe('session');
    expect(reopened.result.current.sessions[0].tmdes[0].instrument).toMatchObject({scope:'session', model:'Latest session specs', functions});
    expect(reopened.result.current.sessions[1].tmdes[0].instrument.scope).toBe('session');
  });
  it('retains the library and local session link when removal is rejected', async () => {
    const local = {id:'private-meter', scope:'local', model:'Saved meter', functions:[]};
    const session = {id:1, tmdes:[{id:'row', instrument:local}], testPoints:[]};
    axios.get.mockImplementation(async url => ({data:url.endsWith('/sessions/') ? [session] : url.endsWith('/instruments/') ? [local] : []}));
    const {result} = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded && result.current.instruments.length).toBe(1));
    axios.delete.mockRejectedValueOnce(new Error('Access denied'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await act(async () => { await expect(result.current.deleteInstrument(local.id)).rejects.toThrow('Access denied'); });
      expect(result.current.instruments).toEqual([local]);
      expect(result.current.sessions[0].tmdes[0].instrument).toEqual(local);
      expect(axios.put).not.toHaveBeenCalled();
      expect(result.current.undoLastSessionChange()).toBe(false);
    } finally { log.mockRestore(); }
  });
  it('recovers the session-only state when reopened before its session save reaches the server', async () => {
    const local = {id:'private-meter', scope:'local', functions:[{name:'Torque', ranges:[{min:0, max:60}]}]};
    const session = {id:1, uuts:[{id:'row', instrument:local}], testPoints:[]};
    let library = [local];
    axios.get.mockImplementation(async url => ({data:url.endsWith('/sessions/') ? [session] : url.endsWith('/instruments/') ? library : []}));
    axios.delete.mockImplementation(async () => { library = []; return {}; });
    const first = renderHook(() => useSessionManager());
    await waitFor(() => expect(first.result.current.sessionsLoaded && first.result.current.instruments.length).toBe(1));
    await act(async () => first.result.current.deleteInstrument(local.id));
    expect(axios.put).not.toHaveBeenCalled();
    first.unmount();
    const reopened = renderHook(() => useSessionManager());
    await waitFor(() => expect(reopened.result.current.sessionsLoaded).toBe(true));
    expect(reopened.result.current.instruments).toEqual([]);
    expect(reopened.result.current.sessions[0].uuts[0].instrument).toMatchObject({scope:'session', functions:local.functions});
    await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringContaining('/sessions/1/'),
      expect.objectContaining({uuts:[expect.objectContaining({instrument:expect.objectContaining({scope:'session', functions:local.functions})})]})));
  });
  it.each([true, false])('checks a saved shared link against a complete library read (offline=%s)', async offline => {
    const row = {id:'row', instrument:{id:'instance', scope:'validated', sourceId:'public-id', model:'Saved specs'}};
    const session = {id:1, uuts:[row], testPoints:[]};
    axios.get.mockImplementation(async url => {
      if (offline && url.endsWith('/instruments/')) throw new Error('Offline');
      return {data:url.endsWith('/sessions/') ? [session] : []};
    });
    const {result} = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    expect(result.current.sessions[0].uuts[0].instrument).toMatchObject({scope:offline ? 'validated' : 'session', model:'Saved specs'});
  });
  it.each(['refresh', 'removal', 'reload'])('updates the creator’s shared icon to Local after %s without changing embedded specifications', async operation => {
    const shared = {id:'meter', scope:'validated', sourceId:'meter', model:'Published'};
    const local = {id:'restored', formerPublicationId:'meter', scope:'local', model:'Published', localOverride:true};
    const session = {id:1, tmdes:[{id:'row', quantity:3, libraryInstrumentId:'meter', instrument:{...shared, model:'Session specifications'}}], testPoints:[]};
    let records = operation === 'reload' ? [local] : [shared];
    axios.get.mockImplementation(async url => ({data:url.endsWith('/sessions/') ? [session] : url.endsWith('/instruments/') ? records : []}));
    const {result} = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded && result.current.instruments.length).toBe(1));
    if (operation === 'refresh') {
      axios.get.mockRejectedValueOnce(new Error('Offline'));
      await act(async () => result.current.refreshInstrumentLibrary());
      expect(result.current.sessions[0].tmdes[0].instrument.scope).toBe('validated');
      records = [local];
      await act(async () => result.current.refreshInstrumentLibrary());
    } else if (operation === 'removal') {
      axios.delete.mockResolvedValueOnce({data:local});
      await act(async () => result.current.deleteInstrument('meter', {scope:'shared'}));
    }
    expect(result.current.instruments).toEqual([local]);
    expect(result.current.sessions[0].tmdes[0]).toMatchObject({quantity:3, libraryInstrumentId:'restored',
      instrument:{id:'restored', scope:'local', model:'Session specifications', localOverride:true, sourceId:'', validatedSnapshot:null}});
  });
  it("updates a local instrument when its specifications change", async () => {
    const savedLocal = {
      id: "local-dmm-1",
      owner: "bench-1",
      scope: "local",
      manufacturer: "Acme",
      model: "DMM-1",
      description: "Bench meter",
      functions: [{ name: "Voltage", ranges: [] }],
    };
    axios.get.mockImplementation((url) =>
      Promise.resolve({
        data: url.endsWith("/instruments/")
          ? [savedLocal]
          : url.endsWith("/sessions/")
            ? [{ id: 1, name: "Original", testPoints: [] }]
            : [],
      }),
    );

    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => {
      expect(result.current.instruments).toEqual([savedLocal]);
    });

    const editedDefinition = {
      ...savedLocal,
      id: savedLocal.id,
      functions: [
        {
          name: "Voltage",
          ranges: [{ min: "0", max: "10", unit: "V", tolerance: { iv: 1 } }],
        },
      ],
    };
    axios.post.mockResolvedValue({});

    await act(async () => {
      await result.current.saveInstrument(editedDefinition);
    });

    expect(axios.post).toHaveBeenCalledWith(
      expect.stringContaining("/instruments/"),
      expect.objectContaining({ id: savedLocal.id }), expect.objectContaining({headers: expect.any(Object)}),
    );
    expect(result.current.instruments).toHaveLength(1);
    expect(result.current.instruments[0]).toMatchObject({
      id: savedLocal.id,
      functions: editedDefinition.functions,
    });
  });
});

 it("inserts new points after the requested row and never persists insertion metadata", async () => {
   axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith("/sessions/") ? [{ id: 1, name: "Insertion", testPoints: [
     { id: "first", testPointInfo: { parameter: { value: 1, unit: "V" } } },
     { id: "last", testPointInfo: { parameter: { value: 2, unit: "V" } } },
   ] }] : [] }));
   const { result } = renderHook(() => useSessionManager());
   await waitFor(() => expect(result.current.currentSessionData?.testPoints).toHaveLength(2));
   let added;
   act(() => { [added] = result.current.saveTestPoint({ _insertAfterPointId: "first", testPointInfo: { parameter: { value: "", unit: "V" } } }); });
   expect(result.current.currentSessionData.testPoints.map(p => p.id)).toEqual(["first", added, "last"]);
   expect(result.current.currentSessionData.testPoints[1]).not.toHaveProperty("_insertAfterPointId");
   act(() => { result.current.saveTestPoint({ _insertAfterPointId: added, testPointInfo: { parameter: { value: "", unit: "V" } } }); });
   expect(result.current.currentSessionData.testPoints[3].id).toBe("last");
 });

it("preserves clipboard order when inserting a batch below one row", async () => {
  axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith("/sessions/") ? [{ id: 1, name: "Batch", testPoints: [
    { id: "first", testPointInfo: { parameter: { value: 1, unit: "V" } } },
    { id: "last", testPointInfo: { parameter: { value: 9, unit: "V" } } },
  ] }] : [] }));
  const { result } = renderHook(() => useSessionManager());
  await waitFor(() => expect(result.current.currentSessionData?.testPoints).toHaveLength(2));
  let ids;
  act(() => { ids = result.current.saveTestPoint([2, 3, 4].map(value => ({
    _insertAfterPointId: "first", testPointInfo: { parameter: { value, unit: "V" } },
  }))); });
  const points = result.current.currentSessionData.testPoints;
  expect(points.map(point => point.testPointInfo.parameter.value)).toEqual([1, 2, 3, 4, 9]);
  expect(points.map(point => point.id)).toEqual(["first", ...ids, "last"]);
  expect(new Set(points.map(point => point.id)).size).toBe(5);
  expect(points.every(point => !("_insertAfterPointId" in point))).toBe(true);
});


it("recovers an edit even if unmounted before the debounce fires", async () => {
  const first = renderHook(() => useSessionManager());
  await waitFor(() => expect(first.result.current.currentSessionData?.name).toBe("Original"));
  act(() => first.result.current.updateSession({ ...first.result.current.currentSessionData, name: "Recovered immediately", testPoints: [{ id: "p", components: [{ id: "authored", name: "Source" }] }] }));
  act(() => first.result.current.setSelectedTestPointId("p"));
  first.unmount();
  const second = renderHook(() => useSessionManager());
  await waitFor(() => expect(second.result.current.currentSessionData?.name).toBe("Recovered immediately"));
  expect(second.result.current.selectedTestPointId).toBe("p");
  expect(second.result.current.currentSessionData.testPoints[0].components[0].name).toBe("Source");
  await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/sessions\/1\/$/), expect.objectContaining({ name: "Recovered immediately" })));
});

it("replays recovered notes after a numeric-ID session save completes", async () => {
  journalSession("saves", 1, { session: { id: 1, name: "Recovered", notes: "Older", testPoints: [] } });
  journalSession("notes", "1", { notes: "Latest paragraph" });
  let finishSave;
  axios.put.mockImplementationOnce(() => new Promise(resolve => { finishSave = resolve; }));
  const view = renderHook(() => useSessionManager());
  await waitFor(() => expect(axios.put).toHaveBeenCalled());
  expect(view.result.current.currentSessionData.notes).toBe("Latest paragraph");
  expect(axios.patch).not.toHaveBeenCalled();
  await act(async () => finishSave({}));
  await waitFor(() => expect(axios.patch).toHaveBeenCalledWith(expect.stringMatching(/sessions\/1\/notes\/$/), { notes: "Latest paragraph" }));
  await waitFor(() => expect(readRecovery().notes).toEqual({}));
});


it("persists independent local copies with the same name and shared lineage by id", async () => {
  const first = { id: "local-one", scope: "local", sourceId: "shared", description: "Meter", manufacturer: "Acme", model: "DMM", functions: [] };
  axios.get.mockImplementation(url => Promise.resolve({ data: url.includes("/instruments/") ? [first] : [] }));
  axios.post.mockImplementation((url, payload) => Promise.resolve({ data: payload }));
  const { result } = renderHook(() => useSessionManager());
  await waitFor(() => expect(result.current.instruments).toHaveLength(1));
  const second = { ...first, id: "local-two", functions: [{ name: "Voltage", ranges: [{ min: 0, max: 20 }] }] };
  await act(async () => { await result.current.saveInstrument(second); });
  expect(result.current.instruments).toEqual([expect.objectContaining(first), expect.objectContaining(second)]);
  await act(async () => { await result.current.saveInstrument({ ...second, functions: [] }); });
  expect(result.current.instruments).toHaveLength(2);
  expect(result.current.instruments[0]).toEqual(first);
});

it("allocates unique point IDs when generated IDs collide with saved points and the same batch", async () => {
  axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith("/sessions/") ? [{ id: 1, name: "Collisions", testPoints: [
    { id: "1002", testPointInfo: { parameter: { value: 1, unit: "V" } } },
  ] }] : [] }));
  const { result } = renderHook(() => useSessionManager());
  await waitFor(() => expect(result.current.currentSessionData?.testPoints).toHaveLength(1));
  const now = vi.spyOn(Date, "now").mockReturnValue(1000);
  const random = vi.spyOn(Math, "random").mockReturnValueOnce(.0002).mockReturnValueOnce(.0001).mockReturnValueOnce(0);
  try {
    act(() => result.current.saveTestPoint([2, 3, 4].map(value => ({
      _insertAfterPointId: "1002", testPointInfo: { parameter: { value, unit: "V" } },
    }))));
    const points = result.current.currentSessionData.testPoints;
    expect(points.map(point => point.id)).toEqual(["1002", 1003, 1004, 1005]);
    expect(points.map(point => point.testPointInfo.parameter.value)).toEqual([1, 2, 3, 4]);
  } finally {
    now.mockRestore();
    random.mockRestore();
  }
});


it('undoes qualifier enable and additions individually without undoing earlier range edits', async () => {
  const {result} = renderHook(() => useSessionManager());
  await waitFor(() => expect(result.current.currentSessionData?.id).toBe(1));
  const update = ranges => act(() => result.current.updateSession({...result.current.currentSessionData,uuts:[{id:'uut',instrument:{functions:[{id:'fn',unit:'A',ranges}]}}]}));
  const base={id:'range',min:0,max:10,unit:'A'};
  update([base]);
  update([{...base,max:20}]);
  update([{...base,max:20,qualifier:{min:'',max:'',unit:'Hz'}}]);
  update([{...base,max:20,qualifier:{min:'',max:'',unit:'Hz'}},{...base,id:'second',qualifier:{min:'',max:'',unit:'Hz'}}]);
  act(() => expect(result.current.undoLastSessionChange()).toBe(true));
  expect(result.current.currentSessionData.uuts[0].instrument.functions[0].ranges).toHaveLength(1);
  act(() => expect(result.current.undoLastSessionChange()).toBe(true));
  expect(result.current.currentSessionData.uuts[0].instrument.functions[0].ranges[0]).toMatchObject({max:20});
  expect(result.current.currentSessionData.uuts[0].instrument.functions[0].ranges[0].qualifier).toBeUndefined();
});

it('keeps background recalculation out of undo history but retains propagation-mode edits', async () => {
  const {result}=renderHook(()=>useSessionManager());
  await waitFor(()=>expect(result.current.currentSessionData?.id).toBe(1));
  act(()=>result.current.updateSession({...result.current.currentSessionData,testPoints:[{id:'p',testPointInfo:{parameter:{value:1,unit:'V'}}}]}));
  act(()=>result.current.setSelectedTestPointId('p'));
  act(()=>result.current.updateTestPointData({section:'Authored'}));
  act(()=>result.current.updateTestPointData({calculatedBudgetComponents:[],combined_uncertainty:1,budgetPropagationMethod:'linear'}));
  act(()=>result.current.updateTestPointData({uutTolerance:{min:0,max:10}}, {recordUndo:false}));
  act(()=>expect(result.current.undoLastSessionChange()).toBe(true));
  expect(result.current.currentSessionData.testPoints[0].section).toBeUndefined();
  act(()=>result.current.updateTestPointData({uutTolerance:{min:0,max:20}}));
  act(()=>expect(result.current.undoLastSessionChange()).toBe(true));
  expect(result.current.currentSessionData.testPoints[0].uutTolerance).toBeUndefined();
  act(()=>result.current.updateTestPointData({budgetPropagationMethod:'montecarlo'}));
  act(()=>expect(result.current.undoLastSessionChange()).toBe(true));
  expect(result.current.currentSessionData.testPoints[0].budgetPropagationMethod).not.toBe('montecarlo');
});

it('clears a pending library edit when the instrument is deleted so reopening cannot restore it',async()=>{
 const {result}=renderHook(()=>useSessionManager());
 await waitFor(()=>expect(result.current.currentSessionData?.name).toBe('Original'));
 journalSession('libraryEdits','removed',{instrument:{id:'removed',scope:'local',qualifierColumnNames:['Frequency']}});
 await act(async()=>{await result.current.deleteInstrument('removed');});
 expect(readRecovery().libraryEdits.removed).toBeUndefined();
});

it('sends shared deletion intent without a password and retains the instrument on rejection', async () => {
  const instrument = { id: 'shared-delete', scope: 'validated', description: 'Shared meter', functions: [] };
  axios.get.mockImplementation(url => Promise.resolve({ data: url.endsWith('/instruments/') ? [instrument] : [] }));
  const { result } = renderHook(() => useSessionManager());
  await waitFor(() => expect(result.current.instruments).toHaveLength(1));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    axios.delete.mockRejectedValueOnce(new Error('You do not have permission to delete shared instruments.'));
    await act(async () => { await expect(result.current.deleteInstrument(instrument.id, { scope: 'shared' })).rejects.toThrow('permission to delete shared instruments'); });
    expect(result.current.instruments).toEqual([instrument]);
    expect(axios.delete).toHaveBeenLastCalledWith(expect.stringMatching(/instruments\/shared-delete\/$/), expect.objectContaining({
      params: { owner: expect.any(String) }, data: { scope: 'shared' },
    }));
    // Current record scope also protects callers that omit the optional intent.
    await act(async () => { await result.current.deleteInstrument(instrument.id); });
    expect(result.current.instruments).toEqual([]);
    expect(axios.delete).toHaveBeenLastCalledWith(expect.stringMatching(/instruments\/shared-delete\/$/), expect.objectContaining({
      params: { owner: expect.any(String) }, data: { scope: 'shared' },
    }));
    expect(JSON.stringify(readRecovery())).not.toContain('password');
  } finally { log.mockRestore(); }
});

it("replays session, workspace and library changes in order and clears redo after a new edit", async () => {
  const { result } = renderHook(() => useSessionManager());
  await waitFor(() => expect(result.current.currentSessionData?.name).toBe("Original"));
  act(() => result.current.addSession());
  const added = result.current.currentSessionData;
  act(() => result.current.updateSession({ ...added, name: "Bench" }));
  await act(async () => result.current.saveInstrument({ id: "meter", scope: "local" }, { requireSaved: true }));
  await act(async () => result.current.saveCustomEquation({ id: "law", name: "Gain" }));
  await act(async () => result.current.saveBugReport({ id: "issue", title: "Display" }));
  for (let step = 0; step < 5; step++) act(() => expect(result.current.undoLastSessionChange()).toBe(true));
  expect(result.current.sessions).toHaveLength(1);
  expect(result.current.instruments).toHaveLength(0);
  expect(result.current.customEquations).toHaveLength(0);
  expect(result.current.bugReports).toHaveLength(0);
  for (let step = 0; step < 5; step++) act(() => expect(result.current.redoLastSessionChange()).toBe(true));
  expect(result.current.currentSessionData).toMatchObject({ id: added.id, name: "Bench" });
  expect(result.current.instruments[0].id).toBe("meter");
  expect(result.current.customEquations[0].id).toBe("law");
  expect(result.current.bugReports[0].id).toBe("issue");
  act(() => result.current.undoLastSessionChange());
  act(() => result.current.updateSession({ ...result.current.currentSessionData, name: "Changed" }));
  expect(result.current.redoLastSessionChange()).toBe(false);
  await waitFor(() => expect(axios.delete).toHaveBeenCalledWith(expect.stringContaining("/bug_reports/issue/")));
});

it("undos a library Type B edit and its linked session change together", async () => {
  const meter = {id:'meter', scope:'local', typeBComponents:[{id:'before'}]};
  const session = {id:1, name:'Bench', uuts:[], tmdes:[{id:'instance', instrument:{
    ...meter, typeBComponents:[{id:'instance-before'}]
  }}], testPoints:[]};
  axios.get.mockImplementation(async url => ({data: url.endsWith('/sessions/') ? [session] : url.endsWith('/instruments/') ? [meter] : []}));
  const {result} = renderHook(() => useSessionManager());
  await waitFor(() => expect(result.current.instruments).toHaveLength(1));
  let finish;
  axios.post.mockImplementationOnce((_url, data) => new Promise(resolve => { finish = () => resolve({data}); }));
  let writing;
  act(() => { writing = result.current.saveInstrument({...meter, typeBComponents:[{id:'after'}]}, {requireSaved:true, syncSessionId:1}); });
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  act(() => result.current.updateSession({...result.current.currentSessionData, name:'Renamed while saving'}));
  await act(async () => { finish(); await writing; });
  const linked = () => result.current.currentSessionData.tmdes[0].instrument.typeBComponents;
  expect(linked()).toEqual([{id:'after'}]);
  act(() => result.current.undoLastSessionChange());
  expect(linked()).toEqual([{id:'instance-before'}]);
  expect(result.current.instruments[0].typeBComponents).toEqual([{id:'before'}]);
  expect(result.current.currentSessionData.name).toBe('Renamed while saving');
  act(() => result.current.redoLastSessionChange());
  expect(linked()).toEqual([{id:'after'}]);
  expect(result.current.instruments[0].typeBComponents).toEqual([{id:'after'}]);
});

describe("sessions that could not be loaded", () => {
  const first = { id: 1, name: "Original", testPoints: [] };
  const late = { id: 2, name: "Bench 4", testPoints: [] };
  const serve = answers => axios.get.mockImplementation(async url => {
    if (!url.endsWith("/sessions/")) return { data: [] };
    const answer = answers.length > 1 ? answers.shift() : answers[0];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const open = async answers => {
    serve(answers);
    const { result } = renderHook(() => useSessionManager());
    await waitFor(() => expect(result.current.sessionsLoaded).toBe(true));
    return result;
  };
  const retry = result => act(async () => { await result.current.retrySessionLoad(); });

  it("names them, then adds only them and keeps the current selection", async () => {
    const result = await open([{ data: [first], missingSessions: [{ id: 2, name: "Bench 4" }], retryInSeconds: 40 }, { data: [late] }]);
    expect(result.current.sessionLoadIssue).toEqual({ missing: [{ id: 2, name: "Bench 4" }], retryInSeconds: 40 });
    act(() => result.current.updateSession({ ...result.current.currentSessionData, name: "Edited since" }));
    await retry(result);
    expect(axios.get).toHaveBeenLastCalledWith(expect.stringContaining("/sessions/"), { params: { ids: [2] } });
    expect(result.current.sessions.map(session => session.name)).toEqual(["Edited since", "Bench 4"]);
    expect(result.current.selectedSessionId).toBe(1);
    expect(result.current.sessionLoadIssue).toBeNull();
  });

  it("are not deleted by undoing a change made before they arrived", async () => {
    const result = await open([{ data: [first], missingSessions: [{ id: 2, name: "Bench 4" }] }, { data: [late] }]);
    act(() => { result.current.addSession(); });
    await retry(result);
    act(() => { result.current.undoLastSessionChange(); });
    expect(result.current.sessions.map(session => session.id)).toEqual([1, 2]);
    act(() => { result.current.redoLastSessionChange(); });
    expect(result.current.sessions.map(session => session.id)).toContain(2);
    await act(async () => {});
    expect(axios.delete.mock.calls.filter(([url]) => url.endsWith("/sessions/2/"))).toEqual([]);
  });

  it("keep the warning when the whole list fails, until a retry works", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await open([new Error("offline"), new Error("offline"), { data: [first, late] }]);
    expect(result.current.sessionLoadIssue).toMatchObject({ missing: null });
    await retry(result);
    expect(result.current.sessionLoadIssue).toMatchObject({ missing: null });
    expect(result.current.sessionLoadIssue.isRetrying).toBeUndefined();
    await retry(result);
    expect(result.current.sessions).toHaveLength(2);
    expect(result.current.selectedSessionId).toBe(1);
    expect(result.current.sessionLoadIssue).toBeNull();
    console.error.mockRestore();
  });

  it("do not hide a session created while the list was loading", async () => {
    let answer;
    axios.get.mockImplementation(url => url.endsWith("/sessions/") ? new Promise(resolve => { answer = resolve; }) : Promise.resolve({ data: [] }));
    const { result } = renderHook(() => useSessionManager());
    let created;
    act(() => { created = result.current.addSession(); });
    await act(async () => { answer({ data: [first] }); });
    expect(result.current.sessions.map(session => session.id)).toEqual([created.id, 1]);
    expect(result.current.selectedSessionId).toBe(created.id);
  });
});
